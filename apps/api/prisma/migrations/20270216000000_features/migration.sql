-- Phase 10.5 (P1 Master Control): what Super Admin switched off, for whom, and what is shown instead.
-- Only adds. Own SQL, the same on Supabase and plain PostgreSQL. Rows are never deleted: a rule that is over keeps `ended_at` (history, going back).
-- Rights and row-level security stay as they are: a rule only takes away.

CREATE TABLE "feature_rules" (
  "id" UUID NOT NULL DEFAULT app_uuid7(),
  -- Keys of FEATURES / SITE_FEATURES in packages/validation.
  "feature" TEXT NOT NULL,
  "scope" TEXT NOT NULL,
  "role" "account_role",
  -- Until the plans of Part 11: on the free demo, or active.
  "plan" TEXT,
  "user_id" UUID,
  "is_on" BOOLEAN NOT NULL,
  -- What stands there while it is off.
  "look" TEXT,
  "reason" TEXT NOT NULL,
  "by_id" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ended_at" TIMESTAMPTZ(3),
  CONSTRAINT "feature_rules_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "feature_rules_feature_check" CHECK (length("feature") BETWEEN 2 AND 40),
  CONSTRAINT "feature_rules_reason_check" CHECK (length("reason") BETWEEN 1 AND 500),
  CONSTRAINT "feature_rules_look_check" CHECK (("is_on" AND "look" IS NULL) OR (NOT "is_on" AND "look" IS NOT NULL AND "look" IN ('HIDDEN', 'SOON', 'LOCK'))),
  -- Only member roles: Super Admin and staff can never be shut out by a switch.
  CONSTRAINT "feature_rules_role_check" CHECK ("role" IS NULL OR "role" IN ('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR')),
  CONSTRAINT "feature_rules_plan_check" CHECK ("plan" IS NULL OR "plan" IN ('DEMO', 'ACTIVE')),
  CONSTRAINT "feature_rules_scope_check" CHECK (
    ("scope" = 'ALL' AND num_nonnulls("role", "plan", "user_id") = 0)
    OR ("scope" = 'ROLE' AND "role" IS NOT NULL AND num_nonnulls("plan", "user_id") = 0)
    OR ("scope" = 'PLAN' AND "role" IS NOT NULL AND "plan" IS NOT NULL AND "user_id" IS NULL)
    OR ("scope" = 'MEMBER' AND "user_id" IS NOT NULL AND num_nonnulls("role", "plan") = 0))
);
-- One rule in force for the same feature and the same people.
CREATE UNIQUE INDEX "feature_rules_one_idx" ON "feature_rules"("feature", "scope", "role", "plan", "user_id") NULLS NOT DISTINCT WHERE "ended_at" IS NULL;
CREATE INDEX "feature_rules_user_id_idx" ON "feature_rules"("user_id");
CREATE INDEX "feature_rules_by_id_idx" ON "feature_rules"("by_id");
ALTER TABLE "feature_rules" ADD CONSTRAINT "feature_rules_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "feature_rules" ADD CONSTRAINT "feature_rules_by_id_fkey" FOREIGN KEY ("by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A rule says who, what and why; afterwards it can only end. And never one for Super Admin or staff.
CREATE FUNCTION feature_rules_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id IS NOT NULL AND EXISTS (SELECT 1 FROM users u WHERE u.id = NEW.user_id AND u.role IN ('SUPER_ADMIN', 'STAFF')) THEN
      RAISE EXCEPTION 'never for the team of Aangan' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - 'ended_at' - 'by_id') IS DISTINCT FROM (to_jsonb(OLD) - 'ended_at' - 'by_id') OR OLD.ended_at IS NOT NULL THEN
    RAISE EXCEPTION 'only end it' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER feature_rules_guard BEFORE INSERT OR UPDATE OF feature, scope, role, plan, user_id, is_on, look, reason, created_at, ended_at ON feature_rules FOR EACH ROW EXECUTE FUNCTION feature_rules_guard();

ALTER TABLE feature_rules ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON feature_rules TO aangan_app;
CREATE POLICY feature_rules_read ON feature_rules FOR SELECT TO aangan_app USING ((SELECT app_is_system() OR app_role() = 'SUPER_ADMIN'));
CREATE POLICY feature_rules_add ON feature_rules FOR INSERT TO aangan_app WITH CHECK (app_role() = 'SUPER_ADMIN' AND by_id = app_user_id());
CREATE POLICY feature_rules_end ON feature_rules FOR UPDATE TO aangan_app USING ((SELECT app_role() = 'SUPER_ADMIN'));
CREATE POLICY feature_rules_not_for_a_look ON feature_rules AS RESTRICTIVE FOR ALL TO aangan_app USING (NOT (SELECT app_looking())) WITH CHECK (NOT (SELECT app_looking()));

REVOKE EXECUTE ON FUNCTION feature_rules_guard() FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON feature_rules FROM anon, authenticated;
    REVOKE ALL ON FUNCTION feature_rules_guard() FROM anon, authenticated;
  END IF;
END
$$;
