-- Registration (Phase 1.7, V3-2, Common p3, V5-21). Plain SQL: runs the same on Supabase and plain PostgreSQL.

-- 1. Account details from registration + demo state.
ALTER TABLE "users" ADD COLUMN "city" TEXT;
ALTER TABLE "users" ADD COLUMN "demo_ends_at" TIMESTAMPTZ(3);
ALTER TABLE "users" ADD COLUMN "review_flags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- 2. One person, one demo (V5-21): keyed hashes of phone, email and device of every demo given. No foreign key on
--    purpose: the record stays when an account is closed, so the same phone / email / device gets no second demo.
CREATE TABLE "demo_grants" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "phone_hash" TEXT NOT NULL,
    "email_hash" TEXT NOT NULL,
    "device_hash" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "demo_grants_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "demo_grants_phone_hash_idx" ON "demo_grants"("phone_hash");
CREATE INDEX "demo_grants_email_hash_idx" ON "demo_grants"("email_hash");
CREATE INDEX "demo_grants_device_hash_idx" ON "demo_grants"("device_hash");

GRANT SELECT, INSERT ON demo_grants TO aangan_app;
ALTER TABLE demo_grants ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
-- Only the registration flow (system) and Super Admin may read; only the registration flow adds.
CREATE POLICY demo_grants_read ON demo_grants FOR SELECT TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN');
CREATE POLICY demo_grants_add ON demo_grants FOR INSERT TO aangan_app
  WITH CHECK (app_is_system());

CREATE TRIGGER demo_grants_append_only BEFORE UPDATE OR DELETE ON demo_grants
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER demo_grants_no_truncate BEFORE TRUNCATE ON demo_grants
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON demo_grants FROM anon, authenticated;
  END IF;
END
$$;
