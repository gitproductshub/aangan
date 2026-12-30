-- Phase 10.12 (P1 Master Control 4 "Branding ... Preview aur Publish button, rollback"). Only adds. Own SQL, the same on Supabase and plain PostgreSQL.
-- Every publish is a line; the newest one counts. Going back = the older one is published again. No line = Aangan as it came.
CREATE TABLE "brand_versions" (
    "id" UUID NOT NULL,
    "data" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "brand_versions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "brand_versions_data_check" CHECK (jsonb_typeof("data") = 'object' AND pg_column_size("data") <= 16384),
    CONSTRAINT "brand_versions_reason_check" CHECK (char_length("reason") BETWEEN 1 AND 500)
);
-- A picture that was sent for it: only these can stand in a version. What was never published leaves the storage.
CREATE TABLE "brand_pictures" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "brand_pictures_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "brand_pictures_kind_check" CHECK ("kind" IN ('logo', 'logoDark', 'icon', 'favicon'))
);

-- A version is never changed and never deleted.
GRANT SELECT, INSERT ON brand_versions TO aangan_app;
GRANT SELECT, INSERT, DELETE ON brand_pictures TO aangan_app;
ALTER TABLE brand_versions ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE brand_pictures ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY brand_versions_read ON brand_versions FOR SELECT TO aangan_app USING ((SELECT app_is_system()) OR (SELECT app_role()) = 'SUPER_ADMIN');
CREATE POLICY brand_versions_insert ON brand_versions FOR INSERT TO aangan_app WITH CHECK (app_role() = 'SUPER_ADMIN');
CREATE POLICY brand_pictures_read ON brand_pictures FOR SELECT TO aangan_app USING ((SELECT app_is_system()) OR (SELECT app_role()) = 'SUPER_ADMIN');
CREATE POLICY brand_pictures_insert ON brand_pictures FOR INSERT TO aangan_app WITH CHECK (app_role() = 'SUPER_ADMIN');
CREATE POLICY brand_pictures_delete ON brand_pictures FOR DELETE TO aangan_app USING ((SELECT app_is_system()) OR (SELECT app_role()) = 'SUPER_ADMIN');

-- Aangan's own account carries the name of the branding: Super Admin may change that one thing of it, nobody else (also not he himself while he works as Aangan).
DROP TRIGGER users_house_fixed ON users;
CREATE TRIGGER users_house_fixed BEFORE UPDATE OF is_house, role, status, email, email_normalized, phone_hash, phone_encrypted, google_subject_hash, two_factor_enabled_at ON users
  FOR EACH ROW WHEN (OLD.is_house OR NEW.is_house) EXECUTE FUNCTION users_house_fixed();
CREATE TRIGGER users_house_name BEFORE UPDATE OF full_name ON users
  FOR EACH ROW WHEN ((OLD.is_house OR NEW.is_house) AND OLD.full_name IS DISTINCT FROM NEW.full_name AND app_role() IS DISTINCT FROM 'SUPER_ADMIN') EXECUTE FUNCTION users_house_fixed();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON brand_versions, brand_pictures FROM anon, authenticated;
  END IF;
END
$$;
