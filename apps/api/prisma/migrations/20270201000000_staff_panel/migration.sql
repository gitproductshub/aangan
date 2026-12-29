-- Phase 9.1: the Support / Staff panel. Staff get rights of their own in the database, one by one: a right that is not ticked opens no row,
-- whatever the server asks. What staff never see (the private book of a broker, the land bank, the money of a project, the locker) gets no
-- rule here at all, so it stays shut in the database too.

-- 1. Which rights does the person behind this request have? Only an open staff account with a staff role counts. --------------------------
CREATE FUNCTION app_staff_may(VARIADIC needed text[]) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT app_role() = 'STAFF' AND EXISTS (
      SELECT 1 FROM users u JOIN staff_roles r ON r.id = u.staff_role_id
      WHERE u.id = app_user_id() AND u.role = 'STAFF' AND u.status = 'ACTIVE' AND r.rights && needed
    )
  $$;
-- Names of the people of Aangan ("decided by ..."), without opening their accounts.
CREATE FUNCTION app_team_names(ids uuid[]) RETURNS TABLE (id uuid, name text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT u.id, u.full_name::text FROM users u
    WHERE u.id = ANY(ids) AND u.role IN ('SUPER_ADMIN', 'STAFF') AND (app_is_system() OR app_role() IN ('SUPER_ADMIN', 'STAFF'))
  $$;

-- 2. A row may be changed by staff only in the columns named in the trigger, never anything beside them. ----------------------------------
CREATE FUNCTION staff_columns() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF COALESCE(app_role(), '') = 'STAFF' AND NOT app_is_system() AND (to_jsonb(NEW) - TG_ARGV) IS DISTINCT FROM (to_jsonb(OLD) - TG_ARGV) THEN
    RAISE EXCEPTION 'staff may not change this' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;

-- 3. Members: staff see member accounts (never the team), test staff only test members, real staff only real ones. ------------------------
DROP POLICY users_test_apart ON users;
CREATE POLICY users_test_apart ON users AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR id = app_user_id() OR CASE WHEN app_role() = 'STAFF' THEN is_test = (SELECT app_is_test()) ELSE (NOT is_test OR app_tests()) END)
  WITH CHECK (app_is_system() OR id = app_user_id() OR CASE WHEN app_role() = 'STAFF' THEN is_test = (SELECT app_is_test()) ELSE (NOT is_test OR app_tests()) END);
CREATE POLICY users_staff_read ON users FOR SELECT TO aangan_app
  USING (role IN ('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR') AND (SELECT app_staff_may('members.view', 'members.phone', 'verify.rera', 'verify.vendor')));
CREATE POLICY users_staff_change ON users FOR UPDATE TO aangan_app
  USING (role IN ('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR') AND (SELECT app_staff_may('members.phone')))
  WITH CHECK (role IN ('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR') AND (SELECT app_staff_may('members.phone')));
-- Of somebody else's account staff change only what their right is about.
CREATE FUNCTION users_staff_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  free text[] := ARRAY['updated_at'];
BEGIN
  IF COALESCE(app_role(), '') <> 'STAFF' OR app_is_system() THEN
    RETURN NEW;
  END IF;
  -- His own account: everything of Manage account, never his own rights.
  IF NEW.id = app_user_id() AND NEW.staff_role_id IS NOT DISTINCT FROM OLD.staff_role_id THEN
    RETURN NEW;
  END IF;
  IF app_staff_may('members.phone') THEN
    free := free || ARRAY['phone_hash', 'phone_encrypted', 'phone_verified_at'];
  END IF;
  IF (to_jsonb(NEW) - free) IS DISTINCT FROM (to_jsonb(OLD) - free) THEN
    RAISE EXCEPTION 'staff may not change this' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER users_staff_guard BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION users_staff_guard();

-- 4. Phone number changes -----------------------------------------------------------------------------------------------------------------
CREATE POLICY phone_changes_test_apart ON phone_changes AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR EXISTS (SELECT 1 FROM users u WHERE u.id = user_id))
  WITH CHECK (app_is_system() OR EXISTS (SELECT 1 FROM users u WHERE u.id = user_id));
CREATE POLICY phone_changes_staff_read ON phone_changes FOR SELECT TO aangan_app USING ((SELECT app_staff_may('members.phone')));
CREATE POLICY phone_changes_staff_decide ON phone_changes FOR UPDATE TO aangan_app
  USING ((SELECT app_staff_may('members.phone'))) WITH CHECK ((SELECT app_staff_may('members.phone')) AND decided_by = app_user_id());
CREATE TRIGGER phone_changes_staff BEFORE UPDATE ON phone_changes FOR EACH ROW EXECUTE FUNCTION staff_columns('status', 'reason', 'decided_by', 'decided_at');
-- The old number stays used for the one free demo (V5-21); the row holds only hashes.
CREATE POLICY demo_grants_staff_read ON demo_grants FOR SELECT TO aangan_app USING ((SELECT app_staff_may('members.phone')));
CREATE POLICY demo_grants_staff_add ON demo_grants FOR INSERT TO aangan_app WITH CHECK ((SELECT app_staff_may('members.phone')));

-- 5. The two "Verified" badges: a RERA number and a shop, each with its own right -----------------------------------------------------------
CREATE POLICY rera_numbers_staff_read ON rera_numbers FOR SELECT TO aangan_app
  USING (CASE kind WHEN 'SHOP' THEN (SELECT app_staff_may('verify.vendor')) ELSE (SELECT app_staff_may('verify.rera')) END);
CREATE POLICY rera_numbers_staff_decide ON rera_numbers FOR UPDATE TO aangan_app
  USING (CASE kind WHEN 'SHOP' THEN (SELECT app_staff_may('verify.vendor')) ELSE (SELECT app_staff_may('verify.rera')) END)
  WITH CHECK (CASE kind WHEN 'SHOP' THEN (SELECT app_staff_may('verify.vendor')) ELSE (SELECT app_staff_may('verify.rera')) END);
-- A badge that was taken away comes back as a new line, given by this person.
CREATE POLICY rera_numbers_staff_again ON rera_numbers FOR INSERT TO aangan_app
  WITH CHECK (status = 'VERIFIED' AND decided_by = app_user_id() AND CASE kind WHEN 'SHOP' THEN (SELECT app_staff_may('verify.vendor')) ELSE (SELECT app_staff_may('verify.rera')) END);
CREATE TRIGGER rera_numbers_staff BEFORE UPDATE ON rera_numbers FOR EACH ROW EXECUTE FUNCTION staff_columns('status', 'reason', 'decided_by', 'decided_at');
CREATE OR REPLACE FUNCTION rera_numbers_shop() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.kind <> OLD.kind OR (NEW.kind = 'SHOP' AND (NEW.number <> OLD.number OR NEW.user_id <> OLD.user_id))) THEN
    RAISE EXCEPTION 'what was asked stays' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.kind <> 'SHOP' THEN
    RETURN NEW;
  END IF;
  -- Nobody gives the badge to himself, and it stands only for the shop as it is now. Staff with the right give it too (owner, 29/12/2026).
  IF NEW.status = 'VERIFIED' AND (TG_OP = 'INSERT' OR OLD.status <> 'VERIFIED') AND NOT app_is_system() AND COALESCE(app_role(), '') <> 'SUPER_ADMIN' AND NOT app_staff_may('verify.vendor') THEN
    RAISE EXCEPTION 'only Super Admin or staff with the right gives this badge' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status IN ('WAITING', 'VERIFIED') AND NOT EXISTS (SELECT 1 FROM vendor_shops s WHERE s.user_id = NEW.user_id AND s.name || ', ' || s.address = NEW.number) THEN
    RAISE EXCEPTION 'not the shop as it is now' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE POLICY vendor_shops_staff_read ON vendor_shops FOR SELECT TO aangan_app USING ((SELECT app_staff_may('verify.vendor')));

-- 6. Team Lead gives both badges too (owner, 29/12/2026); other rights of the role stay as they are now ------------------------------------
UPDATE staff_roles SET rights = rights || ARRAY(SELECT x FROM unnest(ARRAY['verify.rera', 'verify.vendor']) x WHERE NOT x = ANY (rights)), updated_at = now() WHERE key = 'lead';

-- 7. Test staff: one person for each role of the PDF, and a second Support Agent (owner's standing permission of 25/12/2026) ---------------
UPDATE users SET full_name = 'Test Support Agent 1', staff_role_id = '01992000-0000-7000-8000-000000000003', updated_at = now() WHERE id = '01992900-0000-7000-8000-000000000006';
INSERT INTO users (id, role, status, full_name, email, email_normalized, city, is_test, staff_role_id, updated_at)
SELECT id::uuid, 'STAFF', 'ACTIVE', name, mail || '@test.aangan.invalid', mail || '@test.aangan.invalid', 'Junagadh', true, role::uuid, now() FROM (VALUES
  ('01992900-0000-7000-8000-000000000061', 'Test Support Agent 2', 'support2', '01992000-0000-7000-8000-000000000003'),
  ('01992900-0000-7000-8000-000000000062', 'Test Team Lead', 'lead', '01992000-0000-7000-8000-000000000002'),
  ('01992900-0000-7000-8000-000000000063', 'Test Verification Officer', 'verification', '01992000-0000-7000-8000-000000000004'),
  ('01992900-0000-7000-8000-000000000064', 'Test Finance Manager', 'finance', '01992000-0000-7000-8000-000000000006'),
  ('01992900-0000-7000-8000-000000000065', 'Test Analyst', 'analyst', '01992000-0000-7000-8000-000000000007')
) AS t(id, name, mail, role);

REVOKE EXECUTE ON FUNCTION app_staff_may(text[]), app_team_names(uuid[]), staff_columns(), users_staff_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_staff_may(text[]), app_team_names(uuid[]) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION app_staff_may(text[]), app_team_names(uuid[]), staff_columns(), users_staff_guard() FROM anon, authenticated;
  END IF;
END
$$;
