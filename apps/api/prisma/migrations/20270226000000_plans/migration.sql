-- Phase 11.1 (P1 Plan, DECISIONS.md "Part 11 Payment"): which plan a member has, with what he bought written down in it, and how many enquiries of a month his plan opens.
-- Only adds. Own SQL, the same on Supabase and plain PostgreSQL.

-- 1. One row = one plan of one member for some days. `terms` is what he bought (name, price, days, numbers): a later change of the plan does not touch it.
CREATE TABLE "subscriptions" (
  "id" UUID NOT NULL DEFAULT app_uuid7(),
  "user_id" UUID NOT NULL,
  "role" "account_role" NOT NULL,
  "tier" TEXT NOT NULL,
  "terms" JSONB NOT NULL,
  -- PROVISIONAL = 24 hours, until the payment is looked at; FIXED = paid; OFF = over before its last day.
  "state" TEXT NOT NULL DEFAULT 'FIXED',
  "starts_at" TIMESTAMPTZ(3) NOT NULL,
  "ends_at" TIMESTAMPTZ(3) NOT NULL,
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "subscriptions_role_check" CHECK ("role" IN ('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR')),
  CONSTRAINT "subscriptions_tier_check" CHECK ("tier" IN ('BASIC', 'NORMAL', 'PREMIUM')),
  CONSTRAINT "subscriptions_state_check" CHECK ("state" IN ('PROVISIONAL', 'FIXED', 'OFF')),
  CONSTRAINT "subscriptions_days_check" CHECK ("ends_at" >= "starts_at")
);
CREATE INDEX "subscriptions_user_id_ends_at_idx" ON "subscriptions"("user_id", "ends_at");
CREATE INDEX "subscriptions_ends_at_idx" ON "subscriptions"("ends_at");
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Whose it is, which plan and what was bought stay; only the state goes on and the days move.
CREATE FUNCTION subscriptions_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT u.is_test INTO NEW.is_test FROM users u WHERE u.id = NEW.user_id AND u.role = NEW.role;
    IF NOT FOUND THEN RAISE EXCEPTION 'a plan of another role' USING ERRCODE = 'check_violation'; END IF;
    RETURN NEW;
  END IF;
  -- Two accounts of one person become one: the plan goes along.
  IF NEW.user_id <> OLD.user_id AND EXISTS (SELECT 1 FROM users WHERE id = OLD.user_id AND merged_into_id = NEW.user_id) AND to_jsonb(NEW) - 'user_id' = to_jsonb(OLD) - 'user_id' THEN RETURN NEW; END IF;
  IF (to_jsonb(NEW) - 'state' - 'starts_at' - 'ends_at' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'state' - 'starts_at' - 'ends_at' - 'updated_at')
    OR OLD.state = 'OFF' OR (OLD.state = 'FIXED' AND NEW.state = 'PROVISIONAL') THEN
    RAISE EXCEPTION 'what was bought stays' USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END
$$;
CREATE TRIGGER subscriptions_guard BEFORE INSERT OR UPDATE ON subscriptions FOR EACH ROW EXECUTE FUNCTION subscriptions_guard();
CREATE FUNCTION subscriptions_merge() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  UPDATE subscriptions SET user_id = NEW.merged_into_id WHERE user_id = NEW.id;
  RETURN NULL;
END
$$;
CREATE TRIGGER subscriptions_merge AFTER UPDATE OF merged_into_id ON users FOR EACH ROW WHEN (NEW.merged_into_id IS NOT NULL AND OLD.merged_into_id IS NULL) EXECUTE FUNCTION subscriptions_merge();

-- The member and Super Admin read it; only the server writes. Nobody deletes one.
GRANT SELECT, INSERT, UPDATE ON subscriptions TO aangan_app;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY subscriptions_read ON subscriptions FOR SELECT TO aangan_app USING (app_can_access_user(user_id));
CREATE POLICY subscriptions_insert ON subscriptions FOR INSERT TO aangan_app WITH CHECK (app_is_system());
CREATE POLICY subscriptions_update ON subscriptions FOR UPDATE TO aangan_app USING (app_is_system()) WITH CHECK (app_is_system());
CREATE POLICY subscriptions_test_apart ON subscriptions AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system());

-- The plan that counts now: the highest one that runs. Several can run: he bought a higher one before the old one was over.
CREATE FUNCTION plan_running(who uuid) RETURNS SETOF subscriptions
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT s.* FROM subscriptions s WHERE s.user_id = who AND s.state <> 'OFF' AND s.starts_at <= now() AND s.ends_at > now()
  ORDER BY array_position(ARRAY['BASIC', 'NORMAL', 'PREMIUM'], s.tier) DESC, s.ends_at DESC LIMIT 1
$$;

-- 2. Enquiries of a month (India): what comes over the number of the plan waits. It is never lost: a higher plan or the next month opens it, the oldest first.
ALTER TABLE "enquiries" ADD COLUMN "waits" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "counted_at" TIMESTAMPTZ(3);
CREATE INDEX "enquiries_waits_idx" ON "enquiries"("to_id", "id") WHERE "waits";
CREATE INDEX "enquiries_counted_idx" ON "enquiries"("to_id", (COALESCE("counted_at", "created_at"))) WHERE NOT "waits";

CREATE FUNCTION leads_of_month(who uuid) RETURNS integer
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT count(*)::int FROM enquiries e WHERE e.to_id = who AND NOT e.waits
    AND COALESCE(e.counted_at, e.created_at) >= date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'
$$;

-- After "enquiries_people" (by its name), which writes to whom it goes.
CREATE FUNCTION enquiries_waits() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE most integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.waits, NEW.counted_at) IS DISTINCT FROM (OLD.waits, OLD.counted_at) AND NOT app_is_system() THEN
      RAISE EXCEPTION 'only the plan opens an enquiry' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  NEW.waits := false;
  NEW.counted_at := NULL;
  SELECT (r.terms -> 'limits' ->> 'leads')::int INTO most FROM plan_running(NEW.to_id) r;
  IF most IS NOT NULL THEN
    -- One after the other: two at the same moment never both take the last place.
    PERFORM pg_advisory_xact_lock(hashtextextended('leads:' || NEW.to_id, 0));
    NEW.waits := leads_of_month(NEW.to_id) >= most;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER enquiries_waits BEFORE INSERT OR UPDATE OF waits, counted_at ON enquiries FOR EACH ROW EXECUTE FUNCTION enquiries_waits();

-- The clock asks this every minute: whoever has room again (a new month, a higher plan) gets his oldest ones. Gives back whose screens change.
CREATE FUNCTION enquiries_open() RETURNS SETOF uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE who uuid; r subscriptions; most integer; ids uuid[];
BEGIN
  IF NOT app_is_system() THEN RAISE EXCEPTION 'only the server' USING ERRCODE = 'insufficient_privilege'; END IF;
  FOR who IN SELECT DISTINCT e.to_id FROM enquiries e WHERE e.waits LOOP
    SELECT * INTO r FROM plan_running(who);
    CONTINUE WHEN r.id IS NULL;
    PERFORM pg_advisory_xact_lock(hashtextextended('leads:' || who, 0));
    most := (r.terms -> 'limits' ->> 'leads')::int;
    -- New again: he saw only that somebody asked.
    WITH done AS (
      UPDATE enquiries e SET waits = false, counted_at = now(), opened_at = CASE WHEN e.status = 'NEW' THEN NULL ELSE e.opened_at END
        WHERE e.id IN (SELECT w.id FROM enquiries w WHERE w.to_id = who AND w.waits ORDER BY w.id LIMIT CASE WHEN most IS NULL THEN NULL ELSE GREATEST(0, most - leads_of_month(who)) END)
        RETURNING e.id
    ) SELECT array_agg(done.id) INTO ids FROM done;
    CONTINUE WHEN ids IS NULL;
    UPDATE project_leads l SET opened_at = NULL WHERE l.enquiry_id = ANY(ids) AND l.status = 'NEW';
    RETURN NEXT who;
  END LOOP;
END
$$;

-- 3. The two doors to the other person: one that waits says only that it waits. Who asked sees everything as before.
DROP FUNCTION enquiry_people(uuid[]);
CREATE FUNCTION enquiry_people(ids uuid[]) RETURNS TABLE (id uuid, name text, phone_encrypted text, away boolean, auto_reply text, broker boolean, contact text, waits boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT e.id, CASE WHEN h.waits THEN NULL WHEN e.from_id = app_user_id() AND s.id IS NOT NULL THEN COALESCE(s.name, u.full_name) ELSE u.full_name END::text,
    CASE WHEN u.status IN ('ACTIVE', 'DEMO') AND NOT h.waits THEN u.phone_encrypted::text END,
    u.status NOT IN ('ACTIVE', 'DEMO'), CASE WHEN e.from_id = app_user_id() AND u.status IN ('ACTIVE', 'DEMO') THEN u.auto_reply END, u.role = 'BROKER' AND NOT u.is_house, NULL::text, h.waits
  FROM enquiries e JOIN users u ON u.id = CASE WHEN e.from_id = app_user_id() THEN e.to_id ELSE e.from_id END LEFT JOIN vendor_shops s ON s.id = e.shop_id
    CROSS JOIN LATERAL (SELECT e.waits AND e.to_id = app_user_id() AS waits) h
  WHERE e.id = ANY(ids) AND e.project_id IS NULL AND app_user_id() IN (e.from_id, e.to_id)
  UNION ALL
  SELECT e.id, c.name, CASE WHEN o.status IN ('ACTIVE', 'DEMO') THEN COALESCE(s.phone_encrypted, o.phone_encrypted)::text END, o.status NOT IN ('ACTIVE', 'DEMO'),
    CASE WHEN o.status IN ('ACTIVE', 'DEMO') THEN o.auto_reply END, false, CASE WHEN o.status IN ('ACTIVE', 'DEMO') THEN COALESCE(s.full_name, o.full_name)::text END, false
  FROM enquiries e JOIN project_leads l ON l.enquiry_id = e.id JOIN companies c ON c.id = l.company_id JOIN users o ON o.id = c.owner_id
    LEFT JOIN users s ON s.id = l.assigned_to AND s.status = 'ACTIVE' AND s.phone_encrypted IS NOT NULL
  WHERE e.id = ANY(ids) AND e.from_id = app_user_id()
$$;
DROP FUNCTION lead_people(uuid[]);
CREATE FUNCTION lead_people(ids uuid[]) RETURNS TABLE (id uuid, name text, phone_encrypted text, away boolean, waits boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT l.id, CASE WHEN NOT e.waits THEN u.full_name::text END, CASE WHEN u.status IN ('ACTIVE', 'DEMO') AND NOT e.waits THEN u.phone_encrypted::text END, u.status NOT IN ('ACTIVE', 'DEMO'), e.waits
  FROM project_leads l JOIN enquiries e ON e.id = l.enquiry_id JOIN users u ON u.id = e.from_id
  WHERE l.id = ANY(ids) AND l.company_id = app_company_id() AND (app_company_role() IN ('OWNER', 'MANAGER') OR l.assigned_to = app_user_id())
$$;

-- 4. "Switch panel": one test account of every role that has a plan already, the smallest one (a customer: Normal), so that its numbers can be tried.
INSERT INTO "users" ("id", "role", "status", "full_name", "email", "email_normalized", "city", "is_test", "updated_at") VALUES
  ('01992900-0000-7000-8000-000000000014', 'CUSTOMER', 'ACTIVE', 'Test Customer 5', 'customer5@test.aangan.invalid', 'customer5@test.aangan.invalid', 'Junagadh', true, now()),
  ('01992900-0000-7000-8000-000000000026', 'BROKER', 'ACTIVE', 'Test Broker 6', 'broker6@test.aangan.invalid', 'broker6@test.aangan.invalid', 'Junagadh', true, now()),
  ('01992900-0000-7000-8000-000000000037', 'BUILDER', 'ACTIVE', 'Test Builder 4', 'builder4@test.aangan.invalid', 'builder4@test.aangan.invalid', 'Junagadh', true, now()),
  ('01992900-0000-7000-8000-000000000045', 'DEVELOPER', 'ACTIVE', 'Test Developer 5', 'developer5@test.aangan.invalid', 'developer5@test.aangan.invalid', 'Junagadh', true, now()),
  ('01992900-0000-7000-8000-000000000056', 'VENDOR', 'ACTIVE', 'Test Vendor 6', 'vendor6@test.aangan.invalid', 'vendor6@test.aangan.invalid', 'Junagadh', true, now());
INSERT INTO "subscriptions" ("user_id", "role", "tier", "terms", "starts_at", "ends_at")
SELECT ('01992900-0000-7000-8000-0000000000' || t.id)::uuid, t.role::account_role, t.tier,
  jsonb_build_object('name', t.name::jsonb, 'price', 499, 'days', 365, 'limits', t.limits::jsonb), now(), now() + interval '365 days'
FROM (VALUES
  ('14', 'CUSTOMER', 'NORMAL', '{"en":"Normal","hi":"नॉर्मल","gu":"નોર્મલ"}', '{"properties":10,"photos":25,"videoMinutes":6}'),
  ('26', 'BROKER', 'BASIC', '{"en":"Basic","hi":"बेसिक","gu":"બેઝિક"}', '{"properties":2,"leads":2,"photos":5,"videoMinutes":2}'),
  ('37', 'BUILDER', 'BASIC', '{"en":"Basic","hi":"बेसिक","gu":"બેઝિક"}', '{"projects":1,"team":2,"leads":2,"photos":5,"videoMinutes":2}'),
  ('45', 'DEVELOPER', 'BASIC', '{"en":"Basic","hi":"बेसिक","gu":"બેઝિક"}', '{"projects":1,"properties":2,"leads":2,"photos":5,"videoMinutes":2}'),
  ('56', 'VENDOR', 'BASIC', '{"en":"Basic","hi":"बेसिक","gu":"બેઝિક"}', '{"leads":2,"photos":5,"videoMinutes":2}')
) AS t(id, role, tier, name, limits);

REVOKE EXECUTE ON FUNCTION subscriptions_guard(), subscriptions_merge(), plan_running(uuid), leads_of_month(uuid), enquiries_waits(), enquiries_open(), enquiry_people(uuid[]), lead_people(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION leads_of_month(uuid), enquiries_open(), enquiry_people(uuid[]), lead_people(uuid[]) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON subscriptions FROM anon, authenticated;
    REVOKE ALL ON FUNCTION subscriptions_guard(), subscriptions_merge(), plan_running(uuid), leads_of_month(uuid), enquiries_waits(), enquiries_open(), enquiry_people(uuid[]), lead_people(uuid[]) FROM anon, authenticated;
  END IF;
END
$$;
