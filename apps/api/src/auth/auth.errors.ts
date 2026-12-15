import { HttpException, HttpStatus } from '@nestjs/common';

/** Stable codes; the website shows the right sentence in the member's language. */
export type AuthErrorCode =
  | 'NOT_LOGGED_IN'
  | 'ACCOUNT_NOT_FOUND'
  | 'ACCOUNT_CLOSED'
  | 'TWO_FACTOR_REQUIRED'
  | 'OTP_EXPIRED';

export class AuthError extends HttpException {
  constructor(
    readonly code: AuthErrorCode,
    status: HttpStatus,
  ) {
    super({ statusCode: status, code }, status);
  }
}
