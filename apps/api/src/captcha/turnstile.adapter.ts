import { randomUUID } from 'node:crypto';
import type { CaptchaKeys } from '../config.js';
import type { CaptchaAdapter } from './captcha.types.js';
import { siteVerify } from './siteverify.js';

/** Cloudflare Turnstile (V5-25: ON now). https://developers.cloudflare.com/turnstile/get-started/server-side-validation/ */
export class TurnstileAdapter implements CaptchaAdapter {
  readonly id = 'turnstile' as const;
  readonly siteKey: string;

  constructor(private readonly keys: CaptchaKeys) {
    this.siteKey = keys.siteKey;
  }

  verify(token: string, ip: string | undefined): Promise<boolean> {
    return siteVerify('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      secret: this.keys.secretKey,
      response: token,
      remoteip: ip,
      idempotency_key: randomUUID(),
    });
  }
}
