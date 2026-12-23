-- Terms / Privacy: English only for Super Admin, Hindi and Gujarati by translation; a small fix without asking everybody
-- again (owner, 23 Dec 2026). Plain SQL: runs the same on Supabase and plain PostgreSQL. Only a new column with a default
-- and a new table, so the running old version keeps working during the deploy.

ALTER TABLE policy_versions ADD COLUMN "ask_again" BOOLEAN NOT NULL DEFAULT true;

-- Letters sent to the translation service per month (never the text itself): the free amount is never passed.
CREATE TABLE "translation_usage" (
    "month" TEXT NOT NULL,
    "characters" INTEGER NOT NULL,

    CONSTRAINT "translation_usage_pkey" PRIMARY KEY ("month")
);

GRANT SELECT, INSERT, UPDATE ON translation_usage TO aangan_app;
ALTER TABLE translation_usage ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY translation_usage_system ON translation_usage FOR ALL TO aangan_app
  USING (app_is_system()) WITH CHECK (app_is_system());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON translation_usage FROM anon, authenticated;
  END IF;
END
$$;
