-- What a shop offers with its rate, and photos and videos of its old work (P6 "Product / service photo and rate list", "Portfolio"; Phase 8.2).
-- Only added: two tables. Runs the same on Supabase and plain PostgreSQL.
CREATE TABLE "vendor_services" (
  "id" UUID NOT NULL,
  "shop_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "about" TEXT,
  "rate" INTEGER,
  "unit" TEXT,
  "photo_id" UUID,
  "deleted_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "vendor_services_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vendor_services_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "vendor_shops"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "vendor_services_rate" CHECK ((rate IS NULL) = (unit IS NULL) AND (rate IS NULL OR rate BETWEEN 1 AND 9999999))
);
CREATE INDEX "vendor_services_shop_id_id_idx" ON "vendor_services"("shop_id", "id");
CREATE INDEX "vendor_services_gone_idx" ON "vendor_services"("deleted_at") WHERE "photo_id" IS NOT NULL AND "deleted_at" IS NOT NULL;
CREATE TABLE "vendor_files" (
  "id" UUID NOT NULL,
  "shop_id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "bytes" INTEGER NOT NULL,
  "width" INTEGER,
  "height" INTEGER,
  "seconds" INTEGER,
  "deleted_at" TIMESTAMPTZ(3),
  "in_storage" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "vendor_files_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vendor_files_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "vendor_shops"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "vendor_files_kind_check" CHECK ("kind" IN ('PHOTO', 'VIDEO'))
);
CREATE INDEX "vendor_files_shop_id_kind_position_idx" ON "vendor_files"("shop_id", "kind", "position");
CREATE INDEX "vendor_files_gone_idx" ON "vendor_files"("deleted_at") WHERE "in_storage" AND "deleted_at" IS NOT NULL;

-- Whoever may touch the shop may touch these: the vendor himself. Everybody else sees them only through our own question (vendor/shop-work.ts).
GRANT SELECT, INSERT, UPDATE ON vendor_services, vendor_files TO aangan_app;
ALTER TABLE vendor_services ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE vendor_files ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY vendor_services_access ON vendor_services FOR ALL TO aangan_app
  USING (EXISTS (SELECT 1 FROM vendor_shops s WHERE s.id = shop_id)) WITH CHECK (EXISTS (SELECT 1 FROM vendor_shops s WHERE s.id = shop_id));
CREATE POLICY vendor_files_access ON vendor_files FOR ALL TO aangan_app
  USING (EXISTS (SELECT 1 FROM vendor_shops s WHERE s.id = shop_id)) WITH CHECK (EXISTS (SELECT 1 FROM vendor_shops s WHERE s.id = shop_id));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON vendor_services, vendor_files FROM anon, authenticated;
  END IF;
END
$$;
