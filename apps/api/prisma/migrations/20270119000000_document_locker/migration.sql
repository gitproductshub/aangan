-- Document locker of a developer's project (P3 "7/12, NA order, TP nakso only admin-verified"; V5-24; Phase 7.6). Only added. Runs the same on Supabase
-- and plain PostgreSQL. The files lie encrypted in the storage; here stands only which paper is there, who asked, and who looked.

CREATE TABLE "locker_files" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "paper" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "is_test" BOOLEAN NOT NULL DEFAULT false,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "locker_files_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "locker_files_paper_check" CHECK ("paper" IN ('LAND712', 'NA', 'TP')),
    CONSTRAINT "locker_files_kind_check" CHECK ("kind" IN ('PHOTO', 'PDF'))
);
CREATE INDEX "locker_files_project_id_id_idx" ON "locker_files"("project_id", "id");
CREATE INDEX "locker_files_deleted_at_idx" ON "locker_files"("deleted_at") WHERE "deleted_at" IS NOT NULL;
ALTER TABLE "locker_files" ADD CONSTRAINT "locker_files_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "locker_doors" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'ASKED',
    "agreed_at" TIMESTAMPTZ(3),
    "opened_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "closed_at" TIMESTAMPTZ(3),
    "closed_by" TEXT,
    "is_test" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "locker_doors_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "locker_doors_state_check" CHECK ("state" IN ('ASKED', 'AGREED', 'OPEN', 'REFUSED', 'CLOSED')),
    CONSTRAINT "locker_doors_closed_by_check" CHECK ("closed_by" IN ('DEVELOPER', 'AANGAN', 'SELF')),
    -- Open means: the developer said yes, Aangan verified, and it has an end.
    CONSTRAINT "locker_doors_open_check" CHECK ("state" <> 'OPEN' OR ("agreed_at" IS NOT NULL AND "opened_at" IS NOT NULL AND "ends_at" IS NOT NULL))
);
CREATE INDEX "locker_doors_project_id_id_idx" ON "locker_doors"("project_id", "id");
CREATE INDEX "locker_doors_user_id_id_idx" ON "locker_doors"("user_id", "id");
CREATE INDEX "locker_doors_state_id_idx" ON "locker_doors"("state", "id");
CREATE UNIQUE INDEX "locker_doors_one_at_a_time" ON "locker_doors"("project_id", "user_id") WHERE "state" IN ('ASKED', 'AGREED', 'OPEN');
ALTER TABLE "locker_doors" ADD CONSTRAINT "locker_doors_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "locker_doors" ADD CONSTRAINT "locker_doors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- It stays also when the paper itself was deleted: so no key to the file, but which paper it was.
CREATE TABLE "locker_looks" (
    "id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "paper" TEXT NOT NULL,
    "door_id" UUID,
    "user_id" UUID NOT NULL,
    "is_test" BOOLEAN NOT NULL DEFAULT false,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "locker_looks_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "locker_looks_door_id_id_idx" ON "locker_looks"("door_id", "id");
CREATE INDEX "locker_looks_project_id_id_idx" ON "locker_looks"("project_id", "id");
ALTER TABLE "locker_looks" ADD CONSTRAINT "locker_looks_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "locker_looks" ADD CONSTRAINT "locker_looks_door_id_fkey" FOREIGN KEY ("door_id") REFERENCES "locker_doors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Papers stand only at the project of a developer, and stay there.
CREATE TRIGGER locker_files_guard BEFORE INSERT OR UPDATE ON locker_files FOR EACH ROW EXECUTE FUNCTION developer_project_guard();
CREATE TRIGGER locker_files_gone AFTER DELETE ON locker_files FOR EACH ROW EXECUTE FUNCTION broker_file_gone();

-- The only order there is: asked -> the developer says yes -> Aangan verifies -> open until its end. Each of the three may close it at once. Nobody skips a step,
-- also not the server itself.
CREATE FUNCTION locker_door_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  test boolean;
  own boolean;
  step text := CASE WHEN TG_OP = 'UPDATE' THEN OLD.state || '>' || NEW.state END;
  who text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT p.is_test, c.owner_id = NEW.user_id INTO test, own FROM projects p JOIN companies c ON c.id = p.company_id
      WHERE p.id = NEW.project_id AND p.type IS NOT NULL AND project_is_up(p.id)
        AND EXISTS (SELECT 1 FROM locker_files f WHERE f.project_id = p.id AND f.deleted_at IS NULL);
    IF NOT FOUND OR own OR NEW.user_id IS DISTINCT FROM app_user_id() OR NEW.state <> 'ASKED'
       OR NOT EXISTS (SELECT 1 FROM users u WHERE u.id = NEW.user_id AND u.is_test = test AND u.status IN ('ACTIVE', 'DEMO') AND u.role::text NOT IN ('STAFF', 'SUPER_ADMIN')) THEN
      RAISE EXCEPTION 'nobody can ask for this' USING ERRCODE = 'check_violation';
    END IF;
    NEW.is_test := test;
    NEW.agreed_at := NULL; NEW.opened_at := NULL; NEW.ends_at := NULL; NEW.closed_at := NULL; NEW.closed_by := NULL;
    RETURN NEW;
  END IF;
  IF NEW.project_id <> OLD.project_id OR NEW.user_id <> OLD.user_id OR NEW.created_at <> OLD.created_at OR NEW.is_test <> OLD.is_test THEN
    RAISE EXCEPTION 'it stays as it was asked' USING ERRCODE = 'check_violation';
  END IF;
  who := CASE
    WHEN app_role() = 'SUPER_ADMIN' THEN 'AANGAN'
    WHEN OLD.user_id = app_user_id() THEN 'SELF'
    WHEN EXISTS (SELECT 1 FROM projects p JOIN companies c ON c.id = p.company_id WHERE p.id = OLD.project_id AND c.owner_id = app_user_id()) THEN 'DEVELOPER'
  END;
  IF who IS NULL OR NOT (CASE who
      WHEN 'DEVELOPER' THEN step IN ('ASKED>AGREED', 'ASKED>REFUSED', 'AGREED>CLOSED', 'OPEN>CLOSED')
      WHEN 'AANGAN' THEN step IN ('AGREED>OPEN', 'AGREED>REFUSED', 'OPEN>CLOSED')
      ELSE step IN ('ASKED>CLOSED', 'AGREED>CLOSED', 'OPEN>CLOSED') END) THEN
    RAISE EXCEPTION 'not this step, or not by this one' USING ERRCODE = 'check_violation';
  END IF;
  NEW.agreed_at := CASE WHEN NEW.state = 'AGREED' THEN now() ELSE OLD.agreed_at END;
  NEW.opened_at := CASE WHEN NEW.state = 'OPEN' THEN now() ELSE OLD.opened_at END;
  IF NEW.state = 'OPEN' THEN
    IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = OLD.user_id AND u.status IN ('ACTIVE', 'DEMO')) THEN
      RAISE EXCEPTION 'this account is not open' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.ends_at IS NULL OR NEW.ends_at <= now() OR NEW.ends_at > now() + interval '31 days' THEN
      RAISE EXCEPTION 'it is open only for some days' USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    NEW.ends_at := OLD.ends_at;
  END IF;
  IF NEW.state IN ('REFUSED', 'CLOSED') THEN
    NEW.closed_at := now(); NEW.closed_by := who;
  END IF;
  RETURN NEW;
END
$$;
REVOKE EXECUTE ON FUNCTION locker_door_guard() FROM PUBLIC;
CREATE TRIGGER locker_doors_guard BEFORE INSERT OR UPDATE ON locker_doors FOR EACH ROW EXECUTE FUNCTION locker_door_guard();

CREATE FUNCTION locker_look_mark() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  SELECT f.is_test, f.project_id, f.paper INTO NEW.is_test, NEW.project_id, NEW.paper FROM locker_files f WHERE f.id = NEW.file_id;
  NEW.at := now();
  RETURN NEW;
END
$$;
REVOKE EXECUTE ON FUNCTION locker_look_mark() FROM PUBLIC;
CREATE TRIGGER locker_looks_mark BEFORE INSERT ON locker_looks FOR EACH ROW EXECUTE FUNCTION locker_look_mark();

-- Who gets what. The server's own actor and Staff get nothing at all.
GRANT SELECT, INSERT, UPDATE ON locker_files, locker_doors TO aangan_app;
GRANT SELECT, INSERT ON locker_looks TO aangan_app;
ALTER TABLE locker_files ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE locker_doors ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE locker_looks ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;

CREATE POLICY locker_doors_read ON locker_doors FOR SELECT TO aangan_app
  USING ((SELECT app_role()) = 'SUPER_ADMIN' OR user_id = (SELECT app_user_id())
    OR ((SELECT app_role()) = 'DEVELOPER' AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.company_id = (SELECT app_company_id()))));
CREATE POLICY locker_doors_insert ON locker_doors FOR INSERT TO aangan_app WITH CHECK (user_id = (SELECT app_user_id()));
CREATE POLICY locker_doors_update ON locker_doors FOR UPDATE TO aangan_app
  USING ((SELECT app_role()) = 'SUPER_ADMIN' OR user_id = (SELECT app_user_id())
    OR ((SELECT app_role()) = 'DEVELOPER' AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.company_id = (SELECT app_company_id()))));
CREATE POLICY locker_doors_test_apart ON locker_doors AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_tests() OR is_test = (SELECT app_is_test()));

-- Is it open for the one who asks, right now? His door is, the project is up, and both accounts are.
CREATE FUNCTION locker_is_open(project uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT EXISTS (SELECT 1 FROM locker_doors d JOIN users u ON u.id = d.user_id
    WHERE d.project_id = project AND d.user_id = app_user_id() AND d.state = 'OPEN' AND d.ends_at > now() AND u.status IN ('ACTIVE', 'DEMO')) AND project_is_up(project)
$$;
REVOKE EXECUTE ON FUNCTION locker_is_open(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION locker_is_open(uuid) TO aangan_app;

-- A paper: its developer, Super Admin, and whoever has an open door right now, as long as the project itself is up.
CREATE POLICY locker_files_read ON locker_files FOR SELECT TO aangan_app
  USING ((SELECT app_role()) = 'SUPER_ADMIN'
    OR ((SELECT app_role()) = 'DEVELOPER' AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.company_id = (SELECT app_company_id())))
    OR (deleted_at IS NULL AND locker_is_open(project_id)));
CREATE POLICY locker_files_insert ON locker_files FOR INSERT TO aangan_app
  WITH CHECK ((SELECT app_role()) = 'DEVELOPER' AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.company_id = (SELECT app_company_id())));
CREATE POLICY locker_files_update ON locker_files FOR UPDATE TO aangan_app
  USING ((SELECT app_role()) = 'DEVELOPER' AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.company_id = (SELECT app_company_id())))
  WITH CHECK ((SELECT app_role()) = 'DEVELOPER' AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.company_id = (SELECT app_company_id())));
CREATE POLICY locker_files_test_apart ON locker_files AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_tests() OR is_test = (SELECT app_is_test()));

-- A look: written by who looks, at a paper he may see now; read by the developer and Super Admin. No change and no delete for anybody.
CREATE POLICY locker_looks_read ON locker_looks FOR SELECT TO aangan_app
  USING ((SELECT app_role()) = 'SUPER_ADMIN'
    OR ((SELECT app_role()) = 'DEVELOPER' AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.company_id = (SELECT app_company_id()))));
CREATE POLICY locker_looks_insert ON locker_looks FOR INSERT TO aangan_app
  WITH CHECK (user_id = (SELECT app_user_id()) AND EXISTS (SELECT 1 FROM locker_files f WHERE f.id = file_id)
    AND (door_id IS NULL OR EXISTS (SELECT 1 FROM locker_doors d WHERE d.id = door_id AND d.user_id = (SELECT app_user_id()))));
CREATE POLICY locker_looks_test_apart ON locker_looks AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (true);

-- "7/12 is there": which kinds of papers a project has. All that anybody else ever hears.
CREATE FUNCTION locker_kinds(ids uuid[]) RETURNS TABLE (project_id uuid, paper text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT DISTINCT f.project_id, f.paper FROM locker_files f JOIN projects p ON p.id = f.project_id
  WHERE f.project_id = ANY(ids) AND f.deleted_at IS NULL AND p.deleted_at IS NULL AND (app_is_system() OR app_tests() OR f.is_test = app_is_test())
$$;
-- Who asked: name and number for the developer of the project (he said yes or no to them), and for Super Admin.
CREATE FUNCTION locker_people(ids uuid[]) RETURNS TABLE (id uuid, name text, phone_encrypted text, role text, city text, away boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT d.id, u.full_name::text, CASE WHEN u.status IN ('ACTIVE', 'DEMO') THEN u.phone_encrypted::text END, u.role::text, u.city::text, u.status NOT IN ('ACTIVE', 'DEMO')
  FROM locker_doors d JOIN projects p ON p.id = d.project_id JOIN users u ON u.id = d.user_id
  WHERE d.id = ANY(ids) AND (app_role() = 'SUPER_ADMIN' OR (app_role() = 'DEVELOPER' AND p.company_id = app_company_id())) AND (app_tests() OR d.is_test = app_is_test())
$$;
-- The names of the projects somebody asked for; only while they are up.
CREATE FUNCTION locker_projects(ids uuid[]) RETURNS TABLE (id uuid, name text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT d.id, p.name::text FROM locker_doors d JOIN projects p ON p.id = d.project_id WHERE d.id = ANY(ids) AND d.user_id = app_user_id() AND project_is_up(p.id) $$;
-- What stands on top of the page where one asks: the project and its company, while it is up.
CREATE FUNCTION locker_card(project uuid) RETURNS TABLE (name text, company text, own boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT p.name::text, c.name::text, c.owner_id = app_user_id() FROM projects p JOIN companies c ON c.id = p.company_id WHERE p.id = project AND p.type IS NOT NULL AND p.is_test = app_is_test() AND project_is_up(p.id) $$;
-- Whose open screen changes with a door: only their numbers.
CREATE FUNCTION locker_watchers(door uuid) RETURNS TABLE (developer uuid, person uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT c.owner_id, d.user_id FROM locker_doors d JOIN projects p ON p.id = d.project_id JOIN companies c ON c.id = p.company_id WHERE d.id = door AND app_is_system() $$;
REVOKE EXECUTE ON FUNCTION locker_kinds(uuid[]), locker_people(uuid[]), locker_projects(uuid[]), locker_card(uuid), locker_watchers(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION locker_kinds(uuid[]), locker_people(uuid[]), locker_projects(uuid[]), locker_card(uuid), locker_watchers(uuid) TO aangan_app;

-- What was deleted leaves the database when "Undo" is over, also with its project; the trigger above then takes the file out of the storage.
CREATE OR REPLACE FUNCTION diary_sweep(before timestamptz) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'only the server itself';
  END IF;
  DELETE FROM broker_files WHERE deleted_at < before;
  DELETE FROM broker_notes WHERE deleted_at < before;
  DELETE FROM broker_properties WHERE deleted_at < before;
  DELETE FROM broker_contacts WHERE deleted_at < before;
  DELETE FROM lands WHERE deleted_at < before;
  DELETE FROM project_money WHERE deleted_at < before;
  DELETE FROM locker_files f WHERE f.deleted_at < before OR EXISTS (SELECT 1 FROM projects p WHERE p.id = f.project_id AND p.deleted_at < before);
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON locker_files, locker_doors, locker_looks FROM anon, authenticated;
    REVOKE EXECUTE ON FUNCTION locker_door_guard(), locker_look_mark(), locker_is_open(uuid), locker_kinds(uuid[]), locker_people(uuid[]), locker_projects(uuid[]), locker_card(uuid), locker_watchers(uuid) FROM anon, authenticated;
  END IF;
END
$$;
