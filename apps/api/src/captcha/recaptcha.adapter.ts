import type { CaptchaKeys } from '../config.js';
import type { CaptchaAdapter } from './captcha.types.js';
import type { KeyCheck } from '../common/key-check.js';
import { checkSecret, siteVerify } from './siteverify.js';

const VERIFY_URL = 'https://www.google.com/recaptcha/api/siteverify';

/** Google reCAPTCHA v2 ("I'm not a robot") - backup, OFF until Super Admin switches to it (V5-25). */
export class RecaptchaAdapter implements CaptchaAdapter {
  readonly id = 'recaptcha' as const;
  readonly siteKey: string;

  constructor(private readonly keys: CaptchaKeys) {
    this.siteKey = keys.siteKey;
  }

  async verify(token: string, ip: string | undefined): Promise<boolean> {
    const answer = await siteVerify(VERIFY_URL, {
      secret: this.keys.secretKey,
      response: token,
      remoteip: ip,
    });
    return answer.success;
  }

  checkKeys(): Promise<KeyCheck> {
    return checkSecret(VERIFY_URL, this.keys.secretKey);
  }
}
