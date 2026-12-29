-- Phase 9.10 (P7 "Help content", "Quality aur reports"): staff with the right change the questions with answers and the ready replies, say that
-- something does not work today, and read how support is doing. Runs on every PostgreSQL. Nothing is deleted.

-- 1. Questions with answers, and ready replies: staff with `content.help` see and change them. A test person has his own ones beside the real ones,
--    which only test accounts see, and never changes a real one.
ALTER TABLE help_articles ADD COLUMN is_test BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE ready_replies ADD COLUMN is_test BOOLEAN NOT NULL DEFAULT false;
DROP POLICY help_articles_read ON help_articles;
CREATE POLICY help_articles_read ON help_articles FOR SELECT TO aangan_app
  USING (shown OR app_is_system() OR app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('content.help')));
DROP POLICY help_articles_change ON help_articles;
CREATE POLICY help_articles_change ON help_articles FOR UPDATE TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('content.help'))) WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('content.help')));
DROP POLICY help_articles_add ON help_articles;
CREATE POLICY help_articles_add ON help_articles FOR INSERT TO aangan_app
  WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('content.help')));
DROP POLICY ready_replies_read ON ready_replies;
CREATE POLICY ready_replies_read ON ready_replies FOR SELECT TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('tickets.work', 'content.help')));
DROP POLICY ready_replies_change ON ready_replies;
CREATE POLICY ready_replies_change ON ready_replies FOR UPDATE TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('content.help'))) WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('content.help')));
DROP POLICY ready_replies_add ON ready_replies;
CREATE POLICY ready_replies_add ON ready_replies FOR INSERT TO aangan_app
  WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('content.help')));

-- What a test person writes is a test; that never changes afterwards.
CREATE FUNCTION test_words() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.is_test := CASE WHEN app_is_system() THEN NEW.is_test ELSE COALESCE(app_is_test(), false) END;
  ELSIF NEW.is_test <> OLD.is_test THEN
    RAISE EXCEPTION 'a test stays a test' USING ERRCODE = 'check_violation';
  ELSIF NOT app_is_system() AND OLD.is_test <> COALESCE(app_is_test(), false) THEN
    RAISE EXCEPTION 'test accounts change only their own words' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER help_articles_test BEFORE INSERT OR UPDATE ON help_articles FOR EACH ROW EXECUTE FUNCTION test_words();
CREATE TRIGGER ready_replies_test BEFORE INSERT OR UPDATE ON ready_replies FOR EACH ROW EXECUTE FUNCTION test_words();
CREATE TRIGGER help_articles_staff BEFORE UPDATE ON help_articles FOR EACH ROW EXECUTE FUNCTION staff_columns('topic', 'roles', 'position', 'question_en', 'question_hi', 'question_gu', 'answer_en', 'answer_hi', 'answer_gu', 'video_url', 'shown', 'updated_at');
CREATE TRIGGER ready_replies_staff BEFORE UPDATE ON ready_replies FOR EACH ROW EXECUTE FUNCTION staff_columns('category', 'position', 'name_en', 'name_hi', 'name_gu', 'words_en', 'words_hi', 'words_gu', 'shown', 'updated_at');
CREATE POLICY help_articles_test_apart ON help_articles AS RESTRICTIVE FOR SELECT TO aangan_app USING (NOT is_test OR app_is_system() OR app_tests() OR (SELECT app_is_test()));
CREATE POLICY ready_replies_test_apart ON ready_replies AS RESTRICTIVE FOR SELECT TO aangan_app USING (NOT is_test OR app_is_system() OR app_tests() OR (SELECT app_is_test()));

-- 2. "Known problem" (P7 "Known problem ka notice"): a line on top of every page of the roles it is for, until its time is over or somebody ends it. ------
CREATE TABLE "problem_notices" (
  "id" UUID NOT NULL,
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "roles" TEXT[] NOT NULL,
  "words_en" TEXT NOT NULL,
  "words_hi" TEXT NOT NULL,
  "words_gu" TEXT NOT NULL,
  "ends_at" TIMESTAMPTZ(3) NOT NULL,
  "created_by" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "problem_notices_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "problem_notices_roles_check" CHECK (cardinality("roles") > 0 AND "roles" <@ ARRAY['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR']),
  CONSTRAINT "problem_notices_time_check" CHECK ("ends_at" <= "created_at" + interval '8 days'),
  CONSTRAINT "problem_notices_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "problem_notices_ends_at_idx" ON "problem_notices"("ends_at");
CREATE INDEX "problem_notices_created_by_idx" ON "problem_notices"("created_by");
CREATE TRIGGER problem_notices_test BEFORE INSERT OR UPDATE ON problem_notices FOR EACH ROW EXECUTE FUNCTION test_words();
-- What was said stays: a notice only ends earlier.
CREATE FUNCTION problem_notices_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF (to_jsonb(NEW) - ARRAY['ends_at', 'created_by']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['ends_at', 'created_by']) OR NEW.ends_at > OLD.ends_at THEN
    RAISE EXCEPTION 'a notice only ends' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER problem_notices_guard BEFORE UPDATE ON problem_notices FOR EACH ROW EXECUTE FUNCTION problem_notices_guard();
GRANT SELECT, INSERT, UPDATE ON problem_notices TO aangan_app;
ALTER TABLE problem_notices ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY problem_notices_read ON problem_notices FOR SELECT TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('content.help')) OR (ends_at > now() AND app_role() = ANY (roles)));
CREATE POLICY problem_notices_add ON problem_notices FOR INSERT TO aangan_app
  WITH CHECK (app_is_system() OR ((app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('content.help'))) AND created_by = app_user_id()));
CREATE POLICY problem_notices_change ON problem_notices FOR UPDATE TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('content.help'))) WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('content.help')));
CREATE POLICY problem_notices_test_apart ON problem_notices AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = COALESCE((SELECT app_is_test()), false)) WITH CHECK (app_is_system() OR app_tests() OR is_test = COALESCE((SELECT app_is_test()), false));
CREATE POLICY problem_notices_not_for_a_look ON problem_notices AS RESTRICTIVE FOR UPDATE TO aangan_app USING (NOT (SELECT app_looking()));

-- 3. Reports of support (P7 "Quality aur reports"): only counts, never a name of a member, a word or a ticket. So the Analyst reads them without
--    seeing one row. ALL = the whole team, OWN = only what he did himself. --------------------------------------------------------------------
CREATE INDEX "tickets_created_at_idx" ON "tickets"("created_at");
CREATE INDEX "tickets_answered_at_idx" ON "tickets"("answered_at");
CREATE INDEX "tickets_stars_at_idx" ON "tickets"("stars_at");
CREATE INDEX "ticket_messages_solved_idx" ON "ticket_messages"("created_at") WHERE event = 'SOLVED';
CREATE INDEX "complaints_done_at_idx" ON "complaints"("done_at");
CREATE FUNCTION app_report_right() RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT CASE WHEN app_role() = 'SUPER_ADMIN' OR app_staff_may('reports.view', 'tickets.lead') THEN 'ALL' WHEN app_staff_may('tickets.work', 'complaints.work') THEN 'OWN' END $$;
-- The first answer of somebody of the team, for what a member wrote himself (a call that was written down is answered already).
CREATE FUNCTION app_first_answers(since timestamptz) RETURNS TABLE (by_id uuid, minutes double precision, late boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT a.from_id, extract(epoch FROM t.answered_at - t.created_at) / 60, t.answered_at > t.due_at
    FROM tickets t CROSS JOIN LATERAL (SELECT m.from_id FROM ticket_messages m WHERE m.ticket_id = t.id AND m.side = 'STAFF' AND NOT m.internal ORDER BY m.id LIMIT 1) a
    WHERE t.answered_at >= since AND t.source IN ('APP', 'ERROR', 'WEBSITE') AND t.is_test = COALESCE(app_is_test(), false)
  $$;
CREATE FUNCTION app_report_people(since timestamptz) RETURNS TABLE (id uuid, name text, solved int, answers int, minutes int, late int, rated int, stars double precision, decided int, open int)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    WITH allowed AS (SELECT app_report_right() AS what),
    solved AS (SELECT m.from_id AS who, count(DISTINCT m.ticket_id)::int AS n FROM ticket_messages m JOIN tickets t ON t.id = m.ticket_id WHERE m.event = 'SOLVED' AND m.created_at >= since AND t.is_test = COALESCE(app_is_test(), false) GROUP BY 1),
    answers AS (SELECT a.by_id AS who, count(*)::int AS n, avg(a.minutes)::int AS minutes, count(*) FILTER (WHERE a.late)::int AS late FROM app_first_answers(since) a GROUP BY 1),
    rated AS (SELECT t.assigned_to AS who, count(*)::int AS n, avg(t.stars)::float8 AS stars FROM tickets t WHERE t.stars_at >= since AND t.stars IS NOT NULL AND t.is_test = COALESCE(app_is_test(), false) GROUP BY 1),
    decided AS (SELECT c.done_by AS who, count(*)::int AS n FROM complaints c WHERE c.done_at >= since AND c.with_id IS NULL AND c.is_test = COALESCE(app_is_test(), false) GROUP BY 1),
    waiting AS (SELECT t.assigned_to AS who, count(*)::int AS n FROM tickets t WHERE t.status IN ('NEW', 'OPEN') AND t.is_test = COALESCE(app_is_test(), false) GROUP BY 1)
    SELECT u.id, u.full_name::text, COALESCE(s.n, 0), COALESCE(a.n, 0), a.minutes, COALESCE(a.late, 0), COALESCE(r.n, 0), r.stars, COALESCE(d.n, 0), COALESCE(w.n, 0)
    FROM users u LEFT JOIN staff_roles ro ON ro.id = u.staff_role_id
      LEFT JOIN solved s ON s.who = u.id LEFT JOIN answers a ON a.who = u.id LEFT JOIN rated r ON r.who = u.id LEFT JOIN decided d ON d.who = u.id LEFT JOIN waiting w ON w.who = u.id
    WHERE u.role IN ('STAFF', 'SUPER_ADMIN') AND (u.role = 'SUPER_ADMIN' OR u.is_test = COALESCE(app_is_test(), false))
      AND CASE (SELECT what FROM allowed) WHEN 'ALL' THEN true WHEN 'OWN' THEN u.id = app_user_id() ELSE false END
      AND (s.n > 0 OR a.n > 0 OR r.n > 0 OR d.n > 0 OR w.n > 0 OR u.id = app_user_id() OR (u.role = 'STAFF' AND u.status = 'ACTIVE' AND ro.rights && ARRAY['tickets.work', 'complaints.work']))
    ORDER BY 3 DESC, 9 DESC, 2 LIMIT 200
  $$;
-- What members ask most: by kind, by the page they came from, by the error they saw; and how many it were in the same time before.
CREATE FUNCTION app_report_problems(since timestamptz) RETURNS TABLE (what text, name text, n int, before int)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    WITH rows AS (
      SELECT t.category, t.screen, t.error_code, t.created_at >= since AS now_ FROM tickets t
      WHERE app_report_right() = 'ALL' AND t.created_at >= since - (now() - since) AND t.is_test = COALESCE(app_is_test(), false) AND t.source <> 'AANGAN' AND t.merged_into_id IS NULL
    ), said AS (
      SELECT 'KIND' AS what, category AS name, now_ FROM rows
      UNION ALL SELECT 'PAGE', screen, now_ FROM rows WHERE screen IS NOT NULL
      UNION ALL SELECT 'ERROR', error_code, now_ FROM rows WHERE error_code IS NOT NULL
    ), sums AS (SELECT s.what, s.name, count(*) FILTER (WHERE s.now_)::int AS n, count(*) FILTER (WHERE NOT s.now_)::int AS before FROM said s GROUP BY 1, 2)
    SELECT x.what, x.name, x.n, x.before FROM (SELECT s.*, row_number() OVER (PARTITION BY s.what ORDER BY s.n DESC, s.name) AS place FROM sums s WHERE s.n > 0) x WHERE x.place <= 8 ORDER BY x.what, x.place
  $$;
-- Day by day, or week by week (from Monday), in India time.
CREATE FUNCTION app_report_times(step text, since timestamptz) RETURNS TABLE (day date, came int, solved int, answers int, minutes int, late int, rated int, stars double precision, complaints int, decided int)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    WITH facts AS (
      SELECT t.created_at AS at, 1 AS came, 0 AS solved, NULL::float8 AS minutes, NULL::boolean AS late, NULL::int AS stars, 0 AS complaints, 0 AS decided FROM tickets t WHERE t.created_at >= since AND t.is_test = COALESCE(app_is_test(), false) AND t.source <> 'AANGAN'
      UNION ALL SELECT max(m.created_at), 0, 1, NULL, NULL, NULL, 0, 0 FROM ticket_messages m JOIN tickets t ON t.id = m.ticket_id WHERE m.event = 'SOLVED' AND m.created_at >= since AND t.is_test = COALESCE(app_is_test(), false) GROUP BY m.ticket_id
      UNION ALL SELECT t.answered_at, 0, 0, extract(epoch FROM t.answered_at - t.created_at) / 60, t.answered_at > t.due_at, NULL, 0, 0 FROM tickets t WHERE t.answered_at >= since AND t.source IN ('APP', 'ERROR', 'WEBSITE') AND t.is_test = COALESCE(app_is_test(), false)
      UNION ALL SELECT t.stars_at, 0, 0, NULL, NULL, t.stars, 0, 0 FROM tickets t WHERE t.stars_at >= since AND t.stars IS NOT NULL AND t.is_test = COALESCE(app_is_test(), false)
      UNION ALL SELECT c.created_at, 0, 0, NULL, NULL, NULL, 1, 0 FROM complaints c WHERE c.created_at >= since AND c.is_test = COALESCE(app_is_test(), false)
      UNION ALL SELECT c.done_at, 0, 0, NULL, NULL, NULL, 0, 1 FROM complaints c WHERE c.done_at >= since AND c.is_test = COALESCE(app_is_test(), false)
    )
    SELECT date_trunc(CASE step WHEN 'WEEK' THEN 'week' ELSE 'day' END, f.at AT TIME ZONE 'Asia/Kolkata')::date, sum(f.came)::int, sum(f.solved)::int, count(f.minutes)::int, avg(f.minutes)::int,
      count(*) FILTER (WHERE f.late)::int, count(f.stars)::int, avg(f.stars)::float8, sum(f.complaints)::int, sum(f.decided)::int
    FROM facts f WHERE app_report_right() = 'ALL' GROUP BY 1 ORDER BY 1
  $$;

-- 4. One more test person: who writes the help (owner's standing permission of 25/12/2026). ------------------------------------------------------------
INSERT INTO users (id, role, status, full_name, email, email_normalized, city, is_test, staff_role_id, updated_at)
VALUES ('01992900-0000-7000-8000-000000000066', 'STAFF', 'ACTIVE', 'Test Content Writer', 'content@test.aangan.invalid', 'content@test.aangan.invalid', 'Junagadh', true, '01992000-0000-7000-8000-000000000005', now());

REVOKE EXECUTE ON FUNCTION test_words(), problem_notices_guard(), app_report_right(), app_first_answers(timestamptz), app_report_people(timestamptz), app_report_problems(timestamptz), app_report_times(text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_report_people(timestamptz), app_report_problems(timestamptz), app_report_times(text, timestamptz) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON problem_notices FROM anon, authenticated;
    REVOKE ALL ON FUNCTION test_words(), problem_notices_guard(), app_report_right(), app_first_answers(timestamptz), app_report_people(timestamptz), app_report_problems(timestamptz), app_report_times(text, timestamptz) FROM anon, authenticated;
  END IF;
END
$$;
