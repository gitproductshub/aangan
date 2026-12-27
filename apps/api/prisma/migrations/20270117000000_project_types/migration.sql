-- Projects of a developer (P3 "Project"; Phase 7.3): township, plotting, residential, commercial, with a master plan. And for every project, of a
-- builder too, its own RERA number and its pin on the map (owner, 27/12/2026). Only added: four columns, more allowed words. Runs the same on
-- Supabase and plain PostgreSQL.

ALTER TABLE "projects" ADD COLUMN "type" TEXT, ADD COLUMN "lat" DECIMAL(9,6), ADD COLUMN "lng" DECIMAL(9,6), ADD COLUMN "rera" TEXT;
ALTER TABLE "projects" ADD CONSTRAINT "projects_type_check" CHECK ("type" IN ('TOWNSHIP', 'PLOTTING', 'RESIDENTIAL', 'COMMERCIAL'));
ALTER TABLE "projects" ADD CONSTRAINT "projects_pin_check" CHECK (("lat" IS NULL) = ("lng" IS NULL) AND ("lat" IS NULL OR ("lat" BETWEEN 6 AND 38 AND "lng" BETWEEN 68 AND 98)));

ALTER TABLE "project_files" DROP CONSTRAINT "project_files_kind_check";
ALTER TABLE "project_files" ADD CONSTRAINT "project_files_kind_check" CHECK ("kind" IN ('PHOTO', 'PLAN', 'MASTER', 'DESIGN', 'VIDEO', 'BROCHURE'));
ALTER TABLE "project_units" DROP CONSTRAINT "project_units_kind_check";
ALTER TABLE "project_units" ADD CONSTRAINT "project_units_kind_check" CHECK ("kind" IN ('PLOT', 'FLAT', 'BUNGALOW', 'SHOP', 'OFFICE'));

-- As before, and: the type stands on the project of a developer and only there; RERA number and pin can be filled in while a project is up (it is
-- not checked again for that), but what stands there already is changed only like everything else: as a draft.
CREATE OR REPLACE FUNCTION projects_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  own CONSTANT text[] := ARRAY['status', 'step', 'sent_at', 'approved_at', 'reject_reason', 'deleted_at', 'undo_until', 'updated_at', 'is_test', 'payment_plan']
    || CASE WHEN TG_OP = 'UPDATE' AND OLD.rera IS NULL THEN ARRAY['rera'] ELSE ARRAY[]::text[] END
    || CASE WHEN TG_OP = 'UPDATE' AND OLD.lat IS NULL THEN ARRAY['lat', 'lng'] ELSE ARRAY[]::text[] END;
  whose text;
BEGIN
  SELECT c.is_test, u.role::text INTO NEW.is_test, whose FROM companies c JOIN users u ON u.id = c.owner_id WHERE c.id = NEW.company_id;
  NEW.is_test := COALESCE(NEW.is_test, false);
  IF (whose = 'DEVELOPER') <> (NEW.type IS NOT NULL) THEN
    RAISE EXCEPTION 'only the project of a developer has a type' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND ((NEW.company_id <> OLD.company_id AND NOT (app_is_system() OR app_role() = 'SUPER_ADMIN')) OR NEW.is_test <> OLD.is_test) THEN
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
