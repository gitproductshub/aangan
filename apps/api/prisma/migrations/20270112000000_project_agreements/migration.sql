-- Builder to broker (P2 Broker ko Project Share, V4-2; Phase 6.6): one more kind of the one agreement engine. A project of a builder's company, whole or some
-- units of it, to one broker, with a commission per unit. Only added; checks and rules are made wider. The same on Supabase and plain PostgreSQL.

-- 1. PROJECT: from = the owner of the company (nobody of his team signs), to = the broker ------------------------------------------------------------------
ALTER TABLE "agreements" ADD COLUMN "project_id" UUID;
-- The record stays, also when the project is deleted.
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "agreements" DROP CONSTRAINT "agreements_kind_check";
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_kind_check" CHECK ("kind" IN ('OWNER_BROKER', 'FOR_OWNER', 'BROKER_BROKER', 'NETWORK', 'NEED', 'PROJECT') AND ("kind" = 'NETWORK') = ("offer_id" IS NOT NULL)
  AND ("kind" = 'PROJECT') = ("project_id" IS NOT NULL) AND ("kind" IN ('NEED', 'PROJECT')) = ("listing_id" IS NULL));
CREATE INDEX "agreements_project_id_idx" ON "agreements"("project_id");
-- Many brokers can have the same project, each of them once at a time.
CREATE UNIQUE INDEX "agreements_one_project_idx" ON "agreements"("project_id", "to_id") WHERE "project_id" IS NOT NULL AND "status" IN ('PENDING', 'COUNTER', 'ACTIVE');

-- Which units it is about; none of them = the whole project. Written with the agreement, never changed.
CREATE TABLE "agreement_units" (
  "agreement_id" UUID NOT NULL,
  "unit_id" UUID NOT NULL,
  CONSTRAINT "agreement_units_pkey" PRIMARY KEY ("agreement_id", "unit_id"),
  CONSTRAINT "agreement_units_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "agreement_units_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "project_units"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "agreement_units_unit_id_idx" ON "agreement_units"("unit_id");
GRANT SELECT, INSERT ON agreement_units TO aangan_app;
ALTER TABLE agreement_units ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY agreement_units_read ON agreement_units FOR SELECT TO aangan_app USING (EXISTS (SELECT 1 FROM agreements a WHERE a.id = agreement_id));
CREATE POLICY agreement_units_insert ON agreement_units FOR INSERT TO aangan_app WITH CHECK (EXISTS (
  SELECT 1 FROM agreements a JOIN project_units u ON u.project_id = a.project_id WHERE a.id = agreement_id AND u.id = unit_id AND u.deleted_at IS NULL AND a.from_id = app_user_id() AND a.status = 'PENDING' AND a.last_no = 1));

-- 2. What the database itself watches ----------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION agreements_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  l record;
  a record;
  b record;
  o record;
  -- Its broker said yes to everybody beforehand.
  beforehand boolean := false;
  admin boolean := app_is_system() OR COALESCE(app_role(), '') = 'SUPER_ADMIN';
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT full_name, role, is_test, status INTO a FROM users WHERE id = NEW.from_id;
    SELECT full_name, role, is_test, status INTO b FROM users WHERE id = NEW.to_id;
    IF NEW.kind = 'NEED' THEN
      -- What a customer looks for, from his broker to another one: no property yet.
      IF a.role <> 'BROKER' OR b.role <> 'BROKER' OR a.is_test <> b.is_test OR a.status NOT IN ('ACTIVE', 'DEMO') OR b.status NOT IN ('ACTIVE', 'DEMO') THEN
        RAISE EXCEPTION 'no agreement between these two' USING ERRCODE = 'check_violation';
      END IF;
    ELSIF NEW.kind = 'PROJECT' THEN
      -- A project of his own company that is up, to one broker. In a demo with two brokers at the most (V3-11); one after the other, so two at once never make three.
      PERFORM 1 FROM users u WHERE u.id = NEW.from_id AND u.status = 'DEMO' FOR NO KEY UPDATE;
      SELECT c.owner_id, p.is_test, p.status INTO l FROM projects p JOIN companies c ON c.id = p.company_id WHERE p.id = NEW.project_id AND p.deleted_at IS NULL;
      IF l.owner_id IS DISTINCT FROM NEW.from_id OR l.status <> 'LIVE' OR a.role <> 'BUILDER' OR b.role <> 'BROKER' OR a.is_test <> l.is_test OR b.is_test <> l.is_test OR a.status NOT IN ('ACTIVE', 'DEMO') OR b.status NOT IN ('ACTIVE', 'DEMO')
        OR (a.status = 'DEMO' AND (SELECT count(DISTINCT x.to_id) FROM agreements x WHERE x.from_id = NEW.from_id AND x.kind = 'PROJECT' AND x.to_id <> NEW.to_id) >= 2) THEN
        RAISE EXCEPTION 'no agreement between these two about this project' USING ERRCODE = 'check_violation';
      END IF;
      a.full_name := COALESCE((SELECT c.name FROM companies c WHERE c.owner_id = NEW.from_id), a.full_name);
    ELSE
      SELECT owner_id, is_test, status INTO l FROM listings WHERE id = NEW.listing_id AND deleted_at IS NULL AND NOT owner_away;
      IF l.owner_id IS DISTINCT FROM NEW.from_id OR a.is_test <> l.is_test OR b.is_test <> l.is_test OR b.status NOT IN ('ACTIVE', 'DEMO')
        OR (NEW.kind IN ('OWNER_BROKER', 'BROKER_BROKER', 'NETWORK') AND (b.role <> 'BROKER' OR l.status <> 'LIVE' OR (NEW.kind <> 'OWNER_BROKER') <> (a.role = 'BROKER')))
        -- In a demo a broker sees only a glimpse of the network (V3-11); and only what stands there now.
        OR (NEW.kind = 'NETWORK' AND (b.status <> 'ACTIVE' OR NOT EXISTS (SELECT 1 FROM network_offers x WHERE x.id = NEW.offer_id AND x.listing_id = NEW.listing_id AND x.owner_id = NEW.from_id AND x.ended_at IS NULL)))
        OR (NEW.kind = 'FOR_OWNER' AND (l.status <> 'DRAFT' OR NOT EXISTS (
          SELECT 1 FROM helper_links h WHERE h.listing_id = NEW.listing_id AND h.helper_id = NEW.from_id AND h.owner_id = NEW.to_id AND h.closed_at IS NULL))) THEN
        RAISE EXCEPTION 'no agreement between these two about this property' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    NEW.number := nextval('agreement_number');
    NEW.from_name := a.full_name;
    NEW.to_name := b.full_name;
    NEW.is_test := a.is_test;
    NEW.status := 'PENDING';
    NEW.last_no := 1;
    NEW.agreed_no := NULL;
    NEW.turn_id := CASE WHEN NEW.kind = 'NETWORK' THEN NEW.from_id ELSE NEW.to_id END;
    NEW.accepted_at := NULL;
    NEW.valid_until := NULL;
    NEW.ended_at := NULL;
    RETURN NEW;
  END IF;
  IF (NEW.number, NEW.kind, NEW.listing_id, NEW.project_id, NEW.offer_id, NEW.from_name, NEW.to_name, NEW.is_test, NEW.created_at) IS DISTINCT FROM (OLD.number, OLD.kind, OLD.listing_id, OLD.project_id, OLD.offer_id, OLD.from_name, OLD.to_name, OLD.is_test, OLD.created_at)
    OR ((NEW.from_id, NEW.to_id) IS DISTINCT FROM (OLD.from_id, OLD.to_id) AND NOT admin)
    -- What is over stays over (only two accounts of one person are made one).
    OR (OLD.status IN ('REJECTED', 'EXPIRED', 'WITHDRAWN', 'ENDED') AND (NEW.status, NEW.last_no, NEW.agreed_no, NEW.turn_id, NEW.accepted_at, NEW.valid_until, NEW.ended_at) IS DISTINCT FROM (OLD.status, OLD.last_no, OLD.agreed_no, OLD.turn_id, OLD.accepted_at, OLD.valid_until, OLD.ended_at))
    OR (NEW.accepted_at IS DISTINCT FROM OLD.accepted_at AND NEW.agreed_no IS NOT DISTINCT FROM OLD.agreed_no)
    OR (NEW.valid_until IS DISTINCT FROM OLD.valid_until AND NEW.agreed_no IS NOT DISTINCT FROM OLD.agreed_no)
    -- The terms of the network are fixed: there is no second version.
    OR (NEW.kind = 'NETWORK' AND NEW.last_no <> 1) THEN
    RAISE EXCEPTION 'the record of an agreement stays' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.agreed_no IS DISTINCT FROM OLD.agreed_no OR (NEW.status = 'ACTIVE' AND OLD.status <> 'ACTIVE') THEN
    IF NEW.kind = 'NETWORK' THEN
      -- One after the other, so of two brokers at the same second only one gets the last place.
      SELECT * INTO o FROM network_offers WHERE id = NEW.offer_id AND ended_at IS NULL FOR UPDATE;
      IF o.id IS NULL OR NOT EXISTS (SELECT 1 FROM agreement_versions v WHERE v.agreement_id = NEW.id AND v.no = 1 AND v.by_id = NEW.to_id AND (v.fee_kind, v.fee, v.days, v.words) IS NOT DISTINCT FROM (o.fee_kind, o.fee, o.days, o.words) AND NOT v.exclusive) THEN
        RAISE EXCEPTION 'not the terms that stand in the network' USING ERRCODE = 'check_violation';
      END IF;
      IF o.access = 'FIVE' AND (SELECT count(*) FROM agreements x WHERE x.offer_id = o.id AND x.status = 'ACTIVE' AND x.valid_until > now()) >= 5 THEN
        RAISE EXCEPTION 'five brokers have it' USING ERRCODE = 'check_violation';
      END IF;
      beforehand := o.access IN ('OPEN', 'FIVE') AND OLD.status = 'PENDING' AND NEW.agreed_no = 1 AND app_user_id() = OLD.to_id;
    END IF;
    IF beforehand THEN
      -- That stands in the record too.
      IF NOT EXISTS (SELECT 1 FROM agreement_events e WHERE e.agreement_id = NEW.id AND e.no = 1 AND e.what = 'ACCEPTED' AND e.by_id IS NULL) THEN
        RAISE EXCEPTION 'both have to accept the same version' USING ERRCODE = 'check_violation';
      END IF;
    -- Both said yes to the same version: the one wrote it, the other one accepted exactly this one, and it was his turn.
    ELSIF NEW.agreed_no IS DISTINCT FROM OLD.last_no OR NEW.last_no <> OLD.last_no OR OLD.turn_id IS DISTINCT FROM app_user_id() OR OLD.answer_by <= now() OR NOT EXISTS (
      SELECT 1 FROM agreement_versions v JOIN agreement_events e ON e.agreement_id = v.agreement_id AND e.no = v.no AND e.what = 'ACCEPTED' AND e.by_id = app_user_id()
      WHERE v.agreement_id = NEW.id AND v.no = NEW.agreed_no AND v.by_id <> app_user_id()) THEN
      RAISE EXCEPTION 'both have to accept the same version' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION agreement_phone(agreement uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT u.phone_encrypted::text FROM agreements a JOIN users u ON u.id = CASE WHEN a.from_id = app_user_id() THEN a.to_id ELSE a.from_id END
  WHERE a.id = agreement AND app_user_id() IN (a.from_id, a.to_id) AND a.kind IN ('OWNER_BROKER', 'BROKER_BROKER', 'NETWORK', 'NEED', 'PROJECT') AND a.status = 'ACTIVE' AND a.valid_until > now() AND u.status IN ('ACTIVE', 'DEMO')
$$;

-- 3. What it opens: only while it is active, the project is up and its builder is still here --------------------------------------------------------------------
CREATE FUNCTION project_is_up(project uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT EXISTS (SELECT 1 FROM projects p JOIN companies c ON c.id = p.company_id JOIN users u ON u.id = c.owner_id
    WHERE p.id = project AND p.status = 'LIVE' AND p.deleted_at IS NULL AND (u.status = 'ACTIVE' OR (u.status = 'DEMO' AND (u.demo_ends_at IS NULL OR u.demo_ends_at > now()))))
$$;
CREATE FUNCTION projects_lent() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT a.project_id FROM agreements a WHERE a.to_id = app_user_id() AND a.kind = 'PROJECT' AND a.status = 'ACTIVE' AND a.valid_until > now() AND project_is_up(a.project_id)
$$;
CREATE POLICY projects_shared ON projects FOR SELECT TO aangan_app USING ((SELECT app_market()) AND id IN (SELECT projects_lent()));
-- Its units: of a whole project all of them, else only those the agreement names.
CREATE FUNCTION units_lent(whole boolean) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT CASE WHEN whole THEN a.project_id ELSE x.unit_id END FROM agreements a LEFT JOIN agreement_units x ON x.agreement_id = a.id
  WHERE a.to_id = app_user_id() AND a.kind = 'PROJECT' AND a.status = 'ACTIVE' AND a.valid_until > now() AND (x.unit_id IS NULL) = whole
$$;
-- Until now whoever read the project read its units: that is only right for its own company.
DROP POLICY project_units_read ON project_units;
CREATE POLICY project_units_read ON project_units FOR SELECT TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR ((SELECT app_company_id()) IS NOT NULL AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.company_id = (SELECT app_company_id()))));
CREATE POLICY project_units_shared ON project_units FOR SELECT TO aangan_app USING (
  (SELECT app_market()) AND deleted_at IS NULL AND project_id IN (SELECT projects_lent()) AND (project_id IN (SELECT units_lent(true)) OR id IN (SELECT units_lent(false)))
);
-- The first photo of a project for the short card of an agreement: everybody sees it on the website while the project is up; Super Admin always.
CREATE FUNCTION project_covers(ids uuid[]) RETURNS TABLE (project_id uuid, file_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT DISTINCT ON (f.project_id) f.project_id, f.id FROM project_files f JOIN projects p ON p.id = f.project_id
  WHERE f.project_id = ANY(ids) AND f.kind = 'PHOTO' AND f.deleted_at IS NULL AND ((p.status = 'LIVE' AND p.deleted_at IS NULL) OR app_role() = 'SUPER_ADMIN' OR p.company_id = app_company_id())
  ORDER BY f.project_id, f.position
$$;

REVOKE EXECUTE ON FUNCTION project_is_up(uuid), projects_lent(), units_lent(boolean), project_covers(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION project_is_up(uuid), projects_lent(), units_lent(boolean), project_covers(uuid[]) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON agreement_units FROM anon, authenticated;
    REVOKE ALL ON FUNCTION project_is_up(uuid), projects_lent(), units_lent(boolean), project_covers(uuid[]) FROM anon, authenticated;
  END IF;
END
$$;
