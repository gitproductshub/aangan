import { HttpException, HttpStatus } from '@nestjs/common';

/** Every OTP answer carries a stable code; the website shows the right sentence in the member's language. */
export type OtpErrorCode =
  | 'OTP_TOO_SOON'
  | 'OTP_HOURLY_LIMIT'
  | 'OTP_LOCKED'
  | 'OTP_WRONG'
  | 'OTP_EXPIRED'
  | 'CAPTCHA_FAILED'
  /** Temporary / disposable email domain (V5-21). */
  | 'EMAIL_DISPOSABLE'
  | 'SERVICE_UNAVAILABLE';

export class OtpError extends HttpException {
  constructor(
    readonly code: OtpErrorCode,
    status: HttpStatus,
    extra: { retryAfterSeconds?: number; attemptsLeft?: number; reasons?: string[] } = {},
  ) {
    super({ statusCode: status, code, ...extra }, status);
  }

  static wait(code: 'OTP_TOO_SOON' | 'OTP_HOURLY_LIMIT' | 'OTP_LOCKED', ms: number): OtpError {
    return new OtpError(code, HttpStatus.TOO_MANY_REQUESTS, { retryAfterSeconds: Math.max(1, Math.ceil(ms / 1000)) });
  }
}
