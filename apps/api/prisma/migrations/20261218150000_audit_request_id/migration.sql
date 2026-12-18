-- Phase 1.12: audit log base (V5-24). Every audit row keeps the request ID of the request that wrote it, so Super Admin /
-- support can match it with the server log and error reports. No personal data. Plain SQL: same on Supabase and plain
-- PostgreSQL. audit_logs stays append-only (its triggers are unchanged).
ALTER TABLE "audit_logs" ADD COLUMN IF NOT EXISTS "request_id" TEXT;
