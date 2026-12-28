-- Customers ask a vendor (P6 "Customer inquiry dashboard", "Call and WhatsApp button", "Google Maps location"; Phase 8.3). Only added: an enquiry can be about a
-- shop too, with the words of the customer; the pin of a shop. Runs the same on Supabase and plain PostgreSQL.

-- 1. Where the shop is: for everybody, a shop wants to be found -----------------------------------------------------------------------
ALTER TABLE "vendor_shops" ADD COLUMN "lat" DECIMAL(9,6), ADD COLUMN "lng" DECIMAL(9,6);
ALTER TABLE "vendor_shops" ADD CONSTRAINT "vendor_shops_pin" CHECK ((lat IS NULL) = (lng IS NULL));

-- 2. An enquiry is about a property, a project or a shop --------------------------------------------------------------------------------
-- words_encrypted: what the customer needs, in his own words; sealed, read only by him and the vendor. No visit: a vendor and a customer agree on the phone.
ALTER TABLE "enquiries" ADD COLUMN "shop_id" UUID, ADD COLUMN "words_encrypted" TEXT;
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "vendor_shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "enquiries" DROP CONSTRAINT "enquiries_about_check";
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_about_check" CHECK (num_nonnulls("listing_id", "project_id", "shop_id") = 1);
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_shop_check" CHECK (CASE WHEN "shop_id" IS NULL THEN "words_encrypted" IS NULL ELSE "visit_at" IS NULL END);
CREATE UNIQUE INDEX "enquiries_shop_id_from_id_key" ON "enquiries"("shop_id", "from_id");

-- Who asks whom is decided here, whatever the app writes; what the customer wrote stays as he wrote it.
CREATE OR REPLACE FUNCTION enquiries_people() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  l record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.shop_id IS NOT NULL THEN
      SELECT s.is_test, s.user_id AS owner_id INTO l FROM vendor_shops s JOIN users u ON u.id = s.user_id
        WHERE s.id = NEW.shop_id AND s.name IS NOT NULL AND u.role = 'VENDOR' AND u.status IN ('ACTIVE', 'DEMO')
          AND EXISTS (SELECT 1 FROM vendor_categories c JOIN list_entries e ON e.id = c.category_id WHERE c.shop_id = s.id AND e.hidden_at IS NULL);
    ELSIF NEW.project_id IS NOT NULL THEN
      SELECT p.is_test, c.owner_id INTO l FROM projects p JOIN companies c ON c.id = p.company_id JOIN users u ON u.id = c.owner_id
        WHERE p.id = NEW.project_id AND p.deleted_at IS NULL AND p.status = 'LIVE' AND u.status IN ('ACTIVE', 'DEMO');
    ELSE
      SELECT is_test, listing_contact(NEW.listing_id) AS owner_id INTO l FROM listings WHERE id = NEW.listing_id AND deleted_at IS NULL AND status = 'LIVE' AND NOT owner_away;
    END IF;
    IF NOT FOUND OR l.is_test IS DISTINCT FROM (SELECT u.is_test FROM users u WHERE u.id = NEW.from_id) THEN
      RAISE EXCEPTION 'this property takes no enquiry' USING ERRCODE = 'check_violation';
    END IF;
    NEW.to_id := l.owner_id;
    NEW.is_test := l.is_test;
  ELSIF NEW.listing_id IS DISTINCT FROM OLD.listing_id OR NEW.project_id IS DISTINCT FROM OLD.project_id OR NEW.is_test <> OLD.is_test
    OR NEW.words_encrypted IS DISTINCT FROM OLD.words_encrypted
    OR ((NEW.from_id <> OLD.from_id OR NEW.to_id <> OLD.to_id OR NEW.shop_id IS DISTINCT FROM OLD.shop_id) AND COALESCE(current_setting('app.role', true), '') <> 'SUPER_ADMIN' AND NOT app_is_system()) THEN
    RAISE EXCEPTION 'the people of an enquiry stay' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

-- 3. The other person: the customer reads the name of the shop, not of the account ----------------------------------------------------------
CREATE OR REPLACE FUNCTION enquiry_people(ids uuid[]) RETURNS TABLE (id uuid, name text, phone_encrypted text, away boolean, auto_reply text, broker boolean, contact text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT e.id, CASE WHEN e.from_id = app_user_id() AND s.id IS NOT NULL THEN COALESCE(s.name, u.full_name) ELSE u.full_name END::text, CASE WHEN u.status IN ('ACTIVE', 'DEMO') THEN u.phone_encrypted::text END,
    u.status NOT IN ('ACTIVE', 'DEMO'), CASE WHEN e.from_id = app_user_id() AND u.status IN ('ACTIVE', 'DEMO') THEN u.auto_reply END, u.role = 'BROKER', NULL::text
  FROM enquiries e JOIN users u ON u.id = CASE WHEN e.from_id = app_user_id() THEN e.to_id ELSE e.from_id END LEFT JOIN vendor_shops s ON s.id = e.shop_id
  WHERE e.id = ANY(ids) AND e.project_id IS NULL AND app_user_id() IN (e.from_id, e.to_id)
  UNION ALL
  SELECT e.id, c.name, CASE WHEN o.status IN ('ACTIVE', 'DEMO') THEN COALESCE(s.phone_encrypted, o.phone_encrypted)::text END, o.status NOT IN ('ACTIVE', 'DEMO'),
    CASE WHEN o.status IN ('ACTIVE', 'DEMO') THEN o.auto_reply END, false, CASE WHEN o.status IN ('ACTIVE', 'DEMO') THEN COALESCE(s.full_name, o.full_name)::text END
  FROM enquiries e JOIN project_leads l ON l.enquiry_id = e.id JOIN companies c ON c.id = l.company_id JOIN users o ON o.id = c.owner_id
    LEFT JOIN users s ON s.id = l.assigned_to AND s.status = 'ACTIVE' AND s.phone_encrypted IS NOT NULL
  WHERE e.id = ANY(ids) AND e.from_id = app_user_id()
$$;
-- The shop he asked, as long as everybody sees it: only its card, for the two sides of the enquiry.
CREATE FUNCTION enquiry_shops(ids uuid[]) RETURNS TABLE (enquiry uuid, id uuid, name text, city text, photo uuid, categories jsonb)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT * FROM (
    SELECT e.id AS enquiry, s.id, s.name, u.city::text, s.photo_id, (SELECT jsonb_agg(jsonb_build_object('en', k.name_en, 'hi', k.name_hi, 'gu', k.name_gu) ORDER BY k.id)
      FROM vendor_categories c JOIN list_entries k ON k.id = c.category_id WHERE c.shop_id = s.id AND k.hidden_at IS NULL) AS categories
    FROM enquiries e JOIN vendor_shops s ON s.id = e.shop_id JOIN users u ON u.id = s.user_id
    WHERE e.id = ANY(ids) AND app_user_id() IN (e.from_id, e.to_id) AND s.name IS NOT NULL AND u.status IN ('ACTIVE', 'DEMO')
  ) AS x WHERE x.categories IS NOT NULL
$$;
REVOKE EXECUTE ON FUNCTION enquiry_shops(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION enquiry_shops(uuid[]) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION enquiry_shops(uuid[]) FROM anon, authenticated;
  END IF;
END
$$;
