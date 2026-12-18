-- Phase 1.11e: email change (V5-24 "email badalne se pehle purane email par OTP", owner 18 Dec).
-- Two new code purposes: a code to the current (old) email, then a code to the new email.
-- Plain SQL: runs the same on Supabase and plain PostgreSQL.
ALTER TYPE "otp_purpose" ADD VALUE IF NOT EXISTS 'EMAIL_CHANGE_OLD';
ALTER TYPE "otp_purpose" ADD VALUE IF NOT EXISTS 'EMAIL_CHANGE_NEW';
