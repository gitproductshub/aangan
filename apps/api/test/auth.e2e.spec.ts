import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { LoginMethodService } from '../src/auth/login-method.service.js';
import { LoginSessionSettingService } from '../src/auth/login-session.service.js';
import { createApp } from '../src/bootstrap.js';
import { keyedHash } from '../src/common/crypto.js';
import { normalizeEmail } from '../src/common/email.js';
import { testConfig } from './test-config.js';

const DAY = 24 * 60 * 60_000;

// Login with Email OTP + login session (V3-2, V4-10; owner rule 15 Dec / V5 point 26; admin idle V5-24).
describe('Login with Email OTP and the login session (e2e)', () => {
  let app: INestApplication;
  let admin: pg.Client;
  let config: ReturnType<typeof testConfig>;
  const superAdmin = randomUUID();
  const http = () => request(app.getHttpServer());

  /** A code for this email, as if it had just been emailed (sending itself is tested in otp.e2e). */
  const plantCode = async (email: string): Promise<string> => {
    const code = String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0');
    const target = keyedHash(config.hashSecret, 'otp-target-email', normalizeEmail(email));
    await admin.query(
      `INSERT INTO otp_challenges (id, purpose, channel, target_hash, code_hash, expires_at, created_at)
       VALUES ($1, 'LOGIN', 'EMAIL', $2, $3, now() + interval '5 minutes', now())`,
      [randomUUID(), target, keyedHash(config.hashSecret, 'otp-code', `${target}:LOGIN:${code}`)],
    );
    return code;
  };
  const member = async (extra: { role?: string; status?: string; demoEndsInDays?: number } = {}): Promise<{ id: string; email: string }> => {
    const id = randomUUID();
    const email = `login-${id}@example.com`;
    await admin.query(
      `INSERT INTO users (id, role, status, full_name, email, email_normalized, demo_ends_at, created_at, updated_at)
       VALUES ($1, $2, $3, 'Ramesh Patel', $4, $4, $5, now() - interval '3 days', now())`,
      [
        id,
        extra.role ?? 'BROKER',
        extra.status ?? 'ACTIVE',
        email,
        extra.demoEndsInDays === undefined ? null : new Date(Date.now() + extra.demoEndsInDays * 86_400_000 - 3_600_000),
      ],
    );
    return { id, email };
  };
  const login = async (email: string, rememberMe: boolean, status: number, cookie?: string) => {
    const code = await plantCode(email);
    const req = http().post('/api/v1/auth/login/email').set('User-Agent', 'Mozilla/5.0 (Linux; Android 14) Chrome/140 Mobile Safari/537.36');
    if (cookie) req.set('Cookie', cookie);
    return req.send({ email, code, rememberMe }).expect(status);
  };
  const setCookies = (res: request.Response): string[] => {
    const raw = res.headers['set-cookie'] as unknown;
    return Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  };
  const cookie = (res: request.Response, name: string) => setCookies(res).find((c) => c.startsWith(`${name}=`));
  const cookiePair = (res: request.Response, name: string) => cookie(res, name)?.split(';')[0] ?? '';
  const sessionOf = async (userId: string) =>
    (await admin.query('SELECT * FROM sessions WHERE user_id = $1 ORDER BY created_at DESC', [userId])).rows;

  beforeAll(async () => {
    config = testConfig();
    app = await createApp(config);
    await app.init();
    admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
  });

  afterAll(async () => {
    await admin.end();
    await app.close();
  });

  it('Remember me: 7-day cookie, session slides 7 days, /me answers, audit log written', async () => {
    const m = await member();
    const res = await login(m.email, true, 200);
    expect(res.body).toEqual({
      id: m.id,
      fullName: 'Ramesh Patel',
      email: m.email,
      role: 'BROKER',
      status: 'ACTIVE',
      sessionKind: 'remembered',
      demo: null,
      rowsPerPage: 20, rights: [],
      suspendedUntil: null,
    });

    const sid = cookie(res, 'aangan_sid') ?? '';
    expect(sid).toContain('HttpOnly');
    expect(sid).toContain('SameSite=Lax');
    expect(sid).toContain(`Max-Age=${7 * 24 * 60 * 60}`);
    expect(cookie(res, 'aangan_did')).toContain('Max-Age=');

    const [session] = await sessionOf(m.id);
    expect(session.remember_me).toBe(true);
    expect(session.expires_at.getTime() - session.created_at.getTime()).toBe(7 * DAY);
    // Only a hash of the token is stored.
    expect(session.token_hash).not.toBe(cookiePair(res, 'aangan_sid').split('=')[1]);

    const me = await http().get('/api/v1/auth/me').set('Cookie', cookiePair(res, 'aangan_sid')).expect(200);
    expect(me.body.id).toBe(m.id);

    const audit = await admin.query(`SELECT * FROM audit_logs WHERE actor_user_id = $1 AND action = 'auth.login'`, [m.id]);
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].details).toMatchObject({ method: 'email_otp', sessionKind: 'remembered', deviceKind: 'PHONE' });
    expect(JSON.stringify(audit.rows[0].details)).not.toContain(m.email);
    const user = await admin.query('SELECT email_verified_at FROM users WHERE id = $1', [m.id]);
    expect(user.rows[0].email_verified_at).not.toBeNull();
  });

  it('Remember me slides: using the app after a while gives 7 days again (cookie too)', async () => {
    const m = await member();
    const res = await login(m.email, true, 200);
    await admin.query(
      `UPDATE sessions SET last_seen_at = now() - interval '3 days', expires_at = now() + interval '4 days' WHERE user_id = $1`,
      [m.id],
    );
    const me = await http().get('/api/v1/auth/me').set('Cookie', cookiePair(res, 'aangan_sid')).expect(200);
    expect(cookie(me, 'aangan_sid')).toContain(`Max-Age=${7 * 24 * 60 * 60}`);
    const [session] = await sessionOf(m.id);
    expect(Math.abs(session.expires_at.getTime() - (Date.now() + 7 * DAY))).toBeLessThan(60_000);
  });

  it('7 days without use = logged out; the dead cookie is removed', async () => {
    const m = await member();
    const res = await login(m.email, true, 200);
    await admin.query(`UPDATE sessions SET expires_at = now() - interval '1 second' WHERE user_id = $1`, [m.id]);
    const me = await http().get('/api/v1/auth/me').set('Cookie', cookiePair(res, 'aangan_sid')).expect(401);
    expect(me.body.code).toBe('NOT_LOGGED_IN');
    expect(cookie(me, 'aangan_sid')).toContain('Max-Age=0');
  });

  it('Not ticked: cookie ends with the browser, session at most 1 day, never extended', async () => {
    const m = await member({ status: 'DEMO' });
    const res = await login(m.email, false, 200);
    expect(res.body.sessionKind).toBe('browser');
    expect(cookie(res, 'aangan_sid')).not.toContain('Max-Age');
    const [session] = await sessionOf(m.id);
    expect(session.remember_me).toBe(false);
    expect(session.expires_at.getTime() - session.created_at.getTime()).toBe(DAY);

    await admin.query(`UPDATE sessions SET last_seen_at = now() - interval '5 hours' WHERE user_id = $1`, [m.id]);
    const me = await http().get('/api/v1/auth/me').set('Cookie', cookiePair(res, 'aangan_sid')).expect(200);
    expect(cookie(me, 'aangan_sid')).toBeUndefined();
    const [after] = await sessionOf(m.id);
    expect(after.expires_at.getTime()).toBe(session.expires_at.getTime());
  });

  it('Super Admin changes "Remember me" days (fresh 2FA + change log); the next login uses it', async () => {
    const setting = app.get(LoginSessionSettingService);
    await expect(
      setting.change({ userId: superAdmin, twoFactorVerifiedAt: new Date(Date.now() - 10 * 60_000) }, 15),
    ).rejects.toMatchObject({ response: { code: 'TWO_FACTOR_REQUIRED' } });
    await expect(setting.change({ userId: superAdmin, twoFactorVerifiedAt: new Date() }, 0)).rejects.toMatchObject({
      response: { code: 'REMEMBER_DAYS_INVALID' },
    });
    try {
      await setting.change({ userId: superAdmin, twoFactorVerifiedAt: new Date(), reason: 'test' }, 15);
      const m = await member();
      const res = await login(m.email, true, 200);
      expect(cookie(res, 'aangan_sid')).toContain(`Max-Age=${15 * 24 * 60 * 60}`);
      const [session] = await sessionOf(m.id);
      expect(session.expires_at.getTime() - session.created_at.getTime()).toBe(15 * DAY);

      const log = await admin.query(
        `SELECT details FROM audit_logs WHERE actor_user_id = $1 AND action = 'security.login_session.change' ORDER BY created_at DESC LIMIT 1`,
        [superAdmin],
      );
      expect(log.rows[0].details).toMatchObject({ to: { rememberDays: 15 }, reason: 'test' });
    } finally {
      await setting.change({ userId: superAdmin, twoFactorVerifiedAt: new Date() }, 7);
    }
  });

  it('Login method (V5-27): email by default; phone needs an SMS provider; phone mode stops member email login only', async () => {
    const options = await http().get('/api/v1/auth/login-options').expect(200);
    expect(options.body).toEqual({ method: 'email', email: true, phone: false, google: true, signup: true });

    const method = app.get(LoginMethodService);
    const fresh = { userId: superAdmin, twoFactorVerifiedAt: new Date() };
    // No SMS provider is connected: phone and both cannot be chosen.
    await expect(method.change(fresh, 'phone')).rejects.toMatchObject({ response: { code: 'SMS_NOT_READY' } });
    await expect(method.change(fresh, 'both')).rejects.toMatchObject({ response: { code: 'SMS_NOT_READY' } });
    await expect(
      method.change({ userId: superAdmin, twoFactorVerifiedAt: new Date(Date.now() - 10 * 60_000) }, 'email'),
    ).rejects.toMatchObject({ response: { code: 'TWO_FACTOR_REQUIRED' } });

    // With a working SMS provider (simulated here only), Super Admin picks "phone".
    const ready = vi.spyOn(method, 'phoneReady').mockReturnValue(true);
    try {
      await method.change({ ...fresh, reason: 'test' }, 'phone');
      const phoneOnly = await http().get('/api/v1/auth/login-options').expect(200);
      expect(phoneOnly.body).toEqual({ method: 'phone', email: false, phone: true, google: true, signup: true });
      const m = await member();
      const res = await login(m.email, true, 403);
      expect(res.body.code).toBe('LOGIN_METHOD_OFF');
      expect(await sessionOf(m.id)).toHaveLength(0);
      const log = await admin.query(
        `SELECT details FROM audit_logs WHERE actor_user_id = $1 AND action = 'login.method.change' ORDER BY created_at DESC LIMIT 1`,
        [superAdmin],
      );
      expect(log.rows[0].details).toMatchObject({ to: 'phone', reason: 'test' });

      // The SMS provider goes away: login falls back to email, nobody is locked out.
      ready.mockReturnValue(false);
      const fallback = await http().get('/api/v1/auth/login-options').expect(200);
      expect(fallback.body).toEqual({ method: 'email', email: true, phone: false, google: true, signup: true });
      await login(m.email, true, 200);
    } finally {
      ready.mockRestore();
      await method.change(fresh, 'email');
    }
  });

  it('logout ends the session on the server and removes the cookie', async () => {
    const m = await member();
    const res = await login(m.email, true, 200);
    const sid = cookiePair(res, 'aangan_sid');
    const out = await http().post('/api/v1/auth/logout').set('Cookie', sid).expect(204);
    expect(cookie(out, 'aangan_sid')).toContain('Max-Age=0');
    await http().get('/api/v1/auth/me').set('Cookie', sid).expect(401);
    // The always-200 check says "nobody" and removes the dead cookie (no console error on a logged-out visit).
    const after = await http().get('/api/v1/auth/session').set('Cookie', sid).expect(200);
    expect(after.body).toEqual({ member: null });
    expect(cookie(after, 'aangan_sid')).toContain('Max-Age=0');
    expect((await http().get('/api/v1/auth/session').expect(200)).body).toEqual({ member: null });
    const [session] = await sessionOf(m.id);
    expect(session.revoke_reason).toBe('logout');
    await http().post('/api/v1/auth/logout').expect(401);
  });

  it('a new login on the same browser replaces the old session; same device is reused', async () => {
    const m = await member();
    const first = await login(m.email, true, 200);
    const both = `${cookiePair(first, 'aangan_sid')}; ${cookiePair(first, 'aangan_did')}`;
    const second = await login(m.email, false, 200, both);
    await http().get('/api/v1/auth/me').set('Cookie', cookiePair(first, 'aangan_sid')).expect(401);
    await http().get('/api/v1/auth/me').set('Cookie', cookiePair(second, 'aangan_sid')).expect(200);
    const live = await http().get('/api/v1/auth/session').set('Cookie', cookiePair(second, 'aangan_sid')).expect(200);
    expect(live.body.member.id).toBe(m.id);
    const devices = await admin.query('SELECT * FROM devices WHERE user_id = $1', [m.id]);
    expect(devices.rows).toHaveLength(1);
    expect(devices.rows[0].label).toBe('Chrome on Android');
  });

  it('account state (V5-22): a running demo shows its days; an ended demo is DEMO_EXPIRED at once; pending / blocked can log in', async () => {
    const running = await member({ status: 'DEMO', demoEndsInDays: 4 });
    const res = await login(running.email, false, 200);
    expect(res.body).toMatchObject({ status: 'DEMO', demo: { daysLeft: 4, totalDays: 7 } });
    const me = await http().get('/api/v1/auth/me').set('Cookie', cookiePair(res, 'aangan_sid')).expect(200);
    expect(me.body).toMatchObject({ status: 'DEMO', demo: { daysLeft: 4, totalDays: 7 } });

    // Demo end passed, though no job has written EXPIRED yet: the screens still see DEMO_EXPIRED (login allowed).
    const ended = await member({ status: 'DEMO', demoEndsInDays: -1 });
    const gone = await login(ended.email, false, 200);
    expect(gone.body).toMatchObject({ status: 'DEMO_EXPIRED', demo: null });

    for (const status of ['PENDING', 'SUSPENDED', 'BLOCKED']) {
      const m = await member({ status });
      expect((await login(m.email, false, 200)).body).toMatchObject({ status, demo: null });
    }
  });

  it('version policy is public and answers the minimum build + switched-off versions', async () => {
    const res = await http().get('/api/v1/app/version-policy').expect(200);
    expect(res.body).toEqual({ minBuild: 0, blocked: [] });
  });

  it('support contact is public and answers the numbers from the settings (null when not set)', async () => {
    const res = await http().get('/api/v1/support/contact').expect(200);
    expect(res.body).toEqual({ phone: null, whatsapp: null, opens: 10, closes: 19, days: [1, 2, 3, 4, 5, 6], answer: { URGENT: 2, NORMAL: 9 }, off: [] });
  });

  it('unknown email, closed account, Super Admin / 2FA accounts and wrong codes get no session', async () => {
    const unknown = await login(`nobody-${randomUUID()}@example.com`, true, 404);
    expect(unknown.body.code).toBe('ACCOUNT_NOT_FOUND');
    expect(cookie(unknown, 'aangan_sid')).toBeUndefined();

    const closed = await member({ status: 'CLOSED' });
    expect((await login(closed.email, true, 403)).body.code).toBe('ACCOUNT_CLOSED');

    // Super Admin / staff always need 2FA (Phase 1.10): no session until the authenticator step is done.
    for (const role of ['SUPER_ADMIN', 'STAFF']) {
      const a = await member({ role });
      const half = await login(a.email, true, 200);
      expect(half.body).toEqual({ twoFactor: 'setup' });
      expect(cookie(half, 'aangan_sid')).toBeUndefined();
      expect(await sessionOf(a.id)).toHaveLength(0);
    }

    const m = await member();
    const code = await plantCode(m.email);
    const wrong = code === '000000' ? '111111' : '000000';
    const res = await http().post('/api/v1/auth/login/email').send({ email: m.email, code: wrong, rememberMe: true }).expect(400);
    expect(res.body).toMatchObject({ code: 'OTP_WRONG', attemptsLeft: 4 });
    expect(await sessionOf(m.id)).toHaveLength(0);
  });

  it('checks inputs and ignores forged cookies', async () => {
    await http().post('/api/v1/auth/login/email').send({ email: 'x@example.com', code: '123456' }).expect(400);
    await http().post('/api/v1/auth/login/email').send({ email: 'x@example.com', code: '12345', rememberMe: true }).expect(400);
    await http()
      .post('/api/v1/auth/login/email')
      .send({ email: 'x@example.com', code: '123456', rememberMe: true, role: 'SUPER_ADMIN' })
      .expect(400);
    await http().get('/api/v1/auth/me').set('Cookie', 'aangan_sid=forged-token-forged-token-forged').expect(401);
    await http().get('/api/v1/auth/me').set('Cookie', 'aangan_sid=<script>').expect(401);
  });
});
