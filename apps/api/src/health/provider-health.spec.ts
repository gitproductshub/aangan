import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CaptchaService } from '../captcha/captcha.service.js';
import type { KeyCheck } from '../common/key-check.js';
import type { GoogleOAuth } from '../auth/google-oauth.js';
import type { MessagingService } from '../messaging/messaging.service.js';
import { ProviderHealthService } from './provider-health.service.js';

const service = (captcha: 'turnstile' | 'off', captchaKey: KeyCheck, emailKey: KeyCheck | null, googleKey: KeyCheck | null = 'ok') =>
  new ProviderHealthService(
    {
      provider: async () => captcha,
      configuredAdapters: () => [{ id: 'turnstile', checkKeys: async () => captchaKey }],
    } as unknown as CaptchaService,
    {
      emailProvider: async () => (emailKey ? 'brevo' : null),
      emailAdapters: () => (emailKey ? [{ id: 'brevo', checkKeys: async () => emailKey }] : []),
    } as unknown as MessagingService,
    googleKey ? ({ checkKeys: async () => googleKey } as unknown as GoogleOAuth) : null,
  );

describe('hourly provider check (owner rule 16 Dec)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('pending until the first check, then ok / ok', async () => {
    const health = service('turnstile', 'ok', 'ok');
    expect(health.status()).toEqual({ captcha: 'pending', email: 'pending', google: 'pending' });
    expect(await health.check()).toEqual({ captcha: 'ok', email: 'ok', google: 'ok' });
    expect(health.status()).toEqual({ captcha: 'ok', email: 'ok', google: 'ok' });
  });

  it('refused key or no provider = fail, with a Super Admin alert in the log (names only)', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    expect(await service('turnstile', 'wrong-keys', null, 'wrong-keys').check()).toEqual({
      captcha: 'fail',
      email: 'fail',
      google: 'fail',
    });
    expect(error.mock.calls.map((c) => String(c[0]))).toEqual([
      'SUPER ADMIN ALERT: captcha provider check failed (key refused or not reachable)',
      'SUPER ADMIN ALERT: email provider check failed (key refused or not reachable)',
      'SUPER ADMIN ALERT: google provider check failed (key refused or not reachable)',
    ]);
  });

  it('not reachable = fail; captcha switched off by Super Admin = off', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    expect(await service('off', 'ok', 'unreachable', null).check()).toEqual({ captcha: 'off', email: 'fail', google: 'off' });
  });

  it('start() checks at once and then every hour', async () => {
    vi.useFakeTimers();
    const health = service('turnstile', 'ok', 'ok');
    const check = vi.spyOn(health, 'check');
    health.start();
    expect(check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(check).toHaveBeenCalledTimes(2);
    health.onModuleDestroy();
    vi.useRealTimers();
  });
});
