-- "Who changed what" (P1 Security, Phase 2.4): the list of one group of actions, newest first (id = time order). Only an
-- index; runs the same on Supabase and plain PostgreSQL.
CREATE INDEX "audit_logs_action_id_idx" ON "audit_logs"("action", "id");
