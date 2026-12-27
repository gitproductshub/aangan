-- A project for all brokers, whom they bring, and the commission of what they sold (P2 Broker ko Project Share, V3-9, V4-2; Phase 6.7). Only added; checks and
-- rules are made wider. The same on Supabase and plain PostgreSQL.

-- 1. The builder fixes the terms once; every broker of Aangan reads them and can say "Interested" ------------------------------------------------------------
CREATE TABLE "project_offers" (
  "id" UUID NOT NULL,
  "project_id" UUID NOT NULL,
  "owner_id" UUID NOT NULL,
  -- Some units of it; none = the whole project.
  "unit_ids" UUID[] NOT NULL DEFAULT '{}',
  "fee_kind" TEXT NOT NULL,
  "fee" DECIMAL(12,2) NOT NULL,
  "days" SMALLINT NOT NULL,
  "words" TEXT,
  "terms_at" TIMESTAMPTZ(3) NOT NULL,
  "money_at" TIMESTAMPTZ(3) NOT NULL,
  "line" TEXT NOT NULL,
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ended_at" TIMESTAMPTZ(3),
  CONSTRAINT "project_offers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "project_offers_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "project_offers_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "project_offers_fee_check" CHECK ("fee_kind" IN ('PERCENT', 'AMOUNT') AND "fee" > 0 AND ("fee_kind" = 'AMOUNT' OR "fee" <= 100) AND "days" BETWEEN 1 AND 365)
);
CREATE UNIQUE INDEX "project_offers_one_open_idx" ON "project_offers"("project_id") WHERE "ended_at" IS NULL;
CREATE INDEX "project_offers_project_id_idx" ON "project_offers"("project_id");
CREATE INDEX "project_offers_owner_id_idx" ON "project_offers"("owner_id");
CREATE INDEX "project_offers_open_idx" ON "project_offers"("is_test", "id") WHERE "ended_at" IS NULL;

CREATE FUNCTION project_offers_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  p record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT c.owner_id, x.is_test, x.status, u.status AS builder INTO p FROM projects x JOIN companies c ON c.id = x.company_id JOIN users u ON u.id = c.owner_id WHERE x.id = NEW.project_id AND x.deleted_at IS NULL;
    -- A demo gives to one or two brokers (V3-11), never to all.
    IF p.owner_id IS DISTINCT FROM NEW.owner_id OR p.status <> 'LIVE' OR p.builder <> 'ACTIVE'
      OR EXISTS (SELECT 1 FROM unnest(NEW.unit_ids) AS i(id) WHERE NOT EXISTS (SELECT 1 FROM project_units u WHERE u.id = i.id AND u.project_id = NEW.project_id AND u.deleted_at IS NULL)) THEN
      RAISE EXCEPTION 'only an own project that is up' USING ERRCODE = 'check_violation';
    END IF;
    NEW.is_test := p.is_test;
    NEW.ended_at := NULL;
    RETURN NEW;
  END IF;
  IF to_jsonb(NEW) - ARRAY['ended_at', 'owner_id'] IS DISTINCT FROM to_jsonb(OLD) - ARRAY['ended_at', 'owner_id'] OR (OLD.ended_at IS NOT NULL AND NEW.ended_at IS DISTINCT FROM OLD.ended_at)
    -- Only together with the project (project_offers_follow).
    OR (NEW.owner_id <> OLD.owner_id AND pg_trigger_depth() < 2) THEN
    RAISE EXCEPTION 'the terms for all brokers stay' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER project_offers_guard BEFORE INSERT OR UPDATE ON project_offers FOR EACH ROW EXECUTE FUNCTION project_offers_guard();
-- Two accounts of one builder made one: it goes along.
CREATE FUNCTION project_offers_follow() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  UPDATE project_offers SET owner_id = (SELECT owner_id FROM companies WHERE id = NEW.company_id) WHERE project_id = NEW.id;
  RETURN NULL;
END
$$;
CREATE TRIGGER project_offers_follow AFTER UPDATE ON projects FOR EACH ROW WHEN (OLD.company_id IS DISTINCT FROM NEW.company_id) EXECUTE FUNCTION project_offers_follow();

GRANT SELECT, INSERT, UPDATE ON project_offers TO aangan_app;
ALTER TABLE project_offers ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY project_offers_read ON project_offers FOR SELECT TO aangan_app USING (app_can_access_user(owner_id) OR (ended_at IS NULL AND (SELECT app_market()) AND app_role() = 'BROKER' AND project_is_up(project_id)));
CREATE POLICY project_offers_insert ON project_offers FOR INSERT TO aangan_app WITH CHECK (owner_id = app_user_id());
CREATE POLICY project_offers_update ON project_offers FOR UPDATE TO aangan_app USING (app_can_access_user(owner_id)) WITH CHECK (app_can_access_user(owner_id));
CREATE POLICY project_offers_test_apart ON project_offers AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));

-- 2. The same kind of agreement (PROJECT), only that the broker says yes to the fixed terms and then the builder says yes to him ---------------------------------
ALTER TABLE "agreements" ADD COLUMN "project_offer_id" UUID;
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_project_offer_id_fkey" FOREIGN KEY ("project_offer_id") REFERENCES "project_offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_project_offer_check" CHECK ("project_offer_id" IS NULL OR "kind" = 'PROJECT');
CREATE INDEX "agreements_project_offer_id_idx" ON "agreements"("project_offer_id");
DROP POLICY agreements_insert ON agreements;
CREATE POLICY agreements_insert ON agreements FOR INSERT TO aangan_app WITH CHECK (CASE WHEN kind = 'NETWORK' OR project_offer_id IS NOT NULL THEN to_id ELSE from_id END = app_user_id());
-- Which units stand there for all: the one who is interested writes exactly these.
CREATE POLICY agreement_units_offer ON agreement_units FOR INSERT TO aangan_app WITH CHECK (EXISTS (
  SELECT 1 FROM agreements a JOIN project_offers o ON o.id = a.project_offer_id WHERE a.id = agreement_id AND a.to_id = app_user_id() AND a.status = 'PENDING' AND a.last_no = 1 AND unit_id = ANY(o.unit_ids)));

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
        -- For all brokers: only what stands there now, and never of a demo or to one.
        OR (NEW.project_offer_id IS NOT NULL AND (a.status <> 'ACTIVE' OR b.status <> 'ACTIVE' OR NOT EXISTS (SELECT 1 FROM project_offers po WHERE po.id = NEW.project_offer_id AND po.project_id = NEW.project_id AND po.owner_id = NEW.from_id AND po.ended_at IS NULL)))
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

-- An id that sorts by time (UUID v7), for what the database writes by itself.
CREATE FUNCTION app_uuid7() RETURNS uuid
  LANGUAGE sql VOLATILE SET search_path = public
  AS $$ SELECT encode(set_bit(set_bit(overlay(uuid_send(gen_random_uuid()) PLACING substring(int8send((extract(epoch FROM clock_timestamp()) * 1000)::bigint) FROM 3) FROM 1 FOR 6), 52, 1), 53, 1), 'hex')::uuid $$;

-- 3. "Jo broker apna grahak pehle register kare, grahak uska" (V3-9), of a project. The number stands there only as a keyed hash ----------------------------------
CREATE TABLE "project_claims" (
  "id" UUID NOT NULL DEFAULT app_uuid7(),
  "project_id" UUID NOT NULL,
  "agreement_id" UUID NOT NULL,
  "broker_id" UUID NOT NULL,
  "broker_name" TEXT NOT NULL,
  "customer_id" UUID,
  "customer_key" TEXT NOT NULL,
  -- From here on the builder knows name and number; before that only that there is somebody.
  "given_at" TIMESTAMPTZ(3),
  "is_test" BOOLEAN NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_claims_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "project_claims_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "project_claims_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "agreements"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "project_claims_broker_id_fkey" FOREIGN KEY ("broker_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "project_claims_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "broker_customers"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
-- Two brokers at the same second: the database keeps the first one, for good.
CREATE UNIQUE INDEX "project_claims_project_id_customer_key_key" ON "project_claims"("project_id", "customer_key");
CREATE INDEX "project_claims_agreement_id_created_at_idx" ON "project_claims"("agreement_id", "created_at");
CREATE INDEX "project_claims_broker_id_created_at_idx" ON "project_claims"("broker_id", "created_at");
CREATE INDEX "project_claims_customer_id_idx" ON "project_claims"("customer_id");
GRANT SELECT ON project_claims TO aangan_app;
ALTER TABLE project_claims ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY project_claims_own ON project_claims FOR SELECT TO aangan_app USING (broker_id = app_user_id() OR app_is_system() OR app_role() = 'SUPER_ADMIN');
CREATE POLICY project_claims_test_apart ON project_claims AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));

-- A customer that a broker gave is in the list of the company like any other one.
ALTER TABLE "project_leads" DROP CONSTRAINT "project_leads_source_check";
ALTER TABLE "project_leads" ADD CONSTRAINT "project_leads_source_check" CHECK (("source" = 'ASKED' AND "enquiry_id" IS NOT NULL) OR ("source" IN ('OWN', 'BROKER') AND "enquiry_id" IS NULL AND "name_encrypted" IS NOT NULL));

-- 4. What a broker sold of a project, with the commission as it was agreed that day. Only a record: Aangan takes and gives no money (V3-8, V4-7) ----------------------
CREATE TABLE "project_deals" (
  "id" UUID NOT NULL DEFAULT app_uuid7(),
  "project_id" UUID NOT NULL,
  "agreement_id" UUID NOT NULL,
  "claim_id" UUID NOT NULL,
  "unit_id" UUID NOT NULL,
  "unit_name" TEXT NOT NULL,
  "broker_id" UUID NOT NULL,
  "broker_name" TEXT NOT NULL,
  "price" DECIMAL(14,2),
  "fee_kind" TEXT NOT NULL,
  "fee" DECIMAL(12,2) NOT NULL,
  -- In rupees; NULL = a percent of a price that nobody wrote down.
  "amount" DECIMAL(14,2),
  "sold_at" TIMESTAMPTZ(3) NOT NULL,
  -- The company set the unit free again.
  "undone_at" TIMESTAMPTZ(3),
  -- Each side writes it down once: the builder that it was paid, the broker that it came.
  "paid_at" TIMESTAMPTZ(3),
  "got_at" TIMESTAMPTZ(3),
  "is_test" BOOLEAN NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_deals_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "project_deals_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "project_deals_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "agreements"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "project_deals_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "project_claims"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "project_deals_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "project_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "project_deals_broker_id_fkey" FOREIGN KEY ("broker_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "project_deals_one_idx" ON "project_deals"("unit_id") WHERE "undone_at" IS NULL;
CREATE INDEX "project_deals_project_id_id_idx" ON "project_deals"("project_id", "id");
CREATE INDEX "project_deals_agreement_id_idx" ON "project_deals"("agreement_id");
CREATE INDEX "project_deals_broker_id_id_idx" ON "project_deals"("broker_id", "id");
CREATE INDEX "project_deals_claim_id_idx" ON "project_deals"("claim_id");

CREATE FUNCTION project_deals_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  -- Two accounts of one broker made one, or a unit that is free again.
  IF pg_trigger_depth() > 1 AND to_jsonb(NEW) - ARRAY['broker_id', 'undone_at'] IS NOT DISTINCT FROM to_jsonb(OLD) - ARRAY['broker_id', 'undone_at'] THEN
    RETURN NEW;
  END IF;
  IF to_jsonb(NEW) - ARRAY['paid_at', 'got_at'] IS DISTINCT FROM to_jsonb(OLD) - ARRAY['paid_at', 'got_at'] OR OLD.undone_at IS NOT NULL
    OR (NEW.paid_at IS DISTINCT FROM OLD.paid_at AND (OLD.paid_at IS NOT NULL OR NOT (app_is_system() OR app_company_role() = 'OWNER')))
    OR (NEW.got_at IS DISTINCT FROM OLD.got_at AND (OLD.got_at IS NOT NULL OR NOT (app_is_system() OR NEW.broker_id = app_user_id()))) THEN
    RAISE EXCEPTION 'the record of a commission stays' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER project_deals_guard BEFORE UPDATE ON project_deals FOR EACH ROW EXECUTE FUNCTION project_deals_guard();

GRANT SELECT, UPDATE ON project_deals TO aangan_app;
ALTER TABLE project_deals ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY project_deals_read ON project_deals FOR SELECT TO aangan_app
  USING (broker_id = app_user_id() OR app_is_system() OR app_role() = 'SUPER_ADMIN' OR ((SELECT app_company_role()) = 'OWNER' AND project_id IN (SELECT p.id FROM projects p WHERE p.company_id = (SELECT app_company_id()))));
CREATE POLICY project_deals_update ON project_deals FOR UPDATE TO aangan_app
  USING (broker_id = app_user_id() OR app_is_system() OR ((SELECT app_company_role()) = 'OWNER' AND project_id IN (SELECT p.id FROM projects p WHERE p.company_id = (SELECT app_company_id()))));
CREATE POLICY project_deals_test_apart ON project_deals AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));

-- A sold unit whose buyer came from a broker, and that his agreement is about: once per unit.
CREATE FUNCTION project_deals_write(unit uuid, claim uuid) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = public
  AS $$
  INSERT INTO project_deals (project_id, agreement_id, claim_id, unit_id, unit_name, broker_id, broker_name, price, fee_kind, fee, amount, sold_at, is_test)
  SELECT u.project_id, c.agreement_id, c.id, u.id, u.name, c.broker_id, c.broker_name, u.price, v.fee_kind, v.fee,
    CASE WHEN v.fee_kind = 'AMOUNT' THEN v.fee ELSE round(u.price * v.fee / 100) END, COALESCE(u.sold_at, now()), c.is_test
  FROM project_units u JOIN project_leads l ON l.id = u.lead_id JOIN project_claims c ON c.project_id = u.project_id AND c.customer_key = l.customer_key AND c.given_at IS NOT NULL
    JOIN agreements a ON a.id = c.agreement_id JOIN agreement_versions v ON v.agreement_id = a.id AND v.no = a.agreed_no
  WHERE (u.id = unit OR c.id = claim) AND u.status = 'SOLD' AND u.deleted_at IS NULL
    AND (NOT EXISTS (SELECT 1 FROM agreement_units x WHERE x.agreement_id = a.id) OR EXISTS (SELECT 1 FROM agreement_units x WHERE x.agreement_id = a.id AND x.unit_id = u.id))
  ON CONFLICT DO NOTHING
$$;
CREATE FUNCTION project_units_deal() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF OLD.status = 'SOLD' AND NEW.status <> 'SOLD' THEN
    UPDATE project_deals SET undone_at = now() WHERE unit_id = NEW.id AND undone_at IS NULL;
  ELSIF NEW.status = 'SOLD' AND NEW.lead_id IS NOT NULL THEN
    PERFORM project_deals_write(NEW.id, NULL);
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER project_units_deal AFTER UPDATE ON project_units FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status OR NEW.lead_id IS DISTINCT FROM OLD.lead_id) EXECUTE FUNCTION project_units_deal();

-- 5. The broker: register, give, and see how far the builder is with them -------------------------------------------------------------------------------------
-- Which project he sells by this agreement now; NULL = none.
CREATE FUNCTION project_of_seller(agreement uuid) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT a.project_id FROM agreements a WHERE a.id = agreement AND a.to_id = app_user_id() AND a.kind = 'PROJECT' AND a.status = 'ACTIVE' AND a.valid_until > now() AND project_is_up(a.project_id)
$$;
-- As customer_claim (Phase 5.8), and THEIRS = the builder knows this customer already.
CREATE FUNCTION project_claim(agreement uuid, customer uuid, key text, day_start timestamptz, most int) RETURNS TABLE (state text, by_name text, at timestamptz)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  me uuid := app_user_id();
  project uuid := project_of_seller(agreement);
  c project_claims;
BEGIN
  IF project IS NULL OR NOT EXISTS (SELECT 1 FROM broker_customers b WHERE b.id = customer AND b.broker_id = me AND b.deleted_at IS NULL AND b.phone_encrypted IS NOT NULL) THEN
    RETURN QUERY SELECT 'GONE', NULL::text, NULL::timestamptz;
    RETURN;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('claims:' || me::text, 0));
  IF (SELECT count(*) FROM customer_claims x WHERE x.broker_id = me AND x.created_at >= day_start) + (SELECT count(*) FROM project_claims x WHERE x.broker_id = me AND x.created_at >= day_start)
    + (SELECT count(*) FROM customer_claim_tries t WHERE t.broker_id = me AND t.created_at >= day_start) >= most THEN
    RETURN QUERY SELECT 'FULL', NULL::text, NULL::timestamptz;
    RETURN;
  END IF;
  SELECT x.* INTO c FROM project_claims x WHERE x.project_id = project AND x.customer_key = key;
  IF c.id IS NULL AND EXISTS (SELECT 1 FROM project_leads l WHERE l.project_id = project AND l.customer_key = key) THEN
    INSERT INTO customer_claim_tries (broker_id) VALUES (me);
    RETURN QUERY SELECT 'THEIRS', NULL::text, NULL::timestamptz;
    RETURN;
  END IF;
  IF c.id IS NULL THEN
    INSERT INTO project_claims AS x (project_id, agreement_id, broker_id, broker_name, customer_id, customer_key, is_test)
      SELECT project, agreement, me, u.full_name, customer, key, u.is_test FROM users u WHERE u.id = me
      ON CONFLICT (project_id, customer_key) DO NOTHING RETURNING x.* INTO c;
    IF c.id IS NOT NULL THEN
      RETURN QUERY SELECT 'YOURS', c.broker_name, c.created_at;
      RETURN;
    END IF;
    SELECT x.* INTO c FROM project_claims x WHERE x.project_id = project AND x.customer_key = key;
  END IF;
  IF c.broker_id <> me THEN
    INSERT INTO customer_claim_tries (broker_id) VALUES (me);
  ELSIF c.agreement_id <> agreement THEN
    -- An agreement that ended and a new one: from now on he brings them by the new one.
    UPDATE project_claims x SET agreement_id = agreement WHERE x.id = c.id AND NOT EXISTS (SELECT 1 FROM project_deals d WHERE d.claim_id = x.id);
  END IF;
  RETURN QUERY SELECT CASE WHEN c.broker_id = me THEN 'SAME' ELSE 'TAKEN' END, c.broker_name, c.created_at;
END
$$;
-- He gives name and number to the builder. Came to the company by itself meanwhile = the same customer, not a second one. Gives the lead, or nothing.
CREATE FUNCTION project_claim_give(claim uuid, sealed_name text, sealed_phone text, keys text[]) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  c project_claims;
  there uuid;
BEGIN
  SELECT x.* INTO c FROM project_claims x WHERE x.id = claim AND x.broker_id = app_user_id() AND x.given_at IS NULL FOR UPDATE;
  IF c.id IS NULL OR project_of_seller(c.agreement_id) IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT l.id INTO there FROM project_leads l WHERE l.project_id = c.project_id AND l.customer_key = c.customer_key ORDER BY l.id LIMIT 1;
  IF there IS NULL THEN
    INSERT INTO project_leads (id, company_id, project_id, source, name_encrypted, phone_encrypted, search_keys, customer_key)
      SELECT app_uuid7(), p.company_id, p.id, 'BROKER', sealed_name, sealed_phone, keys, c.customer_key FROM projects p WHERE p.id = c.project_id RETURNING project_leads.id INTO there;
  END IF;
  UPDATE project_claims SET given_at = now() WHERE id = c.id;
  PERFORM project_deals_write(NULL, c.id);
  RETURN there;
END
$$;
-- How the builder stands with whom he gave, as long as he sells the project: never who looks after them or what is written about them.
CREATE FUNCTION project_claims_now(ids uuid[]) RETURNS TABLE (id uuid, status text, visit_at timestamptz, visit_state text, units jsonb)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT c.id, l.status, v.at, v.state,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('name', u.name, 'status', u.status) ORDER BY u.id) FROM project_units u JOIN project_leads x ON x.id = u.lead_id WHERE x.project_id = c.project_id AND x.customer_key = c.customer_key AND u.deleted_at IS NULL), '[]')
  FROM project_claims c
    JOIN agreements a ON a.id = c.agreement_id AND a.status = 'ACTIVE' AND a.valid_until > now() AND project_is_up(a.project_id)
    JOIN LATERAL (SELECT x.id, x.status FROM project_leads x WHERE x.project_id = c.project_id AND x.customer_key = c.customer_key ORDER BY x.id LIMIT 1) l ON true
    LEFT JOIN LATERAL (SELECT y.at, y.state FROM project_visits y JOIN project_leads x ON x.id = y.lead_id WHERE x.project_id = c.project_id AND x.customer_key = c.customer_key ORDER BY y.created_at DESC, y.id LIMIT 1) v ON true
  WHERE c.id = ANY(ids) AND c.broker_id = app_user_id() AND c.given_at IS NOT NULL
$$;

-- 6. The builder: which broker brought how many, and what they sold (P2). Only the owner of the company; of a customer who was not given only that there is one ----------
CREATE FUNCTION company_brokers() RETURNS TABLE (id uuid, broker_id uuid, name text, active boolean, projects int, registered int, given int, deals int, amount numeric, open_amount numeric, open_deals int)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  WITH own AS (SELECT p.id FROM projects p WHERE p.company_id = app_company_id() AND app_company_role() = 'OWNER'),
  a AS (SELECT x.to_id, (array_agg(x.id ORDER BY x.id DESC))[1] AS id, (array_agg(x.to_name ORDER BY x.id DESC))[1] AS name, count(DISTINCT x.project_id)::int AS projects,
      bool_or(x.status = 'ACTIVE' AND x.valid_until > now()) AS active
    FROM agreements x WHERE x.project_id IN (SELECT o.id FROM own o) AND x.accepted_at IS NOT NULL GROUP BY x.to_id),
  c AS (SELECT x.broker_id, count(*)::int AS registered, count(x.given_at)::int AS given FROM project_claims x WHERE x.project_id IN (SELECT o.id FROM own o) GROUP BY x.broker_id),
  d AS (SELECT x.broker_id, count(*)::int AS deals, sum(x.amount) AS amount, sum(x.amount) FILTER (WHERE x.paid_at IS NULL) AS open_amount, (count(*) FILTER (WHERE x.paid_at IS NULL))::int AS open_deals
    FROM project_deals x WHERE x.project_id IN (SELECT o.id FROM own o) AND x.undone_at IS NULL GROUP BY x.broker_id)
  SELECT a.id, a.to_id, a.name, a.active, a.projects, COALESCE(c.registered, 0), COALESCE(c.given, 0), COALESCE(d.deals, 0), COALESCE(d.amount, 0), COALESCE(d.open_amount, 0), COALESCE(d.open_deals, 0)
  FROM a LEFT JOIN c ON c.broker_id = a.to_id LEFT JOIN d ON d.broker_id = a.to_id
$$;
-- Which broker brought this customer: for whoever has the customer.
CREATE FUNCTION lead_brokers(ids uuid[]) RETURNS TABLE (id uuid, name text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT l.id, c.broker_name FROM project_leads l JOIN project_claims c ON c.project_id = l.project_id AND c.customer_key = l.customer_key AND c.given_at IS NOT NULL
  WHERE l.id = ANY(ids) AND l.company_id = app_company_id() AND (app_company_role() IN ('OWNER', 'MANAGER') OR l.assigned_to = app_user_id())
$$;
-- Whose open screens hear of a unit or a customer that a broker brought.
CREATE FUNCTION project_sellers(leads uuid[]) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT DISTINCT c.broker_id FROM project_leads l JOIN project_claims c ON c.project_id = l.project_id AND c.customer_key = l.customer_key AND c.given_at IS NOT NULL
  WHERE l.id = ANY(leads) AND l.company_id = app_company_id()
$$;

-- 7. Two accounts of one broker are made one: what he brought and sold goes along ---------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION broker_book_follow() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  UPDATE broker_customers SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_customer_notes SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_visits SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_deals SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_deal_payments SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_contacts SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_properties SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_notes SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_files SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE customer_needs SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE customer_claims SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE project_claims SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE project_deals SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  RETURN NULL;
END
$$;

REVOKE EXECUTE ON FUNCTION app_uuid7(), project_offers_guard(), project_offers_follow(), project_deals_guard(), project_deals_write(uuid, uuid), project_units_deal(), project_of_seller(uuid), project_claim(uuid, uuid, text, timestamptz, int), project_claim_give(uuid, text, text, text[]), project_claims_now(uuid[]), company_brokers(), lead_brokers(uuid[]), project_sellers(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION project_of_seller(uuid), project_claim(uuid, uuid, text, timestamptz, int), project_claim_give(uuid, text, text, text[]), project_claims_now(uuid[]), company_brokers(), lead_brokers(uuid[]), project_sellers(uuid[]) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON project_offers, project_claims, project_deals FROM anon, authenticated;
    REVOKE ALL ON FUNCTION app_uuid7(), project_offers_guard(), project_offers_follow(), project_deals_guard(), project_deals_write(uuid, uuid), project_units_deal(), project_of_seller(uuid), project_claim(uuid, uuid, text, timestamptz, int), project_claim_give(uuid, text, text, text[]), project_claims_now(uuid[]), company_brokers(), lead_brokers(uuid[]), project_sellers(uuid[]) FROM anon, authenticated;
  END IF;
END
$$;

-- 9. "Which company, which role" are asked several times in every question of a builder: in plpgsql a connection keeps their plan, in sql it is made anew each time ----
CREATE OR REPLACE FUNCTION app_company_id() RETURNS uuid
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  RETURN (
    SELECT c.id FROM companies c WHERE c.owner_id = app_user_id()
    UNION ALL
    SELECT m.company_id FROM company_members m JOIN companies c ON c.id = m.company_id JOIN users u ON u.id = c.owner_id JOIN users own ON own.id = m.user_id
      WHERE m.user_id = app_user_id() AND m.left_at IS NULL AND own.status = 'ACTIVE' AND u.status IN ('ACTIVE', 'DEMO')
    LIMIT 1
  );
END
$$;
CREATE OR REPLACE FUNCTION app_company_role() RETURNS text
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  RETURN (
    SELECT 'OWNER' FROM companies c WHERE c.owner_id = app_user_id()
    UNION ALL
    SELECT m.role FROM company_members m JOIN companies c ON c.id = m.company_id JOIN users u ON u.id = c.owner_id JOIN users own ON own.id = m.user_id
      WHERE m.user_id = app_user_id() AND m.left_at IS NULL AND own.status = 'ACTIVE' AND u.status IN ('ACTIVE', 'DEMO')
    LIMIT 1
  );
END
$$;
