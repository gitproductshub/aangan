import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEAL_STAGES, feeOf, isDealFee } from '@aangan/validation';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { type DbActor, DatabaseService } from '../src/database/database.service.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
type Role = 'BROKER' | 'CUSTOMER' | 'STAFF' | 'SUPER_ADMIN';
const DAY = 24 * 3_600_000;
const day = (n: number) => new Date(Date.now() + n * DAY + 5.5 * 3_600_000).toISOString().slice(0, 10);
const SALE = { kind: 'BUY', name: 'Rameshbhai Zinzuvadia', customerId: null, listingId: null, place: 'Near the old gate', amount: 4_500_000, feeKind: 'PERCENT', fee: 1, note: 'Bank says yes' };
const RENT = { kind: 'RENT', name: 'Geeta Ben', customerId: null, listingId: null, place: null, amount: 14_000, feeKind: 'MONTHS', fee: 1, note: null };
const BARE = { kind: 'SELL', name: 'Sita Ben', customerId: null, listingId: null, place: null, amount: null, feeKind: null, fee: null, note: null };
/** As the answer shows it: the property itself instead of its id. */
const said = ({ listingId: _, ...deal }: typeof SALE | typeof RENT | typeof BARE) => deal;
/** What nobody but the broker may ever read. */
const SECRET = /Zinzuvadia|Near the old gate|Bank says yes/i;
const MONEY = { n: 0, amount: 0 };

// Deals and commission of a broker (P4, V4-7; Phase 5.4): only a record, closed to everybody else.
describe('Deals of a broker (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let broker: Person;
  let other: Person;
  const city = randomUUID();
  const cityName = `Sodo ${city.slice(0, 6)}`;

  const get = (path: string, who: Person = broker) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person = broker, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (role: Role = 'BROKER', name = 'Bharat Properties') => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = `98${String(randomInt(100_000_000)).padStart(8, '0')}`;
    await db.query('UPDATE users SET city = $2, phone_encrypted = $3, phone_hash = $4 WHERE id = $1', [who.id, cityName, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', `${phone}${who.id}`)]);
    return who;
  };
  const put = async (who: Person): Promise<string> => {
    const row = {
      id: randomUUID(), owner_id: who.id, purpose: 'SELL', status: 'LIVE', type_id: '01992000-0000-7000-8000-000000000101', city_id: city, area_text: 'Zanzarda Road', address_encrypted: encryptText(secret, 'listing-address', 'B-402, Shanti Flats'),
      size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, sent_at: new Date(Date.now() - 5 * DAY), approved_at: new Date(), live_until: new Date(Date.now() + 50 * DAY), confirmed_at: new Date(), updated_at: new Date(),
    };
    await db.query(`INSERT INTO listings (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
    return row.id;
  };
  const add = async (input: object = SALE, who: Person = broker): Promise<string> => (await post('broker/deals', who, input).expect(200)).body.id;
  const one = async (id: string, who: Person = broker) => (await get(`broker/deals/${id}`, who).expect(200)).body;
  const list = async (query = '', who: Person = broker) => (await get(`broker/deals${query}`, who).expect(200)).body;
  const named = async (query: string) => (await list(query)).items.map((d: { name: string }) => d.name);
  const summary = async (who: Person = broker) => (await get('broker/deals/summary', who).expect(200)).body;
  const stage = (id: string, body: object) => post(`broker/deals/${id}/stage`, broker, body);
  const done = (id: string, out: object = {}) => stage(id, { stage: 'DONE', amount: 4_400_000, feeKind: 'PERCENT', fee: 1, ...out });
  const pay = (id: string, amount: number, on = day(0)) => post(`broker/deals/${id}/payments`, broker, { amount, day: on });
  const as = (who: Person, role: Role) => ({ kind: 'member', userId: who.id, role, market: true }) as DbActor;

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await make('SUPER_ADMIN', 'Aangan');
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, cityName]);
  });
  beforeEach(async () => {
    [broker, other] = [await make(), await make('BROKER', 'Other Broker')];
  });
  afterAll(async () => {
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = $1', [city]);
    await db.end();
    await app.close();
  });

  describe('Only he sees them', () => {
    const full = async () => {
      const id = await add();
      await pay(id, 10_000).expect(204);
      return id;
    };

    it('another broker finds nothing, can change nothing, and his numbers stay empty', async () => {
      const id = await full();
      const before = await one(id);
      for (const query of ['', '?show=ALL', '?show=ALL&q=Ramesh']) expect(await list(query, other)).toMatchObject({ items: [], total: 0 });
      expect(await summary(other)).toMatchObject({ running: 0, due: MONEY, month: 0, year: 0, stages: { TALK: MONEY } });
      expect((await get('broker/deals/usual', other).expect(200)).body).toEqual({ BUY: null, SELL: null, RENT: null });
      expect(JSON.stringify((await get(`broker/deals/${id}`, other).expect(404)).body)).not.toMatch(SECRET);
      const tries: [string, object][] = [
        ['', SALE],
        ['/stage', { stage: 'LOST' }],
        ['/payments', { amount: 5, day: day(0) }],
        [`/payments/${before.payments[0].id}/remove`, {}],
        ['/remove', {}],
        ['/restore', {}],
      ];
      for (const [path, body] of tries) expect((await post(`broker/deals/${id}${path}`, other, body).expect(404)).body.code).toBe('DEAL_GONE');
      expect(await one(id)).toEqual(before);
    });

    it('a customer, staff with every right and Super Admin have no way to them; nothing stands in the change log', async () => {
      const id = await full();
      for (const who of [await make('CUSTOMER', 'Kiran Joshi'), await make('STAFF', 'Support'), admin]) for (const path of ['', '/summary', '/usual', `/${id}`]) expect((await get(`broker/deals${path}`, who)).status).toBe(403);
      for (const path of [`admin/members/${broker.id}`, 'admin/members?q=Zinzuvadia', 'admin/audit']) expect(JSON.stringify((await get(path, admin)).body)).not.toMatch(SECRET);
      for (const [table, column] of [['audit_logs', 'actor_user_id'], ['idempotency_keys', 'user_id']]) expect(JSON.stringify((await db.query(`SELECT * FROM ${table} WHERE ${column} = $1`, [broker.id])).rows)).not.toMatch(SECRET);
    });

    it('the database itself gives them to nobody else, takes nothing from others, and keeps names and words encrypted', async () => {
      const id = await full();
      const tester = (await db.query(`SELECT id FROM users WHERE is_test AND role = 'BROKER' LIMIT 1`)).rows[0] as Person;
      const run = app.get(DatabaseService);
      const read = (actor: DbActor) => run.run(actor, async (x) => [await x.brokerDeal.count({ where: { id } }), await x.brokerDealPayment.count({ where: { dealId: id } })]);
      expect(await read(as(broker, 'BROKER'))).toEqual([1, 1]);
      for (const actor of [as(other, 'BROKER'), as(tester, 'BROKER'), as(await make('STAFF'), 'STAFF'), as(admin, 'SUPER_ADMIN'), { kind: 'system', reason: 'test' } as DbActor, { kind: 'visitor' } as DbActor]) expect(await read(actor)).toEqual([0, 0]);
      const mine = { kind: 'BUY', nameEncrypted: 'x' };
      await expect(run.run(as(other, 'BROKER'), (x) => x.brokerDeal.create({ data: { brokerId: broker.id, ...mine } }))).rejects.toThrow();
      await expect(run.run(as(other, 'BROKER'), (x) => x.brokerDealPayment.create({ data: { brokerId: other.id, dealId: id, amount: 5, paidOn: new Date() } }))).rejects.toThrow();
      const { rows } = await db.query('SELECT * FROM broker_deals WHERE id = $1', [id]);
      expect(JSON.stringify(rows)).not.toMatch(SECRET);
      expect(rows[0].name_encrypted).toMatch(/^v1\./);
    });

    it('a deal hangs only at a customer of his own, and shows only a property that he may show', async () => {
      const buyer = { name: 'Kanu Bhai', phone: null, purpose: 'SELL', typeId: null, areaText: null, bhk: null, max: null };
      const [mine, theirs] = [(await post('broker/customers', broker, buyer).expect(200)).body.id, (await post('broker/customers', other, buyer).expect(200)).body.id];
      const [own, foreign] = [await put(broker), await put(other)];
      expect((await post('broker/deals', broker, { ...SALE, customerId: theirs }).expect(404)).body.code).toBe('CUSTOMER_GONE');
      expect((await post('broker/deals', broker, { ...SALE, listingId: foreign }).expect(404)).body.code).toBe('LISTING_GONE');
      const id = await add({ ...SALE, customerId: mine, listingId: own });
      expect(await one(id)).toMatchObject({ customerId: mine, property: { id: own, mine: true }, place: null });
      expect(JSON.stringify(await one(id))).not.toContain('Shanti Flats');
      expect(await list(`?customer=${mine}`)).toMatchObject({ total: 1 });
      expect(await list(`?customer=${theirs}`)).toMatchObject({ total: 0 });
      // Sold meanwhile: the deal can still be corrected. The customer goes away: the deal stays with his name.
      await db.query(`UPDATE listings SET status = 'SOLD', sold_at = now() WHERE id = $1`, [own]);
      await post(`broker/deals/${id}`, broker, { ...SALE, customerId: mine, listingId: own, note: 'x' }).expect(204);
      await post(`broker/customers/${mine}/remove`).expect(204);
      expect(await one(id)).toMatchObject({ customerId: null, name: SALE.name, property: { id: own, sold: true } });
    });
  });

  it('the commission: percent of the price, months of the rent, or an amount; wrong ones are refused', async () => {
    expect([feeOf('PERCENT', 1.25, 4_567_890), feeOf('MONTHS', 0.5, 14_001), feeOf('AMOUNT', 75_000, null), feeOf('PERCENT', 1, null)]).toEqual([57_099, 7_001, 75_000, null]);
    expect([isDealFee('PERCENT', 1, 'RENT'), isDealFee('MONTHS', 1, 'BUY'), isDealFee('MONTHS', 13, 'RENT'), isDealFee('PERCENT', 21, 'SELL'), isDealFee('MONTHS', 0.5, 'RENT')]).toEqual([false, false, false, false, true]);
    expect(await one(await add())).toMatchObject({ ...said(SALE), feeTotal: 45_000, received: 0, stage: 'TALK', payments: [] });
    expect(await one(await add(RENT))).toMatchObject({ ...said(RENT), feeTotal: 14_000 });
    expect(await one(await add(BARE))).toMatchObject({ ...said(BARE), feeTotal: null });
    for (const wrong of [{ name: '' }, { kind: 'LEASE' }, { amount: 0 }, { fee: null }, { feeKind: null }, { feeKind: 'MONTHS' }, { fee: 25 }, { fee: 1.234 }, { note: '' }, { more: 1 }]) await post('broker/deals', broker, { ...SALE, ...wrong }).expect(400);
    // The form begins with what he said the last time, for each kind of deal.
    expect((await get('broker/deals/usual').expect(200)).body).toEqual({ BUY: { feeKind: 'PERCENT', fee: 1 }, SELL: null, RENT: { feeKind: 'MONTHS', fee: 1 } });
  });

  it('the pipeline: stage by stage; done needs price and commission; the numbers follow', async () => {
    const [id, rent, lost] = [await add(), await add(RENT), await add(BARE)];
    for (const s of ['SHOWN', 'PRICE', 'TOKEN', 'PAPERS', 'TOKEN']) await stage(id, { stage: s }).expect(204);
    expect(await one(id)).toMatchObject({ stage: 'TOKEN' });
    await stage(id, { stage: 'SOLD' }).expect(400);
    await stage(id, { stage: 'DONE' }).expect(400);
    await stage(lost, { stage: 'LOST' }).expect(204);
    expect(await summary()).toMatchObject({ stages: { TALK: { n: 1, amount: 14_000 }, TOKEN: { n: 1, amount: 4_500_000 }, LOST: { n: 1, amount: 0 }, DONE: MONEY }, running: 59_000, due: MONEY });
    expect(await named('')).toEqual([RENT.name, SALE.name]);
    expect(await named('?show=TOKEN')).toEqual([SALE.name]);
    expect(await named('?show=LOST')).toEqual([BARE.name]);
    expect(await named('?show=ALL&q=zinz')).toEqual([SALE.name]);
    expect((await stage(rent, { stage: 'DONE', amount: 14_000, feeKind: 'PERCENT', fee: 1 }).expect(400)).body.code).toBe('DEAL_FEE_WRONG');
    await done(id).expect(204);
    expect(await one(id)).toMatchObject({ stage: 'DONE', amount: 4_400_000, feeTotal: 44_000 });
    expect((await post(`broker/deals/${id}`, broker, { ...SALE, feeKind: null, fee: null }).expect(400)).body.code).toBe('DEAL_FEE_WRONG');
    expect(await summary()).toMatchObject({ running: 14_000, due: { n: 1, amount: 44_000 }, stages: { DONE: { n: 1 } } });
    expect(Object.keys((await summary()).stages)).toEqual([...DEAL_STAGES]);
  });

  it('commission that came: part by part, with its day; a wrong one goes away again', async () => {
    const id = await add();
    await done(id).expect(204);
    for (const [amount, on] of [[0, day(0)], [500, day(1)], [500, '2026-13-01'], [500, '2019-01-01'], [1.5, day(0)]] as [number, string][]) await pay(id, amount, on).expect(400);
    await pay(id, 20_000, day(-400)).expect(204);
    await pay(id, 10_000).expect(204);
    expect(await one(id)).toMatchObject({ received: 30_000, payments: [{ amount: 10_000, day: day(0) }, { amount: 20_000, day: day(-400) }] });
    expect(await summary()).toMatchObject({ due: { n: 1, amount: 14_000 }, month: 10_000, year: 10_000, yearFrom: expect.stringMatching(/^\d{4}-04-01$/) });
    expect(await named('?show=DUE')).toEqual([SALE.name]);
    await pay(id, 14_000).expect(204);
    expect(await named('?show=DUE')).toEqual([]);
    expect(await summary()).toMatchObject({ due: MONEY, month: 24_000 });
    const { payments } = await one(id);
    await post(`broker/deals/${id}/payments/${payments[0].id}/remove`).expect(204);
    expect(await one(id)).toMatchObject({ received: 44_000 - payments[0].amount });
    await post(`broker/deals/${id}/payments/${payments[0].id}/remove`).expect(404);
    // Many at the same second: nothing gets lost in the sum.
    await Promise.all([1, 2, 3, 4].map((n) => pay(id, n).expect(204)));
    expect((await one(id)).received).toBe(44_000 - payments[0].amount + 10);
  });

  it('deleted: gone from list and numbers, back with "Undo"; later it leaves the database', async () => {
    const id = await add();
    await pay(id, 10_000).expect(204);
    await post(`broker/deals/${id}/remove`).expect(204);
    await get(`broker/deals/${id}`).expect(404);
    expect(await summary()).toMatchObject({ running: 0, month: 0 });
    await post(`broker/deals/${id}/restore`).expect(204);
    expect(await one(id)).toMatchObject({ ...said(SALE), received: 10_000 });
    await post(`broker/deals/${id}/remove`).expect(204);
    await db.query(`UPDATE broker_deals SET deleted_at = now() - interval '1 hour' WHERE id = $1`, [id]);
    await post(`broker/deals/${id}/restore`).expect(404);
    await post(`broker/deals/${await add(BARE)}/remove`).expect(204);
    expect((await db.query('SELECT 1 FROM broker_deal_payments WHERE deal_id = $1', [id])).rows).toEqual([]);
  });

  it('two accounts of one broker made one: his deals go along', async () => {
    const id = await add();
    await pay(id, 10_000).expect(204);
    await post(`admin/members/${other.id}/merge`, admin, { otherId: broker.id, reason: 'The same person' }).expect(204);
    expect(await one(id, other)).toMatchObject({ ...said(SALE), received: 10_000, payments: [{ amount: 10_000 }] });
  });

  it('a page of 50 asks the database as often as a page of 10 (no N+1)', async () => {
    const own = await put(broker);
    await Promise.all(Array.from({ length: 15 }, (_, i) => add({ ...SALE, listingId: i % 2 ? own : null })));
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async (path: string) => {
      const before = spy.mock.calls.length;
      await get(path).expect(200);
      return spy.mock.calls.length - before;
    };
    await count('broker/deals?limit=10');
    expect(await count('broker/deals?limit=50')).toBe(await count('broker/deals?limit=10'));
    spy.mockRestore();
  });
});
