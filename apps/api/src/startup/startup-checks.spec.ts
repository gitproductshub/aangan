import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import type { CaptchaAdapter } from '../captcha/captcha.types.js';
import type { KeyCheck } from '../common/key-check.js';
import type { EmailAdapter } from '../messaging/messaging.types.js';
import { checkStartup } from './startup-checks.js';

const email = (id: 'brevo' | 'smtp', result: KeyCheck): EmailAdapter => ({
  id,
  send: async () => undefined,
  checkKeys: async () => result,
});
const captcha = (result: KeyCheck): CaptchaAdapter => ({
  id: 'turnstile',
  siteKey: 'site',
  verify: async () => ({ human: true, reasons: [] }),
  checkKeys: async () => result,
});
const db = (ok: boolean) => ({ ping: async () => ok });

describe('startup check (owner rule 15 Dec)', () => {
  it('all good: no failures, no warnings', async () => {
    expect(await checkStartup({ database: db(true), email: [email('brevo', 'ok')], captcha: [captcha('ok')] })).toEqual({
      failures: [],
      warnings: [],
    });
  });

  it('names every wrong setting (never a value) so the deploy fails', async () => {
    const report = await checkStartup({
      database: db(false),
      email: [email('brevo', 'wrong-keys')],
      captcha: [captcha('wrong-keys')],
    });
    expect(report.failures).toEqual([
      'DATABASE_URL (cannot connect, or the database role aangan_app cannot be used)',
      'BREVO_SMTP_LOGIN / BREVO_SMTP_KEY (Brevo refused the key)',
      'TURNSTILE_SECRET_KEY (Cloudflare Turnstile refused the key)',
    ]);
  });

  it('a provider that cannot be reached is only a warning (an outage must not block a deploy)', async () => {
    const broken: EmailAdapter = { id: 'smtp', send: async () => undefined, checkKeys: () => Promise.reject(new Error('x')) };
    const report = await checkStartup({ database: db(true), email: [broken], captcha: [captcha('unreachable')] });
    expect(report.failures).toEqual([]);
    expect(report.warnings).toHaveLength(2);
  });
});
