import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { LAND, STAFF_RIGHTS } from '@aangan/validation';
import { createApp } from '../src/bootstrap.js';
import { type DbActor, DatabaseService } from '../src/database/database.service.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
type Role = 'DEVELOPER' | 'BUILDER' | 'BROKER' | 'CUSTOMER' | 'VENDOR' | 'STAFF' | 'SUPER_ADMIN';
const paper = (state: string | null = null, no: string | null = null, on: string | null = null) => ({ state, no, on });
const LANDS = {
  name: 'Zalansar big land',
  place: 'Zalansar',
  address: 'Behind the old mill',
  surveys: '123/1, 123/2 paiki',
  size: 12.5,
  unit: 'VIGHA',
  pin: { lat: 21.5312, lng: 70.4711 },
  note: 'Himmatlal decides\nask him first',
  papers: { NA: paper('DONE', 'NA/JND/778/26', '2026-04-15'), TP: paper('APPLIED'), PERMIT: paper('REFUSED', null, '2026-06-01'), RERA: paper() },
};
/** What nobody but this developer and Super Admin may ever read. */
const SECRET = /Zalansar|old mill|123\/1|123\/2|paiki|21\.5312|70\.4711|Himmatlal|ask him first|NA\/JND/i;

// The land bank of a developer (P3 Company; Phase 7.2): the tests that nobody else gets anything come first.
describe('Land bank of a developer (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let mine: Person;
  let other: Person;

  const get = (path: string, who: Person = mine) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, body: object = {}, who: Person = mine) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = (role: Role = 'DEVELOPER', name = 'Jayesh Vora') => memberWithSessions(db, secret, { role, name });
  const add = async (body: object = {}, who: Person = mine): Promise<string> => (await post('developer/lands', { ...LANDS, ...body }, who).expect(200)).body.id;
  const list = async (query = '', who: Person = mine) => (await get(`developer/lands${query}`, who).expect(200)).body;
  const one = async (id: string, who: Person = mine) => (await get(`developer/lands/${id}`, who).expect(200)).body;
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
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  describe('Only he and Super Admin see it', () => {
    it('another developer finds nothing, counts nothing, opens nothing and changes nothing', async () => {
      const id = await add();
      await add({ name: 'Own one' }, other);
      const before = await one(id);
      expect(await list('', other)).toMatchObject({ total: 1, items: [{ name: 'Own one' }] });
      await post(`developer/lands/${(await list('', other)).items[0].id}/remove`, {}, other).expect(204);
      for (const q of ['', '?q=Zalansar', '?q=123%2F1', '?end=1', `?cursor=${id}&back=1`]) expect(await list(q, other), q).toEqual({ items: [], nextCursor: null, total: 0 });
      expect((await get(`developer/lands/${id}`, other).expect(404)).body.code).toBe('LAND_GONE');
      for (const [path, body] of [[id, LANDS], [`${id}/remove`, {}], [`${id}/restore`, {}]] as const) {
        const answer = await post(`developer/lands/${path}`, body, other).expect(404);
        expect(answer.body.code, path).toBe('LAND_GONE');
        expect(JSON.stringify(answer.body)).not.toMatch(SECRET);
      }
      expect(await one(id)).toEqual(before);
    });

    it('builder, broker, customer, vendor, staff and a visitor have no way to it; no list, log or website shows a word', async () => {
      const said: string[] = [];
      for (const out of ['stdout', 'stderr'] as const) vi.spyOn(process[out], 'write').mockImplementation((text) => (said.push(String(text)), true));
      const id = await add();
      await post(`developer/lands/${id}`, { ...LANDS, note: 'Himmatlal says no' }).expect(204);
      await post('developer/lands', { ...LANDS, size: 'Zalansar' }).expect(400);
      const paths = ['developer/lands', 'developer/lands?q=Zalansar', `developer/lands/${id}`];
      for (const role of ['BUILDER', 'BROKER', 'CUSTOMER', 'VENDOR', 'STAFF'] as const) {
        const who = await make(role, 'Somebody Else');
        for (const path of paths) expect((await get(path, who)).status, `${role} ${path}`).toBe(403);
        for (const path of ['', `/${id}`, `/${id}/remove`]) expect((await post(`developer/lands${path}`, LANDS, who)).status, `${role} ${path}`).toBe(403);
        expect((await get(`admin/lands/${mine.id}`, who)).status, role).toBe(403);
      }
      // Also staff with every right that there is.
      const staff = await make('STAFF', 'Support');
      const { rows: [role] } = await db.query('INSERT INTO staff_roles (id, name, scope, rights) VALUES ($1, $2, $3, $4) RETURNING id', [randomUUID(), `All ${randomUUID().slice(0, 8)}`, 'ALL', STAFF_RIGHTS]);
      await db.query('UPDATE users SET staff_role_id = $2 WHERE id = $1', [staff.id, role.id]);
      for (const path of [`admin/lands/${mine.id}`, ...paths]) expect((await get(path, staff)).status, path).toBe(403);
      expect(JSON.stringify((await get(`admin/members/${mine.id}`, staff)).body)).not.toMatch(SECRET);
      for (const path of [...paths, `admin/lands/${mine.id}`]) expect((await request(app.getHttpServer()).get(`/api/v1/${path}`)).status, path).toBe(401);
      for (const path of ['site/properties', 'site/projects', 'site/builders']) expect(JSON.stringify((await request(app.getHttpServer()).get(`/api/v1/${path}`)).body), path).not.toMatch(SECRET);
      for (const [table, column] of [['audit_logs', 'actor_user_id'], ['idempotency_keys', 'user_id']]) expect(JSON.stringify((await db.query(`SELECT * FROM ${table} WHERE ${column} = $1`, [mine.id])).rows)).not.toMatch(SECRET);
      vi.restoreAllMocks();
      expect(said.join('')).not.toMatch(SECRET);
    });

    it('the database itself gives it to nobody else, takes nothing from others, and holds not one readable word', async () => {
      const id = await add();
      const run = app.get(DatabaseService);
      const { rows: [row] } = await db.query('SELECT * FROM lands WHERE id = $1', [id]);
      expect(JSON.stringify(row)).not.toMatch(SECRET);
      const count = (actor: DbActor) => run.run(actor, (x) => x.land.count({ where: { id } }));
      expect(await count(as(mine, 'DEVELOPER'))).toBe(1);
      expect(await count(as(admin, 'SUPER_ADMIN'))).toBe(1);
      const nobody: DbActor[] = [as(other, 'DEVELOPER'), { kind: 'system', reason: 'test' }, { kind: 'visitor' }];
      for (const role of ['BUILDER', 'BROKER', 'CUSTOMER', 'VENDOR', 'STAFF'] as const) nobody.push(as(await make(role), role));
      for (const actor of nobody) expect(await count(actor), JSON.stringify(actor)).toBe(0);
      const data = { companyId: row.company_id as string, detailsEncrypted: 'x' };
      for (const actor of [as(other, 'DEVELOPER'), as(await make('BUILDER'), 'BUILDER'), as(admin, 'SUPER_ADMIN')]) await expect(run.run(actor, (x) => x.land.create({ data }))).rejects.toThrow();
      expect((await run.run(as(other, 'DEVELOPER'), (x) => x.land.updateMany({ where: { id }, data: { detailsEncrypted: 'x' } }))).count).toBe(0);
      // His own land never goes to another company.
      const theirs = await add({}, other).then((o) => db.query('SELECT company_id FROM lands WHERE id = $1', [o]));
      await expect(run.run(as(mine, 'DEVELOPER'), (x) => x.land.updateMany({ where: { id }, data: { companyId: theirs.rows[0].company_id } }))).rejects.toThrow();
      // A test account and a real one never meet, also not in the lists of Super Admin.
      const { rows: [tester] } = await db.query(`SELECT id FROM users WHERE is_test AND role = 'DEVELOPER' LIMIT 1`);
      expect(await count(as(tester, 'DEVELOPER'))).toBe(0);
    });

    it('Super Admin sees all of it, page by page, and changes nothing', async () => {
      const id = await add();
      await add({ name: 'Second land' });
      const { items, total } = (await get(`admin/lands/${mine.id}`, admin).expect(200)).body;
      expect(total).toBe(2);
      expect(items.find((l: { id: string }) => l.id === id)).toMatchObject(LANDS);
      expect((await get(`admin/lands/${other.id}`, admin).expect(200)).body.total).toBe(0);
      expect((await get('developer/lands', admin)).status).toBe(403);
      expect((await post(`developer/lands/${id}/remove`, {}, admin)).status).toBe(403);
    });
  });

  it('kept with the smallest answer, changed, found by name, place and survey number', async () => {
    const EMPTY = { address: null, surveys: null, size: null, unit: null, pin: null, note: null, papers: { NA: paper(), TP: paper(), PERMIT: paper(), RERA: paper() } };
    const small = await add({ ...EMPTY, name: 'Small', place: 'Dolatpara' });
    expect(await one(small)).toMatchObject({ ...EMPTY, name: 'Small', place: 'Dolatpara' });
    const id = await add();
    expect(await one(id)).toMatchObject(LANDS);
    expect((await list()).items.map((l: { id: string }) => l.id)).toEqual([id, small]);
    for (const q of ['zala', 'big land', '123/1', '123/2', 'mill']) expect((await list(`?q=${encodeURIComponent(q)}`)).items.map((l: { id: string }) => l.id), q).toEqual([id]);
    expect((await list('?q=999')).total).toBe(0);
    expect((await list('?q=%2F')).total).toBe(0);
    await post(`developer/lands/${id}`, { ...LANDS, name: 'New name', papers: { ...LANDS.papers, TP: paper('DONE', 'TP 5 / FP 88', '2026-10-01') } }).expect(204);
    expect(await one(id)).toMatchObject({ name: 'New name', papers: { NA: LANDS.papers.NA, TP: paper('DONE', 'TP 5 / FP 88', '2026-10-01') } });
    expect((await list('?q=New')).total).toBe(1);
  });

  it('refuses what is wrong: no name, half a size, a paper with an unknown state, a wrong RERA number, unknown fields', async () => {
    const { papers } = LANDS;
    const wrong: object[] = [
      { name: '' }, { name: 'x'.repeat(LAND.name + 1) }, { place: 'x' }, { surveys: 'no number' }, { size: 0 }, { size: 5, unit: null }, { unit: 'MILE' }, { pin: { lat: 1, lng: 2 } }, { extra: 1 },
      { papers: null }, { papers: { NA: papers.NA } }, { papers: { ...papers, NA: paper('YES') } }, { papers: { ...papers, NA: { ...paper(), more: 1 } } }, { papers: { ...papers, NA: paper('DONE', 'x'.repeat(LAND.no + 1)) } }, { papers: { ...papers, NA: paper('DONE', null, '2026-02-30') } },
      { papers: { ...papers, RERA: paper('DONE', '??') } }, { papers: { ...papers, NA: paper(null, 'NA/1') } },
    ];
    for (const body of wrong) expect((await post('developer/lands', { ...LANDS, ...body })).status, JSON.stringify(body)).toBe(400);
    expect((await list()).total).toBe(0);
  });

  it('deleted with Undo; ten minutes later it is gone for good', async () => {
    const id = await add();
    await post(`developer/lands/${id}/remove`).expect(204);
    expect((await list()).total).toBe(0);
    expect((await get(`admin/lands/${mine.id}`, admin)).body.total).toBe(0);
    await post(`developer/lands/${id}/remove`).expect(404);
    await post(`developer/lands/${id}/restore`).expect(204);
    expect(await one(id)).toMatchObject(LANDS);
    await post(`developer/lands/${id}/remove`).expect(204);
    await db.query(`UPDATE lands SET deleted_at = now() - interval '11 minutes' WHERE id = $1`, [id]);
    await post(`developer/lands/${id}/restore`).expect(404);
    await app.get(DatabaseService).run({ kind: 'system', reason: 'test' }, (x) => x.$executeRaw`SELECT diary_sweep(${new Date(Date.now() - 600_000)}::timestamptz)`);
    expect((await db.query('SELECT 1 FROM lands WHERE id = $1', [id])).rowCount).toBe(0);
  });

  it('two accounts of one developer become one: the land goes along', async () => {
    const id = await add();
    await add({ name: 'Of the second account' }, other);
    await post(`admin/members/${other.id}/merge`, { otherId: mine.id, reason: 'Same person' }, admin).expect(204);
    expect((await list('', other)).total).toBe(2);
    expect(await one(id, other)).toMatchObject(LANDS);
  });

  it('a demo has it too; a demo that is over, or a stopped account, has nothing until it is open again', async () => {
    const id = await add();
    for (const [status, code] of [['DEMO', 200], ['DEMO_EXPIRED', 403], ['ACTIVE', 200]] as const) {
      await db.query('UPDATE users SET status = $2 WHERE id = $1', [mine.id, status]);
      expect((await get(`developer/lands/${id}`)).status, status).toBe(code);
      expect((await post('developer/lands', LANDS)).status, status).toBe(code);
    }
  });

  it('so many and no more; the number of database questions does not grow with the list', async () => {
    const id = await add();
    const run = app.get(DatabaseService);
    const asked = async () => {
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      await list();
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    await asked();
    const few = await asked();
    await run.run(as(mine, 'DEVELOPER'), async (x) => {
      const { companyId, detailsEncrypted } = await x.land.findUniqueOrThrow({ where: { id } });
      await x.land.createMany({ data: Array.from({ length: LAND.lands - 1 }, () => ({ companyId, detailsEncrypted })) });
    });
    expect(await asked()).toBe(few);
    expect((await post('developer/lands', LANDS).expect(409)).body.code).toBe('LANDS_FULL');
  });
});
