-- Phase 11.6 (V5-17, V5-24 "Payment"): paying through Razorpay or Cashfree. Only adds. Own SQL, the same on Supabase and plain PostgreSQL.

-- The page of the company for this bill (one bill = one page), and when the company was asked last.
ALTER TABLE "payments" ADD COLUMN "gateway_ref" TEXT, ADD COLUMN "gateway_url" TEXT, ADD COLUMN "gateway_at" TIMESTAMPTZ(3), ADD COLUMN "looked_at" TIMESTAMPTZ(3);
ALTER TABLE "payments" ADD CONSTRAINT "payments_gateway_check" CHECK (("gateway_ref" IS NULL) = ("gateway_at" IS NULL) AND ("gateway_ref" IS NULL) = ("gateway_url" IS NULL) AND ("gateway_ref" IS NULL OR "provider" <> 'UPI'));
CREATE UNIQUE INDEX "payments_gateway_key" ON "payments"("provider", "mode", "gateway_ref") WHERE "gateway_ref" IS NOT NULL;
-- Those that are still asked about.
CREATE INDEX "payments_look_idx" ON "payments"("gateway_at") WHERE "gateway_ref" IS NOT NULL AND "state" IN ('NEW', 'CANCELLED');

-- The "Rs 1 test payment" of these keys. It is no bill: it stands in no list and in no income.
ALTER TABLE "payment_keys" ADD COLUMN "test_ref" TEXT, ADD COLUMN "test_at" TIMESTAMPTZ(3);

CREATE OR REPLACE FUNCTION payments_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE moving text[] := ARRAY['state', 'transaction_id', 'sent_at', 'pay_to', 'photo_id', 'was_demo', 'decided_at', 'decided_by', 'reason', 'updated_at', 'gateway_ref', 'gateway_url', 'gateway_at', 'looked_at'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT u.is_test INTO NEW.is_test FROM users u WHERE u.id = NEW.user_id AND u.role = NEW.role;
    IF NOT FOUND THEN RAISE EXCEPTION 'a payment of another role' USING ERRCODE = 'check_violation'; END IF;
    IF NEW.state <> 'NEW' OR NEW.transaction_id IS NOT NULL THEN RAISE EXCEPTION 'a bill starts open' USING ERRCODE = 'check_violation'; END IF;
    -- Test and Live never meet: test money opens a plan only for a test account, and a test account never pays with real money.
    IF NEW.provider <> 'UPI' AND NEW.is_test <> (NEW.mode = 'TEST') THEN RAISE EXCEPTION 'test and live are apart' USING ERRCODE = 'check_violation'; END IF;
    NEW.number := CASE WHEN NEW.is_test THEN 'TEST-' || nextval('payments_test_number_seq') ELSE 'INV-' || nextval('payments_number_seq') END;
    RETURN NEW;
  END IF;
  -- Two accounts of one person become one: the bills go along.
  IF NEW.user_id <> OLD.user_id AND EXISTS (SELECT 1 FROM users WHERE id = OLD.user_id AND merged_into_id = NEW.user_id) AND to_jsonb(NEW) - 'user_id' = to_jsonb(OLD) - 'user_id' THEN RETURN NEW; END IF;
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
-- A message of a company counts once (V5-24 "replay"): its signature is remembered for a month. Nothing of the message itself is kept.
CREATE TABLE "payment_messages" (
  "signature_hash" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payment_messages_pkey" PRIMARY KEY ("signature_hash"),
  CONSTRAINT "payment_messages_provider_check" CHECK ("provider" IN ('RAZORPAY', 'CASHFREE'))
);
CREATE INDEX "payment_messages_received_at_idx" ON "payment_messages"("received_at");
GRANT SELECT, INSERT, DELETE ON payment_messages TO aangan_app;
ALTER TABLE payment_messages ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY payment_messages_system ON payment_messages FOR ALL TO aangan_app USING (app_is_system()) WITH CHECK (app_is_system());
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON payment_messages FROM anon, authenticated;
  END IF;
END
$$;
