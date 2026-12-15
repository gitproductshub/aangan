import { randomUUID } from 'node:crypto';
import type { CaptchaKeys } from '../config.js';
import type { CaptchaAdapter } from './captcha.types.js';
import type { KeyCheck } from '../common/key-check.js';
import { checkSecret, siteVerify } from './siteverify.js';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** Cloudflare Turnstile (V5-25: ON now). https://developers.cloudflare.com/turnstile/get-started/server-side-validation/ */
export class TurnstileAdapter implements CaptchaAdapter {
  readonly id = 'turnstile' as const;
  readonly siteKey: string;

  constructor(private readonly keys: CaptchaKeys) {
    this.siteKey = keys.siteKey;
  }

  async verify(token: string, ip: string | undefined): Promise<boolean> {
    const answer = await siteVerify(VERIFY_URL, {
      secret: this.keys.secretKey,
      response: token,
      remoteip: ip,
      idempotency_key: randomUUID(),
    });
    return answer.success;
  }

  checkKeys(): Promise<KeyCheck> {
    return checkSecret(VERIFY_URL, this.keys.secretKey);
  }
}
