-- Help of the customer (P5 "Apni requirement", Common p3 "Fake listing report", "Rating", "referral reward points"; Phase 3.8).
-- Only added: four tables, one column, rules of who may read what. Runs the same on Supabase and plain PostgreSQL.

-- 1. What somebody looks for ("My requirements") ---------------------------------------------------------------------------------
CREATE TABLE "requirements" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "purpose" TEXT NOT NULL,
  "type_id" UUID NOT NULL,
  "city_id" UUID NOT NULL,
  "area_id" UUID,
  "min" BIGINT,
  "max" BIGINT NOT NULL,
  "bhk" SMALLINT,
  "furnishing" TEXT,
  "tenant" TEXT,
  "possession" TEXT,
  "zone" TEXT,
  "road" BOOLEAN NOT NULL DEFAULT false,
  "note" TEXT,
  "closed_at" TIMESTAMPTZ(3),
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "requirements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "requirements_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "requirements_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "list_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "requirements_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "list_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "requirements_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "list_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "requirements_purpose_check" CHECK ("purpose" IN ('SELL', 'RENT')),
  CONSTRAINT "requirements_budget_check" CHECK ("max" >= 1 AND ("min" IS NULL OR ("min" >= 1 AND "min" <= "max")))
);
CREATE INDEX "requirements_user_id_id_idx" ON "requirements"("user_id", "id");
CREATE INDEX "requirements_type_id_idx" ON "requirements"("type_id");
CREATE INDEX "requirements_city_id_idx" ON "requirements"("city_id");
CREATE INDEX "requirements_area_id_idx" ON "requirements"("area_id");

-- 2. "Something is wrong with this property" -------------------------------------------------------------------------------------
-- outcome: empty = Aangan has not looked yet; DOWN = it was taken down; KEPT = it stays. The owner never learns who said it.
CREATE TABLE "listing_reports" (
  "id" UUID NOT NULL,
  "listing_id" UUID NOT NULL,
  "from_id" UUID NOT NULL,
  "reason" TEXT NOT NULL,
  "note" TEXT,
  "outcome" TEXT,
  "done_at" TIMESTAMPTZ(3),
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "listing_reports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "listing_reports_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "listing_reports_from_id_fkey" FOREIGN KEY ("from_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "listing_reports_reason_check" CHECK ("reason" IN ('SOLD', 'FAKE', 'WRONG', 'OTHER')),
  CONSTRAINT "listing_reports_outcome_check" CHECK (("outcome" IS NULL AND "done_at" IS NULL) OR ("outcome" IN ('DOWN', 'KEPT') AND "done_at" IS NOT NULL))
);
CREATE UNIQUE INDEX "listing_reports_listing_id_from_id_key" ON "listing_reports"("listing_id", "from_id");
CREATE INDEX "listing_reports_from_id_created_at_idx" ON "listing_reports"("from_id", "created_at");
CREATE INDEX "listing_reports_open_idx" ON "listing_reports"("listing_id") WHERE "outcome" IS NULL;

-- 3. Stars for the person who put a property up ------------------------------------------------------------------------------------
CREATE TABLE "ratings" (
  "id" UUID NOT NULL,
  "from_id" UUID NOT NULL,
  "to_id" UUID NOT NULL,
  "stars" SMALLINT NOT NULL,
  "points" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ratings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ratings_from_id_fkey" FOREIGN KEY ("from_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ratings_to_id_fkey" FOREIGN KEY ("to_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ratings_stars_check" CHECK ("stars" BETWEEN 1 AND 5),
  CONSTRAINT "ratings_people_check" CHECK ("from_id" <> "to_id")
);
-- One person, one rating of the same person: a second one takes the place of the first.
CREATE UNIQUE INDEX "ratings_from_id_to_id_key" ON "ratings"("from_id", "to_id");
CREATE INDEX "ratings_to_id_idx" ON "ratings"("to_id");

-- 4. "Invite friends" --------------------------------------------------------------------------------------------------------------
ALTER TABLE "users" ADD COLUMN "referral_code" TEXT;
CREATE UNIQUE INDEX "users_referral_code_key" ON "users"("referral_code");
-- points: what this friend is worth, fixed on the day of the registration. same_device: the same phone or computer, so no points.
CREATE TABLE "referrals" (
  "id" UUID NOT NULL,
  "from_id" UUID NOT NULL,
  "to_id" UUID NOT NULL,
  "points" INTEGER NOT NULL,
  "same_device" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "referrals_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "referrals_from_id_fkey" FOREIGN KEY ("from_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "referrals_to_id_fkey" FOREIGN KEY ("to_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "referrals_people_check" CHECK ("from_id" <> "to_id" AND "points" >= 0)
);
CREATE UNIQUE INDEX "referrals_to_id_key" ON "referrals"("to_id");
CREATE INDEX "referrals_from_id_id_idx" ON "referrals"("from_id", "id");

-- 5. What the database decides itself, whatever the app writes ---------------------------------------------------------------------
CREATE FUNCTION requirements_test() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  NEW.is_test := COALESCE((SELECT u.is_test FROM users u WHERE u.id = NEW.user_id), false);
  RETURN NEW;
END
$$;
CREATE TRIGGER requirements_test BEFORE INSERT OR UPDATE ON requirements FOR EACH ROW EXECUTE FUNCTION requirements_test();

CREATE FUNCTION listing_reports_of() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  l record;
BEGIN
  SELECT owner_id, is_test INTO l FROM listings WHERE id = NEW.listing_id AND deleted_at IS NULL AND status = 'LIVE';
  IF NOT FOUND OR l.owner_id = NEW.from_id OR l.is_test IS DISTINCT FROM (SELECT u.is_test FROM users u WHERE u.id = NEW.from_id) THEN
    RAISE EXCEPTION 'this property takes no report' USING ERRCODE = 'check_violation';
  END IF;
  NEW.is_test := l.is_test;
  NEW.outcome := NULL;
  NEW.done_at := NULL;
  RETURN NEW;
END
$$;
CREATE TRIGGER listing_reports_of BEFORE INSERT ON listing_reports FOR EACH ROW EXECUTE FUNCTION listing_reports_of();

-- Only somebody who really asked this person may give stars.
CREATE FUNCTION ratings_of() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM enquiries e WHERE e.from_id = NEW.from_id AND e.to_id = NEW.to_id) THEN
      RAISE EXCEPTION 'no enquiry between these two' USING ERRCODE = 'check_violation';
    END IF;
    NEW.is_test := COALESCE((SELECT u.is_test FROM users u WHERE u.id = NEW.from_id), false);
  ELSIF NEW.is_test <> OLD.is_test OR ((NEW.from_id <> OLD.from_id OR NEW.to_id <> OLD.to_id) AND COALESCE(current_setting('app.role', true), '') <> 'SUPER_ADMIN') THEN
    RAISE EXCEPTION 'the people of a rating stay' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER ratings_of BEFORE INSERT OR UPDATE ON ratings FOR EACH ROW EXECUTE FUNCTION ratings_of();

-- 6. Who may read and write what ----------------------------------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE ON requirements, listing_reports, ratings, referrals TO aangan_app;
ALTER TABLE requirements ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE listing_reports ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE ratings ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE referrals ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;

CREATE POLICY requirements_access ON requirements TO aangan_app USING (app_can_access_user(user_id)) WITH CHECK (app_can_access_user(user_id));
CREATE POLICY requirements_test_apart ON requirements AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));

CREATE POLICY listing_reports_read ON listing_reports FOR SELECT TO aangan_app USING (app_can_access_user(from_id));
CREATE POLICY listing_reports_insert ON listing_reports FOR INSERT TO aangan_app WITH CHECK (from_id = app_user_id());
CREATE POLICY listing_reports_decide ON listing_reports FOR UPDATE TO aangan_app USING (app_is_system() OR app_role() = 'SUPER_ADMIN') WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN');
CREATE POLICY listing_reports_test_apart ON listing_reports AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));

CREATE POLICY ratings_access ON ratings TO aangan_app USING (app_can_access_user(from_id)) WITH CHECK (app_can_access_user(from_id));
CREATE POLICY ratings_test_apart ON ratings AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));

-- Written only by the registration.
CREATE POLICY referrals_read ON referrals FOR SELECT TO aangan_app USING (app_can_access_user(from_id));
CREATE POLICY referrals_insert ON referrals FOR INSERT TO aangan_app WITH CHECK (app_is_system());
CREATE POLICY referrals_update ON referrals FOR UPDATE TO aangan_app USING (app_is_system() OR app_role() = 'SUPER_ADMIN') WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN');

-- 7. The two doors to something of others: only numbers -------------------------------------------------------------------------------
-- The stars of the person who put this property up; shown from three ratings on, so nobody can be guessed.
CREATE FUNCTION owner_rating(listing uuid) RETURNS TABLE (stars numeric, n bigint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT round(avg(r.stars), 1), count(*) FROM ratings r JOIN listings l ON l.owner_id = r.to_id WHERE l.id = listing AND app_market() HAVING count(*) >= 3
$$;
-- The invited friends of the one who asks. A friend counts once he did something real: he asked about a property, or his own went up.
CREATE FUNCTION my_referrals() RETURNS TABLE (joined bigint, waiting bigint, points bigint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT count(*), count(*) FILTER (WHERE NOT f.same_device AND NOT f.real), COALESCE(sum(f.points) FILTER (WHERE NOT f.same_device AND f.real), 0)::bigint
  FROM (
    SELECT r.points, r.same_device,
      EXISTS (SELECT 1 FROM enquiries e WHERE e.from_id = r.to_id) OR EXISTS (SELECT 1 FROM listings l WHERE l.owner_id = r.to_id AND l.approved_at IS NOT NULL) AS real
    FROM referrals r WHERE r.from_id = app_user_id()
  ) f
$$;
REVOKE EXECUTE ON FUNCTION requirements_test(), listing_reports_of(), ratings_of(), owner_rating(uuid), my_referrals() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION owner_rating(uuid), my_referrals() TO aangan_app;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON requirements, listing_reports, ratings, referrals FROM anon, authenticated;
    REVOKE ALL ON FUNCTION requirements_test(), listing_reports_of(), ratings_of(), owner_rating(uuid), my_referrals() FROM anon, authenticated;
  END IF;
END
$$;
