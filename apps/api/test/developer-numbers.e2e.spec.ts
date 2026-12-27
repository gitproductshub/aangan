import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { DatabaseService } from '../src/database/database.service.js';
import { sealedMoney } from '../src/developer/project-work.service.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
type Role = 'DEVELOPER' | 'BUILDER' | 'BROKER' | 'CUSTOMER' | 'VENDOR' | 'STAFF' | 'SUPER_ADMIN';
const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const thisMonth = `${today.slice(0, 7)}-01`;
/** What nobody but this developer may read in any answer of these two pages. */
const SECRET = /73128456|918273645|Kiran Investor|Gir Greens/;

// Home and "Reports" of a developer (P3; Phase 7.9): whose numbers they are comes first.
describe('Numbers of a developer (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let mine: Person;
  let other: Person;
  let buyer: Person;
  let id: string;

  const get = (path: string, who?: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, who: Person = mine, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (role: Role, name = 'Jayesh Vora'): Promise<Person> => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = `97${String(Math.floor(Math.random() * 100_000_000)).padStart(8, '0')}`;
    await db.query(`UPDATE users SET phone_encrypted = $2, phone_hash = $3, city = 'Junagadh' WHERE id = $1`, [who.id, encryptText(secret, 'phone', `+91${phone}`), keyedHash(secret, 'phone', `${phone}${who.id}`)]);
    return who;
  };
  const live = async (who: Person, name: string): Promise<string> => {
    const made = (await post('builder/projects', who, { name, type: 'PLOTTING', kinds: ['PLOT'], stage: 'READY', readyBy: null }).expect(200)).body.id as string;
    await post(`builder/projects/${made}/save`, who, { areaText: 'Khamdhrol Road' }).expect(204);
    await post(`builder/projects/${made}/send`, who).expect(204);
    await post(`admin/projects/${made}/approve`, admin).expect(204);
    return made;
  };
  const developer = async (name: string) => {
    const who = await make('DEVELOPER');
    await post('builder/company', who, { name, since: 2008, about: null, address: null }).expect(204);
    return who;
  };
  const board = async (who = mine) => (await get('developer/dashboard', who).expect(200)).body;
  const report = async (who = mine, year?: number) => (await get(`developer/reports${year ? `?year=${year}` : ''}`, who).expect(200)).body;
  const money = (way: 'OUT' | 'IN', amount: number, day = today, project = id) => post(`developer/projects/${project}/money`, mine, { way, what: 'OTHER', amount, day, note: null }).expect(204);
  const plots = async (project: string, names: string[], price: number | null = 3_000_000) => {
    await post(`builder/projects/${project}/units`, mine, { kind: 'PLOT', bhk: null, area: 1200, price, names }).expect(200);
    const { items } = (await get(`builder/projects/${project}/units?limit=50`, mine).expect(200)).body as { items: { id: string; name: string }[] };
    return (name: string) => items.find((u) => u.name === name)?.id ?? '';
  };

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await make('SUPER_ADMIN', 'Aangan');
    buyer = await make('CUSTOMER', 'Kiran Investor');
  });
  beforeEach(async () => {
    [mine, other] = [await developer('Sorath Township'), await developer('Vadal Land')];
    id = await live(mine, 'Gir Greens');
  });
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('nobody else gets them: another developer his own noughts, every other role 403, a visitor 401', async () => {
    await money('OUT', 73_128_456);
    await post(`developer/projects/${id}/money/plan`, mine, { amount: 918_273_645 }).expect(204);
    await post(`partners/projects/${id}`, buyer, { words: null, amount: 2_500_000 }).expect(204);
    expect(JSON.stringify([await board(), await report()])).toMatch(SECRET);
    for (const path of ['developer/dashboard', 'developer/reports']) {
      expect(JSON.stringify((await get(path, other).expect(200)).body), path).not.toMatch(SECRET);
      for (const role of ['BUILDER', 'BROKER', 'CUSTOMER', 'VENDOR', 'STAFF', 'SUPER_ADMIN'] as const) await get(path, await make(role)).expect(403);
      await get(path).expect(401);
    }
    expect(await board(other)).toMatchObject({ money: null, partners: [], projects: [], customers: { waiting: 0 } });
    // The page of a builder stays the page of a builder.
    for (const path of ['builder/dashboard', 'builder/reports']) await get(path, mine).expect(403);
  });

  it('Home: plots, work and money of his Live projects, what was sold, and who came last', async () => {
    const plot = await plots(id, ['A-1', 'A-2', 'A-3', 'A-4']);
    await post(`builder/projects/${id}/units/${plot('A-1')}/status`, mine, { from: 'AVAILABLE', to: 'SOLD' }).expect(204);
    await post(`builder/projects/${id}/units/${plot('A-2')}/status`, mine, { from: 'AVAILABLE', to: 'BOOKED' }).expect(204);
    expect(await board()).toMatchObject({ money: null, projects: [{ id, name: 'Gir Greens', free: 2, booked: 1, sold: 1, done: null }] });
    await post(`developer/projects/${id}/progress`, mine, { percent: 60, works: {} }).expect(204);
    await money('OUT', 9_000_000);
    await money('IN', 4_000_000);
    await post(`developer/projects/${id}/money/plan`, mine, { amount: 20_000_000 }).expect(204);
    await post(`partners/projects/${id}`, buyer, { words: null, amount: 2_500_000 }).expect(204);
    await post('enquiries', buyer, { projectId: id });
    const home = await board();
    expect(home).toMatchObject({ liveProjects: 1, units: { free: 2, booked: 1, sold: 1 }, projects: [{ done: 60 }], money: { plan: 20_000_000, out: 9_000_000, in: 4_000_000 }, partners: [{ kind: 'INVEST', name: 'Kiran Investor', project: { id, name: 'Gir Greens' }, fresh: true }] });
    expect(home.sold.at(-1)).toEqual({ month: thisMonth, n: 1, value: 3_000_000, noPrice: 0 });
    // Name and number open on the page of the person; Home shows no number.
    expect(JSON.stringify(home)).not.toMatch(/\+91|phone/);
  });

  it('Reports: a financial year by month and by project, also what was paid before the company was on Aangan', async () => {
    const second = await live(mine, 'Kesar Plots');
    const plot = await plots(id, ['A-1']);
    await post(`builder/projects/${id}/units/${plot('A-1')}/status`, mine, { from: 'AVAILABLE', to: 'SOLD' }).expect(204);
    await money('OUT', 5_000_000);
    await money('IN', 7_000_000, today, second);
    // The last day of one financial year and the first of the next.
    await money('OUT', 1_000_000, '2024-03-31');
    await money('OUT', 2_000_000, '2024-04-01');
    await post(`partners/projects/${second}`, buyer, { words: null, amount: null }).expect(204);
    const company = (await get('builder/company', mine).expect(200)).body.publicId as string;
    await post(`partners/companies/${company}`, buyer, { words: null, place: 'Dolatpara', size: 4, unit: 'VIGHA' }).expect(204);
    const now = await report();
    expect(now.months.at(-1)).toEqual({ month: thisMonth, sold: { n: 1, value: 3_000_000, noPrice: 0 }, customers: 0, visits: 0, out: 5_000_000, in: 7_000_000, INVEST: 1, LAND: 1 });
    expect(now.projects).toMatchObject([{ name: 'Gir Greens', sold: { n: 1 }, out: 5_000_000, in: 0, INVEST: 0, LAND: 0 }, { name: 'Kesar Plots', sold: { n: 0 }, out: 0, in: 7_000_000, INVEST: 1, LAND: 0 }]);
    expect(now.since).toBe(2023);
    const old = await report(mine, 2023);
    expect([old.year, old.months.length, old.months[11]]).toMatchObject([2023, 12, { month: '2024-03-01', out: 1_000_000, in: 0 }]);
    expect((await report(mine, 2024)).months[0]).toMatchObject({ month: '2024-04-01', out: 2_000_000 });
    expect((await report(mine, 2001)).year).toBe(2023);
    await get('developer/reports?year=abc', mine).expect(400);
    // An entry that is deleted, and a project that is deleted, are out of it at once.
    const { items } = (await get(`developer/projects/${second}/money/entries`, mine).expect(200)).body;
    await post(`developer/projects/${second}/money/${items[0].id}/remove`).expect(204);
    expect((await report()).months.at(-1)).toMatchObject({ in: 0, out: 5_000_000 });
  });

  it('a developer without a company yet: noughts, no error', async () => {
    const fresh = await make('DEVELOPER', 'New Developer');
    expect(await board(fresh)).toMatchObject({ units: { free: 0, booked: 0, sold: 0 }, projects: [], money: null, partners: [], latest: [], next: [] });
    expect(await report(fresh)).toMatchObject({ projects: [] });
  });

  it('asks the database as often for one entry as for thousands, and stays quick', async () => {
    const run = app.get(DatabaseService);
    const times = async (path: string) => {
      const seen = vi.spyOn(pg.Client.prototype, 'query');
      const from = performance.now();
      await get(path, mine).expect(200);
      const ms = performance.now() - from;
      const calls = seen.mock.calls.filter((c) => /^\s*SELECT/.test((c[0] as { text?: string }).text ?? String(c[0]))).length;
      seen.mockRestore();
      return { calls, ms };
    };
    await money('OUT', 1000);
    await times('developer/reports');
    const few = [await times('developer/dashboard'), await times('developer/reports')];
    const sealed = sealedMoney(secret, { what: 'OTHER', amount: 1000, day: today, note: 'Cement for the wall' });
    await run.run({ kind: 'member', userId: mine.id, role: 'DEVELOPER' }, (x) => x.projectMoney.createMany({ data: Array.from({ length: 1900 }, () => ({ projectId: id, way: 'OUT', detailsEncrypted: sealed })) }));
    const many = [await times('developer/dashboard'), await times('developer/reports')];
    expect(many.map((m) => m.calls)).toEqual(few.map((m) => m.calls));
    expect((await report()).months.at(-1).out).toBe(1_901_000);
    expect(Math.max(...many.map((m) => m.ms))).toBeLessThan(1500);
  });
});
