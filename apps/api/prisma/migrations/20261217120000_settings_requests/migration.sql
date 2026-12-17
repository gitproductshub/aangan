-- Settings (Phase 1.9, Common p3): data download and account delete requests go to Super Admin.
-- Plain SQL: runs the same on Supabase and plain PostgreSQL.
CREATE TYPE "account_request_kind" AS ENUM ('DATA_EXPORT', 'ACCOUNT_DELETE');
CREATE TYPE "account_request_status" AS ENUM ('OPEN', 'DONE');

CREATE TABLE "account_requests" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "account_request_kind" NOT NULL,
    "status" "account_request_status" NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "handled_at" TIMESTAMPTZ(3),
    "handled_by" UUID,

    CONSTRAINT "account_requests_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "account_requests_user_id_kind_status_idx" ON "account_requests"("user_id", "kind", "status");
CREATE INDEX "account_requests_status_created_at_idx" ON "account_requests"("status", "created_at");
ALTER TABLE "account_requests" ADD CONSTRAINT "account_requests_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

GRANT USAGE ON TYPE account_request_kind, account_request_status TO aangan_app;
GRANT SELECT, INSERT, UPDATE ON account_requests TO aangan_app;
ALTER TABLE account_requests ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
-- A member sees and adds only their own; Super Admin (and the system) sees and closes all.
CREATE POLICY account_requests_read ON account_requests FOR SELECT TO aangan_app
  USING (app_can_access_user(user_id));
CREATE POLICY account_requests_add ON account_requests FOR INSERT TO aangan_app
  WITH CHECK (app_can_access_user(user_id));
CREATE POLICY account_requests_handle ON account_requests FOR UPDATE TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN')
  WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN');

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON account_requests FROM anon, authenticated;
  END IF;
END
$$;
