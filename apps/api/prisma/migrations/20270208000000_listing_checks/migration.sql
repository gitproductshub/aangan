-- Phase 9.8: two properties that look like one, photos that are not good enough (P1 "Fake / duplicate", P7 "Listing"), and the papers of a project for staff with the right.
-- Never part of it: a property that its broker keeps off the website, and whose number the broker wrote down for it (DECISIONS.md, Part 9 rule 8).

ALTER TABLE "listing_files"
  -- The fingerprint of a photo: two that differ in at most 3 of 64 places are the same photo, also in another size or saved once more.
  ADD COLUMN "look" BIGINT,
  -- What the computer found: SMALL, DARK, BLURRY, SHORT (a video).
  ADD COLUMN "hints" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "looked_at" TIMESTAMPTZ(3),
  -- Somebody of Aangan looked at it: it is good as it is.
  ADD COLUMN "fine_at" TIMESTAMPTZ(3);
-- The test properties that are there share a few drawn pictures: they are not compared by them.
UPDATE listing_files f SET looked_at = now() FROM listings l WHERE l.id = f.listing_id AND l.is_test;
CREATE INDEX "listing_files_not_looked_idx" ON "listing_files"("id") WHERE looked_at IS NULL AND deleted_at IS NULL AND kind <> 'PDF';
CREATE INDEX "listing_files_poor_idx" ON "listing_files"("listing_id") WHERE hints <> '{}' AND fine_at IS NULL AND deleted_at IS NULL;
-- Four parts of 16: with at most 3 differences one of the four is always equal.
CREATE INDEX "listing_files_look_1_idx" ON "listing_files"(((look >> 48) & 65535)) WHERE look IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX "listing_files_look_2_idx" ON "listing_files"(((look >> 32) & 65535)) WHERE look IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX "listing_files_look_3_idx" ON "listing_files"(((look >> 16) & 65535)) WHERE look IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX "listing_files_look_4_idx" ON "listing_files"((look & 65535)) WHERE look IS NOT NULL AND deleted_at IS NULL;

ALTER TABLE "listings"
  -- Compared with the others; empty again as soon as something changes that counts.
  ADD COLUMN "compared_at" TIMESTAMPTZ(3),
  -- It was the same property as that one: its photos, hearts and questions went there.
  ADD COLUMN "joined_into_id" UUID;
ALTER TABLE "listings" ADD CONSTRAINT "listings_joined_into_id_fkey" FOREIGN KEY ("joined_into_id") REFERENCES "listings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "listings_joined_into_id_idx" ON "listings"("joined_into_id");
CREATE INDEX "listings_not_compared_idx" ON "listings"("id") WHERE compared_at IS NULL AND status IN ('WAITING', 'LIVE') AND deleted_at IS NULL;

CREATE TABLE "listing_doubles" (
    "id" UUID NOT NULL,
    -- The older one and the newer one.
    "first_id" UUID NOT NULL,
    "second_id" UUID NOT NULL,
    -- PHOTO = the same photo, OWNER = the same member (one phone number = one account), ALIKE = place, kind, size and price of somebody else's.
    "signs" TEXT[] NOT NULL,
    "photos" SMALLINT NOT NULL DEFAULT 0,
    "is_test" BOOLEAN NOT NULL DEFAULT false,
    -- NULL = nobody looked yet; DIFFERENT, REMOVED, JOINED.
    "outcome" TEXT,
    "decided_at" TIMESTAMPTZ(3),
    "decided_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "listing_doubles_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "listing_doubles_two" CHECK (first_id <> second_id),
    CONSTRAINT "listing_doubles_outcome" CHECK ((outcome IS NULL OR outcome IN ('DIFFERENT', 'REMOVED', 'JOINED')) AND (outcome IS NULL) = (decided_at IS NULL))
);
CREATE UNIQUE INDEX "listing_doubles_first_id_second_id_key" ON "listing_doubles"("first_id", "second_id");
CREATE INDEX "listing_doubles_second_id_idx" ON "listing_doubles"("second_id");
CREATE INDEX "listing_doubles_outcome_id_idx" ON "listing_doubles"("outcome", "id");
CREATE INDEX "listing_doubles_decided_by_idx" ON "listing_doubles"("decided_by");
ALTER TABLE "listing_doubles" ADD CONSTRAINT "listing_doubles_first_id_fkey" FOREIGN KEY ("first_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "listing_doubles" ADD CONSTRAINT "listing_doubles_second_id_fkey" FOREIGN KEY ("second_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "listing_doubles" ADD CONSTRAINT "listing_doubles_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

GRANT SELECT, INSERT, UPDATE, DELETE ON listing_doubles TO aangan_app;
ALTER TABLE listing_doubles ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY listing_doubles_system ON listing_doubles FOR ALL TO aangan_app USING (app_is_system()) WITH CHECK (app_is_system());
CREATE POLICY listing_doubles_read ON listing_doubles FOR SELECT TO aangan_app USING (
  (SELECT app_role()) = 'SUPER_ADMIN' OR ((SELECT app_staff_may('listings.check')) AND app_staff_sees_listing(first_id) AND app_staff_sees_listing(second_id))
);
CREATE POLICY listing_doubles_decide ON listing_doubles FOR UPDATE TO aangan_app
  USING ((SELECT app_role()) = 'SUPER_ADMIN' OR (SELECT app_staff_may('listings.check')))
  WITH CHECK ((SELECT app_role()) = 'SUPER_ADMIN' OR (SELECT app_staff_may('listings.check')));
CREATE POLICY listing_doubles_test_apart ON listing_doubles AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));
CREATE POLICY listing_doubles_not_for_a_look ON listing_doubles AS RESTRICTIVE FOR ALL TO aangan_app USING (NOT (SELECT app_looking())) WITH CHECK (NOT (SELECT app_looking()));
CREATE TRIGGER listing_doubles_staff BEFORE UPDATE ON listing_doubles FOR EACH ROW EXECUTE FUNCTION staff_columns('outcome', 'decided_at', 'decided_by');

-- Something changed that counts: it is compared once more. (Named so that it runs before listings_decided.)
CREATE FUNCTION listings_compare() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public
  AS $$
BEGIN
  IF current_user = 'aangan_app' AND NEW.joined_into_id IS DISTINCT FROM OLD.joined_into_id THEN
    RAISE EXCEPTION 'only app_join_listings does this' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF (NEW.type_id, NEW.purpose, NEW.area_id, NEW.area_text, NEW.size, NEW.unit, NEW.price, NEW.bhk, NEW.floor, NEW.off_website, NEW.owner_id)
      IS DISTINCT FROM (OLD.type_id, OLD.purpose, OLD.area_id, OLD.area_text, OLD.size, OLD.unit, OLD.price, OLD.bhk, OLD.floor, OLD.off_website, OLD.owner_id)
    OR (NEW.status = 'WAITING' AND OLD.status <> 'WAITING') OR (NEW.status = 'LIVE' AND OLD.status NOT IN ('LIVE', 'WAITING')) THEN
    NEW.compared_at := NULL;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER listings_compare BEFORE UPDATE ON listings FOR EACH ROW EXECUTE FUNCTION listings_compare();
CREATE FUNCTION listing_files_compare() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  UPDATE listings SET compared_at = NULL WHERE id = NEW.listing_id AND status <> 'DRAFT' AND compared_at IS NOT NULL;
  RETURN NULL;
END
$$;
CREATE TRIGGER listing_files_compare_new AFTER INSERT ON listing_files FOR EACH ROW EXECUTE FUNCTION listing_files_compare();
CREATE TRIGGER listing_files_compare_gone AFTER UPDATE OF deleted_at, look, listing_id ON listing_files FOR EACH ROW EXECUTE FUNCTION listing_files_compare();

-- The fingerprint of what was approved stays what it was.
CREATE OR REPLACE FUNCTION listing_look(l listings) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT md5(
    (jsonb_strip_nulls(to_jsonb(l)) - ARRAY['owner_id', 'price', 'deposit', 'status', 'step', 'sent_at', 'deleted_at', 'created_at', 'updated_at', 'approved_at', 'live_until', 'confirmed_at', 'negotiating', 'sold_at', 'reject_reason', 'approved_look', 'is_test', 'owner_away', 'left_times', 'low', 'pincode', 'off_website', 'by_staff', 'held_at', 'held_reason', 'corrected_at', 'compared_at', 'joined_into_id'])::text
    || COALESCE((SELECT string_agg(f.id::text, ',' ORDER BY f.kind, f.position, f.id) FROM listing_files f WHERE f.listing_id = l.id AND f.deleted_at IS NULL), '')
  )
$$;

-- Who checks properties may also take one down that is not real or stands there twice, and take a wrong photo out of it.
CREATE OR REPLACE FUNCTION listings_staff_guard(was listings, now_is listings) RETURNS void
  LANGUAGE plpgsql STABLE SET search_path = public
  AS $$
DECLARE
  -- `low` is counted anew over all properties of an owner; `compared_at` empties itself.
  free text[] := ARRAY['updated_at', 'low', 'owner_away', 'compared_at'];
  answers text[] := ARRAY['type_id', 'city_id', 'area_id', 'area_text', 'address_encrypted', 'pincode', 'lat', 'lng', 'size', 'unit', 'price', 'bhk', 'floor', 'floors', 'lift', 'parking', 'maintenance', 'carpet', 'built_up', 'super_built_up', 'facing', 'vastu', 'possession', 'ownership', 'gated', 'amenities', 'school', 'hospital', 'description', 'deposit', 'tenants', 'furnishing', 'survey_encrypted', 'water', 'road', 'truck', 'power', 'zone'];
  edits boolean := app_staff_may('listings.edit');
  works boolean := app_staff_may('listings.status');
  decides boolean := app_staff_may('listings.approve');
  checks boolean := app_staff_may('listings.check');
  step_ok boolean;
BEGIN
  IF was.status = 'DRAFT' THEN
    -- Only one that Aangan is putting in for him: written, sent to the check, or thrown away.
    step_ok := edits AND was.by_staff AND now_is.status IN ('DRAFT', 'WAITING');
    free := free || answers || ARRAY['purpose', 'step', 'status', 'sent_at', 'reject_reason', 'deleted_at', 'undo_until'];
  ELSE
    step_ok := now_is.status = was.status
      OR (works AND was.status = 'LIVE' AND now_is.status = 'SOLD')
      OR (decides AND was.status = 'WAITING' AND now_is.status = 'LIVE')
      OR ((decides OR checks) AND was.status IN ('WAITING', 'LIVE') AND now_is.status = 'REJECTED');
    free := free || ARRAY['status'];
    IF edits OR checks THEN
      free := free || ARRAY['corrected_at'];
    END IF;
    IF edits THEN
      free := free || answers;
    END IF;
    IF works THEN
      free := free || ARRAY['held_at', 'held_reason', 'live_until', 'confirmed_at', 'negotiating', 'sold_at', 'left_times'];
    END IF;
    IF (decides OR checks) AND now_is.status <> was.status THEN
      free := free || ARRAY['approved_at', 'approved_look', 'live_until', 'confirmed_at', 'negotiating', 'reject_reason', 'held_at', 'held_reason'];
    END IF;
  END IF;
  IF NOT step_ok OR (to_jsonb(now_is) - free) IS DISTINCT FROM (to_jsonb(was) - free) THEN
    RAISE EXCEPTION 'staff may not change this' USING ERRCODE = 'insufficient_privilege';
  END IF;
END
$$;
DROP POLICY listings_staff_change ON listings;
CREATE POLICY listings_staff_change ON listings FOR UPDATE TO aangan_app
  USING (NOT off_website AND (status <> 'DRAFT' OR by_staff) AND (SELECT app_staff_may('listings.approve', 'listings.edit', 'listings.status', 'listings.check')))
  WITH CHECK (NOT off_website AND (SELECT app_staff_may('listings.approve', 'listings.edit', 'listings.status', 'listings.check')));
DROP POLICY listing_files_staff_change ON listing_files;
CREATE POLICY listing_files_staff_change ON listing_files FOR UPDATE TO aangan_app
  USING (kind IN ('PHOTO', 'VIDEO') AND (SELECT app_staff_may('listings.edit', 'listings.check')) AND app_staff_sees_listing(listing_id))
  WITH CHECK (kind IN ('PHOTO', 'VIDEO') AND (SELECT app_staff_may('listings.edit', 'listings.check')));
DROP TRIGGER listing_files_staff ON listing_files;
CREATE TRIGGER listing_files_staff BEFORE UPDATE ON listing_files FOR EACH ROW EXECUTE FUNCTION staff_columns('position', 'deleted_at', 'updated_at', 'fine_at');

-- An enquiry stays with its property, only not when that one was joined into another.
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
  ELSIF (NEW.listing_id IS DISTINCT FROM OLD.listing_id AND NOT EXISTS (SELECT 1 FROM listings j WHERE j.id = OLD.listing_id AND j.joined_into_id = NEW.listing_id)) OR NEW.project_id IS DISTINCT FROM OLD.project_id OR NEW.is_test <> OLD.is_test
    OR NEW.words_encrypted IS DISTINCT FROM OLD.words_encrypted
    OR ((NEW.from_id <> OLD.from_id OR NEW.to_id <> OLD.to_id OR NEW.shop_id IS DISTINCT FROM OLD.shop_id) AND COALESCE(current_setting('app.role', true), '') <> 'SUPER_ADMIN' AND NOT app_is_system()) THEN
    RAISE EXCEPTION 'the people of an enquiry stay' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

-- Two of the same member become one: what the other one has goes to the one that stays. Gives back the photos that moved, or nothing when it does not fit:
-- another owner, not both up or waiting, or somebody else is bound to the one that goes (an agreement, a customer who was registered).
CREATE FUNCTION app_join_listings(gone uuid, stays uuid, most int) RETURNS int
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  n int;
  room int;
  last int;
BEGIN
  IF NOT (app_role() = 'SUPER_ADMIN' OR (app_staff_may('listings.check') AND app_staff_sees_listing(gone) AND app_staff_sees_listing(stays))) THEN RETURN NULL; END IF;
  PERFORM 1 FROM listings WHERE id IN (gone, stays) ORDER BY id FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM listing_doubles d WHERE d.outcome IS NULL AND ((d.first_id = gone AND d.second_id = stays) OR (d.first_id = stays AND d.second_id = gone)))
    OR (SELECT count(DISTINCT l.owner_id) <> 1 OR count(*) <> 2 OR count(DISTINCT l.purpose) <> 1 FROM listings l
        WHERE l.id IN (gone, stays) AND l.deleted_at IS NULL AND NOT l.off_website AND l.status IN ('WAITING', 'LIVE') AND (app_tests() OR l.is_test = app_is_test()))
    OR EXISTS (SELECT 1 FROM agreements a WHERE a.listing_id = gone) OR EXISTS (SELECT 1 FROM customer_claims c WHERE c.listing_id = gone) THEN
    RETURN NULL;
  END IF;
  PERFORM set_config('app.system', 'on', true);
  UPDATE listings SET joined_into_id = stays WHERE id = gone;
  SELECT GREATEST(most - count(*), 0), COALESCE(max(f.position), 0) INTO room, last FROM listing_files f WHERE f.listing_id = stays AND f.kind = 'PHOTO' AND f.deleted_at IS NULL;
  -- Photos that the one that stays does not have yet, as many as there is room for.
  WITH new AS (
    SELECT f.id, row_number() OVER (ORDER BY f.position, f.id) AS at FROM listing_files f
    WHERE f.listing_id = gone AND f.kind = 'PHOTO' AND f.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM listing_files t WHERE t.listing_id = stays AND t.kind = 'PHOTO' AND t.deleted_at IS NULL AND t.look IS NOT NULL AND f.look IS NOT NULL AND bit_count((t.look # f.look)::bit(64)) <= 3)
  )
  UPDATE listing_files f SET listing_id = stays, position = last + new.at FROM new WHERE f.id = new.id AND new.at <= room;
  GET DIAGNOSTICS n = ROW_COUNT;
  -- Hearts, and who asked about it: whoever has both already keeps the one of the property that stays.
  UPDATE saved_listings s SET listing_id = stays WHERE s.listing_id = gone AND NOT EXISTS (SELECT 1 FROM saved_listings t WHERE t.listing_id = stays AND t.user_id = s.user_id);
  UPDATE enquiries e SET listing_id = stays WHERE e.listing_id = gone AND NOT EXISTS (SELECT 1 FROM enquiries t WHERE t.listing_id = stays AND t.from_id = e.from_id AND t.to_id = e.to_id);
  UPDATE listing_reports r SET listing_id = stays WHERE r.listing_id = gone AND NOT EXISTS (SELECT 1 FROM listing_reports t WHERE t.listing_id = stays AND t.from_id = r.from_id);
  UPDATE tickets SET listing_id = stays WHERE listing_id = gone;
  PERFORM set_config('app.system', '', true);
  RETURN n;
END
$$;

-- The document locker (P7 "Verification"): only to look, with a right that no staff role has at the start. Each look gets its line (locker_looks) and its reason (change log).
CREATE POLICY locker_files_staff ON locker_files FOR SELECT TO aangan_app USING (deleted_at IS NULL AND (SELECT app_staff_may('verify.documents')));
-- Which projects have papers, and whose they are: a staff member has no other way to the projects of a company.
CREATE FUNCTION locker_shelves(q text) RETURNS TABLE (id uuid, name text, company text, city text, status text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT p.id, p.name::text, c.name::text, u.city::text, p.status::text
  FROM projects p JOIN companies c ON c.id = p.company_id JOIN users u ON u.id = c.owner_id
  WHERE (app_role() = 'SUPER_ADMIN' OR app_staff_may('verify.documents')) AND p.deleted_at IS NULL AND (app_tests() OR p.is_test = app_is_test()) AND u.status <> 'CLOSED'
    AND EXISTS (SELECT 1 FROM locker_files f WHERE f.project_id = p.id AND f.deleted_at IS NULL)
    AND (q = '' OR p.name ILIKE '%' || q || '%' OR c.name ILIKE '%' || q || '%')
$$;

REVOKE EXECUTE ON FUNCTION listings_compare(), listing_files_compare(), app_join_listings(uuid, uuid, int), locker_shelves(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION listings_compare(), app_join_listings(uuid, uuid, int), locker_shelves(text) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON listing_doubles FROM anon, authenticated;
    REVOKE ALL ON FUNCTION listings_compare(), listing_files_compare(), app_join_listings(uuid, uuid, int), locker_shelves(text) FROM anon, authenticated;
  END IF;
END
$$;
