-- Builder to vendor (V4-2 "project ka kaam", P6 "Builder apne project ke liye vendor chun sake"; Phase 6.8): one more kind of the one agreement engine. Only added;
-- checks and rules are made wider. The same on Supabase and plain PostgreSQL.

-- 1. WORK: from = the owner of the company, to = a vendor; about one of its projects that is up. Never the units: he works there, he does not sell -------------------
ALTER TABLE "agreements" DROP CONSTRAINT "agreements_kind_check";
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_kind_check" CHECK ("kind" IN ('OWNER_BROKER', 'FOR_OWNER', 'BROKER_BROKER', 'NETWORK', 'NEED', 'PROJECT', 'WORK') AND ("kind" = 'NETWORK') = ("offer_id" IS NOT NULL)
  AND ("kind" IN ('PROJECT', 'WORK')) = ("project_id" IS NOT NULL) AND ("kind" IN ('NEED', 'PROJECT', 'WORK')) = ("listing_id" IS NULL));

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
    ELSIF NEW.kind IN ('PROJECT', 'WORK') THEN
      -- A project of his own company that is up, to one broker, or the work on it to one vendor. In a demo with two brokers at the most (V3-11); one after the other, so two at once never make three.
      PERFORM 1 FROM users u WHERE u.id = NEW.from_id AND u.status = 'DEMO' FOR NO KEY UPDATE;
      SELECT c.owner_id, p.is_test, p.status INTO l FROM projects p JOIN companies c ON c.id = p.company_id WHERE p.id = NEW.project_id AND p.deleted_at IS NULL;
      IF l.owner_id IS DISTINCT FROM NEW.from_id OR l.status <> 'LIVE' OR a.role <> 'BUILDER' OR b.role::text <> (CASE NEW.kind WHEN 'WORK' THEN 'VENDOR' ELSE 'BROKER' END) OR a.is_test <> l.is_test OR b.is_test <> l.is_test OR a.status NOT IN ('ACTIVE', 'DEMO') OR b.status NOT IN ('ACTIVE', 'DEMO')
        -- For all brokers: only what stands there now, and never of a demo or to one.
        OR (NEW.project_offer_id IS NOT NULL AND (a.status <> 'ACTIVE' OR b.status <> 'ACTIVE' OR NOT EXISTS (SELECT 1 FROM project_offers po WHERE po.id = NEW.project_offer_id AND po.project_id = NEW.project_id AND po.owner_id = NEW.from_id AND po.ended_at IS NULL)))
        OR (NEW.kind = 'PROJECT' AND a.status = 'DEMO' AND (SELECT count(DISTINCT x.to_id) FROM agreements x WHERE x.from_id = NEW.from_id AND x.kind = 'PROJECT' AND x.to_id <> NEW.to_id) >= 2) THEN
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
    NEW.turn_id := CASE WHEN NEW.kind = 'NETWORK' OR NEW.project_offer_id IS NOT NULL THEN NEW.from_id ELSE NEW.to_id END;
    NEW.accepted_at := NULL;
    NEW.valid_until := NULL;
    NEW.ended_at := NULL;
    RETURN NEW;
  END IF;
  IF (NEW.number, NEW.kind, NEW.listing_id, NEW.project_id, NEW.project_offer_id, NEW.offer_id, NEW.from_name, NEW.to_name, NEW.is_test, NEW.created_at) IS DISTINCT FROM (OLD.number, OLD.kind, OLD.listing_id, OLD.project_id, OLD.project_offer_id, OLD.offer_id, OLD.from_name, OLD.to_name, OLD.is_test, OLD.created_at)
    OR ((NEW.from_id, NEW.to_id) IS DISTINCT FROM (OLD.from_id, OLD.to_id) AND NOT admin)
    -- What is over stays over (only two accounts of one person are made one).
    OR (OLD.status IN ('REJECTED', 'EXPIRED', 'WITHDRAWN', 'ENDED') AND (NEW.status, NEW.last_no, NEW.agreed_no, NEW.turn_id, NEW.accepted_at, NEW.valid_until, NEW.ended_at) IS DISTINCT FROM (OLD.status, OLD.last_no, OLD.agreed_no, OLD.turn_id, OLD.accepted_at, OLD.valid_until, OLD.ended_at))
    OR (NEW.accepted_at IS DISTINCT FROM OLD.accepted_at AND NEW.agreed_no IS NOT DISTINCT FROM OLD.agreed_no)
    OR (NEW.valid_until IS DISTINCT FROM OLD.valid_until AND NEW.agreed_no IS NOT DISTINCT FROM OLD.agreed_no)
    -- What stands there for all brokers is fixed: there is no second version.
    OR ((NEW.kind = 'NETWORK' OR NEW.project_offer_id IS NOT NULL) AND NEW.last_no <> 1) THEN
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
    IF NEW.project_offer_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM project_offers x JOIN agreement_versions v ON v.agreement_id = NEW.id AND v.no = 1 AND v.by_id = NEW.to_id
      WHERE x.id = NEW.project_offer_id AND x.ended_at IS NULL AND (v.fee_kind, v.fee, v.days, v.words) IS NOT DISTINCT FROM (x.fee_kind, x.fee, x.days, x.words) AND NOT v.exclusive
        AND (cardinality(x.unit_ids) = 0 OR EXISTS (SELECT 1 FROM agreement_units y WHERE y.agreement_id = NEW.id))) THEN
      RAISE EXCEPTION 'not the terms that stand there for all brokers' USING ERRCODE = 'check_violation';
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
  WHERE a.id = agreement AND app_user_id() IN (a.from_id, a.to_id) AND a.kind IN ('OWNER_BROKER', 'BROKER_BROKER', 'NETWORK', 'NEED', 'PROJECT', 'WORK') AND a.status = 'ACTIVE' AND a.valid_until > now() AND u.status IN ('ACTIVE', 'DEMO')
$$;

-- 2. What it opens while it is active: the page of the project. Its units stay closed (units_lent is of PROJECT alone) ---------------------------------------------------
CREATE OR REPLACE FUNCTION projects_lent() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT a.project_id FROM agreements a WHERE a.to_id = app_user_id() AND a.kind IN ('PROJECT', 'WORK') AND a.status = 'ACTIVE' AND a.valid_until > now() AND project_is_up(a.project_id)
$$;

-- 3. "Switch panel": two vendors, so the owner can try it from both sides ------------------------------------------------------------------------------------------------
UPDATE "users" SET "full_name" = 'Test Vendor 1' WHERE "id" = '01992900-0000-7000-8000-000000000005' AND "is_test";
INSERT INTO "users" ("id", "role", "status", "full_name", "email", "email_normalized", "city", "is_test", "updated_at") VALUES
  ('01992900-0000-7000-8000-000000000052', 'VENDOR', 'ACTIVE', 'Test Vendor 2', 'vendor2@test.aangan.invalid', 'vendor2@test.aangan.invalid', 'Junagadh', true, now())
ON CONFLICT DO NOTHING;
