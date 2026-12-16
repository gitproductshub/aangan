import 'reflect-metadata';
import { createHash, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { normalizeEmail } from '../src/common/email.js';
import { testConfig } from './test-config.js';

const CLIENT = 'e2e-client.apps.googleusercontent.com';

/**
 * A local stand-in for Google's token endpoint (only a developer machine / CI may point there; config.ts). Each test
 * says which Google account "chose" the next code; the stand-in checks the client secret and the PKCE verifier.
 */
class FakeGoogleToken {
  private server!: Server;
  private codes = new Map<string, { claims: Record<string, unknown>; challenge: string }>();
  url = '';

  async start(): Promise<void> {
    this.server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c: Buffer) => (raw += c.toString()));
      req.on('end', () => {
        const body = new URLSearchParams(raw);
        const entry = this.codes.get(body.get('code') ?? '');
        const verifier = createHash('sha256').update(body.get('code_verifier') ?? '').digest('base64url');
        res.setHeader('Content-Type', 'application/json');
        if (body.get('client_id') !== CLIENT || body.get('client_secret') !== 'e2e-secret') {
          res.statusCode = 401;
          return res.end(JSON.stringify({ error: 'invalid_client' }));
        }
        if (!entry || entry.challenge !== verifier) {
          res.statusCode = 400;
          return res.end(JSON.stringify({ error: 'invalid_grant' }));
        }
        this.codes.delete(body.get('code') ?? '');
        const payload = Buffer.from(JSON.stringify(entry.claims)).toString('base64url');
        res.end(JSON.stringify({ id_token: `e30.${payload}.sig`, access_token: 'x' }));
      });
    });
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/token`;
  }

  /** Google's account chooser was used: returns the code Google would send back with the browser. */
  choose(googleUrl: string, account: { sub: string; email: string; verified?: boolean }): string {
    const p = new URL(googleUrl).searchParams;
    const code = randomUUID();
    this.codes.set(code, {
      challenge: p.get('code_challenge') ?? '',
      claims: {
        iss: 'https://accounts.google.com',
        aud: CLIENT,
        exp: Math.floor(Date.now() / 1000) + 300,
        nonce: p.get('nonce'),
        sub: account.sub,
        email: account.email,
        email_verified: account.verified ?? true,
      },
    });
    return code;
  }

  stop(): Promise<void> {
    return new Promise((resolve) => this.server.close(() => resolve()));
  }
}

// Google login (V3-2, V4-10; Phase 1.6) end to end through the API: start -> Google -> callback -> session.
describe('Login with Google (e2e)', () => {
  let app: INestApplication;
  let admin: pg.Client;
  const google = new FakeGoogleToken();
  const http = () => request(app.getHttpServer());

  const setCookies = (res: request.Response): string[] => {
    const raw = res.headers['set-cookie'] as unknown;
    return Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  };
  const cookie = (res: request.Response, name: string) => setCookies(res).find((c) => c.startsWith(`${name}=`));
  const pair = (res: request.Response, name: string) => cookie(res, name)?.split(';')[0] ?? '';

  const member = async (email: string, extra: { role?: string; status?: string } = {}) => {
    const id = randomUUID();
    await admin.query(
      `INSERT INTO users (id, role, status, full_name, email, email_normalized, updated_at)
       VALUES ($1, $2, $3, 'Sita Shah', $4, $5, now())`,
      [id, extra.role ?? 'CUSTOMER', extra.status ?? 'ACTIVE', email, normalizeEmail(email)],
    );
    return id;
  };

  /** Full round: start (with captcha), Google picks an account, callback. Returns the callback answer. */
  const loginWith = async (account: { sub: string; email: string; verified?: boolean }, rememberMe = false) => {
    const start = await http().post('/api/v1/auth/google/start').send({ captchaToken: '', rememberMe, locale: 'gu' }).expect(200);
    const flow = pair(start, 'aangan_gflow');
    expect(cookie(start, 'aangan_gflow')).toContain('Max-Age=600');
    const state = new URL(start.body.url).searchParams.get('state');
    const code = google.choose(start.body.url, account);
    return http()
      .get(`/api/v1/auth/google/callback?state=${state}&code=${code}&scope=email+profile+openid&authuser=0&prompt=consent`)
      .set('Cookie', flow)
      .set('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140 Safari/537.36')
      .expect(303);
  };

  beforeAll(async () => {
    await google.start();
    app = await createApp(
      testConfig({
        GOOGLE_CLIENT_ID: CLIENT,
        GOOGLE_CLIENT_SECRET: 'e2e-secret',
        GOOGLE_REDIRECT_URI: 'http://localhost:3000/api/v1/auth/google/callback',
        GOOGLE_TOKEN_URL: google.url,
        // Cloudflare's public TESTING pair "always fails" (developers.cloudflare.com/turnstile/troubleshooting/testing).
        TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
        TURNSTILE_SECRET_KEY: '2x0000000000000000000000000000000AA',
      }),
    );
    await app.init();
    admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
    // Captcha off for the flow tests (the real Turnstile widget + check run in the browser E2E); on in the last test.
    await setCaptcha('off');
  });
  const setCaptcha = (provider: 'off' | 'turnstile') =>
    app.get(CaptchaService).changeProvider({ userId: randomUUID(), twoFactorVerifiedAt: new Date() }, provider);

  afterAll(async () => {
    await admin.end();
    await app.close();
    await google.stop();
  });

  it('existing account: logged in, Google id linked, email verified, audit "google", Remember me kept through Google', async () => {
    const email = `g-${randomUUID()}@example.com`;
    const id = await member(email);
    const res = await loginWith({ sub: `sub-${id}`, email }, true);
    expect(res.headers.location).toBe('/app');
    expect(cookie(res, 'aangan_sid')).toContain(`Max-Age=${7 * 24 * 60 * 60}`);
    expect(cookie(res, 'aangan_gflow')).toContain('Max-Age=0');
    const me = await http().get('/api/v1/auth/me').set('Cookie', pair(res, 'aangan_sid')).expect(200);
    expect(me.body).toMatchObject({ id, sessionKind: 'remembered' });

    const user = (await admin.query('SELECT * FROM users WHERE id = $1', [id])).rows[0];
    expect(user.email_verified_at).not.toBeNull();
    expect(user.google_subject_hash).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(user.google_subject_hash).not.toContain(`sub-${id}`);
    const audit = await admin.query(`SELECT details FROM audit_logs WHERE actor_user_id = $1 AND action = 'auth.login'`, [id]);
    expect(audit.rows[0].details).toMatchObject({ method: 'google', googleLinked: true, deviceKind: 'COMPUTER' });
  });

  it('Gmail dots / capitals find the same account; later the Google id finds it even after an email change', async () => {
    const id = await member(`sita.shah.${randomUUID().slice(0, 8)}@gmail.com`);
    const { rows } = await admin.query('SELECT email FROM users WHERE id = $1', [id]);
    const res = await loginWith({ sub: `sub-${id}`, email: rows[0].email.replace('sita.shah.', 'SitaShah').toUpperCase() });
    expect(res.headers.location).toBe('/app');
    const again = await loginWith({ sub: `sub-${id}`, email: `new-${randomUUID()}@gmail.com` });
    expect(again.headers.location).toBe('/app');
  });

  it('no account / closed / staff / unverified Google email / other Google account: back to /login with the reason', async () => {
    expect((await loginWith({ sub: randomUUID(), email: `nobody-${randomUUID()}@example.com` })).headers.location).toBe(
      '/login?google=ACCOUNT_NOT_FOUND',
    );
    const closed = `c-${randomUUID()}@example.com`;
    await member(closed, { status: 'CLOSED' });
    expect((await loginWith({ sub: randomUUID(), email: closed })).headers.location).toBe('/login?google=ACCOUNT_CLOSED');
    const staff = `s-${randomUUID()}@example.com`;
    await member(staff, { role: 'STAFF' });
    expect((await loginWith({ sub: randomUUID(), email: staff })).headers.location).toBe('/login?google=TWO_FACTOR_REQUIRED');
    const unverified = `u-${randomUUID()}@example.com`;
    await member(unverified);
    expect((await loginWith({ sub: randomUUID(), email: unverified, verified: false })).headers.location).toBe(
      '/login?google=GOOGLE_EMAIL_NOT_VERIFIED',
    );
    const linked = `l-${randomUUID()}@example.com`;
    const id = await member(linked);
    await loginWith({ sub: `first-${id}`, email: linked });
    expect((await loginWith({ sub: `second-${id}`, email: linked })).headers.location).toBe('/login?google=GOOGLE_ACCOUNT_MISMATCH');
  });

  it('cancel on Google, a missing / foreign flow cookie or a wrong state never log in', async () => {
    const start = await http().post('/api/v1/auth/google/start').send({ captchaToken: '', rememberMe: false }).expect(200);
    const state = new URL(start.body.url).searchParams.get('state');
    const flow = pair(start, 'aangan_gflow');
    const cancel = await http().get(`/api/v1/auth/google/callback?state=${state}&error=access_denied`).set('Cookie', flow).expect(303);
    expect(cancel.headers.location).toBe('/login?google=GOOGLE_CANCELLED');
    expect(cookie(cancel, 'aangan_sid')).toBeUndefined();

    const email = `x-${randomUUID()}@example.com`;
    await member(email);
    const code = google.choose(start.body.url, { sub: randomUUID(), email });
    // Without the browser's own flow cookie (login CSRF: someone else's link).
    const noCookie = await http().get(`/api/v1/auth/google/callback?state=${state}&code=${code}`).expect(303);
    expect(noCookie.headers.location).toBe('/login?google=GOOGLE_FAILED');
    const wrongState = await http().get(`/api/v1/auth/google/callback?state=abc&code=${code}`).set('Cookie', flow).expect(303);
    expect(wrongState.headers.location).toBe('/login?google=GOOGLE_FAILED');
    expect(cookie(wrongState, 'aangan_sid')).toBeUndefined();
  });

  it('start needs a passed security check when captcha is on (V5-25), and checks its input', async () => {
    await setCaptcha('turnstile');
    try {
      for (const captchaToken of [undefined, 'XXXX.DUMMY.TOKEN.XXXX']) {
        const res = await http().post('/api/v1/auth/google/start').send({ rememberMe: false, captchaToken });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('CAPTCHA_FAILED');
        expect(cookie(res, 'aangan_gflow')).toBeUndefined();
      }
    } finally {
      await setCaptcha('off');
    }
    await http().post('/api/v1/auth/google/start').send({ rememberMe: 'yes' }).expect(400);
  });
});
