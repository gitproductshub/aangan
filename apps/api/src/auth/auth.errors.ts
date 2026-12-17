import { HttpException, HttpStatus } from '@nestjs/common';

/** Stable codes; the website shows the right sentence in the member's language. */
export type AuthErrorCode =
  | 'NOT_LOGGED_IN'
  | 'ACCOUNT_NOT_FOUND'
  | 'ACCOUNT_CLOSED'
  | 'TWO_FACTOR_REQUIRED'
  | 'OTP_EXPIRED'
  /** Super Admin has switched login to phone only (V5-27); members log in with the phone. */
  | 'LOGIN_METHOD_OFF'
  /** This email's account is linked to a different Google account: log in with the email code. */
  | 'GOOGLE_ACCOUNT_MISMATCH'
  /** Registration: the email was not verified (no fresh code proof and no ticket from login). */
  | 'EMAIL_NOT_VERIFIED'
  /** Registration: an account already uses this email (Gmail dots / plus count as the same). */
  | 'EMAIL_TAKEN'
  /** Registration: an account already uses this +91 number (one number = one account, V5-20). */
  | 'PHONE_TAKEN'
  /** Registration: Terms / Privacy changed while the page was open; agree to the new version. */
  | 'POLICY_CHANGED'
  /** Delete account: phone or email did not match this account. */
  | 'DELETE_DETAILS_WRONG'
  /** Super Admin and staff accounts are not closed from Settings. */
  | 'DELETE_NOT_ALLOWED';

export class AuthError extends HttpException {
  constructor(
    readonly code: AuthErrorCode,
    status: HttpStatus,
  ) {
    super({ statusCode: status, code }, status);
  }
}
