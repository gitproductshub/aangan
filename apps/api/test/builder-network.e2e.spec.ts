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
const TICKS = { terms: 5, money: 3, lang: 'en' };
const TERMS = { feeKind: 'PERCENT', fee: 2, days: 90, exclusive: false, words: 'Paid when the booking amount has come.' };

// A project for all brokers, whom they bring, and the commission (P2, V3-8, V3-9, V4-2; Phase 6.7).
describe('Builder and all brokers (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let builder: Person;
  let taker: Person;
  let third: Person;
  let admin: Person;
  let companyId: string;
  let project: string;
  let units: Record<string, string>;
  const phones = new Map<string, string>();
  const city = randomUUID();
  const cityName = `Imarat ${city.slice(0, 6)}`;

  const get = (path: string, who: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (name: string, role = 'BROKER', status = 'ACTIVE') => {
    const who = await memberWithSessions(db, secret, { role, name, status });
    const phone = `97${String(randomInt(100_000_000)).padStart(8, '0')}`;
    phones.set(who.id, phone);
    await db.query('UPDATE users SET city = $2, phone_encrypted = $3, phone_hash = $4, demo_ends_at = $5 WHERE id = $1', [who.id, cityName, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', `${phone}${who.id}`), status === 'DEMO' ? new Date(Date.now() + 5 * DAY) : null]);
    return who;
  };
  const company = async (who: Person, name: string) => {
    const id = randomUUID();
    await db.query('INSERT INTO companies (id, owner_id, name, since_year, updated_at) VALUES ($1, $2, $3, 2008, now())', [id, who.id, name]);
    return id;
  };
  /** Of this company, up, with a photo, a brochure and its units. */
  const put = async (companyId: string, name: string, names: string[]) => {
    const id = randomUUID();
    await db.query('BEGIN');
    await db.query(`SELECT set_config('app.role', 'SUPER_ADMIN', true)`);
    await db.query(`INSERT INTO projects (id, company_id, name, kinds, stage, ready_by, city_id, area_text, address, status, sent_at, updated_at) VALUES ($1, $2, $3, '{FLAT}', 'BUILDING', '2028-06', $4, 'Zanzarda Road', 'Near the ring road', 'DRAFT', now(), now())`, [id, companyId, name, city]);
    for (const [kind, file] of [['PHOTO', null], ['BROCHURE', 'Rates.pdf']]) await db.query('INSERT INTO project_files (id, project_id, kind, position, name, bytes) VALUES ($1, $2, $3, 1, $4, 10)', [randomUUID(), id, kind, file]);
    await db.query(`UPDATE projects SET status = 'LIVE', approved_at = now() WHERE id = $1`, [id]);
    await db.query('COMMIT');
    const ids: Record<string, string> = {};
    for (const [i, unit] of names.entries()) {
      ids[unit] = randomUUID();
      await db.query(`INSERT INTO project_units (id, project_id, kind, name, bhk, area, price, updated_at) VALUES ($1, $2, 'FLAT', $3, 2, 950, $4, now())`, [ids[unit], id, unit, 4_000_000 + i * 100_000]);
    }
    return { id, ids };
  };
  const one = async (id: string, who: Person) => (await get(`agreements/${id}`, who).expect(200)).body;
  const accept = (id: string, who = taker, no = 1) => post(`agreements/${id}/accept`, who, { no, ticks: TICKS });
  const as = (who: Person, role: 'BROKER' | 'BUILDER' = 'BROKER') => ({ kind: 'member', userId: who.id, role, market: true }) as DbActor;

  const open = (body: object = {}, who = builder, of = project) => post(`builder/projects/${of}/open`, who, { unitIds: null, terms: TERMS, ticks: TICKS, ...body });
  const interested = async (who = taker, of = project) => {
    const { id: offerId } = (await get(`network/projects/${of}`, who).expect(200)).body;
    return post(`network/projects/${of}/interested`, who, { offerId, ticks: TICKS });
  };
  /** Open for all, this broker is interested, the builder says yes. */
  const seller = async (who = taker, of = project) => {
    await open({}, builder, of);
    const { id } = (await interested(who, of)).body;
    await accept(id, builder).expect(200);
    return id as string;
  };
  const customer = async (name: string, phone: string | null, who = taker) => (await post('broker/customers', who, { name, phone, purpose: 'SELL', typeId: null, areaText: null, bhk: null, max: null }).expect(200)).body.id as string;
  const register = (agreement: string, customerId: string, who = taker) => post(`agreements/${agreement}/customers`, who, { customerId });
  const mine = async (agreement: string, who = taker) => (await get(`agreements/${agreement}/customers`, who).expect(200)).body.items;
  /** Registered and given: the lead of the company. */
  const given = async (agreement: string, name: string, phone: string, who = taker) => {
    await register(agreement, await customer(name, phone, who), who);
    await post(`agreements/${agreement}/customers/${(await mine(agreement, who))[0].id}/give`, who).expect(204);
    return (await get('builder/leads', builder).expect(200)).body.items[0].id as string;
  };
  const sell = async (lead: string, unit: string) => {
    await post(`builder/leads/${lead}/unit`, builder, { unitId: units[unit] }).expect(204);
    await post(`builder/projects/${project}/units/${units[unit]}/status`, builder, { from: 'BOOKED', to: 'SOLD' }).expect(204);
  };
  const ofCompany = async (path: string) => (await get(`builder/${path}`, builder).expect(200)).body;

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await make('Aangan', 'SUPER_ADMIN');
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, cityName]);
  });
  beforeEach(async () => {
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE role IN ('BROKER', 'BUILDER') AND city = $1`, [cityName]);
    [builder, taker, third] = [await make('Hitesh Shah', 'BUILDER'), await make('Networka Homes'), await make('Lotus Realty')];
    companyId = await company(builder, 'Shanti Developers');
    const made = await put(companyId, 'Shanti Heights', ['A-101', 'A-102', 'A-103', 'A-104']);
    [project, units] = [made.id, made.ids];
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await db.query('DELETE FROM project_deals WHERE project_id IN (SELECT id FROM projects WHERE city_id = $1)', [city]);
    await db.query('DELETE FROM project_claims WHERE project_id IN (SELECT id FROM projects WHERE city_id = $1)', [city]);
    await db.query('DELETE FROM agreements WHERE project_id IN (SELECT id FROM projects WHERE city_id = $1)', [city]);
    await db.query('DELETE FROM projects WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = $1', [city]);
    await db.end();
    await app.close();
  });

  it('for all brokers: they read what everybody may see and the terms; interested = the builder says yes to that one', async () => {
    expect((await get('network/projects', taker).expect(200)).body.total).toBe(0);
    const { id: offerId } = (await open().expect(201)).body;
    await open().expect(409);
    const [line] = (await get('network/projects', taker).expect(200)).body.items;
    expect(line).toMatchObject({ id: offerId, from: 'Shanti Developers', terms: TERMS, units: null, agreement: null, project: { id: project, name: 'Shanti Heights', from: 4_000_000 } });
    const { body } = await get(`network/projects/${project}`, taker).expect(200);
    expect(body.page).toMatchObject({ name: 'Shanti Heights', address: 'Near the ring road', units: { total: 4, free: 4 } });
    expect(JSON.stringify(body)).not.toMatch(/A-10|Rates\.pdf/);
    expect(JSON.stringify(body)).not.toContain(phones.get(builder.id));

    const { id } = (await interested().then((r) => (expect(r.status).toBe(201), r))).body;
    expect((await interested()).body.code).toBe('AGREEMENT_OPEN');
    expect(await one(id, taker)).toMatchObject({ kind: 'PROJECT', offered: true, state: 'PENDING', turn: 'OTHER', mine: false, phone: null, project: null, terms: TERMS });
    expect(await one(id, builder)).toMatchObject({ offered: true, turn: 'ME', mine: true, other: 'Networka Homes', phone: null });
    expect((await ofCompany(`projects/${project}/brokers`))).toMatchObject({ items: [{ id, asks: true, name: 'Networka Homes' }], offer: { id: offerId, terms: TERMS, units: null } });
    // The terms are fixed; nobody but the builder says yes.
    await post(`agreements/${id}/counter`, builder, { no: 1, terms: { ...TERMS, fee: 1 }, ticks: TICKS }).expect(409);
    await accept(id, taker).expect(409);
    await accept(id, builder).expect(200);
    expect(await one(id, taker)).toMatchObject({ state: 'ACTIVE', phone: phones.get(builder.id), project: { id: project } });
    expect((await get('network/projects', taker).expect(200)).body.items[0].agreement).toEqual({ id, active: true });
    expect((await get('network/projects', third).expect(200)).body.items[0].agreement).toBeNull();
  });

  it('some units of it: the one who is interested gets exactly the free ones of these', async () => {
    await open({ unitIds: [units['A-102'], units['A-103'], randomUUID()] }).expect(409);
    await open({ unitIds: [units['A-102'], units['A-103']] }).expect(201);
    expect((await get('network/projects', taker).expect(200)).body.items[0]).toMatchObject({ units: 2, project: { from: 4_100_000 } });
    await post(`builder/projects/${project}/units/${units['A-102']}/status`, builder, { from: 'AVAILABLE', to: 'BOOKED' }).expect(204);
    const { id } = (await interested()).body;
    expect((await one(id, builder)).property.project.units).toEqual(['A-103']);
    await accept(id, builder).expect(200);
    expect((await get(`agreements/${id}/units`, taker).expect(200)).body.items.map((u: { name: string }) => u.name)).toEqual(['A-103']);
    // Without its units the database refuses the yes: he would have the whole project.
    const other = (await interested(third)).body.id;
    await db.query('DELETE FROM agreement_units WHERE agreement_id = $1', [other]);
    expect((await accept(other, builder)).status).toBeGreaterThanOrEqual(400);
    expect((await one(other, third)).state).toBe('PENDING');
  });

  it('taken back: who only asked hears it, who has it keeps it', async () => {
    const id = await seller();
    const asked = (await interested(third)).body.id;
    await post(`builder/projects/${project}/open/out`, builder).expect(204);
    await post(`builder/projects/${project}/open/out`, builder).expect(409);
    expect(await one(asked, third)).toMatchObject({ state: 'WITHDRAWN', acts: [{ what: 'SENT' }, { what: 'WITHDRAWN', note: 'PROJECT_OUT', mine: null }] });
    expect((await one(id, taker)).state).toBe('ACTIVE');
    await get(`network/projects/${project}`, third).expect(404);
    expect((await get('network/projects', third).expect(200)).body.total).toBe(0);
    // Again, with other terms: a new one.
    await open({ terms: { ...TERMS, fee: 3 } }).expect(201);
    expect((await get('network/projects', third).expect(200)).body.items[0].terms.fee).toBe(3);
  });

  it('demo: a builder does not open to all, a broker sees only how many and a few without the company', async () => {
    const demo = await make('Demo Broker', 'BROKER', 'DEMO');
    const small = await make('Demo Builder', 'BUILDER', 'DEMO');
    const { id } = await put(await company(small, 'Demo Homes'), 'Demo Towers', ['A-1']);
    expect((await open({}, small, id).expect(403)).body.code).toBe('NETWORK_DEMO');
    const { id: offerId } = (await open().expect(201)).body;
    await get('network/projects', demo).expect(403);
    await get(`network/projects/${project}`, demo).expect(403);
    await post(`network/projects/${project}/interested`, demo, { offerId, ticks: TICKS }).expect(403);
    const { body } = await get('network/projects/glimpse', demo).expect(200);
    expect(body).toMatchObject({ total: 1, items: [{ name: 'Shanti Heights' }] });
    expect(JSON.stringify(body)).not.toMatch(/Shanti Developers|"fee"/);
    // The database says the same.
    const database = app.get(DatabaseService);
    await expect(database.run(as(small, 'BUILDER'), (tx) => tx.projectOffer.create({ data: { projectId: id, ownerId: small.id, feeKind: 'PERCENT', fee: 2, days: 30, termsAt: new Date(), moneyAt: new Date(), line: 'x' } }))).rejects.toThrow();
    // Only its owner, and only for brokers.
    const other = await make('Other Builder', 'BUILDER');
    await company(other, 'Other Homes');
    await open({}, other).expect(404);
    await get('network/projects', builder).expect(403);
    expect(await database.run(as(small, 'BUILDER'), (tx) => tx.projectOffer.count())).toBe(0);
  });

  it('who registers a customer first has them; the builder reads name and number only when they are given', async () => {
    const id = await seller();
    const his = (await interested(third)).body.id;
    await accept(his, builder).expect(200);
    const meena = await customer('Meena Patel', '9812300001');
    expect((await register(id, meena).expect(201)).body).toMatchObject({ state: 'YOURS', by: 'Networka Homes' });
    expect((await register(id, meena)).body.state).toBe('SAME');
    expect((await register(his, await customer('Meena P', '9812300001', third), third)).body).toMatchObject({ state: 'TAKEN', by: 'Networka Homes', at: expect.any(String) });
    // The company sees only that there is somebody.
    expect((await ofCompany('leads')).total).toBe(0);
    expect((await ofCompany('brokers')).items.find((b: { name: string }) => b.name === 'Networka Homes')).toMatchObject({ active: true, projects: 1, registered: 1, given: 0, deals: 0 });
    const database = app.get(DatabaseService);
    expect(await database.run(as(builder, 'BUILDER'), (tx) => tx.projectClaim.count())).toBe(0);
    expect(await database.run(as(third), (tx) => tx.projectClaim.count())).toBe(0);
    expect((await mine(id))[0]).toMatchObject({ customer: { id: meena, name: 'Meena Patel' }, givenAt: null, now: null });

    const claim = (await mine(id))[0].id;
    await post(`agreements/${his}/customers/${claim}/give`, third).expect(404);
    await post(`agreements/${id}/customers/${claim}/give`, taker).expect(204);
    await post(`agreements/${id}/customers/${claim}/give`, taker).expect(204);
    const { items, total } = await ofCompany('leads');
    expect(total).toBe(1);
    expect(items[0]).toMatchObject({ name: 'Meena Patel', source: 'BROKER', broker: 'Networka Homes', status: 'NEW', fresh: true, to: null });
    expect(await ofCompany(`leads/${items[0].id}`)).toMatchObject({ phone: '+919812300001', broker: 'Networka Homes' });
    // How it goes on, without who looks after them or the note of the company.
    await post(`builder/leads/${items[0].id}/note`, builder, { text: 'Asks for a discount' }).expect(204);
    await post(`builder/leads/${items[0].id}/status`, builder, { status: 'CONTACTED' }).expect(204);
    await post(`builder/leads/${items[0].id}/unit`, builder, { unitId: units['A-101'] }).expect(204);
    const now = (await mine(id))[0];
    expect(now).toMatchObject({ givenAt: expect.any(String), now: { status: 'CONTACTED', visit: null, units: [{ name: 'A-101', status: 'BOOKED' }] } });
    expect(JSON.stringify(now)).not.toContain('discount');
    // Over: what he registered stays his, how the builder goes on is closed.
    await post(`agreements/${id}/end`, taker, { reason: 'No time now' }).expect(204);
    expect((await mine(id))[0]).toMatchObject({ customer: { name: 'Meena Patel' }, now: null });
    await register(id, meena).then((r) => expect([r.status, r.body.code]).toEqual([409, 'AGREEMENT_GONE']));
  });

  it('a customer the builder has already is not the broker\'s; without a number, and with another number than registered: refused', async () => {
    const id = await seller();
    await post('builder/leads', builder, { projectId: project, name: 'Old Friend', phone: '9812300002', to: null }).expect(201);
    expect((await register(id, await customer('Friend', '9812300002')).expect(201)).body).toEqual({ state: 'THEIRS', by: null, at: null });
    expect((await register(id, await customer('No Phone', null))).body.code).toBe('CUSTOMER_NO_PHONE');
    const who = await customer('Ramesh', '9812300003');
    await register(id, who).expect(201);
    await app.get(DatabaseService).run(as(taker), (tx) => tx.brokerCustomer.update({ where: { id: who }, data: { phoneEncrypted: encryptText(secret, 'broker-book', '9812300004') } }));
    expect((await post(`agreements/${id}/customers/${(await mine(id))[0].id}/give`, taker)).body.code).toBe('CLAIM_CHANGED');
    // Not one of somebody else's book.
    await register(id, await customer('Theirs', '9812300005', third)).then((r) => expect(r.status).toBe(404));
    // They ask by themselves meanwhile: given, it is the same customer in the list, and his.
    const self = await customer('Self', '9812300006');
    await register(id, self).expect(201);
    await post('builder/leads', builder, { projectId: project, name: 'Self', phone: '9812300006', to: null }).expect(201);
    const before = (await ofCompany('leads')).total;
    await post(`agreements/${id}/customers/${(await mine(id))[0].id}/give`, taker).expect(204);
    const after = await ofCompany('leads');
    expect(after.total).toBe(before);
    expect(after.items.find((l: { name: string }) => l.name === 'Self')).toMatchObject({ source: 'OWN', broker: 'Networka Homes' });
  });

  it('30 customers a day, over properties and projects together', async () => {
    const id = await seller();
    const who = await customer('Last one', '9812300009');
    await db.query(`INSERT INTO customer_claim_tries (broker_id) SELECT $1 FROM generate_series(1, 30)`, [taker.id]);
    expect((await register(id, who)).body.code).toBe('CLAIMS_FULL');
  });

  it('two brokers at the same second: one has the customer', async () => {
    const id = await seller();
    const his = (await interested(third)).body.id;
    await accept(his, builder).expect(200);
    const [a, b] = [await customer('Same', '9812300010'), await customer('Same', '9812300010', third)];
    const states = (await Promise.all([register(id, a), register(his, b, third)])).map((r) => r.body.state).sort();
    expect(states).toEqual(['TAKEN', 'YOURS']);
  });

  it('sold to his customer = a commission record by the terms of that day, once; each side marks its own', async () => {
    const id = await seller();
    const lead = await given(id, 'Buyer', '9812300011');
    expect((await ofCompany('deals')).total).toBe(0);
    await sell(lead, 'A-102');
    const [deal] = (await get(`agreements/${id}/deals`, taker).expect(200)).body.items;
    expect(deal).toMatchObject({ unit: 'A-102', price: 4_100_000, feeKind: 'PERCENT', fee: 2, amount: 82_000, paidAt: null, gotAt: null, undoneAt: null });
    expect((await ofCompany('deals?state=open')).items[0]).toMatchObject({ id: deal.id, broker: 'Networka Homes', project: { id: project, name: 'Shanti Heights' }, agreementId: id });
    expect(await ofCompany('brokers')).toMatchObject({ sums: { brokers: 1, given: 1, deals: 1, open: 82_000 }, items: [{ deals: 1, amount: 82_000, open: 82_000 }] });
    await post(`agreements/${id}/deals/${deal.id}/got`, third).expect(409);
    await post(`agreements/${id}/deals/${deal.id}/got`, taker).expect(204);
    await post(`agreements/${id}/deals/${deal.id}/got`, taker).expect(409);
    await post(`builder/deals/${deal.id}/paid`, builder).expect(204);
    await post(`builder/deals/${deal.id}/paid`, builder).expect(409);
    expect((await ofCompany('deals?state=open')).total).toBe(0);
    expect((await ofCompany('deals?state=paid')).items[0]).toMatchObject({ paidAt: expect.any(String), gotAt: expect.any(String) });
    expect((await ofCompany('brokers')).sums.open).toBe(0);
    expect((await get(`admin/agreements/${id}`, admin).expect(200)).body.deals).toHaveLength(1);
    // Nobody else reads it, and nobody rewrites it.
    expect((await get(`agreements/${id}/deals`, third).expect(200)).body.items).toEqual([]);
    const database = app.get(DatabaseService);
    expect(await database.run(as(third), (tx) => tx.projectDeal.count())).toBe(0);
    await expect(database.run(as(builder, 'BUILDER'), (tx) => tx.projectDeal.update({ where: { id: deal.id }, data: { amount: 1 } }))).rejects.toThrow();
    await expect(database.run(as(builder, 'BUILDER'), (tx) => tx.projectDeal.update({ where: { id: deal.id }, data: { gotAt: null } }))).rejects.toThrow();
    await expect(database.run(as(taker), (tx) => tx.projectDeal.update({ where: { id: deal.id }, data: { paidAt: null } }))).rejects.toThrow();
  });

  it('a sale that is taken back stays on the record as undone; sold before he gave them it counts too; a unit outside the agreement does not', async () => {
    const id = await seller();
    const lead = await given(id, 'Buyer', '9812300012');
    await sell(lead, 'A-101');
    await post(`builder/projects/${project}/units/${units['A-101']}/status`, builder, { from: 'SOLD', to: 'AVAILABLE' }).expect(204);
    expect((await get(`agreements/${id}/deals`, taker).expect(200)).body.items).toMatchObject([{ undoneAt: expect.any(String) }]);
    expect((await ofCompany('brokers')).sums).toMatchObject({ deals: 0, open: 0 });
    await post(`builder/deals/${(await ofCompany('deals')).items[0].id}/paid`, builder).expect(409);
    // Registered first, bought by themselves, given later.
    await register(id, await customer('Late', '9812300013')).expect(201);
    const own = (await post('builder/leads', builder, { projectId: project, name: 'Late', phone: '9812300013', to: null }).expect(201)).body.id;
    await sell(own, 'A-103');
    expect((await ofCompany('brokers')).sums.deals).toBe(0);
    await post(`agreements/${id}/customers/${(await mine(id))[0].id}/give`, taker).expect(204);
    expect((await ofCompany('brokers')).sums).toMatchObject({ deals: 1, open: 84_000 });
    // The third one sells only one unit; his customer buys another.
    await post(`builder/projects/${project}/open/out`, builder).expect(204);
    await open({ unitIds: [units['A-102']], terms: { ...TERMS, feeKind: 'AMOUNT', fee: 50_000 } }).expect(201);
    const his = (await interested(third)).body.id;
    await accept(his, builder).expect(200);
    const buyer = await given(his, 'Other', '9812300014', third);
    await sell(buyer, 'A-104');
    expect((await get(`agreements/${his}/deals`, third).expect(200)).body.total).toBe(0);
    await sell(buyer, 'A-102');
    expect((await get(`agreements/${his}/deals`, third).expect(200)).body.items).toMatchObject([{ unit: 'A-102', amount: 50_000 }]);
  });

  it('only the owner of the company reads commission: not a manager, not Sales, not another company', async () => {
    const id = await seller();
    const lead = await given(id, 'Buyer', '9812300015');
    await sell(lead, 'A-101');
    const manager = await make('Manager', 'BUILDER');
    await db.query(`INSERT INTO company_members (id, company_id, user_id, role, name, email_encrypted, email_hash, joined_at, updated_at) VALUES ($1, $2, $3, 'MANAGER', 'Manager', 'x', $4, now(), now())`, [randomUUID(), companyId, manager.id, keyedHash(secret, 'email', manager.id)]);
    for (const path of ['builder/brokers', 'builder/deals', `builder/projects/${project}/brokers`, `agreements/${id}/deals`]) await get(path, manager).expect(403);
    await open({}, manager).expect(403);
    const database = app.get(DatabaseService);
    expect(await database.run(as(manager, 'BUILDER'), (tx) => tx.projectDeal.count())).toBe(0);
    expect(await database.run(as(manager, 'BUILDER'), (tx) => tx.$queryRaw`SELECT * FROM company_brokers()`)).toEqual([]);
    // He has the customer, and reads who brought them.
    expect((await get(`builder/leads/${lead}`, manager).expect(200)).body.broker).toBe('Networka Homes');
    const stranger = await make('Stranger', 'BUILDER');
    await company(stranger, 'Other Homes');
    expect((await get('builder/deals', stranger).expect(200)).body.total).toBe(0);
    expect((await get('builder/brokers', stranger).expect(200)).body.total).toBe(0);
    await post(`builder/deals/${(await ofCompany('deals')).items[0].id}/paid`, stranger).expect(409);
  });

  it('two accounts of one broker made one: whom they registered and what they sold goes along', async () => {
    const id = await seller();
    const lead = await given(id, 'Buyer', '9812300016');
    await sell(lead, 'A-101');
    await post(`admin/members/${third.id}/merge`, admin, { otherId: taker.id, reason: 'Same person' }).expect(204);
    expect((await get(`agreements/${id}/deals`, third).expect(200)).body.total).toBe(1);
    expect(await mine(id, third)).toHaveLength(1);
    expect((await ofCompany('brokers')).total).toBe(1);
  });

  it('many projects, brokers and deals: always the same number of questions, and pages', async () => {
    const id = await seller();
    const lead = await given(id, 'Buyer', '9812300017');
    await sell(lead, 'A-101');
    const queries = async (path: string, who: Person) => {
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      await get(path, who).expect(200);
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    const ask = async () => [await queries('network/projects', taker), await queries('builder/brokers', builder), await queries('builder/deals', builder), await queries(`agreements/${id}/customers`, taker), await queries('builder/leads', builder)];
    const few = await ask();
    for (let i = 0; i < 3; i++) {
      const { id: more } = await put(companyId, `Tower ${i}`, ['A-1']);
      await open({}, builder, more).expect(201);
    }
    await accept((await interested(third)).body.id, builder).expect(200);
    await sell(await given(id, 'Buyer Two', '9812300018'), 'A-102');
    expect(await ask()).toEqual(few);
    const page = (await get('network/projects?limit=10', taker).expect(200)).body;
    expect(page.items.map((p: { project: { name: string } }) => p.project.name)).toEqual(['Tower 2', 'Tower 1', 'Tower 0', 'Shanti Heights']);
    // The newest agreement first, page by page.
    const all = await ofCompany('brokers');
    expect(all.items.map((b: { name: string }) => b.name)).toEqual(['Lotus Realty', 'Networka Homes']);
    expect((await ofCompany(`brokers?cursor=${all.items[0].id}`)).items.map((b: { name: string }) => b.name)).toEqual(['Networka Homes']);
    expect((await ofCompany(`brokers?cursor=${all.items[1].id}&back=1`)).items.map((b: { name: string }) => b.name)).toEqual(['Lotus Realty']);
  });
});
