-- Phase 11.9 (P1 "Featured / premium listing", "Banner management", P2 "Project advertisement", P4 / V4-8 "Top 2 Featured", P6 "Paid listing"): places that members pay for.
-- Only adds. Own SQL, the same on Supabase and plain PostgreSQL.

-- 1. One open bill, and one that is looked at, for each thing. What it is for stands in `item`: {"what", "ref", "name", "days", "price"}. --------------
CREATE UNIQUE INDEX "payments_open_place_key" ON "payments"("user_id", "kind", ("item" ->> 'ref')) WHERE "state" = 'NEW' AND "kind" <> 'PLAN';
CREATE UNIQUE INDEX "payments_waiting_place_key" ON "payments"("user_id", "kind", ("item" ->> 'ref')) WHERE "state" = 'WAITING' AND "kind" <> 'PLAN';

-- From when to when a paid place of this bill stands there: written once, when the money is found. A plan has it in `subscriptions`.
ALTER TABLE "payments" ADD COLUMN "runs_from" TIMESTAMPTZ(3), ADD COLUMN "runs_until" TIMESTAMPTZ(3);
-- As in 20270304000000_bills_list; new: these two.
CREATE OR REPLACE FUNCTION payments_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE moving text[] := ARRAY['state', 'transaction_id', 'sent_at', 'pay_to', 'photo_id', 'was_demo', 'decided_at', 'decided_by', 'reason', 'updated_at', 'gateway_ref', 'gateway_url', 'gateway_at', 'looked_at'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT u.is_test, u.full_name, payer_firm_of(u.id, u.role::text) INTO NEW.is_test, NEW.payer_name, NEW.payer_firm FROM users u WHERE u.id = NEW.user_id AND u.role = NEW.role;
    IF NOT FOUND THEN RAISE EXCEPTION 'a payment of another role' USING ERRCODE = 'check_violation'; END IF;
    IF NEW.state <> 'NEW' OR NEW.transaction_id IS NOT NULL THEN RAISE EXCEPTION 'a bill starts open' USING ERRCODE = 'check_violation'; END IF;
    -- Test and Live never meet: test money opens a plan only for a test account, and a test account never pays with real money.
    IF NEW.provider <> 'UPI' AND NEW.is_test <> (NEW.mode = 'TEST') THEN RAISE EXCEPTION 'test and live are apart' USING ERRCODE = 'check_violation'; END IF;
    NEW.number := CASE WHEN NEW.is_test THEN 'TEST-' || nextval('payments_test_number_seq') ELSE 'INV-' || nextval('payments_number_seq') END;
    RETURN NEW;
  END IF;
  -- Two accounts of one person become one: the bills go along.
  IF NEW.user_id <> OLD.user_id AND EXISTS (SELECT 1 FROM users WHERE id = OLD.user_id AND merged_into_id = NEW.user_id) AND to_jsonb(NEW) - 'user_id' = to_jsonb(OLD) - 'user_id' THEN RETURN NEW; END IF;
  -- From when to when a paid place runs: written once, when the money is there, and nothing else with it.
  IF OLD.state = 'PAID' AND OLD.runs_from IS NULL AND to_jsonb(NEW) - ARRAY['runs_from', 'runs_until', 'updated_at'] = to_jsonb(OLD) - ARRAY['runs_from', 'runs_until', 'updated_at'] THEN RETURN NEW; END IF;
  IF to_jsonb(NEW) - moving IS DISTINCT FROM to_jsonb(OLD) - moving THEN RAISE EXCEPTION 'a bill stays as it was written' USING ERRCODE = 'check_violation'; END IF;
  IF NOT (CASE OLD.state
      -- UPI: the member says so and Aangan looks. A company says itself that the money is there.
      WHEN 'NEW' THEN NEW.state IN ('NEW', 'CANCELLED') OR NEW.state = CASE WHEN OLD.provider = 'UPI' THEN 'WAITING' ELSE 'PAID' END
      WHEN 'WAITING' THEN NEW.state IN ('WAITING', 'PAID', 'REFUSED', 'EXPIRED')
      WHEN 'EXPIRED' THEN NEW.state IN ('PAID', 'REFUSED')
      WHEN 'REFUSED' THEN NEW.state = 'PAID'
      -- The money came in the same moment the bill was closed: only the company can say so.
      WHEN 'CANCELLED' THEN NEW.state IN ('CANCELLED', 'PAID') AND OLD.provider <> 'UPI' AND OLD.gateway_ref IS NOT NULL
      ELSE false END) THEN
    RAISE EXCEPTION 'a payment does not go from % to %', OLD.state, NEW.state USING ERRCODE = 'check_violation';
  END IF;
  -- The number is put right only while it waits, and the 24 hours start once.
  IF OLD.state NOT IN ('NEW', 'WAITING', 'CANCELLED') AND (NEW.transaction_id, NEW.photo_id) IS DISTINCT FROM (OLD.transaction_id, OLD.photo_id) OR OLD.sent_at IS NOT NULL AND NEW.sent_at IS DISTINCT FROM OLD.sent_at THEN
    RAISE EXCEPTION 'what was sent stays' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.gateway_ref IS NOT NULL AND (NEW.gateway_ref, NEW.gateway_url, NEW.gateway_at) IS DISTINCT FROM (OLD.gateway_ref, OLD.gateway_url, OLD.gateway_at) THEN
    RAISE EXCEPTION 'one bill, one page of the company' USING ERRCODE = 'check_violation';
  END IF;
  -- Another picture took its place: the old one leaves the storage a few minutes later.
  IF OLD.photo_id IS NOT NULL AND NEW.photo_id IS DISTINCT FROM OLD.photo_id THEN INSERT INTO gone_files (id, kind) VALUES (OLD.photo_id, 'PHOTO') ON CONFLICT DO NOTHING; END IF;
  NEW.updated_at := now();
  RETURN NEW;
END
$$;

-- As in 20270224000000_events_featured; new: one that was paid for says it with the payment.
CREATE OR REPLACE FUNCTION news_of_featured() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF NEW.paid OR NEW.pending_id IS NOT NULL THEN RETURN NULL; END IF;
  IF NEW.listing_id IS NOT NULL THEN
    PERFORM app_tell(l.owner_id, 'LISTING.FEATURED', '/app/listings/' || l.id) FROM listings l WHERE l.id = NEW.listing_id;
  ELSE
    PERFORM app_tell(c.owner_id, 'LISTING.PROJECT_FEATURED', '/app/projects/' || p.id) FROM projects p JOIN companies c ON c.id = p.company_id WHERE p.id = NEW.project_id;
  END IF;
  RETURN NULL;
END
$$;

-- 2. Featured: now also a broker or the shop of a vendor (the account). ------------------------------------------------------------------------------
ALTER TABLE "featured_spots" ADD COLUMN "user_id" UUID, ADD COLUMN "is_test" BOOLEAN NOT NULL DEFAULT false,
  -- Somebody paid for it. Without that Super Admin gave it.
  ADD COLUMN "paid" BOOLEAN NOT NULL DEFAULT false,
  -- Its payment is not looked at yet: it runs for 24 hours, and then goes back to this day (null = it was not there before).
  ADD COLUMN "pending_id" UUID, ADD COLUMN "kept_until" TIMESTAMPTZ(3);
ALTER TABLE "featured_spots" ADD CONSTRAINT "featured_spots_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "featured_spots" DROP CONSTRAINT "featured_spots_one_check";
ALTER TABLE "featured_spots" ADD CONSTRAINT "featured_spots_one_check" CHECK (num_nonnulls("listing_id", "project_id", "user_id") = 1);
CREATE INDEX "featured_spots_user_id_idx" ON "featured_spots"("user_id");
CREATE UNIQUE INDEX "featured_spots_one_user" ON "featured_spots"("user_id") WHERE "ended_at" IS NULL AND "user_id" IS NOT NULL;

CREATE FUNCTION featured_test_mark() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  NEW.is_test := COALESCE((SELECT l.is_test FROM listings l WHERE l.id = NEW.listing_id), (SELECT p.is_test FROM projects p WHERE p.id = NEW.project_id), (SELECT u.is_test FROM users u WHERE u.id = NEW.user_id), false);
  RETURN NEW;
END
$$;
CREATE TRIGGER featured_spots_test_mark BEFORE INSERT ON featured_spots FOR EACH ROW EXECUTE FUNCTION featured_test_mark();
CREATE POLICY featured_spots_system_insert ON featured_spots FOR INSERT TO aangan_app WITH CHECK (app_is_system());
CREATE POLICY featured_spots_system_update ON featured_spots FOR UPDATE TO aangan_app USING (app_is_system()) WITH CHECK (app_is_system());
CREATE POLICY featured_spots_test_apart ON featured_spots AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR NOT is_test OR app_tests());

-- 3. Banners and events that a member asks for. Aangan looks at them first, then he pays, then they are on the website. -------------------------------
ALTER TABLE "site_banners" ADD COLUMN "owner_id" UUID, ADD COLUMN "is_test" BOOLEAN NOT NULL DEFAULT false,
  -- ASKED, YES or NO; null = Aangan's own.
  ADD COLUMN "ask" TEXT, ADD COLUMN "asked_at" TIMESTAMPTZ(3), ADD COLUMN "no_reason" TEXT,
  ADD COLUMN "paid_until" TIMESTAMPTZ(3), ADD COLUMN "pending_id" UUID, ADD COLUMN "kept_until" TIMESTAMPTZ(3);
ALTER TABLE "site_events" ADD COLUMN "owner_id" UUID, ADD COLUMN "is_test" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "ask" TEXT, ADD COLUMN "asked_at" TIMESTAMPTZ(3), ADD COLUMN "no_reason" TEXT,
  ADD COLUMN "paid_until" TIMESTAMPTZ(3), ADD COLUMN "pending_id" UUID, ADD COLUMN "kept_until" TIMESTAMPTZ(3);
ALTER TABLE "site_banners" ADD CONSTRAINT "site_banners_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "site_events" ADD CONSTRAINT "site_events_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "site_banners" ADD CONSTRAINT "site_banners_ask_check" CHECK (("owner_id" IS NULL) = ("ask" IS NULL) AND ("ask" IS NULL OR "ask" IN ('ASKED', 'YES', 'NO')));
ALTER TABLE "site_events" ADD CONSTRAINT "site_events_ask_check" CHECK (("owner_id" IS NULL) = ("ask" IS NULL) AND ("ask" IS NULL OR "ask" IN ('ASKED', 'YES', 'NO')));
-- Whose ad it is: a vendor and a developer too.
ALTER TABLE "site_banners" DROP CONSTRAINT "site_banners_kind_check";
ALTER TABLE "site_banners" ADD CONSTRAINT "site_banners_kind_check" CHECK ("kind" IN ('BUILDER', 'DEVELOPER', 'BROKER', 'VENDOR', 'OWNER', 'AANGAN'));
CREATE INDEX "site_banners_owner_id_idx" ON "site_banners"("owner_id");
CREATE INDEX "site_events_owner_id_idx" ON "site_events"("owner_id");

-- The mark follows the owner, and the owner stays.
CREATE FUNCTION ad_test_mark() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.owner_id IS DISTINCT FROM OLD.owner_id AND NOT EXISTS (SELECT 1 FROM users WHERE id = OLD.owner_id AND merged_into_id = NEW.owner_id) THEN
      RAISE EXCEPTION 'an ad stays with its member' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  NEW.is_test := COALESCE((SELECT u.is_test FROM users u WHERE u.id = NEW.owner_id), false);
  RETURN NEW;
END
$$;
CREATE TRIGGER site_banners_test_mark BEFORE INSERT OR UPDATE OF owner_id, is_test ON site_banners FOR EACH ROW EXECUTE FUNCTION ad_test_mark();
CREATE TRIGGER site_events_test_mark BEFORE INSERT OR UPDATE OF owner_id, is_test ON site_events FOR EACH ROW EXECUTE FUNCTION ad_test_mark();

-- Paid for, and the account of its member is open: suspended, closed or without a plan it is not on the website.
CREATE FUNCTION app_ad_runs(owner uuid, ask text, paid_until timestamptz) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT owner IS NULL OR (ask = 'YES' AND paid_until > now() AND EXISTS (SELECT 1 FROM users u WHERE u.id = owner AND u.status = 'ACTIVE')) $$;
GRANT EXECUTE ON FUNCTION app_ad_runs(uuid, text, timestamptz) TO aangan_app;
-- The firm of a member stands on his ad, as it does on his bill.
GRANT EXECUTE ON FUNCTION payer_firm_of(uuid, text) TO aangan_app;

DROP POLICY site_banners_read ON site_banners;
CREATE POLICY site_banners_read ON site_banners FOR SELECT TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (shown AND photo_id IS NOT NULL AND deleted_at IS NULL AND app_ad_runs(owner_id, ask, paid_until)));
CREATE POLICY site_banners_system_insert ON site_banners FOR INSERT TO aangan_app WITH CHECK (app_is_system());
CREATE POLICY site_banners_test_apart ON site_banners AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR owner_id IS NULL OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR NOT is_test);
DROP POLICY site_events_read ON site_events;
CREATE POLICY site_events_read ON site_events FOR SELECT TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (shown AND deleted_at IS NULL AND app_ad_runs(owner_id, ask, paid_until)));
CREATE POLICY site_events_system_insert ON site_events FOR INSERT TO aangan_app WITH CHECK (app_is_system());
CREATE POLICY site_events_test_apart ON site_events AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR owner_id IS NULL OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR NOT is_test);

-- 4. Who hears what. ---------------------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION news_of_ad() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF NEW.ask = 'ASKED' THEN
    PERFORM app_tell_team('', NEW.is_test, 'WORK.AD', NULL, '/app/featured?show=ads');
  ELSE
    PERFORM app_tell(NEW.owner_id, CASE NEW.ask WHEN 'YES' THEN 'ACCOUNT.AD_YES' ELSE 'ACCOUNT.AD_NO' END, '/app/promote');
  END IF;
  RETURN NULL;
END
$$;
-- With its photo it is complete: only then somebody can look at it.
CREATE TRIGGER site_banners_news AFTER UPDATE OF ask, photo_id ON site_banners FOR EACH ROW
  WHEN (NEW.ask IS NOT NULL AND (NEW.ask IS DISTINCT FROM OLD.ask OR (NEW.ask = 'ASKED' AND OLD.photo_id IS NULL)) AND NEW.photo_id IS NOT NULL) EXECUTE FUNCTION news_of_ad();
CREATE TRIGGER site_events_news AFTER UPDATE OF ask ON site_events FOR EACH ROW WHEN (NEW.ask IS NOT NULL AND NEW.ask IS DISTINCT FROM OLD.ask) EXECUTE FUNCTION news_of_ad();
CREATE TRIGGER site_events_news_first AFTER INSERT ON site_events FOR EACH ROW WHEN (NEW.ask IS NOT NULL) EXECUTE FUNCTION news_of_ad();

-- As in 20270304000000_bills_list; new: the words of a paid place.
CREATE OR REPLACE FUNCTION news_of_payment() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF NEW.state = 'WAITING' THEN
    PERFORM app_tell_team('finance.view', NEW.is_test, 'WORK.PAYMENT', '/app/payments?show=check', '/app/settings/payment?show=check');
  ELSE
    PERFORM app_tell(NEW.user_id, CASE
      WHEN NEW.kind = 'PLAN' THEN CASE NEW.state WHEN 'PAID' THEN 'ACCOUNT.PAID' WHEN 'REFUSED' THEN 'ACCOUNT.PAY_REFUSED' ELSE 'ACCOUNT.PAY_LATE' END
      ELSE CASE NEW.state WHEN 'PAID' THEN 'ACCOUNT.PLACE_PAID' WHEN 'REFUSED' THEN 'ACCOUNT.PLACE_PAY_REFUSED' ELSE 'ACCOUNT.PLACE_PAY_LATE' END
    END, '/app/plan/' || NEW.id);
  END IF;
  RETURN NULL;
END
$$;

-- Tomorrow a paid place is over: once, by day, like every other reminder (app_news_due()).
CREATE FUNCTION app_news_places() RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF NOT app_is_system() THEN RAISE EXCEPTION 'only the queue' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF EXTRACT(hour FROM now() AT TIME ZONE 'Asia/Kolkata') NOT BETWEEN 9 AND 20 THEN RETURN; END IF;
  PERFORM app_tell(p.person, 'ACCOUNT.PLACE_ENDS', '/app/promote', NULL, 'place:' || p.id || ':' || EXTRACT(epoch FROM p.until)::bigint) FROM (
    SELECT f.id, f.until, COALESCE(f.user_id, l.owner_id, c.owner_id) AS person FROM featured_spots f LEFT JOIN listings l ON l.id = f.listing_id LEFT JOIN projects r ON r.id = f.project_id LEFT JOIN companies c ON c.id = r.company_id
      WHERE f.paid AND f.pending_id IS NULL AND f.ended_at IS NULL AND f.until > now() AND f.until <= now() + interval '1 day'
    UNION ALL
    SELECT b.id, b.paid_until, b.owner_id FROM site_banners b WHERE b.ask = 'YES' AND b.pending_id IS NULL AND b.deleted_at IS NULL AND b.paid_until > now() AND b.paid_until <= now() + interval '1 day'
  ) p WHERE p.person IS NOT NULL;
END
$$;
GRANT EXECUTE ON FUNCTION app_news_places() TO aangan_app;

-- 5. Two accounts of one person become one: his ads and his own place go along, like the bills (20270301000000_payments). -----------------------------
CREATE OR REPLACE FUNCTION payments_merge() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  -- An open bill of the closed account is not paid any more; all the others go along.
  UPDATE payments SET state = 'CANCELLED' WHERE user_id = NEW.id AND state = 'NEW';
  UPDATE payments SET user_id = NEW.merged_into_id WHERE user_id = NEW.id;
  UPDATE site_banners SET owner_id = NEW.merged_into_id WHERE owner_id = NEW.id;
  UPDATE site_events SET owner_id = NEW.merged_into_id WHERE owner_id = NEW.id;
  UPDATE featured_spots SET user_id = NEW.merged_into_id WHERE user_id = NEW.id AND NOT EXISTS (SELECT 1 FROM featured_spots o WHERE o.user_id = NEW.merged_into_id AND o.ended_at IS NULL);
  RETURN NULL;
END
$$;

REVOKE EXECUTE ON FUNCTION featured_test_mark(), ad_test_mark(), news_of_ad(), app_news_places(), app_ad_runs(uuid, text, timestamptz) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION featured_test_mark(), ad_test_mark(), news_of_ad(), app_news_places(), app_ad_runs(uuid, text, timestamptz) FROM anon, authenticated;
  END IF;
END
$$;
