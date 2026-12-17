-- Phase 1.10: authenticator (2FA) bookkeeping + device lock. Plain SQL: runs the same on Supabase and plain PostgreSQL.
ALTER TABLE "users" ADD COLUMN "two_factor_last_step" INTEGER;
ALTER TABLE "users" ADD COLUMN "two_factor_failures" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "users" ADD COLUMN "two_factor_locked_until" TIMESTAMPTZ(3);
ALTER TABLE "sessions" ADD COLUMN "two_factor_verified_at" TIMESTAMPTZ(3);
