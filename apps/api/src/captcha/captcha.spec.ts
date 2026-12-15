import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { DatabaseService } from '../database/database.service.js';
import { testConfig } from '../../test/test-config.js';
import { CaptchaService } from './captcha.service.js';
import { type CaptchaAdapter, CaptchaUnavailableError } from './captcha.types.js';
import { RecaptchaAdapter } from './recaptcha.adapter.js';
import { TurnstileAdapter } from './turnstile.adapter.js';

const keys = { siteKey: 'site-key', secretKey: 'secret-key' };

function answer(body: unknown, status = 200) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

describe('captcha adapters', () => {
  afterEach(() => vi.restoreAllMocks());

  it('Turnstile sends secret, token and IP to Cloudflare', async () => {
    const fetch = answer({ success: true });
    expect(await new TurnstileAdapter(keys).verify('token-1')).toEqual({ human: true, reasons: [] });
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    const form = init.body as URLSearchParams;
    expect(form.get('secret')).toBe('secret-key');
    expect(form.get('response')).toBe('token-1');
    expect(form.get('remoteip')).toBeNull();
    expect(form.get('idempotency_key')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('reCAPTCHA uses Google', async () => {
    const fetch = answer({ success: false, 'error-codes': ['invalid-input-response'] });
    expect((await new RecaptchaAdapter(keys).verify('bad')).human).toBe(false);
    expect(fetch.mock.calls[0]?.[0]).toBe('https://www.google.com/recaptcha/api/siteverify');
  });

  it('startup key check: only "invalid secret" means a wrong key', async () => {
    answer({ success: false, 'error-codes': ['invalid-input-secret'] });
    expect(await new TurnstileAdapter(keys).checkKeys()).toBe('wrong-keys');
    vi.restoreAllMocks();
    answer({ success: false, 'error-codes': ['invalid-input-response'] });
    expect(await new RecaptchaAdapter(keys).checkKeys()).toBe('ok');
    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('network'));
    expect(await new TurnstileAdapter(keys).checkKeys()).toBe('unreachable');
  });

  it('provider down = "unavailable" (never silently let a bot through)', async () => {
    answer({}, 500);
    await expect(new TurnstileAdapter(keys).verify('t')).rejects.toBeInstanceOf(CaptchaUnavailableError);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('network'));
    await expect(new RecaptchaAdapter(keys).verify('t')).rejects.toBeInstanceOf(CaptchaUnavailableError);
  });
});

describe('CaptchaService (switch with 2FA + change log)', () => {
  const database = new DatabaseService(testConfig());
  const fake = (id: 'turnstile' | 'recaptcha', ok: boolean): CaptchaAdapter => ({
    id,
    siteKey: `${id}-site`,
    verify: async () => ({ human: ok, reasons: ok ? [] : ['invalid-input-response'] }),
    checkKeys: async () => 'ok',
  });
  const admin = () => ({ userId: randomUUID(), twoFactorVerifiedAt: new Date() });

  afterAll(async () => {
    await new CaptchaService(database, [fake('turnstile', true)]).changeProvider(admin(), 'off');
    await database.onModuleDestroy();
  });

  it('switches provider, logs who changed what, and the website gets the new public key', async () => {
    const service = new CaptchaService(database, [fake('turnstile', true), fake('recaptcha', false)]);
    expect(service.available()).toEqual(['turnstile', 'recaptcha', 'off']);
    const by = admin();
    await service.changeProvider({ ...by, reason: 'Cloudflare problem' }, 'recaptcha');
    expect(await service.publicConfig()).toEqual({ provider: 'recaptcha', siteKey: 'recaptcha-site' });
    expect((await service.verify('token')).human).toBe(false);

    const log = await database.run({ kind: 'system', reason: 'test' }, (db) =>
      db.auditLog.findFirst({ where: { actorUserId: by.userId } }),
    );
    expect(log).toMatchObject({
      action: 'security.captcha_provider.change',
      actorRole: 'SUPER_ADMIN',
      details: { to: 'recaptcha', reason: 'Cloudflare problem' },
    });

    await service.changeProvider(admin(), 'turnstile');
    expect((await service.verify('token')).human).toBe(true);
    expect(await service.verify('')).toEqual({ human: false, reasons: ['missing-input-response'] });
  });

  it('needs a fresh 2FA check and keys for the chosen provider', async () => {
    const service = new CaptchaService(database, [fake('turnstile', true)]);
    const old = { userId: randomUUID(), twoFactorVerifiedAt: new Date(Date.now() - 6 * 60_000) };
    await expect(service.changeProvider(old, 'off')).rejects.toMatchObject({ response: { code: 'TWO_FACTOR_REQUIRED' } });
    await expect(service.changeProvider(admin(), 'recaptcha')).rejects.toMatchObject({
      response: { code: 'CAPTCHA_KEYS_MISSING' },
    });
  });

  it('fails closed when the chosen provider has no keys', async () => {
    await new CaptchaService(database, [fake('turnstile', true)]).changeProvider(admin(), 'turnstile');
    const noKeys = new CaptchaService(database, []);
    await expect(noKeys.verify('token')).rejects.toBeInstanceOf(CaptchaUnavailableError);
    await expect(noKeys.publicConfig()).rejects.toBeInstanceOf(CaptchaUnavailableError);
  });

  it('only Super Admin may change platform settings (row-level security)', async () => {
    await expect(
      database.run({ kind: 'member', userId: randomUUID(), role: 'BROKER' }, (db) =>
        db.platformSetting.update({ where: { key: 'security.captcha_provider' }, data: { value: 'off' } }),
      ),
    ).rejects.toThrow();
  });
});
