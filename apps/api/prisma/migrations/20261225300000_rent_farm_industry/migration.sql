-- Give on rent, farm land and industry (P5 Rent dena, Farmer, Industry; Phase 3.5). Only added: new columns, two more kinds of
-- questions, two more property types. Runs the same on Supabase and plain PostgreSQL.

ALTER TABLE "listings"
  ADD COLUMN "deposit" BIGINT,
  ADD COLUMN "tenants" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "furnishing" TEXT,
  ADD COLUMN "survey_encrypted" TEXT,
  ADD COLUMN "water" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "road" BOOLEAN,
  ADD COLUMN "truck" BOOLEAN,
  ADD COLUMN "power" INTEGER,
  ADD COLUMN "zone" TEXT;
-- On rent it is only complete with a deposit (0 = none).
ALTER TABLE "listings" ADD CONSTRAINT "listings_rent_check" CHECK ("status" = 'DRAFT' OR "purpose" <> 'RENT' OR "deposit" >= 0);

ALTER TABLE "list_entries" DROP CONSTRAINT "list_entries_form_check";
ALTER TABLE "list_entries" ADD CONSTRAINT "list_entries_form_check" CHECK ("form" IS NULL OR ("kind" = 'PROPERTY' AND "form" IN ('HOME', 'SHOP', 'LAND', 'FARM', 'FACTORY', 'ESTATE', 'OTHER')));
UPDATE list_entries SET form = 'FARM' WHERE id = '01992000-0000-7000-8000-000000000106';

-- Godown and industrial land (P5 Industry). One that Super Admin added himself under the same name stays, and gets the right questions.
UPDATE list_entries SET form = 'FACTORY' WHERE kind = 'PROPERTY' AND form IS NULL AND lower(name_en) = 'godown';
UPDATE list_entries SET form = 'ESTATE' WHERE kind = 'PROPERTY' AND form IS NULL AND lower(name_en) = 'industrial land';
INSERT INTO list_entries ("id", "kind", "name_en", "name_hi", "name_gu", "form")
SELECT v.id::uuid, 'PROPERTY', v.en, v.hi, v.gu, v.form
FROM (VALUES
  ('01992000-0000-7000-8000-000000000110', 'Godown', 'गोदाम', 'ગોડાઉન', 'FACTORY'),
  ('01992000-0000-7000-8000-000000000111', 'Industrial land', 'इंडस्ट्रियल ज़मीन', 'ઔદ્યોગિક જમીન', 'ESTATE')
) AS v(id, en, hi, gu, form)
WHERE NOT EXISTS (SELECT 1 FROM list_entries e WHERE e.kind = 'PROPERTY' AND lower(e.name_en) = lower(v.en));

-- What was approved stays as it was approved; the owner changes only price and deposit while it is Live.
CREATE OR REPLACE FUNCTION listings_decided() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF current_user <> 'aangan_app' OR app_is_system() OR COALESCE(app_role(), '') = 'SUPER_ADMIN' THEN
    RETURN NEW;
  END IF;
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id
    OR (NEW.status IN ('LIVE', 'REJECTED') AND NEW.status <> OLD.status)
    OR (NEW.status = 'LIVE' AND (NEW.type_id, NEW.purpose, NEW.city_id, NEW.area_id, NEW.area_text, NEW.address_encrypted, NEW.size, NEW.unit, NEW.school, NEW.hospital, NEW.description, NEW.approved_at, NEW.survey_encrypted)
      IS DISTINCT FROM (OLD.type_id, OLD.purpose, OLD.city_id, OLD.area_id, OLD.area_text, OLD.address_encrypted, OLD.size, OLD.unit, OLD.school, OLD.hospital, OLD.description, OLD.approved_at, OLD.survey_encrypted))
  THEN
    RAISE EXCEPTION 'only Super Admin decides about a listing' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
