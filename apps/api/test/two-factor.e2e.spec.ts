import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { totpCode, totpStep } from '../src/auth/totp.js';
import { TwoFactorService } from '../src/auth/two-factor.service.js';
import { sealLockLink } from '../src/auth/lock-link.js';
import { createApp } from '../src/bootstrap.js';
import { keyedHash } from '../src/common/crypto.js';
import { normalizeEmail } from '../src/common/email.js';
import { MessagingService } from '../src/messaging/messaging.service.js';
import { testConfig } from './test-config.js';

const PHONE = 'Mozilla/5.0 (Linux; Android 14) Chrome/140 Mobile Safari/537.36';
const PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140 Safari/537.36';

// Authenticator (2FA) + device lock (V4-10, V5-23; Phase 1.10).
describe('2FA and device lock (e2e)', () => {
  let app: INestApplication;
  let admin: pg.Client;
  let config: ReturnType<typeof testConfig>;
  const http = () => request(app.getHttpServer());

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
  const member = async (role = 'BROKER'): Promise<{ id: string; email: string }> => {
    const id = randomUUID();
    const email = `tf-${id}@example.com`;
    await admin.query(
      `INSERT INTO users (id, role, status, full_name, email, email_normalized, created_at, updated_at)
       VALUES ($1, $2, 'ACTIVE', 'Ramesh Patel', $3, $3, now() - interval '3 days', now())`,
      [id, role, email],
    );
    return { id, email };
  };
  const setCookies = (res: request.Response): string[] => {
    const raw = res.headers['set-cookie'] as unknown;
    return Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  };
  const pair = (res: request.Response, name: string) => setCookies(res).find((c) => c.startsWith(`${name}=`))?.split(';')[0] ?? '';
  /** Login with the email code. `jar` = the cookies this browser already has (device id). */
  const login = async (email: string, ua: string, jar = '') => {
    const code = await plantCode(email);
    return http().post('/api/v1/auth/login/email').set('User-Agent', ua).set('Cookie', jar).send({ email, code, rememberMe: true }).expect(200);
  };
  /**
   * An authenticator app. A code works once and only about one step (30 s) either side of now, so each key hands out
   * the steps now-1, now, now+1 in turn (3 distinct codes per key, enough for one test).
   */
  const used = new Map<string, number>();
  const appCode = (secret: string, again = false): string => {
    const n = used.get(secret) ?? 0;
    if (!again) used.set(secret, n + 1);
    return totpCode(secret, totpStep(Date.now()) - 1 + (again ? Math.max(0, n - 1) : n));
  };

  beforeAll(async () => {
    // Like staging: CORS_ORIGINS empty, the website's address comes from the Google redirect address (lock link).
    config = testConfig({
      GOOGLE_CLIENT_ID: 'test.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'test-google-secret',
      GOOGLE_REDIRECT_URI: 'https://aangan.example/api/v1/auth/google/callback',
    });
    app = await createApp(config);
    await app.init();
    admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
  });
  afterAll(async () => {
    await admin.end();
    await app.close();
  });

  it('staff: setup on the first login (QR + key), then a code every login; no session before it', async () => {
    const staff = await member('STAFF');
    const half = await login(staff.email, PC);
    expect(half.body).toEqual({ twoFactor: 'setup' });
    expect(pair(half, 'aangan_sid')).toBe('');
    const ticket = pair(half, 'aangan_2fa');
    expect(ticket).not.toBe('');

    const screen = await http().get('/api/v1/auth/2fa').set('Cookie', ticket).expect(200);
    expect(screen.body.step).toBe('setup');
    expect(screen.body.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(screen.body.qrSvg).toContain('<svg');
    // The secret is not in the database yet.
    expect((await admin.query('SELECT two_factor_secret_encrypted FROM users WHERE id = $1', [staff.id])).rows[0].two_factor_secret_encrypted).toBeNull();

    const wrong = await http().post('/api/v1/auth/2fa/complete').set('Cookie', ticket).send({ code: '000000' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.code).toBe('TWO_FACTOR_WRONG');

    const done = await http().post('/api/v1/auth/2fa/complete').set('Cookie', ticket).set('User-Agent', PC).send({ code: appCode(screen.body.secret) }).expect(200);
    expect(done.body).toMatchObject({ role: 'STAFF', sessionKind: 'admin' });
    // The backup codes come once, with the setup; the database has only hashes.
    expect(done.body.backupCodes).toHaveLength(10);
    for (const c of done.body.backupCodes) expect(c).toMatch(/^\d{10}$/);
    const kept = await admin.query('SELECT * FROM two_factor_backup_codes WHERE user_id = $1', [staff.id]);
    expect(kept.rows).toHaveLength(10);
    expect(done.body.backupCodes.some((c: string) => JSON.stringify(kept.rows).includes(c))).toBe(false);
    expect(pair(done, 'aangan_sid')).not.toBe('');
    const row = (await admin.query('SELECT two_factor_secret_encrypted, two_factor_enabled_at FROM users WHERE id = $1', [staff.id])).rows[0];
    expect(row.two_factor_enabled_at).not.toBeNull();
    // Encrypted at rest: the plain key is nowhere in the row.
    expect(row.two_factor_secret_encrypted).not.toContain(screen.body.secret);
    expect((await admin.query('SELECT two_factor_verified_at FROM sessions WHERE user_id = $1', [staff.id])).rows[0].two_factor_verified_at).not.toBeNull();

    // Next login: "verify" with the same key; the SAME code cannot be used twice.
    const again = await login(staff.email, PC);
    expect(again.body).toEqual({ twoFactor: 'verify' });
    const tk = pair(again, 'aangan_2fa');
    const replay = appCode(screen.body.secret, true);
    expect((await http().post('/api/v1/auth/2fa/complete').set('Cookie', tk).send({ code: replay })).body.code).toBe('TWO_FACTOR_WRONG');
    const next = await http().post('/api/v1/auth/2fa/complete').set('Cookie', tk).send({ code: appCode(screen.body.secret) }).expect(200);
    expect(next.body).not.toHaveProperty('backupCodes');
  });

  it('5 wrong codes lock the step for 15 minutes, even for the right code', async () => {
    const staff = await member('SUPER_ADMIN');
    const first = await login(staff.email, PC);
    const secret = (await http().get('/api/v1/auth/2fa').set('Cookie', pair(first, 'aangan_2fa'))).body.secret as string;
    await http().post('/api/v1/auth/2fa/complete').set('Cookie', pair(first, 'aangan_2fa')).send({ code: appCode(secret) }).expect(200);

    const half = await login(staff.email, PC);
    const tk = pair(half, 'aangan_2fa');
    for (let i = 0; i < 4; i++) {
      expect((await http().post('/api/v1/auth/2fa/complete').set('Cookie', tk).send({ code: '000000' })).body.code).toBe('TWO_FACTOR_WRONG');
    }
    const fifth = await http().post('/api/v1/auth/2fa/complete').set('Cookie', tk).send({ code: '000000' });
    expect(fifth.status).toBe(429);
    expect(fifth.body.code).toBe('TWO_FACTOR_LOCKED');
    expect((await http().post('/api/v1/auth/2fa/complete').set('Cookie', tk).send({ code: appCode(secret) })).body.code).toBe('TWO_FACTOR_LOCKED');
  });

  it('no ticket / old ticket: nothing to complete', async () => {
    expect((await http().get('/api/v1/auth/2fa').expect(200)).body).toEqual({ step: null });
    const res = await http().post('/api/v1/auth/2fa/complete').send({ code: '123456' });
    expect(res.body.code).toBe('TWO_FACTOR_EXPIRED');
    expect(await http().post('/api/v1/auth/2fa/cancel').expect(204)).toBeTruthy();
  });

  it('member Settings: turn 2FA on (login then asks a code), off again; the role switch forces it', async () => {
    const m = await member('BROKER');
    const first = await login(m.email, PHONE);
    const sid = pair(first, 'aangan_sid');
    expect((await http().get('/api/v1/account/profile').set('Cookie', sid)).body.twoFactor).toEqual({ enabled: false, forced: false, backupCodesLeft: 0 });

    const start = (await http().post('/api/v1/account/2fa/start').set('Cookie', sid).expect(200)).body;
    expect(start.qrSvg).toContain('<svg');
    // The wrong first code does not switch it on.
    await http().post('/api/v1/account/2fa/enable').set('Cookie', sid).send({ pending: start.pending, code: '000000' }).expect(400);
    await http().post('/api/v1/account/2fa/enable').set('Cookie', sid).send({ pending: start.pending, code: appCode(start.secret) }).expect(200);
    expect((await http().get('/api/v1/account/profile').set('Cookie', sid)).body.twoFactor).toEqual({ enabled: true, forced: false, backupCodesLeft: 10 });
    // Already on: a new start is refused.
    expect((await http().post('/api/v1/account/2fa/start').set('Cookie', sid)).body.code).toBe('TWO_FACTOR_ALREADY_ON');

    const half = await login(m.email, PHONE, pair(first, 'aangan_did'));
    expect(half.body).toEqual({ twoFactor: 'verify' });

    // Off: needs a right code.
    expect((await http().post('/api/v1/account/2fa/disable').set('Cookie', sid).send({ code: '000000' })).body.code).toBe('TWO_FACTOR_WRONG');
    await http().post('/api/v1/account/2fa/disable').set('Cookie', sid).send({ code: appCode(start.secret) }).expect(204);
    expect((await admin.query('SELECT 1 FROM two_factor_backup_codes WHERE user_id = $1', [m.id])).rowCount).toBe(0);
    expect((await login(m.email, PHONE, pair(first, 'aangan_did'))).body).toMatchObject({ role: 'BROKER' });

    // Super Admin's role switch (Master Control): ON = the next login sets 2FA up, and it cannot be switched off.
    await admin.query(
      `INSERT INTO platform_settings (key, value, updated_at) VALUES ('security.two_factor_roles', '{"BROKER": true}', now())
       ON CONFLICT (key) DO UPDATE SET value = '{"BROKER": true}'`,
    );
    try {
      // The setting is cached for 15 s: drop the cache so the new value is read now.
      const svc = app.get(TwoFactorService);
      (svc as unknown as { roleSwitches: { cached: null } }).roleSwitches.cached = null;
      expect((await login(m.email, PHONE, pair(first, 'aangan_did'))).body).toEqual({ twoFactor: 'setup' });
      expect(await svc.forced('BROKER')).toBe(true);
    } finally {
      await admin.query(`DELETE FROM platform_settings WHERE key = 'security.two_factor_roles'`);
      (app.get(TwoFactorService) as unknown as { roleSwitches: { cached: null } }).roleSwitches.cached = null;
    }
  });

  /** A member with 2FA on, logged in on a computer. */
  const withTwoFactor = async (role = 'BROKER') => {
    const m = await member(role);
    const half = await login(m.email, PC);
    let sid = pair(half, 'aangan_sid');
    let pending: { secret: string; backupCodes: string[] };
    if (sid) {
      const start = (await http().post('/api/v1/account/2fa/start').set('Cookie', sid).expect(200)).body;
      const on = await http().post('/api/v1/account/2fa/enable').set('Cookie', sid).send({ pending: start.pending, code: appCode(start.secret) }).expect(200);
      pending = { secret: start.secret, backupCodes: on.body.backupCodes };
    } else {
      const ticket = pair(half, 'aangan_2fa');
      const secret = (await http().get('/api/v1/auth/2fa').set('Cookie', ticket)).body.secret as string;
      const done = await http().post('/api/v1/auth/2fa/complete').set('Cookie', ticket).send({ code: appCode(secret) }).expect(200);
      sid = pair(done, 'aangan_sid');
      pending = { secret, backupCodes: done.body.backupCodes };
    }
    return { ...m, sid, ...pending };
  };
  const complete = async (email: string, code: string) =>
    http().post('/api/v1/auth/2fa/complete').set('Cookie', pair(await login(email, PC), 'aangan_2fa')).send({ code });
  const act = (sid: string, path: string, body: object = {}) => http().post(`/api/v1/${path}`).set('Cookie', sid).send(body);
  const codesLeft = async (sid: string) => (await http().get('/api/v1/account/profile').set('Cookie', sid).expect(200)).body.twoFactor.backupCodesLeft;

  it('backup code: opens the login once, never a big change; another member\u2019s code and a used one are wrong', async () => {
    const boss = await withTwoFactor('SUPER_ADMIN');
    const other = await withTwoFactor('STAFF');
    const code = boss.backupCodes[0] ?? '';
    expect((await complete(other.email, code)).body.code).toBe('TWO_FACTOR_WRONG');
    const inside = await complete(boss.email, code);
    expect(inside.status).toBe(200);
    const sid = pair(inside, 'aangan_sid');
    expect(await codesLeft(sid)).toBe(9);
    expect((await complete(boss.email, code)).body.code).toBe('TWO_FACTOR_WRONG');
    const audit = await admin.query(`SELECT details FROM audit_logs WHERE action = 'auth.login' AND actor_user_id = $1 ORDER BY id DESC LIMIT 1`, [boss.id]);
    expect(audit.rows[0].details).toMatchObject({ twoFactor: true, byBackup: true });
    // Logged in by a backup code, a big change still asks for the authenticator, and there a backup code is not enough.
    const target = await member();
    expect((await act(sid, `admin/members/${target.id}/block`, { reason: 'Fake listings' })).body.code).toBe('TWO_FACTOR_REQUIRED');
    await act(sid, 'admin/2fa/confirm', { code: boss.backupCodes[1] }).expect(400);
    expect(await codesLeft(sid)).toBe(9);
  });

  it('backup code: two logins with the same code at the same moment, only one gets in; 5 wrong ones lock the step', async () => {
    const m = await withTwoFactor();
    const tickets = [pair(await login(m.email, PC), 'aangan_2fa'), pair(await login(m.email, PC), 'aangan_2fa')];
    const both = await Promise.all(tickets.map((t) => http().post('/api/v1/auth/2fa/complete').set('Cookie', t).send({ code: m.backupCodes[0] })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 400]);
    await admin.query('UPDATE users SET two_factor_failures = 0 WHERE id = $1', [m.id]);
    const ticket = pair(await login(m.email, PC), 'aangan_2fa');
    const tryCode = (code: string) => http().post('/api/v1/auth/2fa/complete').set('Cookie', ticket).send({ code });
    const wrong = ['0', '1', '2', '3', '4', '5'].map((d) => d.repeat(10)).filter((c) => !m.backupCodes.includes(c)).slice(0, 5);
    const codes = [];
    for (const c of wrong) codes.push((await tryCode(c)).body.code);
    expect(codes).toEqual([...Array(4).fill('TWO_FACTOR_WRONG'), 'TWO_FACTOR_LOCKED']);
    expect((await tryCode(m.backupCodes[1] ?? '')).body.code).toBe('TWO_FACTOR_LOCKED');
    for (const bad of ['12345', '1234567', '12345678901', 'abcdefghij']) await tryCode(bad).expect(400);
  });

  it('new backup codes: only with the authenticator app; the old ones stop working', async () => {
    const m = await withTwoFactor();
    await act(m.sid, 'account/2fa/backup-codes', { code: m.backupCodes[0] }).expect(400);
    expect((await act(m.sid, 'account/2fa/backup-codes', { code: '000000' })).body.code).toBe('TWO_FACTOR_WRONG');
    const made = await act(m.sid, 'account/2fa/backup-codes', { code: appCode(m.secret) }).expect(200);
    expect(made.body.backupCodes).toHaveLength(10);
    expect(await codesLeft(m.sid)).toBe(10);
    expect((await complete(m.email, m.backupCodes[0] ?? '')).body.code).toBe('TWO_FACTOR_WRONG');
    expect((await complete(m.email, made.body.backupCodes[0])).status).toBe(200);
  });

  it('new phone: a backup code gives a new key (Super Admin too); the old app works until the new one is confirmed', async () => {
    const m = await withTwoFactor('SUPER_ADMIN');
    expect((await act(m.sid, 'account/2fa/replace', { code: '0000000000' })).body.code).toBe('TWO_FACTOR_WRONG');
    const start = await act(m.sid, 'account/2fa/replace', { code: m.backupCodes[0] }).expect(200);
    expect(start.body.secret).not.toBe(m.secret);
    // (This login is a new computer, so the device lock ends the first one.)
    const sid = pair(await complete(m.email, appCode(m.secret)), 'aangan_sid');
    expect(sid).not.toBe('');
    // Someone else's session cannot use this key.
    const stranger = await withTwoFactor('STAFF');
    expect((await act(stranger.sid, 'account/2fa/enable', { pending: start.body.pending, code: appCode(start.body.secret) })).body.code).toBe('TWO_FACTOR_EXPIRED');
    const done = await act(sid, 'account/2fa/enable', { pending: start.body.pending, code: appCode(start.body.secret) });
    expect(done.status).toBe(200);
    expect(done.body.backupCodes).toHaveLength(10);
    // The same pending key does not work twice, and the old phone and codes are out.
    expect((await act(sid, 'account/2fa/enable', { pending: start.body.pending, code: appCode(start.body.secret) })).body.code).toBe('TWO_FACTOR_WRONG');
    expect((await complete(m.email, m.backupCodes[1] ?? '')).body.code).toBe('TWO_FACTOR_WRONG');
    const actions = await admin.query(`SELECT action FROM audit_logs WHERE actor_user_id = $1 AND action LIKE 'account.two_factor%'`, [m.id]);
    expect(actions.rows).toEqual([{ action: 'account.two_factor_replaced' }]);
  });

  it('device lock: a business member has 1 phone + 1 computer; a 2nd phone logs out the 1st and sends the notice', async () => {
    const notice = vi.spyOn(app.get(MessagingService), 'sendNewDeviceNotice').mockResolvedValue();
    try {
      const m = await member('BROKER');
      const phone1 = await login(m.email, PHONE);
      const computer = await login(m.email, PC);
      expect(notice).not.toHaveBeenCalled();
      // phone and computer both work
      await http().get('/api/v1/auth/me').set('Cookie', pair(phone1, 'aangan_sid')).expect(200);
      await http().get('/api/v1/auth/me').set('Cookie', pair(computer, 'aangan_sid')).expect(200);

      const phone2 = await login(m.email, PHONE.replace('Chrome', 'Firefox'));
      expect(pair(phone2, 'aangan_did')).not.toBe(pair(phone1, 'aangan_did'));
      expect((await http().get('/api/v1/auth/me').set('Cookie', pair(phone1, 'aangan_sid')).expect(401)).body.code).toBe('NOT_LOGGED_IN');
      await http().get('/api/v1/auth/me').set('Cookie', pair(phone2, 'aangan_sid')).expect(200);
      await http().get('/api/v1/auth/me').set('Cookie', pair(computer, 'aangan_sid')).expect(200);
      expect(notice).toHaveBeenCalledTimes(1);
      expect(notice.mock.calls[0]![0]).toBe(m.email);
      expect(notice.mock.calls[0]![3]).toMatch(/^https:\/\/aangan\.example\/lock\?t=[A-Za-z0-9_.-]+$/);
      const reason = await admin.query(`SELECT revoke_reason FROM sessions WHERE user_id = $1 AND revoked_at IS NOT NULL`, [m.id]);
      expect(reason.rows.map((r) => r.revoke_reason)).toContain('new_device');
    } finally {
      notice.mockRestore();
    }
  });

  it('device lock: a customer has 2 devices; the 3rd logs out the longest unused one. A failing email never stops login.', async () => {
    const notice = vi.spyOn(app.get(MessagingService), 'sendNewDeviceNotice').mockRejectedValue(new Error('mail down'));
    try {
      const m = await member('CUSTOMER');
      const a = await login(m.email, PHONE);
      const b = await login(m.email, PC);
      const c = await login(m.email, PHONE.replace('Chrome', 'Firefox'));
      await http().get('/api/v1/auth/me').set('Cookie', pair(a, 'aangan_sid')).expect(401);
      await http().get('/api/v1/auth/me').set('Cookie', pair(b, 'aangan_sid')).expect(200);
      await http().get('/api/v1/auth/me').set('Cookie', pair(c, 'aangan_sid')).expect(200);
    } finally {
      notice.mockRestore();
    }
  });

  it('"Aap nahi the?" link locks the account, ends every session, tells Super Admin; bad / old link refused', async () => {
    const m = await member('BROKER');
    const res = await login(m.email, PHONE);
    const token = sealLockLink(config.hashSecret, m.id);
    await http().post('/api/v1/auth/lock').send({ token }).expect(204);
    const user = (await admin.query('SELECT status, review_flags FROM users WHERE id = $1', [m.id])).rows[0];
    expect(user.status).toBe('SUSPENDED');
    expect(user.review_flags).toContain('LOCKED_BY_MEMBER');
    await http().get('/api/v1/auth/me').set('Cookie', pair(res, 'aangan_sid')).expect(401);
    const alert = await admin.query(`SELECT details FROM audit_logs WHERE entity_id = $1 AND action = 'security.account_locked'`, [m.id]);
    expect(alert.rows).toHaveLength(1);
    expect(alert.rows[0].details).toMatchObject({ alert: 'super_admin' });
    // Pressing it again changes nothing more.
    await http().post('/api/v1/auth/lock').send({ token }).expect(204);
    expect((await admin.query(`SELECT 1 FROM audit_logs WHERE entity_id = $1 AND action = 'security.account_locked'`, [m.id])).rows).toHaveLength(1);

    // Already suspended for some days: after "it was not me" it does not open by itself any more.
    await admin.query(`UPDATE users SET suspended_until = now() + interval '3 days' WHERE id = $1`, [m.id]);
    await http().post('/api/v1/auth/lock').send({ token }).expect(204);
    expect((await admin.query('SELECT status, status_before_hold, suspended_until FROM users WHERE id = $1', [m.id])).rows[0]).toEqual({ status: 'SUSPENDED', status_before_hold: 'ACTIVE', suspended_until: null });

    expect((await http().post('/api/v1/auth/lock').send({ token: 'x'.repeat(30) })).body.code).toBe('LOCK_LINK_INVALID');
    const old = sealLockLink(config.hashSecret, m.id, Date.now() - 8 * 24 * 60 * 60_000);
    expect((await http().post('/api/v1/auth/lock').send({ token: old })).body.code).toBe('LOCK_LINK_INVALID');
  });
});
