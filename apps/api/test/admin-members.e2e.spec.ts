import 'reflect-metadata';
import { randomBytes, randomUUID } from 'node:crypto';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import type { INestApplication } from '@nestjs/common';
import { ModulesContainer } from '@nestjs/core';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RolesGuard } from '../src/auth/roles.guard.js';
import { SessionGuard } from '../src/auth/session.guard.js';
import { newTotpSecret, totpCode } from '../src/auth/totp.js';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { DatabaseService } from '../src/database/database.service.js';
import { LiveEvents } from '../src/live/live-events.js';
import { memberWithSessions, withWhy } from './session-helpers.js';
import { testConfig } from './test-config.js';

// Super Admin > Members + Approvals (Phase 2.1; P1 Members / Demo, V5-21).
describe('Super Admin members and approvals (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let config: ReturnType<typeof testConfig>;
  let admin: Awaited<ReturnType<typeof memberWithSessions>>;
  const http = () => request(app.getHttpServer());
  const get = (path: string, cookie = admin.cookies[0] ?? '') => http().get(`/api/v1/admin/${path}`).set('Cookie', cookie);
  const post = (path: string, body: object = {}, cookie = admin.cookies[0] ?? '') =>
    http().post(`/api/v1/admin/${path}`).set('Cookie', cookie).send(withWhy(path, body));
  const add = (role: string, status = 'ACTIVE', name?: string) => memberWithSessions(db, config.hashSecret, { role, status, name });
  const row = async (id: string) => (await db.query('SELECT * FROM users WHERE id = $1', [id])).rows[0];
  const stale = (id: string) => db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '6 minutes' WHERE user_id = $1`, [id]);

  beforeAll(async () => {
    config = testConfig();
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await add('SUPER_ADMIN');
  });
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('authz: logged out 401; every other role 403 on every admin route', async () => {
    const target = await add('BROKER');
    const routes: [string, string, object?][] = [
      ['get', 'members'],
      ['get', 'members/summary'],
      ['get', `members/${target.id}`],
      ['get', 'approvals'],
      ['get', 'approvals/summary'],
      ['post', 'approvals/approve', { ids: [target.id], as: 'active' }],
      ['post', `members/${target.id}/approve`, { as: 'active' }],
      ...['reject', 'suspend', 'block', 'restore'].map((a): [string, string, object] => ['post', `members/${target.id}/${a}`, { reason: 'test reason' }]),
      ['post', '2fa/confirm', { code: '123456' }],
      ['post', 'members/together', { ids: [target.id], action: 'block', reason: 'test reason' }],
      ['post', `members/${target.id}/logout`, {}],
      ['post', `members/${target.id}/2fa-reset`, { reason: 'test reason' }],
      ...['give-back', 'free'].map((a): [string, string, object] => ['post', `members/${target.id}/old-emails/${randomUUID()}/${a}`, { reason: 'test reason' }]),
      ['post', `members/${target.id}/merge`, { otherId: randomUUID(), reason: 'test reason' }],
      ['get', 'policy'],
      ['post', 'policy/draft', { rev: 0, doc: 'terms', change: 'remove', index: 0 }],
      ['post', 'policy/draft/discard', {}],
      ['post', 'policy/draft/translate', { rev: 1 }],
      ['post', 'policy/publish', { rev: 1, askAgain: true }],
      ['get', 'policy/versions'],
      ['get', `policy/versions/${randomUUID()}`],
      ['get', 'demo'],
      ['post', 'demo/setting', { enabled: true, start: 'REGISTRATION', platformDays: 7, days: { BROKER: 7, BUILDER: 10, DEVELOPER: 10, VENDOR: 7 } }],
      ['get', 'demo/members?list=running'],
      ['post', `members/${target.id}/demo`, { change: 'activate', reason: 'test reason' }],
      ['get', 'demo/apply'],
      ['post', 'demo/apply', { expect: 1 }],
      ['get', 'demo/invites'],
      ['post', 'demo/invites', { role: 'BROKER', days: 10, maxUses: 1, validDays: 7 }],
      ['post', `demo/invites/${randomUUID()}/end`, {}],
      ['get', 'security'],
      ['post', 'security/two-factor', { CUSTOMER: false, BROKER: false, BUILDER: false, DEVELOPER: false, VENDOR: false }],
      ['post', 'security/devices', { CUSTOMER: 2, BROKER: 1, BUILDER: 1, DEVELOPER: 1, VENDOR: 1 }],
      ['get', 'audit'],
      ['get', 'team'],
      ['post', 'team/super-admins', { fullName: 'New Admin', email: 'new-admin@example.com' }],
      ...['close', 'open'].map((a): [string, string, object] => ['post', `team/${target.id}/${a}`, { reason: 'test reason' }]),
      ['get', 'staff'],
      ['post', 'staff', { fullName: 'New Staff', email: 'new-staff@example.com', roleId: randomUUID() }],
      ['post', `staff/${target.id}/role`, { roleId: randomUUID() }],
      ['post', `staff/${target.id}/two-factor-reset`, { reason: 'test reason' }],
      ['get', 'staff-roles'],
      ['post', 'staff-roles', { name: 'Night desk', scope: 'ALL', rights: [] }],
      ['post', `staff-roles/${randomUUID()}`, { name: 'Night desk', scope: 'ALL', rights: [] }],
      ['get', 'search?q=ramesh'],
      ...['members', 'team', 'invites', 'lists'].map((k): [string, string] => ['get', `search/${k}?q=ramesh`]),
      ['get', 'rera'],
      ...['approve', 'again'].map((a): [string, string, object] => ['post', `rera/${randomUUID()}/${a}`, {}]),
      ...['refuse', 'remove'].map((a): [string, string, object] => ['post', `rera/${randomUUID()}/${a}`, { reason: 'test reason' }]),
      ['get', 'lists?kind=CITY'],
      ['get', `lists/${randomUUID()}`],
      ['post', 'lists', { kind: 'CITY', en: 'Veraval' }],
      ['post', `lists/${randomUUID()}`, { en: 'Veraval' }],
      ...['remove', 'back'].map((a): [string, string, object] => ['post', `lists/${randomUUID()}/${a}`, {}]),
      ['get', 'phone-changes'],
      ['post', `phone-changes/${randomUUID()}/approve`, {}],
      ['post', `phone-changes/${randomUUID()}/refuse`, { reason: 'test reason' }],
    ];
    for (const [method, path, body] of routes) {
      await (method === 'get' ? http().get(`/api/v1/admin/${path}`) : http().post(`/api/v1/admin/${path}`).send(body)).expect(401);
    }
    for (const role of ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR', 'STAFF']) {
      const cookie = (await add(role)).cookies[0] ?? '';
      for (const [method, path, body] of routes) {
        // Staff confirm their own rights' changes with the authenticator too (Phase 2.5).
        if (role === 'STAFF' && path === '2fa/confirm') continue;
        const res = await (method === 'get' ? get(path, cookie) : post(path, body, cookie));
        expect([res.status, res.body.code], `${role} ${path}`).toEqual([403, 'NOT_ALLOWED']);
      }
    }
    expect((await row(target.id)).status).toBe('ACTIVE');
  });

  it('every controller under /admin carries the login AND the role check (deny by default)', () => {
    let seen = 0;
    for (const module of app.get(ModulesContainer).values()) {
      for (const { metatype } of module.controllers.values()) {
        if (!metatype || !String(Reflect.getMetadata(PATH_METADATA, metatype) ?? '').startsWith('admin')) continue;
        seen++;
        const guards: unknown[] = Reflect.getMetadata(GUARDS_METADATA, metatype) ?? [];
        expect(guards.indexOf(SessionGuard)).toBeGreaterThanOrEqual(0);
        expect(guards.indexOf(RolesGuard)).toBeGreaterThan(guards.indexOf(SessionGuard));
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('list: filters, search by name / email / full phone, cursor pages, no contact data and no staff', async () => {
    const tag = `Zed${randomUUID().slice(0, 8).replace(/[0-9]/g, 'x')}`;
    const ids: string[] = [];
    for (let i = 0; i < 23; i++) ids.push((await add('VENDOR', 'ACTIVE', `Ramesh ${tag}`)).id);
    await add('STAFF', 'ACTIVE', `Ramesh ${tag}`);
    const first = await get(`members?role=VENDOR&q=${tag.toLowerCase()}`).expect(200);
    expect(first.body.items).toHaveLength(20);
    expect(first.body.total).toBe(23);
    const second = await get(`members?role=VENDOR&q=${tag}&cursor=${first.body.nextCursor}`).expect(200);
    expect(second.body).toMatchObject({ nextCursor: null, total: 23 });
    const all = [...first.body.items, ...second.body.items].map((m: { id: string }) => m.id);
    expect([...all].sort()).toEqual([...ids].sort());
    expect((await get(`members?q=${tag}`).expect(200)).body.total).toBe(23);
    expect(Object.keys(first.body.items[0]).sort()).toEqual(
      ['city', 'createdAt', 'demoDaysLeft', 'email', 'emailVerified', 'flags', 'fullName', 'id', 'phoneVerified', 'rejected', 'role', 'status', 'suspendedUntil'].sort(),
    );

    const phone = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    const one = ids[0] ?? '';
    await db.query('UPDATE users SET phone_hash = $2, phone_encrypted = $3 WHERE id = $1', [
      one,
      keyedHash(config.hashSecret, 'phone', `+91${phone}`),
      encryptText(config.hashSecret, 'phone', `+91${phone}`),
    ]);
    const byPhone = await get(`members?q=${encodeURIComponent(`+91 ${phone}`)}`).expect(200);
    expect(byPhone.body.items.map((m: { id: string }) => m.id)).toEqual([one]);
    expect((await get(`members?q=${phone.slice(0, 5)}`).expect(200)).body.items).toEqual([]);
    const byEmail = await get(`members?q=t-${one}@exam`).expect(200);
    expect(byEmail.body.items.map((m: { id: string }) => m.id)).toEqual([one]);

    await get('members?role=SUPER_ADMIN').expect(400);
    await get('members?cursor=x').expect(400);
    await get('members?secret=1').expect(400);
    const detail = await get(`members/${one}`).expect(200);
    expect(detail.body).toMatchObject({ phone: `+91${phone}`, email: `t-${one}@example.com`, devicesLoggedIn: 1, history: [] });
    expect(JSON.stringify(detail.body)).not.toMatch(/hash|encrypted|secret/i);
  });

  it('list: the newest member is on top, the first one at the bottom', async () => {
    const name = `Kram ${randomBytes(4).toString('hex')}`;
    const ids: string[] = [];
    // Made the way registration does it (the id carries the time), not with the random ids of the test helper.
    const database = app.get(DatabaseService);
    for (let i = 0; i < 3; i++) {
      const email = `${randomBytes(6).toString('hex')}@example.com`;
      const made = await database.run({ kind: 'system', reason: 'test: new member' }, (tx) =>
        tx.user.create({ data: { role: 'VENDOR', status: 'ACTIVE', fullName: name, email, emailNormalized: email }, select: { id: true } }),
      );
      ids.push(made.id);
    }
    const res = await get(`members?q=${encodeURIComponent(name)}`).expect(200);
    expect(res.body.items.map((m: { id: string }) => m.id)).toEqual(ids.reverse());
  });

  it('page numbers: jump, back and last page give the same rows as reading on; the limit is checked', async () => {
    const tag = `Pager${randomUUID().slice(0, 8).replace(/[0-9]/g, 'x')}`;
    for (let i = 0; i < 53; i++) await add('VENDOR', 'ACTIVE', tag);
    const ids = async (query: string) => {
      const res = await get(`members?q=${tag}&${query}`).expect(200);
      expect(res.body.total).toBe(53);
      return res.body.items.map((m: { id: string }) => m.id) as string[];
    };
    const all = await ids('limit=100');
    expect(all).toHaveLength(53);
    const page = (n: number) => all.slice((n - 1) * 10, n * 10);
    expect(await ids('limit=10')).toEqual(page(1));
    expect(await ids('')).toEqual(all.slice(0, 20));
    expect(await ids(`limit=10&cursor=${page(1).at(-1)}`)).toEqual(page(2));
    expect(await ids(`limit=10&cursor=${page(1).at(-1)}&skip=2`)).toEqual(page(4));
    expect(await ids(`limit=10&cursor=${page(4)[0]}&back=1`)).toEqual(page(3));
    expect(await ids(`limit=10&cursor=${page(6)[0]}&back=1&skip=3`)).toEqual(page(2));
    // The last page holds what is left over (3), not the last 10.
    expect(await ids('limit=10&end=1')).toEqual(page(6));
    for (const bad of ['limit=30', 'limit=1000', 'limit=all', 'limit=-1', 'skip=4', 'back=2']) await get(`members?${bad}`).expect(400);
    await get('approvals?limit=100').expect(200);
    await get('approvals?limit=101').expect(400);
  });

  it('rows per page: remembered for the member; 100 only for Super Admin and staff', async () => {
    const save = (cookie: string, rows: unknown) => http().post('/api/v1/account/rows-per-page').set('Cookie', cookie).send({ rows });
    const saved = async (cookie: string) => (await http().get('/api/v1/auth/session').set('Cookie', cookie).expect(200)).body.member.rowsPerPage;
    const broker = (await add('BROKER')).cookies[0] ?? '';
    expect(await saved(broker)).toBe(20);
    await save(broker, 50).expect(204);
    expect(await saved(broker)).toBe(50);
    for (const bad of [100, 30, 0, 'all', null]) await save(broker, bad).expect(400);
    expect(await saved(broker)).toBe(50);
    for (const role of ['SUPER_ADMIN', 'STAFF']) {
      const cookie = (await add(role)).cookies[0] ?? '';
      await save(cookie, 100).expect(204);
      expect(await saved(cookie)).toBe(100);
    }
    await http().post('/api/v1/account/rows-per-page').send({ rows: 10 }).expect(401);
  });

  it('summary: cards, orange strip and role tabs count the same members as the list', async () => {
    const read = async () => (await get('members/summary').expect(200)).body;
    const before = await read();
    const waiting = await add('BUILDER', 'PENDING');
    await db.query(`UPDATE users SET review_flags = '{DEVICE_USED_DEMO}', created_at = now() - interval '400 days' WHERE id = $1`, [waiting.id]);
    const refused = await add('BUILDER', 'PENDING');
    await db.query('UPDATE users SET rejected_at = now() WHERE id = $1', [refused.id]);
    for (const status of ['ACTIVE', 'SUSPENDED', 'BLOCKED', 'CLOSED']) await add('VENDOR', status);
    await add('STAFF');
    const after = await read();
    const grown = (key: string) => after[key] - before[key];
    expect(['total', 'newThisWeek', 'waiting', 'flagged', 'active', 'held'].map(grown)).toEqual([6, 5, 1, 1, 1, 2]);
    expect(after.roles.BUILDER - before.roles.BUILDER).toBe(2);
    expect(after.roles.VENDOR - before.roles.VENDOR).toBe(4);
    expect(Object.keys(after.roles).sort()).toEqual(['BROKER', 'BUILDER', 'CUSTOMER', 'DEVELOPER', 'VENDOR']);
    expect(Date.now() - Date.parse(after.oldestWaitingAt)).toBeGreaterThan(399 * 86_400_000);
    expect((await get('members').expect(200)).body.total).toBe(after.total);
  });

  it('list: the full email for Super Admin, also of a closed account', async () => {
    const m = await add('BROKER');
    const read = async () => (await get(`members?q=t-${m.id}@`).expect(200)).body.items[0];
    expect((await read()).email).toBe(`t-${m.id}@example.com`);
    await db.query(`UPDATE users SET status = 'CLOSED' WHERE id = $1`, [m.id]);
    // Nothing is hidden from Super Admin (owner rule 24/12/2026), also not of a closed account.
    expect((await read()).email).toBe(`t-${m.id}@example.com`);
  });

  it('list: HELD = suspended and blocked together, as many as the card says', async () => {
    const tag = `Held${randomBytes(4).toString('hex').replace(/[0-9]/g, 'x')}`;
    for (const status of ['SUSPENDED', 'BLOCKED', 'ACTIVE', 'CLOSED']) await add('VENDOR', status, tag);
    const res = await get(`members?status=HELD&q=${tag}`).expect(200);
    expect(res.body.items.map((m: { status: string }) => m.status).sort()).toEqual(['BLOCKED', 'SUSPENDED']);
    expect((await get('members?status=HELD').expect(200)).body.total).toBe((await get('members/summary').expect(200)).body.held);
  });

  it('list: a passed demo counts as "demo ended", not as demo', async () => {
    const tag = `Demo${randomUUID().slice(0, 8).replace(/[0-9]/g, 'x')}`;
    const m = await add('BROKER', 'DEMO', tag);
    await db.query(`UPDATE users SET demo_ends_at = now() - interval '1 hour' WHERE id = $1`, [m.id]);
    expect((await get(`members?status=DEMO&q=${tag}`).expect(200)).body.items).toEqual([]);
    const ended = await get(`members?status=DEMO_EXPIRED&q=${tag}`).expect(200);
    expect(ended.body.items[0]).toMatchObject({ id: m.id, status: 'DEMO_EXPIRED' });
  });

  it('no N+1: a full page asks the database as often as a page with one member', async () => {
    const tag = `Nplus${randomUUID().slice(0, 8).replace(/[0-9]/g, 'x')}`;
    await add('VENDOR', 'PENDING', tag);
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async (path: string) => {
      const before = spy.mock.calls.length;
      await get(path).expect(200);
      return spy.mock.calls.length - before;
    };
    await count('members');
    const one = await count(`members?q=${tag}`);
    for (let i = 0; i < 12; i++) await add('VENDOR', 'PENDING', tag);
    const many = await count(`members?q=${tag}`);
    expect(one).toBeGreaterThan(0);
    expect(many).toBe(one);
    // The queue is a plain list too: a fixed, small number of questions whatever its length.
    expect(await count('approvals')).toBeLessThanOrEqual(one + 4);
    spy.mockRestore();
  });

  it('approve as demo: starts today with the role\u2019s days, counts as the one demo, tells the member at once', async () => {
    const m = await add('BUILDER', 'PENDING');
    await db.query(`UPDATE users SET review_flags = '{DEVICE_USED_DEMO}', phone_hash = $2 WHERE id = $1`, [m.id, `h-${m.id}`]);
    const told: string[] = [];
    const stop = app.get(LiveEvents).bus.subscribe(m.id, (e) => told.push(e));
    await post(`members/${m.id}/approve`, { as: 'demo' }).expect(204);
    stop();
    expect(told).toEqual(['session']);
    const session = await http().get('/api/v1/auth/session').set('Cookie', m.cookies[0] ?? '').expect(200);
    // Registered 3 days ago, but the demo is a full one from today.
    expect(session.body.member).toMatchObject({ status: 'DEMO', demo: { daysLeft: 10, totalDays: 10 } });
    expect((await db.query('SELECT phone_hash FROM demo_grants WHERE user_id = $1', [m.id])).rows).toEqual([{ phone_hash: `h-${m.id}` }]);
    const again = await post(`members/${m.id}/approve`, { as: 'active' }).expect(409);
    expect(again.body.code).toBe('MEMBER_STATE_CHANGED');
    const detail = await get(`members/${m.id}`).expect(200);
    expect(detail.body.history.map((h: { action: string }) => h.action)).toEqual(['member.approve']);
  });

  it('two approvals at the same moment: only one counts', async () => {
    const m = await add('BROKER', 'PENDING');
    const codes = (await Promise.all([1, 2, 3].map(() => post(`members/${m.id}/approve`, { as: 'demo' })))).map((r) => r.status).sort();
    expect(codes).toEqual([204, 409, 409]);
    expect((await db.query('SELECT 1 FROM demo_grants WHERE user_id = $1', [m.id])).rowCount).toBe(1);
  });

  it('queue: waiting accounts oldest first; reject needs a reason, leaves the queue, can be approved later', async () => {
    const inQueue = async (id: string) => {
      let cursor: string | null = null;
      do {
        const res = await get(`approvals${cursor ? `?cursor=${cursor}` : ''}`).expect(200);
        const found = res.body.items.find((m: { id: string }) => m.id === id);
        if (found) return found as { demoDays: number; flags: string[] };
        cursor = res.body.nextCursor as string | null;
      } while (cursor);
      return null;
    };
    const m = await add('BROKER', 'PENDING');
    await db.query(`UPDATE users SET review_flags = '{PHONE_USED_DEMO}' WHERE id = $1`, [m.id]);
    expect(await inQueue(m.id)).toMatchObject({ demoDays: 7, flags: ['PHONE_USED_DEMO'] });
    await post(`members/${m.id}/reject`, {}).expect(400);
    await post(`members/${m.id}/reject`, { reason: '  a ' }).expect(400);
    await post(`members/${m.id}/reject`, { reason: 'Second demo on the same phone' }).expect(204);
    expect(await inQueue(m.id)).toBeNull();
    const detail = await get(`members/${m.id}`).expect(200);
    expect(detail.body).toMatchObject({ status: 'PENDING', rejected: true });
    expect(detail.body.history[0]).toMatchObject({ action: 'member.reject', reason: 'Second demo on the same phone' });
    await post(`members/${m.id}/reject`, { reason: 'again again' }).expect(409);
    await post(`members/${m.id}/approve`, { as: 'active' }).expect(204);
    expect(await row(m.id)).toMatchObject({ status: 'ACTIVE', rejected_at: null, demo_ends_at: null });
  });

  it('queue: warnings first, then the ready ones; every page, jump and group agrees; filters and numbers too', async () => {
    const tag = `Queue${randomBytes(4).toString('hex').replace(/[0-9]/g, 'x')}`;
    const before = (await get('approvals/summary').expect(200)).body;
    const flagged: string[] = [];
    const ready: string[] = [];
    for (let i = 0; i < 37; i++) {
      const { id } = await add(i % 2 ? 'BUILDER' : 'BROKER', 'PENDING', tag);
      if (i % 3 === 0) await db.query(`UPDATE users SET review_flags = '{DEVICE_USED_DEMO}' WHERE id = $1`, [id]);
      (i % 3 === 0 ? flagged : ready).push(id);
    }
    const ids = async (query: string, total = 37) => {
      const res = await get(`approvals?q=${tag}&${query}`).expect(200);
      expect(res.body.total).toBe(total);
      return res.body.items.map((m: { id: string }) => m.id) as string[];
    };
    const all = [...flagged.sort(), ...ready.sort()];
    expect(await ids('limit=100')).toEqual(all);
    const page = (n: number) => all.slice((n - 1) * 10, n * 10);
    expect(await ids('limit=10')).toEqual(page(1));
    expect(await ids(`limit=10&cursor=${page(1).at(-1)}`)).toEqual(page(2));
    expect(await ids(`limit=10&cursor=${page(1).at(-1)}&skip=1`)).toEqual(page(3));
    expect(await ids(`limit=10&cursor=${page(1).at(-1)}&skip=2`)).toEqual(page(4));
    expect(await ids(`limit=10&cursor=${page(4)[0]}&back=1&skip=2`)).toEqual(page(1));
    expect(await ids(`limit=10&cursor=${page(3)[0]}&back=1`)).toEqual(page(2));
    expect(await ids('limit=10&end=1')).toEqual(page(4));
    expect(await ids('check=flagged&limit=100', 13)).toEqual(flagged);
    expect(await ids('check=ready&limit=100', 24)).toEqual(ready);
    expect(await ids(`check=ready&limit=10&cursor=${ready[9]}`, 24)).toEqual(ready.slice(10, 20));
    expect(await ids('role=BUILDER', 18)).toHaveLength(18);
    const after = (await get('approvals/summary').expect(200)).body;
    expect([after.total - before.total, after.roles.BROKER - before.roles.BROKER, after.roles.BUILDER - before.roles.BUILDER]).toEqual([37, 19, 18]);
    expect(after.total).toBe((await get('approvals').expect(200)).body.total);
    const one = (await get(`approvals?q=${tag}`).expect(200)).body.items[0];
    expect(one.email).toMatch(/^[^•]+@example\.com$/);
    for (const bad of ['check=all', 'role=STAFF', 'status=ACTIVE']) await get(`approvals?${bad}`).expect(400);
  });

  it('approve selected: only waiting accounts without a warning; demo days per role, audit and live event for each', async () => {
    const broker = await add('BROKER', 'PENDING');
    const builder = await add('BUILDER', 'PENDING');
    const customer = await add('CUSTOMER', 'PENDING');
    const flagged = await add('BROKER', 'PENDING');
    await db.query(`UPDATE users SET review_flags = '{EMAIL_USED_DEMO}' WHERE id = $1`, [flagged.id]);
    const refused = await add('BROKER', 'PENDING');
    await db.query('UPDATE users SET rejected_at = now() WHERE id = $1', [refused.id]);
    const blocked = await add('BROKER', 'BLOCKED');
    const staff = await add('STAFF', 'PENDING');
    const told: string[] = [];
    const stop = app.get(LiveEvents).bus.subscribe(builder.id, (e) => told.push(e));
    const ids = [broker, builder, customer, flagged, refused, blocked, staff].map((m) => m.id);
    const res = await post('approvals/approve', { ids, as: 'demo' }).expect(200);
    stop();
    expect(res.body).toEqual({ approved: 3, skipped: 4 });
    expect(told).toEqual(['session']);
    const states = await Promise.all(ids.map(async (id) => (await row(id)).status));
    expect(states).toEqual(['DEMO', 'DEMO', 'ACTIVE', 'PENDING', 'PENDING', 'BLOCKED', 'PENDING']);
    const days = async (id: string) => Math.round((new Date((await row(id)).demo_ends_at).getTime() - Date.now()) / 86_400_000);
    expect([await days(broker.id), await days(builder.id)]).toEqual([7, 10]);
    const grants = await db.query('SELECT user_id, device_hash FROM demo_grants WHERE user_id = ANY($1)', [ids]);
    expect(grants.rows.map((g) => g.user_id).sort()).toEqual([broker.id, builder.id].sort());
    expect(grants.rows.every((g) => g.device_hash)).toBe(true);
    const audit = await db.query(`SELECT entity_id, actor_user_id FROM audit_logs WHERE action = 'member.approve' AND entity_id = ANY($1)`, [ids]);
    expect(audit.rows.map((a) => a.entity_id).sort()).toEqual([broker.id, builder.id, customer.id].sort());
    expect(audit.rows.every((a) => a.actor_user_id === admin.id)).toBe(true);
    expect((await post('approvals/approve', { ids, as: 'demo' }).expect(200)).body).toEqual({ approved: 0, skipped: 7 });

    const x = randomUUID();
    for (const body of [{ ids: [], as: 'demo' }, { ids: [x, x], as: 'demo' }, { ids: ['x'], as: 'demo' }, { ids: [x] }, { ids: Array.from({ length: 101 }, () => randomUUID()), as: 'demo' }]) {
      await post('approvals/approve', body).expect(400);
    }
  });

  it('approve selected: two admins at the same moment approve each account once; no N+1', async () => {
    const make = async (n: number) => {
      const ids: string[] = [];
      for (let i = 0; i < n; i++) ids.push((await add('VENDOR', 'PENDING')).id);
      return ids;
    };
    const ids = await make(6);
    const results = await Promise.all([1, 2].map(() => post('approvals/approve', { ids, as: 'demo' })));
    expect(results.reduce((n, r) => n + r.body.approved, 0)).toBe(6);
    expect((await db.query('SELECT 1 FROM demo_grants WHERE user_id = ANY($1)', [ids])).rowCount).toBe(6);
    const [one, many] = [await make(1), await make(15)];
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async (list: string[]) => {
      const before = spy.mock.calls.length;
      await post('approvals/approve', { ids: list, as: 'active' }).expect(200);
      await new Promise((r) => setTimeout(r, 100));
      return spy.mock.calls.length - before;
    };
    const small = await count(one);
    expect(small).toBeGreaterThan(0);
    expect(await count(many)).toBe(small);
    spy.mockRestore();
  });

  it('block and open again: old state comes back, member told at once, audit with reason; staff accounts are untouchable', async () => {
    const m = await add('BROKER', 'DEMO');
    await db.query(`UPDATE users SET demo_ends_at = now() + interval '2 days' WHERE id = $1`, [m.id]);
    await post(`members/${m.id}/suspend`, { reason: 'Many complaints' }).expect(204);
    await post(`members/${m.id}/block`, { reason: 'Fake listings' }).expect(204);
    await post(`members/${m.id}/block`, { reason: 'Fake listings' }).expect(409);
    const seen = await http().get('/api/v1/auth/session').set('Cookie', m.cookies[0] ?? '').expect(200);
    expect(seen.body.member).toMatchObject({ status: 'BLOCKED', demo: null });
    await post(`members/${m.id}/restore`, { reason: 'Sorted on the phone' }).expect(204);
    expect(await row(m.id)).toMatchObject({ status: 'DEMO', status_before_hold: null });
    const audit = await db.query(`SELECT action, actor_user_id, details FROM audit_logs WHERE entity_id = $1 AND entity_type = 'user' ORDER BY id`, [m.id]);
    expect(audit.rows.map((r) => r.action)).toEqual(['member.suspend', 'member.block', 'member.restore']);
    expect(audit.rows[1]).toMatchObject({ actor_user_id: admin.id, details: { from: 'SUSPENDED', to: 'BLOCKED', reason: 'Fake listings' } });

    for (const role of ['STAFF', 'SUPER_ADMIN']) {
      const other = await add(role);
      await post(`members/${other.id}/block`, { reason: 'Should not work' }).expect(404);
      await get(`members/${other.id}`).expect(404);
    }
    const closed = await add('BROKER', 'CLOSED');
    await post(`members/${closed.id}/block`, { reason: 'Already closed' }).expect(409);
  });

  it('opening a pending account that was suspended never gives free access', async () => {
    const m = await add('BROKER', 'PENDING');
    await post(`members/${m.id}/suspend`, { reason: 'Checking papers' }).expect(204);
    await post(`members/${m.id}/restore`, { reason: 'Checked' }).expect(204);
    expect((await row(m.id)).status).toBe('PENDING');
  });

  it('big changes need a fresh authenticator check: asked, confirmed once, then 5 minutes', async () => {
    const boss = await add('SUPER_ADMIN');
    const cookie = boss.cookies[0] ?? '';
    const secret = newTotpSecret();
    await db.query('UPDATE users SET two_factor_secret_encrypted = $2, two_factor_enabled_at = now() WHERE id = $1', [
      boss.id,
      encryptText(config.hashSecret, 'two-factor-secret', secret),
    ]);
    await stale(boss.id);
    const m = await add('VENDOR');
    for (const action of ['suspend', 'block', 'restore']) {
      const res = await post(`members/${m.id}/${action}`, { reason: 'Wrong shop' }, cookie).expect(403);
      expect(res.body.code).toBe('TWO_FACTOR_REQUIRED');
    }
    const code = totpCode(secret, Math.floor(Date.now() / 30_000));
    const wrong = code === '000000' ? '111111' : '000000';
    expect((await post('2fa/confirm', { code: wrong }, cookie).expect(400)).body.code).toBe('TWO_FACTOR_WRONG');
    await post('2fa/confirm', { code }, cookie).expect(204);
    await post('2fa/confirm', { code }, cookie).expect(400);
    await post(`members/${m.id}/block`, { reason: 'Wrong shop' }, cookie).expect(204);
    expect((await row(m.id)).status).toBe('BLOCKED');
  });
});
