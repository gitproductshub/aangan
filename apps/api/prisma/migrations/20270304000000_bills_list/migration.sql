-- Phase 11.7 (P1 "Payment aur invoices", P7 "Finance Manager", V5-17): the list of all payments, the bill, and the Finance Manager.
-- Only adds. Own SQL, the same on Supabase and plain PostgreSQL.

-- 1. A bill keeps the name it was written for, like an agreement: also when the member changes it, or his account is deleted for good. ----------------
ALTER TABLE "payments" ADD COLUMN "payer_name" TEXT NOT NULL DEFAULT '', ADD COLUMN "payer_firm" TEXT;
CREATE FUNCTION payer_firm_of(who uuid, his_role text) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT NULLIF(btrim(CASE his_role
      WHEN 'BROKER' THEN (SELECT office FROM broker_profiles WHERE user_id = who)
      WHEN 'VENDOR' THEN (SELECT name FROM vendor_shops WHERE user_id = who)
      WHEN 'CUSTOMER' THEN NULL
      ELSE (SELECT name FROM companies WHERE owner_id = who) END), '')
  $$;
ALTER TABLE payments DISABLE TRIGGER payments_guard;
UPDATE payments p SET payer_name = u.full_name, payer_firm = payer_firm_of(u.id, u.role::text) FROM users u WHERE u.id = p.user_id;
ALTER TABLE payments ENABLE TRIGGER payments_guard;

-- As in 20270303000000_payment_company, with the name.
CREATE OR REPLACE FUNCTION payments_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE moving text[] := ARRAY['state', 'transaction_id', 'sent_at', 'pay_to', 'photo_id', 'was_demo', 'decided_at', 'decided_by', 'reason', 'updated_at', 'gateway_ref', 'gateway_url', 'gateway_at', 'looked_at'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT u.is_test, u.full_name, payer_firm_of(u.id, u.role::text) INTO NEW.is_test, NEW.payer_name, NEW.payer_firm FROM users u WHERE u.id = NEW.user_id AND u.role = NEW.role;
    IF NOT FOUND THEN RAISE EXCEPTION 'a payment of another role' USING ERRCODE = 'check_violation'; END IF;
    IF NEW.state <> 'NEW' OR NEW.transaction_id IS NOT NULL THEN RAISE EXCEPTION 'a bill starts open' USING ERRCODE = 'check_violation'; END IF;
    -- Test and Live never meet: test money opens a plan only for a test account, and a test account never pays with real money.
    IF NEW.provider <> 'UPI' AND NEW.is_test <> (NEW.mode = 'TEST') THEN RAISE EXCEPTION 'test and live are apart' USING ERRCODE = 'check_violation'; END IF;
    NEW.number := CASE WHEN NEW.is_test THEN 'TEST-' || nextval('payments_test_number_seq') ELSE 'INV-' || nextval('payments_number_seq') END;
    RETURN NEW;
  END IF;
  -- Two accounts of one person become one: the bills go along.
  IF NEW.user_id <> OLD.user_id AND EXISTS (SELECT 1 FROM users WHERE id = OLD.user_id AND merged_into_id = NEW.user_id) AND to_jsonb(NEW) - 'user_id' = to_jsonb(OLD) - 'user_id' THEN RETURN NEW; END IF;
  IF to_jsonb(NEW) - moving IS DISTINCT FROM to_jsonb(OLD) - moving THEN RAISE EXCEPTION 'a bill stays as it was written' USING ERRCODE = 'check_violation'; END IF;
  IF NOT (CASE OLD.state
      -- UPI: the member says so and Aangan looks. A company says itself that the money is there.
      WHEN 'NEW' THEN NEW.state IN ('NEW', 'CANCELLED') OR NEW.state = CASE WHEN OLD.provider = 'UPI' THEN 'WAITING' ELSE 'PAID' END
      WHEN 'WAITING' THEN NEW.state IN ('WAITING', 'PAID', 'REFUSED', 'EXPIRED')
      WHEN 'EXPIRED' THEN NEW.state IN ('PAID', 'REFUSED')
      WHEN 'REFUSED' THEN NEW.state = 'PAID'
      -- The money came in the same moment the bill was closed: only the company can say so.
      WHEN 'CANCELLED' THEN NEW.state IN ('CANCELLED', 'PAID') AND OLD.provider <> 'UPI' AND OLD.gateway_ref IS NOT NULL
      ELSE false END) THEN
    RAISE EXCEPTION 'a payment does not go from % to %', OLD.state, NEW.state USING ERRCODE = 'check_violation';
  END IF;
  -- The number is put right only while it waits, and the 24 hours start once.
  IF OLD.state NOT IN ('NEW', 'WAITING', 'CANCELLED') AND (NEW.transaction_id, NEW.photo_id) IS DISTINCT FROM (OLD.transaction_id, OLD.photo_id) OR OLD.sent_at IS NOT NULL AND NEW.sent_at IS DISTINCT FROM OLD.sent_at THEN
    RAISE EXCEPTION 'what was sent stays' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.gateway_ref IS NOT NULL AND (NEW.gateway_ref, NEW.gateway_url, NEW.gateway_at) IS DISTINCT FROM (OLD.gateway_ref, OLD.gateway_url, OLD.gateway_at) THEN
    RAISE EXCEPTION 'one bill, one page of the company' USING ERRCODE = 'check_violation';
  END IF;
  -- Another picture took its place: the old one leaves the storage a few minutes later.
  IF OLD.photo_id IS NOT NULL AND NEW.photo_id IS DISTINCT FROM OLD.photo_id THEN INSERT INTO gone_files (id, kind) VALUES (OLD.photo_id, 'PHOTO') ON CONFLICT DO NOTHING; END IF;
  NEW.updated_at := now();
  RETURN NEW;
END
$$;

-- 2. Staff with "See payments and bills" read them and the days of the plan; every change stays with the server. ---------------------------------------
CREATE POLICY payments_staff_read ON payments FOR SELECT TO aangan_app USING ((SELECT app_staff_may('finance.view')));
CREATE POLICY subscriptions_staff_read ON subscriptions FOR SELECT TO aangan_app USING (payment_id IS NOT NULL AND (SELECT app_staff_may('finance.view')));

-- 3. They hear of a payment too, with the link to their own page. -------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION news_of_payment() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF NEW.state = 'WAITING' THEN
    PERFORM app_tell_team('finance.view', NEW.is_test, 'WORK.PAYMENT', '/app/payments?show=check', '/app/settings/payment?show=check');
  ELSE
    PERFORM app_tell(NEW.user_id, CASE NEW.state WHEN 'PAID' THEN 'ACCOUNT.PAID' WHEN 'REFUSED' THEN 'ACCOUNT.PAY_REFUSED' ELSE 'ACCOUNT.PAY_LATE' END, '/app/plan/' || NEW.id);
  END IF;
  RETURN NULL;
END
$$;

-- As in 20270302000000_payment_check; new: the Finance Manager hears of the payments too.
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

-- The newest on top, the real ones and those of the test accounts apart.
CREATE INDEX "payments_is_test_id_idx" ON "payments"("is_test", "id");

REVOKE EXECUTE ON FUNCTION payer_firm_of(uuid, text) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION payer_firm_of(uuid, text) FROM anon, authenticated;
  END IF;
END
$$;
