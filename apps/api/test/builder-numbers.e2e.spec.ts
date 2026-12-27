import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>> & { phone: string };
const HOUR = 3_600_000;
/** 11:00 in India, so many days from today. */
const eleven = (days: number) => new Date(Math.floor((Date.now() + days * 24 * HOUR) / (24 * HOUR)) * 24 * HOUR + 5.5 * HOUR).toISOString();

// Home and "Sales report" of a builder's company (P2 "Lead aur sales"; Phase 6.9).
describe('Numbers of a company (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let owner: Person;
  let manager: Person;
  let kiran: Person;
  let raju: Person;
  let buyer: Person;
  let project: string;

  const http = () => request(app.getHttpServer());
  const get = (path: string, who?: Person) => http().get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, body: object = {}, who: Person = owner) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (role: 'BUILDER' | 'CUSTOMER' | 'BROKER' | 'SUPER_ADMIN', name: string): Promise<Person> => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = `97${String(Math.floor(Math.random() * 100_000_000)).padStart(8, '0')}`;
    await db.query(`UPDATE users SET phone_encrypted = $2, phone_hash = $3, city = 'Junagadh' WHERE id = $1`, [who.id, encryptText(secret, 'phone', `+91${phone}`), keyedHash(secret, 'phone', `${phone}${who.id}`)]);
    return { ...who, phone };
  };
  const company = async (name: string) => {
    const who = await make('BUILDER', 'Hitesh Shah');
    await post('builder/company', { name, since: 2008, about: null, address: null }, who).expect(204);
    return who;
  };
  const place = async (who: Person, of: Person, role: 'MANAGER' | 'SALES', name: string) =>
    db.query(`INSERT INTO company_members (id, company_id, user_id, role, name, email_hash, email_encrypted, joined_at, updated_at) VALUES ($1, (SELECT id FROM companies WHERE owner_id = $2), $3, $4, $5, $6, 'x', now(), now())`, [randomUUID(), of.id, who.id, role, name, randomUUID()]);
  const person = async (of: Person, role: 'MANAGER' | 'SALES', name: string) => {
    const who = await make('BUILDER', name);
    await place(who, of, role, name);
    return who;
  };
  /** As Aangan itself. */
  const sys = async (sql: string, values: unknown[]) => {
    await db.query('BEGIN');
    await db.query(`SELECT set_config('app.role', 'SUPER_ADMIN', true)`);
    await db.query(sql, values);
    await db.query('COMMIT');
  };
  /** Up already: how a project gets there is tested in builder-projects.e2e.spec.ts. */
  const live = async (of: Person, name: string) => {
    const { id } = (await post('builder/projects', { name, kinds: ['FLAT'], stage: 'BUILDING', readyBy: '2030-01' }, of).expect(200)).body as { id: string };
    await sys(`UPDATE projects SET status = 'LIVE', approved_at = now(), city_id = (SELECT id FROM list_entries WHERE kind = 'CITY' ORDER BY name_en LIMIT 1), area_text = 'Zanzarda Road', address = 'Near the ring road' WHERE id = $1`, [id]);
    return id;
  };

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    vi.spyOn(app.get(CaptchaService), 'human').mockResolvedValue(undefined);
  });
  beforeEach(async () => {
    owner = await company('Shanti Developers');
    manager = await person(owner, 'MANAGER', 'Meera Joshi');
    kiran = await person(owner, 'SALES', 'Kiran Vyas');
    raju = await person(owner, 'SALES', 'Raju Patel');
    buyer = await make('CUSTOMER', 'Bhavesh Solanki');
    project = await live(owner, 'Shanti Heights');
  });
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  /** So many units, sold on this day for this price. */
  const units = async (of: Person, projectId: string, names: string[], price: number | null = 4_000_000) => {
    await post(`builder/projects/${projectId}/units`, { kind: 'FLAT', bhk: 2, area: 900, price, names }, of).expect(200);
    const { items } = (await get(`builder/projects/${projectId}/units?limit=50`, of).expect(200)).body as { items: { id: string; name: string }[] };
    return (name: string) => items.find((u) => u.name === name)?.id ?? '';
  };
  const setState = (projectId: string, unit: string, from: string, to: string) => post(`builder/projects/${projectId}/units/${unit}/status`, { from, to }).expect(204);
  const lead = async (to: Person | null, name = 'Asha Mehta', projectId = project, who = owner) =>
    ((await post('builder/leads', { projectId, name, phone: `98${String(Math.floor(Math.random() * 100_000_000)).padStart(8, '0')}`, to: to?.id ?? null }, who).expect(201)).body as { id: string }).id;
  const board = async (who: Person) => (await get('builder/dashboard', who).expect(200)).body;
  const report = async (who: Person, year?: number) => (await get(`builder/reports${year ? `?year=${year}` : ''}`, who).expect(200)).body;
  const thisMonth = `${new Date(Date.now() + 5.5 * HOUR).toISOString().slice(0, 7)}-01`;

  it('counts units, customers and visits of its own company only; a sale that is undone is out of it at once', async () => {
    const unit = await units(owner, project, ['A-1', 'A-2', 'A-3', 'A-4', 'A-5']);
    await units(owner, project, ['B-1'], null);
    const given = await lead(kiran);
    await lead(null, 'Rahul Dave');
    await post(`builder/leads/${given}/visit`, { at: eleven(2) }).expect(204);
    await post(`builder/leads/${given}/unit`, { unitId: unit('A-1') }).expect(204);
    await setState(project, unit('A-1'), 'BOOKED', 'SOLD');
    await setState(project, unit('A-2'), 'AVAILABLE', 'SOLD');
    await setState(project, unit('A-3'), 'AVAILABLE', 'BOOKED');
    const other = await company('Other Homes');
    const theirs = await live(other, 'Other Heights');
    await units(other, theirs, ['Z-1', 'Z-2']);
    await lead(null, 'Zubin Theirs', theirs, other);

    const mine = await board(owner);
    expect(mine).toMatchObject({ customers: { notGiven: 1 }, visitsToday: 0, units: { free: 3, booked: 1, sold: 2 }, projects: [{ id: project, name: 'Shanti Heights', free: 3, booked: 1, sold: 2 }], liveProjects: 1 });
    expect(mine.sold).toHaveLength(6);
    expect(mine.sold[5]).toEqual({ month: thisMonth, n: 2, value: 8_000_000, noPrice: 0 });
    expect(mine.latest.map((l: { name: string }) => l.name)).toEqual(['Rahul Dave', 'Asha Mehta']);
    expect(mine.next).toMatchObject([{ lead: { id: given, name: 'Asha Mehta' }, project: 'Shanti Heights', to: 'Kiran Vyas' }]);
    expect(JSON.stringify([mine, await report(owner)])).not.toMatch(/Zubin|Other He/);

    const year = await report(manager);
    expect(year.months.at(-1)).toEqual({ month: thisMonth, sold: { n: 2, value: 8_000_000, noPrice: 0 }, customers: 2, visits: 0 });
    expect(year.projects).toMatchObject([{ name: 'Shanti Heights', customers: 2, sold: { n: 2 } }]);
    // The one who has the customer sold it; a unit without a customer, and a customer that nobody has, stand by themselves.
    expect(year.people.map((p: { name: string | null; customers: number; sold: { n: number } }) => [p.name, p.customers, p.sold.n])).toEqual(expect.arrayContaining([['Kiran Vyas', 1, 1], ['Raju Patel', 0, 0], [null, 1, 1]]));
    expect(year.from).toEqual({ ASKED: 0, OWN: 2, BROKER: 0 });

    await setState(project, unit('A-2'), 'SOLD', 'AVAILABLE');
    expect((await board(owner)).sold[5]).toMatchObject({ n: 1, value: 4_000_000 });
    expect((await report(owner)).months.at(-1).sold.n).toBe(1);
  });

  it('Sales: his customers and visits, no sums of the company, no report', async () => {
    const unit = await units(owner, project, ['A-1']);
    await setState(project, unit('A-1'), 'AVAILABLE', 'SOLD');
    const his = await lead(kiran, 'Kiran Buyer');
    const not = await lead(raju, 'Raju Buyer');
    for (const id of [his, not]) await post(`builder/leads/${id}/visit`, { at: eleven(1) }).expect(204);
    const mine = await board(kiran);
    expect(mine).toMatchObject({ customers: { waiting: 1, notGiven: 0 }, sold: null, latest: [{ name: 'Kiran Buyer' }], next: [{ lead: { name: 'Kiran Buyer' } }] });
    expect(JSON.stringify(mine)).not.toContain('Raju Buyer');
    expect((await board(owner)).next).toHaveLength(2);
    await get('builder/reports', kiran).expect(403);
    await get('builder/dashboard', buyer).expect(403);
    await get('builder/reports').expect(401);
  });

  it('a financial year: April to March in days of India, never a year before the company or after now', async () => {
    const unit = await units(owner, project, ['A-1', 'A-2', 'A-3'], null);
    const names = ['A-1', 'A-2', 'A-3'];
    for (const name of names) await setState(project, unit(name), 'AVAILABLE', 'SOLD');
    // Half past eleven at night in India on 31/03, and half past midnight on 01/04. The guard of the units keeps such days; only the test turns it off.
    const past = async (name: string, at: string) => {
      await db.query('BEGIN');
      await db.query('ALTER TABLE project_units DISABLE TRIGGER USER');
      await db.query('UPDATE project_units SET sold_at = $2 WHERE id = $1', [unit(name), at]);
      await db.query('ALTER TABLE project_units ENABLE TRIGGER USER');
      await db.query('COMMIT');
    };
    await past('A-1', '2025-03-31T18:00:00Z');
    await past('A-2', '2025-03-31T19:00:00Z');
    const old = await report(owner, 2024);
    expect([old.year, old.since, old.months.length, old.months[0].month, old.months[11]]).toEqual([2024, 2024, 12, '2024-04-01', { month: '2025-03-01', sold: { n: 1, value: 0, noPrice: 1 }, customers: 0, visits: 0 }]);
    expect((await report(owner, 2025)).months[0].sold.n).toBe(1);
    expect((await report(owner, 2001)).year).toBe(2024);
    expect((await report(owner, 2999)).year).toBe((await report(owner)).year);
    await get('builder/reports?year=abc', owner).expect(400);
  });

  it('a builder without a company yet: noughts, no error', async () => {
    const fresh = await make('BUILDER', 'New Builder');
    expect(await board(fresh)).toMatchObject({ units: { free: 0, booked: 0, sold: 0 }, projects: [], latest: [], next: [] });
    expect(await report(fresh)).toMatchObject({ projects: [], people: [] });
  });

  it('twenty times the customers and projects: the same number of questions to the database', async () => {
    const count = async () => {
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      await board(owner);
      await report(owner);
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    await lead(kiran);
    const few = await count();
    for (let i = 0; i < 4; i++) {
      const more = await live(owner, `Tower ${i}`);
      for (let j = 0; j < 5; j++) await lead([kiran, raju, null][j % 3] ?? null, 'Asha Buyer', more);
    }
    expect(await count()).toBe(few);
  });
});
