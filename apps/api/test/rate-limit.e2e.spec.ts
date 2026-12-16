import 'reflect-metadata';
import { type INestApplication, Logger } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { testConfig } from './test-config.js';

// Rate limits (V5-24, owner rule 16 Dec): from the env, per IP and per logged-in session, 429 with a clear code.
// Invalid bodies are enough: the limit is counted before the body is checked, and no database is needed.
describe('rate limits', () => {
  let app: INestApplication;
  const alerts: string[] = [];

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation((message: unknown) => {
      alerts.push(String(message));
    });
    app = await createApp(
      testConfig({ RATE_LIMIT_OTP_SEND: '2', RATE_LIMIT_PER_IP: '5', RATE_LIMIT_PER_ACCOUNT: '3', APP_VERSION: 'rl' }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    vi.restoreAllMocks();
  });

  it('login / OTP: the stricter limit from the env, then 429 TOO_MANY_REQUESTS + seconds to wait + one alert', async () => {
    const send = () => request(app.getHttpServer()).post('/api/v1/otp/email/send').send({});
    expect((await send()).status).toBe(400);
    expect((await send()).status).toBe(400);
    for (let i = 0; i < 2; i++) {
      const blocked = await send();
      expect(blocked.status).toBe(429);
      expect(blocked.body).toMatchObject({ statusCode: 429, code: 'TOO_MANY_REQUESTS' });
      expect(blocked.body.retryAfterSeconds).toBeGreaterThan(0);
      expect(blocked.body.retryAfterSeconds).toBeLessThanOrEqual(60);
    }
    expect(alerts.filter((a) => a.startsWith('SUPER ADMIN ALERT: many login / OTP tries from IP '))).toHaveLength(1);
  });

  it('every other route: the per-IP limit; the health check is never limited', async () => {
    for (let i = 0; i < 5; i++) await request(app.getHttpServer()).get('/api/v1/auth/login-options').expect(200);
    const blocked = await request(app.getHttpServer()).get('/api/v1/auth/login-options').expect(429);
    expect(blocked.body.code).toBe('TOO_MANY_REQUESTS');
    expect(alerts.some((a) => a.includes('too many requests (possible scraping or bulk download)'))).toBe(true);
    for (let i = 0; i < 8; i++) await request(app.getHttpServer()).get('/api/v1/health').expect(200);
  });

  it('per logged-in session, from any IP: the per-account limit', async () => {
    const cookie = `aangan_sid=${'a'.repeat(43)}`;
    const session = (ip: string) =>
      request(app.getHttpServer()).get('/api/v1/auth/session').set('Cookie', cookie).set('X-Forwarded-For', ip);
    for (const ip of ['10.0.0.1', '10.0.0.2', '10.0.0.3']) expect((await session(ip)).status).toBe(200);
    expect((await session('10.0.0.4')).status).toBe(429);
  });
});

// Owner rule 16 Dec: many Indian users share one IP (CGNAT), so the IP limit is loose; behind Cloudflare the visitor
// IP comes from CF-Connecting-IP, but only when the server is set to trust it.
describe('rate limits: whose IP', () => {
  const hit = (app: INestApplication, cf: string) =>
    request(app.getHttpServer()).get('/api/v1/auth/login-options').set('CF-Connecting-IP', cf);

  it('TRUST_CF_CONNECTING_IP=true: each visitor IP counts on its own', async () => {
    const app = await createApp(testConfig({ RATE_LIMIT_PER_IP: '2', TRUST_CF_CONNECTING_IP: 'true' }));
    await app.init();
    for (const ip of ['1.1.1.1', '1.1.1.1', '2.2.2.2', '2.2.2.2']) expect((await hit(app, ip)).status).toBe(200);
    expect((await hit(app, '1.1.1.1')).status).toBe(429);
    await app.close();
  });

  it('not behind Cloudflare: a faked CF-Connecting-IP header changes nothing', async () => {
    const app = await createApp(testConfig({ RATE_LIMIT_PER_IP: '2' }));
    await app.init();
    expect((await hit(app, '1.1.1.1')).status).toBe(200);
    expect((await hit(app, '2.2.2.2')).status).toBe(200);
    expect((await hit(app, '3.3.3.3')).status).toBe(429);
    await app.close();
  });

  it('defaults are loose for shared IPs: 300 Send OTP / 3000 requests per minute per IP', () => {
    expect(testConfig().rateLimits).toMatchObject({ perIpPerMinute: 3000, otpSend: 300, perAccountPerMinute: 240 });
  });
});
