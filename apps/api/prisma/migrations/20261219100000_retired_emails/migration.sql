-- Owner rule 19 Dec 2026: an email that an account changed away from stays reserved for that account for ever. No new
-- account can use it and no other member can change to it; only the same account may take it back, and only Super Admin
-- can free it (Part 2). Only a keyed hash of the normalised email is kept (no plain email).
-- Plain SQL: runs the same on Supabase and plain PostgreSQL.
CREATE TABLE "retired_emails" (
    "email_hash" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "retired_emails_pkey" PRIMARY KEY ("email_hash")
);
CREATE INDEX "retired_emails_user_id_idx" ON "retired_emails"("user_id");
-- A permanently removed account frees its old emails too (owner 19 Dec: after the final delete the email may make a new
-- account, never a second demo: demo_grants has no foreign key and stays).
ALTER TABLE "retired_emails" ADD CONSTRAINT "retired_emails_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

GRANT SELECT, INSERT, DELETE ON retired_emails TO aangan_app;
ALTER TABLE retired_emails ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
-- A member sees and changes only the rows of their own account; registration / email-change checks run as the system.
CREATE POLICY retired_emails_own ON retired_emails FOR ALL TO aangan_app
  USING (app_can_access_user(user_id))
  WITH CHECK (app_can_access_user(user_id));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON retired_emails FROM anon, authenticated;
  END IF;
END
$$;
