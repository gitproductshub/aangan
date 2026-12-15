import type { KeyCheck } from '../common/key-check.js';

/** Captcha providers (V5-25). "off" = no captcha (Super Admin emergency switch). */
export const CAPTCHA_PROVIDERS = ['turnstile', 'recaptcha', 'off'] as const;
export type CaptchaProviderId = (typeof CAPTCHA_PROVIDERS)[number];

export class CaptchaUnavailableError extends Error {}

/** One captcha provider. A new provider later = one new class like this, added to the list in captcha.module.ts. */
export interface CaptchaAdapter {
  readonly id: Exclude<CaptchaProviderId, 'off'>;
  /** Public key the browser widget needs. */
  readonly siteKey: string;
  /** true = a human solved it. Throws CaptchaUnavailableError if the provider cannot be reached. */
  verify(token: string, ip: string | undefined): Promise<boolean>;
  /** Startup check: is the secret key accepted by the provider? */
  checkKeys(): Promise<KeyCheck>;
}

export const CAPTCHA_ADAPTERS = Symbol('CAPTCHA_ADAPTERS');
