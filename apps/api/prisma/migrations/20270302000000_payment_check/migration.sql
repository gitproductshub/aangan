-- Phase 11.5 (V5-18 "Payment mila" / "Nahi mila"): who hears of a payment, and the reminder of every day.
-- Only adds. Own SQL, the same on Supabase and plain PostgreSQL.

-- The list of the payments to look at: open ones first, then what was decided.
CREATE INDEX "payments_open_idx" ON "payments"("is_test", "sent_at") WHERE "state" IN ('WAITING', 'EXPIRED');
CREATE INDEX "payments_decided_at_idx" ON "payments"("decided_at") WHERE "decided_at" IS NOT NULL;

CREATE FUNCTION news_of_payment() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF NEW.state = 'WAITING' THEN
    PERFORM app_tell_team('', NEW.is_test, 'WORK.PAYMENT', NULL, '/app/settings/payment?show=check');
  ELSE
    PERFORM app_tell(NEW.user_id, CASE NEW.state WHEN 'PAID' THEN 'ACCOUNT.PAID' WHEN 'REFUSED' THEN 'ACCOUNT.PAY_REFUSED' ELSE 'ACCOUNT.PAY_LATE' END, '/app/plan/' || NEW.id);
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER payments_news AFTER UPDATE OF state ON payments FOR EACH ROW
  WHEN (NEW.state IS DISTINCT FROM OLD.state AND NEW.state IN ('WAITING', 'PAID', 'REFUSED', 'EXPIRED')) EXECUTE FUNCTION news_of_payment();

-- As in 20270214000000_news_events, with the payments at the end.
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
  PERFORM app_tell_team('', w.is_test, 'WORK.PAYMENTS', NULL, '/app/settings/payment?show=check', w.n, 'payments:' || today)
    FROM (SELECT p.is_test, count(*)::integer AS n FROM payments p WHERE p.state IN ('WAITING', 'EXPIRED') GROUP BY p.is_test HAVING min(p.sent_at) <= now() - interval '3 hours') w;
END
$$;

REVOKE EXECUTE ON FUNCTION news_of_payment() FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION news_of_payment() FROM anon, authenticated;
  END IF;
END
$$;
