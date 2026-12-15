import type { CaptchaKeys } from '../config.js';
import type { CaptchaAdapter } from './captcha.types.js';
import { siteVerify } from './siteverify.js';

/** Google reCAPTCHA v2 ("I'm not a robot") - backup, OFF until Super Admin switches to it (V5-25). */
export class RecaptchaAdapter implements CaptchaAdapter {
  readonly id = 'recaptcha' as const;
  readonly siteKey: string;

  constructor(private readonly keys: CaptchaKeys) {
    this.siteKey = keys.siteKey;
  }

  verify(token: string, ip: string | undefined): Promise<boolean> {
    return siteVerify('https://www.google.com/recaptcha/api/siteverify', {
      secret: this.keys.secretKey,
      response: token,
      remoteip: ip,
    });
  }
}
