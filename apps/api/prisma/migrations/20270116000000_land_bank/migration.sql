-- The land bank of a developer (P3 Company "Land bank", survey number and area, NA / TP / RERA, development permission; Phase 7.2).
-- All that he writes stands encrypted in one piece, and the database gives the rows only to him and, to look at, to Super Admin.
CREATE TABLE "lands" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "details_encrypted" TEXT NOT NULL,
    "search_keys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "is_test" BOOLEAN NOT NULL DEFAULT false,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "lands_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "lands_company_id_id_idx" ON "lands"("company_id", "id");
CREATE INDEX "lands_search_keys_idx" ON "lands" USING GIN ("search_keys");
CREATE INDEX "lands_deleted_at_idx" ON "lands"("deleted_at") WHERE "deleted_at" IS NOT NULL;
ALTER TABLE "lands" ADD CONSTRAINT "lands_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Two accounts of one developer become one (Super Admin, Phase 2.2): the land goes to the company that stays. Nothing else of it is ever changed by anybody but him.
CREATE FUNCTION lands_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  NEW.is_test := COALESCE((SELECT c.is_test FROM companies c WHERE c.id = NEW.company_id), false);
  IF TG_OP = 'UPDATE' THEN
    IF NEW.is_test <> OLD.is_test OR (NEW.company_id <> OLD.company_id AND app_role() IS DISTINCT FROM 'SUPER_ADMIN') THEN
      RAISE EXCEPTION 'land stays with its company' USING ERRCODE = 'check_violation';
    END IF;
    IF app_role() = 'SUPER_ADMIN' AND (NEW.details_encrypted, NEW.search_keys, NEW.deleted_at) IS DISTINCT FROM (OLD.details_encrypted, OLD.search_keys, OLD.deleted_at) THEN
      RAISE EXCEPTION 'only the developer changes his land' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
REVOKE EXECUTE ON FUNCTION lands_guard() FROM PUBLIC;
CREATE TRIGGER lands_guard BEFORE INSERT OR UPDATE ON lands FOR EACH ROW EXECUTE FUNCTION lands_guard();

GRANT SELECT, INSERT, UPDATE ON lands TO aangan_app;
ALTER TABLE lands ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY lands_read ON lands FOR SELECT TO aangan_app
  USING ((SELECT app_role()) = 'SUPER_ADMIN' OR ((SELECT app_role()) = 'DEVELOPER' AND company_id = (SELECT app_company_id())));
CREATE POLICY lands_insert ON lands FOR INSERT TO aangan_app
  WITH CHECK ((SELECT app_role()) = 'DEVELOPER' AND company_id = (SELECT app_company_id()));
CREATE POLICY lands_update ON lands FOR UPDATE TO aangan_app
  USING ((SELECT app_role()) = 'SUPER_ADMIN' OR ((SELECT app_role()) = 'DEVELOPER' AND company_id = (SELECT app_company_id())))
  WITH CHECK ((SELECT app_role()) = 'SUPER_ADMIN' OR ((SELECT app_role()) = 'DEVELOPER' AND company_id = (SELECT app_company_id())));
CREATE POLICY lands_test_apart ON lands AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_tests() OR is_test = (SELECT app_is_test()));

-- What was deleted leaves the database when "Undo" is over, together with what the brokers deleted in their diaries.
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
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON lands FROM anon, authenticated;
    REVOKE EXECUTE ON FUNCTION lands_guard() FROM anon, authenticated;
  END IF;
END
$$;
