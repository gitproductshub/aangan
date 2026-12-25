-- Enquiries and visits (V3-4, V3-5, P5 "poochhtaachh", "Site visit booking", V5-24 daily limit; Phase 3.7). Only added: one table, one
-- column, rules of who may read what. Runs the same on Supabase and plain PostgreSQL.

-- 1. One enquiry of one person about one property ------------------------------------------------------------------------------
-- from_id asks, to_id is who put the property up (written by the database). note_encrypted: the owner's own note, only for him.
-- One visit at a time: visit_by proposed it, the other one says yes or no.
CREATE TABLE "enquiries" (
  "id" UUID NOT NULL,
  "listing_id" UUID NOT NULL,
  "from_id" UUID NOT NULL,
  "to_id" UUID NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'NEW',
  "note_encrypted" TEXT,
  "opened_at" TIMESTAMPTZ(3),
  "visit_at" TIMESTAMPTZ(3),
  "visit_state" TEXT,
  "visit_by" TEXT,
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "enquiries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "enquiries_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "enquiries_from_id_fkey" FOREIGN KEY ("from_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "enquiries_to_id_fkey" FOREIGN KEY ("to_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "enquiries_status_check" CHECK ("status" IN ('NEW', 'CONTACTED', 'CLOSED')),
  CONSTRAINT "enquiries_people_check" CHECK ("from_id" <> "to_id"),
  CONSTRAINT "enquiries_visit_check" CHECK (
    ("visit_at" IS NULL AND "visit_state" IS NULL AND "visit_by" IS NULL)
    OR ("visit_at" IS NOT NULL AND "visit_state" IN ('ASKED', 'AGREED', 'OFF') AND "visit_by" IN ('FROM', 'TO'))
  )
);
-- Asked once: a second tap opens the same one.
CREATE UNIQUE INDEX "enquiries_listing_id_from_id_key" ON "enquiries"("listing_id", "from_id");
CREATE INDEX "enquiries_from_id_id_idx" ON "enquiries"("from_id", "id");
CREATE INDEX "enquiries_to_id_status_id_idx" ON "enquiries"("to_id", "status", "id");
CREATE INDEX "enquiries_from_id_created_at_idx" ON "enquiries"("from_id", "created_at");

-- Written by the owner once, shown to everybody whose enquiry reached him (Common p3 "auto-reply template").
ALTER TABLE "users" ADD COLUMN "auto_reply" TEXT;

-- 2. Who asks whom is decided here, whatever the app writes ---------------------------------------------------------------------
CREATE FUNCTION enquiries_people() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  l record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT owner_id, is_test INTO l FROM listings WHERE id = NEW.listing_id AND deleted_at IS NULL AND status = 'LIVE' AND NOT owner_away;
    IF NOT FOUND OR l.is_test IS DISTINCT FROM (SELECT u.is_test FROM users u WHERE u.id = NEW.from_id) THEN
      RAISE EXCEPTION 'this property takes no enquiry' USING ERRCODE = 'check_violation';
    END IF;
    NEW.to_id := l.owner_id;
    NEW.is_test := l.is_test;
  ELSIF NEW.listing_id <> OLD.listing_id OR NEW.is_test <> OLD.is_test
    OR ((NEW.from_id <> OLD.from_id OR NEW.to_id <> OLD.to_id) AND COALESCE(current_setting('app.role', true), '') <> 'SUPER_ADMIN') THEN
    RAISE EXCEPTION 'the people of an enquiry stay' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER enquiries_people BEFORE INSERT OR UPDATE ON enquiries FOR EACH ROW EXECUTE FUNCTION enquiries_people();

GRANT SELECT, INSERT, UPDATE ON enquiries TO aangan_app;
ALTER TABLE enquiries ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY enquiries_read ON enquiries FOR SELECT TO aangan_app USING (app_can_access_user(from_id) OR app_can_access_user(to_id));
CREATE POLICY enquiries_insert ON enquiries FOR INSERT TO aangan_app WITH CHECK (from_id = app_user_id());
CREATE POLICY enquiries_update ON enquiries FOR UPDATE TO aangan_app
  USING (app_can_access_user(from_id) OR app_can_access_user(to_id)) WITH CHECK (app_can_access_user(from_id) OR app_can_access_user(to_id));
CREATE POLICY enquiries_test_apart ON enquiries AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()))
  WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));

-- 3. The other person of an enquiry: only the name and the (sealed) number, only between these two (V3-4) --------------------------
-- A member never reads the account of another one; this is the one door, and it opens with the enquiry.
CREATE FUNCTION enquiry_people(ids uuid[]) RETURNS TABLE (id uuid, name text, phone_encrypted text, away boolean, auto_reply text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT e.id, u.full_name::text, CASE WHEN u.status IN ('ACTIVE', 'DEMO') THEN u.phone_encrypted::text END, u.status NOT IN ('ACTIVE', 'DEMO'),
    CASE WHEN e.from_id = app_user_id() AND u.status IN ('ACTIVE', 'DEMO') THEN u.auto_reply END
  FROM enquiries e JOIN users u ON u.id = CASE WHEN e.from_id = app_user_id() THEN e.to_id ELSE e.from_id END
  WHERE e.id = ANY(ids) AND app_user_id() IN (e.from_id, e.to_id)
$$;
REVOKE EXECUTE ON FUNCTION enquiries_people(), enquiry_people(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION enquiry_people(uuid[]) TO aangan_app;

-- Who asked about a property still sees which one it was when it is not in the search any more; not while it is changed or checked again.
CREATE POLICY listings_asked ON listings FOR SELECT TO aangan_app USING (
  (SELECT app_market()) AND deleted_at IS NULL AND NOT owner_away AND status IN ('LIVE', 'SOLD')
  AND id IN (SELECT e.listing_id FROM enquiries e WHERE e.from_id = app_user_id())
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON enquiries FROM anon, authenticated;
    REVOKE ALL ON FUNCTION enquiries_people(), enquiry_people(uuid[]) FROM anon, authenticated;
  END IF;
END
$$;
