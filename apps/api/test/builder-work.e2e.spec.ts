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
// Two of the kinds of work that every database has.
const [INTERIOR, ELECTRIC] = ['01992000-0000-7000-8000-000000000203', '01992000-0000-7000-8000-000000000206'];
const TICKS = { terms: 5, money: 3, lang: 'en' };
const TERMS = { feeKind: 'AMOUNT', fee: 450_000, days: 90, exclusive: false, words: 'Kitchen and wardrobes in the sample flat.' };

// The work on a builder's project to a vendor (V4-2, P6; Phase 6.8).
describe('Builder to vendor (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let builder: Person;
  let vendor: Person;
  let other: Person;
  let project: string;
  const phones = new Map<string, string>();
  const city = randomUUID();
  const cityName = `Karigar ${city.slice(0, 6)}`;

  const get = (path: string, who: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (name: string, role = 'VENDOR', status = 'ACTIVE', town = cityName) => {
    const who = await memberWithSessions(db, secret, { role, name, status });
    const phone = `96${String(randomInt(100_000_000)).padStart(8, '0')}`;
    phones.set(who.id, phone);
    await db.query('UPDATE users SET city = $2, phone_encrypted = $3, phone_hash = $4, demo_ends_at = $5 WHERE id = $1', [who.id, town, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', `${phone}${who.id}`), status === 'DEMO' ? new Date(Date.now() + 5 * DAY) : null]);
    return who;
  };
  /** Of this builder's company: up, with a photo, a brochure and one unit. */
  const put = async (who: Person, company: string, name: string, status = 'LIVE') => {
    const id = randomUUID();
    const found = await db.query<{ id: string }>('SELECT id FROM companies WHERE owner_id = $1', [who.id]);
    const companyId = found.rows[0]?.id ?? randomUUID();
    if (!found.rows[0]) await db.query('INSERT INTO companies (id, owner_id, name, since_year, updated_at) VALUES ($1, $2, $3, 2008, now())', [companyId, who.id, company]);
    await db.query('BEGIN');
    await db.query(`SELECT set_config('app.role', 'SUPER_ADMIN', true)`);
    await db.query(`INSERT INTO projects (id, company_id, name, kinds, stage, ready_by, city_id, area_text, address, status, sent_at, updated_at) VALUES ($1, $2, $3, '{FLAT}', 'BUILDING', '2028-06', $4, 'Zanzarda Road', 'Near the ring road', 'DRAFT', now(), now())`, [id, companyId, name, city]);
    for (const [kind, file] of [['PHOTO', null], ['BROCHURE', 'Rates.pdf']]) await db.query('INSERT INTO project_files (id, project_id, kind, position, name, bytes) VALUES ($1, $2, $3, 1, $4, 10)', [randomUUID(), id, kind, file]);
    if (status === 'LIVE') await db.query(`UPDATE projects SET status = 'LIVE', approved_at = now() WHERE id = $1`, [id]);
    await db.query('COMMIT');
    await db.query(`INSERT INTO project_units (id, project_id, kind, name, bhk, area, price, updated_at) VALUES ($1, $2, 'FLAT', 'A-101', 2, 950, 4000000, now())`, [randomUUID(), id]);
    return id;
  };
  const vendors = async (q = '', who = builder, of = project) => (await get(`builder/projects/${of}/vendors/choose${q}`, who).expect(200)).body as { items: { name: string; pick: string; asked: boolean; shop: { id: string } | null }[]; categories: { id: string }[]; more: boolean; seed: number };
  const pick = async (name: string) => (await vendors()).items.find((v) => v.name === name)?.pick ?? '';
  const send = async (to = 'Kalakar Interiors', body: object = {}) => post(`builder/projects/${project}/vendors`, builder, { pick: await pick(to), terms: TERMS, ticks: TICKS, ...body });
  const one = async (id: string, who: Person) => (await get(`agreements/${id}`, who).expect(200)).body;
  const accept = (id: string, who = vendor, no = 1) => post(`agreements/${id}/accept`, who, { no, ticks: TICKS });
  const as = (who: Person) => ({ kind: 'member', userId: who.id, role: 'VENDOR', market: true }) as DbActor;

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
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE role IN ('VENDOR', 'BUILDER') AND city LIKE $1`, [`${cityName}%`]);
    [builder, vendor, other] = [await make('Karigar Parmar', 'BUILDER'), await make('Kalakar Interiors'), await make('Vijli Electric')];
    project = await put(builder, 'Karigar Developers', 'Karigar Heights');
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await db.query('DELETE FROM agreements WHERE project_id IN (SELECT id FROM projects WHERE city_id = $1)', [city]);
    await db.query('DELETE FROM projects WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = $1', [city]);
    await db.end();
    await app.close();
  });

  it('the list to choose from: vendors of the city, others by name; closed ones never; nothing private', async () => {
    await make('Door Vendor', 'VENDOR', 'ACTIVE', `${cityName} door`);
    await make('Band Vendor', 'VENDOR', 'BLOCKED');
    await make('Kalakar Broker', 'BROKER');
    const page = await vendors();
    expect(page.items.map((v) => v.name).sort()).toEqual(['Kalakar Interiors', 'Vijli Electric']);
    expect(Object.keys(page.items[0]!).sort()).toEqual(['asked', 'city', 'name', 'pick', 'shop', 'since']);
    expect(page.items.map((v) => v.shop)).toEqual([null, null]);
    const text = JSON.stringify(page);
    for (const who of [vendor, other]) for (const hidden of [who.id, phones.get(who.id)!]) expect(text).not.toContain(hidden);
    expect((await vendors('?q=door%20ven')).items.map((v) => v.name)).toContain('Door Vendor');
    expect((await vendors('?q=band')).items).toEqual([]);
    await get(`builder/projects/${project}/vendors/choose?q=a`, builder).expect(400);
    expect((await send()).status).toBe(201);
    expect((await vendors()).items.find((v) => v.name === 'Kalakar Interiors')?.asked).toBe(true);
  });

  it('his shop stands there as everybody sees it (Phase 8.5): found by its name and by the kind of work; its page on the agreement too', async () => {
    const name = `Rangoli ${randomUUID().slice(0, 6)}`;
    await post('vendor/shop', other, { name, address: 'Station Road', categoryIds: [ELECTRIC], areaIds: [], opensAt: null, closesAt: null, closedDays: [] }).expect(204);
    const page = await vendors();
    const shown = page.items.find((v) => v.name === 'Vijli Electric')?.shop;
    expect(shown).toMatchObject({ name, photo: null, categories: [{ en: expect.any(String) }], verified: false, rating: null });
    expect(Object.keys(shown!).sort()).toEqual(['categories', 'id', 'name', 'photo', 'rating', 'verified']);
    expect(JSON.stringify(page.items)).not.toMatch(/Station Road/);
    expect(page.categories.length).toBeGreaterThan(5);
    expect((await vendors(`?category=${ELECTRIC}`)).items.map((v) => v.name)).toEqual(['Vijli Electric']);
    expect((await vendors(`?category=${INTERIOR}`)).items).toEqual([]);
    expect((await vendors(`?q=${encodeURIComponent(name.slice(0, 12).toLowerCase())}`)).items.map((v) => v.name)).toContain('Vijli Electric');
    await get(`builder/projects/${project}/vendors/choose?category=x`, builder).expect(400);
    const { id } = (await send('Vijli Electric')).body as { id: string };
    expect((await one(id, builder)).shop).toEqual({ id: shown!.id, name });
    expect((await one(id, other)).shop).toBeNull();
    // Without a page there is nothing to open.
    expect((await one((await send()).body.id, builder)).shop).toBeNull();
  });

  it('before the yes the vendor reads the work, the price and which project, and nothing else', async () => {
    const { id } = (await send()).body as { id: string };
    const line = await one(id, vendor);
    expect(line).toMatchObject({ kind: 'WORK', state: 'PENDING', turn: 'ME', mine: false, other: 'Karigar Developers', phone: null, project: null, projectId: null, terms: TERMS });
    expect(line.property).toMatchObject({ price: null, city: { en: cityName }, project: { name: 'Karigar Heights', units: null } });
    expect(JSON.stringify(line)).not.toMatch(/Rates\.pdf|Near the ring road|A-101/);
    expect(JSON.stringify(line)).not.toContain(phones.get(builder.id));
    expect(await app.get(DatabaseService).run(as(vendor), (tx) => tx.project.count())).toBe(0);
    expect((await get('agreements/numbers', vendor).expect(200)).body).toEqual({ waiting: 1 });
    expect((await get('agreements?tab=waiting', vendor).expect(200)).body.items).toHaveLength(1);
    await get(`agreements/${id}`, other).expect(404);
    // His own page of the project: the vendor stands with the vendors, never with the brokers.
    expect((await get(`builder/projects/${project}/vendors`, builder).expect(200)).body.items).toMatchObject([{ id, name: 'Kalakar Interiors', state: 'PENDING', asks: false }]);
    expect((await get(`builder/projects/${project}/brokers`, builder).expect(200)).body.items).toEqual([]);
  });

  it('after the yes: the page of the project and both numbers, never its units; ended = closed at once, the record stays', async () => {
    const { id } = (await send()).body as { id: string };
    await accept(id, other).expect(404);
    // Home of the vendor (Phase 8.8): only work that runs, only his own.
    const works = async (who: Person) => (await get('vendor/dashboard', who).expect(200)).body.works;
    expect(await works(vendor)).toEqual({ items: [], total: 0 });
    await accept(id).expect(200);
    expect(await works(vendor)).toMatchObject({ total: 1, items: [{ id, state: 'ACTIVE', other: 'Karigar Developers', property: { project: { name: 'Karigar Heights' } } }] });
    expect(await works(other)).toEqual({ items: [], total: 0 });
    const open = await one(id, vendor);
    expect(open).toMatchObject({ state: 'ACTIVE', phone: phones.get(builder.id), project: { id: project, name: 'Karigar Heights', address: 'Near the ring road' } });
    expect(JSON.stringify(open)).not.toContain('A-101');
    expect(await one(id, builder)).toMatchObject({ phone: phones.get(vendor.id), projectId: project });
    const database = app.get(DatabaseService);
    expect(await database.run(as(vendor), (tx) => tx.project.count())).toBe(1);
    expect(await database.run(as(vendor), (tx) => tx.projectUnit.count())).toBe(0);
    await get(`agreements/${id}/units`, vendor).expect(403);
    await get('agreements/projects', vendor).expect(403);
    await get(`brokers?projectId=${project}`, vendor).expect(403);
    await post(`agreements/${id}/end`, vendor, { reason: 'The work is done' }).expect(204);
    expect(await one(id, vendor)).toMatchObject({ state: 'ENDED', phone: null, project: null });
    expect(await one(id, builder)).toMatchObject({ state: 'ENDED', phone: null });
    expect(await database.run(as(vendor), (tx) => tx.project.count())).toBe(0);
    await expect(db.query(`UPDATE agreements SET status = 'ACTIVE' WHERE id = $1`, [id])).rejects.toThrow(/record of an agreement stays|same version/);
    expect((await send()).status).toBe(201);
  });

  it('a price of his own: it counts only when the builder says yes to it', async () => {
    const { id } = (await send()).body as { id: string };
    await post(`agreements/${id}/counter`, vendor, { no: 1, terms: { ...TERMS, fee: 5, feeKind: 'PERCENT' }, ticks: TICKS }).expect(400);
    await post(`agreements/${id}/counter`, vendor, { no: 1, terms: { ...TERMS, words: null }, ticks: TICKS }).expect(400);
    await post(`agreements/${id}/counter`, vendor, { no: 1, terms: { ...TERMS, fee: 520_000 }, ticks: TICKS }).expect(204);
    await accept(id, vendor, 2).expect(409);
    expect(await one(id, vendor)).toMatchObject({ state: 'COUNTER', turn: 'OTHER', phone: null, project: null });
    await accept(id, builder, 2).expect(200);
    expect(await one(id, vendor)).toMatchObject({ state: 'ACTIVE', agreedNo: 2, terms: { fee: 520_000 } });
  });

  it('refused: no description, a percent, a number in the words, a pick of a broker, twice, a project that is not up or of somebody else', async () => {
    for (const terms of [{ ...TERMS, words: null }, { ...TERMS, feeKind: 'PERCENT', fee: 2 }, { ...TERMS, words: 'Call 98250 12345' }, { ...TERMS, exclusive: true }]) expect((await send(undefined, { terms })).status).toBe(400);
    const broker = await make('Kalam Broker', 'BROKER');
    const brokerPick = encryptText(secret, 'broker-pick', broker.id);
    expect((await send(undefined, { pick: brokerPick })).body).toMatchObject({ code: 'VENDOR_GONE' });
    expect((await send()).status).toBe(201);
    expect((await send()).body).toMatchObject({ code: 'AGREEMENT_OPEN' });
    const rival = await make('Dusro Builder', 'BUILDER');
    const theirs = await put(rival, 'Dusro Group', 'Dusro Heights');
    for (const path of [`builder/projects/${theirs}/vendors`, `builder/projects/${theirs}/vendors/choose`]) await get(path, builder).expect(404);
    expect((await post(`builder/projects/${theirs}/vendors`, builder, { pick: await pick('Vijli Electric'), terms: TERMS, ticks: TICKS })).status).toBe(404);
    const draft = await put(builder, '', 'Karigar Draft', 'DRAFT');
    expect((await post(`builder/projects/${draft}/vendors`, builder, { pick: await pick('Vijli Electric'), terms: TERMS, ticks: TICKS })).body).toMatchObject({ code: 'PROJECT_GONE' });
    // The database asks the same: never a broker, never somebody else's project.
    for (const [from, to, about] of [[builder.id, broker.id, project], [rival.id, vendor.id, project]]) await expect(db.query(`INSERT INTO agreements (id, kind, project_id, from_id, to_id, turn_id, answer_by) VALUES ($1, 'WORK', $2, $3, $4, $4, now() + interval '7 days')`, [randomUUID(), about, from, to])).rejects.toThrow(/no agreement between these two about this project/);
  });

  it('only the owner of the company: not the manager, not sales, not a vendor; and a demo builder may too, beside his two brokers', async () => {
    const { rows } = await db.query<{ id: string }>('SELECT id FROM companies WHERE owner_id = $1', [builder.id]);
    for (const role of ['MANAGER', 'SALES']) {
      const who = await make(`Karigar ${role === 'SALES' ? 'Seller' : 'Head'}`, 'BUILDER');
      await db.query(`INSERT INTO company_members (id, company_id, user_id, role, name, email_hash, email_encrypted, joined_at, updated_at) VALUES ($1, $2, $3, $4, 'Karigar', $5, '', now(), now())`, [randomUUID(), rows[0]!.id, who.id, role, `x:${who.id}`]);
      for (const path of ['vendors', 'vendors/choose']) await get(`builder/projects/${project}/${path}`, who).expect(403);
    }
    await get(`builder/projects/${project}/vendors`, vendor).expect(403);
    await db.query(`UPDATE users SET status = 'DEMO', demo_ends_at = now() + interval '5 days' WHERE id = $1`, [builder.id]);
    await make('Teesro Vendor', 'VENDOR', 'DEMO');
    for (const name of ['Kalakar Interiors', 'Vijli Electric', 'Teesro Vendor']) expect((await send(name)).status).toBe(201);
  });

  it('the project is deleted: the agreement ends by itself, the vendor hears why', async () => {
    const { id } = (await send()).body as { id: string };
    await accept(id).expect(200);
    await post(`builder/projects/${project}/remove`, builder).expect(200);
    const over = await one(id, vendor);
    expect(over).toMatchObject({ state: 'ENDED', phone: null, project: null });
    expect(over.acts.at(-1)).toMatchObject({ what: 'ENDED', mine: null, note: 'PROJECT_REMOVED' });
  });
});
