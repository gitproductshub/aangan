import type { CaptchaKeys } from '../config.js';
import type { CaptchaAdapter, CaptchaCheck } from './captcha.types.js';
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

  // The visitor's IP is not sent (it is optional): behind Vercel + Render the IP the API sees can differ from the one
  // that solved the check (mobile data, IPv4 / IPv6), and a mismatch must never block a real person (16 Dec staging).
  async verify(token: string): Promise<CaptchaCheck> {
    const answer = await siteVerify(VERIFY_URL, {
      secret: this.keys.secretKey,
      response: token,
    });
    return { human: answer.success, reasons: answer.errorCodes };
  }

  checkKeys(): Promise<KeyCheck> {
    return checkSecret(VERIFY_URL, this.keys.secretKey);
  }
}
