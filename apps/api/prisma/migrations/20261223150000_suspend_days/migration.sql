-- Suspend for some days (owner, 23 Dec 2026). Plain SQL: runs the same on Supabase and plain PostgreSQL. Only a new nullable
-- column, so the running old version keeps working during the deploy (V5-19). null = until Super Admin opens it: that is
-- also what every account suspended before this keeps.
ALTER TABLE "users" ADD COLUMN "suspended_until" TIMESTAMPTZ(3);
-- The server looks every minute for accounts whose days are over.
CREATE INDEX "users_suspended_until_idx" ON "users"("suspended_until");
