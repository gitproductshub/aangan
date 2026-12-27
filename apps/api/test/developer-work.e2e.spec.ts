import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PROJECT_MONEY, STAFF_RIGHTS } from '@aangan/validation';
import { createApp } from '../src/bootstrap.js';
import { type DbActor, DatabaseService } from '../src/database/database.service.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
type Role = 'DEVELOPER' | 'BUILDER' | 'BROKER' | 'CUSTOMER' | 'VENDOR' | 'STAFF' | 'SUPER_ADMIN';
const ENTRY = { way: 'OUT', what: 'MATERIAL', amount: 73_128_456, day: '2026-03-14', note: 'Dhansukhbhai cement' };
const PLAN = 918_273_645;
/** What nobody but this developer and Super Admin may ever read. */
const SECRET = /73128456|918273645|Dhansukhbhai/;
const DAY = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

// How far a project is, and its money (P3 Project; Phase 7.5): the tests that nobody else gets the money come first.
describe('Progress and money of a project (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let mine: Person;
  let other: Person;
  let id: string;

  const get = (path: string, who?: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, body: object = {}, who: Person = mine) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (role: Role = 'DEVELOPER', name = 'Jayesh Vora'): Promise<Person> => {
    const who = await memberWithSessions(db, secret, { role, name });
    await db.query(`UPDATE users SET city = 'Junagadh' WHERE id = $1`, [who.id]);
    return who;
  };
  const money = (path = '', who = mine) => get(`developer/projects/${id}/money${path}`, who);
  const put = (path = '', body: object = ENTRY, who = mine) => post(`developer/projects/${id}/money${path}`, body, who);
  const all = async (query = '') => (await money(`/entries${query}`).expect(200)).body as { items: { id: string }[]; total: number };
  const project = async (who: Person, more: object = { type: 'TOWNSHIP', kinds: ['PLOT', 'BUNGALOW'] }): Promise<string> => {
    await post('builder/company', { name: 'Sorath Township', since: 2008, about: null, address: null }, who).expect(204);
    return (await post('builder/projects', { name: 'Gir Greens', stage: 'READY', readyBy: null, ...more }, who).expect(200)).body.id;
  };
  const up = async () => {
    await post(`builder/projects/${id}/save`, { areaText: 'Khamdhrol Road' }).expect(204);
    await post(`builder/projects/${id}/send`).expect(204);
    await post(`admin/projects/${id}/approve`, {}, admin).expect(204);
  };
  const as = (who: { id: string }, role: Role) => ({ kind: 'member', userId: who.id, role }) as DbActor;

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await make('SUPER_ADMIN', 'Aangan');
  });
  beforeEach(async () => {
    [mine, other] = [await make(), await make('DEVELOPER', 'Other Developer')];
    [id] = [await project(mine), await project(other)];
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  describe('Only he and Super Admin see the money', () => {
    it('another developer, a builder, a broker, a customer, a vendor, staff and a visitor get nothing; no answer, log or website shows it', async () => {
      const said: string[] = [];
      for (const out of ['stdout', 'stderr'] as const) vi.spyOn(process[out], 'write').mockImplementation((text) => (said.push(String(text)), true));
      await put().expect(204);
      await put('/plan', { amount: PLAN }).expect(204);
      await put('', { ...ENTRY, what: 'BUYERS' }).expect(400);
      const [entry] = (await all()).items;
      const writes: [string, object][] = [['', ENTRY], ['/plan', { amount: 1 }], [`/${entry?.id}`, ENTRY], [`/${entry?.id}/remove`, {}], [`/${entry?.id}/restore`, {}]];
      for (const path of ['', '/entries']) expect((await money(path, other).expect(404)).body.code).toBe('PROJECT_GONE');
      for (const [path, body] of writes) expect((await put(path, body, other)).status, path).toBe(404);
      const staff = await make('STAFF', 'Support');
      const { rows: [role] } = await db.query('INSERT INTO staff_roles (id, name, scope, rights) VALUES ($1, $2, $3, $4) RETURNING id', [randomUUID(), `All ${randomUUID().slice(0, 8)}`, 'ALL', STAFF_RIGHTS]);
      await db.query('UPDATE users SET staff_role_id = $2 WHERE id = $1', [staff.id, role.id]);
      for (const who of [await make('BUILDER'), await make('BROKER'), await make('CUSTOMER'), await make('VENDOR'), staff]) {
        for (const path of ['', '/entries']) {
          await money(path, who).expect(403);
          await get(`admin/project-money/${id}${path}`, who).expect(403);
        }
        for (const [path, body] of writes) expect((await put(path, body, who)).status, path).toBe(403);
      }
      for (const path of ['', '/entries']) await get(`developer/projects/${id}/money${path}`).expect(401);
      await up();
      for (const path of [`site/projects/${id}`, 'site/projects']) expect(JSON.stringify((await get(path).expect(200)).body), path).not.toMatch(SECRET);
      expect(JSON.stringify((await get(`builder/projects/${id}`, mine)).body)).not.toMatch(SECRET);
      for (const [table, column] of [['audit_logs', 'actor_user_id'], ['idempotency_keys', 'user_id']]) expect(JSON.stringify((await db.query(`SELECT * FROM ${table} WHERE ${column} = $1`, [mine.id])).rows)).not.toMatch(SECRET);
      vi.restoreAllMocks();
      expect(said.join('')).not.toMatch(SECRET);
    });

    it('the database itself gives it to nobody else, also not to the server, and holds no readable amount', async () => {
      await put().expect(204);
      const run = app.get(DatabaseService);
      const { rows } = await db.query('SELECT * FROM project_money WHERE project_id = $1', [id]);
      expect(JSON.stringify(rows)).not.toMatch(SECRET);
      const count = (actor: DbActor) => run.run(actor, (x) => x.projectMoney.count({ where: { projectId: id } }));
      expect([await count(as(mine, 'DEVELOPER')), await count(as(admin, 'SUPER_ADMIN'))]).toEqual([1, 1]);
      const nobody: DbActor[] = [as(other, 'DEVELOPER'), { kind: 'system', reason: 'test' }, { kind: 'visitor' }];
      for (const role of ['BUILDER', 'BROKER', 'CUSTOMER', 'VENDOR', 'STAFF'] as const) nobody.push(as(await make(role), role));
      for (const actor of nobody) {
        expect(await count(actor), JSON.stringify(actor)).toBe(0);
        await expect(run.run(actor, (x) => x.projectMoney.create({ data: { projectId: id, way: 'OUT', detailsEncrypted: 'x' } }))).rejects.toThrow();
      }
      await expect(run.run(as(admin, 'SUPER_ADMIN'), (x) => x.projectMoney.create({ data: { projectId: id, way: 'OUT', detailsEncrypted: 'x' } }))).rejects.toThrow();
      expect((await run.run(as(other, 'DEVELOPER'), (x) => x.projectMoney.updateMany({ where: { projectId: id }, data: { way: 'IN' } }))).count).toBe(0);
      const { rows: [tester] } = await db.query(`SELECT id FROM users WHERE is_test AND role = 'DEVELOPER' LIMIT 1`);
      expect(await count(as(tester, 'DEVELOPER'))).toBe(0);
    });

    it('Super Admin sees all of it and changes nothing', async () => {
      await put().expect(204);
      await put('/plan', { amount: PLAN }).expect(204);
      expect((await get(`admin/project-money/${id}`, admin).expect(200)).body).toMatchObject({ plan: PLAN, out: ENTRY.amount, in: 0 });
      expect((await get(`admin/project-money/${id}/entries`, admin).expect(200)).body.items).toMatchObject([ENTRY]);
      await put('', ENTRY, admin).expect(403);
    });
  });

  it('the overview: planned, paid, came in, by what it was for, and what the plots are worth', async () => {
    await put('/plan', { amount: 10_000_000 }).expect(204);
    await put('/plan', { amount: 9_000_000 }).expect(204);
    for (const [way, what, amount] of [['OUT', 'WORK', 100], ['OUT', 'LAND', 5000], ['OUT', 'WORK', 200], ['IN', 'BUYERS', 7000]]) await put('', { ...ENTRY, way, what, amount }).expect(204);
    await post(`builder/projects/${id}/units`, { names: ['A-1', 'A-2', 'A-3'], kind: 'PLOT', bhk: null, area: 1800, price: 1000 }).expect(200);
    await post(`builder/projects/${id}/units`, { names: ['B-1'], kind: 'PLOT', bhk: null, area: 1800, price: null }).expect(200);
    const [plot] = (await get(`builder/projects/${id}/plots`, mine)).body;
    await post(`builder/projects/${id}/units/${plot.id}/status`, { from: 'AVAILABLE', to: 'SOLD' }).expect(204);
    expect((await money().expect(200)).body).toEqual({
      project: { id, name: 'Gir Greens' }, plan: 9_000_000, out: 5300, in: 7000,
      by: { OUT: [{ what: 'LAND', amount: 5000 }, { what: 'WORK', amount: 300 }], IN: [{ what: 'BUYERS', amount: 7000 }] },
      units: { SOLD: { n: 1, worth: 1000 }, BOOKED: { n: 0, worth: 0 }, AVAILABLE: { n: 3, worth: 2000 }, open: 1 },
    });
    expect(await all()).toMatchObject({ total: 4, items: [{ what: 'BUYERS' }, { amount: 200 }, { what: 'LAND' }, { amount: 100 }] });
    expect((await all('?way=IN')).total).toBe(1);
    await put('/plan', { amount: null }).expect(204);
    expect((await money()).body.plan).toBeNull();
  });

  it('changed, deleted with Undo, and gone for good ten minutes later', async () => {
    await put().expect(204);
    const [{ id: entry }] = (await all()).items as [{ id: string }];
    await put(`/${entry}`, { ...ENTRY, way: 'IN', what: 'LOAN', amount: 5, note: null }).expect(204);
    expect((await all()).items).toEqual([{ id: entry, way: 'IN', what: 'LOAN', amount: 5, day: ENTRY.day, note: null }]);
    await put(`/${entry}/remove`, {}).expect(204);
    expect((await all()).total).toBe(0);
    await put(`/${entry}`).expect(404);
    await put(`/${entry}/restore`, {}).expect(204);
    await put(`/${entry}/remove`, {}).expect(204);
    await db.query(`UPDATE project_money SET deleted_at = now() - interval '11 minutes' WHERE id = $1`, [entry]);
    expect((await put(`/${entry}/restore`, {}).expect(404)).body.code).toBe('MONEY_GONE');
    await app.get(DatabaseService).run({ kind: 'system', reason: 'test' }, (x) => x.$executeRaw`SELECT diary_sweep(${new Date(Date.now() - 600_000)}::timestamptz)`);
    expect((await db.query('SELECT 1 FROM project_money WHERE id = $1', [entry])).rowCount).toBe(0);
  });

  it('refuses what is wrong; so many and no more; as many questions for a long list as for a short one', async () => {
    for (const wrong of [{ way: 'GIVE' }, { what: 'GOLD' }, { way: 'IN' }, { amount: 0 }, { amount: 1.5 }, { amount: '5' }, { amount: PROJECT_MONEY.most + 1 }, { day: '2026-02-30' }, { day: '2999-01-01' }, { note: 'x' }, { extra: 1 }]) expect((await put('', { ...ENTRY, ...wrong })).status, JSON.stringify(wrong)).toBe(400);
    await put('/plan', { amount: -1 }).expect(400);
    await put().expect(204);
    const asked = async () => {
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      await all();
      await money();
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    await asked();
    const few = await asked();
    await app.get(DatabaseService).run(as(mine, 'DEVELOPER'), async (x) => {
      const { projectId, way, detailsEncrypted } = await x.projectMoney.findFirstOrThrow({ where: { projectId: id } });
      await x.projectMoney.createMany({ data: Array.from({ length: PROJECT_MONEY.entries - 1 }, () => ({ projectId, way, detailsEncrypted })) });
    });
    expect(await asked()).toBe(few);
    expect((await put().expect(409)).body.code).toBe('MONEY_FULL');
  });

  it('how far it is: everybody sees it with the project; again on the same day corrects it; only the work that this type has', async () => {
    const say = (body: object, who = mine, at = id) => post(`developer/projects/${at}/progress`, body, who);
    await say({ percent: 40, works: { ROADS: 'DONE', WATER: 'NOW' } }).expect(204);
    await say({ percent: 45, works: { WATER: 'NOW', ROADS: 'DONE', BASE: 'TODO' } }).expect(204);
    const now = { percent: 45, works: [{ work: 'ROADS', state: 'DONE' }, { work: 'WATER', state: 'NOW' }, { work: 'BASE', state: 'TODO' }], day: DAY, before: [] };
    expect((await get(`builder/projects/${id}`, mine)).body.progress).toEqual(now);
    await db.query(`UPDATE project_progress SET day = '2026-01-10' WHERE project_id = $1`, [id]);
    await say({ percent: 60, works: {} }).expect(204);
    await get(`site/projects/${id}`).expect(404);
    await up();
    expect((await get(`site/projects/${id}`).expect(200)).body.progress).toEqual({ percent: 60, works: [], day: DAY, before: [{ day: '2026-01-10', percent: 45 }] });
    expect((await get(`admin/projects/${id}`, admin)).body.progress.percent).toBe(60);
    for (const wrong of [{ percent: 101, works: {} }, { percent: 5.5, works: {} }, { percent: 5 }, { percent: 5, works: { ROADS: 'YES' } }, { percent: 5, works: { MOAT: 'DONE' } }, { percent: 5, works: [] }, { percent: 5, works: {}, note: 'Call me' }]) expect((await say(wrong)).status, JSON.stringify(wrong)).toBe(400);
    await say({ percent: 5, works: {} }, other).expect(404);
    for (const role of ['BUILDER', 'BROKER', 'CUSTOMER', 'VENDOR', 'STAFF', 'SUPER_ADMIN'] as const) await say({ percent: 5, works: {} }, await make(role)).expect(403);
    const plots = await project(mine, { type: 'PLOTTING', kinds: ['PLOT'] });
    await say({ percent: 5, works: { BASE: 'DONE' } }, mine, plots).expect(400);
    const run = app.get(DatabaseService);
    for (const actor of [as(other, 'DEVELOPER'), as(admin, 'SUPER_ADMIN'), { kind: 'visitor' } as const]) await expect(run.run(actor, (x) => x.projectProgress.create({ data: { projectId: id, day: new Date('2026-02-02'), percent: 1 } }))).rejects.toThrow();
  });
});
