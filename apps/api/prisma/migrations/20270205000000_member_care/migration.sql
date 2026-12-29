-- Phase 9.5: support about one member (P7 "Member"): what staff may look at, the notes, and every call or WhatsApp with its result.

-- 1. Notes and calls. Written once, never changed, never deleted; the member never sees them. ---------------------------------------------
CREATE TABLE "member_talks" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "by_id" UUID,
    "kind" TEXT NOT NULL,
    "result" TEXT,
    "words_encrypted" TEXT,
    "again_on" DATE,
    "is_test" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "member_talks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "member_talks_kind" CHECK (kind IN ('NOTE', 'CALL', 'WHATSAPP')),
    CONSTRAINT "member_talks_result" CHECK (CASE WHEN kind = 'NOTE' THEN result IS NULL AND words_encrypted IS NOT NULL AND again_on IS NULL ELSE result IS NOT NULL AND result IN ('TALKED', 'LATER', 'INTERESTED', 'NO') END)
);
CREATE INDEX "member_talks_user_id_id_idx" ON "member_talks"("user_id", "id");
CREATE INDEX "member_talks_by_id_id_idx" ON "member_talks"("by_id", "id");
CREATE INDEX "member_talks_again_on_idx" ON "member_talks"("again_on");
ALTER TABLE "member_talks" ADD CONSTRAINT "member_talks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "member_talks" ADD CONSTRAINT "member_talks_by_id_fkey" FOREIGN KEY ("by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE FUNCTION member_talks_mark() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  SELECT u.is_test INTO NEW.is_test FROM users u WHERE u.id = NEW.user_id AND u.role IN ('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR');
  IF NEW.is_test IS NULL THEN
    RAISE EXCEPTION 'only about a member' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER member_talks_mark BEFORE INSERT ON member_talks FOR EACH ROW EXECUTE FUNCTION member_talks_mark();

GRANT SELECT, INSERT ON member_talks TO aangan_app;
ALTER TABLE member_talks ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY member_talks_team_read ON member_talks FOR SELECT TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('members.view', 'outreach.work')));
CREATE POLICY member_talks_team_add ON member_talks FOR INSERT TO aangan_app
  WITH CHECK (app_is_system() OR (by_id = app_user_id() AND (app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('members.view', 'outreach.work')))));
CREATE POLICY member_talks_test_apart ON member_talks AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()))
  WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));

-- 2. Properties: what was sent to Aangan. Never a draft, never one that its broker keeps off the website (that is his private stock). ------
CREATE POLICY listings_staff_read ON listings FOR SELECT TO aangan_app
  USING (status <> 'DRAFT' AND NOT off_website AND (SELECT app_staff_may('members.view')));

-- 3. A few facts behind an account, without opening the tables they stand in. --------------------------------------------------------------
-- Is this one a member the person behind the request may look at?
CREATE FUNCTION app_cares_for(member uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT EXISTS (SELECT 1 FROM users u WHERE u.id = member AND u.role IN ('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR')
      AND (app_is_system() OR (app_role() = 'SUPER_ADMIN' AND (NOT u.is_test OR app_tests())) OR (app_staff_may('members.view') AND u.is_test = app_is_test())))
  $$;
-- The name of his office, shop or company, as everybody sees it; and what a customer came for.
CREATE FUNCTION app_member_facts(ids uuid[]) RETURNS TABLE (id uuid, business text, kinds text[])
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT u.id, COALESCE(b.office, s.name, c.name, t.name), COALESCE(p.kinds, '{}')
    FROM users u
    LEFT JOIN broker_profiles b ON b.user_id = u.id
    LEFT JOIN vendor_shops s ON s.user_id = u.id
    LEFT JOIN companies c ON c.owner_id = u.id
    LEFT JOIN customer_profiles p ON p.user_id = u.id
    LEFT JOIN LATERAL (SELECT o.name FROM company_members m JOIN companies o ON o.id = m.company_id WHERE m.user_id = u.id AND m.left_at IS NULL LIMIT 1) t ON true
    WHERE u.id = ANY (ids) AND app_cares_for(u.id)
  $$;
-- Whose office, shop or company has these words in its name.
CREATE FUNCTION app_business_owners(q text) RETURNS TABLE (id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT x.id FROM (
      SELECT user_id AS id FROM broker_profiles WHERE strpos(lower(office), lower(q)) > 0
      UNION SELECT user_id FROM vendor_shops WHERE strpos(lower(name), lower(q)) > 0
      UNION SELECT owner_id FROM companies WHERE strpos(lower(name), lower(q)) > 0
    ) x WHERE length(q) >= 2 AND app_cares_for(x.id) LIMIT 200
  $$;
-- The badges he has, and his place in the team of a company.
CREATE FUNCTION app_member_badges(member uuid) RETURNS TABLE (kind text, number text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT r.kind::text, r.number::text FROM rera_numbers r WHERE r.user_id = member AND r.status = 'VERIFIED' AND app_cares_for(member)
    UNION ALL SELECT 'TEAM', m.role::text FROM company_members m WHERE m.user_id = member AND m.left_at IS NULL AND app_cares_for(member)
  $$;
-- The devices he is logged in on, and when he was here last. Never a token.
CREATE FUNCTION app_member_devices(member uuid) RETURNS TABLE (id uuid, kind text, label text, last_seen_at timestamptz, open boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT DISTINCT ON (d.id) d.id, d.kind::text, d.label, s.last_seen_at, s.revoked_at IS NULL AND s.expires_at > now()
    FROM sessions s JOIN devices d ON d.id = s.device_id
    WHERE s.user_id = member AND app_cares_for(member)
    ORDER BY d.id, (s.revoked_at IS NULL AND s.expires_at > now()) DESC, s.last_seen_at DESC
  $$;
-- What he asked about, the newest first. An enquiry to a broker is left out: his customers are his own business (V3-10), so staff cannot see that there is one.
CREATE FUNCTION app_member_enquiries(member uuid) RETURNS TABLE (id uuid, listing_id uuid, name text, status text, created_at timestamptz, total int)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT e.id, e.listing_id, COALESCE(p.name, s.name), e.status, e.created_at, (count(*) OVER ())::int
    FROM enquiries e JOIN users o ON o.id = e.to_id
    LEFT JOIN projects p ON p.id = e.project_id
    LEFT JOIN vendor_shops s ON s.id = e.shop_id
    WHERE e.from_id = member AND o.role <> 'BROKER' AND app_cares_for(member)
    ORDER BY e.id DESC LIMIT 5
  $$;
REVOKE EXECUTE ON FUNCTION member_talks_mark(), app_cares_for(uuid), app_member_facts(uuid[]), app_business_owners(text), app_member_badges(uuid), app_member_devices(uuid), app_member_enquiries(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_member_facts(uuid[]), app_business_owners(text), app_member_badges(uuid), app_member_devices(uuid), app_member_enquiries(uuid) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON member_talks FROM anon, authenticated;
    REVOKE ALL ON FUNCTION member_talks_mark(), app_cares_for(uuid), app_member_facts(uuid[]), app_business_owners(text), app_member_badges(uuid), app_member_devices(uuid), app_member_enquiries(uuid) FROM anon, authenticated;
  END IF;
END
$$;
