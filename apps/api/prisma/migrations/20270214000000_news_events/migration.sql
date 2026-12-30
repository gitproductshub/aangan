-- Phase 10.2 (V4-11 "Events", "Super Admin Master Control se har notification type on/off"): everything a role hears of, and Super Admin's switch per kind.
-- Only adds. Own SQL, the same on Supabase and plain PostgreSQL. Rules of all of it: nobody hears of what he did himself (app_tell), a name or a number is
-- never in it, and only who may open the page is told.

-- One more reason not to tell: Super Admin switched this kind off for everybody.
CREATE OR REPLACE FUNCTION app_tell(who uuid, kind text, link text, number integer DEFAULT NULL, once text DEFAULT NULL) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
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

-- Work of Aangan: every Super Admin (when there is a page for him) and the staff with this right. Test work only to the test team, real work only to the real one.
CREATE FUNCTION app_tell_team(needed text, test boolean, kind text, staff_link text, admin_link text, number integer DEFAULT NULL, once text DEFAULT NULL) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE person record;
BEGIN
  FOR person IN
    SELECT u.id, u.role FROM users u LEFT JOIN staff_roles r ON r.id = u.staff_role_id
    WHERE u.status = 'ACTIVE' AND u.is_test = app_tell_team.test
      AND CASE u.role WHEN 'SUPER_ADMIN' THEN app_tell_team.admin_link IS NOT NULL WHEN 'STAFF' THEN app_tell_team.staff_link IS NOT NULL AND app_tell_team.needed = ANY (r.rights) ELSE false END
  LOOP
    PERFORM app_tell(person.id, app_tell_team.kind, CASE person.role WHEN 'SUPER_ADMIN' THEN app_tell_team.admin_link ELSE app_tell_team.staff_link END, app_tell_team.number, app_tell_team.once);
  END LOOP;
END
$$;
CREATE FUNCTION app_team_has(needed text, test boolean) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT EXISTS (SELECT 1 FROM users u JOIN staff_roles r ON r.id = u.staff_role_id WHERE u.role = 'STAFF' AND u.status = 'ACTIVE' AND u.is_test = test AND needed = ANY (r.rights)) $$;

-- The page of an enquiry for this person: a builder who asked a shop and a developer with land have pages of their own.
CREATE FUNCTION app_enquiry_page(who uuid, enquiry uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT '/app/enquiries/' || CASE u.role WHEN 'BUILDER' THEN 'asked/' WHEN 'DEVELOPER' THEN 'land/' ELSE '' END || enquiry FROM users u WHERE u.id = who $$;

-- Who looks after a customer of a company: the salesperson who has him, else the owner and the managers.
CREATE FUNCTION app_lead_people(lead uuid) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT l.assigned_to FROM project_leads l WHERE l.id = lead AND l.assigned_to IS NOT NULL
    UNION
    SELECT c.owner_id FROM project_leads l JOIN companies c ON c.id = l.company_id WHERE l.id = lead AND l.assigned_to IS NULL
    UNION
    SELECT m.user_id FROM project_leads l JOIN company_members m ON m.company_id = l.company_id AND m.left_at IS NULL AND m.role = 'MANAGER' AND m.user_id IS NOT NULL WHERE l.id = lead AND l.assigned_to IS NULL
  $$;

-- ---------- Agreements ----------
CREATE FUNCTION news_of_agreement() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE a record; page text := '/app/agreements/' || NEW.agreement_id; word text; person uuid; over text;
BEGIN
  SELECT x.from_id, x.to_id, x.number INTO a FROM agreements x WHERE x.id = NEW.agreement_id;
  word := CASE NEW.what WHEN 'SENT' THEN 'AGREEMENT.NEW' WHEN 'COUNTER' THEN 'AGREEMENT.COUNTER' WHEN 'ACCEPTED' THEN 'AGREEMENT.ACCEPTED' WHEN 'REJECTED' THEN 'AGREEMENT.REFUSED'
    WHEN 'WITHDRAWN' THEN 'AGREEMENT.WITHDRAWN' WHEN 'EXPIRED' THEN 'AGREEMENT.EXPIRED' WHEN 'ENDED' THEN 'AGREEMENT.ENDED' WHEN 'DEAL_DONE' THEN 'AGREEMENT.DEAL' WHEN 'FEE_PAID' THEN 'AGREEMENT.FEE' END;
  IF NEW.what IN ('REJECTED', 'WITHDRAWN', 'EXPIRED', 'ENDED') THEN over := 'agreement-over:' || NEW.agreement_id; END IF;
  FOREACH person IN ARRAY ARRAY[a.from_id, a.to_id] LOOP
    CONTINUE WHEN person = NEW.by_id;
    -- Open for everybody: asked and accepted in one moment is one piece of news.
    IF NEW.what = 'ACCEPTED' THEN DELETE FROM news n WHERE n.user_id = person AND n.kind = 'AGREEMENT.NEW' AND n.link = page AND n.sent_at IS NULL; END IF;
    PERFORM app_tell(person, word, page, a.number, over);
  END LOOP;
  RETURN NULL;
END
$$;
CREATE TRIGGER agreement_events_news AFTER INSERT ON agreement_events FOR EACH ROW WHEN (NEW.at > now() - interval '1 hour') EXECUTE FUNCTION news_of_agreement();

-- ---------- Enquiries, visits, customers ----------
CREATE OR REPLACE FUNCTION news_of_enquiry() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  PERFORM app_tell(NEW.to_id, 'ENQUIRY.NEW', app_enquiry_page(NEW.to_id, NEW.id));
  RETURN NULL;
END
$$;
-- A new customer of a company, or one that was given to a salesperson.
CREATE FUNCTION news_of_lead() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.source = 'ASKED' THEN
    PERFORM app_tell(person, 'ENQUIRY.NEW', '/app/enquiries/' || NEW.id) FROM app_lead_people(NEW.id) AS person;
  ELSE
    PERFORM app_tell(NEW.assigned_to, 'ENQUIRY.GIVEN', '/app/enquiries/' || NEW.id);
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER project_leads_news AFTER INSERT ON project_leads FOR EACH ROW WHEN (NEW.created_at > now() - interval '1 hour') EXECUTE FUNCTION news_of_lead();
CREATE TRIGGER project_leads_given_news AFTER UPDATE OF assigned_to ON project_leads FOR EACH ROW WHEN (NEW.assigned_to IS NOT NULL AND NEW.assigned_to IS DISTINCT FROM OLD.assigned_to) EXECUTE FUNCTION news_of_lead();

-- A visit is asked for, fixed or off: the other side hears of it.
CREATE FUNCTION news_of_visit() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE word text := CASE NEW.visit_state WHEN 'AGREED' THEN 'ENQUIRY.VISIT_FIXED' WHEN 'OFF' THEN 'ENQUIRY.VISIT_OFF' ELSE 'ENQUIRY.VISIT_ASKED' END;
BEGIN
  PERFORM app_tell(NEW.from_id, word, app_enquiry_page(NEW.from_id, NEW.id));
  IF NEW.project_id IS NULL THEN
    PERFORM app_tell(NEW.to_id, word, app_enquiry_page(NEW.to_id, NEW.id));
  ELSE
    PERFORM app_tell(person, word, '/app/enquiries/' || NEW.id) FROM app_lead_people(NEW.id) AS person;
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER enquiries_visit_news AFTER UPDATE OF visit_at, visit_state, visit_by ON enquiries FOR EACH ROW
  WHEN (NEW.visit_at > now() AND ROW(NEW.visit_at, NEW.visit_state, NEW.visit_by) IS DISTINCT FROM ROW(OLD.visit_at, OLD.visit_state, OLD.visit_by)) EXECUTE FUNCTION news_of_visit();

-- An investor or a land owner asks a developer.
CREATE FUNCTION news_of_partner() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  PERFORM app_tell(c.owner_id, 'ENQUIRY.PARTNER', '/app/enquiries/partner/' || NEW.id) FROM companies c WHERE c.id = NEW.company_id;
  RETURN NULL;
END
$$;
CREATE TRIGGER partner_asks_news AFTER INSERT ON partner_asks FOR EACH ROW WHEN (NEW.created_at > now() - interval '1 hour') EXECUTE FUNCTION news_of_partner();

-- Papers of a project under lock: asked, the developer said yes (now Aangan looks), open, refused.
CREATE FUNCTION news_of_papers() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF NEW.state = 'ASKED' THEN
    PERFORM app_tell(c.owner_id, 'ENQUIRY.PAPERS', '/app/projects/' || NEW.project_id || '/locker') FROM projects p JOIN companies c ON c.id = p.company_id WHERE p.id = NEW.project_id;
  ELSIF NEW.state = 'AGREED' THEN
    PERFORM app_tell_team('verify.documents', NEW.is_test, 'WORK.PAPERS', '/app/locker', '/app/settings/locker?open=' || NEW.id);
  ELSIF NEW.state = 'OPEN' THEN
    PERFORM app_tell(NEW.user_id, 'ENQUIRY.PAPERS_OPEN', '/app/locker');
  ELSIF NEW.state = 'REFUSED' THEN
    PERFORM app_tell(NEW.user_id, 'ENQUIRY.PAPERS_REFUSED', '/app/locker');
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER locker_doors_news AFTER INSERT ON locker_doors FOR EACH ROW WHEN (NEW.created_at > now() - interval '1 hour') EXECUTE FUNCTION news_of_papers();
CREATE TRIGGER locker_doors_moved_news AFTER UPDATE OF state ON locker_doors FOR EACH ROW WHEN (NEW.state <> OLD.state) EXECUTE FUNCTION news_of_papers();

-- "Customer already registered" (V4-9): who has him hears that he keeps him, once a day. The other broker reads it on his screen, as before.
CREATE FUNCTION news_of_claim(holder uuid, customer uuid, claim uuid) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = public
  AS $$ SELECT app_tell(holder, 'ENQUIRY.SAME_CUSTOMER', '/app/customers' || COALESCE('/' || customer, ''), NULL, 'claim:' || claim || ':' || (now() AT TIME ZONE 'Asia/Kolkata')::date) $$;
CREATE OR REPLACE FUNCTION public.customer_claim(listing uuid, customer uuid, key text, day_start timestamp with time zone, most integer)
 RETURNS TABLE(state text, by_name text, at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  me uuid := app_user_id();
  c customer_claims;
BEGIN
  IF NOT may_claim(listing) OR NOT EXISTS (SELECT 1 FROM listings l WHERE l.id = listing AND l.status = 'LIVE')
    OR NOT EXISTS (SELECT 1 FROM broker_customers b WHERE b.id = customer AND b.broker_id = me AND b.deleted_at IS NULL AND b.phone_encrypted IS NOT NULL) THEN
    RETURN QUERY SELECT 'GONE', NULL::text, NULL::timestamptz;
    RETURN;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('claims:' || me::text, 0));
  IF (SELECT count(*) FROM customer_claims x WHERE x.broker_id = me AND x.created_at >= day_start) + (SELECT count(*) FROM customer_claim_tries t WHERE t.broker_id = me AND t.created_at >= day_start) >= most THEN
    RETURN QUERY SELECT 'FULL', NULL::text, NULL::timestamptz;
    RETURN;
  END IF;
  INSERT INTO customer_claims AS x (listing_id, broker_id, broker_name, customer_id, customer_key, is_test)
    SELECT listing, me, u.full_name, customer, key, u.is_test FROM users u WHERE u.id = me
    ON CONFLICT (listing_id, customer_key) DO NOTHING RETURNING x.* INTO c;
  IF c.id IS NOT NULL THEN
    RETURN QUERY SELECT 'YOURS', c.broker_name, c.created_at;
    RETURN;
  END IF;
  SELECT x.* INTO c FROM customer_claims x WHERE x.listing_id = listing AND x.customer_key = key;
  IF c.broker_id <> me THEN
    INSERT INTO customer_claim_tries (broker_id) VALUES (me);
    PERFORM news_of_claim(c.broker_id, c.customer_id, c.id);
  END IF;
  RETURN QUERY SELECT CASE WHEN c.broker_id = me THEN 'SAME' ELSE 'TAKEN' END, c.broker_name, c.created_at;
END
$function$;

CREATE OR REPLACE FUNCTION public.project_claim(agreement uuid, customer uuid, key text, day_start timestamp with time zone, most integer)
 RETURNS TABLE(state text, by_name text, at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  me uuid := app_user_id();
  project uuid := project_of_seller(agreement);
  c project_claims;
BEGIN
  IF project IS NULL OR NOT EXISTS (SELECT 1 FROM broker_customers b WHERE b.id = customer AND b.broker_id = me AND b.deleted_at IS NULL AND b.phone_encrypted IS NOT NULL) THEN
    RETURN QUERY SELECT 'GONE', NULL::text, NULL::timestamptz;
    RETURN;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('claims:' || me::text, 0));
  IF (SELECT count(*) FROM customer_claims x WHERE x.broker_id = me AND x.created_at >= day_start) + (SELECT count(*) FROM project_claims x WHERE x.broker_id = me AND x.created_at >= day_start)
    + (SELECT count(*) FROM customer_claim_tries t WHERE t.broker_id = me AND t.created_at >= day_start) >= most THEN
    RETURN QUERY SELECT 'FULL', NULL::text, NULL::timestamptz;
    RETURN;
  END IF;
  SELECT x.* INTO c FROM project_claims x WHERE x.project_id = project AND x.customer_key = key;
  IF c.id IS NULL AND EXISTS (SELECT 1 FROM project_leads l WHERE l.project_id = project AND l.customer_key = key) THEN
    INSERT INTO customer_claim_tries (broker_id) VALUES (me);
    RETURN QUERY SELECT 'THEIRS', NULL::text, NULL::timestamptz;
    RETURN;
  END IF;
  IF c.id IS NULL THEN
    INSERT INTO project_claims AS x (project_id, agreement_id, broker_id, broker_name, customer_id, customer_key, is_test)
      SELECT project, agreement, me, u.full_name, customer, key, u.is_test FROM users u WHERE u.id = me
      ON CONFLICT (project_id, customer_key) DO NOTHING RETURNING x.* INTO c;
    IF c.id IS NOT NULL THEN
      RETURN QUERY SELECT 'YOURS', c.broker_name, c.created_at;
      RETURN;
    END IF;
    SELECT x.* INTO c FROM project_claims x WHERE x.project_id = project AND x.customer_key = key;
  END IF;
  IF c.broker_id <> me THEN
    INSERT INTO customer_claim_tries (broker_id) VALUES (me);
    PERFORM news_of_claim(c.broker_id, c.customer_id, c.id);
  ELSIF c.agreement_id <> agreement THEN
    -- An agreement that ended and a new one: from now on he brings them by the new one.
    UPDATE project_claims x SET agreement_id = agreement WHERE x.id = c.id AND NOT EXISTS (SELECT 1 FROM project_deals d WHERE d.claim_id = x.id);
  END IF;
  RETURN QUERY SELECT CASE WHEN c.broker_id = me THEN 'SAME' ELSE 'TAKEN' END, c.broker_name, c.created_at;
END
$function$;


-- ---------- The account ----------
CREATE FUNCTION news_of_account() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'PENDING' THEN
      PERFORM app_tell_team('', NEW.is_test, 'WORK.APPROVE', NULL, '/app/approvals');
    ELSE
      PERFORM app_tell_team('', NEW.is_test, 'WORK.MEMBER', NULL, '/app/members/' || NEW.id);
    END IF;
  ELSE
    PERFORM app_tell(NEW.id, CASE NEW.status WHEN 'DEMO' THEN 'ACCOUNT.DEMO_ON' ELSE 'ACCOUNT.ACTIVE' END, '/app');
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER users_new_news AFTER INSERT ON users FOR EACH ROW
  WHEN (NEW.role IN ('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR') AND NOT NEW.is_test AND NEW.created_at > now() - interval '1 hour') EXECUTE FUNCTION news_of_account();
CREATE TRIGGER users_state_news AFTER UPDATE OF status ON users FOR EACH ROW
  WHEN ((OLD.status = 'PENDING' AND NEW.status IN ('DEMO', 'ACTIVE')) OR (OLD.status IN ('DEMO', 'DEMO_EXPIRED') AND NEW.status = 'ACTIVE')) EXECUTE FUNCTION news_of_account();

CREATE FUNCTION news_of_request() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE test boolean; member record;
BEGIN
  SELECT u.is_test, u.role INTO member FROM users u WHERE u.id = NEW.user_id;
  test := member.is_test;
  IF TG_TABLE_NAME = 'account_requests' THEN
    PERFORM app_tell_team('', test, 'WORK.DELETE', NULL, '/app/members/' || NEW.user_id);
  ELSIF TG_TABLE_NAME = 'phone_changes' THEN
    IF TG_OP = 'INSERT' THEN
      PERFORM app_tell_team('members.phone', test, 'WORK.PHONE', '/app/settings/phones', '/app/settings/phones?open=' || NEW.id);
    ELSE
      PERFORM app_tell(NEW.user_id, CASE NEW.status WHEN 'APPROVED' THEN 'ACCOUNT.PHONE' ELSE 'ACCOUNT.PHONE_REFUSED' END, '/app/account');
    END IF;
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.kind = 'SHOP' THEN
      PERFORM app_tell_team('verify.vendor', test, 'WORK.SHOP', '/app/settings/shops', '/app/settings/shops?open=' || NEW.id);
    ELSE
      PERFORM app_tell_team('verify.rera', test, 'WORK.RERA', '/app/settings/rera', '/app/settings/rera?open=' || NEW.id);
    END IF;
  ELSE
    PERFORM app_tell(NEW.user_id, CASE NEW.status WHEN 'VERIFIED' THEN 'ACCOUNT.BADGE' ELSE 'ACCOUNT.BADGE_REFUSED' END,
      CASE WHEN NEW.kind = 'SHOP' THEN '/app/shop' WHEN member.role = 'BUILDER' THEN '/app/company' ELSE '/app/account' END);
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER account_requests_news AFTER INSERT ON account_requests FOR EACH ROW WHEN (NEW.kind = 'ACCOUNT_DELETE' AND NEW.created_at > now() - interval '1 hour') EXECUTE FUNCTION news_of_request();
CREATE TRIGGER phone_changes_news AFTER INSERT ON phone_changes FOR EACH ROW WHEN (NEW.status = 'WAITING' AND NEW.created_at > now() - interval '1 hour') EXECUTE FUNCTION news_of_request();
CREATE TRIGGER phone_changes_done_news AFTER UPDATE OF status ON phone_changes FOR EACH ROW WHEN (OLD.status = 'WAITING' AND NEW.status IN ('APPROVED', 'REFUSED')) EXECUTE FUNCTION news_of_request();
CREATE TRIGGER rera_numbers_news AFTER INSERT ON rera_numbers FOR EACH ROW WHEN (NEW.status = 'WAITING' AND NEW.created_at > now() - interval '1 hour') EXECUTE FUNCTION news_of_request();
CREATE TRIGGER rera_numbers_done_news AFTER UPDATE OF status ON rera_numbers FOR EACH ROW WHEN (OLD.status = 'WAITING' AND NEW.status IN ('VERIFIED', 'REFUSED')) EXECUTE FUNCTION news_of_request();

-- ---------- Properties and projects ----------
CREATE FUNCTION news_of_waiting() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF TG_TABLE_NAME = 'listings' THEN
    PERFORM app_tell_team('listings.approve', NEW.is_test, 'WORK.LISTING', '/app/listings?show=WAITING', '/app/listings?show=WAITING');
  ELSE
    PERFORM app_tell_team('', NEW.is_test, 'WORK.PROJECT', NULL, '/app/projects?show=WAITING');
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER listings_waiting_news AFTER UPDATE OF status ON listings FOR EACH ROW WHEN (NEW.status = 'WAITING' AND OLD.status <> 'WAITING') EXECUTE FUNCTION news_of_waiting();
CREATE TRIGGER projects_waiting_news AFTER UPDATE OF status ON projects FOR EACH ROW WHEN (NEW.status = 'WAITING' AND OLD.status <> 'WAITING') EXECUTE FUNCTION news_of_waiting();

CREATE FUNCTION news_of_project() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  PERFORM app_tell(c.owner_id, CASE NEW.status WHEN 'LIVE' THEN 'LISTING.PROJECT_LIVE' ELSE 'LISTING.PROJECT_REFUSED' END, '/app/projects/' || NEW.id) FROM companies c WHERE c.id = NEW.company_id;
  RETURN NULL;
END
$$;
CREATE TRIGGER projects_news AFTER UPDATE OF status ON projects FOR EACH ROW WHEN (OLD.status = 'WAITING' AND NEW.status IN ('LIVE', 'REJECTED')) EXECUTE FUNCTION news_of_project();

-- ---------- Tickets and complaints ----------
-- A warning of Aangan comes as a ticket of its own kind: it says what it is.
CREATE OR REPLACE FUNCTION news_of_ticket() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE of_ticket record; page text;
BEGIN
  SELECT COALESCE(t.merged_into_id, t.id) AS id, t.user_id, t.number, t.category INTO of_ticket FROM tickets t WHERE t.id = NEW.ticket_id;
  page := '/app/my-tickets/' || of_ticket.id;
  IF of_ticket.category = 'WARNING' THEN
    PERFORM app_tell(of_ticket.user_id, 'ACCOUNT.WARNING', page);
  ELSIF NEW.event = 'SOLVED' THEN
    DELETE FROM news n WHERE n.user_id = of_ticket.user_id AND n.kind = 'SUPPORT.ANSWER' AND n.link = page AND n.sent_at IS NULL;
    PERFORM app_tell(of_ticket.user_id, 'SUPPORT.SOLVED', page, of_ticket.number);
  ELSE
    PERFORM app_tell(of_ticket.user_id, 'SUPPORT.ANSWER', page, of_ticket.number);
  END IF;
  RETURN NULL;
END
$$;

-- For the team. A new one goes to everybody who may take it; without such staff to Super Admin.
CREATE FUNCTION news_of_team_ticket() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE page text := '/app/tickets/' || NEW.id;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF app_team_has('tickets.work', NEW.is_test) THEN
      PERFORM app_tell_team('tickets.work', NEW.is_test, 'WORK.TICKET', page, NULL, NEW.number);
    ELSE
      PERFORM app_tell_team('', NEW.is_test, 'WORK.TICKET', NULL, page, NEW.number);
    END IF;
    RETURN NULL;
  END IF;
  IF NEW.escalated_to IS NOT NULL AND OLD.escalated_to IS NULL THEN
    PERFORM app_tell_team('tickets.lead', NEW.is_test, 'WORK.TICKET_UP', page, page, NEW.number);
  ELSIF NEW.assigned_to IS NOT NULL AND NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN
    PERFORM app_tell(NEW.assigned_to, 'WORK.TICKET_GIVEN', page, NEW.number);
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER tickets_news AFTER INSERT ON tickets FOR EACH ROW
  WHEN (NEW.assigned_to IS NULL AND NEW.category <> 'WARNING' AND NEW.status IN ('NEW', 'OPEN') AND NEW.created_at > now() - interval '1 hour') EXECUTE FUNCTION news_of_team_ticket();
CREATE TRIGGER tickets_moved_news AFTER UPDATE OF assigned_to, escalated_to ON tickets FOR EACH ROW
  WHEN (NEW.merged_into_id IS NULL AND NEW.status NOT IN ('SOLVED', 'CLOSED') AND ROW(NEW.assigned_to, NEW.escalated_to) IS DISTINCT FROM ROW(OLD.assigned_to, OLD.escalated_to)) EXECUTE FUNCTION news_of_team_ticket();

-- The member writes again: whoever has the ticket.
CREATE FUNCTION news_of_member_word() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  PERFORM app_tell(x.assigned_to, 'WORK.TICKET_MORE', '/app/tickets/' || x.id, x.number)
    FROM tickets t JOIN tickets x ON x.id = COALESCE(t.merged_into_id, t.id) WHERE t.id = NEW.ticket_id AND x.assigned_to IS NOT NULL;
  RETURN NULL;
END
$$;
CREATE TRIGGER ticket_messages_team_news AFTER INSERT ON ticket_messages FOR EACH ROW
  WHEN (NEW.side = 'MEMBER' AND NEW.words_encrypted IS NOT NULL AND NEW.created_at > now() - interval '1 hour') EXECUTE FUNCTION news_of_member_word();

-- A complaint that comes with a ticket is one piece of news, not two.
CREATE FUNCTION news_of_complaint() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE page text := '/app/complaints/' || NEW.id;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.ticket_id IS NOT NULL THEN DELETE FROM news n WHERE n.kind = 'WORK.TICKET' AND n.link = '/app/tickets/' || NEW.ticket_id AND n.sent_at IS NULL; END IF;
    PERFORM app_tell_team('complaints.work', NEW.is_test, 'WORK.COMPLAINT', page, page);
  ELSE
    PERFORM app_tell_team('', NEW.is_test, 'WORK.COMPLAINT_UP', NULL, page);
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER complaints_news AFTER INSERT ON complaints FOR EACH ROW WHEN (NEW.done_at IS NULL AND NEW.with_id IS NULL AND NEW.created_at > now() - interval '1 hour') EXECUTE FUNCTION news_of_complaint();
CREATE TRIGGER complaints_up_news AFTER UPDATE OF sent_on_at ON complaints FOR EACH ROW WHEN (NEW.sent_on_at IS NOT NULL AND OLD.sent_on_at IS NULL) EXECUTE FUNCTION news_of_complaint();

-- ---------- What the clock brings ----------
-- Called again and again by the queue of the news; `once` makes that each thing is told one time. It looks back a little, so a server that slept forgets nothing,
-- and never further, so old things stay silent. By day only (9 to 21 in India), except what has an hour of its own.
CREATE FUNCTION app_news_due() RETURNS void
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
END
$$;
CREATE INDEX "listings_confirmed_idx" ON "listings"("confirmed_at") WHERE "status" = 'LIVE' AND "deleted_at" IS NULL;
CREATE INDEX "agreements_answer_by_idx" ON "agreements"("answer_by") WHERE "status" IN ('PENDING', 'COUNTER');
CREATE INDEX "agreements_valid_until_idx" ON "agreements"("valid_until") WHERE "status" = 'ACTIVE';
CREATE INDEX "enquiries_visit_at_idx" ON "enquiries"("visit_at") WHERE "visit_state" = 'AGREED';
CREATE INDEX "broker_visits_at_idx" ON "broker_visits"("at") WHERE "state" = 'PLANNED';
CREATE INDEX "broker_customers_call_at_idx" ON "broker_customers"("call_at") WHERE "deleted_at" IS NULL;
CREATE INDEX "broker_notes_remind_at_idx" ON "broker_notes"("remind_at") WHERE "deleted_at" IS NULL AND "done_at" IS NULL;
CREATE INDEX "tickets_due_at_idx" ON "tickets"("due_at") WHERE "answered_at" IS NULL AND "merged_into_id" IS NULL;

REVOKE EXECUTE ON FUNCTION app_tell_team(text, boolean, text, text, text, integer, text), app_team_has(text, boolean), app_enquiry_page(uuid, uuid), app_lead_people(uuid), news_of_claim(uuid, uuid, uuid), app_news_due(),
  news_of_agreement(), news_of_lead(), news_of_visit(), news_of_partner(), news_of_papers(), news_of_account(), news_of_request(), news_of_waiting(), news_of_project(), news_of_team_ticket(), news_of_member_word(), news_of_complaint() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_news_due() TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION app_tell_team(text, boolean, text, text, text, integer, text), app_team_has(text, boolean), app_enquiry_page(uuid, uuid), app_lead_people(uuid), news_of_claim(uuid, uuid, uuid), app_news_due(),
      news_of_agreement(), news_of_lead(), news_of_visit(), news_of_partner(), news_of_papers(), news_of_account(), news_of_request(), news_of_waiting(), news_of_project(), news_of_team_ticket(), news_of_member_word(), news_of_complaint() FROM anon, authenticated;
  END IF;
END
$$;
