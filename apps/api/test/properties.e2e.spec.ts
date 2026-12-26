import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AuthMember } from '../src/auth/auth.service.js';
import { createApp } from '../src/bootstrap.js';
import { encryptText } from '../src/common/crypto.js';
import { DatabaseService } from '../src/database/database.service.js';
import { PropertiesService } from '../src/listings/properties.service.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const FLAT = '01992000-0000-7000-8000-000000000101';
const HOUSE = '01992000-0000-7000-8000-000000000102';

// Finding a property (P5 Kharidna, Rent; V3-3, V3-6, V3-7; Phase 3.6): only what is open is found, and nothing private leaves the server.
describe('Finding a property (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let owner: Person;
  let buyer: Person;
  let admin: Person;
  /** A city of this file alone, so other tests never add to what is found here. */
  const city = randomUUID();
  const area = randomUUID();

  const get = (path: string, who: Person = buyer) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) =>
    request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = (role = 'CUSTOMER', status = 'ACTIVE') => memberWithSessions(db, secret, { role, status });
  const put = async (more: Record<string, unknown> = {}, who: Person = owner): Promise<string> => {
    const id = randomUUID();
    const row: Record<string, unknown> = {
      id, owner_id: who.id, purpose: 'SELL', status: 'LIVE', type_id: FLAT, city_id: city, area_text: 'Zanzarda Road', size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, floor: 2, floors: 4, possession: 'READY',
      address_encrypted: encryptText(secret, 'listing-address', 'Block 7, Shanti Flats'), lat: 21.523456, lng: 70.457891, sent_at: new Date(), approved_at: new Date(), live_until: new Date(Date.now() + 50 * 86_400_000), confirmed_at: new Date(), updated_at: new Date(), ...more,
    };
    const keys = Object.keys(row);
    await db.query(`INSERT INTO listings (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
    return id;
  };
  const file = async (listing: string, kind: string, position = 0) => {
    const id = randomUUID();
    await db.query(`INSERT INTO listing_files (id, listing_id, owner_id, kind, position, name, bytes) VALUES ($1, $2, $3, $4, $5, 'Index-2 Ramesh.pdf', 1000)`, [id, listing, owner.id, kind, position]);
    return id;
  };
  const find = async (query = '', who = buyer) => (await get(`properties?purpose=SELL&cityId=${city}${query}`, who).expect(200)).body as { items: { id: string }[]; total: number };
  const ids = async (query = '', who = buyer) => (await find(query, who)).items.map((l) => l.id);
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000);

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    [owner, buyer, admin] = [await make(), await make(), await make('SUPER_ADMIN')];
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, `Testpur ${city.slice(0, 6)}`]);
    await db.query(`INSERT INTO list_entries (id, kind, parent_id, name_en, name_hi, updated_at) VALUES ($1, 'AREA', $2, 'Moti Baug', 'मोती बाग', now())`, [area, city]);
  });
  afterAll(async () => {
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id IN ($1, $2)', [area, city]);
    await db.end();
    await app.close();
  });
  const clean = () => db.query('DELETE FROM listings WHERE city_id = $1', [city]);

  it('only what is open is found; its page opens 30 days after it is sold, with others like it', async () => {
    await clean();
    const open = await put();
    const other = await put({ price: 5_000_000 });
    const far = await put({ price: 9_000_000 });
    const sold = await put({ status: 'SOLD', sold_at: ago(3) });
    const old = await put({ status: 'SOLD', sold_at: ago(31) });
    const never = { approved_at: null, live_until: null, confirmed_at: null };
    const shut = [
      await put({ status: 'DRAFT', ...never }), await put({ status: 'WAITING', ...never }), await put({ status: 'REJECTED', reject_reason: 'No photos', ...never }), await put({ confirmed_at: ago(19) }),
      await put({ live_until: ago(1) }), await put({ deleted_at: new Date() }), old,
    ];
    expect((await ids()).sort()).toEqual([open, other, far].sort());
    for (const id of shut) await get(`properties/${id}`).expect(404);
    const page = (await get(`properties/${sold}`).expect(200)).body;
    expect(page).toMatchObject({ sold: true, mine: false, saved: false });
    expect(page.like.map((l: { id: string }) => l.id)).toEqual([open, other, far]);
    // Other kinds, and rent, are something else.
    const house = await put({ type_id: HOUSE });
    const rent = await put({ purpose: 'RENT', price: 12_000 });
    expect((await get(`properties/${sold}`).expect(200)).body.like.map((l: { id: string }) => l.id)).not.toContain(house);
    expect((await get(`properties?purpose=RENT&cityId=${city}`).expect(200)).body.items.map((l: { id: string }) => l.id)).toEqual([rent]);
  });

  it('never the owner, the full address, the survey number, the exact pin or the papers', async () => {
    await clean();
    const id = await put({ survey_encrypted: encryptText(secret, 'listing-survey', '112/3') });
    const [photo, video, pdf] = [await file(id, 'PHOTO'), await file(id, 'VIDEO'), await file(id, 'PDF')];
    const page = (await get(`properties/${id}`).expect(200)).body;
    expect(page.near).toEqual({ lat: 21.525, lng: 70.46, metres: 500 });
    expect(page.files.map((f: { id: string }) => f.id).sort()).toEqual([photo, video].sort());
    for (const answer of [page, await find()]) {
      const text = JSON.stringify(answer);
      for (const secretWord of [owner.id, 'Shanti', '112/3', '21.523', '70.457', pdf, 'Ramesh', 'address', 'survey', '"pin"', 'ownerId', 'liveUntil', 'sentAt', 'rejectReason', 'leftTimes', 'approvedLook']) expect(text).not.toContain(secretWord);
    }
    // The database itself: without "I look for a property" nobody reads the row of another member, with it no paper.
    const database = app.get(DatabaseService);
    const actor = { kind: 'member', userId: buyer.id, role: 'CUSTOMER' } as const;
    expect(await database.run(actor, (d) => d.listing.count({ where: { id } }))).toBe(0);
    expect(await database.run(actor, (d) => d.listingFile.count({ where: { listingId: id } }))).toBe(0);
    expect(await database.run({ ...actor, market: true }, (d) => d.listingFile.count({ where: { listingId: id } }))).toBe(2);
    expect((await database.run({ ...actor, market: true }, (d) => d.listing.updateMany({ where: { id }, data: { price: 1 } }))).count).toBe(0);
  });

  // Owner rule 26/12/2026: card and page in the panel are the same as on the website.
  it('as on the website: who listed it only as a role, and the old prices once it changed', async () => {
    await clean();
    const id = await put();
    const like = await put({ price: 4_600_000 });
    await post(`properties/${id}/save`, buyer, { on: true }).expect(204);
    await post(`properties/${id}/seen`, buyer).expect(204);
    expect((await get(`properties/${id}`).expect(200)).body).toMatchObject({ by: 'CUSTOMER', prices: [], like: [{ id: like, by: 'CUSTOMER' }] });
    for (const path of [`properties?purpose=SELL&cityId=${city}&max=4550000`, 'properties/saved', 'properties/seen']) expect((await get(path).expect(200)).body.items[0]).toMatchObject({ id, by: 'CUSTOMER' });
    await db.query('UPDATE listings SET price = 4400000 WHERE id = $1', [id]);
    expect((await get(`properties/${id}`).expect(200)).body.prices.map((p: { price: number }) => p.price)).toEqual([4_500_000, 4_400_000]);
  });

  it('filters: words, area, kind, budget and the others', async () => {
    await clean();
    const a = await put({ area_id: area, area_text: null, price: 2_000_000, bhk: 1 });
    // The same area, written by the owner himself.
    const b = await put({ area_text: 'moti baug', price: 3_000_000, bhk: 5, possession: 'BUILDING' });
    const c = await put({ type_id: HOUSE, price: 4_000_000 });
    expect((await ids(`&areaId=${area}`)).sort()).toEqual([a, b].sort());
    expect((await ids('&q=moti')).sort()).toEqual([a, b].sort());
    expect(await ids(`&q=${encodeURIComponent('मोती')}`)).toEqual([a]);
    expect(await ids('&q=zanz')).toEqual([c]);
    expect(await ids('&q=%25')).toEqual([]);
    expect(await ids(`&typeId=${HOUSE}`)).toEqual([c]);
    expect(await ids('&min=2500000&max=3500000')).toEqual([b]);
    expect(await ids('&bhk=1')).toEqual([a]);
    expect(await ids('&bhk=4')).toEqual([b]);
    expect(await ids('&possession=BUILDING')).toEqual([b]);
    const [family, bachelor] = [await put({ purpose: 'RENT', price: 9000, tenants: ['FAMILY'], furnishing: 'SEMI' }), await put({ purpose: 'RENT', price: 8000, tenants: ['FAMILY', 'BACHELOR'], furnishing: 'FURNISHED' })];
    const rent = async (q: string) => (await get(`properties?purpose=RENT&cityId=${city}${q}`).expect(200)).body.items.map((l: { id: string }) => l.id).sort();
    expect(await rent('&tenant=BACHELOR')).toEqual([bachelor]);
    expect(await rent('&tenant=FAMILY')).toEqual([family, bachelor].sort());
    expect(await rent('&furnishing=SEMI')).toEqual([family]);
    for (const wrong of ['&bhk=7', '&sort=OLD', '&min=0', '&typeId=1', '&owner=1', '&limit=100', '&limit=7']) await get(`properties?purpose=SELL${wrong}`).expect(400);
    await get('properties').expect(400);
  });

  it('orders and pages: every property once, forwards and backwards', async () => {
    await clean();
    const all: string[] = [];
    // Pairs with the same price and the same moment: the order stays certain.
    for (let i = 0; i < 23; i++) all.push(await put({ price: 1_000_000 + Math.floor(i / 2) * 100_000, approved_at: ago(30 - Math.floor(i / 2)) }));
    for (const sort of ['NEW', 'CHEAP', 'DEAR']) {
      const first = await find(`&sort=${sort}&limit=10`);
      expect(first.total).toBe(23);
      const second = await find(`&sort=${sort}&limit=10&cursor=${first.items.at(-1)?.id}`);
      const end = await find(`&sort=${sort}&limit=10&end=1`);
      const list = [...first.items, ...second.items, ...end.items].map((l) => l.id);
      expect([...list].sort()).toEqual([...all].sort());
      const prices = [...first.items, ...second.items, ...end.items].map((l) => (l as unknown as { price: number }).price);
      expect(prices).toEqual([...prices].sort((x, y) => (sort === 'CHEAP' ? x - y : y - x)));
      expect(await ids(`&sort=${sort}&limit=10&cursor=${second.items[0]?.id}&back=1`)).toEqual(first.items.map((l) => l.id));
      expect(await ids(`&sort=${sort}&limit=10&cursor=${first.items.at(-1)?.id}&skip=1`)).toEqual(end.items.map((l) => l.id));
    }
    // The one the page stood at is gone meanwhile: the first ones, not an empty page.
    const first = await find('&limit=10');
    await db.query(`UPDATE listings SET deleted_at = now() WHERE id = $1`, [first.items.at(-1)?.id]);
    expect((await ids(`&limit=10&cursor=${first.items.at(-1)?.id}`)).length).toBe(10);
  });

  it('saved and looked at: the newest first, only the own ones; sold ones stay 30 days', async () => {
    await clean();
    const [a, b] = [await put(), await put()];
    const own = async (which: string, who = buyer) => (await get(`properties/${which}`, who).expect(200)).body.items.map((l: { id: string }) => l.id);
    for (const id of [a, b]) await post(`properties/${id}/save`, buyer, { on: true }).expect(204);
    await post(`properties/${a}/save`, buyer, { on: true }).expect(204);
    expect(await own('saved')).toEqual([b, a]);
    expect(await own('saved', owner)).toEqual([]);
    expect((await find()).items.every((l) => (l as unknown as { saved: boolean }).saved)).toBe(true);
    expect((await find('', owner)).items.every((l) => !(l as unknown as { saved: boolean }).saved && (l as unknown as { mine: boolean }).mine)).toBe(true);
    await post(`properties/${b}/save`, buyer, { on: false }).expect(204);
    expect(await own('saved')).toEqual([a]);

    for (const id of [a, b, a]) await post(`properties/${id}/seen`, buyer).expect(204);
    expect(await own('seen')).toEqual([a, b]);
    // One's own property is nothing one looked for.
    await post(`properties/${a}/seen`, owner).expect(204);
    expect(await own('seen', owner)).toEqual([]);

    await post(`my-listings/${a}/sold`, owner).expect(204);
    expect(await ids()).toEqual([b]);
    expect((await get('properties/saved').expect(200)).body).toMatchObject({ total: 1, items: [{ id: a, sold: true }] });
    await db.query(`UPDATE listings SET sold_at = now() - interval '31 days' WHERE id = $1`, [a]);
    expect((await get('properties/saved').expect(200)).body).toMatchObject({ total: 0, items: [] });
    await post(`properties/${a}/save`, buyer, { on: true }).expect(404);
  });

  it('two accounts of one person merged: what was saved goes along, nothing twice', async () => {
    await clean();
    const [stays, goes] = [await make(), await make()];
    const [a, b] = [await put(), await put()];
    await post(`properties/${a}/save`, stays, { on: true }).expect(204);
    for (const id of [a, b]) await post(`properties/${id}/save`, goes, { on: true }).expect(204);
    await post(`admin/members/${stays.id}/merge`, admin, { otherId: goes.id, reason: 'Same person' }).expect(204);
    expect((await get('properties/saved', stays).expect(200)).body.items.map((l: { id: string }) => l.id)).toEqual([b, a]);
  });

  it('an owner whose account is not open is not found; open again, his properties are back', async () => {
    await clean();
    const gone = await make();
    const id = await put({}, gone);
    await post(`properties/${id}/save`, buyer, { on: true }).expect(204);
    expect(await ids()).toEqual([id]);
    await post(`admin/members/${gone.id}/block`, admin, { reason: 'Wrong papers' }).expect(204);
    expect(await ids()).toEqual([]);
    await get(`properties/${id}`).expect(404);
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [gone.id]);
    expect(await ids()).toEqual([id]);
    // What was approved is still the same for the database.
    expect((await db.query('SELECT owner_away FROM listings WHERE id = $1', [id])).rows).toEqual([{ owner_away: false }]);
  });

  it('who leaves "still available?" without an answer again and again stands lower, until he answers in time (V3-7)', async () => {
    await clean();
    const lazy = await make();
    const other = await put({ approved_at: ago(10) });
    const mine = [await put({ confirmed_at: ago(19) }, lazy), await put({ confirmed_at: ago(20) }, lazy), await put({ confirmed_at: ago(21) }, lazy)];
    expect(await ids()).toEqual([other]);
    // One answered late, two still without an answer: three times.
    await post(`my-listings/${mine[0]}/available`, lazy).expect(204);
    expect(await ids()).toEqual([other, mine[0]]);
    // Who asks for the cheapest gets the cheapest.
    await db.query('UPDATE listings SET price = 100000 WHERE id = $1', [mine[0]]);
    expect((await ids('&sort=CHEAP'))[0]).toBe(mine[0]);
    await db.query('UPDATE listings SET deleted_at = now() WHERE id = $1', [mine[1]]);
    await post(`my-listings/${mine[0]}/available`, lazy).expect(204);
    expect(await ids()).toEqual([mine[0], other]);
  });

  it('only customers, only with an open account; test and real properties never meet', async () => {
    await clean();
    const id = await put();
    for (const role of ['BROKER', 'STAFF', 'SUPER_ADMIN']) await get('properties?purpose=SELL', await make(role)).expect(403);
    await request(app.getHttpServer()).get('/api/v1/properties?purpose=SELL').expect(401);
    const tester = (await db.query(`SELECT id FROM users WHERE is_test AND role = 'CUSTOMER'`)).rows[0].id as string;
    const tests = await put({ owner_id: tester });
    const as = (userId: string) => ({ userId, role: 'CUSTOMER', status: 'ACTIVE' }) as AuthMember;
    const service = app.get(PropertiesService);
    const found = async (userId: string) => (await service.find(as(userId), { purpose: 'SELL', cityId: city }, {})).items.map((l) => l.id);
    expect(await found(buyer.id)).toEqual([id]);
    expect(await found(tester)).toEqual([tests]);
    await get(`properties/${tests}`).expect(404);
    await expect(service.one(as(tester), id)).rejects.toThrow();
  });

  it('near me: nearest first, only inside the circle, page by page; the distance is to the square, never to the pin (Phase 3.10)', async () => {
    await clean();
    const at = (lat: number, lng: number, more = {}) => put({ lat, lng, ...more });
    const [far, close, middle] = [await at(21.6, 70.4579), await at(21.5231, 70.4582), await at(21.545, 70.4579)];
    await at(21.9, 70.4579);
    await at(0, 0, { lat: null, lng: null });
    const near = (km: number, more = '') => find(`&lat=21.522&lng=70.458&km=${km}&sort=NEAR${more}`) as Promise<{ items: { id: string; away: number }[]; total: number }>;
    expect((await near(10)).items.map((l) => [l.id, l.away])).toEqual([[close, 0.4], [middle, 2.6], [far, 8.7]]);
    expect((await near(5)).items.map((l) => l.id)).toEqual([close, middle]);
    expect((await near(2)).total).toBe(1);
    for (const l of (await find()).items) expect(l).not.toHaveProperty('away');
    // Two pins in one square look the same from everywhere.
    const twin = await at(21.5249, 70.4599);
    const same = (await near(2)).items;
    expect(same.map((l) => l.id).sort()).toEqual([close, twin].sort());
    expect(new Set(same.map((l) => l.away)).size).toBe(1);
    // Page by page, there and back.
    const all: string[] = [];
    for (let i = 0; i < 24; i++) await at(21.522 + i / 1000, 70.458);
    let page = (await get(`properties?purpose=SELL&cityId=${city}&lat=21.522&lng=70.458&km=25&sort=NEAR&limit=10`).expect(200)).body;
    const first = page.items.map((l: { id: string }) => l.id);
    all.push(...first);
    while (page.nextCursor) {
      page = (await get(`properties?purpose=SELL&cityId=${city}&lat=21.522&lng=70.458&km=25&sort=NEAR&limit=10&cursor=${page.nextCursor}`).expect(200)).body;
      all.push(...page.items.map((l: { id: string }) => l.id));
    }
    expect(all).toHaveLength(28);
    expect(new Set(all).size).toBe(28);
    for (const wrong of ['&lat=21.5', '&lat=21.5&lng=70.4', '&lat=21.5&lng=70.4&km=3', '&lat=21.52221&lng=70.4&km=5', '&lat=x&lng=70.4&km=5', '&lat=1&lng=70.4&km=5']) await get(`properties?purpose=SELL${wrong}`).expect(400);
    // Without a place "nearest" is the normal order.
    expect((await find('&sort=NEAR')).total).toBe(30);
  });

  it('a page of 50 asks the database as often as a page of 10 (no N+1)', async () => {
    await clean();
    for (let i = 0; i < 30; i++) await file(await put(), 'PHOTO');
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async (limit: number) => {
      const before = spy.mock.calls.length;
      expect((await find(`&limit=${limit}`)).items.length).toBe(Math.min(limit, 30));
      return spy.mock.calls.length - before;
    };
    await count(10);
    const ten = await count(10);
    expect(ten).toBeGreaterThan(3);
    expect(await count(50)).toBe(ten);
    spy.mockRestore();
  });
});
