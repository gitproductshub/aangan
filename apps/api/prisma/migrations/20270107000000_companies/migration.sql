-- The company of a builder (P2 "Company": profile, logo, banner, public page; Phase 6.1). Only added: one table, two more test builders. Runs
-- the same on Supabase and plain PostgreSQL. The RERA number and its badge stay where they are (rera_numbers, Phase 2.6).

CREATE TABLE "companies" (
  "id" UUID NOT NULL,
  "owner_id" UUID NOT NULL,
  "name" TEXT,
  "since_year" SMALLINT,
  "about" TEXT,
  "address" TEXT,
  "logo_id" UUID,
  "banner_id" UUID,
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "companies_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "companies_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "companies_owner_id_key" ON "companies"("owner_id");

-- Only of a builder, and marked when it is one of a test account.
CREATE FUNCTION companies_mark() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  u record;
BEGIN
  SELECT role, is_test INTO u FROM users WHERE id = NEW.owner_id;
  IF u.role IS DISTINCT FROM 'BUILDER' THEN
    RAISE EXCEPTION 'only a builder has a company' USING ERRCODE = 'check_violation';
  END IF;
  NEW.is_test := u.is_test;
  RETURN NEW;
END
$$;
CREATE TRIGGER companies_mark BEFORE INSERT OR UPDATE ON companies FOR EACH ROW EXECUTE FUNCTION companies_mark();
REVOKE EXECUTE ON FUNCTION companies_mark() FROM PUBLIC;

-- The owner writes it; everybody else gets it only through our own question with its list of fields (builder/company-cards.ts).
GRANT SELECT, INSERT, UPDATE ON companies TO aangan_app;
ALTER TABLE companies ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY companies_access ON companies FOR ALL TO aangan_app USING (app_can_access_user(owner_id)) WITH CHECK (app_can_access_user(owner_id));
CREATE POLICY companies_test_apart ON companies AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));

-- A RERA number goes with its member: who cannot see the member (a test account in the real lists of Super Admin) does not see the number.
CREATE POLICY rera_numbers_test_apart ON rera_numbers AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR EXISTS (SELECT 1 FROM users u WHERE u.id = user_id)) WITH CHECK (app_is_system() OR EXISTS (SELECT 1 FROM users u WHERE u.id = user_id));

-- "Switch panel": a second builder, and a third one in a free demo.
UPDATE "users" SET "full_name" = 'Test Builder 1', "updated_at" = now() WHERE "id" = '01992900-0000-7000-8000-000000000003' AND "is_test" AND "full_name" = 'Test Builder';
INSERT INTO "users" ("id", "role", "status", "full_name", "email", "email_normalized", "city", "is_test", "updated_at") VALUES
  ('01992900-0000-7000-8000-000000000032', 'BUILDER', 'ACTIVE', 'Test Builder 2', 'builder2@test.aangan.invalid', 'builder2@test.aangan.invalid', 'Junagadh', true, now()),
  ('01992900-0000-7000-8000-000000000033', 'BUILDER', 'DEMO', 'Test Builder 3', 'builder3@test.aangan.invalid', 'builder3@test.aangan.invalid', 'Junagadh', true, now());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON companies FROM anon, authenticated;
    REVOKE ALL ON FUNCTION companies_mark() FROM anon, authenticated;
  END IF;
END
$$;
