-- The team of a builder's company (P2 "Team users": Owner, Manager, Sales; Phase 6.4). Only added: one table, three test accounts; the two
-- functions of Phase 6.2 that say "which company, and what is he in it" now know the team. Runs the same on Supabase and plain PostgreSQL.

CREATE TABLE "company_members" (
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "user_id" UUID,
  "role" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "email_hash" TEXT NOT NULL,
  "email_encrypted" TEXT NOT NULL,
  "code_hash" TEXT,
  "code_until" TIMESTAMPTZ(3),
  "joined_at" TIMESTAMPTZ(3),
  "left_at" TIMESTAMPTZ(3),
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "company_members_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "company_members_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "company_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "company_members_role_check" CHECK ("role" IN ('MANAGER', 'SALES')),
  CONSTRAINT "company_members_joined_check" CHECK (("user_id" IS NULL) = ("joined_at" IS NULL))
);
-- One person is in one team at a time, and stands in it once.
CREATE UNIQUE INDEX "company_members_user_open_key" ON "company_members"("user_id") WHERE "left_at" IS NULL;
CREATE UNIQUE INDEX "company_members_email_open_key" ON "company_members"("company_id", "email_hash") WHERE "left_at" IS NULL;
CREATE UNIQUE INDEX "company_members_code_hash_key" ON "company_members"("code_hash");
CREATE INDEX "company_members_company_id_id_idx" ON "company_members"("company_id", "id");
CREATE INDEX "company_members_user_id_idx" ON "company_members"("user_id");

-- The company of the one who asks, and what he is in it: its owner, or somebody of its team while he is in it, his own account is open and the company may work.
CREATE OR REPLACE FUNCTION app_company_id() RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT c.id FROM companies c WHERE c.owner_id = app_user_id()
    UNION ALL
    SELECT m.company_id FROM company_members m JOIN companies c ON c.id = m.company_id JOIN users u ON u.id = c.owner_id JOIN users own ON own.id = m.user_id
      WHERE m.user_id = app_user_id() AND m.left_at IS NULL AND own.status = 'ACTIVE' AND u.status IN ('ACTIVE', 'DEMO')
    LIMIT 1
  $$;
CREATE OR REPLACE FUNCTION app_company_role() RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT 'OWNER' FROM companies c WHERE c.owner_id = app_user_id()
    UNION ALL
    SELECT m.role FROM company_members m JOIN companies c ON c.id = m.company_id JOIN users u ON u.id = c.owner_id JOIN users own ON own.id = m.user_id
      WHERE m.user_id = app_user_id() AND m.left_at IS NULL AND own.status = 'ACTIVE' AND u.status IN ('ACTIVE', 'DEMO')
    LIMIT 1
  $$;

-- A place in the team stays with its company and its person; only a builder's account can take it, and never one that has a company of its own.
CREATE FUNCTION company_members_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  u record;
BEGIN
  SELECT is_test INTO NEW.is_test FROM companies WHERE id = NEW.company_id;
  NEW.is_test := COALESCE(NEW.is_test, false);
  IF TG_OP = 'UPDATE' THEN
    IF NEW.email_hash <> OLD.email_hash OR (OLD.user_id IS NOT NULL AND NEW.user_id IS DISTINCT FROM OLD.user_id) OR (NEW.company_id <> OLD.company_id AND NOT (app_is_system() OR app_role() = 'SUPER_ADMIN')) THEN
      RAISE EXCEPTION 'a place in the team stays with its company and its person' USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.left_at IS NOT NULL AND NEW.left_at IS DISTINCT FROM OLD.left_at THEN
      RAISE EXCEPTION 'who left comes back only with a new invite' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF NEW.user_id IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.user_id IS NULL) THEN
    SELECT role, is_test INTO u FROM users WHERE id = NEW.user_id;
    IF u.role IS DISTINCT FROM 'BUILDER' OR u.is_test <> NEW.is_test OR EXISTS (SELECT 1 FROM companies c WHERE c.owner_id = NEW.user_id) THEN
      RAISE EXCEPTION 'only a builder account without a company of its own joins a team' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER company_members_guard BEFORE INSERT OR UPDATE ON company_members FOR EACH ROW EXECUTE FUNCTION company_members_guard();
REVOKE EXECUTE ON FUNCTION company_members_guard() FROM PUBLIC;

-- ... and the other way round: who came as somebody of a team never makes a company of his own.
CREATE OR REPLACE FUNCTION companies_mark() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  u record;
BEGIN
  SELECT role, is_test INTO u FROM users WHERE id = NEW.owner_id;
  IF u.role IS DISTINCT FROM 'BUILDER' THEN
    RAISE EXCEPTION 'only a builder has a company' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'INSERT' AND EXISTS (SELECT 1 FROM company_members m WHERE m.user_id = NEW.owner_id) THEN
    RAISE EXCEPTION 'somebody of a team has no company of his own' USING ERRCODE = 'check_violation';
  END IF;
  NEW.is_test := u.is_test;
  RETURN NEW;
END
$$;

-- Owner: the whole team. Manager: he sees it, and writes only the places of Sales. Everybody: his own place (to know that he is in it).
GRANT SELECT, INSERT, UPDATE ON company_members TO aangan_app;
ALTER TABLE company_members ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY company_members_read ON company_members FOR SELECT TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR user_id = (SELECT app_user_id()) OR (company_id = (SELECT app_company_id()) AND (SELECT app_company_role()) IN ('OWNER', 'MANAGER')));
CREATE POLICY company_members_insert ON company_members FOR INSERT TO aangan_app
  WITH CHECK (app_is_system() OR (company_id = (SELECT app_company_id()) AND user_id IS NULL AND ((SELECT app_company_role()) = 'OWNER' OR ((SELECT app_company_role()) = 'MANAGER' AND role = 'SALES'))));
CREATE POLICY company_members_update ON company_members FOR UPDATE TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (company_id = (SELECT app_company_id()) AND ((SELECT app_company_role()) = 'OWNER' OR ((SELECT app_company_role()) = 'MANAGER' AND role = 'SALES'))))
  WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (company_id = (SELECT app_company_id()) AND ((SELECT app_company_role()) = 'OWNER' OR ((SELECT app_company_role()) = 'MANAGER' AND role = 'SALES'))));
CREATE POLICY company_members_test_apart ON company_members AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));

-- The team knows its company: name, logo, what everybody sees. Only the owner writes it (companies_access).
CREATE POLICY companies_team_read ON companies FOR SELECT TO aangan_app USING (id = (SELECT app_company_id()));

-- Whose open screens hear of a change in the company: only somebody of it (or Aangan) asks.
CREATE FUNCTION app_company_people(company uuid, only_heads boolean) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT owner_id FROM companies WHERE id = company AND (app_is_system() OR app_role() = 'SUPER_ADMIN' OR id = app_company_id())
    UNION
    SELECT user_id FROM company_members WHERE company_id = company AND user_id IS NOT NULL AND left_at IS NULL AND (role = 'MANAGER' OR NOT only_heads)
      AND (app_is_system() OR app_role() = 'SUPER_ADMIN' OR company_id = app_company_id())
  $$;
REVOKE EXECUTE ON FUNCTION app_company_people(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_company_people(uuid, boolean) TO aangan_app;

-- Sales looks at what is up (everybody can), never at a draft or a project that Aangan is still checking.
DROP POLICY projects_read ON projects;
CREATE POLICY projects_read ON projects FOR SELECT TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (company_id = (SELECT app_company_id()) AND ((SELECT app_company_role()) IN ('OWNER', 'MANAGER') OR (status = 'LIVE' AND deleted_at IS NULL))));

-- Two accounts of one builder become one (Super Admin, Phase 2.2): the projects go to the company that stays. Nobody else moves a project.
CREATE OR REPLACE FUNCTION projects_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  own CONSTANT text[] := ARRAY['status', 'step', 'sent_at', 'approved_at', 'reject_reason', 'deleted_at', 'undo_until', 'updated_at', 'is_test', 'payment_plan'];
BEGIN
  NEW.is_test := COALESCE((SELECT c.is_test FROM companies c WHERE c.id = NEW.company_id), false);
  IF TG_OP = 'UPDATE' AND ((NEW.company_id <> OLD.company_id AND NOT (app_is_system() OR app_role() = 'SUPER_ADMIN')) OR NEW.is_test <> OLD.is_test) THEN
    RAISE EXCEPTION 'a project stays with its company' USING ERRCODE = 'check_violation';
  END IF;
  IF app_is_system() OR app_role() = 'SUPER_ADMIN' THEN
    RETURN NEW;
  END IF;
  IF NEW.status IN ('LIVE', 'REJECTED') AND (TG_OP = 'INSERT' OR NEW.status <> OLD.status) THEN
    RAISE EXCEPTION 'only Aangan decides about a project' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status <> 'DRAFT' AND NEW.status <> 'DRAFT' AND to_jsonb(NEW) - own IS DISTINCT FROM to_jsonb(OLD) - own THEN
    RAISE EXCEPTION 'a project that was sent is not changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

-- "Switch panel": the company of Test Builder 1 gets a manager and two of Sales from the start; "Add test properties" brings back
-- whoever was taken out while trying it. Test accounts have no email, so their places have none either.
INSERT INTO "users" ("id", "role", "status", "full_name", "email", "email_normalized", "city", "is_test", "updated_at") VALUES
  ('01992900-0000-7000-8000-000000000034', 'BUILDER', 'ACTIVE', 'Test Builder 1 Manager', 'manager1@test.aangan.invalid', 'manager1@test.aangan.invalid', 'Junagadh', true, now()),
  ('01992900-0000-7000-8000-000000000035', 'BUILDER', 'ACTIVE', 'Test Builder 1 Sales 1', 'sales1@test.aangan.invalid', 'sales1@test.aangan.invalid', 'Junagadh', true, now()),
  ('01992900-0000-7000-8000-000000000036', 'BUILDER', 'ACTIVE', 'Test Builder 1 Sales 2', 'sales2@test.aangan.invalid', 'sales2@test.aangan.invalid', 'Junagadh', true, now());
INSERT INTO "companies" ("id", "owner_id", "updated_at") VALUES ('01992900-0000-7000-8000-000000000037', '01992900-0000-7000-8000-000000000003', now()) ON CONFLICT ("owner_id") DO NOTHING;
INSERT INTO "company_members" ("id", "company_id", "user_id", "role", "name", "email_hash", "email_encrypted", "joined_at", "updated_at")
  SELECT p.id::uuid, c.id, p.user_id::uuid, p.role, p.name, 'test:' || p.user_id, '', now(), now()
  FROM companies c, (VALUES
    ('01992900-0000-7000-8000-000000000038', '01992900-0000-7000-8000-000000000034', 'MANAGER', 'Test Builder 1 Manager'),
    ('01992900-0000-7000-8000-000000000039', '01992900-0000-7000-8000-000000000035', 'SALES', 'Test Builder 1 Sales 1'),
    ('01992900-0000-7000-8000-000000000040', '01992900-0000-7000-8000-000000000036', 'SALES', 'Test Builder 1 Sales 2')) AS p(id, user_id, role, name)
  WHERE c.owner_id = '01992900-0000-7000-8000-000000000003';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON company_members FROM anon, authenticated;
    REVOKE ALL ON FUNCTION company_members_guard(), app_company_people(uuid, boolean) FROM anon, authenticated;
  END IF;
END
$$;
