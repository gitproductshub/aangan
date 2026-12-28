-- The shop of a vendor (P6 "Business profile", "Category and service area"; Phase 8.1). Only added: three tables, one function, two test vendors.
-- Runs the same on Supabase and plain PostgreSQL.

-- 1. The shop, what it does and where ------------------------------------------------------------------------------------------------
CREATE TABLE "vendor_shops" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "name" TEXT,
  "address" TEXT,
  "opens_at" SMALLINT,
  "closes_at" SMALLINT,
  "closed_days" SMALLINT[] NOT NULL DEFAULT '{}',
  "photo_id" UUID,
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "vendor_shops_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vendor_shops_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "vendor_shops_hours" CHECK ((opens_at IS NULL) = (closes_at IS NULL) AND (opens_at IS NULL OR (opens_at >= 0 AND closes_at <= 1440 AND opens_at < closes_at)))
);
CREATE UNIQUE INDEX "vendor_shops_user_id_key" ON "vendor_shops"("user_id");
CREATE TABLE "vendor_categories" (
  "shop_id" UUID NOT NULL,
  "category_id" UUID NOT NULL,
  CONSTRAINT "vendor_categories_pkey" PRIMARY KEY ("shop_id", "category_id"),
  CONSTRAINT "vendor_categories_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "vendor_shops"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "vendor_categories_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "list_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "vendor_categories_category_id_idx" ON "vendor_categories"("category_id");
CREATE TABLE "vendor_areas" (
  "shop_id" UUID NOT NULL,
  "area_id" UUID NOT NULL,
  CONSTRAINT "vendor_areas_pkey" PRIMARY KEY ("shop_id", "area_id"),
  CONSTRAINT "vendor_areas_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "vendor_shops"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "vendor_areas_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "list_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "vendor_areas_area_id_idx" ON "vendor_areas"("area_id");

-- Only of a vendor, and marked when he is a test account.
CREATE FUNCTION vendor_shops_mark() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  u record;
BEGIN
  SELECT role, is_test INTO u FROM users WHERE id = NEW.user_id;
  IF u.role IS DISTINCT FROM 'VENDOR' THEN
    RAISE EXCEPTION 'only a vendor has a shop' USING ERRCODE = 'check_violation';
  END IF;
  NEW.is_test := u.is_test;
  RETURN NEW;
END
$$;
CREATE TRIGGER vendor_shops_mark BEFORE INSERT OR UPDATE ON vendor_shops FOR EACH ROW EXECUTE FUNCTION vendor_shops_mark();

-- He writes his own; everybody else gets it only through our own question with its list of fields (vendor/shop-cards.ts).
GRANT SELECT, INSERT, UPDATE ON vendor_shops TO aangan_app;
GRANT SELECT, INSERT, DELETE ON vendor_categories, vendor_areas TO aangan_app;
ALTER TABLE vendor_shops ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE vendor_categories ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE vendor_areas ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY vendor_shops_access ON vendor_shops FOR ALL TO aangan_app USING (app_can_access_user(user_id)) WITH CHECK (app_can_access_user(user_id));
CREATE POLICY vendor_shops_test_apart ON vendor_shops AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));
CREATE POLICY vendor_categories_access ON vendor_categories FOR ALL TO aangan_app
  USING (EXISTS (SELECT 1 FROM vendor_shops s WHERE s.id = shop_id)) WITH CHECK (EXISTS (SELECT 1 FROM vendor_shops s WHERE s.id = shop_id));
CREATE POLICY vendor_areas_access ON vendor_areas FOR ALL TO aangan_app
  USING (EXISTS (SELECT 1 FROM vendor_shops s WHERE s.id = shop_id)) WITH CHECK (EXISTS (SELECT 1 FROM vendor_shops s WHERE s.id = shop_id));
REVOKE EXECUTE ON FUNCTION vendor_shops_mark() FROM PUBLIC;

-- 2. A third test vendor and one in the demo for "Switch panel" -------------------------------------------------------------------------
INSERT INTO "users" ("id", "role", "status", "full_name", "email", "email_normalized", "city", "is_test", "updated_at") VALUES
  ('01992900-0000-7000-8000-000000000053', 'VENDOR', 'ACTIVE', 'Test Vendor 3', 'vendor3@test.aangan.invalid', 'vendor3@test.aangan.invalid', 'Junagadh', true, now()),
  ('01992900-0000-7000-8000-000000000054', 'VENDOR', 'DEMO', 'Test Vendor 4', 'vendor4@test.aangan.invalid', 'vendor4@test.aangan.invalid', 'Junagadh', true, now());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON vendor_shops, vendor_categories, vendor_areas FROM anon, authenticated;
    REVOKE ALL ON FUNCTION vendor_shops_mark() FROM anon, authenticated;
  END IF;
END
$$;
