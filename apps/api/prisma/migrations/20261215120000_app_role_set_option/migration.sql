-- Fix (staging 500, 15 Dec): on PostgreSQL 16+ a non-superuser who creates a role (Supabase "postgres") becomes
-- its admin but may NOT "SET ROLE" into it, and the check in security_rls ("MEMBER") counted that admin membership
-- as enough. Every request runs as aangan_app, so the connection user needs the SET option on that role.
-- INHERIT stays off: the connection user does not silently get aangan_app's rights.
-- Plain PostgreSQL superuser (own server, CI): already allowed, nothing changes.
DO $$
BEGIN
  IF current_setting('server_version_num')::int >= 160000 THEN
    IF NOT pg_has_role(current_user, 'aangan_app', 'SET') THEN
      EXECUTE format('GRANT aangan_app TO %I WITH INHERIT FALSE, SET TRUE', current_user);
    END IF;
  ELSIF NOT pg_has_role(current_user, 'aangan_app', 'MEMBER') THEN
    EXECUTE format('GRANT aangan_app TO %I', current_user);
  END IF;
END
$$;
