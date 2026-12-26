import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { DatabaseService } from '../src/database/database.service.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const FLAT = '01992000-0000-7000-8000-000000000101';
const DAY = 24 * 3_600_000;
/** All that somebody without a login gets of a broker. A new field is added here on purpose, or this file fails. */
const CARD = ['areas', 'city', 'id', 'name', 'office', 'photo', 'sold', 'years'];

// What everybody sees of a broker (P4 Profile, V3-6 "Itni property biki", V4-8 "city + area"); Phase 5.1.
describe('Broker profile (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let broker: Person;
  let phone: string;
  const storage = new FakeStorage();
  const [city, area, area2, hidden, far, farArea] = Array.from({ length: 6 }, () => randomUUID()) as [string, string, string, string, string, string];
  const cityName = `Dalalpur ${city.slice(0, 6)}`;

  const get = (path: string, who?: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (role = 'BROKER', name = 'Bharat Mehta', more: Record<string, unknown> = {}) => {
    const who = await memberWithSessions(db, secret, { role, name });
    phone = `9825${String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0')}`;
    const set = { phone_encrypted: encryptText(secret, 'phone', phone), phone_hash: keyedHash(secret, 'phone', `${phone}${who.id}`), city: cityName, ...more };
    await db.query(`UPDATE users SET ${Object.keys(set).map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`, [who.id, ...Object.values(set)]);
    return who;
  };
  const FULL = { office: 'Mehta Estate', address: 'Zanzarda Road, first floor', years: 12, areaIds: [area] };
  const save = (who: Person, body: object = {}) => post('broker/profile', who, { ...FULL, ...body });
  const mine = async (who = broker) => (await get('broker/profile', who).expect(200)).body;
  const onSite = async (id: string) => (await get(`site/brokers/${id}`)).status;
  /** Every page of the Directory. */
  const directory = async (): Promise<{ id: string }[]> => {
    const all: { id: string }[] = [];
    for (let cursor: string | null = ''; cursor !== null; ) {
      const { body }: { body: { items: { id: string }[]; nextCursor: string | null } } = await get(`site/brokers${cursor && `?cursor=${cursor}`}`).expect(200);
      all.push(...body.items);
      cursor = body.nextCursor;
    }
    return all;
  };
  const put = async (owner: Person, more: Record<string, unknown> = {}): Promise<string> => {
    const row = {
      id: randomUUID(), owner_id: owner.id, purpose: 'SELL', status: 'LIVE', type_id: FLAT, city_id: city, area_id: area, size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, address_encrypted: encryptText(secret, 'listing-address', 'B-402, Shanti Flats'),
      sent_at: new Date(Date.now() - 5 * DAY), approved_at: new Date(), live_until: new Date(Date.now() + 50 * DAY), confirmed_at: new Date(), updated_at: new Date(), ...more,
    };
    await db.query(`INSERT INTO listings (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
    return row.id;
  };

  beforeAll(async () => {
    const endpoint = await storage.start();
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: endpoint, S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'x' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now()), ($3, 'CITY', $4, now())`, [city, cityName, far, `Dur ${far.slice(0, 6)}`]);
    await db.query(
      `INSERT INTO list_entries (id, kind, parent_id, name_en, hidden_at, updated_at) VALUES ($1, 'AREA', $4, 'Zanzarda Road', NULL, now()), ($2, 'AREA', $4, 'Joshipura', NULL, now()), ($3, 'AREA', $4, 'Old name', now(), now()), ($5, 'AREA', $6, 'Far area', NULL, now())`,
      [area, area2, hidden, city, farArea, far],
    );
  });
  beforeEach(async () => {
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE role = 'BROKER' AND city = $1`, [cityName]);
    broker = await make();
  });
  afterAll(async () => {
    await db.query('DELETE FROM agreements WHERE listing_id IN (SELECT id FROM listings WHERE city_id = $1)', [city]);
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = ANY ($1)', [[area, area2, hidden, farArea]]);
    await db.query('DELETE FROM list_entries WHERE id = ANY ($1)', [[city, far]]);
    await db.end();
    await app.close();
    await storage.stop();
  });

  it('empty at first and not public; saved, everybody sees it: only the listed fields, never number, email or account', async () => {
    const empty = await mine();
    expect(empty).toMatchObject({ publicId: null, name: 'Bharat Mehta', city: cityName, office: null, address: null, years: null, photo: null, areaIds: [], sold: 0 });
    expect(empty.choices.map((c: { en: string }) => c.en)).toEqual(['Joshipura', 'Zanzarda Road']);
    await save(broker).expect(204);
    const own = await mine();
    expect(own).toMatchObject({ office: 'Mehta Estate', years: 12, areaIds: [area] });
    expect(own.publicId).not.toBe(broker.id);

    const line = (await directory()).find((b) => b.id === own.publicId) as object;
    expect(Object.keys(line).sort()).toEqual(CARD);
    expect(line).toMatchObject({ name: 'Bharat Mehta', city: cityName, office: 'Mehta Estate', years: 12, sold: 0, areas: [{ en: 'Zanzarda Road', hi: null, gu: null }] });
    const page = (await get(`site/brokers/${own.publicId}`).expect(200)).body;
    expect(Object.keys(page).sort()).toEqual([...CARD, 'address', 'picture'].sort());
    for (const text of [JSON.stringify(line), JSON.stringify(page)]) for (const no of [phone, broker.id, 'example.com', '@']) expect(text).not.toContain(no);
    // A profile is changed, never a second one.
    await save(broker, { years: 0, address: null, areaIds: [area2] }).expect(204);
    expect(await mine()).toMatchObject({ publicId: own.publicId, years: 0, address: null, areaIds: [area2] });
  });

  it('refuses a number or email in the office or address, wrong years, areas of another city or hidden ones, unknown fields', async () => {
    for (const body of [{ office: 'Call 98250 12345' }, { office: 'a' }, { address: 'mail me at x@y.com' }, { years: 61 }, { years: 1.5 }, { years: '3' }, { areaIds: 'x' }, { userId: broker.id }]) await save(broker, body).expect(400);
    for (const areaIds of [[farArea], [hidden], [city], [randomUUID()]]) expect((await save(broker, { areaIds }).expect(409)).body.code).toBe('LIST_ENTRY_GONE');
    expect((await mine()).publicId).toBeNull();
  });

  it('only a broker has it, and only his own; the database says the same', async () => {
    await save(broker).expect(204);
    await get('broker/profile').expect(401);
    for (const role of ['CUSTOMER', 'BUILDER', 'VENDOR', 'STAFF', 'SUPER_ADMIN']) {
      const who = await make(role);
      await get('broker/profile', who).expect(403);
      await save(who).expect(403);
    }
    const other = await make();
    expect(await mine(other)).toMatchObject({ publicId: null, office: null });
    const database = app.get(DatabaseService);
    const as = (who: Person, role: 'BROKER' | 'CUSTOMER') => ({ kind: 'member', userId: who.id, role }) as const;
    expect(await database.run(as(other, 'BROKER'), (d) => d.brokerProfile.count({ where: { userId: broker.id } }))).toBe(0);
    expect(await database.run({ kind: 'visitor' }, (d) => d.brokerProfile.count())).toBe(0);
    expect((await database.run(as(other, 'BROKER'), (d) => d.brokerProfile.updateMany({ where: { userId: broker.id }, data: { office: 'Stolen' } }))).count).toBe(0);
    await expect(database.run(as(other, 'BROKER'), (d) => d.brokerProfile.create({ data: { userId: broker.id } }))).rejects.toThrow();
    // A customer never gets one, also not by a mistake of ours.
    const customer = await make('CUSTOMER');
    await expect(database.run(as(customer, 'CUSTOMER'), (d) => d.brokerProfile.create({ data: { userId: customer.id } }))).rejects.toThrow();
  });

  it('gone from the website while the account cannot work: suspended, demo over, a fake property proven, closed', async () => {
    await save(broker).expect(204);
    const id = (await mine()).publicId as string;
    expect(await onSite(id)).toBe(200);
    for (const [status, ends] of [['SUSPENDED', null], ['BLOCKED', null], ['CLOSED', null], ['PENDING', null], ['DEMO', new Date(Date.now() - 1000)]] as const) {
      await db.query('UPDATE users SET status = $2, demo_ends_at = $3 WHERE id = $1', [broker.id, status, ends]);
      expect(await onSite(id), status).toBe(404);
      expect((await directory()).map((b) => b.id), status).not.toContain(id);
    }
    await db.query(`UPDATE users SET status = 'DEMO', demo_ends_at = now() + interval '3 days' WHERE id = $1`, [broker.id]);
    expect(await onSite(id)).toBe(200);
    await db.query(`INSERT INTO listing_reports (id, listing_id, from_id, reason) VALUES ($1, $2, $3, 'FAKE')`, [randomUUID(), await put(broker), (await make('CUSTOMER')).id]);
    // Said only, not proven.
    expect(await onSite(id)).toBe(200);
    await db.query(`UPDATE listing_reports SET outcome = 'DOWN', done_at = now() WHERE listing_id IN (SELECT id FROM listings WHERE owner_id = $1)`, [broker.id]);
    expect(await onSite(id)).toBe(404);
  });

  it('the picture: small and square without what was in the file; a new one takes the place of the old; taken away', async () => {
    const picture = await sharp({ create: { width: 900, height: 1400, channels: 3, background: '#7a9a6a' } }).withExif({ IFD0: { Copyright: 'secret place' } }).jpeg().toBuffer();
    const send = (body: Buffer) => request(app.getHttpServer()).post('/api/v1/broker/profile/photo').set('Cookie', broker.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(body);
    const first = (await send(picture).expect(200)).body.photo as string;
    const got = await request(app.getHttpServer()).get(first).buffer(true).expect(200);
    const seen = await sharp(got.body).metadata();
    expect(seen).toMatchObject({ format: 'webp', width: 192, height: 192 });
    expect(seen.exif).toBeUndefined();
    const count = storage.files.size;
    // Only a picture: not public yet, office and years are missing.
    expect((await mine()).publicId).toBeNull();
    await save(broker).expect(204);
    await send(picture).expect(200);
    expect(storage.files.size).toBe(count);
    await request(app.getHttpServer()).get(first).expect(404);
    expect((await get(`site/brokers/${(await mine()).publicId}`).expect(200)).body.picture).toContain('/big?');
    expect((await send(Buffer.from('no picture at all')).expect(422)).body.code).toBe('FILE_NOT_PHOTO');
    await post('broker/profile/photo/remove', broker).expect(204);
    expect((await mine()).photo).toBeNull();
    expect(storage.files.size).toBe(count - 2);
  });

  it('"sold or rented out" counts his own and what an owner had given him then, once each; nobody else\'s', async () => {
    await save(broker).expect(204);
    const owner = await make('CUSTOMER', 'Meena Shah');
    // A name of his own: other tests have a Bharat too, and by name every broker of the platform is found.
    const name = `Bharat ${broker.id.slice(0, 8)}`;
    await db.query('UPDATE users SET full_name = $2 WHERE id = $1', [broker.id, name]);
    const sold = { status: 'SOLD', sold_at: new Date() };
    await put(broker, sold);
    await put(broker, { ...sold, purpose: 'RENT', deposit: 1 });
    await put(broker);
    await put(owner, sold);
    const ticks = { terms: 5, money: 3, lang: 'en' };
    /** An owner's property that is given to him, and sold in the end. */
    const given = async (yes: boolean, endsFirst = false) => {
      const listingId = await put(owner);
      const { pick } = (await get(`brokers?listingId=${listingId}&q=${encodeURIComponent(name)}`, owner).expect(200)).body.items[0];
      const terms = { feeKind: 'PERCENT', fee: 1, days: 90, exclusive: false, words: null };
      const { id } = (await post('agreements', owner, { listingId, pick, terms, ticks }).expect(201)).body;
      if (yes) await post(`agreements/${id}/accept`, broker, { no: 1, ticks }).expect((r) => expect(r.status).toBeLessThan(300));
      if (endsFirst) await post(`agreements/${id}/end`, owner, { reason: 'We sell it ourselves now' }).expect(204);
      await post(`my-listings/${listingId}/sold`, owner).expect(204);
    };
    await given(true);
    await given(true, true);
    await given(false);
    expect((await mine()).sold).toBe(3);
    expect((await get(`site/brokers/${(await mine()).publicId}`).expect(200)).body.sold).toBe(3);
  });

  it('"Sell with a broker": the whole city or only this area; the card shows the profile, never a number', async () => {
    const owner = await make('CUSTOMER', 'Meena Shah');
    const listing = await put(owner);
    const elsewhere = await make('BROKER', 'Other Area');
    const quiet = await make('BROKER', 'No Profile');
    await save(broker).expect(204);
    await save(elsewhere, { areaIds: [area2] }).expect(204);
    const names = async (more: string) => {
      const { body } = await get(`brokers?listingId=${listing}${more}`, owner).expect(200);
      expect(body.area).toMatchObject({ en: 'Zanzarda Road' });
      return body.items as { name: string; office: string | null }[];
    };
    expect((await names('')).map((b) => b.name).sort()).toEqual(['Bharat Mehta', 'No Profile', 'Other Area']);
    const here = await names('&area=1');
    expect(here).toMatchObject([{ name: 'Bharat Mehta', office: 'Mehta Estate', years: 12, sold: 0 }]);
    expect(Object.keys(here[0]!).sort()).toEqual([...CARD.filter((f) => f !== 'id'), 'pick', 'since', 'verified'].sort());
    expect(JSON.stringify(here)).not.toContain(quiet.id);
    // An area that he wrote himself is nobody's: no choice, everybody of the city.
    const written = await put(owner, { area_id: null, area_text: 'Behind the lake' });
    const { body } = await get(`brokers?listingId=${written}&area=1`, owner).expect(200);
    expect(body).toMatchObject({ area: null });
    expect(body.items).toHaveLength(3);
  });

  it('moved to another city: the old areas are no longer shown or chosen', async () => {
    await save(broker).expect(204);
    await db.query('UPDATE users SET city = $2 WHERE id = $1', [broker.id, 'Rajkot']);
    const own = await mine();
    expect(own).toMatchObject({ areaIds: [], choices: [] });
    expect((await get(`site/brokers/${own.publicId}`).expect(200)).body).toMatchObject({ city: 'Rajkot', areas: [] });
  });

  it('test and real never meet: a visitor finds no test broker, the test broker is marked by the database', async () => {
    const tester = '01992900-0000-7000-8000-000000000022';
    const id = randomUUID();
    await db.query('DELETE FROM broker_profiles WHERE user_id = $1', [tester]);
    await db.query(`INSERT INTO broker_profiles (id, user_id, office, since_year) VALUES ($1, $2, 'Test Office Three', 2020)`, [id, tester]);
    expect((await db.query('SELECT is_test FROM broker_profiles WHERE id = $1', [id])).rows).toEqual([{ is_test: true }]);
    expect(await onSite(id)).toBe(404);
    expect((await directory()).map((b) => b.id)).not.toContain(id);
    await db.query('DELETE FROM broker_profiles WHERE id = $1', [id]);
  });

  it('a full page asks the database as often as a page with one broker (no N+1)', async () => {
    await save(broker).expect(204);
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const reads = async () => {
      const before = spy.mock.calls.length;
      await get('site/brokers').expect(200);
      return spy.mock.calls.length - before;
    };
    await reads();
    const one = await reads();
    for (let i = 0; i < 6; i++) await save(await make('BROKER', `Broker ${i}`)).expect(204);
    expect(await reads()).toBe(one);
    spy.mockRestore();
  });

  it('two accounts of one broker: the profile goes along when the one that stays has none', async () => {
    const kept = await make('BROKER', 'Bharat Mehta');
    await save(broker).expect(204);
    const id = (await mine()).publicId;
    const admin = await make('SUPER_ADMIN', 'Aangan');
    await post(`admin/members/${kept.id}/merge`, admin, { otherId: broker.id, reason: 'Same person with two accounts' }).expect((r) => expect(r.status).toBeLessThan(300));
    expect((await mine(kept)).publicId).toBe(id);
  });
});
