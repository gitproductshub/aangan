-- How far a developer's project is, for everybody (P3 "Project progress update"), and the money of a project, for nobody but him (P3 "Project financial
-- overview"; Phase 7.5). Only added. Runs the same on Supabase and plain PostgreSQL.

-- One line a day: writing it again on the same day corrects it.
CREATE TABLE "project_progress" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "percent" INTEGER NOT NULL,
    "works" JSONB NOT NULL DEFAULT '{}',
    "is_test" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "project_progress_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "project_progress_percent_check" CHECK ("percent" BETWEEN 0 AND 100)
);
CREATE UNIQUE INDEX "project_progress_project_id_day_key" ON "project_progress"("project_id", "day");
ALTER TABLE "project_progress" ADD CONSTRAINT "project_progress_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- PLAN = what the whole project may cost (one line of a project), OUT = paid, IN = came in. What, how much and the note stand encrypted.
CREATE TABLE "project_money" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "way" TEXT NOT NULL,
    "details_encrypted" TEXT NOT NULL,
    "is_test" BOOLEAN NOT NULL DEFAULT false,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "project_money_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "project_money_way_check" CHECK ("way" IN ('PLAN', 'OUT', 'IN'))
);
CREATE INDEX "project_money_project_id_way_id_idx" ON "project_money"("project_id", "way", "id");
CREATE UNIQUE INDEX "project_money_one_plan" ON "project_money"("project_id") WHERE "way" = 'PLAN';
CREATE INDEX "project_money_deleted_at_idx" ON "project_money"("deleted_at") WHERE "deleted_at" IS NOT NULL;
ALTER TABLE "project_money" ADD CONSTRAINT "project_money_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Both only at the project of a developer, and they stay there.
CREATE FUNCTION developer_project_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  SELECT p.is_test INTO NEW.is_test FROM projects p WHERE p.id = NEW.project_id AND p.type IS NOT NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'only the project of a developer' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.project_id <> OLD.project_id THEN
    RAISE EXCEPTION 'it stays with its project' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
REVOKE EXECUTE ON FUNCTION developer_project_guard() FROM PUBLIC;
CREATE TRIGGER project_progress_guard BEFORE INSERT OR UPDATE ON project_progress FOR EACH ROW EXECUTE FUNCTION developer_project_guard();
CREATE TRIGGER project_money_guard BEFORE INSERT OR UPDATE ON project_money FOR EACH ROW EXECUTE FUNCTION developer_project_guard();

GRANT SELECT, INSERT, UPDATE ON project_progress, project_money TO aangan_app;
ALTER TABLE project_progress ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
-- Whoever sees the project sees how far it is.
CREATE POLICY project_progress_read ON project_progress FOR SELECT TO aangan_app
  USING (app_is_system() OR EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id));
CREATE POLICY project_progress_insert ON project_progress FOR INSERT TO aangan_app
  WITH CHECK ((SELECT app_role()) = 'DEVELOPER' AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.company_id = (SELECT app_company_id())));
CREATE POLICY project_progress_update ON project_progress FOR UPDATE TO aangan_app
  USING ((SELECT app_role()) = 'DEVELOPER' AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.company_id = (SELECT app_company_id())))
  WITH CHECK ((SELECT app_role()) = 'DEVELOPER' AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.company_id = (SELECT app_company_id())));
CREATE POLICY project_progress_test_apart ON project_progress AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_tests() OR is_test = (SELECT app_is_test()));

-- The money: only its developer; Super Admin may look. The server's own actor gets nothing, so no list, report or website can ever show it by mistake.
ALTER TABLE project_money ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY project_money_read ON project_money FOR SELECT TO aangan_app
  USING ((SELECT app_role()) = 'SUPER_ADMIN' OR ((SELECT app_role()) = 'DEVELOPER' AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.company_id = (SELECT app_company_id()))));
CREATE POLICY project_money_insert ON project_money FOR INSERT TO aangan_app
  WITH CHECK ((SELECT app_role()) = 'DEVELOPER' AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.company_id = (SELECT app_company_id())));
CREATE POLICY project_money_update ON project_money FOR UPDATE TO aangan_app
  USING ((SELECT app_role()) = 'DEVELOPER' AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.company_id = (SELECT app_company_id())))
  WITH CHECK ((SELECT app_role()) = 'DEVELOPER' AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.company_id = (SELECT app_company_id())));
CREATE POLICY project_money_test_apart ON project_money AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_tests() OR is_test = (SELECT app_is_test()));

-- What was deleted leaves the database when "Undo" is over.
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
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON project_progress, project_money FROM anon, authenticated;
    REVOKE EXECUTE ON FUNCTION developer_project_guard() FROM anon, authenticated;
  END IF;
END
$$;
