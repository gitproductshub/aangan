-- Broker Network (P4 Network, V3-9, V3-11, V4-2, V4-8; Phase 5.7): a broker puts a property in for all brokers, with the terms fixed beforehand; another broker
-- says "Interested", and gets it by an agreement of Phase 3.9. Only added; indexes, checks and rules are made wider. The same on Supabase and plain PostgreSQL.

-- 1. The doors of a property (V3-3): one that is Live stands on the website, unless its broker keeps it off ------------------------------------------------
ALTER TABLE "listings" ADD COLUMN "off_website" BOOLEAN NOT NULL DEFAULT false;
-- It says who may see it, not what it is: what was approved stays approved.
CREATE OR REPLACE FUNCTION listing_look(l listings) RETURNS text
  LANGUAGE sql STABLE
  AS $$
  SELECT md5(
    (jsonb_strip_nulls(to_jsonb(l)) - ARRAY['owner_id', 'price', 'deposit', 'status', 'step', 'sent_at', 'deleted_at', 'created_at', 'updated_at', 'approved_at', 'live_until', 'confirmed_at', 'negotiating', 'sold_at', 'reject_reason', 'approved_look', 'is_test', 'owner_away', 'left_times', 'low', 'pincode', 'off_website'])::text
    || COALESCE((SELECT string_agg(f.id::text, ',' ORDER BY f.kind, f.position, f.id) FROM listing_files f WHERE f.listing_id = l.id AND f.deleted_at IS NULL), '')
  )
$$;
DROP POLICY listings_market ON listings;
CREATE POLICY listings_market ON listings FOR SELECT TO aangan_app USING (
  (SELECT app_market()) AND deleted_at IS NULL AND NOT owner_away AND NOT off_website
  AND ((status = 'LIVE' AND live_until > now() AND confirmed_at > now() - interval '18 days') OR (status = 'SOLD' AND sold_at > now() - interval '30 days'))
);

-- 2. What stands in the network, and on which terms -------------------------------------------------------------------------------------------------------------
-- access: OPEN = every broker who is interested gets it at once; ASK = its broker says yes to each; FIVE = the first five get it. The terms never change
-- (V3-9 "no bargaining later"): taken out and put in again is a new row. terms_at / money_at / line: his own two ticks and Aangan's words, as in agreement_events.
CREATE TABLE "network_offers" (
  "id" UUID NOT NULL,
  "listing_id" UUID NOT NULL,
  "owner_id" UUID NOT NULL,
  "fee_kind" TEXT NOT NULL,
  "fee" DECIMAL(12,2) NOT NULL,
  "days" SMALLINT NOT NULL,
  "words" TEXT,
  "access" TEXT NOT NULL,
  "terms_at" TIMESTAMPTZ(3) NOT NULL,
  "money_at" TIMESTAMPTZ(3) NOT NULL,
  "line" TEXT NOT NULL,
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ended_at" TIMESTAMPTZ(3),
  CONSTRAINT "network_offers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "network_offers_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "network_offers_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "network_offers_access_check" CHECK ("access" IN ('OPEN', 'ASK', 'FIVE')),
  CONSTRAINT "network_offers_fee_check" CHECK ("fee_kind" IN ('PERCENT', 'AMOUNT') AND "fee" > 0 AND ("fee_kind" = 'AMOUNT' OR "fee" <= 100) AND "days" BETWEEN 1 AND 365)
);
CREATE UNIQUE INDEX "network_offers_one_open_idx" ON "network_offers"("listing_id") WHERE "ended_at" IS NULL;
CREATE INDEX "network_offers_listing_id_idx" ON "network_offers"("listing_id");
CREATE INDEX "network_offers_owner_id_id_idx" ON "network_offers"("owner_id", "id");

CREATE FUNCTION network_offers_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  l record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT x.owner_id, x.is_test, x.status, u.role INTO l FROM listings x JOIN users u ON u.id = x.owner_id WHERE x.id = NEW.listing_id AND x.deleted_at IS NULL AND NOT x.owner_away;
    IF l.owner_id IS DISTINCT FROM NEW.owner_id OR l.role <> 'BROKER' OR l.status NOT IN ('WAITING', 'LIVE') THEN
      RAISE EXCEPTION 'only his own property that was sent' USING ERRCODE = 'check_violation';
    END IF;
    NEW.is_test := l.is_test;
    NEW.ended_at := NULL;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['access', 'ended_at', 'owner_id']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['access', 'ended_at', 'owner_id']) OR (OLD.ended_at IS NOT NULL AND (NEW.ended_at, NEW.access) IS DISTINCT FROM (OLD.ended_at, OLD.access))
    -- Only together with the property (network_offers_follow).
    OR (NEW.owner_id <> OLD.owner_id AND pg_trigger_depth() < 2) THEN
    RAISE EXCEPTION 'the terms in the network stay' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER network_offers_guard BEFORE INSERT OR UPDATE ON network_offers FOR EACH ROW EXECUTE FUNCTION network_offers_guard();

-- The property has another owner now: two accounts of one broker made one = it stays in the network; else it is out, and a customer has it on the website.
CREATE FUNCTION network_offers_follow() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM users u WHERE u.id = OLD.owner_id AND u.merged_into_id = NEW.owner_id) THEN
    UPDATE network_offers SET owner_id = NEW.owner_id WHERE listing_id = NEW.id AND owner_id = OLD.owner_id;
  ELSE
    UPDATE network_offers SET ended_at = now() WHERE listing_id = NEW.id AND ended_at IS NULL;
    UPDATE listings SET off_website = false WHERE id = NEW.id AND off_website AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = NEW.owner_id AND u.role = 'BROKER');
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER network_offers_follow AFTER UPDATE OF owner_id ON listings FOR EACH ROW WHEN (NEW.owner_id <> OLD.owner_id) EXECUTE FUNCTION network_offers_follow();

GRANT SELECT, INSERT, UPDATE ON network_offers TO aangan_app;
ALTER TABLE network_offers ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY network_offers_read ON network_offers FOR SELECT TO aangan_app USING (app_can_access_user(owner_id) OR (ended_at IS NULL AND (SELECT app_market()) AND app_role() = 'BROKER'));
CREATE POLICY network_offers_insert ON network_offers FOR INSERT TO aangan_app WITH CHECK (owner_id = app_user_id());
CREATE POLICY network_offers_update ON network_offers FOR UPDATE TO aangan_app USING (app_can_access_user(owner_id)) WITH CHECK (app_can_access_user(owner_id));
CREATE POLICY network_offers_test_apart ON network_offers AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));

-- Every broker finds the ones in the network (V3-3 "all brokers of Aangan, not on the website"); how much of it he is told the server decides.
CREATE POLICY listings_network ON listings FOR SELECT TO aangan_app USING (
  (SELECT app_market()) AND app_role() = 'BROKER' AND deleted_at IS NULL AND NOT owner_away
  AND status = 'LIVE' AND live_until > now() AND confirmed_at > now() - interval '18 days'
  AND (id, owner_id) IN (SELECT o.listing_id, o.owner_id FROM network_offers o WHERE o.ended_at IS NULL)
);

-- 3. NETWORK: from = the broker who put it in, to = the one who is interested. He says yes to the terms, then the other one (or he said it beforehand) ------------
ALTER TABLE "agreements" ADD COLUMN "offer_id" UUID;
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "network_offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "agreements_offer_id_idx" ON "agreements"("offer_id");
ALTER TABLE "agreements" DROP CONSTRAINT "agreements_kind_check";
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_kind_check" CHECK ("kind" IN ('OWNER_BROKER', 'FOR_OWNER', 'BROKER_BROKER', 'NETWORK') AND ("kind" = 'NETWORK') = ("offer_id" IS NOT NULL));
DROP INDEX "agreements_one_open_idx";
CREATE UNIQUE INDEX "agreements_one_open_idx" ON "agreements"("listing_id", "kind") WHERE "kind" NOT IN ('BROKER_BROKER', 'NETWORK') AND ("status" IN ('PENDING', 'COUNTER') OR ("status" = 'ACTIVE' AND "kind" = 'OWNER_BROKER'));
-- One broker has the same property once, however he got it.
DROP INDEX "agreements_one_each_idx";
CREATE UNIQUE INDEX "agreements_one_each_idx" ON "agreements"("listing_id", "to_id") WHERE "kind" IN ('BROKER_BROKER', 'NETWORK') AND "status" IN ('PENDING', 'COUNTER', 'ACTIVE');
DROP POLICY agreements_insert ON agreements;
CREATE POLICY agreements_insert ON agreements FOR INSERT TO aangan_app WITH CHECK (CASE WHEN kind = 'NETWORK' THEN to_id ELSE from_id END = app_user_id());

-- The yes that was given beforehand stands in the record with the ticks of that day, by nobody.
ALTER TABLE "agreement_events" DROP CONSTRAINT "agreement_events_ticks_check";
ALTER TABLE "agreement_events" ADD CONSTRAINT "agreement_events_ticks_check" CHECK ("what" NOT IN ('SENT', 'COUNTER', 'ACCEPTED') OR (("by_id" IS NOT NULL OR "what" = 'ACCEPTED') AND "terms_at" IS NOT NULL AND "money_at" IS NOT NULL AND "line" IS NOT NULL));
DROP POLICY agreement_events_insert ON agreement_events;
CREATE POLICY agreement_events_insert ON agreement_events FOR INSERT TO aangan_app
  WITH CHECK (EXISTS (SELECT 1 FROM agreements a WHERE a.id = agreement_id AND (by_id = app_user_id() OR (by_id IS NULL AND (what IN ('EXPIRED', 'ENDED', 'WITHDRAWN') OR (what = 'ACCEPTED' AND a.kind = 'NETWORK' AND a.to_id = app_user_id()))))));

-- How many brokers have it from the network now ("3 of 5"); nobody is told who.
CREATE FUNCTION network_taken(offers uuid[]) RETURNS TABLE (id uuid, n bigint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT a.offer_id, count(*) FROM agreements a WHERE a.offer_id = ANY (offers) AND a.status = 'ACTIVE' AND a.valid_until > now() GROUP BY 1
$$;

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
    SELECT owner_id, is_test, status INTO l FROM listings WHERE id = NEW.listing_id AND deleted_at IS NULL AND NOT owner_away;
    SELECT full_name, role, is_test, status INTO a FROM users WHERE id = NEW.from_id;
    SELECT full_name, role, is_test, status INTO b FROM users WHERE id = NEW.to_id;
    IF l.owner_id IS DISTINCT FROM NEW.from_id OR a.is_test <> l.is_test OR b.is_test <> l.is_test OR b.status NOT IN ('ACTIVE', 'DEMO')
      OR (NEW.kind IN ('OWNER_BROKER', 'BROKER_BROKER', 'NETWORK') AND (b.role <> 'BROKER' OR l.status <> 'LIVE' OR (NEW.kind <> 'OWNER_BROKER') <> (a.role = 'BROKER')))
      -- In a demo a broker sees only a glimpse of the network (V3-11); and only what stands there now.
      OR (NEW.kind = 'NETWORK' AND (b.status <> 'ACTIVE' OR NOT EXISTS (SELECT 1 FROM network_offers x WHERE x.id = NEW.offer_id AND x.listing_id = NEW.listing_id AND x.owner_id = NEW.from_id AND x.ended_at IS NULL)))
      OR (NEW.kind = 'FOR_OWNER' AND (l.status <> 'DRAFT' OR NOT EXISTS (
        SELECT 1 FROM helper_links h WHERE h.listing_id = NEW.listing_id AND h.helper_id = NEW.from_id AND h.owner_id = NEW.to_id AND h.closed_at IS NULL))) THEN
      RAISE EXCEPTION 'no agreement between these two about this property' USING ERRCODE = 'check_violation';
    END IF;
    NEW.number := nextval('agreement_number');
    NEW.from_name := a.full_name;
    NEW.to_name := b.full_name;
    NEW.is_test := l.is_test;
    NEW.status := 'PENDING';
    NEW.last_no := 1;
    NEW.agreed_no := NULL;
    NEW.turn_id := CASE WHEN NEW.kind = 'NETWORK' THEN NEW.from_id ELSE NEW.to_id END;
    NEW.accepted_at := NULL;
    NEW.valid_until := NULL;
    NEW.ended_at := NULL;
    RETURN NEW;
  END IF;
  IF (NEW.number, NEW.kind, NEW.listing_id, NEW.offer_id, NEW.from_name, NEW.to_name, NEW.is_test, NEW.created_at) IS DISTINCT FROM (OLD.number, OLD.kind, OLD.listing_id, OLD.offer_id, OLD.from_name, OLD.to_name, OLD.is_test, OLD.created_at)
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

-- 4. What it opens: the same as an agreement between two brokers ------------------------------------------------------------------------------------------------
DROP POLICY listings_shared ON listings;
CREATE POLICY listings_shared ON listings FOR SELECT TO aangan_app USING (
  (SELECT app_market()) AND deleted_at IS NULL AND NOT owner_away AND (
    (status <> 'DRAFT' AND (id, owner_id) IN (SELECT a.listing_id, a.from_id FROM agreements a WHERE a.to_id = app_user_id() AND a.kind IN ('OWNER_BROKER', 'BROKER_BROKER', 'NETWORK') AND a.status = 'ACTIVE' AND a.valid_until > now()))
    OR (id, owner_id) IN (SELECT a.listing_id, a.from_id FROM agreements a WHERE a.to_id = app_user_id() AND a.kind = 'FOR_OWNER' AND a.status = 'PENDING' AND a.answer_by > now())
  )
);
CREATE OR REPLACE FUNCTION agreement_phone(agreement uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT u.phone_encrypted::text FROM agreements a JOIN users u ON u.id = CASE WHEN a.from_id = app_user_id() THEN a.to_id ELSE a.from_id END
  WHERE a.id = agreement AND app_user_id() IN (a.from_id, a.to_id) AND a.kind IN ('OWNER_BROKER', 'BROKER_BROKER', 'NETWORK') AND a.status = 'ACTIVE' AND a.valid_until > now() AND u.status IN ('ACTIVE', 'DEMO')
$$;

-- 5. A property of the private diary that he put on Aangan with one tap: which one it became there ("Ek click me private -> Public ya Broker Network") ------------
ALTER TABLE "broker_properties" ADD COLUMN "listing_id" UUID;
ALTER TABLE "broker_properties" ADD CONSTRAINT "broker_properties_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "broker_properties_listing_id_idx" ON "broker_properties"("listing_id");

-- 6. A fourth test broker, in a demo that does not end: what a demo sees of the network ---------------------------------------------------------------------------
INSERT INTO "users" ("id", "role", "status", "full_name", "email", "email_normalized", "city", "is_test", "updated_at")
VALUES ('01992900-0000-7000-8000-000000000023', 'BROKER', 'DEMO', 'Test Broker 4', 'broker4@test.aangan.invalid', 'broker4@test.aangan.invalid', 'Junagadh', true, now());

REVOKE EXECUTE ON FUNCTION network_offers_guard(), network_offers_follow(), network_taken(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION network_taken(uuid[]) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON network_offers FROM anon, authenticated;
    REVOKE ALL ON FUNCTION network_offers_guard(), network_offers_follow(), network_taken(uuid[]) FROM anon, authenticated;
  END IF;
END
$$;
