-- Phase 10.4 (V5-24 "Nigrani", P1 Security): alerts for Super Admin, blocked internet connections, and who used which part of the API how often.
-- Only adds. Own SQL, the same on Supabase and plain PostgreSQL. All of it is for Super Admin alone; only the server writes alerts and use.

-- Something that needs a look. The same thing again within 6 hours is the same alert (`last_at`, the highest `number`).
CREATE TABLE "alerts" (
  "id" UUID NOT NULL DEFAULT app_uuid7(),
  -- LOGIN = many login tries, TRAFFIC = a limit was reached, DATA = much data opened, COMPANY = a company we use has a problem.
  "kind" TEXT NOT NULL,
  -- About whom: an internet connection, an account, or a company.
  "ip" TEXT,
  "user_id" UUID,
  "company" TEXT,
  -- Tries (LOGIN) or megabytes (DATA).
  "number" INTEGER,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "seen_at" TIMESTAMPTZ(3),
  CONSTRAINT "alerts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "alerts_kind_check" CHECK ("kind" IN ('LOGIN', 'TRAFFIC', 'DATA', 'COMPANY')),
  CONSTRAINT "alerts_about_check" CHECK (num_nonnulls("ip", "user_id", "company") <= 1)
);
CREATE INDEX "alerts_waiting_idx" ON "alerts"("id") WHERE "seen_at" IS NULL;
CREATE INDEX "alerts_last_at_idx" ON "alerts"("last_at");
CREATE INDEX "alerts_user_id_idx" ON "alerts"("user_id");
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- An internet connection that may not use Aangan. An old one stays 90 days as a record.
CREATE TABLE "blocked_ips" (
  "id" UUID NOT NULL DEFAULT app_uuid7(),
  -- One IPv4 address, or the /64 of an IPv6 one (one house or phone).
  "net" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  -- Empty = until Super Admin opens it.
  "until" TIMESTAMPTZ(3),
  "by_id" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "opened_at" TIMESTAMPTZ(3),
  CONSTRAINT "blocked_ips_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "blocked_ips_net_check" CHECK (length("net") BETWEEN 3 AND 50),
  CONSTRAINT "blocked_ips_reason_check" CHECK (length("reason") BETWEEN 1 AND 500)
);
CREATE UNIQUE INDEX "blocked_ips_net_idx" ON "blocked_ips"("net") WHERE "opened_at" IS NULL;
CREATE INDEX "blocked_ips_by_id_idx" ON "blocked_ips"("by_id");
ALTER TABLE "blocked_ips" ADD CONSTRAINT "blocked_ips_by_id_fkey" FOREIGN KEY ("by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- API usage monitor: one row = one member (nobody = visitors), one route, one day. Never what was asked or answered.
CREATE TABLE "api_use" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "day" DATE NOT NULL,
  "user_id" UUID,
  -- "GET /my-listings/:id": the pattern, never an address with an ID or a search in it.
  "route" TEXT NOT NULL,
  "count" INTEGER NOT NULL,
  -- Answers from 400 on.
  "refused" INTEGER NOT NULL DEFAULT 0,
  "ms" BIGINT NOT NULL DEFAULT 0,
  "bytes" BIGINT NOT NULL DEFAULT 0,
  "last_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "api_use_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "api_use_route_check" CHECK (length("route") <= 200)
);
CREATE UNIQUE INDEX "api_use_day_user_id_route_key" ON "api_use"("day", "user_id", "route") NULLS NOT DISTINCT;
CREATE INDEX "api_use_user_id_day_idx" ON "api_use"("user_id", "day");
ALTER TABLE "api_use" ADD CONSTRAINT "api_use_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The one way to write an alert: the first time every Super Admin hears of it, at once (V5-24 "turant alert"). True = a new one.
CREATE FUNCTION app_raise_alert(kind text, ip text, who uuid, company text, number integer) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE same uuid; fresh uuid; admin uuid;
BEGIN
  IF NOT app_is_system() THEN RAISE EXCEPTION 'only the server' USING ERRCODE = 'insufficient_privilege'; END IF;
  -- A test account of "Switch panel" is Super Admin himself.
  IF EXISTS (SELECT 1 FROM users u WHERE u.id = who AND u.is_test) THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws('|', 'alert', kind, ip, who, company), 0));
  SELECT a.id INTO same FROM alerts a
    WHERE a.kind = app_raise_alert.kind AND a.ip IS NOT DISTINCT FROM app_raise_alert.ip AND a.user_id IS NOT DISTINCT FROM who AND a.company IS NOT DISTINCT FROM app_raise_alert.company
      AND a.last_at > now() - interval '6 hours' ORDER BY a.id DESC LIMIT 1;
  IF same IS NOT NULL THEN
    UPDATE alerts a SET last_at = now(), number = GREATEST(a.number, app_raise_alert.number) WHERE a.id = same;
    RETURN false;
  END IF;
  INSERT INTO alerts (kind, ip, user_id, company, number) VALUES (app_raise_alert.kind, app_raise_alert.ip, who, app_raise_alert.company, app_raise_alert.number) RETURNING id INTO fresh;
  FOR admin IN SELECT u.id FROM users u WHERE u.role = 'SUPER_ADMIN' AND u.status = 'ACTIVE' AND NOT u.is_test LOOP
    PERFORM app_tell(admin, 'WORK.ALERT', '/app/settings/watch?alert=' || fresh);
  END LOOP;
  RETURN true;
END
$$;

-- An alert says what was; a Super Admin only marks it as seen.
CREATE FUNCTION alerts_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF NOT app_is_system() AND (to_jsonb(NEW) - 'seen_at') IS DISTINCT FROM (to_jsonb(OLD) - 'seen_at') THEN
    RAISE EXCEPTION 'only seen or not' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER alerts_guard BEFORE UPDATE ON alerts FOR EACH ROW EXECUTE FUNCTION alerts_guard();
-- A block says who, why and how long; afterwards it can only be opened (or, by the server, cleared away).
CREATE FUNCTION blocked_ips_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF (to_jsonb(NEW) - 'opened_at' - 'by_id') IS DISTINCT FROM (to_jsonb(OLD) - 'opened_at' - 'by_id') OR OLD.opened_at IS NOT NULL THEN
    RAISE EXCEPTION 'only open it' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER blocked_ips_guard BEFORE UPDATE OF net, reason, until, created_at, opened_at ON blocked_ips FOR EACH ROW EXECUTE FUNCTION blocked_ips_guard();

ALTER TABLE alerts ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE blocked_ips ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE api_use ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE, DELETE ON alerts TO aangan_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON blocked_ips, api_use TO aangan_app;
CREATE POLICY alerts_read ON alerts FOR SELECT TO aangan_app USING ((SELECT app_is_system() OR app_role() = 'SUPER_ADMIN'));
CREATE POLICY alerts_seen ON alerts FOR UPDATE TO aangan_app USING ((SELECT app_is_system() OR app_role() = 'SUPER_ADMIN'));
CREATE POLICY alerts_clear ON alerts FOR DELETE TO aangan_app USING ((SELECT app_is_system()));
CREATE POLICY blocked_ips_read ON blocked_ips FOR SELECT TO aangan_app USING ((SELECT app_is_system() OR app_role() = 'SUPER_ADMIN'));
CREATE POLICY blocked_ips_add ON blocked_ips FOR INSERT TO aangan_app WITH CHECK (app_role() = 'SUPER_ADMIN' AND by_id = app_user_id());
CREATE POLICY blocked_ips_open ON blocked_ips FOR UPDATE TO aangan_app USING ((SELECT app_is_system() OR app_role() = 'SUPER_ADMIN'));
CREATE POLICY blocked_ips_clear ON blocked_ips FOR DELETE TO aangan_app USING ((SELECT app_is_system()));
CREATE POLICY api_use_read ON api_use FOR SELECT TO aangan_app USING ((SELECT app_is_system() OR app_role() = 'SUPER_ADMIN'));
CREATE POLICY api_use_write ON api_use FOR INSERT TO aangan_app WITH CHECK ((SELECT app_is_system()));
CREATE POLICY api_use_add ON api_use FOR UPDATE TO aangan_app USING ((SELECT app_is_system()));
CREATE POLICY api_use_clear ON api_use FOR DELETE TO aangan_app USING ((SELECT app_is_system()));
CREATE POLICY alerts_not_for_a_look ON alerts AS RESTRICTIVE FOR ALL TO aangan_app USING (NOT (SELECT app_looking())) WITH CHECK (NOT (SELECT app_looking()));
CREATE POLICY blocked_ips_not_for_a_look ON blocked_ips AS RESTRICTIVE FOR ALL TO aangan_app USING (NOT (SELECT app_looking())) WITH CHECK (NOT (SELECT app_looking()));
CREATE POLICY api_use_not_for_a_look ON api_use AS RESTRICTIVE FOR ALL TO aangan_app USING (NOT (SELECT app_looking())) WITH CHECK (NOT (SELECT app_looking()));

REVOKE EXECUTE ON FUNCTION app_raise_alert(text, text, uuid, text, integer), alerts_guard(), blocked_ips_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_raise_alert(text, text, uuid, text, integer) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON alerts, blocked_ips, api_use FROM anon, authenticated;
    REVOKE ALL ON FUNCTION app_raise_alert(text, text, uuid, text, integer), alerts_guard(), blocked_ips_guard() FROM anon, authenticated;
  END IF;
END
$$;
