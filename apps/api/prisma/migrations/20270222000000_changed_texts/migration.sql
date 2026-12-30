-- Phase 10.11 (P1 "Home page aur website ka content control", "Languages / Translations ... text edit", "Notification, email aur WhatsApp templates (language-wise)").
-- Only adds. Own SQL, the same on Supabase and plain PostgreSQL. A line = these words are written in another way now; without one Aangan's own words count.
CREATE TABLE "changed_texts" (
    "area" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "changed_texts_pkey" PRIMARY KEY ("area", "key", "locale"),
    CONSTRAINT "changed_texts_area_check" CHECK ("area" IN ('APP', 'NEWS', 'EMAIL')),
    CONSTRAINT "changed_texts_locale_check" CHECK ("locale" IN ('en', 'hi', 'gu')),
    CONSTRAINT "changed_texts_key_check" CHECK (char_length("key") <= 120 AND "key" ~ '^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$'),
    CONSTRAINT "changed_texts_text_check" CHECK (char_length("text") BETWEEN 1 AND 2000)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON changed_texts TO aangan_app;
ALTER TABLE changed_texts ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
-- Everybody reads these words anyway; only Super Admin writes them.
CREATE POLICY changed_texts_read ON changed_texts FOR SELECT TO aangan_app USING (true);
CREATE POLICY changed_texts_insert ON changed_texts FOR INSERT TO aangan_app WITH CHECK (app_role() = 'SUPER_ADMIN');
CREATE POLICY changed_texts_update ON changed_texts FOR UPDATE TO aangan_app USING (app_role() = 'SUPER_ADMIN') WITH CHECK (app_role() = 'SUPER_ADMIN');
CREATE POLICY changed_texts_delete ON changed_texts FOR DELETE TO aangan_app USING (app_role() = 'SUPER_ADMIN');

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON changed_texts FROM anon, authenticated;
  END IF;
END
$$;
