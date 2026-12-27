-- Phase 7.1: a developer has a company too, the same one a builder has (P3 Company; owner's plan of 27/12/2026). A team stays with builders.
CREATE OR REPLACE FUNCTION companies_mark() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  u record;
BEGIN
  SELECT role, is_test INTO u FROM users WHERE id = NEW.owner_id;
  IF u.role IS NULL OR u.role NOT IN ('BUILDER', 'DEVELOPER') THEN
    RAISE EXCEPTION 'only a builder or a developer has a company' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'INSERT' AND EXISTS (SELECT 1 FROM company_members m WHERE m.user_id = NEW.owner_id) THEN
    RAISE EXCEPTION 'somebody of a team has no company of his own' USING ERRCODE = 'check_violation';
  END IF;
  NEW.is_test := u.is_test;
  RETURN NEW;
END
$$;

-- "Switch panel": a second developer, and a third one in a free demo.
UPDATE "users" SET "full_name" = 'Test Developer 1', "updated_at" = now() WHERE "id" = '01992900-0000-7000-8000-000000000004' AND "is_test" AND "full_name" = 'Test Developer';
INSERT INTO "users" ("id", "role", "status", "full_name", "email", "email_normalized", "city", "is_test", "updated_at") VALUES
  ('01992900-0000-7000-8000-000000000042', 'DEVELOPER', 'ACTIVE', 'Test Developer 2', 'developer2@test.aangan.invalid', 'developer2@test.aangan.invalid', 'Junagadh', true, now()),
  ('01992900-0000-7000-8000-000000000043', 'DEVELOPER', 'DEMO', 'Test Developer 3', 'developer3@test.aangan.invalid', 'developer3@test.aangan.invalid', 'Junagadh', true, now());
