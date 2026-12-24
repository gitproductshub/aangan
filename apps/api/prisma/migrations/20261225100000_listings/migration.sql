-- Property of a member (Common p3, P5 Bechna; Phase 3.2). Only added: one new table and one new column. Runs the same on Supabase
-- and plain PostgreSQL.

-- 1. Which questions a property type asks ----------------------------------------------------------------------------------
ALTER TABLE "list_entries" ADD COLUMN "form" TEXT;
ALTER TABLE "list_entries" ADD CONSTRAINT "list_entries_form_check" CHECK ("form" IS NULL OR ("kind" = 'PROPERTY' AND "form" IN ('HOME', 'SHOP', 'LAND', 'FACTORY', 'OTHER')));
UPDATE list_entries SET form = 'HOME' WHERE id IN ('01992000-0000-7000-8000-000000000101', '01992000-0000-7000-8000-000000000102', '01992000-0000-7000-8000-000000000103');
UPDATE list_entries SET form = 'LAND' WHERE id IN ('01992000-0000-7000-8000-000000000104', '01992000-0000-7000-8000-000000000105', '01992000-0000-7000-8000-000000000106');
UPDATE list_entries SET form = 'SHOP' WHERE id IN ('01992000-0000-7000-8000-000000000107', '01992000-0000-7000-8000-000000000108');
UPDATE list_entries SET form = 'FACTORY' WHERE id = '01992000-0000-7000-8000-000000000109';

-- 2. The properties --------------------------------------------------------------------------------------------------------
CREATE TABLE "listings" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "purpose" TEXT NOT NULL DEFAULT 'SELL',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "step" TEXT NOT NULL DEFAULT 'type',
    "type_id" UUID,
    "city_id" UUID,
    "area_id" UUID,
    "area_text" TEXT,
    "address_encrypted" TEXT,
    "size" DECIMAL(12,2),
    "unit" TEXT,
    "price" BIGINT,
    "bhk" SMALLINT,
    "floor" SMALLINT,
    "floors" SMALLINT,
    "lift" BOOLEAN,
    "parking" SMALLINT,
    "maintenance" BIGINT,
    "carpet" DECIMAL(12,2),
    "built_up" DECIMAL(12,2),
    "super_built_up" DECIMAL(12,2),
    "facing" TEXT,
    "vastu" BOOLEAN,
    "possession" TEXT,
    "ownership" TEXT,
    "gated" BOOLEAN,
    "amenities" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "school" TEXT,
    "hospital" TEXT,
    "description" TEXT,
    "sent_at" TIMESTAMPTZ(3),
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "listings_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "listings_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "list_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "listings_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "list_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "listings_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "list_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "listings_purpose_check" CHECK ("purpose" IN ('SELL', 'RENT')),
    CONSTRAINT "listings_status_check" CHECK ("status" IN ('DRAFT', 'WAITING')),
    -- What is sent is complete, whoever writes it.
    CONSTRAINT "listings_complete_check" CHECK ("status" = 'DRAFT' OR ("type_id" IS NOT NULL AND "city_id" IS NOT NULL AND "size" > 0 AND "unit" IS NOT NULL AND "price" > 0))
);
CREATE INDEX "listings_owner_id_deleted_at_id_idx" ON "listings"("owner_id", "deleted_at", "id");
CREATE INDEX "listings_status_id_idx" ON "listings"("status", "id");
CREATE INDEX "listings_type_id_idx" ON "listings"("type_id");
CREATE INDEX "listings_city_id_idx" ON "listings"("city_id");
CREATE INDEX "listings_area_id_idx" ON "listings"("area_id");

GRANT SELECT, INSERT, UPDATE ON listings TO aangan_app;
ALTER TABLE listings ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
-- The owner and Super Admin; the owner can never make it anything but a draft or a sent one.
CREATE POLICY listings_read ON listings FOR SELECT TO aangan_app USING (app_can_access_user(owner_id));
CREATE POLICY listings_insert ON listings FOR INSERT TO aangan_app WITH CHECK (owner_id = app_user_id() AND status = 'DRAFT');
CREATE POLICY listings_update ON listings FOR UPDATE TO aangan_app
  USING (app_can_access_user(owner_id)) WITH CHECK (app_can_access_user(owner_id) AND status IN ('DRAFT', 'WAITING'));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON listings FROM anon, authenticated;
  END IF;
END
$$;
