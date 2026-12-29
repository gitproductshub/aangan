import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import { type INestApplication, Logger } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { DatabaseService, type DbActor } from '../src/database/database.service.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const DAY = 24 * 3_600_000;
const PLOT = '01992000-0000-7000-8000-000000000104';
const TICKS = { terms: 5, money: 3, lang: 'en' };
const TERMS = { feeKind: 'AMOUNT', fee: 50_000, days: 90, exclusive: false, words: 'Paid when the sale deed is done.' };

// A developer gives his project, whole or some plots, and his land for sale to a broker, like a builder (P3, V4-2; Phase 7.10). What holds for everybody stands in
// agreements, builder-share and builder-network; here what is of a developer.
describe('Developer to broker (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let mine: Person;
  let taker: Person;
  let third: Person;
  let project: string;
  let plots: Record<string, string>;
  let land: string;
  const phones = new Map<string, string>();
  const made: Person[] = [];
  const city = randomUUID();
  const cityName = `Vistar ${city.slice(0, 6)}`;

  const get = (path: string, who: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (name: string, role = 'BROKER', status = 'ACTIVE') => {
    const who = await memberWithSessions(db, secret, { role, name, status });
    const phone = `97${String(randomInt(100_000_000)).padStart(8, '0')}`;
    phones.set(who.id, phone);
    made.push(who);
    await db.query('UPDATE users SET city = $2, phone_encrypted = $3, phone_hash = $4, demo_ends_at = $5 WHERE id = $1', [who.id, cityName, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', `${phone}${who.id}`), status === 'DEMO' ? new Date(Date.now() + 5 * DAY) : null]);
    return who;
  };
  /** A plotting scheme of his company that is up. */
  const put = async (who: Person, company: string, name: string, names: string[]) => {
    const [companyId, id] = [randomUUID(), randomUUID()];
    await db.query('INSERT INTO companies (id, owner_id, name, since_year, updated_at) VALUES ($1, $2, $3, 1999, now())', [companyId, who.id, company]);
    await db.query('BEGIN');
    await db.query(`SELECT set_config('app.role', 'SUPER_ADMIN', true)`);
    await db.query(`INSERT INTO projects (id, company_id, name, type, kinds, stage, city_id, area_text, address, status, sent_at, updated_at) VALUES ($1, $2, $3, 'PLOTTING', '{PLOT}', 'READY', $4, 'Vadal Road', 'After the crossing', 'DRAFT', now(), now())`, [id, companyId, name, city]);
    await db.query(`UPDATE projects SET status = 'LIVE', approved_at = now() WHERE id = $1`, [id]);
    await db.query('COMMIT');
    const ids: Record<string, string> = {};
    for (const [i, plot] of names.entries()) {
      ids[plot] = randomUUID();
      await db.query(`INSERT INTO project_units (id, project_id, kind, name, area, price, updated_at) VALUES ($1, $2, 'PLOT', $3, 1350, $4, now())`, [ids[plot], id, plot, 1_600_000 + i * 50_000]);
    }
    return { id, ids };
  };
  const sell = async (who: Person) => {
    const id = randomUUID();
    await db.query(
      `INSERT INTO listings (id, owner_id, purpose, status, type_id, city_id, area_text, size, unit, price, address_encrypted, sent_at, approved_at, live_until, confirmed_at, updated_at)
       VALUES ($1, $2, 'SELL', 'LIVE', $3, $4, 'Khamdhrol Road', 900, 'SQYD', 9000000, $5, now(), now(), $6, now(), now())`,
      [id, who.id, PLOT, city, encryptText(secret, 'listing-address', 'Behind the canal'), new Date(Date.now() + 50 * DAY)],
    );
    return id;
  };
  const brokers = async (about: string, who = mine) => (await get(`brokers?${about}`, who).expect(200)).body as { items: { name: string; pick: string; asked: boolean }[]; total?: number };
  const pick = async (name: string, about = `projectId=${project}`, who = mine) => (await brokers(about, who)).items.find((b) => b.name === name)?.pick ?? '';
  const give = async (to: string, unitIds: string[] | null = null) => post(`builder/projects/${project}/brokers`, mine, { unitIds, pick: await pick(to), terms: TERMS, ticks: TICKS });
  const giveLand = async (to: string) => post('agreements', mine, { listingId: land, pick: await pick(to, `listingId=${land}`), terms: { ...TERMS, feeKind: 'PERCENT', fee: 1 }, ticks: TICKS });
  const accept = (id: string, who = taker) => post(`agreements/${id}/accept`, who, { no: 1, ticks: TICKS });
  const one = async (id: string, who: Person) => (await get(`agreements/${id}`, who).expect(200)).body;
  const as = (who: Person) => ({ kind: 'member', userId: who.id, role: 'DEVELOPER', market: true }) as DbActor;

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, cityName]);
  });
  beforeEach(async () => {
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE role IN ('BROKER', 'DEVELOPER', 'VENDOR') AND city = $1`, [cityName]);
    [mine, taker, third] = [await make('Jayesh Vora', 'DEVELOPER'), await make('Projecta Homes'), await make('Kesar Realty')];
    const scheme = await put(mine, 'Sorath Township', 'Kesar Plots', ['01', '02', '03', '04']);
    [project, plots, land] = [scheme.id, scheme.ids, await sell(mine)];
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    for (const table of ['project_deals', 'project_claims']) await db.query(`DELETE FROM ${table} WHERE project_id IN (SELECT id FROM projects WHERE city_id = $1)`, [city]);
    await db.query('DELETE FROM agreements WHERE project_id IN (SELECT id FROM projects WHERE city_id = $1) OR listing_id IN (SELECT id FROM listings WHERE city_id = $1)', [city]);
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
    await db.query('DELETE FROM projects WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = $1', [city]);
    await db.end();
    await app.close();
  });

  it('some plots of a project: nothing is shared before the yes; after it these plots, both numbers and nothing of the others', async () => {
    const share = (await get(`builder/projects/${project}/to-share`, mine).expect(200)).body;
    expect(share).toMatchObject({ project: { name: 'Kesar Plots', type: 'PLOTTING' } });
    expect((share.units as { name: string }[]).map((u) => u.name).sort()).toEqual(['01', '02', '03', '04']);
    const { id } = (await give('Projecta Homes', [plots['02']!, plots['03']!])).body;
    const before = await one(id, taker);
    expect(before).toMatchObject({ kind: 'PROJECT', state: 'PENDING', turn: 'ME', other: 'Sorath Township', phone: null, project: null, terms: TERMS });
    expect(before.property).toMatchObject({ price: 1_650_000, project: { name: 'Kesar Plots', kinds: ['PLOT'], developer: true, units: expect.arrayContaining(['02', '03']) } });
    expect(before.property.project.units).toHaveLength(2);
    expect(JSON.stringify(before)).not.toMatch(/After the crossing/);
    await accept(id).expect(200);
    expect(await one(id, taker)).toMatchObject({ state: 'ACTIVE', phone: phones.get(mine.id), project: { address: 'After the crossing', type: 'PLOTTING', units: { total: 2 } } });
    expect(await one(id, mine)).toMatchObject({ phone: phones.get(taker.id), projectId: project });
    const units = (await get(`agreements/${id}/units?limit=50`, taker).expect(200)).body.items as { name: string }[];
    expect(units.map((u) => u.name).sort()).toEqual(['02', '03']);
    // The map of the plots shows him his own two, too.
    expect(((await one(id, taker)).project.plots as { name: string }[]).map((p) => p.name).sort()).toEqual(['02', '03']);
    expect((await get(`builder/projects/${project}/brokers`, mine).expect(200)).body).toMatchObject({ items: [{ name: 'Projecta Homes', state: 'ACTIVE' }], offer: null });
    // The whole project to another one, too; over = closed at once.
    const whole = (await give('Kesar Realty')).body.id;
    await accept(whole, third).expect(200);
    expect((await get(`agreements/${whole}/units?limit=50`, third).expect(200)).body.items).toHaveLength(4);
    await post(`agreements/${id}/end`, mine, { reason: 'We sell these ourselves' }).expect(204);
    expect(await one(id, taker)).toMatchObject({ state: 'ENDED', phone: null, project: null });
  });

  it('his land for sale: one broker at a time; he reads the address after the yes', async () => {
    expect((await get(`my-listings/${land}/broker`, mine).expect(200)).body).toEqual({ agreement: null });
    const { id } = (await giveLand('Projecta Homes')).body;
    const before = await one(id, taker);
    expect(before).toMatchObject({ kind: 'OWNER_BROKER', state: 'PENDING', other: 'Jayesh Vora', open: null, phone: null });
    expect(JSON.stringify(before)).not.toContain('Behind the canal');
    expect((await giveLand('Kesar Realty')).body.code).toBe('AGREEMENT_OPEN');
    await accept(id).expect(200);
    expect(await one(id, taker)).toMatchObject({ state: 'ACTIVE', phone: phones.get(mine.id), open: { address: 'Behind the canal' } });
    expect((await get('agreements/properties', taker).expect(200)).body.items).toMatchObject([{ id, kind: 'OWNER_BROKER', from: 'Jayesh Vora' }]);
    expect((await get(`my-listings/${land}/broker`, mine).expect(200)).body).toMatchObject({ agreement: { id, state: 'ACTIVE' } });
  });

  it('a customer of the broker comes to him, buys a plot, and the commission stands in the record for both', async () => {
    const { id } = (await give('Projecta Homes')).body;
    await accept(id).expect(200);
    const customer = (await post('broker/customers', taker, { name: 'Mehul Dave', phone: '9825011223', purpose: 'SELL', typeId: PLOT, areaText: null, bhk: null, max: null }).expect(200)).body.id;
    expect((await post(`agreements/${id}/customers`, taker, { customerId: customer })).body).toMatchObject({ state: 'YOURS' });
    // Not one word of him before he is given.
    expect(JSON.stringify((await get('builder/leads', mine).expect(200)).body)).not.toContain('Mehul');
    const [{ id: claim }] = (await get(`agreements/${id}/customers`, taker).expect(200)).body.items;
    await post(`agreements/${id}/customers/${claim}/give`, taker).expect(204);
    const [lead] = (await get('builder/leads', mine).expect(200)).body.items;
    expect(lead).toMatchObject({ name: 'Mehul Dave' });
    await post(`builder/leads/${lead.id}/unit`, mine, { unitId: plots['01'] }).expect(204);
    await post(`builder/projects/${project}/units/${plots['01']}/status`, mine, { from: 'BOOKED', to: 'SOLD' }).expect(204);
    const [deal] = (await get(`agreements/${id}/deals`, mine).expect(200)).body.items;
    expect(deal).toMatchObject({ unit: '01', amount: 50_000, paidAt: null });
    expect((await get('builder/brokers', mine).expect(200)).body).toMatchObject({ sums: { brokers: 1, given: 1, deals: 1, open: 50_000 }, items: [{ name: 'Projecta Homes', active: true }] });
    await post(`builder/deals/${deal.id}/paid`, mine).expect(204);
    expect((await get(`agreements/${id}/deals`, taker).expect(200)).body.items[0].paidAt).not.toBeNull();
    expect((await get('builder/deals?state=paid', mine).expect(200)).body.items).toMatchObject([{ broker: 'Projecta Homes', project: { id: project } }]);
  });

  it('nobody else’s: another developer, his land, his project', async () => {
    const other = await make('Rival', 'DEVELOPER');
    const { id } = (await give('Projecta Homes')).body;
    for (const path of [`agreements/${id}`, `builder/projects/${project}/brokers`, `builder/projects/${project}/to-share`, `brokers?projectId=${project}`, `brokers?listingId=${land}`]) await get(path, other).expect(404);
    expect((await get(`my-listings/${land}/broker`, other).expect(200)).body).toEqual({ agreement: null });
    const chosen = await pick('Projecta Homes');
    await post(`builder/projects/${project}/brokers`, other, { unitIds: null, pick: chosen, terms: TERMS, ticks: TICKS }).expect(404);
    await post('agreements', other, { listingId: land, pick: chosen, terms: TERMS, ticks: TICKS }).expect(404);
    // "For all brokers" and work for a vendor (Phase 8.5): the service and the database say no.
    await post(`builder/projects/${project}/open`, other, { unitIds: null, terms: TERMS, ticks: TICKS }).expect(404);
    await post(`builder/projects/${project}/open/out`, other).expect(404);
    for (const path of ['vendors', 'vendors/choose']) await get(`builder/projects/${project}/${path}`, other).expect(404);
    const { id: vendor } = await make('Rang Interior', 'VENDOR');
    const row = { projectId: project, fromId: other.id, answerBy: new Date(Date.now() + DAY) };
    await expect(app.get(DatabaseService).run(as(other), (tx) => tx.agreement.create({ data: { ...row, kind: 'WORK', toId: vendor, turnId: vendor } }))).rejects.toThrow(/no agreement between these two/);
  });

  it('his project for all brokers at once (Phase 8.5): fixed terms, he says yes to each one; in a demo never', async () => {
    const open = (body: object = {}) => post(`builder/projects/${project}/open`, mine, { unitIds: [plots['01'], plots['02']], terms: { ...TERMS, exclusive: false }, ticks: TICKS, ...body });
    const { id: offerId } = (await open().expect(201)).body;
    await open().expect(409);
    const line = (await get('network/projects', taker).expect(200)).body.items.find((n: { id: string }) => n.id === offerId);
    expect(line).toMatchObject({ from: 'Sorath Township', units: 2, project: { id: project, type: 'PLOTTING', from: 1_600_000 } });
    expect((await get(`network/projects/${project}`, taker).expect(200)).body.page.type).toBe('PLOTTING');
    const { id } = (await post(`network/projects/${project}/interested`, taker, { offerId, ticks: TICKS }).expect(201)).body;
    expect((await get('agreements/numbers', mine).expect(200)).body).toEqual({ waiting: 1 });
    expect(await one(id, mine)).toMatchObject({ kind: 'PROJECT', offered: true, turn: 'ME', phone: null });
    await accept(id, taker).expect(409);
    await accept(id, mine).expect(200);
    expect(await one(id, taker)).toMatchObject({ state: 'ACTIVE', phone: phones.get(mine.id), property: { project: { developer: true, units: expect.arrayContaining(['01', '02']) } } });
    await post(`builder/projects/${project}/open/out`, mine).expect(204);
    expect((await get('network/projects', third).expect(200)).body.items.some((n: { id: string }) => n.id === offerId)).toBe(false);
    expect((await one(id, taker)).state).toBe('ACTIVE');
    await db.query(`UPDATE users SET status = 'DEMO', demo_ends_at = $2 WHERE id = $1`, [mine.id, new Date(Date.now() + 5 * DAY)]);
    expect((await open().expect(403)).body.code).toBe('NETWORK_DEMO');
  });

  it('the work on it to a vendor (Phase 8.5): the vendor says yes; the page of the project then, never its plots', async () => {
    await make('Rang Interior', 'VENDOR');
    const terms = { feeKind: 'AMOUNT', fee: 180_000, days: 60, exclusive: false, words: 'The entrance gate, wood and iron.' };
    const { items } = (await get(`builder/projects/${project}/vendors/choose?q=rang%20int`, mine).expect(200)).body;
    const [vendor] = items as { pick: string; name: string }[];
    const { id } = (await post(`builder/projects/${project}/vendors`, mine, { pick: vendor!.pick, terms, ticks: TICKS }).expect(201)).body;
    const { rows } = await db.query<{ to_id: string }>('SELECT to_id FROM agreements WHERE id = $1', [id]);
    const who = made.find((p) => p.id === rows[0]!.to_id)!;
    const asked = await one(id, who);
    expect(asked).toMatchObject({ kind: 'WORK', other: 'Sorath Township', phone: null, project: null, terms, property: { project: { name: 'Kesar Plots', developer: true } } });
    expect(JSON.stringify(asked)).not.toMatch(/After the crossing/);
    await accept(id, who).expect(200);
    const open = await one(id, who);
    expect(open).toMatchObject({ state: 'ACTIVE', phone: phones.get(mine.id), project: { address: 'After the crossing' } });
    await get(`agreements/${id}/units`, who).expect(403);
    expect((await get(`builder/projects/${project}/vendors`, mine).expect(200)).body.items).toMatchObject([{ id, name: 'Rang Interior', state: 'ACTIVE' }]);
  });

  it('in his demo: a few names, and two brokers at the most, project and land together', async () => {
    for (const name of ['Fourth', 'Fifth', 'Sixth']) await make(name);
    await db.query(`UPDATE users SET status = 'DEMO', demo_ends_at = $2 WHERE id = $1`, [mine.id, new Date(Date.now() + 5 * DAY)]);
    const seen = await brokers(`projectId=${project}`);
    expect(seen).toMatchObject({ total: 5 });
    expect(seen.items).toHaveLength(3);
    // The same three for his land.
    expect((await brokers(`listingId=${land}&q=Sixth`)).items.map((b) => b.name)).toEqual(seen.items.map((b) => b.name));
    const [a, b, c] = seen.items.map((x) => x.name) as [string, string, string];
    expect((await giveLand(a)).status).toBe(201);
    const two = await Promise.all([give(b), give(c)]);
    expect(two.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(two.find((r) => r.status === 409)?.body.code).toBe('NETWORK_DEMO');
    // The one who has the land may have the project as well.
    expect((await give(a)).status).toBe(201);
    // The database says it too, for both kinds.
    await db.query(`UPDATE agreements SET status = 'WITHDRAWN', ended_at = now() WHERE listing_id = $1`, [land]);
    const { rows } = await db.query(`SELECT id FROM users WHERE city = $1 AND role = 'BROKER' AND status = 'ACTIVE' AND id NOT IN (SELECT to_id FROM agreements WHERE from_id = $2) LIMIT 1`, [cityName, mine.id]);
    const row = { fromId: mine.id, toId: rows[0].id, turnId: rows[0].id, answerBy: new Date(Date.now() + DAY) };
    for (const about of [{ kind: 'PROJECT', projectId: project }, { kind: 'OWNER_BROKER', listingId: land }]) await expect(app.get(DatabaseService).run(as(mine), (tx) => tx.agreement.create({ data: { ...row, ...about } })), about.kind).rejects.toThrow(/no agreement between these two/);
  });
});
