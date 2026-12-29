-- Phase 9.7: staff and the properties of members (P7 "Listing"): approve and refuse, correct, put one in for a member, sold / renew / end, hide and show.
-- Staff work as themselves, never as the member: what they may read and which columns they may change is said here once more (DECISIONS.md, Part 9 rules 7 and 8).
-- Never for them: a property that its broker keeps off the website, and whose it is or was (listing_owners).

ALTER TABLE "listings"
  -- Put in by Aangan for its owner; his own again as soon as he opens it to change it.
  ADD COLUMN "by_staff" BOOLEAN NOT NULL DEFAULT false,
  -- Hidden by Aangan, and why (the owner reads it); nobody finds it until Aangan shows it again.
  ADD COLUMN "held_at" TIMESTAMPTZ(3),
  ADD COLUMN "held_reason" TEXT,
  -- Aangan put something right in it; the owner sees when.
  ADD COLUMN "corrected_at" TIMESTAMPTZ(3),
  ADD CONSTRAINT "listings_held_check" CHECK ((held_at IS NULL) = (held_reason IS NULL));

-- The fingerprint stays what it was: the new columns are not part of what was approved. It counts the papers too, also for staff who cannot see them.
CREATE OR REPLACE FUNCTION listing_look(l listings) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT md5(
    (jsonb_strip_nulls(to_jsonb(l)) - ARRAY['owner_id', 'price', 'deposit', 'status', 'step', 'sent_at', 'deleted_at', 'created_at', 'updated_at', 'approved_at', 'live_until', 'confirmed_at', 'negotiating', 'sold_at', 'reject_reason', 'approved_look', 'is_test', 'owner_away', 'left_times', 'low', 'pincode', 'off_website', 'by_staff', 'held_at', 'held_reason', 'corrected_at'])::text
    || COALESCE((SELECT string_agg(f.id::text, ',' ORDER BY f.kind, f.position, f.id) FROM listing_files f WHERE f.listing_id = l.id AND f.deleted_at IS NULL), '')
  )
$$;

-- Hidden by Aangan = nobody finds it, by the mark that every list, page and enquiry asks for already.
CREATE OR REPLACE FUNCTION listings_owner_away() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  NEW.owner_away := NEW.held_at IS NOT NULL OR NOT COALESCE((SELECT u.status IN ('ACTIVE', 'DEMO') FROM users u WHERE u.id = NEW.owner_id), false);
  RETURN NEW;
END
$$;
DROP TRIGGER listings_owner_away ON listings;
CREATE TRIGGER listings_owner_away BEFORE INSERT OR UPDATE OF owner_id, owner_away, held_at ON listings FOR EACH ROW EXECUTE FUNCTION listings_owner_away();

-- What a staff member may change in a row, from the rights of his staff role.
CREATE FUNCTION listings_staff_guard(was listings, now_is listings) RETURNS void
  LANGUAGE plpgsql STABLE SET search_path = public
  AS $$
DECLARE
  -- `low` is counted anew over all properties of an owner.
  free text[] := ARRAY['updated_at', 'low', 'owner_away'];
  answers text[] := ARRAY['type_id', 'city_id', 'area_id', 'area_text', 'address_encrypted', 'pincode', 'lat', 'lng', 'size', 'unit', 'price', 'bhk', 'floor', 'floors', 'lift', 'parking', 'maintenance', 'carpet', 'built_up', 'super_built_up', 'facing', 'vastu', 'possession', 'ownership', 'gated', 'amenities', 'school', 'hospital', 'description', 'deposit', 'tenants', 'furnishing', 'survey_encrypted', 'water', 'road', 'truck', 'power', 'zone'];
  edits boolean := app_staff_may('listings.edit');
  works boolean := app_staff_may('listings.status');
  decides boolean := app_staff_may('listings.approve');
  step_ok boolean;
BEGIN
  IF was.status = 'DRAFT' THEN
    -- Only one that Aangan is putting in for him: written, sent to the check, or thrown away.
    step_ok := edits AND was.by_staff AND now_is.status IN ('DRAFT', 'WAITING');
    free := free || answers || ARRAY['purpose', 'step', 'status', 'sent_at', 'reject_reason', 'deleted_at', 'undo_until'];
  ELSE
    step_ok := now_is.status = was.status
      OR (works AND was.status = 'LIVE' AND now_is.status = 'SOLD')
      OR (decides AND ((was.status = 'WAITING' AND now_is.status IN ('LIVE', 'REJECTED')) OR (was.status = 'LIVE' AND now_is.status = 'REJECTED')));
    free := free || ARRAY['status'];
    IF edits THEN
      free := free || answers || ARRAY['corrected_at'];
    END IF;
    IF works THEN
      free := free || ARRAY['held_at', 'held_reason', 'live_until', 'confirmed_at', 'negotiating', 'sold_at', 'left_times'];
    END IF;
    IF decides AND now_is.status <> was.status THEN
      free := free || ARRAY['approved_at', 'approved_look', 'live_until', 'confirmed_at', 'negotiating', 'reject_reason', 'held_at', 'held_reason'];
    END IF;
  END IF;
  IF NOT step_ok OR (to_jsonb(now_is) - free) IS DISTINCT FROM (to_jsonb(was) - free) THEN
    RAISE EXCEPTION 'staff may not change this' USING ERRCODE = 'insufficient_privilege';
  END IF;
END
$$;

-- Who decides: Super Admin and staff with the right, with one exception: the owner puts a rented-out property up again, exactly as it was approved.
CREATE OR REPLACE FUNCTION listings_decided() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
DECLARE
  again boolean := false;
  aangan boolean := COALESCE(app_role(), '') IN ('SUPER_ADMIN', 'STAFF');
BEGIN
  IF current_user = 'aangan_app' AND NOT app_is_system() THEN
    IF app_role() = 'STAFF' THEN
      PERFORM listings_staff_guard(OLD, NEW);
    ELSIF NOT aangan THEN
      -- Hidden by Aangan: only a draft that is checked again takes that away, also for one that is put on rent again.
      IF NEW.held_at IS NULL AND OLD.held_at IS NOT NULL AND NEW.status = 'DRAFT' THEN
        NEW.approved_look := NULL;
      ELSIF (NEW.held_at, NEW.held_reason) IS DISTINCT FROM (OLD.held_at, OLD.held_reason) THEN
        RAISE EXCEPTION 'only Aangan hides or shows a listing' USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF NEW.status = 'LIVE' AND OLD.status = 'DRAFT' AND NEW.purpose = 'RENT' AND OLD.approved_look IS NOT NULL THEN
        again := listing_look(NEW) = OLD.approved_look;
      END IF;
      IF NEW.owner_id IS DISTINCT FROM OLD.owner_id
        OR (NEW.by_staff AND NOT OLD.by_staff)
        OR (NEW.approved_look IS NOT NULL AND NEW.approved_look IS DISTINCT FROM OLD.approved_look)
        OR (NEW.status IN ('LIVE', 'REJECTED') AND NEW.status <> OLD.status AND NOT again)
        OR (NEW.status = 'LIVE' AND NOT again AND (NEW.type_id, NEW.purpose, NEW.city_id, NEW.area_id, NEW.area_text, NEW.address_encrypted, NEW.size, NEW.unit, NEW.school, NEW.hospital, NEW.description, NEW.approved_at, NEW.survey_encrypted)
          IS DISTINCT FROM (OLD.type_id, OLD.purpose, OLD.city_id, OLD.area_id, OLD.area_text, OLD.address_encrypted, OLD.size, OLD.unit, OLD.school, OLD.hospital, OLD.description, OLD.approved_at, OLD.survey_encrypted))
      THEN
        RAISE EXCEPTION 'only Super Admin decides about a listing' USING ERRCODE = 'insufficient_privilege';
      END IF;
    END IF;
  END IF;
  -- Also what Aangan put right while it is up: that is what stands approved now.
  IF NEW.status = 'LIVE' AND (OLD.status <> 'LIVE' OR (aangan AND NEW.corrected_at IS DISTINCT FROM OLD.corrected_at)) THEN
    NEW.approved_look := listing_look(NEW);
  END IF;
  RETURN NEW;
END
$$;

-- What staff read: what was sent once and stands on the website, and the drafts that Aangan writes for a member.
DROP POLICY listings_staff_read ON listings;
CREATE POLICY listings_staff_read ON listings FOR SELECT TO aangan_app USING (
  (status <> 'DRAFT' OR by_staff) AND NOT off_website
  AND (SELECT app_staff_may('members.view', 'listings.approve', 'listings.edit', 'listings.status', 'listings.check'))
);
CREATE POLICY listings_staff_change ON listings FOR UPDATE TO aangan_app
  USING (NOT off_website AND (status <> 'DRAFT' OR by_staff) AND (SELECT app_staff_may('listings.approve', 'listings.edit', 'listings.status')))
  WITH CHECK (NOT off_website AND (SELECT app_staff_may('listings.approve', 'listings.edit', 'listings.status')));
CREATE POLICY listings_staff_add ON listings FOR INSERT TO aangan_app WITH CHECK (
  by_staff AND status = 'DRAFT' AND NOT off_website AND (SELECT app_staff_may('listings.edit'))
  AND EXISTS (SELECT 1 FROM users u WHERE u.id = owner_id AND u.role IN ('CUSTOMER', 'BROKER', 'DEVELOPER') AND u.status IN ('ACTIVE', 'DEMO'))
);
-- Whose property it is: his name and city, for everybody who works with properties.
DROP POLICY users_staff_read ON users;
CREATE POLICY users_staff_read ON users FOR SELECT TO aangan_app USING (
  role IN ('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR')
  AND (SELECT app_staff_may('members.view', 'members.phone', 'verify.rera', 'verify.vendor', 'tickets.work', 'listings.approve', 'listings.edit', 'listings.status', 'listings.check'))
);

-- A broker is asked whose it is before it goes out (V3-9); Aangan only makes the empty line, and never reads it.
CREATE FUNCTION listings_by_staff() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  INSERT INTO listing_owners (listing_id, broker_id) SELECT NEW.id, u.id FROM users u WHERE u.id = NEW.owner_id AND u.role = 'BROKER';
  RETURN NULL;
END
$$;
CREATE TRIGGER listings_by_staff AFTER INSERT ON listings FOR EACH ROW WHEN (NEW.by_staff) EXECUTE FUNCTION listings_by_staff();

-- One property that a staff member may see, asked by its number: naming `listings` in the policies below would add all its own policies to every list of a member,
-- and planning those takes the database longer than reading (seen in the speed test).
CREATE FUNCTION app_staff_sees_listing(which uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT app_role() = 'STAFF' AND EXISTS (SELECT 1 FROM listings l WHERE l.id = which AND (l.status <> 'DRAFT' OR l.by_staff) AND NOT l.off_website AND (app_tests() OR l.is_test = app_is_test()))
  $$;
-- Photos and the video; the papers of a property stay with its owner and Super Admin (the document locker is Phase 9.8).
CREATE POLICY listing_files_staff_read ON listing_files FOR SELECT TO aangan_app USING (
  kind IN ('PHOTO', 'VIDEO') AND (SELECT app_staff_may('listings.approve', 'listings.edit', 'listings.status', 'listings.check'))
  AND app_staff_sees_listing(listing_id)
);
CREATE POLICY listing_files_staff_add ON listing_files FOR INSERT TO aangan_app WITH CHECK (
  kind IN ('PHOTO', 'VIDEO') AND (SELECT app_staff_may('listings.edit'))
  AND app_staff_sees_listing(listing_id) AND EXISTS (SELECT 1 FROM listings l WHERE l.id = listing_id AND l.owner_id = listing_files.owner_id)
);
CREATE POLICY listing_files_staff_change ON listing_files FOR UPDATE TO aangan_app
  USING (kind IN ('PHOTO', 'VIDEO') AND (SELECT app_staff_may('listings.edit')) AND app_staff_sees_listing(listing_id))
  WITH CHECK (kind IN ('PHOTO', 'VIDEO') AND (SELECT app_staff_may('listings.edit')));
CREATE TRIGGER listing_files_staff BEFORE UPDATE ON listing_files FOR EACH ROW EXECUTE FUNCTION staff_columns('position', 'deleted_at', 'updated_at');

-- "Something is wrong with this property" (Phase 3.8): read by who decides, checks or works on complaints; only the answer is theirs.
CREATE POLICY listing_reports_staff_read ON listing_reports FOR SELECT TO aangan_app USING (
  (SELECT app_staff_may('listings.approve', 'listings.check', 'complaints.work')) AND app_staff_sees_listing(listing_id)
);
CREATE POLICY listing_reports_staff_change ON listing_reports FOR UPDATE TO aangan_app
  USING ((SELECT app_staff_may('listings.approve', 'listings.check', 'complaints.work')))
  WITH CHECK ((SELECT app_staff_may('listings.approve', 'listings.check', 'complaints.work')));
CREATE TRIGGER listing_reports_staff BEFORE UPDATE ON listing_reports FOR EACH ROW EXECUTE FUNCTION staff_columns('outcome', 'done_at');

REVOKE EXECUTE ON FUNCTION listings_staff_guard(listings, listings), listings_by_staff(), app_staff_sees_listing(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION listings_staff_guard(listings, listings), app_staff_sees_listing(uuid) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION listings_staff_guard(listings, listings), listings_by_staff(), app_staff_sees_listing(uuid) FROM anon, authenticated;
  END IF;
END
$$;
