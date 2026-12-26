-- The units of a project with price and state, and its payment plan (P2 "Project"; Phase 6.3). Only added: one table, one column.
-- Runs the same on Supabase and plain PostgreSQL.

ALTER TABLE "projects" ADD COLUMN "payment_plan" JSONB NOT NULL DEFAULT '[]';

CREATE TABLE "project_units" (
  "id" UUID NOT NULL,
  "project_id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "bhk" INTEGER,
  "area" INTEGER,
  "price" BIGINT,
  "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
  "booked_at" TIMESTAMPTZ(3),
  "sold_at" TIMESTAMPTZ(3),
  "changed_by" UUID,
  "deleted_at" TIMESTAMPTZ(3),
  "undo_until" TIMESTAMPTZ(3),
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_units_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "project_units_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "project_units_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "project_units_kind_check" CHECK ("kind" IN ('FLAT', 'BUNGALOW', 'SHOP', 'OFFICE')),
  CONSTRAINT "project_units_status_check" CHECK ("status" IN ('AVAILABLE', 'BOOKED', 'SOLD')),
  CONSTRAINT "project_units_price_check" CHECK ("price" > 0),
  CONSTRAINT "project_units_area_check" CHECK ("area" > 0)
);
-- A number is there once in its project.
CREATE UNIQUE INDEX "project_units_name_idx" ON "project_units"("project_id", lower("name")) WHERE "deleted_at" IS NULL;
CREATE INDEX "project_units_project_id_id_idx" ON "project_units"("project_id", "id") WHERE "deleted_at" IS NULL;

-- A unit is booked and sold once. Whoever comes second (also in the same moment) finds it taken: free -> booked -> sold, or back to
-- free; never booked twice. While it is booked or sold it is not taken away, and what was sold stays as it was sold.
CREATE FUNCTION project_units_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  own CONSTANT text[] := ARRAY['status', 'booked_at', 'sold_at', 'changed_by', 'updated_at', 'is_test'];
BEGIN
  NEW.is_test := COALESCE((SELECT p.is_test FROM projects p WHERE p.id = NEW.project_id), false);
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'AVAILABLE' AND NOT app_is_system() THEN
      RAISE EXCEPTION 'a new unit is free' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.project_id <> OLD.project_id THEN
    RAISE EXCEPTION 'a unit stays in its project' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status = OLD.status AND (NEW.booked_at IS DISTINCT FROM OLD.booked_at OR NEW.sold_at IS DISTINCT FROM OLD.sold_at) THEN
    RAISE EXCEPTION 'this unit is taken already' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status = 'SOLD' AND NEW.status = 'BOOKED' THEN
    RAISE EXCEPTION 'a sold unit is not booked' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status <> 'AVAILABLE' AND NEW.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'a booked or sold unit stays' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status = 'SOLD' AND to_jsonb(NEW) - own IS DISTINCT FROM to_jsonb(OLD) - own THEN
    RAISE EXCEPTION 'a sold unit is not changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER project_units_guard BEFORE INSERT OR UPDATE ON project_units FOR EACH ROW EXECUTE FUNCTION project_units_guard();
REVOKE EXECUTE ON FUNCTION project_units_guard() FROM PUBLIC;

GRANT SELECT, INSERT, UPDATE ON project_units TO aangan_app;
ALTER TABLE project_units ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY project_units_read ON project_units FOR SELECT TO aangan_app
  USING (app_is_system() OR EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id));
CREATE POLICY project_units_insert ON project_units FOR INSERT TO aangan_app
  WITH CHECK (app_is_system() OR ((SELECT app_company_role()) IN ('OWNER', 'MANAGER') AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.company_id = (SELECT app_company_id()))));
CREATE POLICY project_units_update ON project_units FOR UPDATE TO aangan_app
  USING (app_is_system() OR ((SELECT app_company_role()) IN ('OWNER', 'MANAGER') AND EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.company_id = (SELECT app_company_id()))))
  WITH CHECK (app_is_system() OR EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.company_id = (SELECT app_company_id())));
CREATE POLICY project_units_test_apart ON project_units AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));

-- The payment plan is information like the prices: it changes while the project is up, without a new check.
CREATE OR REPLACE FUNCTION projects_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  own CONSTANT text[] := ARRAY['status', 'step', 'sent_at', 'approved_at', 'reject_reason', 'deleted_at', 'undo_until', 'updated_at', 'is_test', 'payment_plan'];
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

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON project_units FROM anon, authenticated;
    REVOKE ALL ON FUNCTION project_units_guard() FROM anon, authenticated;
  END IF;
END
$$;
