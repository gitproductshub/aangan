import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { DatabaseService } from '../src/database/database.service.js';
import { NewsSenderService } from '../src/news/news-sender.service.js';
import { ApiUseService } from '../src/watch/api-use.service.js';
import { netOf } from '../src/rate-limit/client-ip.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const WHY = 'Somebody tries codes from there';
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

describe('one internet connection', () => {
  it('IPv4 as it is, IPv6 as the /64 of one house, everything else refused', () => {
    expect(netOf(' 49.36.10.7 ')).toBe('49.36.10.7');
    expect(netOf('::ffff:49.36.10.7')).toBe('49.36.10.7');
    expect(netOf('2405:0201:2000:30ab:9c1f:1:2:3')).toBe('2405:201:2000:30ab::/64');
    expect(netOf('2405:201:2000:30ab::1')).toBe('2405:201:2000:30ab::/64');
    expect(netOf('2405:201:2000:30ab::/64')).toBe('2405:201:2000:30ab::/64');
    expect(netOf('::1')).toBe('0:0:0:0::/64');
    for (const wrong of ['', '49.36.10', '49.36.10.0/8', 'aangan.in', '300.1.1.1', 'fe80::1%eth0', "1.1.1.1' OR 1=1"]) expect(netOf(wrong), wrong).toBeNull();
  });
});

// Super Admin > Aangan control > "Watch" (P1 Security "rate limit settings, blocked IP, API usage monitor", V5-24 "Nigrani"; Phase 10.4).
describe('Watch (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let admin: Person;
  const made: string[] = [];
  /** An address nobody else of the tests has. */
  const freshIp = () => `10.${[1, 2, 3].map(() => Math.floor(Math.random() * 254) + 1).join('.')}`;
  const person = async (role: 'BROKER' | 'CUSTOMER' | 'SUPER_ADMIN') => {
    const one = await memberWithSessions(db, testConfig().hashSecret, { role });
    made.push(one.id);
    return one;
  };
  const get = (path: string, { who, ip = '10.0.0.1' }: { who?: { cookies: string[] }; ip?: string } = {}) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '').set('X-Forwarded-For', ip);
  const post = (path: string, body: object, { who = admin, ip = '10.0.0.1' }: { who?: { cookies: string[] }; ip?: string } = {}) =>
    request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('X-Forwarded-For', ip).set('Idempotency-Key', randomUUID()).send(body);
  const alerts = async (ip: string) => (await db.query('SELECT * FROM alerts WHERE ip = $1 ORDER BY id', [ip])).rows;
  const until = async <T>(look: () => Promise<T[]>): Promise<T[]> => {
    for (let i = 0; i < 40; i++) {
      const found = await look();
      if (found.length > 0) return found;
      await wait(50);
    }
    return [];
  };
  const start = async (extra: Record<string, string> = {}) => {
    await app?.close();
    app = await createApp(testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', RATE_LIMIT_OTP_SEND: '100000', ...extra }));
    await app.init();
  };
  const clean = async () => {
    await db.query("DELETE FROM platform_settings WHERE key = 'limits'");
    await db.query('DELETE FROM blocked_ips');
    await db.query('DELETE FROM alerts');
  };

  beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
  });
  beforeEach(async () => {
    await clean();
    await start();
    admin = await person('SUPER_ADMIN');
  });
  afterEach(clean);
  afterAll(async () => {
    await app.close();
    await db.query('DELETE FROM users WHERE id = ANY ($1::uuid[])', [made]);
    await db.end();
  });

  it('only Super Admin; every change needs a fresh authenticator check and a reason', async () => {
    const staff = await staffWith(db, testConfig().hashSecret, ['tickets.work']);
    made.push(staff.id);
    const broker = await person('BROKER');
    for (const path of ['admin/watch', 'admin/watch/alerts', 'admin/watch/blocked', 'admin/watch/use?by=member&days=1', 'admin/watch/use/one?days=1']) {
      await get(path).expect(401);
      await get(path, { who: broker }).expect(403);
      await get(path, { who: staff }).expect(403);
      await get(path, { who: admin }).expect(200);
    }
    await post('admin/watch/limits', { what: 'login', value: 100 }).expect(400);
    await post('admin/watch/blocked', { address: '49.36.10.7' }).expect(400);
    await db.query("UPDATE sessions SET two_factor_verified_at = now() - interval '1 hour' WHERE user_id = $1", [admin.id]);
    for (const [path, body] of [['limits', { what: 'login', value: 100, reason: WHY }], ['limits/reset', { reason: WHY }], ['blocked', { address: '49.36.10.7', reason: WHY }], [`blocked/${randomUUID()}/open`, { reason: WHY }]] as const) {
      expect((await post(`admin/watch/${path}`, body).expect(403)).body.code, path).toBe('TWO_FACTOR_REQUIRED');
    }
  });

  it('a limit counts at once, stands in the change log, can go back; too low is refused', async () => {
    const before = (await get('admin/watch', { who: admin }).expect(200)).body;
    expect(before.limits.now).toEqual(before.limits.defaults);
    expect(before).toMatchObject({ waiting: 0, own: '10.0.0.1', perDay: { listings: expect.any(Number), enquiries: expect.any(Number) } });
    for (const [what, value] of [['login', 5], ['perAccount', 1], ['megabytes', 0], ['search', 1_000_000]] as const) expect((await post('admin/watch/limits', { what, value, reason: WHY }).expect(400)).body.code).toBe('LIMIT_INVALID');
    await post('admin/watch/limits', { what: 'bell', value: 100, reason: WHY }).expect(400);

    await post('admin/watch/limits', { what: 'search', value: 60, reason: WHY }).expect(204);
    const ip = freshIp();
    const looks = await Promise.all(Array.from({ length: 62 }, () => get('site/map-look', { ip }).then(() => get('site/properties', { ip }))));
    expect(looks.filter((r) => r.status === 429)).toHaveLength(2);
    expect((await until(() => alerts(ip)))[0]).toMatchObject({ kind: 'TRAFFIC', ip });

    const log = (await get('admin/audit?group=settings&limit=10', { who: admin }).expect(200)).body.items[0];
    expect(log).toMatchObject({ action: 'limits.change', reason: WHY, facts: [{ what: 'limit_search', from: '600', to: '60' }] });
    // The next start of the server knows it too.
    await start();
    await wait(200);
    expect((await get('admin/watch', { who: admin }).expect(200)).body.limits.now.search).toBe(60);
    await post('admin/watch/limits/reset', { reason: WHY }).expect(204);
    expect((await get('admin/watch', { who: admin }).expect(200)).body.limits.now).toEqual(before.limits.defaults);
  });

  it('a blocked connection gets nothing, a Super Admin still gets in, and opened it works again', async () => {
    const [ip, broker] = [freshIp(), await person('BROKER')];
    await get('auth/me', { who: broker, ip }).expect(200);
    expect((await post('admin/watch/blocked', { address: '10.0.0.1', reason: WHY }).expect(400)).body.code).toBe('IP_OWN');
    expect((await post('admin/watch/blocked', { address: 'all of them', reason: WHY }).expect(400)).body.code).toBe('IP_INVALID');
    await post('admin/watch/blocked', { address: ip, days: 7, reason: WHY }).expect(204);
    expect((await post('admin/watch/blocked', { address: ip, reason: WHY }).expect(409)).body.code).toBe('IP_ALREADY');

    for (const path of ['auth/me', 'auth/session', 'site/home', 'my-listings']) expect((await get(path, { who: broker, ip }).expect(403)).body.code, path).toBe('IP_BLOCKED');
    expect((await get('site/properties', { ip }).expect(403)).body.code).toBe('IP_BLOCKED');
    expect((await post('auth/register', {}, { who: broker, ip }).expect(403)).body.code).toBe('IP_BLOCKED');
    // Never locked out (rule 9): what a login needs is open, but slowly; a login of a Super Admin works as always.
    await get('auth/login-options', { ip }).expect(200);
    await get('health', { ip }).expect(200);
    await get('auth/me', { who: admin, ip }).expect(200);
    await get('admin/watch', { who: admin, ip }).expect(200);
    const sends = await Promise.all(Array.from({ length: 12 }, () => post('otp/email/send', {}, { who: { cookies: [] }, ip })));
    expect(sends.filter((r) => r.status === 429)).toHaveLength(2);
    // Everybody else goes on.
    await get('auth/me', { who: broker }).expect(200);

    const [row] = (await get('admin/watch/blocked', { who: admin }).expect(200)).body.items;
    expect(row).toMatchObject({ net: ip, reason: WHY, state: 'ON', until: expect.any(String) });
    await post(`admin/watch/blocked/${row.id}/open`, { reason: 'It was the office of a broker' }).expect(204);
    await get('auth/me', { who: broker, ip }).expect(200);
    expect((await get('admin/watch/blocked', { who: admin }).expect(200)).body.items[0].state).toBe('OPENED');
    // Once more; and one that ran out is over by itself.
    await post('admin/watch/blocked', { address: ip, reason: WHY }).expect(204);
    await db.query('ALTER TABLE blocked_ips DISABLE TRIGGER USER');
    await db.query("UPDATE blocked_ips SET until = now() - interval '1 minute' WHERE opened_at IS NULL");
    await db.query('ALTER TABLE blocked_ips ENABLE TRIGGER USER');
    await start();
    await wait(200);
    await get('auth/me', { who: broker, ip }).expect(200);
    await post('admin/watch/blocked', { address: ip, reason: WHY }).expect(204);

    const log = (await get('admin/audit?group=settings&limit=10', { who: admin }).expect(200)).body.items.map((i: { action: string; reason: string }) => [i.action, i.reason]);
    expect(log.slice(0, 4)).toEqual([['connection.block', WHY], ['connection.block', WHY], ['connection.open', 'It was the office of a broker'], ['connection.block', WHY]]);
    // The change log is no place for an address of a person.
    expect((await db.query('SELECT count(*)::int AS n FROM audit_logs WHERE details::text LIKE $1', [`%${ip}%`])).rows[0].n).toBe(0);
  });

  it('many login tries from one connection: one alert, on every Super Admin bell at once; again = the same alert', async () => {
    await post('admin/watch/limits', { what: 'tries', value: 10, reason: WHY }).expect(204);
    const [ip, other] = [freshIp(), await person('SUPER_ADMIN')];
    const tryLogin = () => post('auth/login/email', {}, { who: { cookies: [] }, ip });
    for (let i = 0; i < 9; i++) await tryLogin();
    await wait(200);
    expect(await alerts(ip)).toHaveLength(0);
    await tryLogin();
    const [alert] = await until(() => alerts(ip));
    expect(alert).toMatchObject({ kind: 'LOGIN', number: 10, seen_at: null });
    for (const { id: userId } of [admin, other]) {
      const { rows } = await db.query("SELECT kind, link FROM news WHERE user_id = $1 AND kind = 'WORK.ALERT'", [userId]);
      expect(rows).toEqual([{ kind: 'WORK.ALERT', link: `/app/settings/watch?alert=${alert.id}` }]);
    }
    await app.get(NewsSenderService).sendDue();
    const [news] = (await get('news?locale=en', { who: admin }).expect(200)).body.items;
    // Rule 8: nothing about whom on a locked phone.
    expect(JSON.stringify(news)).not.toContain(ip);
    for (let i = 0; i < 10; i++) await tryLogin();
    await until(async () => (await alerts(ip)).filter((a) => a.number === 20));
    expect((await alerts(ip)).map((a) => a.number)).toEqual([20]);

    const list = (await get('admin/watch/alerts', { who: admin }).expect(200)).body.items.filter((a: { ip: string }) => a.ip === ip);
    expect(list).toEqual([expect.objectContaining({ id: alert.id, kind: 'LOGIN', ip, number: 20, blocked: false, seen: false, member: null })]);
    expect((await get(`admin/watch/alerts?id=${alert.id}`, { who: admin }).expect(200)).body.items.map((a: { id: string }) => a.id)).toEqual([alert.id]);
    expect((await get(`admin/watch/alerts?id=${randomUUID()}`, { who: admin }).expect(200)).body.items).toEqual([]);
    expect((await get('admin/watch', { who: admin }).expect(200)).body.waiting).toBeGreaterThan(0);
    await post(`admin/watch/alerts/${alert.id}/seen`, {}).expect(204);
    expect((await alerts(ip))[0].seen_at).not.toBeNull();
    await post('admin/watch/alerts/seen', {}).expect(204);
    expect((await get('admin/watch', { who: admin }).expect(200)).body.waiting).toBe(0);
  });

  it('much data by one member: an alert with his name; the use shows who, when, which API, how often', async () => {
    await post('admin/watch/limits', { what: 'megabytes', value: 5, reason: WHY }).expect(204);
    const broker = await person('BROKER');
    const use = app.get(ApiUseService);
    // Only the 50 busiest are shown: other tests used Aangan today too.
    await use.flush();
    await db.query('DELETE FROM api_use');
    for (let i = 0; i < 3; i++) await get('my-listings', { who: broker }).expect(200);
    await get('my-listings/not-an-id', { who: broker }).expect(400);
    await get('site/home').expect(200);
    await use.flush();
    await get('my-listings', { who: broker }).expect(200);
    await use.flush();
    const rows = (await get('admin/watch/use?by=member&days=1', { who: admin }).expect(200)).body;
    const his = rows.find((r: { member: { id: string } | null }) => r.member?.id === broker.id);
    expect(his).toMatchObject({ count: 5, refused: 1, member: { fullName: expect.any(String), role: 'BROKER' }, lastAt: expect.any(String) });
    expect(his.bytes).toBeGreaterThan(0);
    expect(rows.some((r: { member: null }) => r.member === null)).toBe(true);
    const one = (await get(`admin/watch/use/one?member=${broker.id}&days=7`, { who: admin }).expect(200)).body;
    expect(one.days).toEqual([{ day: expect.stringMatching(/^\d{4}-\d\d-\d\d$/), count: 5 }]);
    expect(one.rows).toEqual([expect.objectContaining({ route: 'GET /my-listings', count: 4 }), expect.objectContaining({ route: 'GET /my-listings/:id', count: 1, refused: 1 })]);
    // Never an address with an ID or a search in it.
    expect(JSON.stringify(one)).not.toContain('not-an-id');
    const routes = (await get('admin/watch/use?by=route&days=30', { who: admin }).expect(200)).body;
    expect(routes.map((r: { route: string }) => r.route)).toContain('GET /my-listings');
    const who = (await get(`admin/watch/use/one?route=${encodeURIComponent('GET /my-listings')}&days=1`, { who: admin }).expect(200)).body;
    expect(who.rows.some((r: { member: { id: string } | null }) => r.member?.id === broker.id)).toBe(true);

    // 6 MB of lists for the same member.
    const answered = (bytes: number, type: string) => {
      const heard: (() => void)[] = [];
      return { res: { statusCode: 200, getHeader: (name: string) => (name === 'content-length' ? bytes : type), once: (_: 'finish', done: () => void) => heard.push(done) }, finish: () => heard.forEach((done) => done()) };
    };
    const { requestContext, setRequestMember } = await import('../src/common/request-context.js');
    const ask = (bytes: number, type: string) =>
      requestContext({ headers: {} }, { setHeader: () => undefined }, () => {
        const { res, finish } = answered(bytes, type);
        use.count({ method: 'GET', headers: {}, route: { path: '/api/v1/my-listings' } }, res as never, () => undefined);
        setRequestMember(broker.id, 'BROKER');
        finish();
      });
    const about = async () => (await db.query('SELECT kind, number FROM alerts WHERE user_id = $1', [broker.id])).rows;
    // Photos are what a page is made of.
    ask(40_000_000, 'image/webp');
    await wait(200);
    expect(await about()).toEqual([]);
    ask(6_000_000, 'application/json');
    expect(await until(about)).toEqual([{ kind: 'DATA', number: 6 }]);
    const [alert] = (await get('admin/watch/alerts', { who: admin }).expect(200)).body.items;
    expect(alert).toMatchObject({ kind: 'DATA', member: { id: broker.id, role: 'BROKER' }, ip: null });
  });

  it('the database: only the server writes alerts and use, nobody but Super Admin reads them, a block cannot be rewritten', async () => {
    const database = app.get(DatabaseService);
    const broker = await person('BROKER');
    const ip = freshIp();
    await post('admin/watch/blocked', { address: ip, reason: WHY }).expect(204);
    const asBroker = { kind: 'member' as const, userId: broker.id, role: 'BROKER' as const };
    const asAdmin = { kind: 'member' as const, userId: admin.id, role: 'SUPER_ADMIN' as const };
    await database.run({ kind: 'system', reason: 'test' }, (d) => d.$queryRaw`SELECT app_raise_alert('LOGIN', '10.9.9.9', NULL, NULL, 1)`);
    expect(await database.run(asBroker, async (d) => [await d.alert.count(), await d.blockedIp.count(), await d.apiUse.count()])).toEqual([0, 0, 0]);
    expect(await database.run({ kind: 'visitor' }, async (d) => [await d.alert.count(), await d.blockedIp.count(), await d.apiUse.count()])).toEqual([0, 0, 0]);
    for (const actor of [asBroker, asAdmin]) {
      await expect(database.run(actor, (d) => d.$queryRaw`SELECT app_raise_alert('LOGIN', '10.9.9.9', NULL, NULL, 1)`)).rejects.toThrow();
      await expect(database.run(actor, (d) => d.$executeRaw`INSERT INTO api_use (day, route, count, last_at) VALUES (now(), 'GET /x', 1, now())`)).rejects.toThrow();
      await expect(database.run(actor, (d) => d.$executeRaw`INSERT INTO alerts (kind) VALUES ('LOGIN')`)).rejects.toThrow();
    }
    await expect(database.run(asBroker, (d) => d.blockedIp.create({ data: { net: '1.2.3.4', reason: 'x', byId: broker.id } }))).rejects.toThrow();
    await expect(database.run(asAdmin, (d) => d.alert.updateMany({ data: { ip: '1.2.3.4' } }))).rejects.toThrow('only seen or not');
    await expect(database.run(asAdmin, (d) => d.blockedIp.updateMany({ data: { reason: 'another one' } }))).rejects.toThrow('only open it');
    expect(await database.run(asAdmin, async (d) => (await d.blockedIp.deleteMany()).count + (await d.alert.deleteMany()).count)).toBe(0);
  });
});
