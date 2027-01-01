-- Phase 11.8 (V5-22, P1 Plan, DECISIONS.md "Part 11 Payment"): when the free days or the plan of a business account are over, the state is written down. Its properties, projects
-- and public pages go then (the triggers of users.status do it), and come back with the payment. Only adds. Own SQL, the same on Supabase and plain PostgreSQL.

-- 1. A plan that is over is looked at once: whoever Super Admin opens by hand after it stays open.
ALTER TABLE "subscriptions" ADD COLUMN "over_at" TIMESTAMPTZ(3);
CREATE INDEX "subscriptions_over_idx" ON "subscriptions"("ends_at") WHERE "state" = 'FIXED' AND "over_at" IS NULL;
CREATE OR REPLACE FUNCTION subscriptions_guard() RETURNS trigger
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
  IF (to_jsonb(NEW) - 'state' - 'starts_at' - 'ends_at' - 'over_at' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'state' - 'starts_at' - 'ends_at' - 'over_at' - 'updated_at')
    OR OLD.state = 'OFF' OR (OLD.state = 'FIXED' AND NEW.state = 'PROVISIONAL') THEN
    RAISE EXCEPTION 'what was bought stays' USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END
$$;

-- 2. What ended since the last look. Answer: whose screens must ask again. An account that Super Admin opened without a plan has nothing that ends.
CREATE FUNCTION accounts_due() RETURNS SETOF uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE who uuid; business boolean;
BEGIN
  IF NOT app_is_system() THEN RAISE EXCEPTION 'only the server' USING ERRCODE = 'insufficient_privilege'; END IF;
  -- Several servers: one of them is enough.
  IF NOT pg_try_advisory_xact_lock(hashtextextended('accounts:due', 0)) THEN RETURN; END IF;
  RETURN QUERY UPDATE users u SET status = 'DEMO_EXPIRED', updated_at = now() WHERE u.status = 'DEMO' AND u.demo_ends_at <= now() RETURNING u.id;
  FOR who IN SELECT DISTINCT s.user_id FROM subscriptions s WHERE s.state = 'FIXED' AND s.over_at IS NULL AND s.ends_at <= now() LOOP
    -- A payment of him in this second goes first (the same lock as in plan-of-bill.ts); after it the plans are read anew.
    PERFORM pg_advisory_xact_lock(hashtextextended('payments:' || who, 0));
    CONTINUE WHEN EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = who AND (s.state = 'PROVISIONAL' OR (s.state = 'FIXED' AND s.ends_at > now())));
    UPDATE subscriptions s SET over_at = now() WHERE s.user_id = who AND s.state = 'FIXED' AND s.over_at IS NULL;
    -- A customer has the free plan again. Suspended meanwhile: so it opens later.
    SELECT u.role <> 'CUSTOMER' INTO business FROM users u WHERE u.id = who;
    IF business THEN
      UPDATE users u SET status = 'DEMO_EXPIRED', updated_at = now() WHERE u.id = who AND u.status = 'ACTIVE';
      UPDATE users u SET status_before_hold = 'DEMO_EXPIRED' WHERE u.id = who AND u.status_before_hold = 'ACTIVE';
    END IF;
    RETURN NEXT who;
  END LOOP;
END
$$;

-- 3. Enquiries that waited open also for an account without a plan.
CREATE OR REPLACE FUNCTION enquiries_open() RETURNS SETOF uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE who uuid; r subscriptions; most integer; ids uuid[];
BEGIN
  IF NOT app_is_system() THEN RAISE EXCEPTION 'only the server' USING ERRCODE = 'insufficient_privilege'; END IF;
  FOR who IN SELECT DISTINCT e.to_id FROM enquiries e WHERE e.waits LOOP
    SELECT * INTO r FROM plan_running(who);
    -- Without a plan a business account that is open has no number: opened by hand, or a new demo. Closed: they wait until it is open again.
    CONTINUE WHEN r.id IS NULL AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = who AND u.role <> 'CUSTOMER' AND u.status IN ('ACTIVE', 'DEMO'));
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

-- 4. The reminder of a plan: two days before, one day before, and when it is over.
CREATE OR REPLACE FUNCTION app_news_due() RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  by_day boolean := EXTRACT(hour FROM now() AT TIME ZONE 'Asia/Kolkata') BETWEEN 9 AND 20;
  today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF NOT app_is_system() THEN RAISE EXCEPTION 'only the queue' USING ERRCODE = 'insufficient_privilege'; END IF;
  -- Several servers: one of them is enough.
  IF NOT pg_try_advisory_xact_lock(hashtextextended('news:due', 0)) THEN RETURN; END IF;

  -- "Call him back", a reminder of the diary: at its hour.
  PERFORM app_tell(c.broker_id, 'REMINDER.CALL', '/app/customers?due=1', NULL, 'call:' || c.id || ':' || EXTRACT(epoch FROM c.call_at)::bigint)
    FROM broker_customers c WHERE c.call_at > now() - interval '12 hours' AND c.call_at <= now() AND c.deleted_at IS NULL AND c.status <> 'CLOSED';
  PERFORM app_tell(n.broker_id, 'REMINDER.NOTE', '/app/diary', NULL, 'note:' || n.id || ':' || EXTRACT(epoch FROM n.remind_at)::bigint)
    FROM broker_notes n WHERE n.remind_at > now() - interval '12 hours' AND n.remind_at <= now() AND n.deleted_at IS NULL AND n.done_at IS NULL;
  -- A visit: two hours before, to both sides.
  PERFORM app_tell(v.broker_id, 'REMINDER.VISIT', '/app/customers/' || v.customer_id, NULL, 'visit:' || v.id || ':' || EXTRACT(epoch FROM v.at)::bigint)
    FROM broker_visits v WHERE v.at > now() AND v.at <= now() + interval '2 hours' AND v.state = 'PLANNED';
  PERFORM app_tell(person, 'REMINDER.VISIT', app_enquiry_page(person, e.id), NULL, 'visit:' || e.id || ':' || EXTRACT(epoch FROM e.visit_at)::bigint)
    FROM enquiries e CROSS JOIN LATERAL unnest(ARRAY[e.from_id, CASE WHEN e.project_id IS NULL THEN e.to_id END]) AS person
    WHERE e.visit_at > now() AND e.visit_at <= now() + interval '2 hours' AND e.visit_state = 'AGREED';
  PERFORM app_tell(person, 'REMINDER.VISIT', '/app/enquiries/' || v.lead_id, NULL, 'visit:' || v.id || ':' || EXTRACT(epoch FROM v.at)::bigint)
    FROM project_visits v CROSS JOIN LATERAL app_lead_people(v.lead_id) AS person
    WHERE v.at > now() AND v.at <= now() + interval '2 hours' AND v.state = 'AGREED';

  -- A ticket nobody answered: an hour before it is late, and when it is.
  PERFORM CASE WHEN t.assigned_to IS NULL THEN app_tell_team('tickets.work', t.is_test, 'WORK.TICKET_SOON', '/app/tickets/' || t.id, NULL, t.number, 'soon:' || t.id)
      ELSE app_tell(t.assigned_to, 'WORK.TICKET_SOON', '/app/tickets/' || t.id, t.number, 'soon:' || t.id) END
    FROM tickets t WHERE t.due_at > now() AND t.due_at <= now() + interval '1 hour' AND t.answered_at IS NULL AND t.merged_into_id IS NULL AND t.status IN ('NEW', 'OPEN') AND t.created_at < now() - interval '1 hour';
  PERFORM app_tell(t.assigned_to, 'WORK.TICKET_LATE', '/app/tickets/' || t.id, t.number, 'late:' || t.id),
      app_tell_team('tickets.lead', t.is_test, 'WORK.TICKET_LATE', '/app/tickets/' || t.id, '/app/tickets/' || t.id, t.number, 'late:' || t.id)
    FROM tickets t WHERE t.due_at > now() - interval '12 hours' AND t.due_at <= now() AND t.answered_at IS NULL AND t.merged_into_id IS NULL AND t.status IN ('NEW', 'OPEN');

  IF NOT by_day THEN RETURN; END IF;

  -- The demo: two days, one day, over.
  PERFORM app_tell(u.id, CASE WHEN u.demo_ends_at <= now() THEN 'ACCOUNT.DEMO_OVER' WHEN u.demo_ends_at <= now() + interval '1 day' THEN 'ACCOUNT.DEMO_ONE' ELSE 'ACCOUNT.DEMO_TWO' END, '/app/plan', NULL,
      CASE WHEN u.demo_ends_at <= now() THEN 'demo-0:' WHEN u.demo_ends_at <= now() + interval '1 day' THEN 'demo-1:' ELSE 'demo-2:' END || EXTRACT(epoch FROM u.demo_ends_at)::bigint)
    FROM users u WHERE u.status IN ('DEMO', 'DEMO_EXPIRED') AND u.demo_ends_at > now() - interval '2 days' AND u.demo_ends_at <= now() + interval '2 days' AND COALESCE(u.demo_started_at, u.created_at) < now() - interval '12 hours';

  -- A plan: two days, one day, over; not when the next one is bought already, and not while a payment of his is looked at.
  PERFORM app_tell(s.user_id, CASE WHEN s.ends_at <= now() THEN 'ACCOUNT.PLAN_OVER' WHEN s.ends_at <= now() + interval '1 day' THEN 'ACCOUNT.PLAN_ONE' ELSE 'ACCOUNT.PLAN_TWO' END, '/app/plan', NULL,
      CASE WHEN s.ends_at <= now() THEN 'plan-0:' WHEN s.ends_at <= now() + interval '1 day' THEN 'plan-1:' ELSE 'plan-2:' END || EXTRACT(epoch FROM s.ends_at)::bigint)
    FROM subscriptions s WHERE s.state = 'FIXED' AND s.ends_at > now() - interval '2 days' AND s.ends_at <= now() + interval '2 days' AND s.starts_at < now() - interval '12 hours'
      AND NOT EXISTS (SELECT 1 FROM subscriptions o WHERE o.user_id = s.user_id AND o.id <> s.id AND (o.state = 'PROVISIONAL' OR (o.state = 'FIXED' AND o.ends_at > s.ends_at)));

  -- Agreements: the last day to answer, no answer in time, ends within a week, ended by its date.
  PERFORM app_tell(a.turn_id, 'AGREEMENT.LAST_DAY', '/app/agreements/' || a.id, a.number, 'last-day:' || a.id || ':' || a.last_no)
    FROM agreements a WHERE a.status IN ('PENDING', 'COUNTER') AND a.answer_by > now() AND a.answer_by <= now() + interval '1 day' AND a.updated_at < now() - interval '6 hours';
  PERFORM app_tell(person, 'AGREEMENT.EXPIRED', '/app/agreements/' || a.id, a.number, 'agreement-over:' || a.id)
    FROM agreements a CROSS JOIN LATERAL unnest(ARRAY[a.from_id, a.to_id]) AS person
    WHERE a.status IN ('PENDING', 'COUNTER') AND a.answer_by > now() - interval '2 days' AND a.answer_by <= now();
  PERFORM app_tell(person, CASE WHEN a.valid_until <= now() THEN 'AGREEMENT.ENDED' ELSE 'AGREEMENT.ENDS_SOON' END, '/app/agreements/' || a.id, a.number,
      CASE WHEN a.valid_until <= now() THEN 'agreement-over:' ELSE 'ends-soon:' END || a.id)
    FROM agreements a CROSS JOIN LATERAL unnest(ARRAY[a.from_id, a.to_id]) AS person
    WHERE a.status = 'ACTIVE' AND a.kind <> 'FOR_OWNER' AND a.valid_until > now() - interval '2 days' AND a.valid_until <= now() + interval '7 days' AND a.accepted_at < now() - interval '1 day';

  -- A property (V3-3, V3-7; the days are those of listing-life.ts): still available? hidden without an answer, ends within a week, over.
  PERFORM app_tell(l.owner_id, CASE WHEN l.confirmed_at <= now() - interval '18 days' THEN 'LISTING.HIDDEN' ELSE 'LISTING.ASK' END, '/app/listings/' || l.id, NULL,
      CASE WHEN l.confirmed_at <= now() - interval '18 days' THEN 'hidden:' ELSE 'ask:' END || l.id || ':' || EXTRACT(epoch FROM l.confirmed_at)::bigint)
    FROM listings l WHERE l.status = 'LIVE' AND l.held_at IS NULL AND l.deleted_at IS NULL AND l.live_until > now() AND l.confirmed_at <= now() - interval '15 days' AND l.confirmed_at > now() - interval '20 days';
  PERFORM app_tell(l.owner_id, CASE WHEN l.live_until <= now() THEN 'LISTING.OVER' ELSE 'LISTING.ENDS' END, '/app/listings/' || l.id, NULL,
      CASE WHEN l.live_until <= now() THEN 'over:' ELSE 'ends:' END || l.id || ':' || EXTRACT(epoch FROM l.live_until)::bigint)
    FROM listings l WHERE l.status = 'LIVE' AND l.held_at IS NULL AND l.deleted_at IS NULL AND l.live_until > now() - interval '2 days' AND l.live_until <= now() + interval '7 days' AND l.approved_at < now() - interval '1 day';

  -- Whom somebody of the team promised to call today (only the last talk counts).
  PERFORM app_tell(t.by_id, 'WORK.CALL', '/app/follow-up', NULL, 'again:' || today)
    FROM member_talks t JOIN users s ON s.id = t.by_id AND s.role = 'STAFF' AND s.status = 'ACTIVE' JOIN staff_roles r ON r.id = s.staff_role_id AND 'outreach.work' = ANY (r.rights)
    WHERE t.again_on = today AND NOT EXISTS (SELECT 1 FROM member_talks later WHERE later.user_id = t.user_id AND later.kind <> 'NOTE' AND later.id > t.id);

  -- Payments that nobody has looked at (V5-18): once a day, only when one waits for three hours or more. Those of the test accounts never reach the real team.
  PERFORM app_tell_team('finance.view', w.is_test, 'WORK.PAYMENTS', '/app/payments?show=check', '/app/settings/payment?show=check', w.n, 'payments:' || today)
    FROM (SELECT p.is_test, count(*)::integer AS n FROM payments p WHERE p.state IN ('WAITING', 'EXPIRED') GROUP BY p.is_test HAVING min(p.sent_at) <= now() - interval '3 hours') w;
END
$$;

REVOKE EXECUTE ON FUNCTION accounts_due() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION accounts_due() TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION accounts_due() FROM anon, authenticated;
  END IF;
END
$$;

-- 5. "Switch panel": a broker whose plan was over yesterday, and a customer and a vendor whose plan ends in two days. "Add test properties" sets the days anew (test-plans.ts).
INSERT INTO "users" ("id", "role", "status", "full_name", "email", "email_normalized", "city", "is_test", "updated_at") VALUES
  ('01992900-0000-7000-8000-000000000015', 'CUSTOMER', 'ACTIVE', 'Test Customer 6', 'customer6@test.aangan.invalid', 'customer6@test.aangan.invalid', 'Junagadh', true, now()),
  ('01992900-0000-7000-8000-000000000027', 'BROKER', 'ACTIVE', 'Test Broker 7', 'broker7@test.aangan.invalid', 'broker7@test.aangan.invalid', 'Junagadh', true, now()),
  ('01992900-0000-7000-8000-000000000057', 'VENDOR', 'ACTIVE', 'Test Vendor 7', 'vendor7@test.aangan.invalid', 'vendor7@test.aangan.invalid', 'Junagadh', true, now());
INSERT INTO "subscriptions" ("user_id", "role", "tier", "terms", "starts_at", "ends_at")
SELECT ('01992900-0000-7000-8000-0000000000' || t.id)::uuid, t.role::account_role, 'NORMAL',
  jsonb_build_object('name', '{"en":"Normal","hi":"नॉर्मल","gu":"નોર્મલ"}'::jsonb, 'price', t.price, 'days', 30, 'limits', t.limits::jsonb, 'features', t.features::jsonb), now() + t.ends - interval '30 days', now() + t.ends
FROM (VALUES
  ('15', 'CUSTOMER', 499, interval '2 days', '{"properties":10,"photos":25,"videoMinutes":6}', '["requirements","homeSetup","loan","papers"]'),
  ('27', 'BROKER', 599, interval '-1 day', '{"properties":100,"leads":300,"photos":25,"videoMinutes":6}', '["customers","diary","deals","network"]'),
  ('57', 'VENDOR', 599, interval '2 days', '{"leads":200,"photos":40,"videoMinutes":6}', '["oldWork"]')
) AS t(id, role, price, ends, limits, features);
