-- Security layer (V5-24 "Doosre ka data": second wall in the database, plus append-only records).
--
-- Every request runs inside a transaction as the role "aangan_app" (no BYPASSRLS), with the caller's
-- identity in transaction-local settings:
--   app.user_id  uuid of the logged-in member ('' when none)
--   app.role     their account role
--   app.system   'on' only for trusted server flows that act before a member is known (login lookup, jobs)
-- Row-level security then lets each member touch only their own rows, even if a server check is missed.

-- 1. App role -----------------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aangan_app') THEN
    CREATE ROLE aangan_app NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;

-- The connection user must be able to switch into aangan_app (SET LOCAL ROLE). Superusers already can.
DO $$
BEGIN
  IF NOT pg_has_role(current_user, 'aangan_app', 'MEMBER') THEN
    EXECUTE format('GRANT aangan_app TO %I', current_user);
  END IF;
END
$$;
GRANT USAGE ON SCHEMA public TO aangan_app;
GRANT USAGE ON TYPE account_role, account_status, device_kind, consent_document TO aangan_app;

GRANT SELECT, INSERT, UPDATE ON users TO aangan_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON devices, sessions TO aangan_app;
GRANT SELECT, INSERT ON consents, audit_logs TO aangan_app;

-- 2. Context helpers ----------------------------------------------------------------------------
CREATE FUNCTION app_user_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT NULLIF(current_setting('app.user_id', true), '')::uuid $$;

CREATE FUNCTION app_role() RETURNS text
  LANGUAGE sql STABLE
  AS $$ SELECT NULLIF(current_setting('app.role', true), '') $$;

CREATE FUNCTION app_is_system() RETURNS boolean
  LANGUAGE sql STABLE
  AS $$ SELECT COALESCE(current_setting('app.system', true), '') = 'on' $$;

-- Own row, trusted system flow, or Super Admin. Staff rules are added later, panel by panel (Part 2 / 9).
CREATE FUNCTION app_can_access_user(target uuid) RETURNS boolean
  LANGUAGE sql STABLE
  AS $$ SELECT app_is_system() OR target = app_user_id() OR app_role() = 'SUPER_ADMIN' $$;

GRANT EXECUTE ON FUNCTION app_user_id(), app_role(), app_is_system(), app_can_access_user(uuid) TO aangan_app;

-- 3. Row-level security -------------------------------------------------------------------------
ALTER TABLE users      ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE devices    ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE sessions   ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE consents   ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;

CREATE POLICY users_access ON users TO aangan_app
  USING (app_can_access_user(id)) WITH CHECK (app_can_access_user(id));

CREATE POLICY devices_access ON devices TO aangan_app
  USING (app_can_access_user(user_id)) WITH CHECK (app_can_access_user(user_id));

CREATE POLICY sessions_access ON sessions TO aangan_app
  USING (app_can_access_user(user_id)) WITH CHECK (app_can_access_user(user_id));

CREATE POLICY consents_read ON consents FOR SELECT TO aangan_app
  USING (app_can_access_user(user_id));
CREATE POLICY consents_add ON consents FOR INSERT TO aangan_app
  WITH CHECK (app_can_access_user(user_id));

-- Anyone acting through the app may add an audit entry; only Super Admin (or a system job) reads them.
CREATE POLICY audit_add ON audit_logs FOR INSERT TO aangan_app
  WITH CHECK (true);
CREATE POLICY audit_read ON audit_logs FOR SELECT TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN');

-- 4. Rules that must never break, enforced by the database itself -------------------------------
-- One account = one role, forever (Common p3).
CREATE FUNCTION forbid_role_change() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'account role cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER users_role_fixed BEFORE UPDATE OF role ON users
  FOR EACH ROW EXECUTE FUNCTION forbid_role_change();

-- Consent and audit records can never be edited or deleted, not even by the table owner.
CREATE FUNCTION forbid_change() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END
$$;

CREATE TRIGGER consents_append_only BEFORE UPDATE OR DELETE ON consents
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER consents_no_truncate BEFORE TRUNCATE ON consents
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();

-- 5. Supabase: its auto-generated public REST API is not used by Aangan. Close it for these tables
--    and for every future table (all data goes only through our own API).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON users, devices, sessions, consents, audit_logs FROM anon, authenticated;
    REVOKE EXECUTE ON FUNCTION app_user_id(), app_role(), app_is_system(), app_can_access_user(uuid),
      forbid_role_change(), forbid_change() FROM anon, authenticated;
    EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated', current_user);
    EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated', current_user);
    EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated', current_user);
  END IF;
END
$$;
