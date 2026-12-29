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
/** All that somebody without a login gets of a shop. A new field is added here on purpose, or this file fails. */
const CARD = ['areas', 'categories', 'city', 'id', 'name', 'photo', 'rating', 'verified'];

// The shop of a vendor (P6 Business profile, category and service area) and Directory > Vendors with category and city (Web Profiles); Phase 8.1.
describe('Shop of a vendor (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let vendor: Person;
  let phone: string;
  const storage = new FakeStorage();
  const [city, area, area2, hidden, far, farArea, paint, tiles, old, flat] = Array.from({ length: 10 }, () => randomUUID()) as string[] as [string, string, string, string, string, string, string, string, string, string];
  const cityName = `Dukanpur ${city.slice(0, 6)}`;

  const get = (path: string, who?: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (role = 'VENDOR', town = cityName) => {
    const who = await memberWithSessions(db, secret, { role, name: 'Kiran Soni' });
    phone = `9825${String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0')}`;
    await db.query('UPDATE users SET phone_encrypted = $2, phone_hash = $3, city = $4 WHERE id = $1', [who.id, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', `${phone}${who.id}`), town]);
    return who;
  };
  const FULL = { name: 'Soni Paints', address: 'Zanzarda Road, first floor', opensAt: 570, closesAt: 1200, closedDays: [0], categoryIds: [paint], areaIds: [area] };
  const save = (who: Person, body: object = {}) => post('vendor/shop', who, { ...FULL, ...body });
  const mine = async (who = vendor) => (await get('vendor/shop', who).expect(200)).body;
  const onSite = async (id: string) => (await get(`site/vendors/${id}`)).status;
  /** Every page of the Directory. */
  const directory = async (filter = ''): Promise<{ id: string }[]> => {
    const all: { id: string }[] = [];
    for (let cursor: string | null = ''; cursor !== null; ) {
      const { body }: { body: { items: { id: string }[]; nextCursor: string | null } } = await get(`site/vendors?${filter}${cursor && `&cursor=${cursor}`}`).expect(200);
      all.push(...body.items);
      cursor = body.nextCursor;
    }
    return all;
  };

  beforeAll(async () => {
    const endpoint = await storage.start();
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: endpoint, S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'x' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    await db.query(`INSERT INTO list_entries (id, kind, name_en, name_gu, updated_at) VALUES ($1, 'CITY', $2, $5, now()), ($3, 'CITY', $4, NULL, now())`, [city, cityName, far, `Dur ${far.slice(0, 6)}`, `દુકાનપુર ${city.slice(0, 6)}`]);
    await db.query(
      `INSERT INTO list_entries (id, kind, parent_id, name_en, hidden_at, updated_at) VALUES ($1, 'AREA', $4, 'Zanzarda Road', NULL, now()), ($2, 'AREA', $4, 'Joshipura', NULL, now()), ($3, 'AREA', $4, 'Old name', now(), now()), ($5, 'AREA', $6, 'Far area', NULL, now()),
       ($7, 'VENDOR', NULL, 'Zz paint', NULL, now()), ($8, 'VENDOR', NULL, 'Zz tiles', NULL, now()), ($9, 'VENDOR', NULL, 'Zz old', now(), now()), ($10, 'PROPERTY', NULL, 'Zz flat', NULL, now())`,
      [area, area2, hidden, city, farArea, far, paint, tiles, old, flat],
    );
  });
  beforeEach(async () => {
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE role = 'VENDOR' AND city = $1`, [cityName]);
    vendor = await make();
  });
  afterAll(async () => {
    await db.query('DELETE FROM list_entries WHERE id = ANY ($1)', [[area, area2, hidden, farArea, paint, tiles, old, flat]]);
    await db.query('DELETE FROM list_entries WHERE id = ANY ($1)', [[city, far]]);
    await db.end();
    await app.close();
    await storage.stop();
  });

  it('empty at first and not public; saved, everybody sees it: only the listed fields, never number, email or account', async () => {
    const empty = await mine();
    expect(empty).toMatchObject({ publicId: null, name: null, city: cityName, address: null, opensAt: null, closesAt: null, closedDays: [], photo: null, categoryIds: [], areaIds: [] });
    expect(empty.areas.map((a: { en: string }) => a.en)).toEqual(['Joshipura', 'Zanzarda Road']);
    const kinds = empty.categories.map((c: { id: string }) => c.id);
    expect(kinds).toEqual(expect.arrayContaining([paint, tiles, '01992000-0000-7000-8000-000000000203']));
    expect(kinds).not.toContain(old);
    await save(vendor).expect(204);
    const own = await mine();
    expect(own).toMatchObject({ ...FULL });
    expect(own.publicId).not.toBe(vendor.id);

    const line = (await directory()).find((s) => s.id === own.publicId) as object;
    expect(Object.keys(line).sort()).toEqual(CARD);
    expect(line).toMatchObject({ name: 'Soni Paints', city: cityName, categories: [{ en: 'Zz paint', hi: null, gu: null }], areas: [{ en: 'Zanzarda Road', hi: null, gu: null }] });
    const page = (await get(`site/vendors/${own.publicId}`).expect(200)).body;
    expect(Object.keys(page).sort()).toEqual([...CARD, 'address', 'closedDays', 'closesAt', 'files', 'opensAt', 'picture', 'pin', 'reviews', 'services'].sort());
    expect(page).toMatchObject({ address: FULL.address, opensAt: 570, closesAt: 1200, closedDays: [0] });
    for (const text of [JSON.stringify(line), JSON.stringify(page)]) for (const no of [phone, vendor.id, 'Kiran', 'example.com', '@']) expect(text).not.toContain(no);
    // Changed, never a second one; no areas = the whole city, no hours = nothing about them.
    await save(vendor, { address: null, opensAt: null, closesAt: null, closedDays: [], categoryIds: [tiles, paint], areaIds: [] }).expect(204);
    expect(await mine()).toMatchObject({ publicId: own.publicId, address: null, opensAt: null, areaIds: [], categoryIds: expect.arrayContaining([tiles, paint]) });
  });

  it('refuses a number or email in name or address, wrong hours, no category, other lists, unknown fields', async () => {
    const six = Array.from({ length: 6 }, () => randomUUID());
    for (const body of [{ name: 'Call 98250 12345' }, { name: 'a' }, { address: 'mail me at x@y.com' }, { opensAt: 600, closesAt: 600 }, { opensAt: 610 }, { opensAt: null }, { closesAt: null }, { closesAt: 1470 }, { closedDays: [7] }, { closedDays: [1, 1] }, { closedDays: [0, 1, 2, 3, 4, 5, 6] }, { categoryIds: [] }, { categoryIds: six }, { areaIds: 'x' }, { userId: vendor.id }]) await save(vendor, body).expect(400);
    for (const body of [{ areaIds: [farArea] }, { areaIds: [hidden] }, { areaIds: [city] }, { categoryIds: [old] }, { categoryIds: [flat] }, { categoryIds: [randomUUID()] }]) expect((await save(vendor, body).expect(409)).body.code).toBe('LIST_ENTRY_GONE');
    expect((await mine()).publicId).toBeNull();
  });

  it('only a vendor has it, and only his own; the database says the same', async () => {
    await save(vendor).expect(204);
    await get('vendor/shop').expect(401);
    for (const role of ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'STAFF', 'SUPER_ADMIN']) {
      const who = await make(role);
      await get('vendor/shop', who).expect(403);
      await save(who).expect(403);
    }
    const other = await make();
    expect(await mine(other)).toMatchObject({ publicId: null, name: null });
    const database = app.get(DatabaseService);
    const as = (who: Person, role: 'VENDOR' | 'CUSTOMER') => ({ kind: 'member', userId: who.id, role }) as const;
    expect(await database.run(as(other, 'VENDOR'), (d) => d.vendorShop.count({ where: { userId: vendor.id } }))).toBe(0);
    expect(await database.run({ kind: 'visitor' }, async (d) => (await d.vendorShop.count()) + (await d.vendorCategory.count()) + (await d.vendorArea.count()))).toBe(0);
    expect((await database.run(as(other, 'VENDOR'), (d) => d.vendorShop.updateMany({ where: { userId: vendor.id }, data: { name: 'Stolen' } }))).count).toBe(0);
    await expect(database.run(as(other, 'VENDOR'), (d) => d.vendorShop.create({ data: { userId: vendor.id } }))).rejects.toThrow();
    const customer = await make('CUSTOMER');
    await expect(database.run(as(customer, 'CUSTOMER'), (d) => d.vendorShop.create({ data: { userId: customer.id } }))).rejects.toThrow();
  });

  it('Directory > Vendors: by category and by city, also when his city is typed in another language', async () => {
    const painter = vendor;
    const tiler = await make('VENDOR', `દુકાનપુર ${city.slice(0, 6)}`);
    const away = await make('VENDOR', `Dur ${far.slice(0, 6)}`);
    await save(painter).expect(204);
    await save(tiler, { name: 'Tile House', categoryIds: [tiles], areaIds: [area2] }).expect(204);
    await save(away, { name: 'Far Paints', categoryIds: [paint], areaIds: [] }).expect(204);
    const names = async (filter: string) => ((await directory(filter)) as unknown as { name: string }[]).map((s) => s.name).sort();
    expect(await names(`city=${city}`)).toEqual(['Soni Paints', 'Tile House']);
    expect(await names(`category=${paint}`)).toEqual(['Far Paints', 'Soni Paints']);
    expect(await names(`category=${paint}&city=${city}`)).toEqual(['Soni Paints']);
    expect(await names(`category=${old}`)).toEqual([]);
    expect(await names(`city=${area}`)).toEqual([]);
    await get('site/vendors?category=paint').expect(400);
    const { categories } = (await get('site/vendors').expect(200)).body as { categories: { id: string }[] };
    expect(categories.map((c) => c.id)).toEqual(expect.arrayContaining([paint, tiles]));
    // Super Admin hides the only category of a shop: it is not in the Directory until the vendor chooses another one.
    const id = (await mine(tiler)).publicId;
    await db.query('UPDATE list_entries SET hidden_at = now() WHERE id = $1', [tiles]);
    expect(await onSite(id)).toBe(404);
    expect(await mine(tiler)).toMatchObject({ publicId: null, categoryIds: [] });
    await db.query('UPDATE list_entries SET hidden_at = NULL WHERE id = $1', [tiles]);
    expect(await onSite(id)).toBe(200);
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = ANY ($1)`, [[tiler.id, away.id]]);
  });

  it('gone from the website while the account cannot work: suspended, demo over, closed', async () => {
    await save(vendor).expect(204);
    const id = (await mine()).publicId as string;
    expect(await onSite(id)).toBe(200);
    for (const [status, ends] of [['SUSPENDED', null], ['BLOCKED', null], ['CLOSED', null], ['PENDING', null], ['DEMO', new Date(Date.now() - 1000)]] as const) {
      await db.query('UPDATE users SET status = $2, demo_ends_at = $3 WHERE id = $1', [vendor.id, status, ends]);
      expect(await onSite(id), status).toBe(404);
      expect((await directory()).map((s) => s.id), status).not.toContain(id);
    }
    await db.query(`UPDATE users SET status = 'DEMO', demo_ends_at = now() + interval '3 days' WHERE id = $1`, [vendor.id]);
    expect(await onSite(id)).toBe(200);
  });

  it('the picture: small and square without what was in the file; a new one takes the place of the old; taken away', async () => {
    const picture = await sharp({ create: { width: 900, height: 1400, channels: 3, background: '#7a9a6a' } }).withExif({ IFD0: { Copyright: 'secret place' } }).jpeg().toBuffer();
    const send = (body: Buffer) => request(app.getHttpServer()).post('/api/v1/vendor/shop/photo').set('Cookie', vendor.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(body);
    const first = (await send(picture).expect(200)).body.photo as string;
    const seen = await sharp((await request(app.getHttpServer()).get(first).buffer(true).expect(200)).body).metadata();
    expect(seen).toMatchObject({ format: 'webp', width: 192, height: 192 });
    expect(seen.exif).toBeUndefined();
    const count = storage.files.size;
    expect((await mine()).publicId).toBeNull();
    await save(vendor).expect(204);
    await send(picture).expect(200);
    expect(storage.files.size).toBe(count);
    await request(app.getHttpServer()).get(first).expect(404);
    expect((await get(`site/vendors/${(await mine()).publicId}`).expect(200)).body.picture).toContain('/big?');
    expect((await send(Buffer.from('no picture at all')).expect(422)).body.code).toBe('FILE_NOT_PHOTO');
    await post('vendor/shop/photo/remove', vendor).expect(204);
    expect((await mine()).photo).toBeNull();
    expect(storage.files.size).toBe(count - 2);
  });

  it('moved to another city: the old areas are no longer shown or chosen', async () => {
    await save(vendor).expect(204);
    await db.query('UPDATE users SET city = $2 WHERE id = $1', [vendor.id, 'Rajkot']);
    const own = await mine();
    expect(own).toMatchObject({ areaIds: [] });
    expect((await get(`site/vendors/${own.publicId}`).expect(200)).body).toMatchObject({ city: 'Rajkot', areas: [] });
  });

  it('test and real never meet: a visitor finds no test shop, the test shop is marked by the database', async () => {
    const id = randomUUID();
    const tester = '01992900-0000-7000-8000-000000000053';
    await db.query('DELETE FROM vendor_shops WHERE user_id = $1', [tester]);
    await db.query(`INSERT INTO vendor_shops (id, user_id, name) VALUES ($1, $2, 'Test Shop')`, [id, tester]);
    await db.query('INSERT INTO vendor_categories VALUES ($1, $2)', [id, paint]);
    expect((await db.query('SELECT is_test FROM vendor_shops WHERE id = $1', [id])).rows).toEqual([{ is_test: true }]);
    expect(await onSite(id)).toBe(404);
    expect((await directory()).map((s) => s.id)).not.toContain(id);
    await db.query('DELETE FROM vendor_shops WHERE id = $1', [id]);
  });

  it('a full page asks the database as often as a page with one shop (no N+1)', async () => {
    await save(vendor).expect(204);
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const reads = async () => {
      const before = spy.mock.calls.length;
      await get(`site/vendors?city=${city}`).expect(200);
      return spy.mock.calls.length - before;
    };
    await reads();
    const one = await reads();
    for (let i = 0; i < 6; i++) await save(await make(), { name: `Shop ${i}`, areaIds: i % 2 ? [area] : [] }).expect(204);
    expect(await reads()).toBe(one);
    spy.mockRestore();
  });

  it('two accounts of one vendor: the shop goes along when the one that stays has none', async () => {
    const kept = await make();
    await save(vendor).expect(204);
    const id = (await mine()).publicId;
    const admin = await make('SUPER_ADMIN');
    await post(`admin/members/${kept.id}/merge`, admin, { otherId: vendor.id, reason: 'Same person with two accounts' }).expect((r) => expect(r.status).toBeLessThan(300));
    expect((await mine(kept)).publicId).toBe(id);
  });
});
