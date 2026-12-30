import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import type { EmailMessage } from '../src/messaging/messaging.types.js';
import { MessagingService } from '../src/messaging/messaging.service.js';
import { TranslationService } from '../src/translation/translation.service.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const KEYS = {
  RATE_LIMIT_PER_ACCOUNT: '100000',
  RATE_LIMIT_PER_IP: '100000',
  RATE_LIMIT_OTP_SEND: '100000',
  SMTP_HOST: 'mail.example.com',
  SMTP_PORT: '465',
  SMTP_USER: 'no-reply@example.com',
  SMTP_PASSWORD: 'x'.repeat(12),
  SMTP_FROM: 'Aangan <no-reply@example.com>',
  BREVO_SMTP_LOGIN: 'login@example.com',
  BREVO_SMTP_KEY: 'y'.repeat(12),
  BREVO_FROM: 'Aangan <hello@example.com>',
  TURNSTILE_SITE_KEY: 'turnstile-site',
  TURNSTILE_SECRET_KEY: 'turnstile-secret',
  RECAPTCHA_SITE_KEY: 'recaptcha-site',
  RECAPTCHA_SECRET_KEY: 'recaptcha-secret',
  GEMINI_API_KEY: 'gemini-key',
  AZURE_TRANSLATE_KEY: 'azure-key',
  AZURE_TRANSLATE_REGION: 'centralindia',
};
const START = { method: 'email', email: 'smtp', remember: '7', captcha: 'turnstile', translation: 'gemini' };
const WHY = 'The old one is down';

// Super Admin > Aangan control > "Login and OTP" (V5-20, V5-25, V5-26, V5-27; Phase 10.3).
describe('Login and OTP settings (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let admin: Person;
  const send = (path: string, body: object, who: { cookies: string[] } = admin) => request(app.getHttpServer()).post(`/api/v1/admin/login${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const get = (path = '', who: { cookies: string[] } | null = admin) => request(app.getHttpServer()).get(`/api/v1/${path || 'admin/login'}`).set('Cookie', who?.cookies[0] ?? '');
  const view = async () => (await get().expect(200)).body;
  const change = (what: string, value: string, reason = WHY) => send('', { what, value, reason });
  const clean = () => db.query(`DELETE FROM platform_settings WHERE key IN ('login.method', 'login.email_provider', 'security.login_session', 'security.captcha_provider', 'translation.provider')`);
  const start = async (extra: Record<string, string> = {}) => {
    await app?.close();
    app = await createApp(testConfig({ ...KEYS, ...extra }));
    await app.init();
  };
  /** No company is asked in tests: each one says this about our key. */
  const companies = () => [...app.get(MessagingService).emailAdapters(), ...app.get(CaptchaService).configuredAdapters(), ...['gemini', 'azure'].flatMap((id) => app.get(TranslationService).adapter(id) ?? [])];
  const keysAre = (answer: 'ok' | 'wrong-keys' | 'unreachable') => companies().forEach((c) => vi.spyOn(c, 'checkKeys').mockResolvedValue(answer));

  beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, testConfig().hashSecret, { role: 'SUPER_ADMIN', name: 'Owner One' });
  });
  beforeEach(async () => {
    await clean();
    await start();
    await db.query('UPDATE sessions SET two_factor_verified_at = now() WHERE user_id = $1', [admin.id]);
    keysAre('ok');
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    await clean();
    await db.end();
    await app.close();
  });

  it('shows what is in force, how Aangan came, and only companies that have their keys', async () => {
    expect(await view()).toEqual({
      now: START,
      defaults: START,
      can: { method: ['email'], email: ['smtp', 'brevo'], captcha: ['turnstile', 'recaptcha', 'off'], translation: ['gemini', 'azure', 'off'] },
      siteKeys: { turnstile: 'turnstile-site', recaptcha: 'recaptcha-site' },
    });
    await start({ SMTP_HOST: '', SMTP_PORT: '', SMTP_USER: '', SMTP_PASSWORD: '', SMTP_FROM: '', RECAPTCHA_SITE_KEY: '', RECAPTCHA_SECRET_KEY: '', GEMINI_API_KEY: '', AZURE_TRANSLATE_KEY: '' });
    const { now, defaults, can } = await view();
    expect([now, defaults]).toEqual([{ ...START, email: 'brevo', translation: 'off' }, { ...START, email: 'brevo', translation: 'off' }]);
    expect(can).toEqual({ method: ['email'], email: ['brevo'], captcha: ['turnstile', 'off'], translation: ['off'] });
    for (const [what, value] of [['email', 'smtp'], ['captcha', 'recaptcha'], ['translation', 'gemini']] as const) expect((await change(what, value).expect(400)).body.code).toBe('COMPANY_NO_KEY');
  });

  it('only Super Admin with a fresh code and a reason; each change counts at once and stands in the change log', async () => {
    const { hashSecret } = testConfig();
    const others = [await memberWithSessions(db, hashSecret, { role: 'BROKER' }), await staffWith(db, hashSecret, [])];
    for (const who of others) {
      await get('', who).expect(403);
      await send('', { what: 'remember', value: '30', reason: WHY }, who).expect(403);
      await send('/reset', { reason: WHY }, who).expect(403);
      await send('/test-email', { provider: 'brevo' }, who).expect(403);
      await send('/test-captcha', { provider: 'recaptcha', token: 't' }, who).expect(403);
    }
    await get('', null).expect(401);
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '10 minutes' WHERE user_id = $1`, [admin.id]);
    expect((await change('remember', '30').expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    expect((await send('/reset', { reason: WHY }).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    await db.query('UPDATE sessions SET two_factor_verified_at = now() WHERE user_id = $1', [admin.id]);
    for (const bad of [{ what: 'remember', value: '30' }, { what: 'something', value: '30', reason: WHY }, { what: 'remember', value: 30, reason: WHY }]) await send('', bad).expect(400);

    await change('remember', '30').expect(204);
    await change('email', 'brevo').expect(204);
    await change('captcha', 'recaptcha').expect(204);
    await change('translation', 'azure').expect(204);
    expect((await view()).now).toEqual({ method: 'email', email: 'brevo', remember: '30', captcha: 'recaptcha', translation: 'azure' });
    expect((await get('captcha/config', null).expect(200)).body).toEqual({ provider: 'recaptcha', siteKey: 'recaptcha-site' });
    expect(await app.get(MessagingService).emailProvider()).toBe('brevo');
    expect((await app.get(TranslationService).active())?.id).toBe('azure');
    const { rows } = await db.query(`SELECT action, details FROM audit_logs WHERE actor_user_id = $1 AND action <> 'admin.request' ORDER BY id`, [admin.id]);
    expect(rows.map((r) => [r.action, r.details.reason])).toEqual(['security.login_session.change', 'login.email_provider.change', 'security.captcha_provider.change', 'translation.provider.change'].map((a) => [a, WHY]));

    // Everything as Aangan came, in one step; a second time there is nothing to write down.
    await send('/reset', { reason: 'As it was before' }).expect(204);
    await send('/reset', { reason: 'As it was before' }).expect(204);
    expect((await view()).now).toEqual(START);
    expect((await db.query(`SELECT 1 FROM audit_logs WHERE actor_user_id = $1 AND action <> 'admin.request'`, [admin.id])).rowCount).toBe(8);
  });

  it('a company that refuses our key or is not there never takes over; "Off" needs no company', async () => {
    for (const answer of ['wrong-keys', 'unreachable'] as const) {
      keysAre(answer);
      for (const [what, value] of [['email', 'brevo'], ['captcha', 'recaptcha'], ['translation', 'azure']] as const) expect((await change(what, value).expect(400)).body.code).toBe('COMPANY_NO_ANSWER');
    }
    expect((await view()).now).toEqual(START);
    await change('captcha', 'off').expect(204);
    await change('translation', 'off').expect(204);
    expect((await view()).now).toEqual({ ...START, captcha: 'off', translation: 'off' });
    await expect(app.get(TranslationService).fromEnglish(['You must be 18 years or older'], ['hi'])).rejects.toMatchObject({ code: 'TRANSLATE_OFF' });
  });

  it('phone login waits for an SMS company, email cannot be switched off; days from 1 to 365', async () => {
    for (const value of ['phone', 'both']) expect((await change('method', value).expect(400)).body.code).toBe('SMS_NOT_READY');
    for (const value of ['0', '366', '7.5', 'many']) expect((await change('remember', value).expect(400)).body.code).toBe('REMEMBER_DAYS_INVALID');
    expect((await change('email', 'off').expect(400)).body.code).toBe('COMPANY_NO_KEY');
    expect((await view()).now).toEqual(START);
  });

  it('a test email goes to himself through the chosen company, a test of the security check asks that company', async () => {
    const sent: [string, EmailMessage][] = [];
    for (const a of app.get(MessagingService).emailAdapters()) vi.spyOn(a, 'send').mockImplementation(async (m) => void sent.push([a.id, m]));
    const { to } = (await send('/test-email', { provider: 'brevo' }).expect(201)).body;
    expect(sent).toEqual([['brevo', expect.objectContaining({ to, subject: 'Aangan test email' })]]);
    expect((await send('/test-email', { provider: 'gmail' }).expect(400)).body.code).toBe('COMPANY_NO_KEY');
    for (const a of app.get(MessagingService).emailAdapters()) vi.spyOn(a, 'send').mockRejectedValue(new Error('535'));
    expect((await send('/test-email', { provider: 'smtp' }).expect(400)).body.code).toBe('COMPANY_NO_ANSWER');

    const google = app.get(CaptchaService).configuredAdapters().find((a) => a.id === 'recaptcha');
    const verify = vi.spyOn(google!, 'verify').mockResolvedValueOnce({ human: true, reasons: [] }).mockResolvedValueOnce({ human: false, reasons: [] });
    await send('/test-captcha', { provider: 'recaptcha', token: 'solved' }).expect(204);
    expect(verify).toHaveBeenCalledWith('solved');
    expect((await send('/test-captcha', { provider: 'recaptcha', token: 'solved' }).expect(400)).body.code).toBe('COMPANY_NO_ANSWER');
    expect((await send('/test-captcha', { provider: 'off', token: 'solved' }).expect(400)).body.code).toBe('COMPANY_NO_KEY');
    expect((await view()).now).toEqual(START);
  });
});
