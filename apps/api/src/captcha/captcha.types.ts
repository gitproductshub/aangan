import type { KeyCheck } from '../common/key-check.js';

/** Captcha providers (V5-25). "off" = no captcha (Super Admin emergency switch). */
export const CAPTCHA_PROVIDERS = ['turnstile', 'recaptcha', 'off'] as const;
export type CaptchaProviderId = (typeof CAPTCHA_PROVIDERS)[number];

export class CaptchaUnavailableError extends Error {}

/** One captcha provider. A new provider later = one new class like this, added to the list in captcha.module.ts. */
/** Answer of a captcha check. reasons = the provider's own error codes (e.g. "timeout-or-duplicate"); never the token. */
export interface CaptchaCheck {
  human: boolean;
  reasons: string[];
}

export interface CaptchaAdapter {
  readonly id: Exclude<CaptchaProviderId, 'off'>;
  /** Public key the browser widget needs. */
  readonly siteKey: string;
  /** human = solved; reasons = the provider's error codes. Throws CaptchaUnavailableError if it cannot be reached. */
  verify(token: string): Promise<CaptchaCheck>;
  /** Startup check: is the secret key accepted by the provider? */
  checkKeys(): Promise<KeyCheck>;
}

export const CAPTCHA_ADAPTERS = Symbol('CAPTCHA_ADAPTERS');
