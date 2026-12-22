-- Super Admin > Members + Approvals (Phase 2.1, P1 Members / Demo, V5-21). Plain SQL: same on Supabase and plain PostgreSQL.
-- Only new nullable columns, so the running old version keeps working during the deploy (V5-19).

-- Start of the demo when it is not the registration (approved later by Super Admin); null = the account's creation.
ALTER TABLE "users" ADD COLUMN "demo_started_at" TIMESTAMPTZ(3);
-- Super Admin said no in the approval queue: the account stays PENDING but leaves the queue; it can be approved later.
ALTER TABLE "users" ADD COLUMN "rejected_at" TIMESTAMPTZ(3);
-- The state before Suspend / Block, so opening the account again gives back exactly that state (never a free upgrade).
ALTER TABLE "users" ADD COLUMN "status_before_hold" "account_status";

-- Lists: newest first with a cursor on the id (UUID v7 = time order), per role or per state.
CREATE INDEX "users_role_id_idx" ON "users"("role", "id");
CREATE INDEX "users_status_id_idx" ON "users"("status", "id");

-- A demo given by Super Admin goes into the same "one person, one demo" record (V5-21).
DROP POLICY demo_grants_add ON demo_grants;
CREATE POLICY demo_grants_add ON demo_grants FOR INSERT TO aangan_app
  WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN');
