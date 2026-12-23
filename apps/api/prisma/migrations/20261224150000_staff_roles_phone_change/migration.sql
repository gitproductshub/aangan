-- Staff roles and phone number changes (P1 RBAC, owner 18 Dec 2026; Phase 2.5). Plain SQL: runs the same on Supabase and plain
-- PostgreSQL. Only two new tables and a new empty column, so the running old version keeps working during the deploy.

-- 1. Staff roles: what a staff member may do, and on whose work ------------------------------------------------------------
CREATE TABLE "staff_roles" (
    "id" UUID NOT NULL,
    "key" TEXT,
    "name" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'OWN',
    "rights" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_roles_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "staff_roles_scope_check" CHECK ("scope" IN ('OWN', 'COMPANY', 'ALL'))
);
CREATE UNIQUE INDEX "staff_roles_key_key" ON "staff_roles"("key");
CREATE UNIQUE INDEX "staff_roles_name_key" ON "staff_roles"(lower("name"));

GRANT SELECT, INSERT, UPDATE ON staff_roles TO aangan_app;
ALTER TABLE staff_roles ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY staff_roles_access ON staff_roles FOR ALL TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN') WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN');

ALTER TABLE users ADD COLUMN "staff_role_id" UUID;
ALTER TABLE users ADD CONSTRAINT "users_staff_role_id_fkey" FOREIGN KEY ("staff_role_id") REFERENCES "staff_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Only a staff account carries a staff role.
ALTER TABLE users ADD CONSTRAINT "users_staff_role_check" CHECK ("staff_role_id" IS NULL OR "role" = 'STAFF');
CREATE INDEX "users_staff_role_id_idx" ON users("staff_role_id");

-- The roles named in the PDF (P1 RBAC, P7 Staff roles). Super Admin can change their rights. "View as user" and the document
-- locker are in none of them: the PDF gives them only with an extra permission.
INSERT INTO staff_roles ("id", "key", "name", "scope", "rights") VALUES
  ('01992000-0000-7000-8000-000000000001', 'admin', 'Admin / Manager', 'ALL', ARRAY['members.view','members.phone','members.login','members.activate','members.demo','members.suspend','listings.approve','listings.edit','listings.status','listings.check','verify.rera','verify.vendor','tickets.work','tickets.lead','complaints.work','outreach.work','content.help','content.site','finance.view','reports.view']),
  ('01992000-0000-7000-8000-000000000002', 'lead', 'Team Lead', 'ALL', ARRAY['members.view','members.phone','members.login','members.activate','members.demo','members.suspend','tickets.work','tickets.lead','complaints.work','outreach.work','reports.view']),
  ('01992000-0000-7000-8000-000000000003', 'support', 'Support Agent', 'OWN', ARRAY['members.view','members.phone','members.login','members.activate','members.demo','members.suspend','listings.edit','listings.status','tickets.work','complaints.work','outreach.work']),
  ('01992000-0000-7000-8000-000000000004', 'verification', 'Verification Officer', 'ALL', ARRAY['members.view','listings.approve','listings.check','verify.rera','verify.vendor']),
  ('01992000-0000-7000-8000-000000000005', 'content', 'Content / Marketing Manager', 'ALL', ARRAY['content.help','content.site']),
  ('01992000-0000-7000-8000-000000000006', 'finance', 'Finance Manager', 'ALL', ARRAY['members.view','finance.view']),
  ('01992000-0000-7000-8000-000000000007', 'analyst', 'Analyst', 'ALL', ARRAY['reports.view']);

-- 2. Phone number change: the member asks, Super Admin or staff decides ------------------------------------------------------
CREATE TABLE "phone_changes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'WAITING',
    "old_phone_encrypted" TEXT NOT NULL,
    "new_phone_hash" TEXT NOT NULL,
    "new_phone_encrypted" TEXT NOT NULL,
    "reason" TEXT,
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "phone_changes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "phone_changes_status_check" CHECK ("status" IN ('WAITING', 'APPROVED', 'REFUSED', 'CANCELLED')),
    CONSTRAINT "phone_changes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
-- One open request per member.
CREATE UNIQUE INDEX "phone_changes_waiting_key" ON "phone_changes"("user_id") WHERE "status" = 'WAITING';
CREATE INDEX "phone_changes_user_id_status_idx" ON "phone_changes"("user_id", "status");
CREATE INDEX "phone_changes_status_id_idx" ON "phone_changes"("status", "id");

GRANT SELECT, INSERT, UPDATE ON phone_changes TO aangan_app;
ALTER TABLE phone_changes ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
-- The member: only his own. Staff with the right work through the server (system), after its check.
CREATE POLICY phone_changes_access ON phone_changes FOR ALL TO aangan_app
  USING (app_can_access_user(user_id)) WITH CHECK (app_can_access_user(user_id));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON staff_roles, phone_changes FROM anon, authenticated;
  END IF;
END
$$;
