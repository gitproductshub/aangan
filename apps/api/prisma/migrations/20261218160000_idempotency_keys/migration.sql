-- Phase 1.12: idempotency keys (CLAUDE.md section 21 point 6). A changing request repeated with the same key gets the
-- first answer back. Rows live 24 hours (old rows of a member are removed when the member writes a new one).
-- Plain SQL: runs the same on Supabase and plain PostgreSQL.
CREATE TABLE "idempotency_keys" (
    "user_id" UUID NOT NULL,
    "key" UUID NOT NULL,
    "route" TEXT NOT NULL,
    "status_code" INTEGER,
    "response" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("user_id", "key")
);
CREATE INDEX "idempotency_keys_user_id_created_at_idx" ON "idempotency_keys"("user_id", "created_at");
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

GRANT SELECT, INSERT, UPDATE, DELETE ON idempotency_keys TO aangan_app;
ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
-- Only the member's own keys (and the system).
CREATE POLICY idempotency_keys_own ON idempotency_keys FOR ALL TO aangan_app
  USING (app_can_access_user(user_id))
  WITH CHECK (app_can_access_user(user_id));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON idempotency_keys FROM anon, authenticated;
  END IF;
END
$$;
