import type { Messages } from '../i18n/messages';
import type { ApiResult } from './api';
import { otpErrorText } from './otp-errors';

/** Login answers in simple words, in the member's language (OTP answers come from otpErrorText). */
export function loginErrorText(m: Messages, result: Extract<ApiResult<unknown>, { ok: false }>): string {
  switch (result.error.code) {
    case 'ACCOUNT_NOT_FOUND':
      return m.login.noAccount;
    case 'ACCOUNT_CLOSED':
      return m.login.closed;
    case 'TWO_FACTOR_REQUIRED':
      return m.login.twoFactor;
    case 'LOGIN_METHOD_OFF':
      return m.login.methodOff;
    case 'GOOGLE_CANCELLED':
      return m.login.googleCancelled;
    case 'GOOGLE_FAILED':
      return m.login.googleFailed;
    case 'GOOGLE_EMAIL_NOT_VERIFIED':
      return m.login.googleNotVerified;
    case 'GOOGLE_ACCOUNT_MISMATCH':
      return m.login.googleMismatch;
    default:
      return otpErrorText(m.otp, result);
  }
}
