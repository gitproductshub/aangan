-- What everybody sees of a broker (P4 "Broker profile", V3-6 "Itni property biki", V4-8 "city + area"; Phase 5.1). Only added: two tables, two
-- functions, a third test broker. Runs the same on Supabase and plain PostgreSQL.

-- 1. The profile and the areas -----------------------------------------------------------------------------------------------------
CREATE TABLE "broker_profiles" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "office" TEXT,
  "address" TEXT,
  "since_year" SMALLINT,
  "photo_id" UUID,
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "broker_profiles_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "broker_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "broker_profiles_user_id_key" ON "broker_profiles"("user_id");
CREATE TABLE "broker_areas" (
  "profile_id" UUID NOT NULL,
  "area_id" UUID NOT NULL,
  CONSTRAINT "broker_areas_pkey" PRIMARY KEY ("profile_id", "area_id"),
  CONSTRAINT "broker_areas_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "broker_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "broker_areas_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "list_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "broker_areas_area_id_idx" ON "broker_areas"("area_id");

-- Only of a broker, and marked when he is a test account.
CREATE FUNCTION broker_profiles_mark() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  u record;
BEGIN
  SELECT role, is_test INTO u FROM users WHERE id = NEW.user_id;
  IF u.role IS DISTINCT FROM 'BROKER' THEN
    RAISE EXCEPTION 'only a broker has this profile' USING ERRCODE = 'check_violation';
  END IF;
  NEW.is_test := u.is_test;
  RETURN NEW;
END
$$;
CREATE TRIGGER broker_profiles_mark BEFORE INSERT OR UPDATE ON broker_profiles FOR EACH ROW EXECUTE FUNCTION broker_profiles_mark();

-- He writes his own; everybody else gets it only through our own question with its list of fields (broker/broker-cards.ts).
GRANT SELECT, INSERT, UPDATE ON broker_profiles TO aangan_app;
GRANT SELECT, INSERT, DELETE ON broker_areas TO aangan_app;
ALTER TABLE broker_profiles ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE broker_areas ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY broker_profiles_access ON broker_profiles FOR ALL TO aangan_app USING (app_can_access_user(user_id)) WITH CHECK (app_can_access_user(user_id));
CREATE POLICY broker_profiles_test_apart ON broker_profiles AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));
CREATE POLICY broker_areas_access ON broker_areas FOR ALL TO aangan_app
  USING (EXISTS (SELECT 1 FROM broker_profiles p WHERE p.id = profile_id)) WITH CHECK (EXISTS (SELECT 1 FROM broker_profiles p WHERE p.id = profile_id));

-- 2. "Itni property biki" (V3-6) -----------------------------------------------------------------------------------------------------
-- Sold or rented out: his own, and what an owner had given him at that time. Only the number.
CREATE FUNCTION broker_sold(brokers uuid[]) RETURNS TABLE (user_id uuid, n bigint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT s.broker, count(DISTINCT s.listing) FROM (
    SELECT l.owner_id AS broker, l.id AS listing FROM listings l WHERE l.owner_id = ANY (brokers) AND l.status = 'SOLD'
    UNION ALL
    SELECT a.to_id, l.id FROM agreements a JOIN listings l ON l.id = a.listing_id AND l.owner_id = a.from_id
    WHERE a.to_id = ANY (brokers) AND a.kind = 'OWNER_BROKER' AND a.agreed_no IS NOT NULL AND l.status = 'SOLD'
      AND l.sold_at >= a.accepted_at AND l.sold_at <= COALESCE(a.ended_at, a.valid_until)
  ) s GROUP BY 1
$$;
REVOKE EXECUTE ON FUNCTION broker_profiles_mark(), broker_sold(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION broker_sold(uuid[]) TO aangan_app;

-- 3. A third test broker for "Switch panel" (broker to broker needs two, "somebody else" a third) -----------------------------------------
INSERT INTO "users" ("id", "role", "status", "full_name", "email", "email_normalized", "city", "is_test", "updated_at")
VALUES ('01992900-0000-7000-8000-000000000022', 'BROKER', 'ACTIVE', 'Test Broker 3', 'broker3@test.aangan.invalid', 'broker3@test.aangan.invalid', 'Junagadh', true, now());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON broker_profiles, broker_areas FROM anon, authenticated;
    REVOKE ALL ON FUNCTION broker_profiles_mark(), broker_sold(uuid[]) FROM anon, authenticated;
  END IF;
END
$$;
