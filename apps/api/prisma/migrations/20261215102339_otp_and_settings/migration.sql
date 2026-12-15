-- CreateEnum
CREATE TYPE "otp_purpose" AS ENUM ('LOGIN', 'REGISTER', 'ACCOUNT_DELETE');

-- CreateEnum
CREATE TYPE "otp_channel" AS ENUM ('EMAIL', 'SMS', 'WHATSAPP');

-- CreateTable
CREATE TABLE "otp_challenges" (
    "id" UUID NOT NULL,
    "purpose" "otp_purpose" NOT NULL,
    "channel" "otp_channel" NOT NULL,
    "target_hash" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "verified_at" TIMESTAMPTZ(3),
    "proof_hash" TEXT,
    "proof_expires_at" TIMESTAMPTZ(3),
    "proof_used_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "otp_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "otp_challenges_proof_hash_key" ON "otp_challenges"("proof_hash");

-- CreateIndex
CREATE INDEX "otp_challenges_target_hash_purpose_created_at_idx" ON "otp_challenges"("target_hash", "purpose", "created_at");

-- CreateIndex
CREATE INDEX "otp_challenges_created_at_idx" ON "otp_challenges"("created_at");

-- Security (V5-24) ------------------------------------------------------------------------------
GRANT USAGE ON TYPE otp_purpose, otp_channel TO aangan_app;
GRANT SELECT, INSERT, UPDATE ON otp_challenges TO aangan_app;
GRANT SELECT, INSERT, UPDATE ON platform_settings TO aangan_app;

ALTER TABLE otp_challenges    ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE platform_settings ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;

-- OTP records are handled only by the server's OTP service (system context), never by a member's request directly.
CREATE POLICY otp_system_only ON otp_challenges TO aangan_app
  USING (app_is_system()) WITH CHECK (app_is_system());

-- Settings: the server reads them; only Super Admin may change them (Master Control, V5-25).
CREATE POLICY settings_read ON platform_settings FOR SELECT TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN');
CREATE POLICY settings_add ON platform_settings FOR INSERT TO aangan_app
  WITH CHECK (app_role() = 'SUPER_ADMIN');
CREATE POLICY settings_change ON platform_settings FOR UPDATE TO aangan_app
  USING (app_role() = 'SUPER_ADMIN') WITH CHECK (app_role() = 'SUPER_ADMIN');

-- Supabase public REST API: no access (same as the other tables).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON otp_challenges, platform_settings FROM anon, authenticated;
  END IF;
END
$$;
