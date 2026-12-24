-- Customer panel, start (P5 Mode switch + Onboarding; Phase 3.1): what a customer came for, the chosen BUY / SELL / RENT mode,
-- and that the first-time questions are over. Only a new table; runs the same on Supabase and plain PostgreSQL.
CREATE TABLE "customer_profiles" (
    "user_id" UUID NOT NULL,
    "kinds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "mode" TEXT NOT NULL DEFAULT 'BUY',
    "guide_over_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_profiles_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "customer_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "customer_profiles_mode_check" CHECK ("mode" IN ('BUY', 'SELL', 'RENT')),
    CONSTRAINT "customer_profiles_kinds_check" CHECK ("kinds" <@ ARRAY['BUYER', 'SELLER', 'RENT', 'FARMER', 'INDUSTRY']::TEXT[])
);
-- Super Admin > Members: only the buyers, the farmers ...
CREATE INDEX "customer_profiles_kinds_idx" ON "customer_profiles" USING GIN ("kinds");

GRANT SELECT, INSERT, UPDATE ON customer_profiles TO aangan_app;
ALTER TABLE customer_profiles ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY customer_profiles_read ON customer_profiles FOR SELECT TO aangan_app USING (app_can_access_user(user_id));
CREATE POLICY customer_profiles_insert ON customer_profiles FOR INSERT TO aangan_app WITH CHECK (user_id = app_user_id() AND app_role() = 'CUSTOMER');
CREATE POLICY customer_profiles_update ON customer_profiles FOR UPDATE TO aangan_app
  USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON customer_profiles FROM anon, authenticated;
  END IF;
END
$$;
