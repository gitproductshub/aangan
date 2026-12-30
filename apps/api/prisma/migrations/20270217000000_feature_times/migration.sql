-- Phase 10.6 (P1 Master Control "is date se us date tak"): a switch that counts only from one day to another.
-- Only adds. Beside the lasting rule the same people may have one with a time; while it runs, it counts.
ALTER TABLE "feature_rules" ADD COLUMN "from_at" TIMESTAMPTZ(3), ADD COLUMN "until_at" TIMESTAMPTZ(3);
ALTER TABLE "feature_rules" ADD CONSTRAINT "feature_rules_time_check" CHECK ("until_at" IS NULL OR "from_at" IS NULL OR "until_at" > "from_at");

DROP INDEX "feature_rules_one_idx";
CREATE UNIQUE INDEX "feature_rules_one_idx" ON "feature_rules"("feature", "scope", "role", "plan", "user_id") NULLS NOT DISTINCT WHERE "ended_at" IS NULL AND "from_at" IS NULL AND "until_at" IS NULL;
CREATE UNIQUE INDEX "feature_rules_timed_idx" ON "feature_rules"("feature", "scope", "role", "plan", "user_id") NULLS NOT DISTINCT WHERE "ended_at" IS NULL AND ("from_at" IS NOT NULL OR "until_at" IS NOT NULL);

-- The time belongs to what a rule says: like the rest it never changes afterwards.
DROP TRIGGER feature_rules_guard ON feature_rules;
CREATE TRIGGER feature_rules_guard BEFORE INSERT OR UPDATE OF feature, scope, role, plan, user_id, is_on, look, from_at, until_at, reason, created_at, ended_at ON feature_rules FOR EACH ROW EXECUTE FUNCTION feature_rules_guard();
