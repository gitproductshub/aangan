-- Investors and land owners ask a developer (P3 Investor: "Investor inquiry", "partnership inquiry with land owner"; Phase 7.7). Only added. Runs the same on
-- Supabase and plain PostgreSQL. What they wrote is one encrypted piece; name and number come from the account, only for that developer and Super Admin.

CREATE TABLE "partner_asks" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "company_id" UUID NOT NULL,
    "project_id" UUID,
    "from_id" UUID NOT NULL,
    "details_encrypted" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "opened_at" TIMESTAMPTZ(3),
    "note_encrypted" TEXT,
    "is_test" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "partner_asks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "partner_asks_kind_check" CHECK (("kind" = 'INVEST' AND "project_id" IS NOT NULL) OR ("kind" = 'LAND' AND "project_id" IS NULL)),
    CONSTRAINT "partner_asks_status_check" CHECK ("status" IN ('NEW', 'CONTACTED', 'CLOSED'))
);
CREATE INDEX "partner_asks_company_id_kind_id_idx" ON "partner_asks"("company_id", "kind", "id");
CREATE INDEX "partner_asks_from_id_id_idx" ON "partner_asks"("from_id", "id");
CREATE INDEX "partner_asks_project_id_idx" ON "partner_asks"("project_id");
-- One person asks once about one project.
CREATE UNIQUE INDEX "partner_asks_project_id_from_id_key" ON "partner_asks"("project_id", "from_id");
ALTER TABLE "partner_asks" ADD CONSTRAINT "partner_asks_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "partner_asks" ADD CONSTRAINT "partner_asks_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "partner_asks" ADD CONSTRAINT "partner_asks_from_id_fkey" FOREIGN KEY ("from_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The company of a developer that everybody can open: it has a name and its account is open.
CREATE FUNCTION developer_is_up(company uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT EXISTS (SELECT 1 FROM companies c JOIN users u ON u.id = c.owner_id WHERE c.id = company AND c.name IS NOT NULL AND c.since_year IS NOT NULL AND u.role = 'DEVELOPER' AND u.status IN ('ACTIVE', 'DEMO')) $$;

-- To whom it goes is what the project or the company says, never what was sent. Later only how far the developer is changes.
CREATE FUNCTION partner_ask_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  l record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.kind = 'INVEST' THEN
      SELECT p.company_id, p.is_test, c.owner_id INTO l FROM projects p JOIN companies c ON c.id = p.company_id WHERE p.id = NEW.project_id AND p.type IS NOT NULL AND project_is_up(p.id) AND developer_is_up(c.id);
    ELSE
      SELECT c.id AS company_id, c.is_test, c.owner_id INTO l FROM companies c WHERE c.id = NEW.company_id AND developer_is_up(c.id);
    END IF;
    IF NOT FOUND OR l.owner_id = NEW.from_id OR NEW.from_id IS DISTINCT FROM app_user_id()
       OR NOT EXISTS (SELECT 1 FROM users u WHERE u.id = NEW.from_id AND u.is_test = l.is_test AND u.status IN ('ACTIVE', 'DEMO') AND u.role::text NOT IN ('STAFF', 'SUPER_ADMIN')) THEN
      RAISE EXCEPTION 'nobody can ask this' USING ERRCODE = 'check_violation';
    END IF;
    NEW.company_id := l.company_id;
    NEW.is_test := l.is_test;
    NEW.status := 'NEW'; NEW.opened_at := NULL; NEW.note_encrypted := NULL;
  ELSIF NEW.kind <> OLD.kind OR NEW.project_id IS DISTINCT FROM OLD.project_id
    -- Two accounts of one person become one (Super Admin, Phase 2.2): only then it goes to the one that stays.
    OR ((NEW.company_id <> OLD.company_id OR NEW.from_id <> OLD.from_id) AND app_role() IS DISTINCT FROM 'SUPER_ADMIN')
    OR NEW.details_encrypted <> OLD.details_encrypted OR NEW.is_test <> OLD.is_test OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'it stays as it was asked' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
REVOKE EXECUTE ON FUNCTION partner_ask_guard() FROM PUBLIC;
CREATE TRIGGER partner_asks_guard BEFORE INSERT OR UPDATE ON partner_asks FOR EACH ROW EXECUTE FUNCTION partner_ask_guard();

-- Who asked, the developer it was sent to, and Super Admin. Nobody else, also not Staff and the server's own actor.
GRANT SELECT, INSERT, UPDATE ON partner_asks TO aangan_app;
ALTER TABLE partner_asks ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY partner_asks_read ON partner_asks FOR SELECT TO aangan_app
  USING ((SELECT app_role()) = 'SUPER_ADMIN' OR from_id = (SELECT app_user_id()) OR ((SELECT app_role()) = 'DEVELOPER' AND company_id = (SELECT app_company_id())));
CREATE POLICY partner_asks_insert ON partner_asks FOR INSERT TO aangan_app WITH CHECK (from_id = (SELECT app_user_id()));
CREATE POLICY partner_asks_update ON partner_asks FOR UPDATE TO aangan_app
  USING ((SELECT app_role()) = 'SUPER_ADMIN' OR ((SELECT app_role()) = 'DEVELOPER' AND company_id = (SELECT app_company_id())))
  WITH CHECK ((SELECT app_role()) = 'SUPER_ADMIN' OR ((SELECT app_role()) = 'DEVELOPER' AND company_id = (SELECT app_company_id())));
CREATE POLICY partner_asks_test_apart ON partner_asks AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_tests() OR is_test = (SELECT app_is_test()));

-- Name and number of who asked, for that developer and Super Admin.
CREATE FUNCTION partner_people(ids uuid[]) RETURNS TABLE (id uuid, name text, phone_encrypted text, role text, city text, away boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT a.id, u.full_name::text, CASE WHEN u.status IN ('ACTIVE', 'DEMO') THEN u.phone_encrypted::text END, u.role::text, u.city::text, u.status NOT IN ('ACTIVE', 'DEMO')
  FROM partner_asks a JOIN users u ON u.id = a.from_id
  WHERE a.id = ANY(ids) AND (app_role() = 'SUPER_ADMIN' OR (app_role() = 'DEVELOPER' AND a.company_id = app_company_id())) AND (app_tests() OR a.is_test = app_is_test())
$$;
-- Whom somebody asked, as long as it is up.
CREATE FUNCTION partner_targets(ids uuid[]) RETURNS TABLE (id uuid, company text, project text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT a.id, CASE WHEN developer_is_up(c.id) THEN c.name::text END, CASE WHEN project_is_up(p.id) THEN p.name::text END
  FROM partner_asks a JOIN companies c ON c.id = a.company_id LEFT JOIN projects p ON p.id = a.project_id
  WHERE a.id = ANY(ids) AND a.from_id = app_user_id()
$$;
-- What stands on top of the page where one asks.
CREATE FUNCTION partner_card(kind text, target uuid) RETURNS TABLE (company text, project text, own boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT c.name::text, p.name::text, c.owner_id = app_user_id() FROM projects p JOIN companies c ON c.id = p.company_id
    WHERE kind = 'INVEST' AND p.id = target AND p.type IS NOT NULL AND p.is_test = app_is_test() AND project_is_up(p.id) AND developer_is_up(c.id)
  UNION ALL
  SELECT c.name::text, NULL, c.owner_id = app_user_id() FROM companies c WHERE kind = 'LAND' AND c.id = target AND c.is_test = app_is_test() AND developer_is_up(c.id)
$$;
-- Whose open screen changes with it.
CREATE FUNCTION partner_watcher(ask uuid) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT c.owner_id FROM partner_asks a JOIN companies c ON c.id = a.company_id WHERE a.id = ask AND app_is_system() $$;
REVOKE EXECUTE ON FUNCTION developer_is_up(uuid), partner_people(uuid[]), partner_targets(uuid[]), partner_card(text, uuid), partner_watcher(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION developer_is_up(uuid), partner_people(uuid[]), partner_targets(uuid[]), partner_card(text, uuid), partner_watcher(uuid) TO aangan_app;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON partner_asks FROM anon, authenticated;
    REVOKE EXECUTE ON FUNCTION developer_is_up(uuid), partner_ask_guard(), partner_people(uuid[]), partner_targets(uuid[]), partner_card(text, uuid), partner_watcher(uuid) FROM anon, authenticated;
  END IF;
END
$$;
