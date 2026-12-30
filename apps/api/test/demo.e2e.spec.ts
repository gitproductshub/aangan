import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { isInviteCode } from '@aangan/validation';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoSettingService } from '../src/auth/demo-setting.service.js';
import { createApp } from '../src/bootstrap.js';
import { keyedHash } from '../src/common/crypto.js';
import { LiveEvents } from '../src/live/live-events.js';
import { livePolicyVersion, memberWithSessions, withWhy } from './session-helpers.js';
import { testConfig } from './test-config.js';

const DAY = 24 * 60 * 60_000;
const START = { enabled: true, start: 'REGISTRATION', platformDays: 7, days: { BROKER: 7, BUILDER: 10, DEVELOPER: 10, VENDOR: 7 } };

// Super Admin > Settings > Demo (P1 Demo, Phase 2.3).
describe('Super Admin demo control (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let config: ReturnType<typeof testConfig>;
  let admin: Awaited<ReturnType<typeof memberWithSessions>>;
  const http = () => request(app.getHttpServer());
  const get = (path: string) => http().get(`/api/v1/admin/${path}`).set('Cookie', admin.cookies[0] ?? '');
  const post = (path: string, body: object = {}) => http().post(`/api/v1/admin/${path}`).set('Cookie', admin.cookies[0] ?? '').send(withWhy(path, body));
  const row = async (id: string) => (await db.query('SELECT * FROM users WHERE id = $1', [id])).rows[0];
  const stale = (minutes: number) => db.query(`UPDATE sessions SET two_factor_verified_at = now() - make_interval(mins => $2) WHERE user_id = $1`, [admin.id, minutes]);
  /** A member whose demo started `ago` days ago and ends in `left` days (minus = over). */
  const demo = async (role: string, ago: number, left: number, own: number | null = null, name?: string) => {
    const m = await memberWithSessions(db, config.hashSecret, { role, status: 'DEMO', name });
    await db.query(
      `UPDATE users SET demo_started_at = now() - $2 * interval '24 hours', demo_ends_at = now() + $3 * interval '24 hours', demo_days_own = $4, phone_hash = $5 WHERE id = $1`,
      [m.id, ago, left, own, `h-${m.id}`],
    );
    return m;
  };
  const daysLeft = async (id: string) => ((await row(id)).demo_ends_at.getTime() - Date.now()) / DAY;
  const register = async (extra: Record<string, unknown>) => {
    const email = `inv-${randomUUID()}@example.com`;
    const code = '123456';
    const target = keyedHash(config.hashSecret, 'otp-target-email', email);
    await db.query(
      `INSERT INTO otp_challenges (id, purpose, channel, target_hash, code_hash, expires_at, created_at)
       VALUES ($1, 'REGISTER', 'EMAIL', $2, $3, now() + interval '5 minutes', now())`,
      [randomUUID(), target, keyedHash(config.hashSecret, 'otp-code', `${target}:REGISTER:${code}`)],
    );
    const emailProof = (await http().post('/api/v1/otp/email/verify').send({ email, purpose: 'register', code }).expect(200)).body.proof;
    const res = await http()
      .post('/api/v1/auth/register')
      .send({
        role: 'broker', acceptTerms: true, acceptPrivacy: true, policyVersion: await livePolicyVersion(db), fullName: 'Invite Patel',
        phone: `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`, city: 'Junagadh', email, emailProof, ...extra,
      });
    return { res, email, user: (await db.query('SELECT * FROM users WHERE email = $1', [email])).rows[0] };
  };

  beforeAll(async () => {
    config = testConfig();
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, config.hashSecret, { role: 'SUPER_ADMIN' });
  });
  beforeEach(() => stale(0));
  afterAll(async () => {
    await db.query(`DELETE FROM platform_settings WHERE key = 'demo.config'`);
    await db.end();
    await app.close();
  });

  it('starts exactly as before: ON, at the registration, the days of the PDF', async () => {
    const res = await get('demo').expect(200);
    expect(res.body.setting).toEqual(START);
    expect(res.body.defaults).toEqual(START);
  });

  it('"Reset to default" (owner, 24/12/2026): the starting rules stay known after a change, and bring everything back', async () => {
    await post('demo/setting', { ...START, enabled: false, days: { ...START.days, BROKER: null } }).expect(200);
    const { setting, defaults } = (await get('demo').expect(200)).body;
    expect([setting.enabled, setting.days.BROKER, defaults]).toEqual([false, null, START]);
    expect((await post('demo/setting', defaults).expect(200)).body).toEqual(START);
  });

  it('a value stored before Phase 2.3 (without start and platform days) still works', async () => {
    const fresh = { run: async () => ({ value: { enabled: false, days: { BROKER: 3, BUILDER: 10, DEVELOPER: 10, VENDOR: 7 } } }) };
    expect(await new DemoSettingService(fresh as never).current()).toMatchObject({ enabled: false, start: 'REGISTRATION', platformDays: 7, days: { BROKER: 3 } });
  });

  it('rules: need a fresh authenticator check, are checked, count for new members only, and are in the change log', async () => {
    const old = await demo('BROKER', 1, 6);
    const next = { enabled: true, start: 'APPROVAL', platformDays: 15, days: { BROKER: null, BUILDER: 30, DEVELOPER: 10, VENDOR: 7 } };
    await stale(6);
    expect((await post('demo/setting', next).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    await stale(0);
    for (const bad of [{ platformDays: 0 }, { platformDays: 366 }, { platformDays: 7.5 }, { start: 'NEVER' }, { days: { BROKER: 7 } }, { days: { ...next.days, CUSTOMER: 7 } }, { extra: 1 }]) {
      await post('demo/setting', { ...next, ...bad }).expect(400);
    }
    expect((await post('demo/setting', next).expect(200)).body).toEqual(next);
    expect(await daysLeft(old.id)).toBeCloseTo(6, 1);
    const log = await db.query(`SELECT details FROM audit_logs WHERE action = 'demo.config.change' AND actor_user_id = $1 ORDER BY id DESC`, [admin.id]);
    expect(log.rows[0].details).toMatchObject({ from: START, to: next });

    // Demo starts at the approval: the new broker waits, then gets the 15 days of the platform.
    const { user } = await register({});
    expect([user.status, user.review_flags, user.demo_ends_at]).toEqual(['PENDING', [], null]);
    await post(`members/${user.id}/approve`, { as: 'demo' }).expect(204);
    expect(await daysLeft(user.id)).toBeCloseTo(15, 1);
    await post('demo/setting', START).expect(200);
  });

  it('manager: running, ends in 3 days, ended; numbers; search; the full email, no phone and nothing internal', async () => {
    const tag = `Dem${randomUUID().slice(0, 8).replace(/[0-9]/g, 'x')}`;
    const long = await demo('BROKER', 1, 6, null, `${tag} Long`);
    const soon = await demo('VENDOR', 5, 2, 7, `${tag} Soon`);
    const over = await demo('BUILDER', 11, -1, null, `${tag} Over`);
    const list = async (which: string) => (await get(`demo/members?list=${which}&q=${tag}`).expect(200)).body;
    expect((await list('running')).items.map((m: { id: string }) => m.id).sort()).toEqual([long.id, soon.id].sort());
    const ending = await list('ending');
    expect(ending).toMatchObject({ total: 1, items: [{ id: soon.id, demoDaysLeft: 2, ownDays: true }] });
    // Only Super Admin opens this list: the email in full (owner rule 24/12/2026).
    expect(ending.items[0].email).toBe(`t-${soon.id}@example.com`);
    expect(JSON.stringify(ending)).not.toMatch(/hash|encrypted|"phone"/i);
    expect((await list('ended')).items).toMatchObject([{ id: over.id, status: 'DEMO_EXPIRED' }]);
    const { summary } = (await get('demo').expect(200)).body;
    expect(summary.running).toBeGreaterThanOrEqual(summary.ending);
    expect(summary.hadDemo).toBeGreaterThanOrEqual(summary.becameActive);
    await get('demo/members?list=all').expect(400);
    await get('demo/members').expect(400);
  });

  it('one member: longer, shorter, end now, give again, make Active; each with a reason, at once on his screen', async () => {
    const m = await demo('BROKER', 1, 6);
    const change = (body: object) => post(`members/${m.id}/demo`, { reason: 'asked on phone', ...body });
    const told: string[] = [];
    const stop = app.get(LiveEvents).bus.subscribe(m.id, (e) => told.push(e));
    await stale(6);
    await change({ change: 'add', days: 5 }).expect(403);
    await stale(0);
    await change({ change: 'add' }).expect(400);
    await change({ change: 'add', days: 5, reason: '' }).expect(400);
    await change({ change: 'add', days: 5 }).expect(204);
    expect(await daysLeft(m.id)).toBeCloseTo(11, 1);
    expect((await row(m.id)).demo_days_own).toBe(12);
    expect((await change({ change: 'add', days: 360 }).expect(409)).body.code).toBe('DEMO_TOO_LONG');
    expect((await change({ change: 'less', days: 11 }).expect(409)).body.code).toBe('DEMO_TOO_SHORT');
    await change({ change: 'less', days: 4 }).expect(204);
    expect(await daysLeft(m.id)).toBeCloseTo(7, 1);
    expect((await change({ change: 'give', days: 4 }).expect(409)).body.code).toBe('MEMBER_STATE_CHANGED');
    await change({ change: 'end' }).expect(204);
    const me = await http().get('/api/v1/auth/session').set('Cookie', m.cookies[0] ?? '').expect(200);
    expect(me.body.member.status).toBe('DEMO_EXPIRED');
    expect((await change({ change: 'add', days: 4 }).expect(409)).body.code).toBe('MEMBER_STATE_CHANGED');
    await change({ change: 'give', days: 3 }).expect(204);
    expect(await daysLeft(m.id)).toBeCloseTo(3, 1);
    // Given again counts as a demo for ever (V5-21).
    expect((await db.query('SELECT phone_hash FROM demo_grants WHERE user_id = $1', [m.id])).rows).toEqual([{ phone_hash: `h-${m.id}` }]);
    await change({ change: 'activate' }).expect(204);
    expect((await row(m.id)).status).toBe('ACTIVE');
    await change({ change: 'end' }).expect(409);
    stop();
    expect(told).toEqual(['session', 'session', 'session', 'session', 'session']);
    const detail = (await get(`members/${m.id}`).expect(200)).body;
    expect(detail.history.map((h: { action: string }) => h.action)).toEqual(['member.activate', 'member.demo_give', 'member.demo_end', 'member.demo_less', 'member.demo_add']);
    expect(detail.history[0].reason).toBe('asked on phone');
    // Never a customer, staff or somebody unknown.
    for (const role of ['CUSTOMER', 'STAFF', 'SUPER_ADMIN']) {
      const other = await memberWithSessions(db, config.hashSecret, { role });
      await post(`members/${other.id}/demo`, { change: 'activate', reason: 'test reason' }).expect(404);
    }
  });

  it('apply to all: preview, then exactly those; own days and demos that would be over stay', async () => {
    // The other tests' members out of the way, so the numbers are exact.
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE status = 'DEMO'`);
    await post('demo/setting', { ...START, days: { ...START.days, BROKER: 15, VENDOR: 5 } }).expect(200);
    const longer = await demo('BROKER', 1, 6);
    const own = await demo('BROKER', 1, 6, 7);
    const same = await demo('BUILDER', 2, 8);
    const shorter = await demo('VENDOR', 1, 6);
    const wouldEnd = await demo('VENDOR', 6, 1);
    const ended = await demo('BROKER', 8, -1);
    const preview = (await get('demo/apply').expect(200)).body;
    expect(preview).toEqual({ longer: 1, shorter: 1, same: 1, own: 1, wouldEnd: 1 });
    expect((await post('demo/apply', { expect: 3 }).expect(409)).body.code).toBe('DEMO_COUNT_CHANGED');
    expect(await daysLeft(longer.id)).toBeCloseTo(6, 1);
    await stale(6);
    await post('demo/apply', { expect: 2 }).expect(403);
    await stale(0);
    expect((await post('demo/apply', { expect: 2 }).expect(200)).body).toEqual({ changed: 2 });
    expect(await daysLeft(longer.id)).toBeCloseTo(14, 1);
    expect(await daysLeft(shorter.id)).toBeCloseTo(4, 1);
    expect(await daysLeft(own.id)).toBeCloseTo(6, 1);
    expect(await daysLeft(same.id)).toBeCloseTo(8, 1);
    expect(await daysLeft(wouldEnd.id)).toBeCloseTo(1, 1);
    expect(await daysLeft(ended.id)).toBeCloseTo(-1, 1);
    expect((await get('demo/apply').expect(200)).body).toMatchObject({ longer: 0, shorter: 0 });
    await post('demo/setting', START).expect(200);
  });

  it('no N+1: lists ask the database a fixed number of times', async () => {
    const tag = `Np${randomUUID().slice(0, 8).replace(/[0-9]/g, 'x')}`;
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async () => {
      const before = spy.mock.calls.length;
      await get(`demo/members?list=running&q=${tag}`).expect(200);
      return spy.mock.calls.length - before;
    };
    await count();
    await demo('BROKER', 1, 6, null, tag);
    const one = await count();
    for (let i = 0; i < 8; i++) await demo('BROKER', 1, 6, null, tag);
    expect(await count()).toBe(one);
    spy.mockRestore();
  });

  it('invite: its days for its role, also with Demo OFF; used up, over, ended or wrong = does not work, the person goes on without it', async () => {
    await stale(6);
    const wish = { role: 'BROKER', days: 20, maxUses: 1, validDays: 7, note: ' Diwali  expo ' };
    await post('demo/invites', wish).expect(403);
    await stale(0);
    await post('demo/invites', { ...wish, role: 'CUSTOMER' }).expect(400);
    await post('demo/invites', { ...wish, maxUses: 1001 }).expect(400);
    const invite = (await post('demo/invites', wish).expect(201)).body;
    expect(invite).toMatchObject({ role: 'BROKER', days: 20, maxUses: 1, uses: 0, note: 'Diwali expo', state: 'OPEN' });
    expect(isInviteCode(invite.code)).toBe(true);
    const offer = (code: string) => http().post('/api/v1/auth/invite').send({ code });
    expect((await offer(invite.code).expect(200)).body).toEqual({ role: 'BROKER', days: 20 });
    expect((await offer('ABCDEFGHJK').expect(404)).body.code).toBe('INVITE_NOT_VALID');
    await offer('abc').expect(400);

    const wrongRole = await register({ role: 'vendor', inviteCode: invite.code });
    expect([wrongRole.res.status, wrongRole.res.body.code, wrongRole.user]).toEqual([409, 'INVITE_NOT_VALID', undefined]);

    await post('demo/setting', { ...START, enabled: false }).expect(200);
    const first = await register({ inviteCode: invite.code });
    expect([first.res.status, first.user.status, first.user.demo_days_own]).toEqual([201, 'DEMO', 20]);
    expect(await daysLeft(first.user.id)).toBeCloseTo(20, 1);
    await post('demo/setting', START).expect(200);

    expect((await offer(invite.code).expect(404)).body.code).toBe('INVITE_NOT_VALID');
    expect((await register({ inviteCode: invite.code })).res.status).toBe(409);
    expect((await get('demo/invites').expect(200)).body.items[0]).toMatchObject({ id: invite.id, uses: 1, state: 'USED_UP' });

    const second = (await post('demo/invites', { ...wish, maxUses: 5 }).expect(201)).body;
    await post(`demo/invites/${second.id}/end`).expect(204);
    await post(`demo/invites/${second.id}/end`).expect(409);
    await offer(second.code).expect(404);
    const third = (await post('demo/invites', { ...wish, maxUses: 5 }).expect(201)).body;
    await db.query(`UPDATE demo_invites SET expires_at = now() - interval '1 minute' WHERE id = $1`, [third.id]);
    await offer(third.code).expect(404);
    expect((await get('demo/invites').expect(200)).body.items.map((i: { state: string }) => i.state).slice(0, 2)).toEqual(['OVER', 'ENDED']);
  });

  it('invite: one person still gets only one demo; approved later it is the days of the invite', async () => {
    const invite = (await post('demo/invites', { role: 'BUILDER', days: 25, maxUses: 5, validDays: 7 }).expect(201)).body;
    const phone = `8${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    await db.query(`INSERT INTO demo_grants (id, user_id, phone_hash, email_hash) VALUES ($1, $1, $2, 'x')`, [randomUUID(), keyedHash(config.hashSecret, 'phone', `+91${phone}`)]);
    const { user } = await register({ role: 'builder', inviteCode: invite.code, phone });
    expect([user.status, user.review_flags, user.demo_ends_at]).toEqual(['PENDING', ['PHONE_USED_DEMO'], null]);
    expect((await get(`members/${user.id}`).expect(200)).body.demoDays).toBe(25);
    await post(`members/${user.id}/approve`, { as: 'demo' }).expect(204);
    expect(await daysLeft(user.id)).toBeCloseTo(25, 1);
  });
});
