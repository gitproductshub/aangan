-- Agreements between two members (V4 1-6), "Broker se becho" (V3-5, V4-8) and "Mere liye listing daalo" (P5 Extra); Phase 3.9.
-- Only added: four tables, one number line, rules of who may read what. One index is made wider. Runs the same on Supabase and plain PostgreSQL.

-- 1. The agreement: who, about what, how it stands --------------------------------------------------------------------------------
-- from_id sent it, to_id got it. turn_id = who has to answer the newest version until answer_by; empty = nothing waits.
-- last_no = the newest version, agreed_no = the one that both said yes to. OWNER_BROKER: a customer gives his property to a broker.
-- FOR_OWNER: somebody put a property in for its owner, and the owner says that it is his and right.
-- Expired and over are never stored late: they come from answer_by and valid_until (agreements/agreement-state.ts).
-- number: the next one, given by the database.
CREATE SEQUENCE "agreement_number" AS INTEGER;
CREATE TABLE "agreements" (
  "id" UUID NOT NULL,
  "number" INTEGER NOT NULL DEFAULT 0,
  "kind" TEXT NOT NULL,
  "listing_id" UUID NOT NULL,
  "from_id" UUID NOT NULL,
  "to_id" UUID NOT NULL,
  "from_name" TEXT NOT NULL DEFAULT '',
  "to_name" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "last_no" SMALLINT NOT NULL DEFAULT 1,
  "agreed_no" SMALLINT,
  "turn_id" UUID,
  "answer_by" TIMESTAMPTZ(3),
  "accepted_at" TIMESTAMPTZ(3),
  "valid_until" TIMESTAMPTZ(3),
  "ended_at" TIMESTAMPTZ(3),
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "agreements_pkey" PRIMARY KEY ("id"),
  -- The record stays: a property or an account that has one is never erased from under it.
  CONSTRAINT "agreements_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "agreements_from_id_fkey" FOREIGN KEY ("from_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "agreements_to_id_fkey" FOREIGN KEY ("to_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "agreements_kind_check" CHECK ("kind" IN ('OWNER_BROKER', 'FOR_OWNER')),
  CONSTRAINT "agreements_status_check" CHECK ("status" IN ('PENDING', 'COUNTER', 'ACTIVE', 'REJECTED', 'EXPIRED', 'WITHDRAWN', 'ENDED')),
  CONSTRAINT "agreements_people_check" CHECK ("from_id" <> "to_id" AND ("turn_id" IS NULL OR "turn_id" IN ("from_id", "to_id"))),
  CONSTRAINT "agreements_turn_check" CHECK (("turn_id" IS NULL) = ("answer_by" IS NULL) AND ("status" NOT IN ('PENDING', 'COUNTER') OR "turn_id" IS NOT NULL)),
  CONSTRAINT "agreements_active_check" CHECK ("status" <> 'ACTIVE' OR ("agreed_no" IS NOT NULL AND "accepted_at" IS NOT NULL AND ("kind" = 'FOR_OWNER' OR "valid_until" IS NOT NULL)))
);
CREATE UNIQUE INDEX "agreements_number_key" ON "agreements"("number");
CREATE INDEX "agreements_listing_id_idx" ON "agreements"("listing_id");
CREATE INDEX "agreements_from_id_id_idx" ON "agreements"("from_id", "id");
CREATE INDEX "agreements_to_id_id_idx" ON "agreements"("to_id", "id");
CREATE INDEX "agreements_turn_id_idx" ON "agreements"("turn_id") WHERE "turn_id" IS NOT NULL;
-- One property has one open request or one broker at a time.
CREATE UNIQUE INDEX "agreements_one_open_idx" ON "agreements"("listing_id", "kind") WHERE "status" IN ('PENDING', 'COUNTER') OR ("status" = 'ACTIVE' AND "kind" = 'OWNER_BROKER');

-- 2. Every version of the terms, and everything that was done; both are only added to --------------------------------------------------
CREATE TABLE "agreement_versions" (
  "id" UUID NOT NULL,
  "agreement_id" UUID NOT NULL,
  "no" SMALLINT NOT NULL,
  "by_id" UUID NOT NULL,
  -- Only OWNER_BROKER: percent of the price, or whole rupees.
  "fee_kind" TEXT,
  "fee" DECIMAL(12,2),
  "days" SMALLINT,
  "exclusive" BOOLEAN,
  "words" TEXT,
  -- The property as it was then: names of type and place, size, price. Never the address.
  "property" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "agreement_versions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "agreement_versions_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "agreement_versions_by_id_fkey" FOREIGN KEY ("by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "agreement_versions_fee_check" CHECK (
    ("fee_kind" IS NULL AND "fee" IS NULL AND "days" IS NULL AND "exclusive" IS NULL)
    OR ("fee_kind" IN ('PERCENT', 'AMOUNT') AND "fee" > 0 AND ("fee_kind" = 'AMOUNT' OR "fee" <= 100) AND "days" BETWEEN 1 AND 365 AND "exclusive" IS NOT NULL)
  )
);
CREATE UNIQUE INDEX "agreement_versions_agreement_id_no_key" ON "agreement_versions"("agreement_id", "no");
CREATE INDEX "agreement_versions_by_id_idx" ON "agreement_versions"("by_id");

-- by_id empty = the date did it, or Aangan. terms_at / money_at: when the two boxes were ticked; line = Aangan's words that stood there.
CREATE TABLE "agreement_events" (
  "id" UUID NOT NULL,
  "agreement_id" UUID NOT NULL,
  "no" SMALLINT NOT NULL,
  "by_id" UUID,
  "what" TEXT NOT NULL,
  "terms_at" TIMESTAMPTZ(3),
  "money_at" TIMESTAMPTZ(3),
  "line" TEXT,
  "note" TEXT,
  "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "agreement_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "agreement_events_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "agreement_events_by_id_fkey" FOREIGN KEY ("by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "agreement_events_what_check" CHECK ("what" IN ('SENT', 'COUNTER', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED', 'ENDED')),
  -- Nobody sends or accepts without both ticks and without Aangan's line in front of him.
  CONSTRAINT "agreement_events_ticks_check" CHECK ("what" NOT IN ('SENT', 'COUNTER', 'ACCEPTED') OR ("by_id" IS NOT NULL AND "terms_at" IS NOT NULL AND "money_at" IS NOT NULL AND "line" IS NOT NULL))
);
CREATE INDEX "agreement_events_agreement_id_id_idx" ON "agreement_events"("agreement_id", "id");
CREATE INDEX "agreement_events_by_id_idx" ON "agreement_events"("by_id");

-- 3. "Add a property for me": the owner's link, and who took it ----------------------------------------------------------------------
-- helper_id / listing_id: who opened it, and the draft he writes. agreement_id: it was sent to the owner; closed_at: it is over (done or stopped).
CREATE TABLE "helper_links" (
  "id" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "owner_id" UUID NOT NULL,
  "owner_name" TEXT NOT NULL DEFAULT '',
  "helper_id" UUID,
  "helper_name" TEXT,
  "listing_id" UUID,
  "agreement_id" UUID,
  "until" TIMESTAMPTZ(3) NOT NULL,
  "closed_at" TIMESTAMPTZ(3),
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "helper_links_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "helper_links_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "helper_links_helper_id_fkey" FOREIGN KEY ("helper_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "helper_links_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "helper_links_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "agreements"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "helper_links_people_check" CHECK ("helper_id" IS NULL OR "helper_id" <> "owner_id")
);
CREATE UNIQUE INDEX "helper_links_code_key" ON "helper_links"("code");
CREATE UNIQUE INDEX "helper_links_listing_id_key" ON "helper_links"("listing_id");
CREATE INDEX "helper_links_owner_id_idx" ON "helper_links"("owner_id");
CREATE INDEX "helper_links_helper_id_idx" ON "helper_links"("helper_id");
CREATE INDEX "helper_links_agreement_id_idx" ON "helper_links"("agreement_id");

-- 4. What the database itself watches, whatever the app writes -------------------------------------------------------------------------
CREATE FUNCTION agreements_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  l record;
  a record;
  b record;
  admin boolean := app_is_system() OR COALESCE(app_role(), '') = 'SUPER_ADMIN';
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT owner_id, is_test, status INTO l FROM listings WHERE id = NEW.listing_id AND deleted_at IS NULL AND NOT owner_away;
    SELECT full_name, role, is_test, status INTO a FROM users WHERE id = NEW.from_id;
    SELECT full_name, role, is_test, status INTO b FROM users WHERE id = NEW.to_id;
    IF l.owner_id IS DISTINCT FROM NEW.from_id OR a.is_test <> l.is_test OR b.is_test <> l.is_test OR b.status NOT IN ('ACTIVE', 'DEMO')
      OR (NEW.kind = 'OWNER_BROKER' AND (b.role <> 'BROKER' OR l.status <> 'LIVE'))
      OR (NEW.kind = 'FOR_OWNER' AND (l.status <> 'DRAFT' OR NOT EXISTS (
        SELECT 1 FROM helper_links h WHERE h.listing_id = NEW.listing_id AND h.helper_id = NEW.from_id AND h.owner_id = NEW.to_id AND h.closed_at IS NULL))) THEN
      RAISE EXCEPTION 'no agreement between these two about this property' USING ERRCODE = 'check_violation';
    END IF;
    NEW.number := nextval('agreement_number');
    NEW.from_name := a.full_name;
    NEW.to_name := b.full_name;
    NEW.is_test := l.is_test;
    NEW.status := 'PENDING';
    NEW.last_no := 1;
    NEW.agreed_no := NULL;
    NEW.turn_id := NEW.to_id;
    NEW.accepted_at := NULL;
    NEW.valid_until := NULL;
    NEW.ended_at := NULL;
    RETURN NEW;
  END IF;
  IF (NEW.number, NEW.kind, NEW.listing_id, NEW.from_name, NEW.to_name, NEW.is_test, NEW.created_at) IS DISTINCT FROM (OLD.number, OLD.kind, OLD.listing_id, OLD.from_name, OLD.to_name, OLD.is_test, OLD.created_at)
    OR ((NEW.from_id, NEW.to_id) IS DISTINCT FROM (OLD.from_id, OLD.to_id) AND NOT admin)
    -- What is over stays over (only two accounts of one person are made one).
    OR (OLD.status IN ('REJECTED', 'EXPIRED', 'WITHDRAWN', 'ENDED') AND (NEW.status, NEW.last_no, NEW.agreed_no, NEW.turn_id, NEW.accepted_at, NEW.valid_until, NEW.ended_at) IS DISTINCT FROM (OLD.status, OLD.last_no, OLD.agreed_no, OLD.turn_id, OLD.accepted_at, OLD.valid_until, OLD.ended_at))
    OR (NEW.accepted_at IS DISTINCT FROM OLD.accepted_at AND NEW.agreed_no IS NOT DISTINCT FROM OLD.agreed_no)
    OR (NEW.valid_until IS DISTINCT FROM OLD.valid_until AND NEW.agreed_no IS NOT DISTINCT FROM OLD.agreed_no) THEN
    RAISE EXCEPTION 'the record of an agreement stays' USING ERRCODE = 'check_violation';
  END IF;
  -- Both said yes to the same version: the one wrote it, the other one accepted exactly this one, and it was his turn.
  IF NEW.agreed_no IS DISTINCT FROM OLD.agreed_no OR (NEW.status = 'ACTIVE' AND OLD.status <> 'ACTIVE') THEN
    IF NEW.agreed_no IS DISTINCT FROM OLD.last_no OR NEW.last_no <> OLD.last_no OR OLD.turn_id IS DISTINCT FROM app_user_id() OR OLD.answer_by <= now() OR NOT EXISTS (
      SELECT 1 FROM agreement_versions v JOIN agreement_events e ON e.agreement_id = v.agreement_id AND e.no = v.no AND e.what = 'ACCEPTED' AND e.by_id = app_user_id()
      WHERE v.agreement_id = NEW.id AND v.no = NEW.agreed_no AND v.by_id <> app_user_id()) THEN
      RAISE EXCEPTION 'both have to accept the same version' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER agreements_guard BEFORE INSERT OR UPDATE ON agreements FOR EACH ROW EXECUTE FUNCTION agreements_guard();

CREATE FUNCTION helper_links_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  o record;
BEGIN
  SELECT full_name, is_test INTO o FROM users WHERE id = NEW.owner_id;
  IF TG_OP = 'INSERT' THEN
    NEW.owner_name := o.full_name;
    NEW.is_test := o.is_test;
    NEW.helper_id := NULL;
    NEW.listing_id := NULL;
    NEW.agreement_id := NULL;
  ELSIF (NEW.code, NEW.is_test) IS DISTINCT FROM (OLD.code, OLD.is_test) OR (NEW.helper_id IS NOT NULL AND (SELECT u.is_test FROM users u WHERE u.id = NEW.helper_id) <> NEW.is_test) THEN
    RAISE EXCEPTION 'this link stays as it is' USING ERRCODE = 'check_violation';
  END IF;
  NEW.helper_name := (SELECT u.full_name FROM users u WHERE u.id = NEW.helper_id);
  RETURN NEW;
END
$$;
CREATE TRIGGER helper_links_guard BEFORE INSERT OR UPDATE ON helper_links FOR EACH ROW EXECUTE FUNCTION helper_links_guard();

-- 5. Who may read and write what: the two people and Super Admin; nobody deletes, and versions and events are never changed ------------------
GRANT SELECT, INSERT, UPDATE ON agreements, helper_links TO aangan_app;
GRANT SELECT, INSERT ON agreement_versions, agreement_events TO aangan_app;
ALTER TABLE agreements ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE agreement_versions ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE agreement_events ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE helper_links ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;

CREATE POLICY agreements_read ON agreements FOR SELECT TO aangan_app USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR app_user_id() IN (from_id, to_id));
CREATE POLICY agreements_insert ON agreements FOR INSERT TO aangan_app WITH CHECK (from_id = app_user_id());
CREATE POLICY agreements_update ON agreements FOR UPDATE TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR app_user_id() IN (from_id, to_id)) WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN' OR app_user_id() IN (from_id, to_id));
CREATE POLICY agreements_test_apart ON agreements AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));
-- Whoever reads the agreement reads these (the rules above decide it).
CREATE POLICY agreement_versions_read ON agreement_versions FOR SELECT TO aangan_app USING (EXISTS (SELECT 1 FROM agreements a WHERE a.id = agreement_id));
CREATE POLICY agreement_versions_insert ON agreement_versions FOR INSERT TO aangan_app WITH CHECK (by_id = app_user_id() AND EXISTS (SELECT 1 FROM agreements a WHERE a.id = agreement_id AND app_user_id() IN (a.from_id, a.to_id)));
CREATE POLICY agreement_events_read ON agreement_events FOR SELECT TO aangan_app USING (EXISTS (SELECT 1 FROM agreements a WHERE a.id = agreement_id));
CREATE POLICY agreement_events_insert ON agreement_events FOR INSERT TO aangan_app
  WITH CHECK ((by_id = app_user_id() OR (by_id IS NULL AND what IN ('EXPIRED', 'ENDED', 'WITHDRAWN'))) AND EXISTS (SELECT 1 FROM agreements a WHERE a.id = agreement_id));
CREATE POLICY helper_links_read ON helper_links FOR SELECT TO aangan_app USING (app_can_access_user(owner_id) OR app_can_access_user(helper_id));
CREATE POLICY helper_links_insert ON helper_links FOR INSERT TO aangan_app WITH CHECK (owner_id = app_user_id());
CREATE POLICY helper_links_update ON helper_links FOR UPDATE TO aangan_app
  USING (app_can_access_user(owner_id) OR app_can_access_user(helper_id)) WITH CHECK (app_can_access_user(owner_id) OR app_can_access_user(helper_id));
CREATE POLICY helper_links_test_apart ON helper_links AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));

-- 6. What an agreement opens ----------------------------------------------------------------------------------------------------------
-- The broker reads the property in full only while the agreement is active (V4-6: the server decides, not the screen); the owner reads what was
-- written for him while it waits for his yes. Ended, over, or another owner: closed at once.
CREATE POLICY listings_shared ON listings FOR SELECT TO aangan_app USING (
  (SELECT app_market()) AND deleted_at IS NULL AND NOT owner_away AND (
    (status <> 'DRAFT' AND (id, owner_id) IN (SELECT a.listing_id, a.from_id FROM agreements a WHERE a.to_id = app_user_id() AND a.kind = 'OWNER_BROKER' AND a.status = 'ACTIVE' AND a.valid_until > now()))
    OR (id, owner_id) IN (SELECT a.listing_id, a.from_id FROM agreements a WHERE a.to_id = app_user_id() AND a.kind = 'FOR_OWNER' AND a.status = 'PENDING' AND a.answer_by > now())
  )
);
-- Its papers only for the owner himself; never for the broker.
CREATE POLICY listing_files_shared ON listing_files FOR SELECT TO aangan_app USING (
  (SELECT app_market()) AND deleted_at IS NULL AND listing_id IN (SELECT a.listing_id FROM agreements a WHERE a.to_id = app_user_id() AND a.kind = 'FOR_OWNER' AND a.status = 'PENDING' AND a.answer_by > now())
);

-- Who is asked about this property now: the broker it was given to, else the owner (V3-5 "property and lead with that broker").
CREATE FUNCTION listing_contact(listing uuid) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT COALESCE(
    (SELECT a.to_id FROM agreements a JOIN users u ON u.id = a.to_id AND u.status IN ('ACTIVE', 'DEMO')
      WHERE a.listing_id = l.id AND a.from_id = l.owner_id AND a.kind = 'OWNER_BROKER' AND a.status = 'ACTIVE' AND a.valid_until > now() LIMIT 1),
    l.owner_id)
  FROM listings l WHERE l.id = listing
$$;
-- The other person of an agreement: the number only while it is active, and never of a closed or stopped account.
CREATE FUNCTION agreement_phone(agreement uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT u.phone_encrypted::text FROM agreements a JOIN users u ON u.id = CASE WHEN a.from_id = app_user_id() THEN a.to_id ELSE a.from_id END
  WHERE a.id = agreement AND app_user_id() IN (a.from_id, a.to_id) AND a.kind = 'OWNER_BROKER' AND a.status = 'ACTIVE' AND a.valid_until > now() AND u.status IN ('ACTIVE', 'DEMO')
$$;

-- The owner said yes to what was written for him: the property is his from now on, still a draft (he sends it to Aangan himself).
CREATE FUNCTION agreement_take(agreement uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  a record;
BEGIN
  SELECT listing_id, from_id, to_id INTO a FROM agreements WHERE id = agreement AND kind = 'FOR_OWNER' AND status = 'ACTIVE' AND to_id = app_user_id();
  UPDATE listings SET owner_id = a.to_id, updated_at = now() WHERE id = a.listing_id AND owner_id = a.from_id AND status = 'DRAFT' AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'nothing to take over' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE listing_files SET owner_id = a.to_id WHERE listing_id = a.listing_id;
  UPDATE helper_links SET listing_id = NULL, closed_at = now() WHERE listing_id = a.listing_id;
  RETURN a.listing_id;
END
$$;

CREATE OR REPLACE FUNCTION enquiries_people() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  l record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT is_test INTO l FROM listings WHERE id = NEW.listing_id AND deleted_at IS NULL AND status = 'LIVE' AND NOT owner_away;
    IF NOT FOUND OR l.is_test IS DISTINCT FROM (SELECT u.is_test FROM users u WHERE u.id = NEW.from_id) THEN
      RAISE EXCEPTION 'this property takes no enquiry' USING ERRCODE = 'check_violation';
    END IF;
    NEW.to_id := listing_contact(NEW.listing_id);
    NEW.is_test := l.is_test;
  ELSIF NEW.listing_id <> OLD.listing_id OR NEW.is_test <> OLD.is_test
    OR ((NEW.from_id <> OLD.from_id OR NEW.to_id <> OLD.to_id) AND COALESCE(current_setting('app.role', true), '') <> 'SUPER_ADMIN') THEN
    RAISE EXCEPTION 'the people of an enquiry stay' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
-- Asked once per person who answers: after the broker the owner can be asked, and the broker keeps his own enquiry.
DROP INDEX "enquiries_listing_id_from_id_key";
CREATE UNIQUE INDEX "enquiries_listing_id_from_id_to_id_key" ON "enquiries"("listing_id", "from_id", "to_id");

-- The stars belong to who is asked about it now.
CREATE OR REPLACE FUNCTION owner_rating(listing uuid) RETURNS TABLE (stars numeric, n bigint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT round(avg(r.stars), 1), count(*) FROM ratings r WHERE r.to_id = listing_contact(listing) AND app_market() HAVING count(*) >= 3
$$;
-- With: the other one is a broker, not the owner.
DROP FUNCTION enquiry_people(uuid[]);
CREATE FUNCTION enquiry_people(ids uuid[]) RETURNS TABLE (id uuid, name text, phone_encrypted text, away boolean, auto_reply text, broker boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT e.id, u.full_name::text, CASE WHEN u.status IN ('ACTIVE', 'DEMO') THEN u.phone_encrypted::text END, u.status NOT IN ('ACTIVE', 'DEMO'),
    CASE WHEN e.from_id = app_user_id() AND u.status IN ('ACTIVE', 'DEMO') THEN u.auto_reply END, u.role = 'BROKER'
  FROM enquiries e JOIN users u ON u.id = CASE WHEN e.from_id = app_user_id() THEN e.to_id ELSE e.from_id END
  WHERE e.id = ANY(ids) AND app_user_id() IN (e.from_id, e.to_id)
$$;

REVOKE EXECUTE ON FUNCTION agreements_guard(), helper_links_guard(), listing_contact(uuid), agreement_phone(uuid), agreement_take(uuid), enquiry_people(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION listing_contact(uuid), agreement_phone(uuid), agreement_take(uuid), enquiry_people(uuid[]) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON agreements, agreement_versions, agreement_events, helper_links FROM anon, authenticated;
    REVOKE ALL ON SEQUENCE agreement_number FROM anon, authenticated;
    REVOKE ALL ON FUNCTION agreements_guard(), helper_links_guard(), listing_contact(uuid), agreement_phone(uuid), agreement_take(uuid), enquiry_people(uuid[]) FROM anon, authenticated;
  END IF;
END
$$;
