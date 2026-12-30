import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { visitAt } from '@aangan/validation';
import { createApp } from '../src/bootstrap.js';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { type DbActor, DatabaseService } from '../src/database/database.service.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
type Role = 'BROKER' | 'CUSTOMER' | 'STAFF' | 'SUPER_ADMIN';
const FLAT = '01992000-0000-7000-8000-000000000101';
const DAY = 24 * 3_600_000;
const day = (n: number) => new Date(Date.now() + n * DAY + 5.5 * 3_600_000).toISOString().slice(0, 10);
const TOMORROW = visitAt(day(1), 11);
const RAMESH = { name: 'Rameshbhai Zinzuvadia', phone: '9876504321', purpose: 'SELL', typeId: FLAT, areaText: 'Zanzarda Road', bhk: 3, max: 4_500_000 };
const ONLY_NAME = { name: 'Geeta Ben', phone: null, purpose: 'RENT', typeId: null, areaText: null, bhk: null, max: null };
/** What nobody but the broker may ever read. */
const SECRET = /Zinzuvadia|9876504321|keys are with|Wants a loan|Near the old gate/i;

// The customers of a broker (P4 "Lead aur deal"; Phase 5.3): his own book, closed to everybody else.
describe('Customers of a broker (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let broker: Person;
  let other: Person;
  let buyer: Person;
  const city = randomUUID();
  const cityName = `Grahak ${city.slice(0, 6)}`;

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
      id: randomUUID(), owner_id: who.id, purpose: 'SELL', status: 'LIVE', type_id: FLAT, city_id: city, area_text: 'Zanzarda Road', address_encrypted: encryptText(secret, 'listing-address', 'B-402, Shanti Flats'),
      size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, sent_at: new Date(Date.now() - 5 * DAY), approved_at: new Date(), live_until: new Date(Date.now() + 50 * DAY), confirmed_at: new Date(), updated_at: new Date(),
    };
    await db.query(`INSERT INTO listings (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
    return row.id;
  };
  const add = async (input: object = RAMESH, who: Person = broker): Promise<string> => (await post('broker/customers', who, input).expect(200)).body.id;
  const one = async (id: string, who: Person = broker) => (await get(`broker/customers/${id}`, who).expect(200)).body;
  const list = async (query = '', who: Person = broker) => (await get(`broker/customers${query}`, who).expect(200)).body;
  const named = async (query: string) => (await list(query)).items.map((c: { name: string }) => c.name);
  const call = (id: string, more: object) => post(`broker/customers/${id}/call`, broker, { at: null, about: null, note: null, called: false, ...more });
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
    vi.spyOn(app.get(CaptchaService), 'verify').mockResolvedValue({ human: true, reasons: [] });
  });
  beforeEach(async () => {
    [broker, other, buyer] = [await make(), await make('BROKER', 'Other Broker'), await make('CUSTOMER', 'Kiran Joshi')];
  });
  afterAll(async () => {
    await db.query('DELETE FROM agreements WHERE listing_id IN (SELECT id FROM listings WHERE city_id = $1)', [city]);
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = $1', [city]);
    await db.end();
    await app.close();
  });

  describe('Only he sees them', () => {
    const full = async () => {
      const id = await add();
      await call(id, { at: TOMORROW, about: 'Wants a loan', note: 'The keys are with the guard' }).expect(204);
      await post(`broker/customers/${id}/visits`, broker, { at: TOMORROW, listingId: null, place: 'Near the old gate' }).expect(204);
      return id;
    };

    it('another broker finds nothing, can change nothing, and is told only "not there"', async () => {
      const id = await full();
      const { notes, visits } = await one(id);
      expect(await list('', other)).toMatchObject({ items: [], total: 0 });
      expect(await list('?q=Ramesh', other)).toMatchObject({ items: [], total: 0 });
      expect((await get('broker/customers/number', other).expect(200)).body).toEqual({ today: 0, notes: 0 });
      expect((await get('broker/customers/day', other).expect(200)).body).toEqual({ calls: [], callsTotal: 0, notes: [], visits: [] });
      const refused = await get(`broker/customers/${id}`, other).expect(404);
      expect(JSON.stringify(refused.body)).not.toMatch(SECRET);
      const tries: [string, object][] = [
        ['', RAMESH],
        ['/status', { status: 'CLOSED' }],
        ['/call', { at: null, about: null, note: 'x', called: true }],
        ['/notes', { text: 'x' }],
        [`/notes/${notes[0].id}`, { text: 'x' }],
        ['/visits', { at: TOMORROW, listingId: null, place: 'x' }],
        [`/visits/${visits[0].id}`, { state: 'DONE' }],
        ['/remove', {}],
        ['/restore', {}],
      ];
      for (const [path, body] of tries) expect((await post(`broker/customers/${id}${path}`, other, body).expect(404)).body.code).toBe('CUSTOMER_GONE');
      expect(await one(id)).toMatchObject({ ...RAMESH, status: 'NEW', notes, visits });
      // The same person may stand in both books; neither hears about the other.
      expect((await post('broker/customers', other, RAMESH).expect(200)).body).toMatchObject({ known: false });
    });

    it('a customer, staff with every right and Super Admin have no way to them', async () => {
      const id = await full();
      const staff = await make('STAFF', 'Support');
      for (const who of [buyer, staff, admin]) for (const path of ['', '/number', '/day', '/places', `/${id}`]) expect((await get(`broker/customers${path}`, who)).status).toBe(403);
      // Nothing of it in what Super Admin can open about this broker, nor in the change log.
      for (const path of [`admin/members/${broker.id}`, `admin/members?q=${RAMESH.phone}`, 'admin/members?q=Zinzuvadia', 'admin/audit']) expect(JSON.stringify((await get(path, admin)).body)).not.toMatch(SECRET);
      expect(JSON.stringify((await db.query('SELECT * FROM audit_logs WHERE actor_user_id = $1', [broker.id])).rows)).not.toMatch(SECRET);
      expect(JSON.stringify((await db.query('SELECT * FROM idempotency_keys WHERE user_id = $1', [broker.id])).rows)).not.toMatch(SECRET);
    });

    it('the database itself gives them to nobody else: not to Super Admin, not to the server', async () => {
      const id = await full();
      const staff = await make('STAFF', 'Support');
      const tester = (await db.query(`SELECT id FROM users WHERE is_test AND role = 'BROKER' LIMIT 1`)).rows[0] as Person;
      const run = app.get(DatabaseService);
      const read = (actor: DbActor) => run.run(actor, async (x) => [await x.brokerCustomer.count({ where: { id } }), await x.brokerCustomerNote.count({ where: { customerId: id } }), await x.brokerVisit.count({ where: { customerId: id } })]);
      expect(await read(as(broker, 'BROKER'))).toEqual([1, 1, 1]);
      for (const actor of [as(other, 'BROKER'), as(tester, 'BROKER'), as(buyer, 'CUSTOMER'), as(staff, 'STAFF'), as(admin, 'SUPER_ADMIN'), { kind: 'system', reason: 'test' } as DbActor, { kind: 'visitor' } as DbActor]) expect(await read(actor)).toEqual([0, 0, 0]);
      // Nor can anybody write into his book, or hang a note at his customer.
      const mine = { nameEncrypted: 'x', purpose: 'SELL' };
      await expect(run.run(as(other, 'BROKER'), (x) => x.brokerCustomer.create({ data: { brokerId: broker.id, ...mine } }))).rejects.toThrow();
      await expect(run.run(as(other, 'BROKER'), (x) => x.brokerCustomerNote.create({ data: { brokerId: other.id, customerId: id, textEncrypted: 'x' } }))).rejects.toThrow();
      await expect(run.run(as(other, 'BROKER'), (x) => x.brokerVisit.create({ data: { brokerId: other.id, customerId: id, at: new Date() } }))).rejects.toThrow();
    });

    it('name, number and words stand encrypted', async () => {
      const id = await full();
      for (const table of ['broker_customers', 'broker_customer_notes', 'broker_visits']) {
        const { rows } = await db.query(`SELECT * FROM ${table} WHERE broker_id = $1`, [broker.id]);
        expect(rows).toHaveLength(1);
        expect(JSON.stringify(rows)).not.toMatch(SECRET);
      }
      expect((await db.query('SELECT name_encrypted FROM broker_customers WHERE id = $1', [id])).rows[0].name_encrypted).toMatch(/^v1\./);
    });
  });

  it('a name is enough; wrong answers are refused; the same number is not written twice', async () => {
    const id = await add(ONLY_NAME);
    expect(await one(id)).toMatchObject({ ...ONLY_NAME, status: 'NEW', callAt: null, enquiryId: null, notes: [], visits: [] });
    for (const wrong of [{ name: '' }, { name: 'x'.repeat(81) }, { phone: '12345' }, { phone: '+919876504321' }, { purpose: 'BUY' }, { bhk: 40 }, { max: 0 }, { more: 1 }]) await post('broker/customers', broker, { ...RAMESH, ...wrong }).expect(400);
    expect((await post('broker/customers', broker, { ...RAMESH, typeId: city }).expect(409)).body.code).toBe('LIST_ENTRY_GONE');
    const first = (await post('broker/customers', broker, RAMESH).expect(200)).body;
    expect(first.known).toBe(false);
    expect((await post('broker/customers', broker, { ...RAMESH, name: 'Ramesh again' }).expect(200)).body).toEqual({ id: first.id, known: true });
    await Promise.all([1, 2, 3].map(() => post('broker/customers', broker, { ...RAMESH, phone: '9876500001' }).expect(200)));
    expect(await list('?q=9876500001')).toMatchObject({ total: 1 });
    await post(`broker/customers/${id}`, broker, { ...ONLY_NAME, name: 'Geeta Patel', max: 12_000 }).expect(204);
    expect(await one(id)).toMatchObject({ name: 'Geeta Patel', max: 12_000 });
  });

  it('the search finds him while the name or number is typed, in every script', async () => {
    await add();
    await add(ONLY_NAME);
    await add({ ...ONLY_NAME, name: 'રમેશભાઈ પટેલ', phone: '9825011111' });
    await add({ ...ONLY_NAME, name: 'रमेश जोशी' });
    for (const q of ['ram', 'RAMESH', 'zinz', 'ramesh zin', 'zinzuvadia rameshbhai', '9876', '98765 04321', '+91 98765 04321', '4321']) expect(await named(`?q=${encodeURIComponent(q)}`), q).toEqual([RAMESH.name]);
    expect(await named(`?q=${encodeURIComponent('રમેશ')}`)).toEqual(['રમેશભાઈ પટેલ']);
    expect(await named(`?q=${encodeURIComponent('रमे')}`)).toEqual(['रमेश जोशी']);
    for (const q of ['mesh', 'ramesh geeta', '...', '55555']) expect(await named(`?q=${encodeURIComponent(q)}`), q).toEqual([]);
    // Another name: the old one finds nobody any more.
    const [{ id }] = (await list('?q=geeta')).items;
    await post(`broker/customers/${id}`, broker, { ...ONLY_NAME, name: 'Sita Ben' }).expect(204);
    expect(await named('?q=geeta')).toEqual([]);
    expect(await named('?q=sita')).toEqual(['Sita Ben']);
  });

  it('called: the note stays, the next call is set, and he is not new any more', async () => {
    const id = await add();
    for (const wrong of [{ at: visitAt(day(-1), 11) }, { at: visitAt(day(100), 11) }, { at: new Date(Date.now() + DAY).toISOString() }, { note: '' }, { called: 'yes' }]) await call(id, wrong).expect(400);
    await call(id, { at: TOMORROW, about: 'Wants a loan' }).expect(204);
    expect(await one(id)).toMatchObject({ status: 'NEW', callAt: TOMORROW, callAbout: 'Wants a loan', notes: [] });
    await call(id, { at: visitAt(day(60), 9), note: 'Asked for 3 BHK', called: true }).expect(204);
    const now = await one(id);
    expect(now).toMatchObject({ status: 'CONTACTED', callAt: visitAt(day(60), 9), callAbout: null, notes: [{ text: 'Asked for 3 BHK' }] });
    await post(`broker/customers/${id}/notes`, broker, { text: 'Second' }).expect(204);
    await post(`broker/customers/${id}/notes/${now.notes[0].id}`, broker, { text: 'Asked for 2 BHK' }).expect(204);
    expect((await one(id)).notes.map((n: { text: string }) => n.text)).toEqual(['Second', 'Asked for 2 BHK']);
    // Closed: no reminder any more. Open again: a new one can be set.
    await post(`broker/customers/${id}/status`, broker, { status: 'CLOSED' }).expect(204);
    expect(await one(id)).toMatchObject({ status: 'CLOSED', callAt: null });
    expect(await named('?status=CLOSED')).toEqual([RAMESH.name]);
    expect(await named('?status=NEW')).toEqual([]);
  });

  it('the day: late and today\'s calls, the visits of the week, also those of enquiries on Aangan', async () => {
    const [late, today, next] = [await add(), await add({ ...ONLY_NAME, name: 'Today Ben' }), await add({ ...ONLY_NAME, name: 'Next Bhai' })];
    await db.query(`UPDATE broker_customers SET call_at = CASE id WHEN $1 THEN now() - interval '3 days' WHEN $2 THEN now() END WHERE id IN ($1, $2)`, [late, today]);
    await call(next, { at: visitAt(day(2), 11) }).expect(204);
    expect(await named('?due=1')).toHaveLength(2);
    const listing = await put(broker);
    await post(`broker/customers/${next}/visits`, broker, { at: TOMORROW, listingId: listing, place: null }).expect(204);
    await post(`broker/customers/${late}/visits`, broker, { at: visitAt(day(20), 10), listingId: null, place: 'Near the old gate' }).expect(204);
    const enquiry = (await post('enquiries', buyer, { listingId: listing, captchaToken: 'x' }).expect(200)).body;
    await post(`enquiries/${enquiry.id}/visit`, buyer, { at: visitAt(day(1), 12) }).expect(204);
    const before = (await get('broker/customers/day').expect(200)).body;
    expect(before.calls.map((c: { name: string }) => c.name)).toEqual([RAMESH.name, 'Today Ben']);
    expect(before.calls[0].phone).toBe(RAMESH.phone);
    expect(before).toMatchObject({ callsTotal: 2, visits: [{ of: 'customer', id: next, name: 'Next Bhai', at: TOMORROW, property: { id: listing } }] });
    await post(`enquiries/${enquiry.id}/visit/answer`, broker, { at: visitAt(day(1), 12), yes: true }).expect(204);
    expect((await get('broker/customers/day').expect(200)).body.visits).toMatchObject([{ of: 'customer' }, { of: 'enquiry', id: enquiry.id, name: 'Kiran Joshi', property: { id: listing } }]);
    expect((await get('broker/customers/number').expect(200)).body).toEqual({ today: 2, notes: 0 });
  });

  it('a visit: his own property, one an owner gave him, or a place in words; nobody else\'s property', async () => {
    const id = await add();
    const [own, given, foreign] = [await put(broker), await put(buyer), await put(other)];
    const ticks = { terms: 5, money: 3, lang: 'en' };
    // A name nobody else in this database has, also not one of an earlier run.
    const surname = randomUUID().replace(/[^a-f]/g, '');
    await db.query(`UPDATE users SET full_name = $2 WHERE id = $1`, [broker.id, `Jignesh ${surname}`]);
    const { pick } = (await get(`brokers?listingId=${given}&q=${encodeURIComponent(`Jignesh ${surname}`)}`, buyer).expect(200)).body.items[0];
    const agreement = (await post('agreements', buyer, { listingId: given, pick, terms: { feeKind: 'PERCENT', fee: 1, days: 90, exclusive: false, words: '' }, ticks }).expect(201)).body.id;
    // Asked, not accepted: nothing is his to show yet.
    expect((await get('broker/customers/places').expect(200)).body.map((p: { id: string }) => p.id)).toEqual([own]);
    await post(`agreements/${agreement}/accept`, broker, { no: 1, ticks }).expect(200);
    expect((await get('broker/customers/places').expect(200)).body.map((p: { id: string }) => p.id).sort()).toEqual([own, given].sort());
    for (const listingId of [own, given]) await post(`broker/customers/${id}/visits`, broker, { at: TOMORROW, listingId, place: null }).expect(204);
    await post(`broker/customers/${id}/visits`, broker, { at: TOMORROW, listingId: null, place: 'Near the old gate' }).expect(204);
    for (const wrong of [{ listingId: null, place: null }, { listingId: null, place: '' }, { at: '2020-01-01T05:30:00.000Z' }]) await post(`broker/customers/${id}/visits`, broker, { at: TOMORROW, listingId: null, place: 'x', ...wrong }).expect(400);
    expect((await post(`broker/customers/${id}/visits`, broker, { at: TOMORROW, listingId: foreign, place: null }).expect(404)).body.code).toBe('LISTING_GONE');
    const { visits, status } = await one(id);
    expect(status).toBe('NEW');
    expect(visits).toHaveLength(3);
    expect(JSON.stringify(visits)).not.toContain('Shanti Flats');
    await post(`broker/customers/${id}/visits/${visits[0].id}`, broker, { state: 'OFF' }).expect(204);
    await post(`broker/customers/${id}/visits/${visits[1].id}`, broker, { state: 'DONE' }).expect(204);
    expect(await one(id)).toMatchObject({ status: 'CONTACTED', visits: [{ state: 'OFF' }, { state: 'DONE' }, { state: 'PLANNED' }] });
  });

  it('who asked on Aangan becomes a customer with one tap, once', async () => {
    const listing = await put(broker);
    const enquiry = (await post('enquiries', buyer, { listingId: listing, captchaToken: 'x' }).expect(200)).body.id;
    expect((await get(`broker/customers/of-enquiry/${enquiry}`).expect(200)).body).toEqual({ id: null });
    const { id, known } = (await post('broker/customers/from-enquiry', broker, { enquiryId: enquiry }).expect(200)).body;
    expect(known).toBe(false);
    expect(await one(id)).toMatchObject({ name: 'Kiran Joshi', phone: expect.stringMatching(/^98\d{8}$/), purpose: 'SELL', typeId: FLAT, bhk: 3, enquiryId: enquiry });
    expect((await post('broker/customers/from-enquiry', broker, { enquiryId: enquiry }).expect(200)).body).toEqual({ id, known: true });
    expect((await get(`broker/customers/of-enquiry/${enquiry}`).expect(200)).body).toEqual({ id });
    await post('broker/customers/from-enquiry', other, { enquiryId: enquiry }).expect(404);
    expect((await get(`broker/customers/of-enquiry/${enquiry}`, other).expect(200)).body).toEqual({ id: null });
  });

  it('deleted: gone at once, back with "Undo"; later it leaves the database', async () => {
    const id = await add();
    await call(id, { at: TOMORROW, note: 'The keys are with the guard' }).expect(204);
    await post(`broker/customers/${id}/remove`).expect(204);
    await get(`broker/customers/${id}`).expect(404);
    expect(await list()).toMatchObject({ total: 0 });
    await post(`broker/customers/${id}/restore`).expect(204);
    expect(await one(id)).toMatchObject({ ...RAMESH, callAt: TOMORROW, notes: [{ text: 'The keys are with the guard' }] });
    await post(`broker/customers/${id}/remove`).expect(204);
    await db.query(`UPDATE broker_customers SET deleted_at = now() - interval '1 hour' WHERE id = $1`, [id]);
    await post(`broker/customers/${id}/restore`).expect(404);
    await post(`broker/customers/${await add(ONLY_NAME)}/remove`).expect(204);
    expect((await db.query('SELECT 1 FROM broker_customers WHERE id = $1', [id])).rows).toEqual([]);
    expect((await db.query('SELECT 1 FROM broker_customer_notes WHERE customer_id = $1', [id])).rows).toEqual([]);
  });

  it('two accounts of one broker made one: his whole book goes along', async () => {
    const id = await add();
    await call(id, { note: 'The keys are with the guard' }).expect(204);
    await post(`broker/customers/${id}/visits`, broker, { at: TOMORROW, listingId: null, place: 'Near the old gate' }).expect(204);
    await add(ONLY_NAME, other);
    await post(`admin/members/${other.id}/merge`, admin, { otherId: broker.id, reason: 'The same person' }).expect(204);
    expect(await list('', other)).toMatchObject({ total: 2 });
    expect(await one(id, other)).toMatchObject({ ...RAMESH, notes: [{ text: 'The keys are with the guard' }], visits: [{ place: 'Near the old gate' }] });
  });

  it('a page of 50 asks the database as often as a page of 10 (no N+1); the day and one customer too', async () => {
    const [first] = await Promise.all(Array.from({ length: 15 }, (_, i) => add({ ...ONLY_NAME, name: `Buyer ${'abcdefghijklmno'[i]}`, typeId: FLAT })));
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async (path: string) => {
      const before = spy.mock.calls.length;
      await get(path).expect(200);
      return spy.mock.calls.length - before;
    };
    await count('broker/customers?limit=10');
    expect(await count('broker/customers?limit=50')).toBe(await count('broker/customers?limit=10'));
    const visit = async () => post(`broker/customers/${first}/visits`, broker, { at: TOMORROW, listingId: await put(broker), place: null }).expect(204);
    await visit();
    const [day1, one1] = [await count('broker/customers/day'), await count(`broker/customers/${first}`)];
    for (let i = 0; i < 4; i++) await visit();
    expect([await count('broker/customers/day'), await count(`broker/customers/${first}`)]).toEqual([day1, one1]);
    spy.mockRestore();
  });
});
