import { randomUUID } from 'node:crypto';
import { isBusyStatus, ProviderBusyError, withRetry } from '../common/retry.js';
import { CaptchaUnavailableError } from './captcha.types.js';

export interface SiteVerifyAnswer {
  success: boolean;
  errorCodes: string[];
}

/**
 * Both Turnstile and reCAPTCHA check a token with the same kind of call: POST form (secret, response)
 * to a "siteverify" address, answer { success, error-codes }.
 */
export async function siteVerify(url: string, fields: Record<string, string | undefined>): Promise<SiteVerifyAnswer> {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) if (v) body.set(k, v);
  // A token works once. Turnstile accepts the same token again with the same idempotency key, so a second try after a
  // network error is safe (https://developers.cloudflare.com/turnstile/get-started/server-side-validation/).
  body.set('idempotency_key', randomUUID());
  let res: Response;
  try {
    res = await withRetry(
      async () => {
        const answer = await fetch(url, { method: 'POST', body, signal: AbortSignal.timeout(5_000) });
        if (isBusyStatus(answer.status)) throw new ProviderBusyError(answer.status);
        return answer;
      },
      { retryable: () => true },
    );
  } catch (error) {
    throw new CaptchaUnavailableError(
      error instanceof ProviderBusyError ? `captcha provider answered ${error.status}` : 'captcha provider not reachable',
    );
  }
  if (!res.ok) throw new CaptchaUnavailableError(`captcha provider answered ${res.status}`);
  const data = (await res.json()) as { success?: unknown; 'error-codes'?: unknown };
  const codes = data['error-codes'];
  return {
    success: data.success === true,
    errorCodes: Array.isArray(codes) ? codes.filter((c): c is string => typeof c === 'string') : [],
  };
}

/** Startup check of a secret key: send a dummy token; the provider says "invalid secret" only when the key is wrong. */
export async function checkSecret(url: string, secret: string): Promise<'ok' | 'wrong-keys' | 'unreachable'> {
  try {
    const answer = await siteVerify(url, { secret, response: 'aangan-startup-key-check' });
    const wrong = answer.errorCodes.some((c) => c === 'invalid-input-secret' || c === 'missing-input-secret');
    return wrong ? 'wrong-keys' : 'ok';
  } catch {
    return 'unreachable';
  }
}
