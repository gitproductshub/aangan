-- The ad banner on top of the public Home (owner, 28/12/2026; Phase 7.11). Only a new table; runs the same on Supabase and plain PostgreSQL.
-- Super Admin writes it; everybody else reads only what is on and has its photo. It belongs to no member, so no test account has one.
CREATE TABLE "site_banners" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "line" TEXT,
    "by_name" TEXT,
    "place" TEXT,
    "price" TEXT,
    "link" TEXT NOT NULL,
    "photo_id" UUID,
    "shown" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_banners_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "site_banners_kind_check" CHECK ("kind" IN ('BUILDER', 'BROKER', 'OWNER', 'AANGAN')),
    -- A page of our own website, or a secure address. The API checks it more exactly.
    CONSTRAINT "site_banners_link_check" CHECK ("link" ~ '^(/([^/\\]|$)|https://)')
);
CREATE INDEX "site_banners_position_id_idx" ON "site_banners"("position", "id");

GRANT SELECT, INSERT, UPDATE ON site_banners TO aangan_app;
ALTER TABLE site_banners ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY site_banners_read ON site_banners FOR SELECT TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (shown AND photo_id IS NOT NULL AND deleted_at IS NULL));
CREATE POLICY site_banners_insert ON site_banners FOR INSERT TO aangan_app WITH CHECK (app_role() = 'SUPER_ADMIN');
CREATE POLICY site_banners_update ON site_banners FOR UPDATE TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN') WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN');

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON site_banners FROM anon, authenticated;
  END IF;
END
$$;
