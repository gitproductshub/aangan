import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { DatabaseService, type DbActor } from '../src/database/database.service.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const FLAT = '01992000-0000-7000-8000-000000000101';
const TICKS = { terms: 5, money: 3, lang: 'en' };
/** What a broker writes about the owner: these two are looked for in every answer that somebody else gets. */
const OWNER = { whose: 'OWNER', ownerName: 'Zaverchand Malik', ownerPhone: '9876501234' };
const ADDRESS = 'Bungalow 77, Hidden Lane';
const SECRET = /Zaverchand|9876501234|Hidden Lane/;

// Property of a broker (P4 "Property upload", V3-9 "the owner's number never goes on"); Phase 5.2.
describe('Property of a broker (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let broker: Person;
  let buyer: Person;
  const city = randomUUID();
  const cityName = `Malikpur ${city.slice(0, 6)}`;
  const NEEDED = { cityId: city, areaText: 'Zanzarda Road', address: ADDRESS, size: 1250, unit: 'SQFT', price: 4_500_000, bhk: 3, floor: 2, floors: 4, possession: 'READY' };

  const get = (path: string, who?: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (role = 'BROKER', name = 'Dharmesh Vora') => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = `9825${String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0')}`;
    await db.query('UPDATE users SET phone_encrypted = $2, phone_hash = $3, city = $4 WHERE id = $1', [who.id, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', `${phone}${who.id}`), cityName]);
    return who;
  };
  const start = async (who = broker): Promise<string> => (await post('my-listings', who, { purpose: 'SELL', typeId: FLAT }).expect(200)).body.id;
  const save = (id: string, body: object, who = broker) => post(`my-listings/${id}/save`, who, body);
  const one = async (id: string, who = broker) => (await get(`my-listings/${id}`, who).expect(200)).body;
  const kept = async (id: string) => (await db.query('SELECT * FROM listing_owners WHERE listing_id = $1', [id])).rows[0];
  /** Complete, of an owner, and Live. */
  const live = async (): Promise<string> => {
    const id = await start();
    await save(id, { ...NEEDED, ...OWNER }).expect(204);
    await post(`my-listings/${id}/send`, broker).expect(200);
    await post(`admin/listings/${id}/approve`, admin).expect((r) => expect(r.status).toBeLessThan(300));
    return id;
  };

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
    [broker, buyer] = [await make(), await make('CUSTOMER', 'Kiran Joshi')];
  });
  afterAll(async () => {
    await db.query('DELETE FROM helper_links WHERE owner_id IN (SELECT id FROM users WHERE city = $1)', [cityName]);
    await db.query('DELETE FROM agreements WHERE listing_id IN (SELECT id FROM listings WHERE city_id = $1)', [city]);
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = $1', [city]);
    await db.end();
    await app.close();
  });

  it('first of all whose it is; an owner needs a name, the number may be left out; both stand encrypted', async () => {
    const id = await start();
    expect(await one(id)).toMatchObject({ step: 'owner', byBroker: true, whose: null, ownerName: null, ownerPhone: null, city: { en: cityName } });
    await save(id, NEEDED).expect(204);
    for (const said of [{}, { whose: 'OWNER' }]) {
      await save(id, said).expect(204);
      expect((await one(id)).complete).toBe(false);
      expect((await post(`my-listings/${id}/send`, broker).expect(409)).body.code).toBe('LISTING_NOT_COMPLETE');
    }
    await save(id, { ownerName: `  ${OWNER.ownerName} ` }).expect(204);
    expect((await one(id)).complete).toBe(true);
    await save(id, { ownerPhone: OWNER.ownerPhone, step: 'place' }).expect(204);
    expect(await one(id)).toMatchObject({ ...OWNER, step: 'place' });
    const row = await kept(id);
    expect([row.name_encrypted, row.phone_encrypted].every((v) => v.startsWith('v1.'))).toBe(true);
    for (const wrong of [{ whose: 'HIS' }, { ownerPhone: '12345' }, { ownerPhone: '+919876501234' }, { ownerName: 'x'.repeat(81) }]) await save(id, wrong).expect(400);
    // In his list too, but not the number there.
    expect((await get('my-listings', broker).expect(200)).body.items[0]).toMatchObject({ id, whose: 'OWNER', ownerName: OWNER.ownerName });
    // "My own" after all: nothing about somebody else is kept.
    await save(id, { whose: 'MINE' }).expect(204);
    expect(await one(id)).toMatchObject({ whose: 'MINE', ownerName: null, ownerPhone: null, complete: true });
    expect(await kept(id)).toMatchObject({ name_encrypted: null, phone_encrypted: null });
    expect((await post(`my-listings/${id}/send`, broker).expect(200)).body).toEqual({ status: 'WAITING' });
  });

  it('name, number and address of the owner are in no answer to anybody else (V3-9)', async () => {
    const id = await live();
    const other = await make('BROKER', 'Other Broker');
    const enquiry = (await post('enquiries', buyer, { listingId: id, captchaToken: 'x' }).expect((r) => expect(r.status).toBeLessThan(300))).body;
    expect(JSON.stringify(await one(id))).toMatch(SECRET);
    const answers = await Promise.all([
      get(`site/properties/${id}`),
      get(`site/properties?purpose=SELL&cityId=${city}`),
      get('site/home'),
      get(`properties/${id}`, buyer),
      get(`properties?purpose=SELL&cityId=${city}`, buyer),
      get(`enquiries/${enquiry.id}`, buyer),
      get(`enquiries/${enquiry.id}`, broker),
      get('enquiries?side=out', buyer),
    ]);
    for (const { status, body } of answers) {
      expect(status).toBe(200);
      expect(JSON.stringify(body)).not.toMatch(SECRET);
    }
    // Super Admin checks the property and its address, but whose it is stays with the broker until his switch is there (Part 10).
    const checked = [(await get(`admin/listings/${id}`, admin).expect(200)).body, (await get(`admin/listings?q=${encodeURIComponent('Dharmesh')}`, admin).expect(200)).body, (await get(`admin/members/${broker.id}`, admin).expect(200)).body];
    expect(checked[0]).toMatchObject({ id, address: ADDRESS, whose: null, ownerName: null });
    for (const body of checked) expect(JSON.stringify(body)).not.toMatch(/Zaverchand|9876501234/);
    for (const who of [other, buyer]) await get(`my-listings/${id}`, who).expect(404);
    expect(JSON.stringify((await db.query('SELECT * FROM audit_logs WHERE actor_user_id = $1', [broker.id])).rows)).not.toMatch(SECRET);
  });

  it('the database itself gives it to nobody but this broker, not even to Super Admin or the server', async () => {
    const id = await live();
    const [other, staff] = [await make('BROKER'), await make('STAFF')];
    const read = (actor: DbActor) => app.get(DatabaseService).run(actor, (x) => x.listingOwner.count({ where: { listingId: id } }));
    const as = (who: Person, role: 'BROKER' | 'CUSTOMER' | 'STAFF' | 'SUPER_ADMIN') => ({ kind: 'member', userId: who.id, role, market: true }) as DbActor;
    expect(await read(as(broker, 'BROKER'))).toBe(1);
    for (const actor of [as(other, 'BROKER'), as(buyer, 'CUSTOMER'), as(staff, 'STAFF'), as(admin, 'SUPER_ADMIN'), { kind: 'system', reason: 'test' } as DbActor, { kind: 'visitor' } as DbActor]) expect(await read(actor)).toBe(0);
    // Nor can somebody write it for a property that is not his.
    const theirs = await start(other);
    await expect(app.get(DatabaseService).run(as(broker, 'BROKER'), (x) => x.listingOwner.update({ where: { listingId: theirs }, data: { whose: 'MINE' } }))).rejects.toThrow();
  });

  it('a copy keeps the owner; two accounts made one: it goes along; given to a customer: he does not see it', async () => {
    const id = await live();
    const copy = (await post(`my-listings/${id}/copy`, broker).expect(200)).body.id;
    expect(await one(copy)).toMatchObject({ ...OWNER, status: 'DRAFT', complete: true });
    const second = await make('BROKER', 'Dharmesh Vora');
    await post(`admin/members/${second.id}/merge`, admin, { otherId: broker.id, reason: 'The same person' }).expect(204);
    expect(await one(id, second)).toMatchObject(OWNER);
    await post(`admin/listings/${id}/owner`, admin, { memberId: buyer.id, reason: 'It is of this member' }).expect((r) => expect(r.status).toBeLessThan(300));
    expect(await one(id, buyer)).toMatchObject({ byBroker: false, whose: null, ownerName: null, ownerPhone: null });
  });

  it('a customer is not asked whose it is, and cannot say it', async () => {
    const id = await start(buyer);
    await save(id, { ...NEEDED, ...OWNER }, buyer).expect(204);
    expect(await one(id, buyer)).toMatchObject({ byBroker: false, whose: null, ownerName: null, complete: true });
    expect(await kept(id)).toBeUndefined();
  });

  it('the pincode is a question of its own: found by it, shown to nobody; one in the address counts as well', async () => {
    const pin = `4${city.replace(/\D/g, '').padEnd(5, '1').slice(0, 5)}`;
    const found = async (q: string) => (await get(`site/properties?purpose=SELL&q=${q}`).expect(200)).body.items.map((l: { id: string }) => l.id);
    const id = await live();
    expect((await one(id)).pincode).toBeNull();
    await post(`my-listings/${id}/reopen`, broker).expect(204);
    for (const wrong of ['012345', '36200', '3620011']) await save(id, { pincode: wrong }).expect(400);
    await save(id, { pincode: pin }).expect(204);
    // Another address without a pincode takes nothing away; one with a pincode says a new one.
    await save(id, { address: ADDRESS }).expect(204);
    expect((await one(id)).pincode).toBe(pin);
    await post(`my-listings/${id}/send`, broker).expect(200);
    await post(`admin/listings/${id}/approve`, admin);
    expect(await found(pin)).toEqual([id]);
    expect(JSON.stringify((await get(`site/properties/${id}`).expect(200)).body)).not.toContain(pin);
    await post(`my-listings/${id}/reopen`, broker).expect(204);
    await save(id, { address: `${ADDRESS}, Junagadh 362 001` }).expect(204);
    expect((await one(id)).pincode).toBe('362001');
    await save(id, { pincode: null }).expect(204);
    expect((await one(id)).pincode).toBeNull();
  });

  it('a broker writes a property for a customer who sent him the link: it is never his own (V4-2)', async () => {
    const { code } = (await post('helping', buyer).expect(201)).body;
    expect((await get(`helping/${code}`, broker).expect(200)).body).toMatchObject({ owner: 'Kiran Joshi', state: 'OPEN' });
    const { id } = (await post(`helping/${code}/start`, broker, { purpose: 'SELL', typeId: FLAT }).expect(201)).body;
    expect(await one(id)).toMatchObject({ step: 'place', byBroker: false, helping: { name: 'Kiran Joshi' } });
    await save(id, NEEDED).expect(204);
    expect((await post(`my-listings/${id}/send`, broker).expect(409)).body.code).toBe('LISTING_FOR_OWNER');
    const agreement = (await post(`my-listings/${id}/to-owner`, broker, { ticks: TICKS }).expect(201)).body.id;
    await post(`agreements/${agreement}/accept`, buyer, { no: 1, ticks: TICKS }).expect(200);
    expect((await one(id, buyer)).status).toBe('WAITING');
    await get(`my-listings/${id}`, broker).expect(404);
  });
});
