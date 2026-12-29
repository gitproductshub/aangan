import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { encryptText } from '../src/common/crypto.js';
import { LiveEvents } from '../src/live/live-events.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const work = (n: number) => `01992000-0000-7000-8000-000000000${n}`;
const [ARCHITECT, INTERIOR, SURVEYOR, ELECTRIC, PAINTER, FURNITURE, PAINT, TILES] = [202, 203, 204, 206, 207, 209, 211, 210].map(work) as [string, string, string, string, string, string, string, string];
const [FLAT, PLOT] = ['01992000-0000-7000-8000-000000000101', '01992000-0000-7000-8000-000000000104'];
const CARD = ['areas', 'categories', 'city', 'id', 'name', 'photo', 'rating', 'verified'];

// "Aapki najdiki service" beside a property and the Home Setup Package (P6, V4-7; Phase 8.6).
describe('Services near a property, Home Setup Package (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let owner: Person;
  let n = 0;
  const [city, area, area2, far] = Array.from({ length: 4 }, () => randomUUID()) as [string, string, string, string];
  const cityName = `Najdik ${city.slice(0, 6)}`;
  const farName = `Dur ${far.slice(0, 6)}`;

  const get = (path: string, who: Person | null = null) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (role: string, name: string, town = cityName, status = 'ACTIVE') => {
    const person = await memberWithSessions(db, secret, { role, name, status });
    const phone = `+9198270${String(++n).padStart(5, '0')}`;
    await db.query('UPDATE users SET phone_encrypted = $2, city = $3 WHERE id = $1', [person.id, encryptText(secret, 'phone', phone), town]);
    return { ...person, phone };
  };
  const shop = async (name: string, categoryIds: string[], { areaIds = [] as string[], town = cityName } = {}) => {
    const who = await make('VENDOR', `Owner of ${name}`, town);
    await post('vendor/shop', who, { name, address: 'Behind the temple', opensAt: null, closesAt: null, closedDays: [], categoryIds, areaIds }).expect(204);
    return { ...who, shop: (await get('vendor/shop', who).expect(200)).body.publicId as string };
  };
  const property = async (typeId = FLAT, areaId: string | null = area, status = 'LIVE') => {
    const id = randomUUID();
    await db.query(
      `INSERT INTO listings (id, owner_id, purpose, status, type_id, city_id, area_id, area_text, size, unit, price, sent_at, approved_at, live_until, confirmed_at, updated_at, sold_at)
       VALUES ($1, $2, 'SELL', $3, $4, $5, $6, 'Ring Road', 950, 'SQFT', 4000000, now(), $7::timestamptz, $7::timestamptz + interval '50 days', $7::timestamptz, now(), CASE WHEN $3 = 'SOLD' THEN now() END)`,
      [id, owner.id, status, typeId, city, areaId, status === 'WAITING' ? null : new Date()],
    );
    return id;
  };
  const near = async (id: string) => (await get(`site/properties/${id}/services`).expect(200)).body as { city: { id: string } | null; items: { name: string }[]; setup: boolean };
  const setup = async () => (await get(`site/home-setup?city=${city}`).expect(200)).body as { city: { id: string }; steps: { kind: string; shops: { id: string; name: string }[] }[] };

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    await db.query(`INSERT INTO list_entries (id, kind, parent_id, name_en, updated_at) VALUES ($1, 'CITY', NULL, $2, now()), ($3, 'CITY', NULL, $4, now())`, [city, cityName, far, farName]);
    await db.query(`INSERT INTO list_entries (id, kind, parent_id, name_en, updated_at) VALUES ($1, 'AREA', $3, 'Zanzarda', now()), ($2, 'AREA', $3, 'Joshipura', now())`, [area, area2, city]);
    owner = await make('CUSTOMER', 'Owner');
  });
  beforeEach(async () => {
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE role = 'VENDOR' AND city = ANY ($1)`, [[cityName, farName]]);
    vi.spyOn(app.get(CaptchaService), 'verify').mockResolvedValue({ human: true, reasons: [] });
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = ANY ($1)', [[area, area2]]);
    await db.query('DELETE FROM list_entries WHERE id = ANY ($1)', [[city, far]]);
    await db.end();
    await app.close();
  });

  it('the same city and area, one of each kind in turn; never another city, another area, a closed account or other work', async () => {
    const home = await property();
    expect(await near(home)).toEqual({ city: { id: city, en: cityName, hi: null, gu: null }, items: [], setup: false });
    await shop('Rang Interior', [INTERIOR]);
    await shop('Rang Interior 2', [INTERIOR]);
    await shop('Vijli', [ELECTRIC], { areaIds: [area] });
    await shop('Color', [PAINTER, PAINT]);
    await shop('Joshipura Electric', [ELECTRIC], { areaIds: [area2] });
    await shop('Far Electric', [ELECTRIC], { town: farName });
    await shop('Tiles only', [TILES]);
    const closed = await shop('Closed Furniture', [FURNITURE]);
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [closed.id]);
    const found = await near(home);
    expect(found.setup).toBe(true);
    const names = found.items.map((s) => s.name);
    // The second one of a kind only after every kind had its turn.
    expect([names.slice(0, 3).filter((x) => x.startsWith('Rang')), names.slice(1, 3), names.length]).toEqual([[names[0]], ['Vijli', 'Color'], 4]);
    expect(Object.keys(found.items[0] ?? {}).sort()).toEqual(CARD);
    expect(JSON.stringify(found)).not.toMatch(/\+91|Owner of|temple/);
    // Without an area of the list: everybody of the city.
    expect((await near(await property(FLAT, null))).items.map((s) => s.name)).toContain('Joshipura Electric');
  });

  it('on land: architect and surveyor, no package; at most six; nothing for a property that is not open', async () => {
    await shop('Naksha', [ARCHITECT]);
    await shop('Mapni', [SURVEYOR]);
    for (let i = 0; i < 7; i++) await shop(`Ghar ${i}`, [INTERIOR]);
    const land = await near(await property(PLOT));
    expect([land.items.map((s) => s.name), land.setup]).toEqual([['Naksha', 'Mapni'], false]);
    expect((await near(await property())).items).toHaveLength(6);
    await get(`site/properties/${await property(FLAT, area, 'SOLD')}/services`).expect(404);
    await get(`site/properties/${await property(FLAT, area, 'WAITING')}/services`).expect(404);
    await get(`site/properties/${randomUUID()}/services`).expect(404);
  });

  it('as many questions to the database for one shop as for many', async () => {
    const home = await property();
    const count = async (path: string) => {
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      await get(path).expect(200);
      const asked = spy.mock.calls.length;
      spy.mockRestore();
      return asked;
    };
    await shop('One', [INTERIOR, ELECTRIC]);
    const [a, b] = [await count(`site/properties/${home}/services`), await count(`site/home-setup?city=${city}`)];
    for (let i = 0; i < 4; i++) await shop(`More ${i}`, [FURNITURE, PAINT]);
    expect([await count(`site/properties/${home}/services`), await count(`site/home-setup?city=${city}`)]).toEqual([a, b]);
  });

  it('the package: four works in one city, "paint" is the shop and the painter; a shop can stand under two', async () => {
    const both = await shop('Sab Kuch', [INTERIOR, FURNITURE]);
    await shop('Painter', [PAINTER]);
    await shop('Paint shop', [PAINT]);
    await shop('Far', [ELECTRIC], { town: farName });
    const { steps, city: of } = await setup();
    expect(of.id).toBe(city);
    expect(steps.map((s) => s.kind)).toEqual(['INTERIOR', 'FURNITURE', 'ELECTRIC', 'PAINT']);
    expect([steps[0]?.shops.map((s) => s.id), steps[1]?.shops.map((s) => s.id), steps[2]?.shops]).toEqual([[both.shop], [both.shop], []]);
    expect(steps[3]?.shops.map((s) => s.name).sort()).toEqual(['Paint shop', 'Painter']);
    expect(JSON.stringify(steps)).not.toMatch(/\+91|Owner of|temple/);
    // No city chosen, or one that is not there.
    expect((await get('site/home-setup').expect(200)).body.steps).toHaveLength(4);
    expect((await get(`site/home-setup?city=${randomUUID()}`).expect(200)).body.city).toBeNull();
    await get('site/home-setup?city=x').expect(400);
  });

  it('asked once: every shop gets its own enquiry with the same words, one check, and all numbers open', async () => {
    const [a, b] = [await shop('Interior', [INTERIOR]), await shop('Paint', [PAINT])];
    const customer = await make('CUSTOMER', 'Kiran Joshi');
    const tell = vi.spyOn(app.get(LiveEvents), 'tell');
    const verify = vi.spyOn(app.get(CaptchaService), 'verify');
    const before = verify.mock.calls.length;
    const { body } = await post('enquiries/home-setup', customer, { shopIds: [a.shop, b.shop], words: 'New 2 BHK flat, ready in March.' }).expect(200);
    expect(body.map((e: { name: string; phone: string; words: string }) => [e.name, e.phone, e.words])).toEqual([['Interior', a.phone, 'New 2 BHK flat, ready in March.'], ['Paint', b.phone, 'New 2 BHK flat, ready in March.']]);
    expect(verify.mock.calls.length - before).toBe(1);
    for (const v of [a, b]) {
      expect(tell).toHaveBeenCalledWith(v.id, 'enquiries');
      const { items } = (await get('enquiries?side=in', v).expect(200)).body;
      expect(items).toMatchObject([{ name: 'Kiran Joshi', words: 'New 2 BHK flat, ready in March.', fresh: true }]);
    }
    // Again with one more: only the new one is made.
    const c = await shop('Electric', [ELECTRIC]);
    const again = (await post('enquiries/home-setup', customer, { shopIds: [a.shop, c.shop] }).expect(200)).body;
    expect([again[0].id, again[1].name]).toEqual([body[0].id, 'Electric']);
    expect((await get('enquiries?side=out', customer).expect(200)).body.total).toBe(3);
  });

  it('all or none: one shop closed, or the day is full; only customers; one to four different shops', async () => {
    const [a, b] = [await shop('Interior', [INTERIOR]), await shop('Paint', [PAINT])];
    const customer = await make('CUSTOMER', 'Meera');
    const send = (shopIds: string[], who = customer) => post('enquiries/home-setup', who, { shopIds });
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [b.id]);
    expect((await send([a.shop, b.shop]).expect(404)).body.code).toBe('LISTING_GONE');
    expect((await get('enquiries?side=out', customer).expect(200)).body.total).toBe(0);
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [b.id]);
    for (const ids of [[], [a.shop, a.shop], ['x'], Array.from({ length: 5 }, () => randomUUID())]) await send(ids).expect(400);
    for (const role of ['BROKER', 'VENDOR', 'BUILDER']) await send([a.shop], await make(role, role)).expect(403);
    for (let i = 0; i < 9; i++) await db.query(`INSERT INTO enquiries (id, from_id, to_id, shop_id, created_at, updated_at) SELECT gen_random_uuid(), $1, $2, $3, now(), now()`, [customer.id, a.id, (await shop(`Filler ${i}`, [TILES])).shop]);
    expect((await send([a.shop, b.shop]).expect(409)).body.code).toBe('ENQUIRY_DAY_FULL');
    await send([a.shop]).expect(200);
  });

  it('free days (V3-11, V5-22; Phase 8.7): shown like every shop and never above one; over = hidden and shut at once, everything kept, back with a plan', async () => {
    const home = await property();
    const trial = await shop('Trial Interior', [INTERIOR]);
    await shop('Paying Interior', [INTERIOR]);
    const days = (ends: string) => db.query(`UPDATE users SET status = 'DEMO', demo_ends_at = now() + $2::interval WHERE id = $1`, [trial.id, ends]);
    const places = async () => [(await near(home)).items.map((s) => s.name), (await setup()).steps[0]?.shops.map((s) => s.name) ?? []];
    const before = await places();
    expect(before[0]).toHaveLength(2);
    await days('3 days');
    // The same place as before: a trial changes nothing, a plan gives no better place yet (Part 11).
    expect(await places()).toEqual(before);
    for (const path of ['vendor/shop', 'enquiries?side=in', 'enquiries/numbers']) expect((await get(path, trial)).status, path).toBe(200);
    const customer = await make('CUSTOMER', 'Kiran');
    await post('enquiries', customer, { shopId: trial.shop, words: 'Two rooms', captchaToken: 'ok' }).expect((r) => expect(r.status).toBeLessThan(300));

    await days('-1 second');
    expect(await places()).toEqual([['Paying Interior'], ['Paying Interior']]);
    expect((await get(`site/vendors/${trial.shop}`)).status).toBe(404);
    for (const path of ['enquiries?side=in', 'enquiries/numbers']) expect((await get(path, trial)).status, path).toBe(403);
    for (const path of ['vendor/shop/badge', 'enquiries/auto-reply']) expect((await post(path, trial, { text: 'I call back.' })).status, path).toBe(403);
    expect((await get('auth/session', trial).expect(200)).body.member).toMatchObject({ status: 'DEMO_EXPIRED' });
    // His own words are kept and only he reads them.
    expect((await get('vendor/shop', trial).expect(200)).body).toMatchObject({ name: 'Trial Interior' });

    await db.query(`UPDATE users SET status = 'ACTIVE', demo_ends_at = NULL WHERE id = $1`, [trial.id]);
    expect(await places()).toEqual(before);
    expect((await get('enquiries?side=in', trial).expect(200)).body.total).toBe(1);
  });
});
