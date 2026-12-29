import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { createApp } from '../src/bootstrap.js';
import { encryptText } from '../src/common/crypto.js';
import { DatabaseService } from '../src/database/database.service.js';
import { MessagingService } from '../src/messaging/messaging.service.js';
import { PincodesService } from '../src/listings/pincodes.service.js';
import { MESSAGES_PER_PHONE } from '../src/site/site-messages.service.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
interface Line {
  id: string;
  by: string | null;
}
const FLAT = '01992000-0000-7000-8000-000000000101';
/** The page of one property: the fields of the line and these. */
const PAGE = ['amenities', 'builtUp', 'carpet', 'description', 'facing', 'files', 'floor', 'floors', 'gated', 'hospital', 'lift', 'like', 'maintenance', 'near', 'ownership', 'parking', 'possession', 'power', 'prices', 'road', 'school', 'superBuiltUp', 'truck', 'vastu', 'water', 'zone'];
/** Every field that somebody without a login may get of a property in a list. A new one is added here on purpose, or this file fails. */
const LINE = ['area', 'bhk', 'by', 'city', 'confirmedAt', 'cover', 'deposit', 'form', 'furnishing', 'id', 'negotiating', 'price', 'purpose', 'size', 'sold', 'tenants', 'type', 'typeId', 'unit'];

// The public website (Part 4): what somebody without a login gets, and above all what not.
describe('Public website (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let owner: Person;
  let buyer: Person;
  let admin: Person;
  const city = randomUUID();

  const http = () => request(app.getHttpServer());
  const home = async (cookie = '') => (await http().get('/api/v1/site/home').set('Cookie', cookie).expect(200)).body as { newest: Line[]; types: { id: string }[] };
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000);
  /** Newer than everything another test file may have put up. */
  const soon = (minutes: number) => new Date(Date.now() + 86_400_000 + minutes * 60_000);
  const put = async (more: Record<string, unknown> = {}, ownerId = owner.id): Promise<string> => {
    const id = randomUUID();
    const row: Record<string, unknown> = {
      id, owner_id: ownerId, purpose: 'SELL', status: 'LIVE', type_id: FLAT, city_id: city, area_text: 'Zanzarda Road', size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, floor: 2, floors: 4, possession: 'READY',
      address_encrypted: encryptText(secret, 'listing-address', 'Block 7, Shanti Flats'), survey_encrypted: encryptText(secret, 'listing-survey', '112/3'), lat: 21.523456, lng: 70.457891,
      sent_at: new Date(), approved_at: soon(0), live_until: new Date(Date.now() + 50 * 86_400_000), confirmed_at: new Date(), updated_at: new Date(), ...more,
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

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', RATE_LIMIT_OTP_SEND: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    [owner, buyer, admin] = [await memberWithSessions(db, secret, { role: 'CUSTOMER' }), await memberWithSessions(db, secret, { role: 'CUSTOMER' }), await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' })];
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, `Testpur ${city.slice(0, 6)}`]);
  });
  beforeEach(() => db.query('DELETE FROM listings WHERE city_id = $1', [city]));
  afterAll(async () => {
    vi.restoreAllMocks();
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = $1', [city]);
    await db.end();
    await app.close();
  });

  it('start page: the newest open ones first, at most six; nothing that is not open', async () => {
    const open: string[] = [];
    for (let i = 0; i < 7; i++) open.push(await put({ approved_at: soon(i), purpose: i % 2 ? 'RENT' : 'SELL', price: 9000 + i }));
    const shut = [
      await put({ status: 'WAITING', approved_at: null, live_until: null, confirmed_at: null }),
      await put({ approved_at: soon(90), confirmed_at: ago(19) }),
      await put({ approved_at: soon(91), live_until: ago(1) }),
      await put({ approved_at: soon(92), deleted_at: new Date() }),
      await put({ approved_at: soon(93), status: 'SOLD', sold_at: ago(1) }),
    ];
    const { newest, types } = await home();
    expect(newest.map((l) => l.id)).toEqual([...open].reverse().slice(0, 6));
    for (const id of shut) expect(newest.map((l) => l.id)).not.toContain(id);
    expect(types.map((t) => t.id)).toContain(FLAT);
    // An owner whose account is closed: his properties are gone from the website at once.
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [owner.id]);
    expect((await home()).newest.map((l) => l.id)).not.toContain(open[6]);
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [owner.id]);
    expect((await home()).newest[0]?.id).toBe(open[6]);
  });

  it('only the allowed fields: never the owner, a number, the address, the survey number, the pin or the papers', async () => {
    const id = await put();
    const [photo, pdf] = [await file(id, 'PHOTO'), await file(id, 'PDF')];
    const answer = await home();
    const line = answer.newest.find((l) => l.id === id) as Line & { cover: string };
    expect(Object.keys(line).sort()).toEqual(LINE);
    expect(line.by).toBe('CUSTOMER');
    expect(line.cover).toContain(photo);
    const text = JSON.stringify(answer);
    for (const word of [owner.id, 'Ramesh', '@example.com', 'Shanti', '112/3', '21.52', '70.45', pdf, 'ownerId', 'address', 'survey', '"lat"', 'phone', 'email']) expect(text, word).not.toContain(word);
  });

  it('the database itself: a visitor reads open properties of real members, their photos and the lists, and nothing else', async () => {
    const id = await put();
    const waiting = await put({ status: 'WAITING', approved_at: null, live_until: null, confirmed_at: null });
    await file(id, 'PHOTO');
    await file(id, 'PDF');
    const database = app.get(DatabaseService);
    const visitor = { kind: 'visitor' } as const;
    expect(await database.run(visitor, (d) => d.listing.count({ where: { id: { in: [id, waiting] } } }))).toBe(1);
    expect(await database.run(visitor, (d) => d.listingFile.findMany({ where: { listingId: id }, select: { kind: true } }))).toEqual([{ kind: 'PHOTO' }]);
    expect((await database.run(visitor, (d) => d.listing.updateMany({ where: { id }, data: { price: 1 } }))).count).toBe(0);
    for (const count of await database.run(visitor, (d) => Promise.all([d.user.count(), d.session.count(), d.enquiry.count(), d.agreement.count(), d.auditLog.count(), d.siteMessage.count(), d.savedListing.count()]))) expect(count).toBe(0);
    // Who is somebody is never a visitor: the mark alone opens nothing.
    expect(await database.run({ kind: 'member', userId: buyer.id, role: 'CUSTOMER' }, (d) => d.listing.count({ where: { id } }))).toBe(0);
  });

  it('test and real properties never meet: only a browser with an open test account sees the test ones', async () => {
    const tester = (await db.query(`SELECT id FROM users WHERE is_test AND role = 'CUSTOMER' ORDER BY id LIMIT 1`)).rows[0].id as string;
    const [real, test] = [await put(), await put({ approved_at: soon(5) }, tester)];
    const seen = async (cookie = '') => (await home(cookie)).newest.map((l) => l.id);
    for (const cookie of ['', buyer.cookies[0], admin.cookies[0], `${buyer.cookies[0]}; aangan_test=${'x'.repeat(40)}`]) {
      const ids = await seen(cookie);
      expect(ids).toContain(real);
      expect(ids).not.toContain(test);
    }
    const opened = await http().post('/api/v1/admin/test-panel/open').set('Cookie', admin.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send({ id: tester }).expect(204);
    const cookie = `${admin.cookies[0]}; ${String((opened.headers['set-cookie'] as unknown as string[])[0]).split(';')[0]}`;
    expect(cookie).toContain('aangan_test=');
    const answer = await http().get('/api/v1/site/home').set('Cookie', cookie).expect(200);
    expect(answer.headers['cache-control']).toBe('private, no-store');
    const ids = (answer.body.newest as Line[]).map((l) => l.id);
    expect(ids).toContain(test);
    expect(ids).not.toContain(real);
    // The test cookie without the login of the Super Admin is worth nothing.
    expect(await seen(cookie.split('; ')[1])).not.toContain(test);
  });

  it('six properties ask the database as often as one (no N+1)', async () => {
    await put();
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async () => {
      const before = spy.mock.calls.length;
      await home();
      return spy.mock.calls.length - before;
    };
    await count();
    const one = await count();
    for (let i = 0; i < 6; i++) await file(await put(), 'PHOTO');
    expect(await count()).toBe(one);
    spy.mockRestore();
  });

  // Phase 4.2
  const find = async (query: string, cookie = '') => (await http().get(`/api/v1/site/properties?${query}`).set('Cookie', cookie).expect(200)).body as { items: Line[]; total: number; nextCursor: string | null; types: { id: string }[]; city: { en: string } | null; area: unknown };
  const ids = async (query: string) => (await find(`cityId=${city}&${query}`)).items.map((l) => l.id);

  it('search: buy or rent, place, budget, kind, order; only open ones; who does not answer stands lower', async () => {
    const [a, b, c] = [await put({ approved_at: soon(1), price: 3_000_000 }), await put({ approved_at: soon(2), price: 9_000_000, area_text: 'Moti Baug', bhk: 2 }), await put({ approved_at: soon(3), price: 5_000_000, low: true })];
    const rent = await put({ purpose: 'RENT', price: 12_000, deposit: 0 });
    for (const shut of [{ status: 'WAITING', approved_at: null, live_until: null, confirmed_at: null }, { confirmed_at: ago(19) }, { live_until: ago(1) }, { status: 'SOLD', sold_at: ago(1) }, { deleted_at: new Date() }]) await put(shut);
    expect(await ids('purpose=SELL')).toEqual([b, a, c]);
    expect(await ids('purpose=RENT')).toEqual([rent]);
    expect(await ids('purpose=SELL&sort=CHEAP')).toEqual([a, c, b]);
    expect(await ids('purpose=SELL&sort=DEAR')).toEqual([b, c, a]);
    expect(await ids('purpose=SELL&min=4000000&max=6000000')).toEqual([c]);
    expect(await ids('purpose=SELL&q=moti')).toEqual([b]);
    expect(await ids('purpose=SELL&bhk=2')).toEqual([b]);
    expect(await ids(`purpose=SELL&typeId=${FLAT}`)).toHaveLength(3);
    // Every word has to be there, somewhere: the area and the city.
    expect(await ids(`purpose=SELL&q=${encodeURIComponent('Baug, Testpur')}`)).toEqual([b]);
    expect(await ids(`purpose=SELL&q=${encodeURIComponent('Baug Rajkot')}`)).toEqual([]);
    const answer = await find(`cityId=${city}&purpose=SELL`);
    expect(answer).toMatchObject({ total: 3, nextCursor: null, area: null });
    expect(answer.city?.en).toContain('Testpur');
    expect(answer.types.map((t) => t.id)).toContain(FLAT);
  });

  it('search by pincode: out of the sealed address, also of older properties; the answer does not show it', async () => {
    const old = await put({ address_encrypted: encryptText(secret, 'listing-address', 'Block 7, Shanti Flats, 362 001') });
    const other = await put({ address_encrypted: encryptText(secret, 'listing-address', 'Block 8, Shanti Flats') });
    expect(await ids('purpose=SELL&q=362001')).toEqual([]);
    expect(await app.get(PincodesService).fill()).toBeGreaterThanOrEqual(2);
    expect(await app.get(PincodesService).fill()).toBe(0);
    expect(await ids('purpose=SELL&q=362001')).toEqual([old]);
    expect(await ids('purpose=SELL&q=Zanzarda%20362001')).toEqual([old]);
    expect((await db.query('SELECT pincode FROM listings WHERE id = $1', [other])).rows[0].pincode).toBe('');
    expect(JSON.stringify(await find(`cityId=${city}&purpose=SELL&q=362001`))).not.toMatch(/362001|pincode|Shanti/);
  });

  it('always 20 on a page, forward and back; nobody can ask for more; only the allowed fields', async () => {
    const all: string[] = [];
    for (let i = 0; i < 23; i++) all.unshift(await put({ approved_at: soon(i) }));
    const first = await find(`cityId=${city}&purpose=SELL`);
    expect(first.items.map((l) => l.id)).toEqual(all.slice(0, 20));
    expect(first.total).toBe(23);
    const second = await find(`cityId=${city}&purpose=SELL&cursor=${first.nextCursor}`);
    expect(second.items.map((l) => l.id)).toEqual(all.slice(20));
    expect((await find(`cityId=${city}&purpose=SELL&cursor=${second.items[0]?.id}&back=1`)).items.map((l) => l.id)).toEqual(all.slice(0, 20));
    for (const wrong of ['purpose=SELL&limit=100', 'purpose=GIFT', 'purpose=SELL&min=-1', 'purpose=SELL&cityId=1', `purpose=SELL&q=${'x'.repeat(81)}`, 'purpose=SELL&ownerId=1', 'purpose=SELL&lat=21.5']) await http().get(`/api/v1/site/properties?${wrong}`).expect(400);
    for (const line of first.items) expect(Object.keys(line).sort()).toEqual(LINE);
    const text = JSON.stringify(first);
    for (const word of [owner.id, 'Ramesh', 'Shanti', '112/3', '21.52', '70.45', 'address', 'survey', '"lat"', 'phone', 'email', 'pincode']) expect(text, word).not.toContain(word);
  });

  it('near me: the nearest first, by the square of the map and never by the pin', async () => {
    const [near, far] = [await put({ approved_at: soon(1) }), await put({ approved_at: soon(2), lat: 21.56, lng: 70.457891 })];
    await put({ lat: 22.3, lng: 70.8 });
    const answer = await find(`cityId=${city}&purpose=SELL&lat=21.52&lng=70.455&km=10&sort=NEAR`);
    expect(answer.items.map((l) => l.id)).toEqual([near, far]);
    // Without the times: "17:58:21.589Z" is no place on the map.
    expect(JSON.stringify(answer).replace(/T[\d:.]+Z/g, '')).not.toMatch(/21\.5|70\.4/);
  });

  it('cities and areas for the filters: only names that are shown', async () => {
    const area = randomUUID();
    const hidden = randomUUID();
    await db.query(`INSERT INTO list_entries (id, kind, parent_id, name_en, updated_at, hidden_at) VALUES ($1, 'AREA', $3, 'Moti Baug', now(), null), ($2, 'AREA', $3, 'Old name', now(), now())`, [area, hidden, city]);
    const cities = (await http().get('/api/v1/site/places').expect(200)).body as { id: string }[];
    expect(cities.map((c) => c.id)).toContain(city);
    expect((await http().get(`/api/v1/site/places?of=${city}`).expect(200)).body).toEqual([{ id: area, en: 'Moti Baug', hi: null, gu: null }]);
    await db.query('DELETE FROM list_entries WHERE parent_id = $1', [city]);
  });

  it('search: test and real properties never meet, and 20 properties ask the database as often as one', async () => {
    const tester = (await db.query(`SELECT id FROM users WHERE is_test AND role = 'CUSTOMER' ORDER BY id LIMIT 1`)).rows[0].id as string;
    const [real, test] = [await put(), await put({}, tester)];
    for (const cookie of ['', buyer.cookies[0], admin.cookies[0]]) expect((await find(`cityId=${city}&purpose=SELL`, cookie)).items.map((l) => l.id)).toEqual([real]);
    expect(test).not.toBe(real);
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async () => {
      const before = spy.mock.calls.length;
      await ids('purpose=SELL');
      return spy.mock.calls.length - before;
    };
    await count();
    const one = await count();
    for (let i = 0; i < 6; i++) await file(await put(), 'PHOTO');
    expect(await count()).toBe(one);
    spy.mockRestore();
  });

  // Phase 4.3
  it('map view: the same search, each in its circle of about 500 m; never the pin, the address or who the owner is', async () => {
    const [a, b, c] = [await put({ approved_at: soon(3) }), await put({ approved_at: soon(2), lat: 21.523999, lng: 70.456001, price: 3_000_000 }), await put({ approved_at: soon(1), lat: 21.56, area_text: 'Moti Baug' })];
    await put({ lat: null, lng: null });
    await put({ status: 'WAITING', approved_at: null, live_until: null, confirmed_at: null });
    await file(a, 'PDF');
    const tester = (await db.query(`SELECT id FROM users WHERE is_test AND role = 'CUSTOMER' ORDER BY id LIMIT 1`)).rows[0].id as string;
    await put({}, tester);
    const onMap = async (query: string) => (await http().get(`/api/v1/site/map?cityId=${city}&${query}`).expect(200)).body as { placed: number; spots: { lat: number; lng: number; metres: number; items: { id: string }[] }[] };
    const answer = await onMap('purpose=SELL');
    expect(answer.placed).toBe(3);
    // Two neighbours stand at one place: the middle of the square.
    expect(answer.spots.map(({ items, ...at }) => ({ ...at, ids: items.map((l) => l.id) }))).toEqual([{ lat: 21.525, lng: 70.46, metres: 500, ids: [a] }, { lat: 21.525, lng: 70.455, metres: 500, ids: [b] }, { lat: 21.56, lng: 70.46, metres: 500, ids: [c] }]);
    for (const spot of answer.spots) for (const item of spot.items) expect(Object.keys(item).sort()).toEqual(['area', 'bhk', 'city', 'form', 'id', 'price', 'purpose', 'type', 'typeId']);
    const text = JSON.stringify(answer);
    for (const word of [owner.id, 'Ramesh', 'Shanti', '112/3', '21.523', '70.457', '70.456', 'address', 'survey', 'phone', 'email', 'pincode']) expect(text, word).not.toContain(word);
    expect((await onMap('purpose=SELL&max=3500000')).spots.flatMap((s) => s.items.map((l) => l.id))).toEqual([b]);
    expect((await onMap('purpose=SELL&lat=21.52&lng=70.455&km=2')).placed).toBe(2);
    expect(await onMap('purpose=RENT')).toEqual({ placed: 0, spots: [] });
    for (const wrong of ['purpose=SELL&limit=1000', 'purpose=SELL&cursor=1', 'purpose=GIFT']) await http().get(`/api/v1/site/map?${wrong}`).expect(400);
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async () => {
      const before = spy.mock.calls.length;
      await onMap('purpose=SELL');
      return spy.mock.calls.length - before;
    };
    const three = await count();
    for (let i = 0; i < 5; i++) await put({ lat: 21.5 + i / 50 });
    expect(await count()).toBe(three);
    spy.mockRestore();
  });

  it('map view: 200 at most, and it says how many there are; who draws the map is open to everybody', async () => {
    const mark = await put();
    const columns = 'owner_id, purpose, status, type_id, city_id, area_text, size, unit, price, lat, lng, sent_at, live_until, confirmed_at, updated_at';
    await db.query(`INSERT INTO listings (id, approved_at, ${columns}) SELECT gen_random_uuid(), now() + n * interval '1 minute', ${columns} FROM listings, generate_series(1, 200) n WHERE id = $1`, [mark]);
    const answer = (await http().get(`/api/v1/site/map?cityId=${city}&purpose=SELL`).expect(200)).body as { placed: number; spots: { items: unknown[] }[] };
    expect(answer.placed).toBe(201);
    expect(answer.spots.flatMap((s) => s.items)).toHaveLength(200);
    const look = (await http().get('/api/v1/site/map-look').expect(200)).body as Record<string, unknown>;
    expect(look.provider).toBe('free');
    await http().get('/api/v1/site/map-look?provider=google').expect(400);
  });

  // Phase 4.4
  const page = (id: string, cookie = '') => http().get(`/api/v1/site/properties/${id}`).set('Cookie', cookie);

  it('one property: all about it, but only the allowed fields', async () => {
    const id = await put({ description: 'Bright flat.', school: 'School, 500 metres', hospital: 'Hospital, 1 km', amenities: ['WATER'] });
    const [photo, video, pdf] = [await file(id, 'PHOTO'), await file(id, 'VIDEO'), await file(id, 'PDF')];
    const other = await put({ price: 4_600_000 });
    const res = await page(id).expect(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(Object.keys(res.body).sort()).toEqual([...LINE, ...PAGE].sort());
    expect(res.body).toMatchObject({ by: 'CUSTOMER', sold: false, floor: 2, amenities: ['WATER'], near: { lat: 21.525, lng: 70.46, metres: 500 }, description: 'Bright flat.', school: 'School, 500 metres', prices: [] });
    expect(res.body.files.map((f: { id: string; name: string | null }) => [f.id, f.name])).toEqual([[photo, null], [video, null]]);
    expect(res.body.like.map((l: Line) => l.id)).toEqual([other]);
    expect(Object.keys(res.body.like[0]).sort()).toEqual(LINE);
    const text = JSON.stringify(res.body);
    for (const word of [owner.id, 'Ramesh', '@example.com', 'Shanti', '112/3', '21.52345', '70.4578', pdf, 'ownerId', 'address', 'survey', 'phone', 'email', 'broker']) expect(text, word).not.toContain(word);
  });

  it('sold: its page opens for 30 days with others like it; then, and whatever is not open, it is gone', async () => {
    const [sold, like] = [await put({ status: 'SOLD', sold_at: ago(29) }), await put()];
    const { body } = await page(sold).expect(200);
    expect(body.sold).toBe(true);
    expect(body.like.map((l: Line) => l.id)).toEqual([like]);
    const shut = [
      await put({ status: 'SOLD', sold_at: ago(31) }),
      await put({ status: 'WAITING', approved_at: null, live_until: null, confirmed_at: null }),
      await put({ confirmed_at: ago(19) }),
      await put({ live_until: ago(1) }),
      await put({ deleted_at: new Date() }),
      randomUUID(),
    ];
    for (const id of shut) {
      expect((await page(id).expect(404)).body.code).toBe('LISTING_GONE');
      await http().get(`/api/v1/site/properties/${id}/photo`).expect(404);
    }
    await page('1').expect(400);
    // The owner's account is closed: gone at once.
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [owner.id]);
    await page(like).expect(404);
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [owner.id]);
    await page(like).expect(200);
  });

  it('a test property opens only for a browser with an open test account, a real one never there', async () => {
    const tester = (await db.query(`SELECT id FROM users WHERE is_test AND role = 'CUSTOMER' ORDER BY id LIMIT 1`)).rows[0].id as string;
    const [real, test] = [await put(), await put({}, tester)];
    for (const cookie of ['', buyer.cookies[0], admin.cookies[0]]) await page(test, cookie).expect(404);
    const opened = await http().post('/api/v1/admin/test-panel/open').set('Cookie', admin.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send({ id: tester }).expect(204);
    const cookie = `${admin.cookies[0]}; ${String((opened.headers['set-cookie'] as unknown as string[])[0]).split(';')[0]}`;
    await page(test, cookie).expect(200);
    await page(real, cookie).expect(404);
    // Its photo for link previews is for real ones only, whoever asks.
    await file(test, 'PHOTO');
    await http().get(`/api/v1/site/properties/${test}/photo`).set('Cookie', cookie).expect(404);
  });

  it('price history: from the day it went Live, each new price once; nobody but the database writes it', async () => {
    const id = await put();
    const price = (p: number) => db.query('UPDATE listings SET price = $2 WHERE id = $1', [id, p]);
    await price(4_500_000);
    expect((await page(id)).body.prices).toEqual([]);
    await price(4_300_000);
    await db.query('UPDATE listings SET floor = 3 WHERE id = $1', [id]);
    expect((await page(id)).body.prices.map((p: { price: number }) => p.price)).toEqual([4_500_000, 4_300_000]);
    // What it cost while it was written is not told.
    await db.query(`UPDATE listings SET status = 'WAITING', price = 1 WHERE id = $1`, [id]);
    await db.query(`UPDATE listings SET status = 'LIVE', price = 4300000 WHERE id = $1`, [id]);
    expect((await page(id)).body.prices).toHaveLength(2);
    const database = app.get(DatabaseService);
    const visitor = { kind: 'visitor' } as const;
    await expect(database.run(visitor, (d) => d.listingPrice.create({ data: { listingId: id, purpose: 'SELL', price: 1n } }))).rejects.toThrow();
    const draft = await put({ status: 'WAITING', approved_at: null, live_until: null, confirmed_at: null });
    await db.query(`INSERT INTO listing_prices (listing_id, purpose, price) VALUES ($1, 'SELL', 5)`, [draft]);
    expect(await database.run(visitor, (d) => d.listingPrice.count({ where: { listingId: { in: [id, draft] } } }))).toBe(2);
  });

  it('three similar ones ask the database as often as one', async () => {
    const id = await put();
    await put();
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async () => {
      const before = spy.mock.calls.length;
      await page(id).expect(200);
      return spy.mock.calls.length - before;
    };
    await count();
    const one = await count();
    for (let i = 0; i < 3; i++) await file(await put(), 'PHOTO');
    expect(await count()).toBe(one);
    spy.mockRestore();
  });

  it('"Contact us": the message reaches Super Admin; captcha, right answers, 3 a day; it is a ticket, and nothing of it can be read in the database', async () => {
    const phone = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    const body = { name: 'Kiran Vyas', phone, text: 'I want to sell my shop.\nPlease call me <b>today</b>.' };
    const send = (more: object = {}) => http().post('/api/v1/site/message').send({ ...body, ...more });
    const mail = vi.spyOn(app.get(MessagingService), 'sendSiteMessage').mockResolvedValue();
    const captcha = vi.spyOn(app.get(CaptchaService), 'verify').mockResolvedValue({ human: false, reasons: [] });
    await db.query('DELETE FROM site_messages');
    expect((await send().expect(400)).body.code).toBe('CAPTCHA_FAILED');
    expect(mail).not.toHaveBeenCalled();
    captcha.mockResolvedValue({ human: true, reasons: [] });
    for (const wrong of [{ name: '' }, { name: 'x'.repeat(81) }, { phone: '12345' }, { phone: `+91${phone}` }, { text: '  a ' }, { text: 'x'.repeat(1001) }, { to: 'x@example.com' }]) await send(wrong).expect(400);
    await send().expect(204);
    expect(mail).toHaveBeenCalledWith(expect.stringContaining('@'), { name: 'Kiran Vyas', phone: `+91 ${phone}`, text: body.text });
    expect(JSON.stringify((await db.query('SELECT * FROM site_messages')).rows)).not.toContain(phone);
    // The email did not go out: the ticket is there all the same (Phase 9.2).
    mail.mockRejectedValue(new Error('down'));
    await send({ errorCode: 'a1b2c3d4e5' }).expect(204);
    mail.mockResolvedValue();
    const { rows } = await db.query(`SELECT t.*, m.words_encrypted FROM tickets t JOIN ticket_messages m ON m.ticket_id = t.id WHERE t.source = 'WEBSITE' ORDER BY t.id DESC LIMIT 2`);
    expect(rows.map((r) => [r.user_id, r.status, r.is_test, r.error_code])).toEqual([[null, 'NEW', false, 'a1b2c3d4e5'], [null, 'NEW', false, null]]);
    expect(JSON.stringify(rows)).not.toMatch(new RegExp(`${phone}|Vyas|sell my shop`));
    for (let i = 2; i < MESSAGES_PER_PHONE; i++) await send().expect(204);
    expect((await send().expect(429)).body.code).toBe('MESSAGE_DAY_FULL');
    await db.query('DELETE FROM site_messages');
  });

  // Phase 4.6
  it('the pages for Google: only open properties of real members, and of them only the id and the day', async () => {
    const tester = (await db.query(`SELECT id FROM users WHERE is_test AND role = 'CUSTOMER' ORDER BY id LIMIT 1`)).rows[0].id as string;
    const open = await put();
    const shut = [await put({}, tester), await put({ status: 'SOLD', sold_at: ago(1) }), await put({ live_until: ago(1) }), await put({ deleted_at: new Date() }), await put({ status: 'WAITING', approved_at: null, live_until: null, confirmed_at: null })];
    const pages = (await http().get('/api/v1/site/pages').set('Cookie', admin.cookies[0] ?? '').expect(200)).body as { id: string; at: string }[];
    expect(Object.keys(pages.find((p) => p.id === open) ?? {})).toEqual(['id', 'at', 'of']);
    for (const id of shut) expect(pages.map((p) => p.id)).not.toContain(id);
  });

  it('many people at once: an answer waits for a free line to the database, it does not fail (load test, 26/12/2026)', async () => {
    const database = app.get(DatabaseService);
    // More long pieces of work than there are lines: whoever comes now waits longer than 2 seconds.
    const busy = Array.from({ length: 30 }, () => database.run({ kind: 'system', reason: 'test: every line is taken' }, (d) => d.$queryRaw`SELECT 1 FROM pg_sleep(0.7)`));
    await http().get('/api/v1/site/home').expect(200);
    await Promise.all(busy);
  }, 30_000);
});
