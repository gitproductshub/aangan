-- Photos, video, PDFs and the pin on the map of a property (Common p3, V5-24 "Files"; Phase 3.3). Only added: one new table and two
-- new columns. Runs the same on Supabase and plain PostgreSQL.

ALTER TABLE "listings" ADD COLUMN "lat" DECIMAL(9,6), ADD COLUMN "lng" DECIMAL(9,6);
ALTER TABLE "listings" ADD CONSTRAINT "listings_pin_check" CHECK (("lat" IS NULL) = ("lng" IS NULL) AND ("lat" IS NULL OR ("lat" BETWEEN 6 AND 38 AND "lng" BETWEEN 68 AND 98)));

CREATE TABLE "listing_files" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT,
    "bytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "seconds" INTEGER,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listing_files_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "listing_files_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "listing_files_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "listing_files_kind_check" CHECK ("kind" IN ('PHOTO', 'VIDEO', 'PDF'))
);
CREATE INDEX "listing_files_listing_id_kind_position_idx" ON "listing_files"("listing_id", "kind", "position");
CREATE INDEX "listing_files_owner_id_created_at_idx" ON "listing_files"("owner_id", "created_at");

GRANT SELECT, INSERT, UPDATE ON listing_files TO aangan_app;
ALTER TABLE listing_files ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY listing_files_read ON listing_files FOR SELECT TO aangan_app USING (app_can_access_user(owner_id));
-- Only the owner adds, and only to a property of their own.
CREATE POLICY listing_files_insert ON listing_files FOR INSERT TO aangan_app
  WITH CHECK (owner_id = app_user_id() AND EXISTS (SELECT 1 FROM listings l WHERE l.id = listing_id AND l.owner_id = app_user_id()));
CREATE POLICY listing_files_update ON listing_files FOR UPDATE TO aangan_app
  USING (app_can_access_user(owner_id)) WITH CHECK (app_can_access_user(owner_id));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON listing_files FROM anon, authenticated;
  END IF;
END
$$;
