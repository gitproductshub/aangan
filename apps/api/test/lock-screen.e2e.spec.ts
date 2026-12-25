import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { LiveEvents } from '../src/live/live-events.js';
import { memberWithSessions, putAuthenticator } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;

// Super Admin / staff: 30 minutes without use = locked, not logged out (owner, 25/12/2026; Phase 2.9).
describe('Lock screen (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;

  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Person, cookie = who.cookies[0] ?? '') => http().get(`/api/v1/${path}`).set('Cookie', cookie);
  const post = (path: string, who: Person, body: object = {}) =>
    http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const row = async (who: Person) => (await db.query('SELECT * FROM sessions WHERE id = $1', [who.sessionIds[0]])).rows[0];
  const log = async (who: Person) => (await db.query('SELECT action FROM audit_logs WHERE actor_user_id = $1 AND action LIKE \'auth.%\' ORDER BY id', [who.id])).rows.map((r) => r.action as string);
  const make = async (role: string, lastSeenMinutesAgo = 31) => {
    const who = await memberWithSessions(db, secret, { role, lastSeenMinutesAgo, sessions: 2 });
    return { ...who, code: await putAuthenticator(db, secret, who.id) };
  };
  const wrong = (code: string) => (code === '000000' ? '111111' : '000000');

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
  });
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it.each(['SUPER_ADMIN', 'STAFF'])('%s: every request is refused while locked, asking does not open it', async (role) => {
    const who = await make(role);
    const before = await row(who);
    for (const path of ['auth/me', 'account/profile', 'account/devices', 'account/consent', 'admin/members?limit=20', 'admin/dashboard', 'admin/listings', 'admin/audit', 'admin/test-panel', 'my-listings', 'live']) {
      const res = await get(path, who).expect(423);
      expect(res.body.code).toBe('LOCKED');
      // The cookie stays: the lock screen needs it.
      expect(res.headers['set-cookie']).toBeUndefined();
    }
    await post('account/logout-all', who).expect(423);
    await post('admin/test-panel/open', who, { role: 'BROKER' }).expect(423);
    await post('admin/2fa/confirm', who, { code: who.code() }).expect(423);
    // Who it is: only the name; nothing else of the account.
    expect((await get('auth/session', who).expect(200)).body).toEqual({ member: null, locked: { fullName: 'Ramesh Patel' } });
    expect(await row(who)).toEqual(before);
  });

  it('29 minutes: still open; a member is never locked', async () => {
    await get('auth/me', await make('SUPER_ADMIN', 29)).expect(200);
    await get('auth/me', await make('BROKER', 300)).expect(200);
  });

  it('the authenticator code opens it: a new check, in the change log; other tabs hear it', async () => {
    const who = await make('SUPER_ADMIN');
    const told: string[] = [];
    const stop = app.get(LiveEvents).bus.subscribe(who.id, (event) => told.push(event));
    const code = who.code();
    await post('auth/unlock', who, { code }).expect(204);
    stop();
    expect(told).toEqual(['session']);
    expect((await get('auth/session', who)).body).toMatchObject({ member: { id: who.id } });
    const now = await row(who);
    expect(Date.now() - now.two_factor_verified_at.getTime()).toBeLessThan(10_000);
    expect(now.unlock_failures).toBe(0);
    expect(await log(who)).toEqual(['auth.unlock']);
    // Only his own lines: other test files leave lines in this database too.
    const shown = (await get('admin/audit?limit=20', who).expect(200)).body.items.filter((r: { by: { id: string } | null }) => r.by?.id === who.id);
    expect(shown[0]).toMatchObject({ action: 'auth.unlock', by: { id: who.id } });
    // The other login of the same account stays locked.
    await get('auth/me', who, who.cookies[1]).expect(423);
    // Open already (another tab): nothing is checked, nothing is written.
    await post('auth/unlock', who, { code: wrong(code) }).expect(204);
    expect(await log(who)).toEqual(['auth.unlock']);
  });

  it('5 wrong codes = logged out for real', async () => {
    const who = await make('STAFF');
    const bad = wrong(who.code());
    for (const left of [4, 3, 2, 1]) {
      const res = await post('auth/unlock', who, { code: bad }).expect(400);
      expect(res.body).toMatchObject({ code: 'TWO_FACTOR_WRONG', attemptsLeft: left });
    }
    expect((await post('auth/unlock', who, { code: bad }).expect(401)).body.code).toBe('UNLOCK_ENDED');
    expect((await row(who)).revoke_reason).toBe('unlock_failed');
    expect(await log(who)).toEqual(['auth.unlock_failed']);
    // The right code comes too late.
    await post('auth/unlock', who, { code: who.code() }).expect(401);
    expect((await get('auth/session', who)).body).toEqual({ member: null });
  });

  it('many tries at once are not more than 5', async () => {
    const who = await make('SUPER_ADMIN');
    const bad = wrong(who.code());
    const answers = await Promise.all(Array.from({ length: 20 }, () => post('auth/unlock', who, { code: bad })));
    expect(answers.filter((a) => a.status === 400).length).toBeLessThanOrEqual(4);
    expect((await row(who)).revoked_at).not.toBeNull();
    expect((await row(who)).unlock_failures).toBe(5);
  });

  it('no backup code, no email code: only 6 digits of the authenticator', async () => {
    const who = await make('SUPER_ADMIN');
    for (const code of ['1234567890', '', 'abcdef', '12345']) await post('auth/unlock', who, { code }).expect(400);
    expect((await row(who)).unlock_failures).toBe(0);
    await http().post('/api/v1/auth/unlock').send({ code: '123456' }).expect(401);
  });

  it('"Log out" works on the lock screen', async () => {
    const who = await make('SUPER_ADMIN');
    const res = await post('auth/logout', who).expect(204);
    expect(String(res.headers['set-cookie'])).toContain('aangan_sid=;');
    expect((await row(who)).revoke_reason).toBe('logout');
    expect(await log(who)).toEqual(['auth.logout']);
  });

  it('12 hours after the login it is over, used or not', async () => {
    const who = await make('SUPER_ADMIN', 2);
    await get('auth/me', who).expect(200);
    const s = await row(who);
    expect(s.expires_at.getTime() - s.created_at.getTime()).toBe(12 * 3_600_000);
    await db.query(`UPDATE sessions SET expires_at = now() - interval '1 second' WHERE id = $1`, [who.sessionIds[0]]);
    await get('auth/me', who).expect(401);
    await post('auth/unlock', who, { code: who.code() }).expect(401);
  });
});
