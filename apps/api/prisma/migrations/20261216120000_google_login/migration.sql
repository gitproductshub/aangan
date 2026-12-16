-- Google login (Phase 1.6): keyed hash of the Google account id ("sub"). Set on the first Google login, so a member
-- whose Gmail address changes still finds the account. Plain SQL: runs the same on Supabase and plain PostgreSQL.
ALTER TABLE "users" ADD COLUMN "google_subject_hash" TEXT;
CREATE UNIQUE INDEX "users_google_subject_hash_key" ON "users"("google_subject_hash");
