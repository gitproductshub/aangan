-- Phase 10.9 (V4 point 9): properties of Aangan itself. They belong to one account with the name "Aangan" that nobody can log in to: only a Super Admin opens
-- it from his own login, like a test account. It is no test: what it puts up is real. Only adds. The same on Supabase and plain PostgreSQL.

ALTER TABLE "users" ADD COLUMN "is_house" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "users_house_key" ON "users"("is_house") WHERE "is_house";

INSERT INTO "users" ("id", "role", "status", "full_name", "email", "email_normalized", "city", "is_house", "created_at", "updated_at")
VALUES ('01992900-0000-7000-8000-00000000a009', 'BROKER', 'ACTIVE', 'Aangan', 'own@house.aangan.invalid', 'own@house.aangan.invalid', 'Junagadh', true, '2026-12-15 00:00:00+05:30', now());
-- The address can never get a code (".invalid", RFC 2606), and it has no number and no Google login.
ALTER TABLE "users" ADD CONSTRAINT "users_house_check" CHECK (
  "is_house" = ("email" LIKE '%@house.aangan.invalid')
  AND (NOT "is_house" OR (NOT "is_test" AND "role" = 'BROKER' AND "status" = 'ACTIVE' AND "phone_hash" IS NULL AND "google_subject_hash" IS NULL))
);

-- Made only here, and it stays what it is: nobody closes, renames or changes it.
CREATE FUNCTION users_house_fixed() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF current_user = 'aangan_app' THEN
    RAISE EXCEPTION 'the account of Aangan stays as it is' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN COALESCE(NEW, OLD);
END
$$;
CREATE TRIGGER users_house_new BEFORE INSERT ON users FOR EACH ROW WHEN (NEW.is_house) EXECUTE FUNCTION users_house_fixed();
CREATE TRIGGER users_house_fixed BEFORE UPDATE OF is_house, role, status, full_name, email, email_normalized, phone_hash, phone_encrypted, google_subject_hash, two_factor_enabled_at ON users
  FOR EACH ROW WHEN (OLD.is_house OR NEW.is_house) EXECUTE FUNCTION users_house_fixed();
CREATE TRIGGER users_house_stays BEFORE DELETE ON users FOR EACH ROW WHEN (OLD.is_house) EXECUTE FUNCTION users_house_fixed();

CREATE FUNCTION app_is_house() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT COALESCE((SELECT u.is_house FROM users u WHERE u.id = app_user_id()), false) $$;

-- Its sessions hang on a Super Admin's own login too; nobody else has such a session.
CREATE OR REPLACE FUNCTION sessions_test_tied() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF (SELECT u.is_test OR u.is_house FROM users u WHERE u.id = NEW.user_id) IS DISTINCT FROM (NEW.parent_session_id IS NOT NULL)
    OR (NEW.parent_session_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM sessions p JOIN users a ON a.id = p.user_id WHERE p.id = NEW.parent_session_id AND a.role = 'SUPER_ADMIN' AND p.parent_session_id IS NULL
    ))
  THEN
    RAISE EXCEPTION 'a test session belongs to a test account and to a Super Admin login' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

-- "Listed by Aangan", not "by a broker".
CREATE OR REPLACE FUNCTION listings_by(wanted uuid[]) RETURNS TABLE (id uuid, role text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT l.id, CASE WHEN u.is_house THEN 'SUPER_ADMIN' ELSE u.role::text END FROM listings l JOIN users u ON u.id = listing_contact(l.id) WHERE l.id = ANY (wanted) $$;

-- And to the one who asks it is the owner, not "the broker of the owner".
CREATE OR REPLACE FUNCTION enquiry_people(ids uuid[]) RETURNS TABLE (id uuid, name text, phone_encrypted text, away boolean, auto_reply text, broker boolean, contact text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT e.id, CASE WHEN e.from_id = app_user_id() AND s.id IS NOT NULL THEN COALESCE(s.name, u.full_name) ELSE u.full_name END::text, CASE WHEN u.status IN ('ACTIVE', 'DEMO') THEN u.phone_encrypted::text END,
    u.status NOT IN ('ACTIVE', 'DEMO'), CASE WHEN e.from_id = app_user_id() AND u.status IN ('ACTIVE', 'DEMO') THEN u.auto_reply END, u.role = 'BROKER' AND NOT u.is_house, NULL::text
  FROM enquiries e JOIN users u ON u.id = CASE WHEN e.from_id = app_user_id() THEN e.to_id ELSE e.from_id END LEFT JOIN vendor_shops s ON s.id = e.shop_id
  WHERE e.id = ANY(ids) AND e.project_id IS NULL AND app_user_id() IN (e.from_id, e.to_id)
  UNION ALL
  SELECT e.id, c.name, CASE WHEN o.status IN ('ACTIVE', 'DEMO') THEN COALESCE(s.phone_encrypted, o.phone_encrypted)::text END, o.status NOT IN ('ACTIVE', 'DEMO'),
    CASE WHEN o.status IN ('ACTIVE', 'DEMO') THEN o.auto_reply END, false, CASE WHEN o.status IN ('ACTIVE', 'DEMO') THEN COALESCE(s.full_name, o.full_name)::text END
  FROM enquiries e JOIN project_leads l ON l.enquiry_id = e.id JOIN companies c ON c.id = l.company_id JOIN users o ON o.id = c.owner_id
    LEFT JOIN users s ON s.id = l.assigned_to AND s.status = 'ACTIVE' AND s.phone_encrypted IS NOT NULL
  WHERE e.id = ANY(ids) AND e.from_id = app_user_id()
$$;

-- Who decides (as in 20270207000000), and Aangan about its own.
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
    ELSIF app_is_house() THEN
      -- Aangan's own: it is up as soon as Aangan says so. Hidden by the team is taken away only by a draft, like for everybody.
      IF NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.status = 'REJECTED' OR (NEW.by_staff AND NOT OLD.by_staff)
        OR (NEW.status <> 'DRAFT' AND (NEW.held_at, NEW.held_reason) IS DISTINCT FROM (OLD.held_at, OLD.held_reason))
        OR (NEW.approved_look IS NOT NULL AND NEW.approved_look IS DISTINCT FROM OLD.approved_look) THEN
        RAISE EXCEPTION 'not this way' USING ERRCODE = 'insufficient_privilege';
      END IF;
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

CREATE OR REPLACE FUNCTION app_tell(who uuid, kind text, link text, number integer DEFAULT NULL, once text DEFAULT NULL) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE admin uuid;
BEGIN
  -- Nobody logs in as Aangan: its news goes to Super Admin, by the way in that asks for his authenticator code.
  IF who IS DISTINCT FROM app_user_id() AND EXISTS (SELECT 1 FROM users u WHERE u.id = who AND u.is_house) THEN
    FOR admin IN SELECT u.id FROM users u WHERE u.role = 'SUPER_ADMIN' AND u.status = 'ACTIVE' AND NOT u.is_test LOOP
      PERFORM app_tell(admin, app_tell.kind, '/app/own?to=' || app_tell.link, app_tell.number, app_tell.once);
    END LOOP;
    RETURN;
  END IF;
  IF who IS NULL OR who = app_user_id()
    -- Told before: first, because the clock asks this again and again.
    OR (once IS NOT NULL AND EXISTS (SELECT 1 FROM news n WHERE n.user_id = who AND n.once = app_tell.once))
    OR NOT EXISTS (SELECT 1 FROM users u WHERE u.id = who AND u.status <> 'CLOSED')
    OR EXISTS (SELECT 1 FROM platform_settings s WHERE s.key = 'news.off' AND s.value ? app_tell.kind)
    OR EXISTS (SELECT 1 FROM news_choices c WHERE c.user_id = who AND split_part(app_tell.kind, '.', 1) = ANY (c.off))
    OR EXISTS (SELECT 1 FROM news n WHERE n.user_id = who AND n.read_at IS NULL AND n.kind = app_tell.kind AND n.link = app_tell.link AND n.created_at > now() - interval '10 minutes')
  THEN RETURN; END IF;
  INSERT INTO news (user_id, kind, link, number, once) VALUES (who, app_tell.kind, app_tell.link, app_tell.number, app_tell.once) ON CONFLICT DO NOTHING;
END
$$;

-- Nobody of the team calls Aangan.
CREATE OR REPLACE FUNCTION app_follow_up(list text, everybody boolean) RETURNS TABLE (id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT u.id FROM users u
    LEFT JOIN LATERAL (SELECT t.result, t.again_on, t.created_at FROM member_talks t WHERE t.user_id = u.id AND t.kind <> 'NOTE' ORDER BY t.id DESC LIMIT 1) last ON true
    WHERE (app_role() = 'SUPER_ADMIN' OR app_staff_may('outreach.work')) AND u.is_test = app_is_test() AND NOT u.is_house
      AND u.role IN ('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR') AND u.status IN ('PENDING', 'DEMO', 'ACTIVE', 'DEMO_EXPIRED')
      AND CASE list
        WHEN 'TODAY' THEN last.again_on <= (now() AT TIME ZONE 'Asia/Kolkata')::date
        WHEN 'ENDING' THEN u.status = 'DEMO' AND u.demo_ends_at > now() AND u.demo_ends_at <= now() + interval '3 days'
        WHEN 'OVER' THEN u.status = 'DEMO_EXPIRED' OR (u.status = 'DEMO' AND u.demo_ends_at <= now())
        WHEN 'WAITING' THEN u.status = 'PENDING' AND u.rejected_at IS NULL
        WHEN 'NEW' THEN u.role IN ('BUILDER', 'BROKER') AND u.status IN ('ACTIVE', 'DEMO') AND u.created_at > now() - interval '30 days'
          AND NOT (u.demo_ends_at IS NOT NULL AND u.demo_ends_at <= now()) AND NOT EXISTS (SELECT 1 FROM company_members m WHERE m.user_id = u.id AND m.left_at IS NULL)
          AND (SELECT NOT (s.profile AND s.first AND s.rera) FROM app_start_steps(ARRAY[u.id]) s)
        ELSE false END
      -- Somebody talked to him this week, or he said no: not again, unless a day was promised.
      AND (everybody OR list = 'TODAY' OR last.created_at IS NULL OR (last.result <> 'NO' AND last.created_at <= now() - interval '7 days'))
    ORDER BY u.id DESC LIMIT 5000
  $$;

REVOKE EXECUTE ON FUNCTION app_is_house(), users_house_fixed() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_is_house() TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION app_is_house(), users_house_fixed() FROM anon, authenticated;
  END IF;
END
$$;
