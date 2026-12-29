-- Phase 9.9 (P7 "Complaint aur report", "Member se baat"): one queue for every complaint, with what was done and the answer to who complained; and whom to call.
-- Only adds. Own SQL, the same on Supabase and plain PostgreSQL.

-- 1. A complaint: about a property (every "Report this listing" comes in by itself), spam, bad behaviour, or stars that are not fair. ---------------------
CREATE TABLE "complaints" (
  "id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  -- Of a property: SOLD, FAKE, WRONG, OTHER.
  "reason" TEXT,
  "from_id" UUID,
  "about_id" UUID,
  "listing_id" UUID,
  "report_id" UUID,
  "ticket_id" UUID,
  -- Another open complaint about the same property was there first: they are decided together.
  "with_id" UUID,
  -- What he said, encrypted; of a report it stands there.
  "words" TEXT,
  "sent_on_at" TIMESTAMPTZ(3),
  "sent_on_words" TEXT,
  "outcome" TEXT,
  "days" SMALLINT,
  "done_words" TEXT,
  "done_by" UUID,
  "done_at" TIMESTAMPTZ(3),
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "complaints_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "complaints_kind_check" CHECK ("kind" IN ('LISTING', 'SPAM', 'BEHAVIOUR', 'RATING')),
  CONSTRAINT "complaints_reason_check" CHECK ("reason" IN ('SOLD', 'FAKE', 'WRONG', 'OTHER')),
  -- DOWN and KEPT: decided on the page of the property.
  CONSTRAINT "complaints_outcome_check" CHECK ("outcome" IN ('WARNED', 'HIDDEN', 'SUSPENDED', 'RATING_OUT', 'DONE', 'NOTHING', 'DOWN', 'KEPT')),
  CONSTRAINT "complaints_done_check" CHECK (("outcome" IS NULL) = ("done_at" IS NULL))
);
CREATE UNIQUE INDEX "complaints_report_id_key" ON "complaints"("report_id");
CREATE INDEX "complaints_done_at_id_idx" ON "complaints"("done_at", "id");
CREATE INDEX "complaints_from_id_idx" ON "complaints"("from_id");
CREATE INDEX "complaints_about_id_idx" ON "complaints"("about_id");
CREATE INDEX "complaints_listing_id_idx" ON "complaints"("listing_id");
CREATE INDEX "complaints_ticket_id_idx" ON "complaints"("ticket_id");
CREATE INDEX "complaints_with_id_idx" ON "complaints"("with_id");
CREATE INDEX "complaints_done_by_idx" ON "complaints"("done_by");
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_from_id_fkey" FOREIGN KEY ("from_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_about_id_fkey" FOREIGN KEY ("about_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "listing_reports"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_with_id_fkey" FOREIGN KEY ("with_id") REFERENCES "complaints"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_done_by_fkey" FOREIGN KEY ("done_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Stars that were not fair do not count any more; they are not deleted.
ALTER TABLE "ratings" ADD COLUMN "taken_out_at" TIMESTAMPTZ(3);
CREATE OR REPLACE FUNCTION owner_rating(listing uuid) RETURNS TABLE (stars numeric, n bigint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT round(avg(r.stars), 1), count(*) FROM ratings r WHERE r.to_id = listing_contact(listing) AND r.taken_out_at IS NULL AND app_market() HAVING count(*) >= 3
$$;
-- Who gave them cannot count them again.
CREATE FUNCTION ratings_taken_out() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public
  AS $$
BEGIN
  IF NEW.taken_out_at IS DISTINCT FROM OLD.taken_out_at AND NOT app_is_system() THEN
    RAISE EXCEPTION 'only Aangan takes stars out' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER ratings_taken_out BEFORE UPDATE ON ratings FOR EACH ROW EXECUTE FUNCTION ratings_taken_out();

-- Tickets: "a person on Aangan" (a complaint), and a warning of Aangan, which the member reads and answers like any ticket.
ALTER TABLE "tickets" DROP CONSTRAINT "tickets_category_check", ADD CONSTRAINT "tickets_category_check" CHECK ("category" IN ('LOGIN', 'LISTING', 'PAYMENT', 'DEMO', 'FAKE', 'MEMBER', 'OTHER', 'WARNING'));
ALTER TABLE "tickets" DROP CONSTRAINT "tickets_source_check", ADD CONSTRAINT "tickets_source_check" CHECK ("source" IN ('APP', 'ERROR', 'WEBSITE', 'CALL', 'WHATSAPP', 'EMAIL', 'AANGAN'));
ALTER TABLE "ready_replies" DROP CONSTRAINT "ready_replies_category_check", ADD CONSTRAINT "ready_replies_category_check" CHECK ("category" IN ('LOGIN', 'LISTING', 'PAYMENT', 'DEMO', 'FAKE', 'MEMBER', 'OTHER'));

-- 2. What stands in a complaint. ------------------------------------------------------------------------------------------------------------------------
-- People a member knows on Aangan: he asked them, or they asked him. Names as his enquiries show them.
CREATE FUNCTION app_known_people() RETURNS TABLE (id uuid, name text, role text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT x.id, x.name, x.role FROM (
      SELECT DISTINCT ON (u.id) u.id, CASE WHEN e.from_id = app_user_id() THEN COALESCE(s.name, c.name, u.full_name::text) ELSE u.full_name::text END AS name, u.role::text AS role, e.created_at
      FROM enquiries e JOIN users u ON u.id = CASE WHEN e.from_id = app_user_id() THEN e.to_id ELSE e.from_id END
        LEFT JOIN vendor_shops s ON s.id = e.shop_id LEFT JOIN projects p ON p.id = e.project_id LEFT JOIN companies c ON c.id = p.company_id
      WHERE app_user_id() IN (e.from_id, e.to_id) AND u.status <> 'CLOSED' AND NOT app_looking()
      ORDER BY u.id, e.created_at DESC
    ) x ORDER BY x.created_at DESC LIMIT 50
  $$;
-- He sees stars of his own (from three on): only then can they be unfair.
CREATE FUNCTION app_has_stars() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT count(*) >= 3 FROM ratings r WHERE r.to_id = app_user_id() AND r.taken_out_at IS NULL $$;

CREATE FUNCTION complaints_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  who text := COALESCE(app_role()::text, '');
  links text[] := ARRAY['from_id', 'about_id', 'listing_id', 'report_id', 'ticket_id', 'with_id', 'done_by'];
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- What was decided stays as it is (a deleted account or property only loses its link).
    IF OLD.done_at IS NOT NULL AND (to_jsonb(NEW) - links) IS DISTINCT FROM (to_jsonb(OLD) - links) THEN
      RAISE EXCEPTION 'this complaint is decided' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.kind <> OLD.kind OR NEW.is_test <> OLD.is_test OR NEW.created_at <> OLD.created_at THEN
      RAISE EXCEPTION 'what was said stays' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.listing_id IS NOT NULL THEN
    SELECT l.owner_id INTO NEW.about_id FROM listings l WHERE l.id = NEW.listing_id;
    SELECT c.id INTO NEW.with_id FROM complaints c WHERE c.listing_id = NEW.listing_id AND c.done_at IS NULL AND c.with_id IS NULL ORDER BY c.id LIMIT 1;
  END IF;
  IF NOT app_is_system() THEN
    IF NEW.done_at IS NOT NULL OR NEW.sent_on_at IS NOT NULL THEN
      RAISE EXCEPTION 'a complaint starts open' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF who NOT IN ('SUPER_ADMIN', 'STAFF') AND (NEW.kind = 'LISTING' OR NEW.from_id IS DISTINCT FROM app_user_id()
      OR NOT EXISTS (SELECT 1 FROM tickets t WHERE t.id = NEW.ticket_id AND t.user_id = NEW.from_id)
      OR (NEW.about_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM app_known_people() k WHERE k.id = NEW.about_id))) THEN
      RAISE EXCEPTION 'not somebody he knows' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  IF NEW.about_id IS NOT NULL AND (NEW.about_id = NEW.from_id OR NOT EXISTS (SELECT 1 FROM users u WHERE u.id = NEW.about_id AND u.role IN ('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'))) THEN
    RAISE EXCEPTION 'only about another member' USING ERRCODE = 'check_violation';
  END IF;
  NEW.is_test := COALESCE((SELECT u.is_test FROM users u WHERE u.id = NEW.from_id), (SELECT t.is_test FROM tickets t WHERE t.id = NEW.ticket_id), NEW.is_test);
  RETURN NEW;
END
$$;
CREATE TRIGGER complaints_guard BEFORE INSERT OR UPDATE ON complaints FOR EACH ROW EXECUTE FUNCTION complaints_guard();
CREATE TRIGGER complaints_staff BEFORE UPDATE ON complaints FOR EACH ROW EXECUTE FUNCTION staff_columns('about_id', 'sent_on_at', 'sent_on_words', 'outcome', 'days', 'done_words', 'done_by', 'done_at');

GRANT SELECT, INSERT, UPDATE ON complaints TO aangan_app;
ALTER TABLE complaints ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
-- The member writes one, but never reads it here: he reads the answer in his ticket.
CREATE POLICY complaints_read ON complaints FOR SELECT TO aangan_app USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('complaints.work')));
CREATE POLICY complaints_add ON complaints FOR INSERT TO aangan_app WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN' OR from_id = app_user_id() OR (SELECT app_staff_may('complaints.work')));
CREATE POLICY complaints_change ON complaints FOR UPDATE TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('complaints.work')))
  WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('complaints.work')));
CREATE POLICY complaints_test_apart ON complaints AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));
CREATE POLICY complaints_not_for_a_look ON complaints AS RESTRICTIVE FOR ALL TO aangan_app USING (NOT (SELECT app_looking())) WITH CHECK (NOT (SELECT app_looking()));

-- 3. "Report this listing" (Phase 3.8) and its answer on the page of the property: the same complaint. --------------------------------------------------
CREATE FUNCTION listing_reports_complain() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  before text := COALESCE(current_setting('app.system', true), '');
BEGIN
  PERFORM set_config('app.system', 'on', true);
  IF TG_OP = 'INSERT' THEN
    INSERT INTO complaints (id, kind, reason, from_id, listing_id, report_id, created_at) VALUES (NEW.id, 'LISTING', NEW.reason, NEW.from_id, NEW.listing_id, NEW.id, NEW.created_at);
  ELSE
    UPDATE complaints SET outcome = NEW.outcome, done_at = COALESCE(NEW.done_at, now()), done_by = app_user_id() WHERE report_id = NEW.id AND done_at IS NULL;
  END IF;
  PERFORM set_config('app.system', before, true);
  RETURN NULL;
END
$$;
-- What was reported before today.
INSERT INTO complaints (id, kind, reason, from_id, listing_id, report_id, is_test, created_at, outcome, done_at)
  SELECT r.id, 'LISTING', r.reason, r.from_id, r.listing_id, r.id, r.is_test, r.created_at, r.outcome, CASE WHEN r.outcome IS NOT NULL THEN COALESCE(r.done_at, r.created_at) END
  FROM listing_reports r ORDER BY r.id;
CREATE TRIGGER listing_reports_complain AFTER INSERT ON listing_reports FOR EACH ROW EXECUTE FUNCTION listing_reports_complain();
CREATE TRIGGER listing_reports_answered AFTER UPDATE OF outcome ON listing_reports FOR EACH ROW WHEN (NEW.outcome IS NOT NULL AND OLD.outcome IS NULL) EXECUTE FUNCTION listing_reports_complain();

-- 4. The steps of who decides. Each asks for the right itself and does this one thing. ------------------------------------------------------------------
-- Not for the app itself: may he decide this one, and is it still open?
CREATE FUNCTION app_decides(complaint uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT EXISTS (SELECT 1 FROM complaints c WHERE c.id = complaint AND c.done_at IS NULL
      AND ((app_role() = 'SUPER_ADMIN' AND (NOT c.is_test OR app_tests())) OR (app_staff_may('complaints.work') AND c.is_test = app_is_test())))
  $$;
-- The property is hidden until Aangan shows it again; its owner reads the reason.
CREATE FUNCTION app_complaint_hide(complaint uuid, why text) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  n int;
BEGIN
  IF NOT app_decides(complaint) OR length(COALESCE(why, '')) < 3 THEN RETURN false; END IF;
  PERFORM set_config('app.system', 'on', true);
  UPDATE listings l SET held_at = now(), held_reason = why, updated_at = now() FROM complaints c
    WHERE c.id = complaint AND l.id = c.listing_id AND l.status = 'LIVE' AND l.held_at IS NULL AND l.deleted_at IS NULL AND NOT l.off_website;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('app.system', '', true);
  RETURN n > 0;
END
$$;
-- The stars a member finds unfair. Who gave them only Super Admin reads: staff see since when he is here and what else he gave.
CREATE FUNCTION app_complaint_ratings(complaint uuid) RETURNS TABLE (id uuid, stars int, points text[], at timestamptz, since timestamptz, given int, low int, name text, taken_out boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT r.id, r.stars::int, r.points, r.updated_at, u.created_at,
      (SELECT count(*)::int FROM ratings o WHERE o.from_id = r.from_id), (SELECT count(*)::int FROM ratings o WHERE o.from_id = r.from_id AND o.stars <= 2),
      CASE WHEN app_role() = 'SUPER_ADMIN' THEN u.full_name::text END, r.taken_out_at IS NOT NULL
    FROM complaints c JOIN ratings r ON r.to_id = c.from_id JOIN users u ON u.id = r.from_id
    WHERE c.id = complaint AND c.kind = 'RATING' AND c.is_test = r.is_test AND app_decides(complaint)
    ORDER BY r.taken_out_at NULLS FIRST, r.stars, r.id DESC LIMIT 20
  $$;
CREATE FUNCTION app_complaint_rating_out(complaint uuid, rating uuid) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  n int;
BEGIN
  IF NOT app_decides(complaint) THEN RETURN false; END IF;
  PERFORM set_config('app.system', 'on', true);
  UPDATE ratings r SET taken_out_at = now() FROM complaints c WHERE c.id = complaint AND c.kind = 'RATING' AND r.id = rating AND r.to_id = c.from_id AND r.taken_out_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('app.system', '', true);
  RETURN n > 0;
END
$$;
-- Aangan writes to one of the two: the answer to who complained (in his ticket; who only reported a property gets one), or a warning to the other one.
-- Neither ever reads who the other one is. Nothing comes back when there is nobody to write to.
CREATE FUNCTION app_complaint_tell(complaint uuid, warning boolean, new_ticket uuid, message uuid, event text, detail text, words text) RETURNS TABLE (ticket uuid, number int, member uuid)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  c complaints%ROWTYPE;
  whom uuid;
  there uuid;
  has uuid;
BEGIN
  IF NOT app_decides(complaint) THEN RETURN; END IF;
  SELECT * INTO STRICT c FROM complaints x WHERE x.id = complaint;
  whom := CASE WHEN warning THEN c.about_id ELSE c.from_id END;
  IF whom IS NULL OR EXISTS (SELECT 1 FROM users u WHERE u.id = whom AND u.status = 'CLOSED') THEN RETURN; END IF;
  -- He answers it: then it comes to who decided, if that one works on tickets.
  has := CASE WHEN app_role() = 'SUPER_ADMIN' OR app_ticket_scope() IS NOT NULL THEN app_user_id() END;
  PERFORM set_config('app.system', 'on', true);
  IF NOT warning AND c.ticket_id IS NOT NULL THEN
    SELECT COALESCE(t.merged_into_id, t.id) INTO there FROM tickets t WHERE t.id = c.ticket_id;
    UPDATE tickets t SET status = 'SOLVED', answered_at = COALESCE(t.answered_at, now()), waits_since = now(), closed_at = NULL, unread = true, assigned_to = COALESCE(t.assigned_to, has), updated_at = now() WHERE t.id = there;
  ELSE
    there := new_ticket;
    INSERT INTO tickets (id, user_id, source, category, status, listing_id, assigned_to, due_at, answered_at, waits_since, unread)
      VALUES (there, whom, 'AANGAN', CASE WHEN warning THEN 'WARNING' ELSE 'FAKE' END, 'SOLVED', c.listing_id, has, now(), now(), now(), true);
  END IF;
  INSERT INTO ticket_messages (id, ticket_id, from_id, side, event, detail, words_encrypted) VALUES (message, there, app_user_id(), 'STAFF', event, detail, words);
  PERFORM set_config('app.system', '', true);
  RETURN QUERY SELECT t.id, t.number, t.user_id FROM tickets t WHERE t.id = there;
END
$$;

-- 5. Whom to call (P7 "Follow-up list"): a day that was promised, free days that end, that are over, an account that waits, and a new builder or broker. ----
-- What a new builder or broker did already: his office or company, the first property or project sent, a RERA number. Never what a broker keeps off the website.
CREATE FUNCTION app_start_steps(ids uuid[]) RETURNS TABLE (id uuid, profile boolean, first boolean, rera boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT u.id,
      CASE WHEN u.role = 'BROKER' THEN EXISTS (SELECT 1 FROM broker_profiles b WHERE b.user_id = u.id AND b.office IS NOT NULL) ELSE EXISTS (SELECT 1 FROM companies c WHERE c.owner_id = u.id AND c.name IS NOT NULL) END,
      CASE WHEN u.role = 'BROKER' THEN EXISTS (SELECT 1 FROM listings l WHERE l.owner_id = u.id AND l.status <> 'DRAFT' AND NOT l.off_website) ELSE EXISTS (SELECT 1 FROM projects p JOIN companies c ON c.id = p.company_id WHERE c.owner_id = u.id AND p.sent_at IS NOT NULL) END,
      EXISTS (SELECT 1 FROM rera_numbers r WHERE r.user_id = u.id AND r.kind = 'RERA' AND r.status IN ('WAITING', 'VERIFIED'))
    FROM users u WHERE u.id = ANY (ids) AND (app_role() = 'SUPER_ADMIN' OR app_staff_may('outreach.work')) AND (u.is_test = app_is_test() OR app_tests())
  $$;
-- The list itself: `list` is TODAY, ENDING, OVER, WAITING or NEW.
CREATE FUNCTION app_follow_up(list text, everybody boolean) RETURNS TABLE (id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT u.id FROM users u
    LEFT JOIN LATERAL (SELECT t.result, t.again_on, t.created_at FROM member_talks t WHERE t.user_id = u.id AND t.kind <> 'NOTE' ORDER BY t.id DESC LIMIT 1) last ON true
    WHERE (app_role() = 'SUPER_ADMIN' OR app_staff_may('outreach.work')) AND u.is_test = app_is_test()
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

-- 6. The names behind a complaint and of who is called; the property a complaint is about, with its photos. ---------------------------------------------
DROP POLICY users_staff_read ON users;
CREATE POLICY users_staff_read ON users FOR SELECT TO aangan_app USING (
  role IN ('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR')
  AND (SELECT app_staff_may('members.view', 'members.phone', 'verify.rera', 'verify.vendor', 'tickets.work', 'listings.approve', 'listings.edit', 'listings.status', 'listings.check', 'complaints.work', 'outreach.work'))
);
DROP POLICY listings_staff_read ON listings;
CREATE POLICY listings_staff_read ON listings FOR SELECT TO aangan_app USING (
  (status <> 'DRAFT' OR by_staff) AND NOT off_website
  AND (SELECT app_staff_may('members.view', 'listings.approve', 'listings.edit', 'listings.status', 'listings.check', 'complaints.work'))
);
DROP POLICY listing_files_staff_read ON listing_files;
CREATE POLICY listing_files_staff_read ON listing_files FOR SELECT TO aangan_app USING (
  kind IN ('PHOTO', 'VIDEO') AND (SELECT app_staff_may('listings.approve', 'listings.edit', 'listings.status', 'listings.check', 'complaints.work'))
  AND app_staff_sees_listing(listing_id)
);

INSERT INTO ready_replies (id, category, position, name_en, name_hi, name_gu, words_en, words_hi, words_gu) VALUES
  (gen_random_uuid(), 'MEMBER', 1, 'We look into it', 'हम देखते हैं', 'અમે જોઈએ છીએ',
    'Thank you for telling us. We look at it and write to you here. The other person does not learn that it was you.',
    'बताने के लिए धन्यवाद। हम इसे देखते हैं और यहीं आपको लिखेंगे। सामने वाले को पता नहीं चलता कि आपने बताया।',
    'જણાવવા બદલ આભાર. અમે આ જોઈએ છીએ અને અહીં જ તમને લખીશું. સામેવાળાને ખબર નથી પડતી કે તમે જણાવ્યું.'),
  (gen_random_uuid(), 'MEMBER', 2, 'Ask what happened', 'क्या हुआ, पूछें', 'શું થયું, પૂછો',
    'Please tell us what happened and on which day. A picture of the message helps us.',
    'कृपया बताएँ क्या हुआ और किस दिन। मैसेज की फ़ोटो से हमें मदद मिलती है।',
    'કૃપા કરીને જણાવો શું થયું અને કયા દિવસે. મેસેજનો ફોટો અમને મદદ કરે છે.');

-- 7. Three more test accounts (owner's standing permission of 25/12/2026), to try the follow-up list: one that waits, one whose free days end, one whose are over.
INSERT INTO users (id, role, status, full_name, email, email_normalized, city, is_test, demo_started_at, demo_ends_at, updated_at)
SELECT id::uuid, role::account_role, status::account_status, name, mail || '@test.aangan.invalid', mail || '@test.aangan.invalid', 'Junagadh', true, now() - interval '13 days', ends, now() FROM (VALUES
  ('01992900-0000-7000-8000-000000000025', 'BROKER', 'PENDING', 'Test Broker 5', 'broker5', NULL::timestamptz),
  ('01992900-0000-7000-8000-000000000055', 'VENDOR', 'DEMO', 'Test Vendor 5', 'vendor5', now() + interval '2 days'),
  ('01992900-0000-7000-8000-000000000044', 'DEVELOPER', 'DEMO', 'Test Developer 4', 'developer4', now() - interval '4 days')
) AS t(id, role, status, name, mail, ends);

REVOKE EXECUTE ON FUNCTION ratings_taken_out(), app_known_people(), app_has_stars(), complaints_guard(), listing_reports_complain(), app_decides(uuid), app_complaint_hide(uuid, text), app_complaint_ratings(uuid),
  app_complaint_rating_out(uuid, uuid), app_complaint_tell(uuid, boolean, uuid, uuid, text, text, text), app_follow_up(text, boolean), app_start_steps(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_known_people(), app_has_stars(), app_complaint_hide(uuid, text), app_complaint_ratings(uuid), app_complaint_rating_out(uuid, uuid),
  app_complaint_tell(uuid, boolean, uuid, uuid, text, text, text), app_follow_up(text, boolean), app_start_steps(uuid[]) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON complaints FROM anon, authenticated;
    REVOKE ALL ON FUNCTION ratings_taken_out(), app_known_people(), app_has_stars(), complaints_guard(), listing_reports_complain(), app_decides(uuid), app_complaint_hide(uuid, text), app_complaint_ratings(uuid),
      app_complaint_rating_out(uuid, uuid), app_complaint_tell(uuid, boolean, uuid, uuid, text, text, text), app_follow_up(text, boolean), app_start_steps(uuid[]) FROM anon, authenticated;
  END IF;
END
$$;
