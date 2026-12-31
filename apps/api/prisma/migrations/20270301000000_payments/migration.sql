-- Phase 11.4 (V5-18, DECISIONS.md "Part 11 Payment", rule 11): what a member pays Aangan for. One bill = one payment, one transaction number = one payment.
-- Only adds. Own SQL, the same on Supabase and plain PostgreSQL.

CREATE SEQUENCE "payments_number_seq" START 1001;
CREATE SEQUENCE "payments_test_number_seq" START 1001;
CREATE TABLE "payments" (
  "id" UUID NOT NULL DEFAULT app_uuid7(),
  -- INV-1001 ..., of a test account TEST-1001 ...
  "number" TEXT NOT NULL DEFAULT '',
  "user_id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "role" "account_role" NOT NULL,
  "tier" TEXT,
  -- What is bought, as it was on that day (a plan: name, price, days, numbers, features).
  "item" JSONB NOT NULL,
  -- Whole paise, worked out by the server.
  "amount_paise" INTEGER NOT NULL,
  "provider" TEXT NOT NULL,
  "mode" TEXT NOT NULL,
  -- NEW = the bill is open; WAITING = the member says he has paid; PAID = the money is there; REFUSED = it is not; EXPIRED = nobody looked for 24 hours; CANCELLED = never paid.
  "state" TEXT NOT NULL DEFAULT 'NEW',
  -- UTR of a UPI payment, or the payment ID of the company.
  "transaction_id" TEXT,
  "sent_at" TIMESTAMPTZ(3),
  -- The UPI ID that stood on the bill when he paid.
  "pay_to" TEXT,
  "photo_id" UUID,
  -- The free demo was running or over; without the plan the account goes back to it.
  "was_demo" BOOLEAN NOT NULL DEFAULT false,
  "decided_at" TIMESTAMPTZ(3),
  "decided_by" UUID,
  "reason" TEXT,
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payments_kind_check" CHECK ("kind" IN ('PLAN', 'FEATURED', 'BANNER', 'EVENT') AND ("kind" = 'PLAN') = ("tier" IS NOT NULL)),
  CONSTRAINT "payments_role_check" CHECK ("role" IN ('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR')),
  CONSTRAINT "payments_tier_check" CHECK ("tier" IN ('BASIC', 'NORMAL', 'PREMIUM')),
  CONSTRAINT "payments_amount_check" CHECK ("amount_paise" > 0),
  CONSTRAINT "payments_provider_check" CHECK ("provider" IN ('UPI', 'RAZORPAY', 'CASHFREE') AND "mode" IN ('TEST', 'LIVE')),
  CONSTRAINT "payments_state_check" CHECK ("state" IN ('NEW', 'WAITING', 'PAID', 'REFUSED', 'EXPIRED', 'CANCELLED')),
  CONSTRAINT "payments_sent_check" CHECK ("state" IN ('NEW', 'CANCELLED') OR ("transaction_id" IS NOT NULL AND "sent_at" IS NOT NULL))
);
CREATE UNIQUE INDEX "payments_number_key" ON "payments"("number");
-- One transaction number counts once, also when two send it in the same second. One that was looked at and not found is free again for whose it really is.
CREATE UNIQUE INDEX "payments_transaction_key" ON "payments"("is_test", "transaction_id") WHERE "transaction_id" IS NOT NULL AND "state" <> 'REFUSED';
-- A member has one open bill for a plan.
CREATE UNIQUE INDEX "payments_open_key" ON "payments"("user_id") WHERE "state" = 'NEW' AND "kind" = 'PLAN';
CREATE INDEX "payments_user_id_id_idx" ON "payments"("user_id", "id");
CREATE INDEX "payments_state_sent_at_idx" ON "payments"("state", "sent_at");
ALTER TABLE "payments" ADD CONSTRAINT "payments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION payments_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE moving text[] := ARRAY['state', 'transaction_id', 'sent_at', 'pay_to', 'photo_id', 'was_demo', 'decided_at', 'decided_by', 'reason', 'updated_at'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT u.is_test INTO NEW.is_test FROM users u WHERE u.id = NEW.user_id AND u.role = NEW.role;
    IF NOT FOUND THEN RAISE EXCEPTION 'a payment of another role' USING ERRCODE = 'check_violation'; END IF;
    IF NEW.state <> 'NEW' OR NEW.transaction_id IS NOT NULL THEN RAISE EXCEPTION 'a bill starts open' USING ERRCODE = 'check_violation'; END IF;
    NEW.number := CASE WHEN NEW.is_test THEN 'TEST-' || nextval('payments_test_number_seq') ELSE 'INV-' || nextval('payments_number_seq') END;
    RETURN NEW;
  END IF;
  -- Two accounts of one person become one: the bills go along.
  IF NEW.user_id <> OLD.user_id AND EXISTS (SELECT 1 FROM users WHERE id = OLD.user_id AND merged_into_id = NEW.user_id) AND to_jsonb(NEW) - 'user_id' = to_jsonb(OLD) - 'user_id' THEN RETURN NEW; END IF;
  IF to_jsonb(NEW) - moving IS DISTINCT FROM to_jsonb(OLD) - moving THEN RAISE EXCEPTION 'a bill stays as it was written' USING ERRCODE = 'check_violation'; END IF;
  IF NOT (CASE OLD.state
      WHEN 'NEW' THEN NEW.state IN ('NEW', 'WAITING', 'PAID', 'CANCELLED')
      WHEN 'WAITING' THEN NEW.state IN ('WAITING', 'PAID', 'REFUSED', 'EXPIRED')
      WHEN 'EXPIRED' THEN NEW.state IN ('PAID', 'REFUSED')
      WHEN 'REFUSED' THEN NEW.state = 'PAID'
      ELSE false END) THEN
    RAISE EXCEPTION 'a payment does not go from % to %', OLD.state, NEW.state USING ERRCODE = 'check_violation';
  END IF;
  -- The number is put right only while it waits, and the 24 hours start once.
  IF OLD.state NOT IN ('NEW', 'WAITING') AND (NEW.transaction_id, NEW.photo_id) IS DISTINCT FROM (OLD.transaction_id, OLD.photo_id) OR OLD.sent_at IS NOT NULL AND NEW.sent_at IS DISTINCT FROM OLD.sent_at THEN
    RAISE EXCEPTION 'what was sent stays' USING ERRCODE = 'check_violation';
  END IF;
  -- Another picture took its place: the old one leaves the storage a few minutes later.
  IF OLD.photo_id IS NOT NULL AND NEW.photo_id IS DISTINCT FROM OLD.photo_id THEN INSERT INTO gone_files (id, kind) VALUES (OLD.photo_id, 'PHOTO') ON CONFLICT DO NOTHING; END IF;
  NEW.updated_at := now();
  RETURN NEW;
END
$$;
CREATE TRIGGER payments_guard BEFORE INSERT OR UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION payments_guard();

-- The plan that a payment opened. One that was switched off stays as it was; paid after all, there is a new one.
ALTER TABLE "subscriptions" ADD COLUMN "payment_id" UUID;
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "subscriptions_payment_id_key" ON "subscriptions"("payment_id") WHERE "state" <> 'OFF';

CREATE FUNCTION payments_merge() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  -- An open bill of the closed account is not paid any more; all the others go along.
  UPDATE payments SET state = 'CANCELLED' WHERE user_id = NEW.id AND state = 'NEW';
  UPDATE payments SET user_id = NEW.merged_into_id WHERE user_id = NEW.id;
  RETURN NULL;
END
$$;
CREATE TRIGGER payments_merge AFTER UPDATE OF merged_into_id ON users FOR EACH ROW WHEN (NEW.merged_into_id IS NOT NULL AND OLD.merged_into_id IS NULL) EXECUTE FUNCTION payments_merge();

-- The member and Super Admin read it; only the server writes. Nobody deletes one.
GRANT SELECT, INSERT, UPDATE ON payments TO aangan_app;
GRANT USAGE ON SEQUENCE payments_number_seq, payments_test_number_seq TO aangan_app;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY payments_read ON payments FOR SELECT TO aangan_app USING (app_can_access_user(user_id));
CREATE POLICY payments_insert ON payments FOR INSERT TO aangan_app WITH CHECK (app_is_system());
CREATE POLICY payments_update ON payments FOR UPDATE TO aangan_app USING (app_is_system()) WITH CHECK (app_is_system());
CREATE POLICY payments_test_apart ON payments AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system());

REVOKE EXECUTE ON FUNCTION payments_guard(), payments_merge() FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON payments FROM anon, authenticated;
    REVOKE ALL ON SEQUENCE payments_number_seq, payments_test_number_seq FROM anon, authenticated;
    REVOKE ALL ON FUNCTION payments_guard(), payments_merge() FROM anon, authenticated;
  END IF;
END
$$;
