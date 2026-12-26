import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { MOST_CLAIMS } from '../src/broker/claims.service.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { type DbActor, DatabaseService } from '../src/database/database.service.js';
import { LiveEvents } from '../src/live/live-events.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
type Role = 'BROKER' | 'CUSTOMER' | 'STAFF' | 'SUPER_ADMIN' | 'BUILDER';
const DAY = 24 * 3_600_000;
const TICKS = { terms: 5, money: 3, lang: 'en' };
const TERMS = { feeKind: 'PERCENT', fee: 50, days: 90, exclusive: false, words: 'Calls after ten.' };
const TYPE = '01992000-0000-7000-8000-000000000101';
const WISH = { purpose: 'SELL', typeId: TYPE, areaText: 'Zanzarda Road', bhk: 3, max: 5_000_000 };
/** The customer of the one broker, whom no other one is ever told (V3-9). */
const WHO = { name: 'Savitaben Vaghasiya', phone: '9825099887' };
const NEVER = /Savita|Vaghasiya|98250\s?99887/i;

// What a customer looks for goes to another broker by agreement, and who registers him first has him (P4 Network, V3-9, V4-2, V4-8; Phase 5.8).
describe('Customers between brokers (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let giver: Person;
  let taker: Person;
  let third: Person;
  const city = randomUUID();
  const cityName = `Haq ${city.slice(0, 6)}`;
  const phones = new Map<string, string>();

  const get = (path: string, who: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (name: string, role: Role = 'BROKER') => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = `97${String(randomInt(100_000_000)).padStart(8, '0')}`;
    phones.set(who.id, phone);
    await db.query('UPDATE users SET city = $2, phone_encrypted = $3, phone_hash = $4 WHERE id = $1', [who.id, cityName, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', `${phone}${who.id}`)]);
    return who;
  };
  const put = async (who: Person = giver, status = 'LIVE'): Promise<string> => {
    const row = { id: randomUUID(), owner_id: who.id, purpose: 'SELL', status, type_id: TYPE, city_id: city, area_text: 'Zanzarda Road', size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, sent_at: new Date(), approved_at: new Date(), live_until: new Date(Date.now() + 50 * DAY), confirmed_at: new Date(), updated_at: new Date() };
    await db.query(`INSERT INTO listings (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
    return row.id;
  };
  const customer = async (who: Person, more: object = {}): Promise<string> => (await post('broker/customers', who, { ...WHO, ...WISH, ...more }).expect(200)).body.id;
  const choose = async (who: Person, of: string, name: string) => (await get(`brokers?${of}&q=${encodeURIComponent(name)}`, who).expect(200)).body.items as { pick: string; name: string; asked: boolean }[];
  const pickOf = async (who: Person, of: string, name: string) => (await choose(who, of, name)).find((b) => b.name === name)?.pick ?? '';
  const send = async (id: string, to = 'Dodia Homes', { who = giver, terms = TERMS } = {}) => post('broker/needs', who, { customerId: id, pick: await pickOf(who, `customerId=${id}`, to), terms, ticks: TICKS });
  const one = async (id: string, who: Person) => (await get(`agreements/${id}`, who).expect(200)).body;
  /** The property is with the other broker by agreement. */
  const share = async (listing: string, who = taker, name = 'Dodia Homes') => {
    const { id } = (await post('agreements', giver, { listingId: listing, pick: await pickOf(giver, `listingId=${listing}`, name), terms: TERMS, ticks: TICKS }).expect(201)).body;
    await post(`agreements/${id}/accept`, who, { no: 1, ticks: TICKS }).expect(200);
    return id as string;
  };
  const register = (listingId: string, customerId: string, who = giver) => post('broker/claims', who, { listingId, customerId });
  const claims = async (listing: string, who: Person) => (await get(`broker/claims?listingId=${listing}`, who).expect(200)).body as { may: boolean; total: number; items: { by: string; mine: boolean; at: string; customer: { id: string; name: string } | null }[] };
  const as = (who: Person, role: Role = 'BROKER') => ({ kind: 'member', userId: who.id, role, market: true }) as DbActor;

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, cityName]);
  });
  beforeEach(async () => {
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE role = 'BROKER' AND city = $1`, [cityName]);
    [giver, taker, third] = [await make('Vala Estate'), await make('Dodia Homes'), await make('Raval Realty')];
  });
  afterAll(async () => {
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE role = 'BROKER' AND city = $1`, [cityName]);
    await db.query(`DELETE FROM agreements WHERE from_id IN (SELECT id FROM users WHERE city = $1)`, [cityName]);
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
    await db.end();
    await app.close();
  });

  it('what a customer looks for goes to one broker by name: he reads the wish, never who it is; the number of the broker opens after the yes', async () => {
    const id = await customer(giver);
    expect((await choose(giver, `customerId=${id}`, 'Dodia Homes')).find((b) => b.name === 'Dodia Homes')).toMatchObject({ asked: false });
    const told: string[] = [];
    const stop = app.get(LiveEvents).bus.subscribe(taker.id, (e) => told.push(e));
    const { id: paper } = (await send(id)).body;
    stop();
    expect(told).toEqual(['agreements']);
    const before = await one(paper, taker);
    expect(before).toMatchObject({ kind: 'NEED', state: 'PENDING', turn: 'ME', mine: false, other: 'Vala Estate', terms: TERMS, phone: null, open: null, lent: null, listingId: null, customer: null, property: { purpose: 'SELL', type: { en: 'Flat' }, area: { en: 'Zanzarda Road' }, bhk: 3, price: 5_000_000, size: null, cover: null } });
    expect(await one(paper, giver)).toMatchObject({ turn: 'OTHER', phone: null, customer: { id, name: WHO.name } });
    expect((await choose(giver, `customerId=${id}`, 'Dodia Homes')).find((b) => b.name === 'Dodia Homes')).toMatchObject({ asked: true });
    expect((await send(id)).body.code).toBe('AGREEMENT_OPEN');

    await post(`agreements/${paper}/counter`, taker, { no: 1, terms: { ...TERMS, fee: 40 }, ticks: TICKS }).expect(204);
    await post(`agreements/${paper}/accept`, taker, { no: 2, ticks: TICKS }).expect(409);
    await post(`agreements/${paper}/accept`, giver, { no: 2, ticks: TICKS }).expect(200);
    const after = await one(paper, taker);
    expect(after).toMatchObject({ state: 'ACTIVE', terms: { fee: 40 }, phone: expect.stringContaining(phones.get(giver.id) ?? 'x'), open: null, lent: null, customer: null });
    for (const body of [before, after, (await get('agreements?tab=active', taker).expect(200)).body]) {
      expect(JSON.stringify(body)).not.toMatch(NEVER);
      expect(JSON.stringify(body)).not.toContain(id);
    }
    // It is no property: it stands in none of his lists of properties.
    expect((await get('agreements/properties', taker).expect(200)).body).toMatchObject({ total: 0, items: [] });
    expect((await get('broker/customers/places', taker).expect(200)).body).toEqual([]);
    expect((await get(`broker/needs/${id}`, giver).expect(200)).body.items).toMatchObject([{ id: paper, name: 'Dodia Homes', state: 'ACTIVE' }]);
    // Only a record: deal, then commission (V3-8).
    await post(`agreements/${paper}/mark`, taker, { what: 'FEE_PAID' }).expect(409);
    await post(`agreements/${paper}/mark`, taker, { what: 'DEAL_DONE' }).expect(204);
    await post(`agreements/${paper}/end`, giver, { reason: 'He found a flat' }).expect(204);
    expect(await one(paper, taker)).toMatchObject({ state: 'ENDED', phone: null });
    // The customer leaves the book: the record of the agreement stays.
    await post(`broker/customers/${id}/remove`, giver).expect(204);
    expect(await one(paper, giver)).toMatchObject({ state: 'ENDED', customer: null });
  });

  it('nobody else: no strange customer, no empty wish, no number in it, no other role, not above ten a day; Super Admin keeps the record', async () => {
    const id = await customer(giver);
    await get(`broker/needs/${id}`, taker).expect(404);
    await get(`brokers?customerId=${id}`, taker).expect(404);
    const pick = await pickOf(giver, `customerId=${id}`, 'Dodia Homes');
    await post('broker/needs', third, { customerId: id, pick, terms: TERMS, ticks: TICKS }).expect(404);
    await post('broker/needs', giver, { customerId: id, pick, terms: { ...TERMS, exclusive: true }, ticks: TICKS }).expect(400);
    await post('broker/needs', giver, { customerId: id, pick, terms: { ...TERMS, fee: 101 }, ticks: TICKS }).expect(400);
    for (const more of [{ typeId: null, areaText: null, bhk: null }, { areaText: 'Call 98250 11111' }]) {
      const bare = await customer(giver, { name: 'Bare Wish', phone: null, ...more });
      expect((await send(bare)).body.code).toBe('NEED_EMPTY');
    }
    for (const role of ['CUSTOMER', 'BUILDER', 'STAFF', 'SUPER_ADMIN'] as const) {
      const who = await make('Somebody Else', role);
      await get(`broker/needs/${id}`, who).expect(403);
      await get(`broker/claims?listingId=${randomUUID()}`, who).expect(403);
      await post('broker/needs', who, { customerId: id, pick, terms: TERMS, ticks: TICKS }).expect(403);
      await post('broker/claims', who, { customerId: id, listingId: randomUUID() }).expect(403);
    }
    const { id: paper } = (await send(id)).body;
    const admin = await make('Aangan', 'SUPER_ADMIN');
    const record = (await get(`admin/agreements/${paper}`, admin).expect(200)).body;
    expect(record).toMatchObject({ kind: 'NEED', listing: null, from: { fullName: 'Vala Estate' }, to: { fullName: 'Dodia Homes' }, property: { price: 5_000_000 } });
    expect(JSON.stringify(record)).not.toMatch(NEVER);
    expect((await get(`admin/agreements?q=${record.number}`, admin).expect(200)).body.items).toMatchObject([{ id: paper, other: 'Dodia Homes' }]);
    await db.query(`INSERT INTO agreements (id, kind, from_id, to_id, answer_by) SELECT gen_random_uuid(), 'NEED', $1, $2, now() + interval '1 day' FROM generate_series(1, 9)`, [giver.id, third.id]);
    expect((await send(await customer(giver, { name: 'One More', phone: null }))).body.code).toBe('AGREEMENT_DAY_FULL');
  });

  it('the database itself: no wish to somebody who is no broker, no change of whose customer it is, and nobody else reads that', async () => {
    const id = await customer(giver);
    const { id: paper } = (await send(id)).body;
    const service = app.get(DatabaseService);
    expect(await service.run(as(taker), (x) => x.customerNeed.count())).toBe(0);
    expect(await service.run({ kind: 'system', reason: 'test' }, (x) => x.customerNeed.count({ where: { agreementId: paper } }))).toBe(0);
    const buyer = await make('Plain Buyer', 'CUSTOMER');
    const wish = (toId: string) => service.run(as(giver), (x) => x.agreement.create({ data: { kind: 'NEED', fromId: giver.id, toId, answerBy: new Date(Date.now() + DAY) } }));
    await expect(wish(buyer.id)).rejects.toThrow();
    await expect(service.run(as(giver), (x) => x.agreement.create({ data: { kind: 'BROKER_BROKER', fromId: giver.id, toId: taker.id, answerBy: new Date(Date.now() + DAY) } }))).rejects.toThrow();
    // Yes only from the other side.
    await expect(service.run(as(giver), (x) => x.agreement.update({ where: { id: paper }, data: { status: 'ACTIVE', agreedNo: 1, validUntil: new Date(Date.now() + DAY) } }))).rejects.toThrow();
    // A test account and a real one never meet.
    const { rows } = await db.query(`SELECT id FROM users WHERE is_test AND role = 'BROKER' LIMIT 1`);
    await expect(wish(rows[0].id)).rejects.toThrow();
  });

  it('who registers a customer first has him: the second one is told by whom and when, and nothing more (V3-9)', async () => {
    const listing = await put();
    const [his, other] = [await customer(taker, { name: 'Savita', phone: WHO.phone }), await customer(giver)];
    // Not before it is with him by agreement.
    expect(await claims(listing, taker)).toEqual({ may: false, total: 0, items: [] });
    expect((await register(listing, his, taker).expect(409)).body.code).toBe('LISTING_GONE');
    await share(listing);
    expect(await claims(listing, taker)).toEqual({ may: true, total: 0, items: [] });
    const first = (await register(listing, his, taker).expect(200)).body;
    expect(first).toEqual({ state: 'YOURS', by: 'Dodia Homes', at: expect.any(String) });
    expect((await register(listing, his, taker).expect(200)).body).toEqual({ ...first, state: 'SAME' });
    expect((await register(listing, other).expect(200)).body).toEqual({ ...first, state: 'TAKEN' });

    const seen = await claims(listing, giver);
    expect(seen).toMatchObject({ may: true, total: 1, items: [{ by: 'Dodia Homes', mine: false, customer: null, at: first.at }] });
    expect(JSON.stringify(seen)).not.toMatch(NEVER);
    expect(JSON.stringify(seen)).not.toContain(his);
    expect((await claims(listing, taker)).items).toMatchObject([{ mine: true, customer: { id: his, name: 'Savita' } }]);
    expect((await get(`broker/claims/customer/${his}`, taker).expect(200)).body.items).toMatchObject([{ at: first.at, property: { id: listing } }]);
    expect((await get(`broker/claims/customer/${other}`, giver).expect(200)).body.items).toEqual([]);

    // Another property is another matter, and another customer too.
    expect((await register(await put(), other).expect(200)).body.state).toBe('YOURS');
    expect((await register(listing, await customer(giver, { name: 'Ramesh Patel', phone: '9825011223' })).expect(200)).body.state).toBe('YOURS');
    // Super Admin reads who and when, never who the customer is.
    const admin = await make('Aangan', 'SUPER_ADMIN');
    const page = (await get(`admin/listings/${listing}`, admin).expect(200)).body;
    expect(page.claims.map((c: { by: string }) => c.by)).toEqual(['Dodia Homes', 'Vala Estate']);
    expect(JSON.stringify(page.claims)).not.toMatch(NEVER);
    // Without a number nobody can be registered.
    expect((await register(listing, await customer(giver, { name: 'No Number', phone: null })).expect(409)).body.code).toBe('CUSTOMER_NO_PHONE');
  });

  it('two brokers at the same second: only one is first, and both hear the same name', async () => {
    for (let round = 0; round < 4; round++) {
      const listing = await put();
      await share(listing);
      const phone = `98${String(randomInt(100_000_000)).padStart(8, '0')}`;
      const [a, b] = [await customer(giver, { phone }), await customer(taker, { phone })];
      const both = await Promise.all([register(listing, a), register(listing, b, taker)]);
      expect(both.map((r) => r.body.state).sort()).toEqual(['TAKEN', 'YOURS']);
      expect(new Set(both.map((r) => `${r.body.by} ${r.body.at}`)).size).toBe(1);
      expect((await claims(listing, giver)).total).toBe(1);
    }
  });

  it('it stays for good: nobody changes or deletes it, also when the agreement ends or the customer leaves the book', async () => {
    const listing = await put();
    const paper = await share(listing);
    const his = await customer(taker);
    await register(listing, his, taker).expect(200);
    await post(`agreements/${paper}/end`, giver, { reason: 'I show it myself' }).expect(204);
    expect(await claims(listing, taker)).toEqual({ may: false, total: 0, items: [] });
    await post(`broker/customers/${his}/remove`, taker).expect(204);
    await db.query('DELETE FROM broker_customers WHERE id = $1', [his]);
    expect((await register(listing, await customer(giver)).expect(200)).body).toMatchObject({ state: 'TAKEN', by: 'Dodia Homes' });
    const service = app.get(DatabaseService);
    for (const who of [as(taker), as(giver), { kind: 'system', reason: 'test' } as DbActor]) {
      await expect(service.run(who, (x) => x.customerClaim.updateMany({ data: { brokerName: 'Me' } }))).rejects.toThrow();
      await expect(service.run(who, (x) => x.customerClaim.deleteMany())).rejects.toThrow();
      await expect(service.run(who, (x) => x.customerClaim.create({ data: { listingId: listing, brokerId: giver.id, brokerName: 'Me', customerKey: 'x', isTest: false } }))).rejects.toThrow();
    }
    // Asked by the property of the other broker: not one line of it is his to read.
    expect(await service.run(as(giver), (x) => x.customerClaim.count())).toBe(0);
    // No number stands there, not even its plain hash.
    const { rows } = await db.query('SELECT customer_key FROM customer_claims WHERE listing_id = $1', [listing]);
    expect(rows).toHaveLength(1);
    expect(rows[0].customer_key).not.toBe(keyedHash(secret, 'phone', WHO.phone));
  });

  it('nobody tries out numbers: a limit for one day, also counting those that were taken', async () => {
    const listing = await put();
    await share(listing);
    await register(listing, await customer(taker), taker).expect(200);
    const mine = await customer(giver);
    expect((await register(listing, mine).expect(200)).body.state).toBe('TAKEN');
    await db.query('INSERT INTO customer_claim_tries (broker_id) SELECT $1 FROM generate_series(1, $2::int)', [giver.id, MOST_CLAIMS - 1]);
    expect((await register(listing, mine).expect(409)).body.code).toBe('CLAIMS_FULL');
    await db.query(`UPDATE customer_claim_tries SET created_at = now() - interval '2 days' WHERE broker_id = $1`, [giver.id]);
    expect((await register(listing, mine).expect(200)).body.state).toBe('TAKEN');
  });

  it('two accounts of one broker made one: his wishes and his registered customers go along', async () => {
    const listing = await put();
    const id = await customer(giver);
    await send(id);
    await register(listing, id).expect(200);
    const admin = await make('Aangan', 'SUPER_ADMIN');
    await post(`admin/members/${third.id}/merge`, admin, { otherId: giver.id, reason: 'The same person' }).expect(204);
    expect((await get(`broker/needs/${id}`, third).expect(200)).body.items).toHaveLength(1);
    expect((await get(`broker/claims/customer/${id}`, third).expect(200)).body.items).toHaveLength(1);
    expect((await claims(listing, third)).items).toMatchObject([{ mine: true, customer: { id } }]);
  });

  it('a broker invites other brokers with a link of his own; the points count like those of a customer (P4 Commission)', async () => {
    const { code } = (await get('referral', giver).expect(200)).body;
    expect(code).toMatch(/^\w{6,}$/);
    await db.query('INSERT INTO referrals (id, from_id, to_id, points) VALUES (gen_random_uuid(), $1, $2, 100)', [giver.id, taker.id]);
    expect((await get('referral', giver).expect(200)).body).toMatchObject({ code, joined: 1, waiting: 1, points: 0 });
    await put(taker);
    expect((await get('referral', giver).expect(200)).body).toMatchObject({ joined: 1, waiting: 0, points: 100 });
    await get('referral', await make('Plain Builder', 'BUILDER')).expect(403);
  });

  it('always the same number of questions, however many there are', async () => {
    const count = async (path: string) => {
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      await get(path, giver).expect(200);
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    const listing = await put();
    const id = await customer(giver);
    const paths = [`broker/claims?listingId=${listing}`, `broker/claims/customer/${id}`, `broker/needs/${id}`];
    await register(listing, id).expect(200);
    await send(id);
    for (const path of paths) await count(path);
    const few: number[] = [];
    for (const path of paths) few.push(await count(path));
    await send(id, 'Raval Realty');
    for (let i = 0; i < 4; i++) {
      await register(await put(), id).expect(200);
      await register(listing, await customer(giver, { name: `Buyer ${'ABCD'[i]}x`, phone: `982501122${i}` })).expect(200);
    }
    const many: number[] = [];
    for (const path of paths) many.push(await count(path));
    expect(many).toEqual(few);
  });
});
