-- Phase 9.6: what staff may do for one member (P7 "Member"): login help, opening a waiting account, free days, suspending, and looking at his screens.
-- Staff never change an account directly: each step is one function here that asks for the right, the member and the limit itself (DECISIONS.md, Part 9).

-- 1. Who held the account, and who already got free days. ---------------------------------------------------------------------------------
ALTER TABLE "users" ADD COLUMN "held_by_staff" BOOLEAN NOT NULL DEFAULT false;
-- Whatever else happens to the account (blocked, opened, closed), it is not the hold of the staff any more.
CREATE FUNCTION users_hold_over() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public
  AS $$
BEGIN
  NEW.held_by_staff := false;
  RETURN NEW;
END
$$;
CREATE TRIGGER users_hold_over BEFORE UPDATE OF status ON users FOR EACH ROW WHEN (OLD.held_by_staff AND NEW.status <> 'SUSPENDED') EXECUTE FUNCTION users_hold_over();

-- One member gets free days from staff once in his life.
CREATE TABLE "demo_gifts" (
    "user_id" UUID NOT NULL,
    "by_id" UUID,
    "days" SMALLINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "demo_gifts_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "demo_gifts_days" CHECK (days BETWEEN 1 AND 7)
);
CREATE INDEX "demo_gifts_by_id_idx" ON "demo_gifts"("by_id");
ALTER TABLE "demo_gifts" ADD CONSTRAINT "demo_gifts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "demo_gifts" ADD CONSTRAINT "demo_gifts_by_id_fkey" FOREIGN KEY ("by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
GRANT SELECT ON demo_gifts TO aangan_app;
ALTER TABLE demo_gifts ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY demo_gifts_read ON demo_gifts FOR SELECT TO aangan_app
  USING (app_is_system() OR app_cares_for(user_id));

-- 2. "View as user": only looking, at most 15 minutes, tied to the login of the one who looks. ---------------------------------------------
CREATE TABLE "member_looks" (
    "id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "session_id" UUID NOT NULL,
    "by_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    CONSTRAINT "member_looks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "member_looks_short" CHECK (ends_at <= created_at + interval '15 minutes')
);
CREATE UNIQUE INDEX "member_looks_token_hash_key" ON "member_looks"("token_hash");
CREATE INDEX "member_looks_session_id_idx" ON "member_looks"("session_id");
CREATE INDEX "member_looks_user_id_idx" ON "member_looks"("user_id");
CREATE INDEX "member_looks_by_id_idx" ON "member_looks"("by_id");
ALTER TABLE "member_looks" ADD CONSTRAINT "member_looks_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "member_looks" ADD CONSTRAINT "member_looks_by_id_fkey" FOREIGN KEY ("by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "member_looks" ADD CONSTRAINT "member_looks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
GRANT SELECT, INSERT, UPDATE (ended_at) ON member_looks TO aangan_app;
ALTER TABLE member_looks ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY member_looks_read ON member_looks FOR SELECT TO aangan_app USING (app_is_system() OR by_id = app_user_id());
CREATE POLICY member_looks_add ON member_looks FOR INSERT TO aangan_app
  WITH CHECK (by_id = app_user_id() AND created_at > now() - interval '1 minute' AND created_at < now() + interval '1 minute' AND app_cares_for(user_id) AND (SELECT app_staff_may('members.view_as')));
CREATE POLICY member_looks_end ON member_looks FOR UPDATE TO aangan_app USING (app_is_system() OR by_id = app_user_id()) WITH CHECK (app_is_system() OR by_id = app_user_id());

-- While somebody looks, his private things are not there: no rule of any table opens them (rule 8 of Part 9). The connection is read-only on top.
CREATE FUNCTION app_looking() RETURNS boolean
  LANGUAGE sql STABLE SET search_path = public
  AS $$ SELECT COALESCE(current_setting('app.looking', true), '') = 'on' $$;
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'broker_customers', 'broker_customer_notes', 'broker_visits', 'broker_deals', 'broker_deal_payments', 'broker_contacts', 'broker_properties', 'broker_notes', 'broker_files',
    'network_offers', 'customer_needs', 'customer_claims', 'customer_claim_tries', 'listing_owners', 'enquiries', 'helper_links', 'referrals',
    'agreements', 'agreement_versions', 'agreement_events', 'agreement_units',
    'project_leads', 'project_visits', 'project_offers', 'project_claims', 'project_deals', 'project_money', 'lands', 'locker_files', 'locker_doors', 'locker_looks', 'partner_asks',
    'account_requests', 'phone_changes', 'retired_emails', 'member_talks', 'demo_gifts', 'admin_notes', 'audit_logs', 'two_factor_backup_codes', 'otp_challenges', 'idempotency_keys'
  ] LOOP
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR ALL TO aangan_app USING (NOT (SELECT app_looking())) WITH CHECK (NOT (SELECT app_looking()))', t || '_not_for_a_look', t);
  END LOOP;
END
$$;
-- The private stock of a broker: what he keeps off the website.
CREATE POLICY listings_not_for_a_look ON listings AS RESTRICTIVE FOR ALL TO aangan_app USING (NOT off_website OR NOT (SELECT app_looking())) WITH CHECK (NOT (SELECT app_looking()));

-- 3. The steps. Each gives back what the server writes in the change log, or nothing when it does not fit any more. -------------------------
-- Not for the app itself: is this step allowed for the person behind the request, on this member?
CREATE FUNCTION app_helps(member uuid, needed text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT app_staff_may(needed) AND app_cares_for(member) AND EXISTS (SELECT 1 FROM users u WHERE u.id = member AND u.status <> 'CLOSED') $$;

-- Log out everywhere: how many logins ended.
CREATE FUNCTION app_help_log_out(member uuid) RETURNS int
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  n int;
BEGIN
  IF NOT app_helps(member, 'members.login') THEN RETURN NULL; END IF;
  UPDATE sessions SET revoked_at = now(), revoke_reason = 'logout_by_staff' WHERE user_id = member AND revoked_at IS NULL AND parent_session_id IS NULL AND expires_at > now();
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END
$$;
-- The Google account behind his login is forgotten; the next Google login with his email links it anew.
CREATE FUNCTION app_help_google_off(member uuid) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  n int;
BEGIN
  IF NOT app_helps(member, 'members.login') THEN RETURN false; END IF;
  PERFORM set_config('app.system', 'on', true);
  UPDATE users SET google_subject_hash = NULL, updated_at = now() WHERE id = member AND google_subject_hash IS NOT NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('app.system', '', true);
  RETURN n > 0;
END
$$;
-- A waiting account opens. One that was refused, or has a warning, stays with Super Admin.
CREATE FUNCTION app_help_open(member uuid, days int, email_hash text) RETURNS TABLE (demo_days int)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  given int;
  phone text;
BEGIN
  IF NOT app_helps(member, 'members.activate') THEN RETURN; END IF;
  PERFORM set_config('app.system', 'on', true);
  UPDATE users u SET
      status = (CASE WHEN days IS NULL THEN 'ACTIVE' ELSE 'DEMO' END)::account_status,
      demo_started_at = CASE WHEN days IS NULL THEN u.demo_started_at ELSE now() END,
      demo_ends_at = CASE WHEN days IS NULL THEN u.demo_ends_at ELSE now() + COALESCE(u.demo_days_own, days) * interval '24 hours' END,
      updated_at = now()
    WHERE u.id = member AND u.status = 'PENDING' AND u.rejected_at IS NULL AND cardinality(u.review_flags) = 0
      -- Only who never has a demo is simply open.
      AND (days IS NOT NULL OR u.role = 'CUSTOMER')
    RETURNING CASE WHEN days IS NULL THEN 0 ELSE COALESCE(u.demo_days_own, days) END, COALESCE(u.phone_hash, '') INTO given, phone;
  PERFORM set_config('app.system', '', true);
  IF given IS NULL THEN RETURN; END IF;
  IF days IS NOT NULL THEN
    INSERT INTO demo_grants (id, user_id, phone_hash, email_hash, device_hash)
      VALUES (gen_random_uuid(), member, phone, app_help_open.email_hash, (SELECT d.fingerprint_hash FROM devices d WHERE d.user_id = member ORDER BY d.first_seen_at LIMIT 1));
  END IF;
  RETURN QUERY SELECT given;
END
$$;
-- Free days, once: added to a demo that runs, or from now when it is over.
CREATE FUNCTION app_help_free_days(member uuid, days int) RETURNS timestamptz
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  until timestamptz;
BEGIN
  IF days IS NULL OR days NOT BETWEEN 1 AND 7 OR NOT app_helps(member, 'members.demo') THEN RETURN NULL; END IF;
  INSERT INTO demo_gifts (user_id, by_id, days) SELECT u.id, app_user_id(), days FROM users u WHERE u.id = member AND u.status IN ('DEMO', 'DEMO_EXPIRED') AND u.demo_ends_at IS NOT NULL
      -- Not again through a second account that was put together with this one.
      AND NOT EXISTS (SELECT 1 FROM demo_gifts g JOIN users old ON old.id = g.user_id WHERE old.merged_into_id = member)
    ON CONFLICT (user_id) DO NOTHING;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM set_config('app.system', 'on', true);
  UPDATE users u SET status = 'DEMO', demo_ends_at = GREATEST(u.demo_ends_at, now()) + days * interval '24 hours', updated_at = now()
    WHERE u.id = member RETURNING u.demo_ends_at INTO until;
  PERFORM set_config('app.system', '', true);
  RETURN until;
END
$$;
-- Suspended for at most 7 days; gives the state before.
CREATE FUNCTION app_help_suspend(member uuid, days int) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  before account_status;
BEGIN
  IF days IS NULL OR days NOT BETWEEN 1 AND 7 OR NOT app_helps(member, 'members.suspend') THEN RETURN NULL; END IF;
  SELECT u.status INTO before FROM users u WHERE u.id = member AND u.status IN ('PENDING', 'DEMO', 'ACTIVE', 'DEMO_EXPIRED') FOR UPDATE;
  IF before IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.system', 'on', true);
  UPDATE users SET status = 'SUSPENDED', status_before_hold = before, suspended_until = now() + days * interval '24 hours', held_by_staff = true, updated_at = now() WHERE id = member;
  PERFORM set_config('app.system', '', true);
  RETURN before::text;
END
$$;
-- Opened again: only what staff suspended themselves. Gives the state it has now.
CREATE FUNCTION app_help_open_again(member uuid) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  after account_status;
BEGIN
  IF NOT app_helps(member, 'members.suspend') THEN RETURN NULL; END IF;
  PERFORM set_config('app.system', 'on', true);
  UPDATE users u SET status = COALESCE(u.status_before_hold, CASE WHEN u.demo_ends_at IS NULL THEN 'ACTIVE' ELSE 'DEMO' END::account_status), status_before_hold = NULL, suspended_until = NULL, updated_at = now()
    WHERE u.id = member AND u.status = 'SUSPENDED' AND u.held_by_staff RETURNING u.status INTO after;
  PERFORM set_config('app.system', '', true);
  RETURN after::text;
END
$$;
REVOKE EXECUTE ON FUNCTION users_hold_over(), app_looking(), app_helps(uuid, text), app_help_log_out(uuid), app_help_google_off(uuid), app_help_open(uuid, int, text), app_help_free_days(uuid, int), app_help_suspend(uuid, int), app_help_open_again(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_cares_for(uuid), app_looking(), app_help_log_out(uuid), app_help_google_off(uuid), app_help_open(uuid, int, text), app_help_free_days(uuid, int), app_help_suspend(uuid, int), app_help_open_again(uuid) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON demo_gifts, member_looks FROM anon, authenticated;
    REVOKE ALL ON FUNCTION users_hold_over(), app_looking(), app_helps(uuid, text), app_help_log_out(uuid), app_help_google_off(uuid), app_help_open(uuid, int, text), app_help_free_days(uuid, int), app_help_suspend(uuid, int), app_help_open_again(uuid) FROM anon, authenticated;
  END IF;
END
$$;
