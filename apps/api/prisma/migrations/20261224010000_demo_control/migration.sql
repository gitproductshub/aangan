-- Demo control (P1 Demo, Phase 2.3). Plain SQL: runs the same on Supabase and plain PostgreSQL. Only a new empty column, an
-- index and a new table, so the running old version keeps working during the deploy.

-- Demo days that belong to this one member (Super Admin changed them, or an invite gave them): they win over the days of the
-- role, and "Apply to all" leaves this member alone.
ALTER TABLE users ADD COLUMN "demo_days_own" SMALLINT;
CREATE INDEX "users_status_demo_ends_at_idx" ON users("status", "demo_ends_at");

-- Demo invite codes. The code is not a secret of a person: Super Admin reads it again to share it.
CREATE TABLE "demo_invites" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "role" "account_role" NOT NULL,
    "days" SMALLINT NOT NULL,
    "max_uses" INTEGER NOT NULL,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "demo_invites_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "demo_invites_uses_check" CHECK ("uses" >= 0 AND "uses" <= "max_uses"),
    CONSTRAINT "demo_invites_role_check" CHECK ("role" IN ('BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'))
);
CREATE UNIQUE INDEX "demo_invites_code_key" ON "demo_invites"("code");

GRANT SELECT, INSERT, UPDATE ON demo_invites TO aangan_app;
ALTER TABLE demo_invites ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
-- Super Admin makes and ends them; the registration (system) reads one by its code and counts the use.
CREATE POLICY demo_invites_access ON demo_invites FOR ALL TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN') WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN');

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON demo_invites FROM anon, authenticated;
  END IF;
END
$$;
