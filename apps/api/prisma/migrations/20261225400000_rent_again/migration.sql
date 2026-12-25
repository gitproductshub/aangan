-- After the owner's test of 25/12/2026 (Phase 3.5a). Only added: a kind of questions of its own for a flat, and one column. Runs the
-- same on Supabase and plain PostgreSQL.

-- 1. A flat is asked on which floor it is, a house is not ------------------------------------------------------------------------
ALTER TABLE "list_entries" DROP CONSTRAINT "list_entries_form_check";
ALTER TABLE "list_entries" ADD CONSTRAINT "list_entries_form_check" CHECK ("form" IS NULL OR ("kind" = 'PROPERTY' AND "form" IN ('FLAT', 'HOME', 'SHOP', 'LAND', 'FARM', 'FACTORY', 'ESTATE', 'OTHER')));
UPDATE list_entries SET form = 'FLAT' WHERE id = '01992000-0000-7000-8000-000000000101';

-- 2. A rented-out property put up again as it was approved goes Live without a new check -----------------------------------------
-- The fingerprint of everything that was approved, with its files in their order; price and deposit are the owner's own.
ALTER TABLE "listings" ADD COLUMN "approved_look" TEXT;
CREATE FUNCTION listing_look(l listings) RETURNS text
  LANGUAGE sql STABLE
  AS $$
  SELECT md5(
    (jsonb_strip_nulls(to_jsonb(l)) - ARRAY['owner_id', 'price', 'deposit', 'status', 'step', 'sent_at', 'deleted_at', 'created_at', 'updated_at', 'approved_at', 'live_until', 'confirmed_at', 'negotiating', 'sold_at', 'reject_reason', 'approved_look'])::text
    || COALESCE((SELECT string_agg(f.id::text, ',' ORDER BY f.kind, f.position, f.id) FROM listing_files f WHERE f.listing_id = l.id AND f.deleted_at IS NULL), '')
  )
$$;
GRANT EXECUTE ON FUNCTION listing_look(listings) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION listing_look(listings) FROM anon, authenticated;
  END IF;
END
$$;
-- What is Live or rented now could not change since it was approved (only the price could).
UPDATE listings l SET approved_look = listing_look(l) WHERE status IN ('LIVE', 'SOLD');

-- Who decides: Super Admin, with one exception: the owner puts a rented-out property up again, exactly as it was approved.
CREATE OR REPLACE FUNCTION listings_decided() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
DECLARE
  again boolean := false;
BEGIN
  IF current_user = 'aangan_app' AND NOT app_is_system() AND COALESCE(app_role(), '') <> 'SUPER_ADMIN' THEN
    IF NEW.status = 'LIVE' AND OLD.status = 'DRAFT' AND NEW.purpose = 'RENT' AND OLD.approved_look IS NOT NULL THEN
      again := listing_look(NEW) = OLD.approved_look;
    END IF;
    IF NEW.owner_id IS DISTINCT FROM OLD.owner_id
      OR (NEW.approved_look IS NOT NULL AND NEW.approved_look IS DISTINCT FROM OLD.approved_look)
      OR (NEW.status IN ('LIVE', 'REJECTED') AND NEW.status <> OLD.status AND NOT again)
      OR (NEW.status = 'LIVE' AND NOT again AND (NEW.type_id, NEW.purpose, NEW.city_id, NEW.area_id, NEW.area_text, NEW.address_encrypted, NEW.size, NEW.unit, NEW.school, NEW.hospital, NEW.description, NEW.approved_at, NEW.survey_encrypted)
        IS DISTINCT FROM (OLD.type_id, OLD.purpose, OLD.city_id, OLD.area_id, OLD.area_text, OLD.address_encrypted, OLD.size, OLD.unit, OLD.school, OLD.hospital, OLD.description, OLD.approved_at, OLD.survey_encrypted))
    THEN
      RAISE EXCEPTION 'only Super Admin decides about a listing' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  IF NEW.status = 'LIVE' AND OLD.status <> 'LIVE' THEN
    NEW.approved_look := listing_look(NEW);
  END IF;
  RETURN NEW;
END
$$;
