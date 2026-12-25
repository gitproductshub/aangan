-- Search by pincode (Web Search; Phase 4.2): the six digits out of the address, which stays sealed. Null = not read yet, '' = none in it. The server
-- writes it with the address, and once for the properties that are there already (listings/pincodes.service.ts).
ALTER TABLE "listings" ADD COLUMN "pincode" TEXT;
ALTER TABLE "listings" ADD CONSTRAINT "listings_pincode_check" CHECK ("pincode" ~ '^([1-9][0-9]{5})?$');
CREATE INDEX "listings_pincode_idx" ON "listings"("pincode") WHERE "pincode" <> '';
CREATE INDEX "listings_no_pincode_idx" ON "listings"("id") WHERE "pincode" IS NULL AND "address_encrypted" IS NOT NULL;

-- It says nothing new beside the address, so what was approved stays as it was approved.
CREATE OR REPLACE FUNCTION listing_look(l listings) RETURNS text
  LANGUAGE sql STABLE
  AS $$
  SELECT md5(
    (jsonb_strip_nulls(to_jsonb(l)) - ARRAY['owner_id', 'price', 'deposit', 'status', 'step', 'sent_at', 'deleted_at', 'created_at', 'updated_at', 'approved_at', 'live_until', 'confirmed_at', 'negotiating', 'sold_at', 'reject_reason', 'approved_look', 'is_test', 'owner_away', 'left_times', 'low', 'pincode'])::text
    || COALESCE((SELECT string_agg(f.id::text, ',' ORDER BY f.kind, f.position, f.id) FROM listing_files f WHERE f.listing_id = l.id AND f.deleted_at IS NULL), '')
  )
$$;
