-- Projects of a builder's company (P2 "Project"; Phase 6.2): the project itself and its files. Only added: two tables. Runs the same on
-- Supabase and plain PostgreSQL.

CREATE TABLE "projects" (
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "step" TEXT NOT NULL DEFAULT 'base',
  "name" TEXT,
  "kinds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "stage" TEXT,
  "ready_by" TEXT,
  "city_id" UUID,
  "area_id" UUID,
  "area_text" TEXT,
  "address" TEXT,
  "amenities" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "about" TEXT,
  "sent_at" TIMESTAMPTZ(3),
  "approved_at" TIMESTAMPTZ(3),
  "reject_reason" TEXT,
  "deleted_at" TIMESTAMPTZ(3),
  "undo_until" TIMESTAMPTZ(3),
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "projects_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "list_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "projects_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "list_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "projects_status_check" CHECK ("status" IN ('DRAFT', 'WAITING', 'LIVE', 'REJECTED')),
  CONSTRAINT "projects_stage_check" CHECK ("stage" IN ('SOON', 'BUILDING', 'READY')),
  CONSTRAINT "projects_ready_by_check" CHECK ("ready_by" ~ '^\d{4}-(0[1-9]|1[0-2])$')
);
CREATE INDEX "projects_company_id_id_idx" ON "projects"("company_id", "id");
CREATE INDEX "projects_status_id_idx" ON "projects"("status", "id") WHERE "deleted_at" IS NULL;

CREATE TABLE "project_files" (
  "id" UUID NOT NULL,
  "project_id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "name" TEXT,
  "bytes" INTEGER NOT NULL,
  "width" INTEGER,
  "height" INTEGER,
  "seconds" INTEGER,
  "deleted_at" TIMESTAMPTZ(3),
  "in_storage" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_files_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "project_files_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "project_files_kind_check" CHECK ("kind" IN ('PHOTO', 'PLAN', 'DESIGN', 'VIDEO', 'BROCHURE'))
);
CREATE INDEX "project_files_project_id_kind_position_idx" ON "project_files"("project_id", "kind", "position");
CREATE INDEX "project_files_gone_idx" ON "project_files"("deleted_at") WHERE "in_storage" AND "deleted_at" IS NOT NULL;

-- The company of the one who asks, and what he is in it. Now only its owner; the team comes with Phase 6.4 into these two functions.
CREATE FUNCTION app_company_id() RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT c.id FROM companies c WHERE c.owner_id = app_user_id() $$;
CREATE FUNCTION app_company_role() RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT 'OWNER' FROM companies c WHERE c.owner_id = app_user_id() $$;
REVOKE EXECUTE ON FUNCTION app_company_id(), app_company_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_company_id(), app_company_role() TO aangan_app;

-- Marked like its company; never moved to another one. Only Aangan puts it up or refuses it, and what was sent is not changed any more:
-- a change makes it a draft again.
CREATE FUNCTION projects_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  own CONSTANT text[] := ARRAY['status', 'step', 'sent_at', 'approved_at', 'reject_reason', 'deleted_at', 'undo_until', 'updated_at', 'is_test'];
BEGIN
  NEW.is_test := COALESCE((SELECT c.is_test FROM companies c WHERE c.id = NEW.company_id), false);
  IF TG_OP = 'UPDATE' AND (NEW.company_id <> OLD.company_id OR NEW.is_test <> OLD.is_test) THEN
    RAISE EXCEPTION 'a project stays with its company' USING ERRCODE = 'check_violation';
  END IF;
  IF app_is_system() OR app_role() = 'SUPER_ADMIN' THEN
    RETURN NEW;
  END IF;
  IF NEW.status IN ('LIVE', 'REJECTED') AND (TG_OP = 'INSERT' OR NEW.status <> OLD.status) THEN
    RAISE EXCEPTION 'only Aangan decides about a project' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status <> 'DRAFT' AND NEW.status <> 'DRAFT' AND to_jsonb(NEW) - own IS DISTINCT FROM to_jsonb(OLD) - own THEN
    RAISE EXCEPTION 'a project that was sent is not changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER projects_guard BEFORE INSERT OR UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION projects_guard();
REVOKE EXECUTE ON FUNCTION projects_guard() FROM PUBLIC;

GRANT SELECT, INSERT, UPDATE ON projects, project_files TO aangan_app;
ALTER TABLE projects ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY projects_read ON projects FOR SELECT TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR company_id = (SELECT app_company_id()));
CREATE POLICY projects_insert ON projects FOR INSERT TO aangan_app
  WITH CHECK (app_is_system() OR (company_id = (SELECT app_company_id()) AND (SELECT app_company_role()) IN ('OWNER', 'MANAGER')));
CREATE POLICY projects_update ON projects FOR UPDATE TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (company_id = (SELECT app_company_id()) AND (SELECT app_company_role()) IN ('OWNER', 'MANAGER')))
  WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (company_id = (SELECT app_company_id()) AND (SELECT app_company_role()) IN ('OWNER', 'MANAGER')));
CREATE POLICY projects_test_apart ON projects AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));

-- Files: whoever sees the project sees them; written only by its company, while it is a draft.
ALTER TABLE project_files ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY project_files_read ON project_files FOR SELECT TO aangan_app
  USING (app_is_system() OR EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id));
CREATE POLICY project_files_insert ON project_files FOR INSERT TO aangan_app
  WITH CHECK (app_is_system() OR ((SELECT app_company_role()) IN ('OWNER', 'MANAGER') AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.status = 'DRAFT' AND p.company_id = (SELECT app_company_id()))));
CREATE POLICY project_files_update ON project_files FOR UPDATE TO aangan_app
  USING (app_is_system() OR ((SELECT app_company_role()) IN ('OWNER', 'MANAGER') AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.status = 'DRAFT' AND p.company_id = (SELECT app_company_id()))))
  WITH CHECK (app_is_system() OR EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.status = 'DRAFT' AND p.company_id = (SELECT app_company_id())));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON projects, project_files FROM anon, authenticated;
    REVOKE ALL ON FUNCTION app_company_id(), app_company_role(), projects_guard() FROM anon, authenticated;
  END IF;
END
$$;
