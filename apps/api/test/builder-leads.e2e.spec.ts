import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { DatabaseService } from '../src/database/database.service.js';
import { LiveEvents } from '../src/live/live-events.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>> & { phone: string };
const HOUR = 3_600_000;
/** 11:00 in India, so many days from today. */
const eleven = (days: number) => new Date(Math.floor((Date.now() + days * 24 * HOUR) / (24 * HOUR)) * 24 * HOUR + 5.5 * HOUR).toISOString();
const dayOf = (at: string) => new Date(Date.parse(at) + 5.5 * HOUR).toISOString().slice(0, 10);

// Customers of a builder: enquiry, lead to a salesperson, visits and calendar (P2 "Lead aur sales"; Phase 6.5).
describe('Leads of a company (e2e)', () => {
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
  const ask = (who = buyer, projectId = project) => post('enquiries', { projectId, captchaToken: 'x' }, who);
  const leads = async (who: Person, query = '') => (await get(`builder/leads?limit=50${query}`, who).expect(200)).body.items as { id: string; name: string; status: string; fresh: boolean; to: { name: string } | null; visit: { state: string; mine: boolean } | null }[];
  const one = async (id: string, who = owner) => (await get(`builder/leads/${id}`, who).expect(200)).body;
  const numbers = async (who: Person) => (await get('builder/leads/numbers', who).expect(200)).body;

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

  it('a customer asks about a project: the company has a lead with name and number; he gets the company and who to call; asked twice = the same', async () => {
    const { body } = await ask().expect(200);
    expect(body).toMatchObject({ side: 'out', name: 'Shanti Developers', contact: 'Hitesh Shah', phone: `+91${owner.phone}`, property: null, project: { id: project, name: 'Shanti Heights', area: { en: 'Zanzarda Road' } }, status: null, note: null });
    expect((await ask().expect(200)).body.id).toBe(body.id);
    expect((await get(`enquiries/of-project/${project}`, buyer).expect(200)).body).toEqual({ id: body.id });
    expect((await get('enquiries?side=out', buyer).expect(200)).body.items).toMatchObject([{ id: body.id, name: 'Shanti Developers', project: { name: 'Shanti Heights' } }]);
    expect(await leads(owner)).toMatchObject([{ id: body.id, name: 'Bhavesh Solanki', project: { id: project, name: 'Shanti Heights' }, to: null, source: 'ASKED', status: 'NEW', fresh: true }]);
    expect(await one(body.id, manager)).toMatchObject({ name: 'Bhavesh Solanki', phone: `+91${buyer.phone}`, note: null, units: [] });
    expect(await numbers(owner)).toEqual({ waiting: 1, notGiven: 1, counts: { NEW: 1, CONTACTED: 0, CLOSED: 0 }, total: 1 });
    // Found by the beginning of the name and by the number, never by nonsense.
    for (const [q, n] of [['bha', 1], ['solanki', 1], [buyer.phone.slice(-4), 1], ['kiran', 0], ['...', 0]] as const) expect(await leads(owner, `&q=${q}`)).toHaveLength(n);
    // Stars are for a person, not for a company.
    await post(`enquiries/${body.id}/rating`, { stars: 5, points: [] }, buyer).expect(404);
    // What is not up takes no enquiry; only a customer asks.
    await sys(`UPDATE projects SET status = 'WAITING', sent_at = now() WHERE id = $1`, [project]);
    expect((await ask(await make('CUSTOMER', 'Asha Mehta'))).body.code).toBe('LISTING_GONE');
    expect((await get(`enquiries/${body.id}`, buyer).expect(200)).body).toMatchObject({ project: null, name: 'Shanti Developers' });
    await ask(await make('BROKER', 'Broker')).expect(403);
    await post('enquiries', { captchaToken: 'x' }, buyer).expect(400);
  });

  it('Sales has only the leads given to him, in the app and in the database; the customer gets his number; taken back = gone at once', async () => {
    const tell = vi.spyOn(app.get(LiveEvents), 'tell');
    const { id } = (await ask().expect(200)).body;
    expect(tell.mock.calls.map(([who]) => who).sort()).toEqual([owner.id, manager.id].sort());
    expect(await leads(kiran)).toEqual([]);
    await get(`builder/leads/${id}`, kiran).expect(404);
    await post(`builder/leads/${id}/give`, { to: kiran.id }, kiran).expect(403);
    await get('builder/leads/people', kiran).expect(403);
    await post(`builder/leads/${id}/opened`, {}, owner).expect(204);

    expect((await get('builder/leads/people', manager).expect(200)).body).toHaveLength(4);
    tell.mockClear();
    await post(`builder/leads/${id}/give`, { to: kiran.id }, manager).expect(204);
    expect(tell.mock.calls.map(([who]) => who)).toEqual(expect.arrayContaining([kiran.id, owner.id, buyer.id]));
    // For him it is a new one, also when the owner had looked at it.
    expect(await leads(kiran)).toMatchObject([{ id, name: 'Bhavesh Solanki', to: { name: 'Kiran Vyas' }, fresh: true }]);
    expect(await numbers(kiran)).toMatchObject({ waiting: 1, notGiven: 0, total: 1 });
    expect(await numbers(owner)).toMatchObject({ waiting: 0, notGiven: 0, total: 1 });
    expect((await get(`enquiries/${id}`, buyer).expect(200)).body).toMatchObject({ name: 'Shanti Developers', contact: 'Kiran Vyas', phone: `+91${kiran.phone}` });
    // The owner looks: for Kiran it stays new until he opens it himself.
    await post(`builder/leads/${id}/opened`, {}, owner).expect(204);
    expect((await leads(kiran))[0]?.fresh).toBe(true);
    await post(`builder/leads/${id}/opened`, {}, kiran).expect(204);
    expect((await leads(kiran))[0]?.fresh).toBe(false);
    await post(`builder/leads/${id}/status`, { status: 'CONTACTED' }, kiran).expect(204);
    await post(`builder/leads/${id}/note`, { text: 'Wants the 5th floor' }, kiran).expect(204);
    expect(await one(id, owner)).toMatchObject({ status: 'CONTACTED', note: 'Wants the 5th floor' });
    expect(JSON.stringify((await get(`enquiries/${id}`, buyer)).body)).not.toContain('5th floor');

    // Raju: nothing in the app, nothing in the database, not even by its number.
    expect(await leads(raju)).toEqual([]);
    for (const path of ['', '/status', '/note', '/visit', '/visit/answer', '/opened']) await (path ? post(`builder/leads/${id}${path}`, { status: 'CLOSED', text: 'x', at: eleven(2), yes: true }, raju) : get(`builder/leads/${id}`, raju)).expect((r) => expect([400, 404]).toContain(r.status));
    const raw = app.get(DatabaseService);
    const as = (who: Person) => ({ kind: 'member', userId: who.id, role: 'BUILDER' }) as const;
    for (const [who, n] of [[owner, 1], [manager, 1], [kiran, 1], [raju, 0], [await company('Rival Ltd'), 0], [{ ...buyer }, 0]] as const) {
      expect(await raw.run(as(who), (q) => q.projectLead.count({ where: { id } }))).toBe(n);
      expect(await raw.run(as(who), (q) => q.enquiry.count({ where: { id } }))).toBe(who.id === buyer.id ? 1 : n);
      expect(await raw.run(as(who), (q) => q.$queryRaw<object[]>`SELECT * FROM lead_people(${[id]}::uuid[])`)).toHaveLength(n);
    }
    // He cannot pass it on in the database either, and nobody gives one to somebody of another company.
    await expect(raw.run(as(kiran), (q) => q.projectLead.update({ where: { id }, data: { assignedTo: raju.id } }))).rejects.toThrow();
    await expect(raw.run(as(owner), (q) => q.projectLead.update({ where: { id }, data: { assignedTo: buyer.id } }))).rejects.toThrow(/somebody of the company/);
    expect((await post(`builder/leads/${id}/give`, { to: buyer.id }, owner)).body.code).toBe('TEAM_CHANGED');

    await post(`builder/leads/${id}/give`, { to: raju.id }, owner).expect(204);
    await get(`builder/leads/${id}`, kiran).expect(404);
    // Out of the team: his leads wait to be given again, what he wrote stays with the company.
    const { items } = (await get('builder/team', owner).expect(200)).body as { items: { id: string; name: string }[] };
    await post(`builder/team/${items.find((x) => x.name === 'Raju Patel')!.id}/remove`, {}, owner).expect(204);
    expect(await one(id)).toMatchObject({ to: null, note: 'Wants the 5th floor' });
    await get(`builder/leads/${id}`, raju).expect(403);
    expect((await get(`enquiries/${id}`, buyer)).body.contact).toBe('Hitesh Shah');
    tell.mockRestore();
  });

  it('a visit: the customer proposes, Sales says yes; the calendar has it; one that took place stays when the next one is planned', async () => {
    const { id } = (await ask().expect(200)).body;
    await post(`builder/leads/${id}/give`, { to: kiran.id }).expect(204);
    await post(`builder/leads/${id}/status`, { status: 'CLOSED' }, kiran).expect(204);
    const at = eleven(2);
    const calendar = async (who: Person, from = dayOf(at), days = 1) => (await get(`builder/visits?from=${from}&days=${days}`, who).expect(200)).body;
    await post(`enquiries/${id}/visit`, { at }, buyer).expect(204);
    // Closed before: he wants to come, so it is open and new again.
    expect(await one(id, kiran)).toMatchObject({ status: 'NEW', fresh: true, visit: { at, state: 'ASKED', mine: false } });
    expect(await numbers(kiran)).toMatchObject({ waiting: 1 });
    expect((await post(`builder/leads/${id}/visit/answer`, { at: eleven(3), yes: true }, kiran)).body.code).toBe('VISIT_CHANGED');
    await post(`builder/leads/${id}/visit/answer`, { at, yes: true }, kiran).expect(204);
    expect((await get(`enquiries/${id}`, buyer)).body.visit).toEqual({ at, state: 'AGREED', mine: true });
    expect(await calendar(owner)).toMatchObject([{ at, state: 'AGREED', lead: { id, name: 'Bhavesh Solanki' }, project: 'Shanti Heights', to: 'Kiran Vyas' }]);
    expect(await calendar(kiran)).toHaveLength(1);
    expect(await calendar(raju)).toEqual([]);
    expect(await calendar(owner, dayOf(eleven(3)))).toEqual([]);
    for (const query of ['from=27/12/2026&days=1', `from=${dayOf(at)}&days=43`, `from=${dayOf(at)}`]) await get(`builder/visits?${query}`, owner).expect(400);

    // It took place; the company proposes to come again: the customer answers now.
    await db.query(`UPDATE enquiries SET visit_at = now() - interval '1 day' WHERE id = $1`, [id]);
    const next = eleven(5);
    await post(`builder/leads/${id}/visit`, { at: next }, kiran).expect(204);
    expect((await get(`enquiries/${id}`, buyer)).body.visit).toEqual({ at: next, state: 'ASKED', mine: false });
    expect((await post(`builder/leads/${id}/visit/answer`, { at: next, yes: true }, kiran)).body.code).toBe('VISIT_CHANGED');
    expect((await calendar(owner, dayOf(eleven(-3)), 14)).map((v: { state: string }) => v.state)).toEqual(['AGREED', 'ASKED']);
    await post(`enquiries/${id}/visit/answer`, { at: next, yes: false }, buyer).expect(204);
    expect(await calendar(owner, dayOf(eleven(-3)), 14)).toHaveLength(1);
    // Changed or checked just now: no visit to a project that nobody may see.
    await sys(`UPDATE projects SET status = 'WAITING', sent_at = now() WHERE id = $1`, [project]);
    expect((await post(`enquiries/${id}/visit`, { at }, buyer)).body.code).toBe('LISTING_CHANGED');
  });

  it('written down by the company: Sales only for himself, one number once in a project, the visit stands at once', async () => {
    const add = (more: object = {}, who = owner) => post('builder/leads', { projectId: project, name: 'Asha Mehta', phone: '9825012345', to: null, ...more }, who);
    const { id } = (await add({ to: raju.id }, kiran).expect(201)).body;
    expect(await one(id, kiran)).toMatchObject({ name: 'Asha Mehta', phone: '+919825012345', to: { name: 'Kiran Vyas' }, source: 'OWN', fresh: false });
    const { rows } = await db.query(`SELECT name_encrypted, phone_encrypted, customer_key FROM project_leads WHERE id = $1`, [id]);
    expect(JSON.stringify(rows)).not.toMatch(/Asha|98250/);
    for (const who of [owner, raju]) expect((await add({ name: 'Asha M' }, who)).body.code).toBe('LEAD_THERE');
    for (const wrong of [{ phone: '1234567890' }, { phone: '' }, { name: 'A' }, { projectId: 'x' }]) await add(wrong).expect(400);
    // Two at the same moment: one of them is told.
    const both = await Promise.all([add({ phone: '9825012346' }), add({ phone: '9825012346' }, manager)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    const at = eleven(1);
    await post(`builder/leads/${id}/visit`, { at }, kiran).expect(204);
    expect((await one(id, kiran)).visit).toEqual({ at, state: 'AGREED', mine: true });
    await post(`builder/leads/${id}/visit`, { at: eleven(2) }, kiran).expect(204);
    await post(`builder/leads/${id}/visit/answer`, { at: eleven(2), yes: false }, kiran).expect(204);
    expect((await one(id, kiran)).visit.state).toBe('OFF');
    // The same person asks through Aangan later: whoever has him already gets it.
    await db.query(`UPDATE users SET phone_encrypted = $2 WHERE id = $1`, [buyer.id, encryptText(secret, 'phone', '+919825012345')]);
    expect(await one((await ask().expect(200)).body.id)).toMatchObject({ to: { name: 'Kiran Vyas' }, source: 'ASKED' });
    // Another company: its projects take no customer from here.
    const rival = await company('Rival Ltd');
    expect((await add({}, rival)).body.code).toBe('PROJECT_GONE');
  });

  it('a unit for this customer: booked once, seen with the unit; free again = for nobody; Sales books nothing', async () => {
    await post(`builder/projects/${project}/units`, { kind: 'FLAT', bhk: 2, area: 950, price: 3_850_000, names: ['A-101', 'A-102'] }).expect(200);
    const units = async (who = owner) => (await get(`builder/projects/${project}/units`, who).expect(200)).body.items as { id: string; name: string; status: string; customer: object | null }[];
    const [first] = await units();
    const [a, b] = [(await ask().expect(200)).body.id, (await ask(await make('CUSTOMER', 'Asha Mehta')).expect(200)).body.id];
    await post(`builder/leads/${a}/give`, { to: kiran.id }).expect(204);
    await post(`builder/leads/${a}/unit`, { unitId: first!.id }, kiran).expect(403);
    const both = await Promise.all([post(`builder/leads/${a}/unit`, { unitId: first!.id }), post(`builder/leads/${b}/unit`, { unitId: first!.id }, manager)]);
    expect(both.map((r) => r.status).sort()).toEqual([204, 409]);
    const [mine, other] = both[0]!.status === 204 ? [a, b] : [b, a];
    expect(await one(mine)).toMatchObject({ units: [{ name: 'A-101', status: 'BOOKED' }] });
    expect((await one(other)).units).toEqual([]);
    expect((await units())[0]).toMatchObject({ status: 'BOOKED', customer: { id: mine } });
    // Sales reads the name only of his own customer.
    expect((await units(raju))[0]).toMatchObject({ status: 'BOOKED', customer: null });
    await post(`builder/projects/${project}/units/${first!.id}/status`, { from: 'BOOKED', to: 'AVAILABLE' }).expect(204);
    expect((await one(mine)).units).toEqual([]);
    // A customer of another project never stands on a unit.
    const elsewhere = (await ask(buyer, await live(owner, 'Shanti Villas')).expect(200)).body.id;
    expect((await post(`builder/leads/${elsewhere}/unit`, { unitId: first!.id })).body.code).toBe('UNIT_GONE');
    await expect(db.query(`UPDATE project_units SET status = 'BOOKED', booked_at = now(), lead_id = $2 WHERE id = $1`, [first!.id, elsewhere])).rejects.toThrow(/another project/);
  });

  it('two accounts of one builder, or of one customer, become one: leads, visits and enquiries go along', async () => {
    const admin = await make('SUPER_ADMIN', 'Admin');
    const { id } = (await ask().expect(200)).body;
    await post(`builder/leads/${id}/give`, { to: owner.id }).expect(204);
    const kept = await make('BUILDER', 'Hitesh Shah');
    await post('builder/company', { name: 'Kept Ltd', since: 2010, about: null, address: null }, kept).expect(204);
    await post(`admin/members/${kept.id}/merge`, { otherId: owner.id, reason: 'Same person' }, admin).expect(204);
    expect(await one(id, kept)).toMatchObject({ name: 'Bhavesh Solanki', to: { id: kept.id } });
    expect((await get(`enquiries/${id}`, buyer)).body).toMatchObject({ name: 'Kept Ltd', phone: `+91${kept.phone}` });
    const same = await make('CUSTOMER', 'Bhavesh S');
    await post(`admin/members/${same.id}/merge`, { otherId: buyer.id, reason: 'Same person' }, admin).expect(204);
    expect((await get(`enquiries/${id}`, same).expect(200)).body.project.id).toBe(project);
    expect((await one(id, kept)).phone).toBe(`+91${same.phone}`);
  });

  it('a page of 50 leads asks the database the same number of questions as a page of 2', async () => {
    const add = (n: number) => db.query(`INSERT INTO project_leads (id, company_id, project_id, source, name_encrypted) SELECT gen_random_uuid(), p.company_id, p.id, 'OWN', $2 FROM projects p, generate_series(1, $3) WHERE p.id = $1`, [project, encryptText(secret, 'project-lead', 'Asha Mehta'), n]);
    const count = async () => {
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      await leads(owner);
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    await add(2);
    const few = await count();
    await add(48);
    expect(await leads(owner)).toHaveLength(50);
    expect(await count()).toBe(few);
  });
});
