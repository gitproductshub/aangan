-- "My notes" of Super Admin's dashboard (owner, 25/12/2026; Phase 2.8). Only a new table; runs the same on Supabase and plain
-- PostgreSQL. A note is private: only the person who wrote it, not even another Super Admin. The text is stored encrypted.
CREATE TABLE "admin_notes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "text_encrypted" TEXT NOT NULL,
    "done_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_notes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "admin_notes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "admin_notes_user_id_done_at_id_idx" ON "admin_notes"("user_id", "done_at", "id");

GRANT SELECT, INSERT, UPDATE ON admin_notes TO aangan_app;
ALTER TABLE admin_notes ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY admin_notes_own ON admin_notes FOR ALL TO aangan_app
  USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON admin_notes FROM anon, authenticated;
  END IF;
END
$$;
