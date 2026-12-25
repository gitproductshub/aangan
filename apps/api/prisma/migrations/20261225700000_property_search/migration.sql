-- Finding a property (P5 Kharidna, Rent; V3-3, V3-6, V3-7; Phase 3.6). Only added: two tables, three columns, rules of who may
-- read what. Runs the same on Supabase and plain PostgreSQL.

-- 1. Saved and looked at -------------------------------------------------------------------------------------------------------
CREATE TABLE "saved_listings" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "listing_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "saved_listings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "saved_listings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "saved_listings_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "saved_listings_user_id_listing_id_key" ON "saved_listings"("user_id", "listing_id");
CREATE INDEX "saved_listings_user_id_id_idx" ON "saved_listings"("user_id", "id");
CREATE INDEX "saved_listings_listing_id_idx" ON "saved_listings"("listing_id");

CREATE TABLE "seen_listings" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "listing_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "seen_listings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "seen_listings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "seen_listings_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "seen_listings_user_id_listing_id_key" ON "seen_listings"("user_id", "listing_id");
CREATE INDEX "seen_listings_user_id_id_idx" ON "seen_listings"("user_id", "id");
CREATE INDEX "seen_listings_listing_id_idx" ON "seen_listings"("listing_id");

-- Only the member writes (Super Admin only when two accounts of one person are merged); read by the member and, like every row of a
-- member, by Super Admin.
GRANT SELECT, INSERT, DELETE ON saved_listings, seen_listings TO aangan_app;
ALTER TABLE saved_listings ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE seen_listings ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY saved_listings_read ON saved_listings FOR SELECT TO aangan_app USING (app_can_access_user(user_id));
CREATE POLICY saved_listings_insert ON saved_listings FOR INSERT TO aangan_app WITH CHECK (app_can_access_user(user_id));
CREATE POLICY saved_listings_delete ON saved_listings FOR DELETE TO aangan_app USING (user_id = app_user_id());
CREATE POLICY seen_listings_read ON seen_listings FOR SELECT TO aangan_app USING (app_can_access_user(user_id));
CREATE POLICY seen_listings_insert ON seen_listings FOR INSERT TO aangan_app WITH CHECK (user_id = app_user_id());
CREATE POLICY seen_listings_delete ON seen_listings FOR DELETE TO aangan_app USING (user_id = app_user_id());

-- 2. The property itself -------------------------------------------------------------------------------------------------------
-- owner_away: the account of the owner is not open (suspended, blocked, closed, demo over): nobody finds its properties (V5-22).
-- left_times: how often "still available?" was not answered in time. low: its owner does that again and again, so it stands lower (V3-7).
ALTER TABLE "listings" ADD COLUMN "owner_away" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "listings" ADD COLUMN "left_times" SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE "listings" ADD COLUMN "low" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "listings_open_new_idx" ON listings (purpose, city_id, low, approved_at DESC, id DESC) WHERE status = 'LIVE' AND deleted_at IS NULL AND NOT owner_away;
CREATE INDEX "listings_open_price_idx" ON listings (purpose, city_id, price, id) WHERE status = 'LIVE' AND deleted_at IS NULL AND NOT owner_away;

-- The fingerprint of what was approved (Phase 3.5a) stays the same: these three are no part of the property.
CREATE OR REPLACE FUNCTION listing_look(l listings) RETURNS text
  LANGUAGE sql STABLE
  AS $$
  SELECT md5(
    (jsonb_strip_nulls(to_jsonb(l)) - ARRAY['owner_id', 'price', 'deposit', 'status', 'step', 'sent_at', 'deleted_at', 'created_at', 'updated_at', 'approved_at', 'live_until', 'confirmed_at', 'negotiating', 'sold_at', 'reject_reason', 'approved_look', 'is_test', 'owner_away', 'left_times', 'low'])::text
    || COALESCE((SELECT string_agg(f.id::text, ',' ORDER BY f.kind, f.position, f.id) FROM listing_files f WHERE f.listing_id = l.id AND f.deleted_at IS NULL), '')
  )
$$;

-- The mark follows the owner's account, whatever is written.
CREATE FUNCTION listings_owner_away() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  NEW.owner_away := NOT COALESCE((SELECT u.status IN ('ACTIVE', 'DEMO') FROM users u WHERE u.id = NEW.owner_id), false);
  RETURN NEW;
END
$$;
CREATE TRIGGER listings_owner_away BEFORE INSERT OR UPDATE OF owner_id, owner_away ON listings FOR EACH ROW EXECUTE FUNCTION listings_owner_away();
CREATE FUNCTION users_listings_away() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  UPDATE listings SET owner_away = false WHERE owner_id = NEW.id;
  RETURN NULL;
END
$$;
CREATE TRIGGER users_listings_away AFTER UPDATE OF status ON users FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status) EXECUTE FUNCTION users_listings_away();
UPDATE listings l SET owner_away = false FROM users u WHERE u.id = l.owner_id AND u.status NOT IN ('ACTIVE', 'DEMO');

-- 3. Who may read a property of somebody else ----------------------------------------------------------------------------------
-- Only a request that says "I look for a property" (app.market): everything else still sees just its own rows. Open is what is approved,
-- not over and still confirmed (days as in apps/api/src/listings/listing-life.ts), and for 30 days what was sold (V3-6).
CREATE FUNCTION app_market() RETURNS boolean
  LANGUAGE sql STABLE
  AS $$ SELECT COALESCE(current_setting('app.market', true), '') = 'on' AND app_user_id() IS NOT NULL $$;
GRANT EXECUTE ON FUNCTION app_market() TO aangan_app;
CREATE POLICY listings_market ON listings FOR SELECT TO aangan_app USING (
  (SELECT app_market()) AND deleted_at IS NULL AND NOT owner_away
  AND ((status = 'LIVE' AND live_until > now() AND confirmed_at > now() - interval '18 days') OR (status = 'SOLD' AND sold_at > now() - interval '30 days'))
);
-- Its photos and its video; never the papers.
CREATE POLICY listing_files_market ON listing_files FOR SELECT TO aangan_app USING (
  (SELECT app_market()) AND deleted_at IS NULL AND kind IN ('PHOTO', 'VIDEO') AND EXISTS (SELECT 1 FROM listings l WHERE l.id = listing_id)
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON saved_listings, seen_listings FROM anon, authenticated;
    REVOKE ALL ON FUNCTION app_market(), listings_owner_away(), users_listings_away() FROM anon, authenticated;
  END IF;
END
$$;
REVOKE EXECUTE ON FUNCTION listings_owner_away(), users_listings_away() FROM PUBLIC;
