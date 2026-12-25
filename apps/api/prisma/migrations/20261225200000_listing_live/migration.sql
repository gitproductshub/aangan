-- A property from "sent" to Live, 60 days, "still available?" and Sold (P1 Listing, V3-3, V3-6, V3-7; Phase 3.4). Only added: new
-- columns, more states, one trigger. Runs the same on Supabase and plain PostgreSQL.

ALTER TABLE "listings"
  ADD COLUMN "approved_at" TIMESTAMPTZ(3),
  ADD COLUMN "live_until" TIMESTAMPTZ(3),
  ADD COLUMN "confirmed_at" TIMESTAMPTZ(3),
  ADD COLUMN "negotiating" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "sold_at" TIMESTAMPTZ(3),
  ADD COLUMN "reject_reason" TEXT;
ALTER TABLE "listings" DROP CONSTRAINT "listings_status_check";
ALTER TABLE "listings" ADD CONSTRAINT "listings_status_check" CHECK ("status" IN ('DRAFT', 'WAITING', 'LIVE', 'REJECTED', 'SOLD'));
ALTER TABLE "listings" ADD CONSTRAINT "listings_times_check" CHECK (
  ("status" <> 'LIVE' OR ("approved_at" IS NOT NULL AND "live_until" IS NOT NULL AND "confirmed_at" IS NOT NULL))
  AND ("status" <> 'SOLD' OR "sold_at" IS NOT NULL)
  AND ("status" <> 'REJECTED' OR "reject_reason" IS NOT NULL)
);
CREATE INDEX "listings_status_live_until_idx" ON "listings"("status", "live_until");

DROP POLICY listings_update ON listings;
CREATE POLICY listings_update ON listings FOR UPDATE TO aangan_app
  USING (app_can_access_user(owner_id)) WITH CHECK (app_can_access_user(owner_id));

-- Only Super Admin makes a property Live, refuses it or gives it to another owner. What was approved stays as it was approved:
-- the owner changes only the price while it is Live.
CREATE FUNCTION listings_decided() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF current_user <> 'aangan_app' OR app_is_system() OR COALESCE(app_role(), '') = 'SUPER_ADMIN' THEN
    RETURN NEW;
  END IF;
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id
    OR (NEW.status IN ('LIVE', 'REJECTED') AND NEW.status <> OLD.status)
    OR (NEW.status = 'LIVE' AND (NEW.type_id, NEW.purpose, NEW.city_id, NEW.area_id, NEW.area_text, NEW.address_encrypted, NEW.size, NEW.unit, NEW.school, NEW.hospital, NEW.description, NEW.approved_at)
      IS DISTINCT FROM (OLD.type_id, OLD.purpose, OLD.city_id, OLD.area_id, OLD.area_text, OLD.address_encrypted, OLD.size, OLD.unit, OLD.school, OLD.hospital, OLD.description, OLD.approved_at))
  THEN
    RAISE EXCEPTION 'only Super Admin decides about a listing' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER listings_decided BEFORE UPDATE ON listings FOR EACH ROW EXECUTE FUNCTION listings_decided();
