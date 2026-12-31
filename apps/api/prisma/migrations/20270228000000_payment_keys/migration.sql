-- Phase 11.3 (V5-17): the keys of Razorpay and Cashfree, typed in by Super Admin. Every value is encrypted with the key of the server before it comes here;
-- what the screen shows of them is `hint` ("rzp_live_8Hk2••••Qa"). Only adds. Own SQL, the same on Supabase and plain PostgreSQL.
CREATE TABLE "payment_keys" (
  "provider" TEXT NOT NULL,
  "mode" TEXT NOT NULL,
  "key_sealed" TEXT NOT NULL,
  "secret_sealed" TEXT NOT NULL,
  -- Razorpay only: it signs its messages with a secret of their own.
  "webhook_sealed" TEXT,
  "hint" TEXT NOT NULL,
  -- "Rs 1 test payment" went through with exactly these keys: only then the company can be chosen.
  "tested_at" TIMESTAMPTZ(3),
  "saved_by" UUID,
  "saved_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payment_keys_pkey" PRIMARY KEY ("provider", "mode"),
  CONSTRAINT "payment_keys_provider_check" CHECK ("provider" IN ('RAZORPAY', 'CASHFREE')),
  CONSTRAINT "payment_keys_mode_check" CHECK ("mode" IN ('TEST', 'LIVE')),
  -- Never a key that can be read.
  CONSTRAINT "payment_keys_sealed_check" CHECK ("key_sealed" LIKE 'v1.%' AND "secret_sealed" LIKE 'v1.%' AND ("webhook_sealed" IS NULL OR "webhook_sealed" LIKE 'v1.%')),
  CONSTRAINT "payment_keys_webhook_check" CHECK (("provider" = 'RAZORPAY') = ("webhook_sealed" IS NOT NULL))
);

-- Only the server itself: no member, no staff and not even Super Admin reads this table through the app. Nobody deletes from it.
GRANT SELECT, INSERT, UPDATE ON payment_keys TO aangan_app;
ALTER TABLE payment_keys ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY payment_keys_system ON payment_keys FOR ALL TO aangan_app USING (app_is_system()) WITH CHECK (app_is_system());
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON payment_keys FROM anon, authenticated;
  END IF;
END
$$;
