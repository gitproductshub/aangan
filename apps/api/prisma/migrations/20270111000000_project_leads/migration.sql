-- Customers of a builder (P2 "Lead aur sales": inquiry dashboard, lead to a salesperson, site visit and calendar; Phase 6.5). Only added: an enquiry can be
-- about a project too, and two tables: who is interested in which project and who looks after them, and their visits. Runs the same on Supabase and plain PostgreSQL.

-- 1. The enquiry of a customer (Phase 3.7) is about a property or about a project ------------------------------------------------
ALTER TABLE "enquiries" ALTER COLUMN "listing_id" DROP NOT NULL;
ALTER TABLE "enquiries" ADD COLUMN "project_id" UUID;
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_about_check" CHECK (num_nonnulls("listing_id", "project_id") = 1);
CREATE UNIQUE INDEX "enquiries_project_id_from_id_key" ON "enquiries"("project_id", "from_id");

-- 2. One interested person of one project ----------------------------------------------------------------------------------------
-- ASKED = through Aangan (then the row has the id of the enquiry, and name and number come from the account), OWN = written down by the company.
CREATE TABLE "project_leads" (
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "project_id" UUID NOT NULL,
  "enquiry_id" UUID,
  "source" TEXT NOT NULL DEFAULT 'OWN',
  "name_encrypted" TEXT,
  "phone_encrypted" TEXT,
  "search_keys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "customer_key" TEXT,
  "assigned_to" UUID,
  "status" TEXT NOT NULL DEFAULT 'NEW',
  "opened_at" TIMESTAMPTZ(3),
  "note_encrypted" TEXT,
  "added_by" UUID,
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_leads_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "project_leads_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "project_leads_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "project_leads_enquiry_id_fkey" FOREIGN KEY ("enquiry_id") REFERENCES "enquiries"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "project_leads_assigned_to_fkey" FOREIGN KEY ("assigned_to") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "project_leads_added_by_fkey" FOREIGN KEY ("added_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "project_leads_status_check" CHECK ("status" IN ('NEW', 'CONTACTED', 'CLOSED')),
  CONSTRAINT "project_leads_source_check" CHECK (("source" = 'ASKED' AND "enquiry_id" IS NOT NULL) OR ("source" = 'OWN' AND "enquiry_id" IS NULL AND "name_encrypted" IS NOT NULL))
);
CREATE UNIQUE INDEX "project_leads_enquiry_id_key" ON "project_leads"("enquiry_id");
CREATE INDEX "project_leads_company_id_id_idx" ON "project_leads"("company_id", "id");
CREATE INDEX "project_leads_project_id_customer_key_idx" ON "project_leads"("project_id", "customer_key");
CREATE INDEX "project_leads_assigned_to_id_idx" ON "project_leads"("assigned_to", "id");
CREATE INDEX "project_leads_added_by_idx" ON "project_leads"("added_by");
CREATE INDEX "project_leads_search_keys_idx" ON "project_leads" USING GIN ("search_keys");

-- 3. Their visits at the site. Of an enquiry the two agree on the time there; the calendar of the company reads them here -----------
CREATE TABLE "project_visits" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "lead_id" UUID NOT NULL,
  "at" TIMESTAMPTZ(3) NOT NULL,
  "state" TEXT NOT NULL,
  "by" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_visits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "project_visits_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "project_leads"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "project_visits_state_check" CHECK ("state" IN ('ASKED', 'AGREED', 'OFF')),
  CONSTRAINT "project_visits_by_check" CHECK ("by" IN ('CUSTOMER', 'COMPANY'))
);
CREATE INDEX "project_visits_lead_id_created_at_idx" ON "project_visits"("lead_id", "created_at");
CREATE INDEX "project_visits_at_idx" ON "project_visits"("at");

-- 4. Which customer a unit was booked for -----------------------------------------------------------------------------------------
ALTER TABLE "project_units" ADD COLUMN "lead_id" UUID;
ALTER TABLE "project_units" ADD CONSTRAINT "project_units_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "project_leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "project_units_lead_id_idx" ON "project_units"("lead_id");

CREATE OR REPLACE FUNCTION project_units_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  own CONSTANT text[] := ARRAY['status', 'booked_at', 'sold_at', 'changed_by', 'updated_at', 'is_test', 'lead_id'];
BEGIN
  NEW.is_test := COALESCE((SELECT p.is_test FROM projects p WHERE p.id = NEW.project_id), false);
  -- Free again = for nobody. A customer of another project (or company) never stands on a unit.
  IF NEW.status = 'AVAILABLE' THEN
    NEW.lead_id := NULL;
  ELSIF NEW.lead_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM project_leads l WHERE l.id = NEW.lead_id AND l.project_id = NEW.project_id) THEN
    RAISE EXCEPTION 'this customer asked about another project' USING ERRCODE = 'check_violation';
  END IF;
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

-- 5. Who belongs to the company of the one who asks, by name: its owner and a manager read all, everybody else only himself ------------
CREATE FUNCTION app_company_names() RETURNS TABLE (id uuid, name text, role text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT * FROM (
      SELECT u.id, u.full_name::text, 'OWNER'::text FROM companies c JOIN users u ON u.id = c.owner_id WHERE c.id = app_company_id()
      UNION ALL
      SELECT u.id, m.name, m.role FROM company_members m JOIN users u ON u.id = m.user_id WHERE m.company_id = app_company_id() AND m.left_at IS NULL AND u.status = 'ACTIVE'
    ) AS p(id, name, role)
    WHERE app_company_role() IN ('OWNER', 'MANAGER') OR p.id = app_user_id()
  $$;

-- 6. The rules of a lead, whatever the app writes --------------------------------------------------------------------------------------
CREATE FUNCTION project_leads_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  p record;
BEGIN
  SELECT company_id, is_test INTO p FROM projects WHERE id = NEW.project_id;
  -- Always the company of the project: when that one goes to another account of the same builder, they go along.
  NEW.company_id := p.company_id;
  NEW.is_test := p.is_test;
  IF TG_OP = 'UPDATE' AND (NEW.project_id <> OLD.project_id OR NEW.enquiry_id IS DISTINCT FROM OLD.enquiry_id OR NEW.source <> OLD.source) THEN
    RAISE EXCEPTION 'a lead stays with its project' USING ERRCODE = 'check_violation';
  END IF;
  IF app_is_system() OR app_role() = 'SUPER_ADMIN' THEN
    RETURN NEW;
  END IF;
  IF NEW.assigned_to IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to) AND NOT EXISTS (
    SELECT 1 FROM companies c WHERE c.id = NEW.company_id AND c.owner_id = NEW.assigned_to
    UNION ALL
    SELECT 1 FROM company_members m WHERE m.company_id = NEW.company_id AND m.user_id = NEW.assigned_to AND m.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'a lead goes only to somebody of the company' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.assigned_to IS DISTINCT FROM OLD.assigned_to AND app_company_role() = 'SALES' THEN
    RAISE EXCEPTION 'only the owner and a manager give a lead' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER project_leads_guard BEFORE INSERT OR UPDATE ON project_leads FOR EACH ROW EXECUTE FUNCTION project_leads_guard();

-- Owner and manager: all leads of the company. Sales: only the ones given to him (P2 "sirf apni assigned lead").
GRANT SELECT, INSERT, UPDATE ON project_leads, project_visits TO aangan_app;
ALTER TABLE project_leads ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY project_leads_read ON project_leads FOR SELECT TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (company_id = (SELECT app_company_id()) AND ((SELECT app_company_role()) IN ('OWNER', 'MANAGER') OR assigned_to = (SELECT app_user_id()))));
CREATE POLICY project_leads_insert ON project_leads FOR INSERT TO aangan_app
  WITH CHECK (app_is_system() OR (source = 'OWN' AND company_id = (SELECT app_company_id()) AND ((SELECT app_company_role()) IN ('OWNER', 'MANAGER') OR assigned_to = (SELECT app_user_id()))));
CREATE POLICY project_leads_update ON project_leads FOR UPDATE TO aangan_app
  USING (app_is_system() OR (company_id = (SELECT app_company_id()) AND ((SELECT app_company_role()) IN ('OWNER', 'MANAGER') OR assigned_to = (SELECT app_user_id()))))
  WITH CHECK (app_is_system() OR (company_id = (SELECT app_company_id()) AND ((SELECT app_company_role()) IN ('OWNER', 'MANAGER') OR assigned_to = (SELECT app_user_id()))));
CREATE POLICY project_leads_test_apart ON project_leads AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));

ALTER TABLE project_visits ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY project_visits_read ON project_visits FOR SELECT TO aangan_app USING (app_is_system() OR EXISTS (SELECT 1 FROM project_leads l WHERE l.id = lead_id));
-- Of an enquiry only the enquiry writes them (section 7): the customer has to agree.
CREATE POLICY project_visits_insert ON project_visits FOR INSERT TO aangan_app WITH CHECK (app_is_system() OR EXISTS (SELECT 1 FROM project_leads l WHERE l.id = lead_id AND l.enquiry_id IS NULL));
CREATE POLICY project_visits_update ON project_visits FOR UPDATE TO aangan_app
  USING (app_is_system() OR EXISTS (SELECT 1 FROM project_leads l WHERE l.id = lead_id AND l.enquiry_id IS NULL)) WITH CHECK (app_is_system() OR EXISTS (SELECT 1 FROM project_leads l WHERE l.id = lead_id AND l.enquiry_id IS NULL));

-- 7. An enquiry about a project: who it goes to, the lead of it, and its visit ----------------------------------------------------------
CREATE OR REPLACE FUNCTION enquiries_people() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  l record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.project_id IS NOT NULL THEN
      SELECT p.is_test, c.owner_id INTO l FROM projects p JOIN companies c ON c.id = p.company_id JOIN users u ON u.id = c.owner_id
        WHERE p.id = NEW.project_id AND p.deleted_at IS NULL AND p.status = 'LIVE' AND u.status IN ('ACTIVE', 'DEMO');
    ELSE
      SELECT is_test, listing_contact(NEW.listing_id) AS owner_id INTO l FROM listings WHERE id = NEW.listing_id AND deleted_at IS NULL AND status = 'LIVE' AND NOT owner_away;
    END IF;
    IF NOT FOUND OR l.is_test IS DISTINCT FROM (SELECT u.is_test FROM users u WHERE u.id = NEW.from_id) THEN
      RAISE EXCEPTION 'this property takes no enquiry' USING ERRCODE = 'check_violation';
    END IF;
    NEW.to_id := l.owner_id;
    NEW.is_test := l.is_test;
  ELSIF NEW.listing_id IS DISTINCT FROM OLD.listing_id OR NEW.project_id IS DISTINCT FROM OLD.project_id OR NEW.is_test <> OLD.is_test
    OR ((NEW.from_id <> OLD.from_id OR NEW.to_id <> OLD.to_id) AND COALESCE(current_setting('app.role', true), '') <> 'SUPER_ADMIN' AND NOT app_is_system()) THEN
    RAISE EXCEPTION 'the people of an enquiry stay' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION enquiries_lead() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO project_leads (id, company_id, project_id, enquiry_id, source, created_at) SELECT NEW.id, p.company_id, p.id, NEW.id, 'ASKED', NEW.created_at FROM projects p WHERE p.id = NEW.project_id;
  END IF;
  IF NEW.visit_at IS NULL OR (TG_OP = 'UPDATE' AND NEW.visit_at IS NOT DISTINCT FROM OLD.visit_at AND NEW.visit_state IS NOT DISTINCT FROM OLD.visit_state AND NEW.visit_by IS NOT DISTINCT FROM OLD.visit_by) THEN
    RETURN NULL;
  END IF;
  -- One that took place stays in the calendar; any other one gives way to the new time.
  UPDATE project_visits v SET at = NEW.visit_at, state = NEW.visit_state, by = CASE NEW.visit_by WHEN 'FROM' THEN 'CUSTOMER' ELSE 'COMPANY' END, updated_at = now()
    WHERE v.id = (SELECT x.id FROM project_visits x WHERE x.lead_id = NEW.id ORDER BY x.created_at DESC, x.id LIMIT 1) AND NOT (v.state = 'AGREED' AND v.at < now());
  IF NOT FOUND AND NEW.visit_state <> 'OFF' THEN
    INSERT INTO project_visits (lead_id, at, state, by) VALUES (NEW.id, NEW.visit_at, NEW.visit_state, CASE NEW.visit_by WHEN 'FROM' THEN 'CUSTOMER' ELSE 'COMPANY' END);
  END IF;
  -- He wants to come and see it: closed before, open again.
  IF NEW.visit_state = 'ASKED' AND NEW.visit_by = 'FROM' THEN
    UPDATE project_leads SET status = 'NEW', opened_at = NULL, updated_at = now() WHERE id = NEW.id AND status = 'CLOSED';
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER enquiries_lead AFTER INSERT OR UPDATE ON enquiries FOR EACH ROW WHEN (NEW.project_id IS NOT NULL) EXECUTE FUNCTION enquiries_lead();

-- The company reads and answers the enquiry of a lead that it (or this one of Sales) has.
CREATE POLICY enquiries_company_read ON enquiries FOR SELECT TO aangan_app USING (project_id IS NOT NULL AND (SELECT app_company_id()) IS NOT NULL AND id IN (SELECT l.enquiry_id FROM project_leads l));
CREATE POLICY enquiries_company_update ON enquiries FOR UPDATE TO aangan_app
  USING (project_id IS NOT NULL AND (SELECT app_company_id()) IS NOT NULL AND id IN (SELECT l.enquiry_id FROM project_leads l))
  WITH CHECK (project_id IS NOT NULL AND (SELECT app_company_id()) IS NOT NULL AND id IN (SELECT l.enquiry_id FROM project_leads l));

-- Written by the one who asks, right after the enquiry: how he is found by name and number. Known in this project already = the same salesperson has him.
CREATE FUNCTION lead_keys(enquiry uuid, keys text[], customer text) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = public
  AS $$
  UPDATE project_leads l SET search_keys = keys, customer_key = customer,
    assigned_to = COALESCE(l.assigned_to, (SELECT o.assigned_to FROM project_leads o WHERE o.project_id = l.project_id AND o.customer_key = customer AND o.id <> l.id AND o.assigned_to IS NOT NULL ORDER BY o.id LIMIT 1))
  WHERE l.enquiry_id = enquiry AND EXISTS (SELECT 1 FROM enquiries e WHERE e.id = enquiry AND e.from_id = app_user_id())
$$;
-- Is this customer in the list of this project already? Also for Sales, who does not see the ones of others: only yes or no.
CREATE FUNCTION lead_there(project uuid, customer text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT EXISTS (SELECT 1 FROM project_leads l WHERE l.project_id = project AND l.customer_key = customer AND l.company_id = app_company_id()) $$;
-- Name and (sealed) number of who asked through Aangan: only for who has the lead.
CREATE FUNCTION lead_people(ids uuid[]) RETURNS TABLE (id uuid, name text, phone_encrypted text, away boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT l.id, u.full_name::text, CASE WHEN u.status IN ('ACTIVE', 'DEMO') THEN u.phone_encrypted::text END, u.status NOT IN ('ACTIVE', 'DEMO')
  FROM project_leads l JOIN enquiries e ON e.id = l.enquiry_id JOIN users u ON u.id = e.from_id
  WHERE l.id = ANY(ids) AND l.company_id = app_company_id() AND (app_company_role() IN ('OWNER', 'MANAGER') OR l.assigned_to = app_user_id())
$$;
-- Whose open screens hear of a lead: owner, managers and who has it.
CREATE FUNCTION lead_watchers(lead uuid) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT c.owner_id FROM project_leads l JOIN companies c ON c.id = l.company_id WHERE l.id = lead
  UNION SELECT m.user_id FROM project_leads l JOIN company_members m ON m.company_id = l.company_id WHERE l.id = lead AND m.user_id IS NOT NULL AND m.left_at IS NULL AND m.role = 'MANAGER'
  UNION SELECT l.assigned_to FROM project_leads l WHERE l.id = lead AND l.assigned_to IS NOT NULL
$$;

-- The customer: the company, and whom he talks to there: who has his lead, else the owner.
DROP FUNCTION enquiry_people(uuid[]);
CREATE FUNCTION enquiry_people(ids uuid[]) RETURNS TABLE (id uuid, name text, phone_encrypted text, away boolean, auto_reply text, broker boolean, contact text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT e.id, u.full_name::text, CASE WHEN u.status IN ('ACTIVE', 'DEMO') THEN u.phone_encrypted::text END, u.status NOT IN ('ACTIVE', 'DEMO'),
    CASE WHEN e.from_id = app_user_id() AND u.status IN ('ACTIVE', 'DEMO') THEN u.auto_reply END, u.role = 'BROKER', NULL::text
  FROM enquiries e JOIN users u ON u.id = CASE WHEN e.from_id = app_user_id() THEN e.to_id ELSE e.from_id END
  WHERE e.id = ANY(ids) AND e.listing_id IS NOT NULL AND app_user_id() IN (e.from_id, e.to_id)
  UNION ALL
  SELECT e.id, c.name, CASE WHEN o.status IN ('ACTIVE', 'DEMO') THEN COALESCE(s.phone_encrypted, o.phone_encrypted)::text END, o.status NOT IN ('ACTIVE', 'DEMO'),
    CASE WHEN o.status IN ('ACTIVE', 'DEMO') THEN o.auto_reply END, false, CASE WHEN o.status IN ('ACTIVE', 'DEMO') THEN COALESCE(s.full_name, o.full_name)::text END
  FROM enquiries e JOIN project_leads l ON l.enquiry_id = e.id JOIN companies c ON c.id = l.company_id JOIN users o ON o.id = c.owner_id
    LEFT JOIN users s ON s.id = l.assigned_to AND s.status = 'ACTIVE' AND s.phone_encrypted IS NOT NULL
  WHERE e.id = ANY(ids) AND e.from_id = app_user_id()
$$;
-- The project he asked about, as long as it is up: only its card, for the two sides of the enquiry.
CREATE FUNCTION enquiry_projects(ids uuid[]) RETURNS TABLE (enquiry uuid, id uuid, name text, area_text text, area jsonb, city jsonb, cover uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT e.id, p.id, p.name, p.area_text, CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('en', a.name_en, 'hi', a.name_hi, 'gu', a.name_gu) END,
    CASE WHEN t.id IS NOT NULL THEN jsonb_build_object('en', t.name_en, 'hi', t.name_hi, 'gu', t.name_gu) END,
    (SELECT f.id FROM project_files f WHERE f.project_id = p.id AND f.kind = 'PHOTO' AND f.deleted_at IS NULL ORDER BY f.position LIMIT 1)
  FROM enquiries e JOIN projects p ON p.id = e.project_id LEFT JOIN list_entries a ON a.id = p.area_id LEFT JOIN list_entries t ON t.id = p.city_id
  WHERE e.id = ANY(ids) AND app_user_id() IN (e.from_id, e.to_id) AND p.status = 'LIVE' AND p.deleted_at IS NULL
$$;

-- 8. Out of the team: his leads stay with the company and wait to be given again (P2 Team) -----------------------------------------------
CREATE FUNCTION company_members_left() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  UPDATE project_leads SET assigned_to = NULL, updated_at = now() WHERE assigned_to = NEW.user_id AND company_id = NEW.company_id;
  RETURN NULL;
END
$$;
CREATE TRIGGER company_members_left AFTER UPDATE ON company_members FOR EACH ROW WHEN (OLD.left_at IS NULL AND NEW.left_at IS NOT NULL AND NEW.user_id IS NOT NULL) EXECUTE FUNCTION company_members_left();

-- A project goes to another account of the same builder (a merge by Super Admin): its leads and enquiries go along.
CREATE FUNCTION projects_moved() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  UPDATE project_leads SET company_id = NEW.company_id, updated_at = now(),
    assigned_to = CASE WHEN assigned_to = (SELECT owner_id FROM companies WHERE id = OLD.company_id) THEN (SELECT owner_id FROM companies WHERE id = NEW.company_id) ELSE assigned_to END
    WHERE project_id = NEW.id;
  UPDATE enquiries SET to_id = (SELECT owner_id FROM companies WHERE id = NEW.company_id) WHERE project_id = NEW.id;
  RETURN NULL;
END
$$;
CREATE TRIGGER projects_moved AFTER UPDATE ON projects FOR EACH ROW WHEN (OLD.company_id IS DISTINCT FROM NEW.company_id) EXECUTE FUNCTION projects_moved();

REVOKE EXECUTE ON FUNCTION app_company_names(), project_leads_guard(), enquiries_lead(), lead_keys(uuid, text[], text), lead_there(uuid, text), lead_people(uuid[]), lead_watchers(uuid), enquiry_people(uuid[]), enquiry_projects(uuid[]), company_members_left(), projects_moved() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_company_names(), lead_keys(uuid, text[], text), lead_there(uuid, text), lead_people(uuid[]), lead_watchers(uuid), enquiry_people(uuid[]), enquiry_projects(uuid[]) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON project_leads, project_visits FROM anon, authenticated;
    REVOKE ALL ON FUNCTION app_company_names(), project_leads_guard(), enquiries_lead(), lead_keys(uuid, text[], text), lead_there(uuid, text), lead_people(uuid[]), lead_watchers(uuid), enquiry_people(uuid[]), enquiry_projects(uuid[]), company_members_left(), projects_moved() FROM anon, authenticated;
  END IF;
END
$$;
