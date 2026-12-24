-- Super Admin dashboard (P1 Dashboard, Phase 2.7): new members per day and "new this week". Only an index; runs the same on
-- Supabase and plain PostgreSQL.
CREATE INDEX "users_created_at_idx" ON "users"("created_at");
