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
  | 'GOOGLE_ACCOUNT_MISMATCH';

export class AuthError extends HttpException {
  constructor(
    readonly code: AuthErrorCode,
    status: HttpStatus,
  ) {
    super({ statusCode: status, code }, status);
  }
}
