-- Broker to broker (P4 Network, V3-8, V4-2; Phase 5.6): one more kind of the agreements of Phase 3.9, a short ID of a broker, and two marks on an
-- agreement ("deal done", "commission received"). Only added; one index and two checks are made wider. Runs the same on Supabase and plain PostgreSQL.

-- 1. BROKER_BROKER: a broker gives a Live property of his to another broker. The commission is a part of his own one, or rupees ------------------------
ALTER TABLE "agreements" DROP CONSTRAINT "agreements_kind_check";
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_kind_check" CHECK ("kind" IN ('OWNER_BROKER', 'FOR_OWNER', 'BROKER_BROKER'));
-- An owner has one broker at a time; a broker can give the same property to many others, but to each one only once at a time.
DROP INDEX "agreements_one_open_idx";
CREATE UNIQUE INDEX "agreements_one_open_idx" ON "agreements"("listing_id", "kind") WHERE "kind" <> 'BROKER_BROKER' AND ("status" IN ('PENDING', 'COUNTER') OR ("status" = 'ACTIVE' AND "kind" = 'OWNER_BROKER'));
CREATE UNIQUE INDEX "agreements_one_each_idx" ON "agreements"("listing_id", "to_id") WHERE "kind" = 'BROKER_BROKER' AND "status" IN ('PENDING', 'COUNTER', 'ACTIVE');

-- 2. The two marks of V3-8: only a record, never a payment. Each side says it once --------------------------------------------------------------------
ALTER TABLE "agreement_events" DROP CONSTRAINT "agreement_events_what_check";
ALTER TABLE "agreement_events" ADD CONSTRAINT "agreement_events_what_check" CHECK ("what" IN ('SENT', 'COUNTER', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED', 'ENDED', 'DEAL_DONE', 'FEE_PAID'));
CREATE UNIQUE INDEX "agreement_events_marks_idx" ON "agreement_events"("agreement_id", "by_id", "what") WHERE "what" IN ('DEAL_DONE', 'FEE_PAID');

-- 3. A broker's short ID ("naam ya ID se"): six digits, easy to say on the phone. It says nothing about his account and never changes ------------------------
ALTER TABLE "broker_profiles" ADD COLUMN "code" INTEGER;
CREATE FUNCTION broker_code() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  made integer;
BEGIN
  LOOP
    made := 100000 + floor(random() * 900000)::integer;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM broker_profiles p WHERE p.code = made);
  END LOOP;
  RETURN made;
END
$$;
DO $$
DECLARE
  p record;
BEGIN
  FOR p IN SELECT id FROM broker_profiles LOOP
    UPDATE broker_profiles SET code = broker_code() WHERE id = p.id;
  END LOOP;
END
$$;
ALTER TABLE "broker_profiles" ALTER COLUMN "code" SET NOT NULL, ALTER COLUMN "code" SET DEFAULT 0;
CREATE UNIQUE INDEX "broker_profiles_code_key" ON "broker_profiles"("code");
CREATE FUNCTION broker_profiles_code() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  NEW.code := CASE WHEN TG_OP = 'INSERT' THEN broker_code() ELSE OLD.code END;
  RETURN NEW;
END
$$;
CREATE TRIGGER broker_profiles_code BEFORE INSERT OR UPDATE ON broker_profiles FOR EACH ROW EXECUTE FUNCTION broker_profiles_code();

-- 4. What the database itself watches: also between two brokers -------------------------------------------------------------------------------------------
-- Only the broker whose property it is gives it on: one that an owner lent him by an agreement stays with him.
CREATE OR REPLACE FUNCTION agreements_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  l record;
  a record;
  b record;
  admin boolean := app_is_system() OR COALESCE(app_role(), '') = 'SUPER_ADMIN';
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT owner_id, is_test, status INTO l FROM listings WHERE id = NEW.listing_id AND deleted_at IS NULL AND NOT owner_away;
    SELECT full_name, role, is_test, status INTO a FROM users WHERE id = NEW.from_id;
    SELECT full_name, role, is_test, status INTO b FROM users WHERE id = NEW.to_id;
    IF l.owner_id IS DISTINCT FROM NEW.from_id OR a.is_test <> l.is_test OR b.is_test <> l.is_test OR b.status NOT IN ('ACTIVE', 'DEMO')
      OR (NEW.kind IN ('OWNER_BROKER', 'BROKER_BROKER') AND (b.role <> 'BROKER' OR l.status <> 'LIVE' OR (NEW.kind = 'BROKER_BROKER') <> (a.role = 'BROKER')))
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
    NEW.turn_id := NEW.to_id;
    NEW.accepted_at := NULL;
    NEW.valid_until := NULL;
    NEW.ended_at := NULL;
    RETURN NEW;
  END IF;
  IF (NEW.number, NEW.kind, NEW.listing_id, NEW.from_name, NEW.to_name, NEW.is_test, NEW.created_at) IS DISTINCT FROM (OLD.number, OLD.kind, OLD.listing_id, OLD.from_name, OLD.to_name, OLD.is_test, OLD.created_at)
    OR ((NEW.from_id, NEW.to_id) IS DISTINCT FROM (OLD.from_id, OLD.to_id) AND NOT admin)
    -- What is over stays over (only two accounts of one person are made one).
    OR (OLD.status IN ('REJECTED', 'EXPIRED', 'WITHDRAWN', 'ENDED') AND (NEW.status, NEW.last_no, NEW.agreed_no, NEW.turn_id, NEW.accepted_at, NEW.valid_until, NEW.ended_at) IS DISTINCT FROM (OLD.status, OLD.last_no, OLD.agreed_no, OLD.turn_id, OLD.accepted_at, OLD.valid_until, OLD.ended_at))
    OR (NEW.accepted_at IS DISTINCT FROM OLD.accepted_at AND NEW.agreed_no IS NOT DISTINCT FROM OLD.agreed_no)
    OR (NEW.valid_until IS DISTINCT FROM OLD.valid_until AND NEW.agreed_no IS NOT DISTINCT FROM OLD.agreed_no) THEN
    RAISE EXCEPTION 'the record of an agreement stays' USING ERRCODE = 'check_violation';
  END IF;
  -- Both said yes to the same version: the one wrote it, the other one accepted exactly this one, and it was his turn.
  IF NEW.agreed_no IS DISTINCT FROM OLD.agreed_no OR (NEW.status = 'ACTIVE' AND OLD.status <> 'ACTIVE') THEN
    IF NEW.agreed_no IS DISTINCT FROM OLD.last_no OR NEW.last_no <> OLD.last_no OR OLD.turn_id IS DISTINCT FROM app_user_id() OR OLD.answer_by <= now() OR NOT EXISTS (
      SELECT 1 FROM agreement_versions v JOIN agreement_events e ON e.agreement_id = v.agreement_id AND e.no = v.no AND e.what = 'ACCEPTED' AND e.by_id = app_user_id()
      WHERE v.agreement_id = NEW.id AND v.no = NEW.agreed_no AND v.by_id <> app_user_id()) THEN
      RAISE EXCEPTION 'both have to accept the same version' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- 5. What it opens -------------------------------------------------------------------------------------------------------------------------------------------
-- The property only while it is active. What of it goes to another broker the server decides (never the address, the papers or anything about its owner).
DROP POLICY listings_shared ON listings;
CREATE POLICY listings_shared ON listings FOR SELECT TO aangan_app USING (
  (SELECT app_market()) AND deleted_at IS NULL AND NOT owner_away AND (
    (status <> 'DRAFT' AND (id, owner_id) IN (SELECT a.listing_id, a.from_id FROM agreements a WHERE a.to_id = app_user_id() AND a.kind IN ('OWNER_BROKER', 'BROKER_BROKER') AND a.status = 'ACTIVE' AND a.valid_until > now()))
    OR (id, owner_id) IN (SELECT a.listing_id, a.from_id FROM agreements a WHERE a.to_id = app_user_id() AND a.kind = 'FOR_OWNER' AND a.status = 'PENDING' AND a.answer_by > now())
  )
);
-- The number of the other one: between two brokers it is the broker's own, never the one of the owner of the property. Enquiries stay with the broker
-- who put it in (listing_contact is not changed).
CREATE OR REPLACE FUNCTION agreement_phone(agreement uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT u.phone_encrypted::text FROM agreements a JOIN users u ON u.id = CASE WHEN a.from_id = app_user_id() THEN a.to_id ELSE a.from_id END
  WHERE a.id = agreement AND app_user_id() IN (a.from_id, a.to_id) AND a.kind IN ('OWNER_BROKER', 'BROKER_BROKER') AND a.status = 'ACTIVE' AND a.valid_until > now() AND u.status IN ('ACTIVE', 'DEMO')
$$;

REVOKE EXECUTE ON FUNCTION broker_code(), broker_profiles_code() FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION broker_code(), broker_profiles_code() FROM anon, authenticated;
  END IF;
END
$$;
