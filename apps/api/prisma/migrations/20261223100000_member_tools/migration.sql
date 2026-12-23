-- Super Admin member tools (Phase 2.2). Plain SQL: runs the same on Supabase and plain PostgreSQL. Only a new nullable
-- column and a new table, so the running old version keeps working during the deploy (V5-19).

-- Duplicate accounts (P1 Members): the closed one remembers which account it was merged into.
ALTER TABLE "users" ADD COLUMN "merged_into_id" UUID;
ALTER TABLE "users" ADD CONSTRAINT "users_merged_into_id_fkey"
  FOREIGN KEY ("merged_into_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "users_merged_into_id_idx" ON "users"("merged_into_id");

-- Backup codes of two-step login (owner, 21 Dec 2026). Keyed hashes only; each code works once.
CREATE TABLE "two_factor_backup_codes" (
    "user_id" UUID NOT NULL,
    "code_hash" TEXT NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "two_factor_backup_codes_pkey" PRIMARY KEY ("user_id", "code_hash")
);
ALTER TABLE "two_factor_backup_codes" ADD CONSTRAINT "two_factor_backup_codes_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

GRANT SELECT, INSERT, UPDATE, DELETE ON two_factor_backup_codes TO aangan_app;
ALTER TABLE two_factor_backup_codes ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
-- Only the account's own codes (and the login step as the system; Super Admin removes them when he resets 2FA).
CREATE POLICY two_factor_backup_codes_own ON two_factor_backup_codes FOR ALL TO aangan_app
  USING (app_can_access_user(user_id))
  WITH CHECK (app_can_access_user(user_id));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON two_factor_backup_codes FROM anon, authenticated;
  END IF;
END
$$;
