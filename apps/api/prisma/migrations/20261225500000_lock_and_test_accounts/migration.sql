-- Lock screen of Super Admin / staff and "Switch panel" (owner, 25/12/2026; Phase 2.9). Only added: columns, six marked test
-- accounts, and rules that keep test and real apart. Runs the same on Supabase and plain PostgreSQL.

-- 1. Lock screen: wrong authenticator codes typed on it ---------------------------------------------------------------------------
ALTER TABLE "sessions" ADD COLUMN "unlock_failures" SMALLINT NOT NULL DEFAULT 0;

-- 2. Test accounts ----------------------------------------------------------------------------------------------------------------
ALTER TABLE "users" ADD COLUMN "is_test" BOOLEAN NOT NULL DEFAULT false;
-- A name that can never be an email address (".invalid", RFC 2606) stands in the place of the email: no code can ever arrive there.
ALTER TABLE "users" ADD CONSTRAINT "users_test_check" CHECK (
  "is_test" = ("email" LIKE '%@test.aangan.invalid') AND (NOT "is_test" OR ("role" <> 'SUPER_ADMIN' AND "phone_hash" IS NULL AND "google_subject_hash" IS NULL))
);
CREATE UNIQUE INDEX "users_test_role_key" ON "users"("role") WHERE "is_test";

INSERT INTO "users" ("id", "role", "status", "full_name", "email", "email_normalized", "city", "is_test", "updated_at")
SELECT ('01992900-0000-7000-8000-00000000000' || n)::uuid, r::account_role, 'ACTIVE', 'Test ' || initcap(r), lower(r) || '@test.aangan.invalid', lower(r) || '@test.aangan.invalid', 'Junagadh', true, now()
FROM unnest(ARRAY['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR', 'STAFF']) WITH ORDINALITY AS t(r, n);

-- An account is a test account from its first day or never; the app itself cannot make one.
CREATE FUNCTION users_test_fixed() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.is_test IS DISTINCT FROM OLD.is_test THEN
    RAISE EXCEPTION 'the test mark of an account cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'INSERT' AND NEW.is_test AND current_user = 'aangan_app' THEN
    RAISE EXCEPTION 'test accounts are made only by a migration' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER users_test_fixed BEFORE INSERT OR UPDATE OF is_test ON users FOR EACH ROW EXECUTE FUNCTION users_test_fixed();

-- 3. A test account has only sessions that hang on a Super Admin's own login; nobody else has such a session -----------------------
ALTER TABLE "sessions" ADD COLUMN "parent_session_id" UUID,
  ADD CONSTRAINT "sessions_parent_session_id_fkey" FOREIGN KEY ("parent_session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "sessions_parent_session_id_idx" ON "sessions"("parent_session_id");
CREATE FUNCTION sessions_test_tied() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF (SELECT u.is_test FROM users u WHERE u.id = NEW.user_id) IS DISTINCT FROM (NEW.parent_session_id IS NOT NULL)
    OR (NEW.parent_session_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM sessions p JOIN users a ON a.id = p.user_id WHERE p.id = NEW.parent_session_id AND a.role = 'SUPER_ADMIN' AND p.parent_session_id IS NULL
    ))
  THEN
    RAISE EXCEPTION 'a test session belongs to a test account and to a Super Admin login' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER sessions_test_tied BEFORE INSERT OR UPDATE OF user_id, parent_session_id ON sessions FOR EACH ROW EXECUTE FUNCTION sessions_test_tied();

-- 4. Test and real never meet: real accounts (also Super Admin's lists and numbers) see no test rows, test accounts see no real ones.
--    Super Admin asks for the test rows on purpose with app.tests = 'on' (Switch panel).
CREATE FUNCTION app_tests() RETURNS boolean
  LANGUAGE sql STABLE
  AS $$ SELECT COALESCE(current_setting('app.tests', true), '') = 'on' AND COALESCE(current_setting('app.role', true), '') = 'SUPER_ADMIN' $$;
CREATE FUNCTION app_is_test() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT COALESCE((SELECT u.is_test FROM users u WHERE u.id = app_user_id()), false) $$;
GRANT EXECUTE ON FUNCTION app_tests(), app_is_test() TO aangan_app;

CREATE POLICY users_test_apart ON users AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR id = app_user_id() OR NOT is_test OR app_tests())
  WITH CHECK (app_is_system() OR id = app_user_id() OR NOT is_test OR app_tests());

ALTER TABLE "listings" ADD COLUMN "is_test" BOOLEAN NOT NULL DEFAULT false;
-- The mark follows the owner, whatever is written; a property never goes from a test account to a real one or back.
CREATE FUNCTION listings_test_mark() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  NEW.is_test := COALESCE((SELECT u.is_test FROM users u WHERE u.id = NEW.owner_id), false);
  IF TG_OP = 'UPDATE' AND NEW.is_test IS DISTINCT FROM OLD.is_test THEN
    RAISE EXCEPTION 'test and real properties never mix' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER listings_test_mark BEFORE INSERT OR UPDATE OF owner_id, is_test ON listings FOR EACH ROW EXECUTE FUNCTION listings_test_mark();
-- The fingerprint of what was approved (Phase 3.5a) stays the same: the mark is not a part of the property.
CREATE OR REPLACE FUNCTION listing_look(l listings) RETURNS text
  LANGUAGE sql STABLE
  AS $$
  SELECT md5(
    (jsonb_strip_nulls(to_jsonb(l)) - ARRAY['owner_id', 'price', 'deposit', 'status', 'step', 'sent_at', 'deleted_at', 'created_at', 'updated_at', 'approved_at', 'live_until', 'confirmed_at', 'negotiating', 'sold_at', 'reject_reason', 'approved_look', 'is_test'])::text
    || COALESCE((SELECT string_agg(f.id::text, ',' ORDER BY f.kind, f.position, f.id) FROM listing_files f WHERE f.listing_id = l.id AND f.deleted_at IS NULL), '')
  )
$$;
CREATE POLICY listings_test_apart ON listings AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()))
  WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION users_test_fixed(), sessions_test_tied(), app_tests(), app_is_test(), listings_test_mark() FROM anon, authenticated;
  END IF;
END
$$;
REVOKE EXECUTE ON FUNCTION app_is_test(), sessions_test_tied(), listings_test_mark() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_is_test() TO aangan_app;
