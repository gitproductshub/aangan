import { fill } from '../i18n/config';
import type { Messages } from '../i18n/messages';
import type { ApiResult } from './api';

/** Turns a server answer into one sentence in the member's language. */
export function otpErrorText(t: Messages['otp'], result: Extract<ApiResult<unknown>, { ok: false }>): string {
  const e = result.error;
  const minutes = Math.ceil((e.retryAfterSeconds ?? 60) / 60);
  switch (e.code) {
    case 'OTP_WRONG':
      return fill(t.wrong, { n: e.attemptsLeft ?? 0 });
    case 'OTP_EXPIRED':
      return t.expired;
    case 'OTP_TOO_SOON':
      return fill(t.tooSoon, { s: e.retryAfterSeconds ?? 30 });
    case 'OTP_HOURLY_LIMIT':
      return fill(t.hourly, { m: minutes });
    case 'OTP_LOCKED':
      return fill(t.locked, { m: minutes });
    // Rate limit (V5-24, owner rule 16 Dec): any route, in simple words with the wait.
    case 'TOO_MANY_REQUESTS':
      return fill(t.tooMany, { s: e.retryAfterSeconds ?? 60 });
    case 'EMAIL_DISPOSABLE':
      return t.disposable;
    case 'CAPTCHA_FAILED':
      return t.captcha;
    case 'NETWORK':
      return t.network;
    default:
      return result.status === 400 ? t.emailInvalid : t.unavailable;
  }
}
