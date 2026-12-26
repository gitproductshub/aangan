-- What a customer looks for goes to another broker by agreement (P4 Network "Grahak ki requirement dusre dalal ko", V4-2), and who registers a customer first
-- for a property has him (V3-9, V4-8; Phase 5.8). Only added; checks and rules are made wider. The same on Supabase and plain PostgreSQL.

-- 1. NEED: from = the broker who has the customer, to = the one who shall find a property. There is no property yet; what is looked for stands in the version ------
ALTER TABLE "agreements" ALTER COLUMN "listing_id" DROP NOT NULL;
ALTER TABLE "agreements" DROP CONSTRAINT "agreements_kind_check";
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_kind_check" CHECK ("kind" IN ('OWNER_BROKER', 'FOR_OWNER', 'BROKER_BROKER', 'NETWORK', 'NEED') AND ("kind" = 'NETWORK') = ("offer_id" IS NOT NULL) AND ("kind" = 'NEED') = ("listing_id" IS NULL));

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

CREATE OR REPLACE FUNCTION agreement_phone(agreement uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT u.phone_encrypted::text FROM agreements a JOIN users u ON u.id = CASE WHEN a.from_id = app_user_id() THEN a.to_id ELSE a.from_id END
  WHERE a.id = agreement AND app_user_id() IN (a.from_id, a.to_id) AND a.kind IN ('OWNER_BROKER', 'BROKER_BROKER', 'NETWORK', 'NEED') AND a.status = 'ACTIVE' AND a.valid_until > now() AND u.status IN ('ACTIVE', 'DEMO')
$$;

-- Which customer of his book it is about: only the broker who sent it ever reads this.
CREATE TABLE "customer_needs" (
  "agreement_id" UUID NOT NULL,
  "broker_id" UUID NOT NULL,
  "customer_id" UUID NOT NULL,
  CONSTRAINT "customer_needs_pkey" PRIMARY KEY ("agreement_id"),
  CONSTRAINT "customer_needs_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "customer_needs_broker_id_fkey" FOREIGN KEY ("broker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "customer_needs_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "broker_customers"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "customer_needs_customer_id_idx" ON "customer_needs"("customer_id");
CREATE INDEX "customer_needs_broker_id_idx" ON "customer_needs"("broker_id");
GRANT SELECT, INSERT ON customer_needs TO aangan_app;
ALTER TABLE customer_needs ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY customer_needs_own ON customer_needs FOR ALL TO aangan_app USING (broker_id = app_user_id())
  WITH CHECK (broker_id = app_user_id() AND EXISTS (SELECT 1 FROM broker_customers c WHERE c.id = customer_id) AND EXISTS (SELECT 1 FROM agreements a WHERE a.id = agreement_id AND a.kind = 'NEED' AND a.from_id = app_user_id()));

-- 2. "Ye grahak pehle se X ne register kiya hai" (V3-9) -----------------------------------------------------------------------------------------------------------
-- customer_key: a keyed hash of property + number, so the same person at two properties can not be recognised, and nobody reads a number here.
-- Nothing is ever changed or deleted: the app may only read it, and customer_claim() writes. customer_id: the book of its own broker.
CREATE TABLE "customer_claims" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "listing_id" UUID NOT NULL,
  "broker_id" UUID NOT NULL,
  "broker_name" TEXT NOT NULL,
  "customer_id" UUID,
  "customer_key" TEXT NOT NULL,
  "is_test" BOOLEAN NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_claims_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customer_claims_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "customer_claims_broker_id_fkey" FOREIGN KEY ("broker_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "customer_claims_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "broker_customers"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
-- Two brokers at the same second: the database keeps the first one, for good.
CREATE UNIQUE INDEX "customer_claims_listing_id_customer_key_key" ON "customer_claims"("listing_id", "customer_key");
CREATE INDEX "customer_claims_broker_id_created_at_idx" ON "customer_claims"("broker_id", "created_at");
CREATE INDEX "customer_claims_customer_id_idx" ON "customer_claims"("customer_id");
GRANT SELECT ON customer_claims TO aangan_app;
ALTER TABLE customer_claims ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY customer_claims_own ON customer_claims FOR SELECT TO aangan_app USING (broker_id = app_user_id());
CREATE POLICY customer_claims_test_apart ON customer_claims AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));

-- Somebody else asked for a customer who is registered already: counted, so nobody tries out numbers all day.
CREATE TABLE "customer_claim_tries" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "broker_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_claim_tries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customer_claim_tries_broker_id_fkey" FOREIGN KEY ("broker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "customer_claim_tries_broker_id_created_at_idx" ON "customer_claim_tries"("broker_id", "created_at");
ALTER TABLE customer_claim_tries ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;

-- A property of a broker is his to sell, and of the brokers who have it from him by agreement now.
CREATE FUNCTION may_claim(listing uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT app_role() = 'BROKER' AND EXISTS (
    SELECT 1 FROM listings l JOIN users u ON u.id = l.owner_id AND u.role = 'BROKER'
    WHERE l.id = listing AND l.deleted_at IS NULL AND NOT l.owner_away AND l.is_test = app_is_test() AND (l.owner_id = app_user_id() OR (l.status <> 'DRAFT' AND EXISTS (
      SELECT 1 FROM agreements a WHERE a.listing_id = l.id AND a.from_id = l.owner_id AND a.to_id = app_user_id() AND a.kind IN ('BROKER_BROKER', 'NETWORK') AND a.status = 'ACTIVE' AND a.valid_until > now())))
  )
$$;

-- YOURS = registered now, SAME = he had him already, TAKEN = another broker was first (his name and when), FULL = enough for one day, GONE = not his to register.
CREATE FUNCTION customer_claim(listing uuid, customer uuid, key text, day_start timestamptz, most int) RETURNS TABLE (state text, by_name text, at timestamptz)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  me uuid := app_user_id();
  c customer_claims;
BEGIN
  IF NOT may_claim(listing) OR NOT EXISTS (SELECT 1 FROM listings l WHERE l.id = listing AND l.status = 'LIVE')
    OR NOT EXISTS (SELECT 1 FROM broker_customers b WHERE b.id = customer AND b.broker_id = me AND b.deleted_at IS NULL AND b.phone_encrypted IS NOT NULL) THEN
    RETURN QUERY SELECT 'GONE', NULL::text, NULL::timestamptz;
    RETURN;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('claims:' || me::text, 0));
  IF (SELECT count(*) FROM customer_claims x WHERE x.broker_id = me AND x.created_at >= day_start) + (SELECT count(*) FROM customer_claim_tries t WHERE t.broker_id = me AND t.created_at >= day_start) >= most THEN
    RETURN QUERY SELECT 'FULL', NULL::text, NULL::timestamptz;
    RETURN;
  END IF;
  INSERT INTO customer_claims AS x (listing_id, broker_id, broker_name, customer_id, customer_key, is_test)
    SELECT listing, me, u.full_name, customer, key, u.is_test FROM users u WHERE u.id = me
    ON CONFLICT (listing_id, customer_key) DO NOTHING RETURNING x.* INTO c;
  IF c.id IS NOT NULL THEN
    RETURN QUERY SELECT 'YOURS', c.broker_name, c.created_at;
    RETURN;
  END IF;
  SELECT x.* INTO c FROM customer_claims x WHERE x.listing_id = listing AND x.customer_key = key;
  IF c.broker_id <> me THEN
    INSERT INTO customer_claim_tries (broker_id) VALUES (me);
  END IF;
  RETURN QUERY SELECT CASE WHEN c.broker_id = me THEN 'SAME' ELSE 'TAKEN' END, c.broker_name, c.created_at;
END
$$;

-- Who registered somebody for this property, and when: for the brokers who sell it and for Super Admin. Never who the customer is, or his number.
CREATE FUNCTION claims_of(listing uuid) RETURNS TABLE (id uuid, broker_id uuid, broker_name text, at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT x.id, x.broker_id, x.broker_name, x.created_at FROM customer_claims x WHERE x.listing_id = listing AND (may_claim(listing) OR app_role() = 'SUPER_ADMIN')
$$;

-- 3. Two accounts of one broker are made one: his book goes along, with what hangs on it --------------------------------------------------------------------------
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
  RETURN NULL;
END
$$;

REVOKE EXECUTE ON FUNCTION may_claim(uuid), customer_claim(uuid, uuid, text, timestamptz, int), claims_of(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION may_claim(uuid), customer_claim(uuid, uuid, text, timestamptz, int), claims_of(uuid) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON customer_needs, customer_claims, customer_claim_tries FROM anon, authenticated;
    REVOKE ALL ON FUNCTION may_claim(uuid), customer_claim(uuid, uuid, text, timestamptz, int), claims_of(uuid) FROM anon, authenticated;
  END IF;
END
$$;
