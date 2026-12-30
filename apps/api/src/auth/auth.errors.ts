import { HttpException, HttpStatus } from '@nestjs/common';

/** Stable codes; the website shows the right sentence in the member's language. */
export type AuthErrorCode =
  | 'NOT_LOGGED_IN'
  /** Super Admin / staff after 30 minutes without use: only the authenticator code opens the login again (Phase 2.9). */
  | 'LOCKED'
  /** 5 wrong codes on the lock screen: logged out. */
  | 'UNLOCK_ENDED'
  /** "Switch panel": the test session is over; this request was not done as somebody else. */
  | 'TEST_OVER'
  /** This cannot be done with a test account (its email, phone, two-step login, delete ...). */
  | 'TEST_ACCOUNT'
  /** "Switch panel" is switched off. */
  | 'TEST_OFF'
  /** "View as user" (Phase 9.6): only looking, or this one is private; and the 15 minutes are over. */
  | 'LOOK_ONLY'
  | 'LOOK_OVER'
  /** "Broker private data" is off, or not for this broker (V3-10). */
  | 'PRIVATE_SHUT'
  /** Super Admin switched this part off (Master Control, Phase 10.5). */
  | 'FEATURE_OFF'
  /** Logged in, but this role may not use the route (roles.guard.ts). */
  | 'NOT_ALLOWED'
  | 'ACCOUNT_NOT_FOUND'
  | 'ACCOUNT_CLOSED'
  | 'TWO_FACTOR_REQUIRED'
  /** Authenticator code wrong (this one only), or the half-done login ran out of time. */
  | 'TWO_FACTOR_WRONG'
  | 'TWO_FACTOR_EXPIRED'
  /** 5 wrong codes: wait 15 minutes. */
  | 'TWO_FACTOR_LOCKED'
  /** Settings: 2FA is required for this account / role and cannot be switched off. */
  | 'TWO_FACTOR_FORCED'
  /** Settings: 2FA is already on. */
  | 'TWO_FACTOR_ALREADY_ON'
  /** "Aap nahi the?" link is wrong or older than 7 days. */
  | 'LOCK_LINK_INVALID'
  | 'OTP_EXPIRED'
  /** Super Admin has switched login to phone only (V5-27); members log in with the phone. */
  | 'LOGIN_METHOD_OFF'
  /** This email's account is linked to a different Google account: log in with the email code. */
  | 'GOOGLE_ACCOUNT_MISMATCH'
  /** Registration: the email was not verified (no fresh code proof and no ticket from login). */
  | 'EMAIL_NOT_VERIFIED'
  /** Registration: an account already uses this email (Gmail dots / plus count as the same). */
  | 'EMAIL_TAKEN'
  /** Registration: an account changed away from this email; it stays reserved for that account (owner rule 19 Dec). */
  | 'EMAIL_RESERVED'
  /** Registration: an account already uses this +91 number (one number = one account, V5-20). */
  | 'PHONE_TAKEN'
  /** Phone change (owner 18 Dec 2026): the member's own number; one request is open already; less than 90 days since the last. */
  | 'PHONE_SAME'
  | 'PHONE_CHANGE_WAITING'
  | 'PHONE_CHANGE_TOO_SOON'
  /** The request was decided or taken back meanwhile. */
  | 'PHONE_CHANGE_GONE'
  /** RERA number (Phase 2.6): has the badge already; one is being checked; decided meanwhile; another account has its badge. */
  | 'RERA_SAME'
  | 'RERA_WAITING'
  | 'RERA_GONE'
  | 'RERA_TAKEN'
  /** Demo invite: wrong, ended, over or used up, or for another role. */
  | 'INVITE_NOT_VALID'
  /** Into the team of a company (Phase 6.4): the invite went to another email. */
  | 'TEAM_INVITE_EMAIL'
  /** Registration: Terms / Privacy changed while the page was open; agree to the new version. */
  | 'POLICY_CHANGED'
  /** The copy of the data is not ready, or its days are over (Phase 10.7). */
  | 'DATA_NOT_READY'
  /** Delete account: phone or email did not match this account. */
  | 'DELETE_DETAILS_WRONG'
  /** Super Admin and staff accounts are not closed from Settings. */
  | 'DELETE_NOT_ALLOWED'
  /** Email change: the new email is the member's own email already. */
  | 'EMAIL_SAME'
  /** Email change: the check of the current email is too old or used; start again from step 1. */
  | 'EMAIL_CHANGE_RESTART';

export class AuthError extends HttpException {
  constructor(
    readonly code: AuthErrorCode,
    status: HttpStatus,
    extra: { attemptsLeft?: number } = {},
  ) {
    super({ statusCode: status, code, ...extra }, status);
  }
}
