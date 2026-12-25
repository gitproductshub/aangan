-- The public website (Part 4; Phase 4.1). Only added: who may read an open property without a login, one index, one small counter.
-- Runs the same on Supabase and plain PostgreSQL.

-- 1. Somebody without a login --------------------------------------------------------------------------------------------------
-- A request of the website itself (app.visitor): it is nobody, so it has no row of its own and reads only what is open to everybody.
CREATE FUNCTION app_visitor() RETURNS boolean
  LANGUAGE sql STABLE
  AS $$ SELECT COALESCE(current_setting('app.visitor', true), '') = 'on' AND app_user_id() IS NULL $$;
GRANT EXECUTE ON FUNCTION app_visitor() TO aangan_app;
-- The same as listings_market (Phase 3.6), and never a property of a test account.
CREATE POLICY listings_visitor ON listings FOR SELECT TO aangan_app USING (
  (SELECT app_visitor()) AND NOT is_test AND deleted_at IS NULL AND NOT owner_away
  AND ((status = 'LIVE' AND live_until > now() AND confirmed_at > now() - interval '18 days') OR (status = 'SOLD' AND sold_at > now() - interval '30 days'))
);
-- Its photos and its video; never the papers.
CREATE POLICY listing_files_visitor ON listing_files FOR SELECT TO aangan_app USING (
  (SELECT app_visitor()) AND deleted_at IS NULL AND kind IN ('PHOTO', 'VIDEO') AND EXISTS (SELECT 1 FROM listings l WHERE l.id = listing_id)
);

-- "Listed by": only the role of the one who is asked about it (the owner, or the broker he gave it to), never who that is.
CREATE FUNCTION listings_by(wanted uuid[]) RETURNS TABLE (id uuid, role text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT l.id, u.role::text FROM listings l JOIN users u ON u.id = listing_contact(l.id) WHERE l.id = ANY (wanted) $$;
REVOKE EXECUTE ON FUNCTION listings_by(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION listings_by(uuid[]) TO aangan_app;

-- The newest of all, to buy and on rent, for the start page.
CREATE INDEX "listings_open_all_idx" ON listings (low, approved_at DESC, id DESC) WHERE status = 'LIVE' AND deleted_at IS NULL AND NOT owner_away;

-- 2. Messages from "Contact us" ------------------------------------------------------------------------------------------------
-- The message itself goes to Super Admin by email and is not kept. This only counts, so nobody can use up the emails that logins need.
CREATE TABLE "site_messages" (
  "id" UUID NOT NULL,
  "phone_hash" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "site_messages_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "site_messages_created_at_idx" ON "site_messages"("created_at");
GRANT SELECT, INSERT, DELETE ON site_messages TO aangan_app;
ALTER TABLE site_messages ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY site_messages_system ON site_messages FOR ALL TO aangan_app USING (app_is_system()) WITH CHECK (app_is_system());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON site_messages FROM anon, authenticated;
    REVOKE ALL ON FUNCTION app_visitor(), listings_by(uuid[]) FROM anon, authenticated;
  END IF;
END
$$;
