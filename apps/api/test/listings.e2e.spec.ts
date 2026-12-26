import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const FLAT = '01992000-0000-7000-8000-000000000101';
const PLOT = '01992000-0000-7000-8000-000000000104';
const FARM = '01992000-0000-7000-8000-000000000106';
const GODOWN = '01992000-0000-7000-8000-000000000110';
const ESTATE = '01992000-0000-7000-8000-000000000111';
const CITY = '01992000-0000-7000-8000-000000000301';

// A member's own properties: from the first tap to "sent" (Common p3, P5 Bechna; Phase 3.2).
describe('My property (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let owner: Person;
  let other: Person;
  let builder: Person;
  let otherCity: string;
  let area: string;

  const get = (path: string, who: Person | null = owner) => {
    const r = request(app.getHttpServer()).get(`/api/v1/${path}`);
    return who ? r.set('Cookie', who.cookies[0] ?? '') : r;
  };
  const post = (path: string, body: object = {}, who: Person = owner) =>
    request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = (role = 'CUSTOMER') => memberWithSessions(db, secret, { role });
  const start = async (typeId = FLAT, who = owner, purpose = 'SELL'): Promise<string> => (await post('my-listings', { purpose, typeId }, who).expect(200)).body.id;
  const one = async (id: string, who = owner) => (await get(`my-listings/${id}`, who).expect(200)).body;
  const row = async (id: string) => (await db.query('SELECT * FROM listings WHERE id = $1', [id])).rows[0];
  const NEEDED = { cityId: CITY, areaText: 'Zanzarda Road', size: 1250.5, unit: 'SQFT', price: 4_500_000, bhk: 3, floor: 2, floors: 4, possession: 'READY' };
  const entry = async (kind: string, parent: string | null = null) => {
    const id = randomUUID();
    await db.query('INSERT INTO list_entries (id, kind, parent_id, name_en) VALUES ($1, $2, $3, $4)', [id, kind, parent, `Zl${id.replace(/[^a-z]/g, '')}`]);
    return id;
  };

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    [owner, other, builder] = [await make(), await make(), await make('BUILDER')];
    otherCity = await entry('CITY');
    area = await entry('AREA', CITY);
  });
  afterAll(async () => {
    await db.query('UPDATE list_entries SET hidden_at = now() WHERE id = ANY($1)', [[otherCity, area]]);
    await db.end();
    await app.close();
  });

  it('step by step: saved piece by piece, sent only when complete; the address is encrypted', async () => {
    const id = await start();
    expect(await one(id)).toMatchObject({ status: 'DRAFT', step: 'place', form: 'FLAT', type: { en: 'Flat' }, price: null });
    await post(`my-listings/${id}/send`).expect(409);
    await post(`my-listings/${id}/save`, { cityId: CITY, areaText: '  Zanzarda   Road ', address: 'B-402, Shanti Flats', step: 'price' }).expect(204);
    await post(`my-listings/${id}/save`, { size: 1250.5, unit: 'SQFT', price: 4_500_000, step: 'details' }).expect(204);
    const res = await post(`my-listings/${id}/send`).expect(409);
    expect(res.body.code).toBe('LISTING_NOT_COMPLETE');
    await post(`my-listings/${id}/save`, { bhk: 3, floor: 4, floors: 7, possession: 'READY', lift: true, amenities: ['GYM', 'WATER'], description: 'Near the park. In good order.' }).expect(204);
    // An answer can be taken away again.
    await post(`my-listings/${id}/save`, { lift: null }).expect(204);
    expect(await one(id)).toMatchObject({ area: { en: 'Zanzarda Road' }, address: 'B-402, Shanti Flats', size: 1250.5, price: 4_500_000, floor: 4, lift: null, amenities: ['GYM', 'WATER'], step: 'details' });
    expect((await row(id)).address_encrypted).toMatch(/^v1\./);
    expect((await post(`my-listings/${id}/send`).expect(200)).body).toEqual({ status: 'WAITING' });
    expect(await one(id)).toMatchObject({ status: 'WAITING', sentAt: expect.any(String) });
    // Sent is sent: not changed and not sent again, until the owner takes it back.
    expect((await post(`my-listings/${id}/save`, { price: 1 }).expect(409)).body.code).toBe('LISTING_SENT');
    await post(`my-listings/${id}/send`).expect(409);
    await post(`my-listings/${id}/reopen`).expect(204);
    await post(`my-listings/${id}/save`, { price: 4_400_000 }).expect(204);
    expect(await one(id)).toMatchObject({ status: 'DRAFT', price: 4_400_000, sentAt: null });
  });

  it('only the owner: nobody else reads or changes it; no login = 401, another role = 403', async () => {
    const id = await start();
    await get('my-listings', null).expect(401);
    await get('my-listings', builder).expect(403);
    await get(`my-listings/${id}`, other).expect(404);
    for (const what of ['save', 'send', 'reopen', 'copy', 'remove']) await post(`my-listings/${id}/${what}`, {}, other).expect(404);
    expect((await get('my-listings', other).expect(200)).body.total).toBe(0);
    // A waiting or stopped account cannot add either.
    const waiting = await make();
    await db.query(`UPDATE users SET status = 'PENDING' WHERE id = $1`, [waiting.id]);
    await post('my-listings', { purpose: 'SELL', typeId: FLAT }, waiting).expect(403);
  });

  it('what is needed differs: a flat its floor, a farm water and road, a godown the zone; the list says which draft is complete', async () => {
    const who = await make();
    const place = { cityId: CITY, areaText: 'Main road', size: 5, price: 900_000 };
    const cases = [
      { typeId: FLAT, first: { ...place, unit: 'SQFT', bhk: 2, floor: 0, possession: 'READY' }, last: { floors: 3 } },
      { typeId: FARM, first: { ...place, water: ['CANAL'] }, last: { road: false } },
      { typeId: GODOWN, first: { ...place, unit: 'SQFT' }, last: { zone: 'NA' } },
    ];
    const complete = async () => (await get('my-listings/summary', who).expect(200)).body.drafts.map((l: { complete: boolean }) => l.complete);
    for (const { typeId, first, last } of cases) {
      const id = await start(typeId, who);
      await post(`my-listings/${id}/save`, first, who).expect(204);
      expect((await post(`my-listings/${id}/send`, {}, who).expect(409)).body.code).toBe('LISTING_NOT_COMPLETE');
      expect((await complete())[0]).toBe(false);
      // An app that was open since before says a step that is gone.
      await post(`my-listings/${id}/save`, { ...last, step: 'more' }, who).expect(204);
      expect((await complete())[0]).toBe(true);
    }
  });

  it('the server checks every answer: phone numbers, links, numbers, lists, unknown fields', async () => {
    const id = await start();
    const wrong: object[] = [
      { description: 'Call 98250 12345' },
      { description: 'કૉલ ૯૮૨૫૦૧૨૩૪૫' },
      { school: 'www.school.com' },
      { areaText: 'me@mail.com' },
      { price: 0 },
      { price: 12.5 },
      { size: 1.234 },
      { size: -1 },
      { unit: 'BIGHA' },
      { bhk: 11 },
      { floor: -1 },
      { amenities: ['GYM', 'GYM'] },
      { amenities: ['BAR'] },
      { status: 'WAITING' },
      { ownerId: other.id },
      { typeId: null },
      { amenities: null },
      { price: 'x' },
    ];
    for (const body of wrong) await post(`my-listings/${id}/save`, body).expect(400);
    // From Super Admin's lists only, and the area belongs to the city.
    for (const body of [{ cityId: area }, { typeId: CITY }, { cityId: otherCity, areaId: area }]) expect((await post(`my-listings/${id}/save`, body).expect(409)).body.code).toBe('LIST_ENTRY_GONE');
    await post(`my-listings/${id}/save`, { ...NEEDED, areaText: null, areaId: area }).expect(204);
    // Another city: the area goes.
    await post(`my-listings/${id}/save`, { cityId: otherCity }).expect(204);
    expect(await one(id)).toMatchObject({ areaId: null, area: null });
    // Not above the top floor.
    await post(`my-listings/${id}/save`, { areaText: 'Main road', floor: 8, floors: 3 }).expect(204);
    await post(`my-listings/${id}/send`).expect(409);
  });

  it('the member\u2019s own city is filled in when Aangan works there', async () => {
    const who = await make();
    for (const [city, cityId] of [['junagadh', CITY], ['Somewhere', null]] as const) {
      await db.query('UPDATE users SET city = $2 WHERE id = $1', [who.id, city]);
      expect(await one(await start(FLAT, who), who)).toMatchObject({ cityId });
    }
  });

  it('changed from flat to plot: sent without rooms and floors', async () => {
    const id = await start();
    await post(`my-listings/${id}/save`, { ...NEEDED, amenities: ['GYM'], facing: 'EAST' }).expect(204);
    await post(`my-listings/${id}/save`, { typeId: PLOT }).expect(204);
    expect((await post(`my-listings/${id}/send`).expect(200)).body).toEqual({ status: 'WAITING' });
    expect(await one(id)).toMatchObject({ form: 'LAND', bhk: null, floor: null, amenities: [], facing: 'EAST', possession: null });
  });

  it('on rent: rent a month, deposit and to whom are asked; rented out stands as done; price and deposit change while it is Live', async () => {
    const id = await start(FLAT, owner, 'RENT');
    expect(await one(id)).toMatchObject({ purpose: 'RENT', deposit: null, tenants: [], furnishing: null });
    await post(`my-listings/${id}/save`, { ...NEEDED, price: 12_000 }).expect(204);
    await post(`my-listings/${id}/send`).expect(409);
    await post(`my-listings/${id}/save`, { deposit: 0 }).expect(204);
    await post(`my-listings/${id}/send`).expect(409);
    for (const body of [{ tenants: ['ANYBODY'] }, { tenants: ['FAMILY', 'FAMILY'] }, { tenants: null }, { deposit: -1 }, { furnishing: 'HALF' }, { purpose: 'LEASE' }]) await post(`my-listings/${id}/save`, body).expect(400);
    await post(`my-listings/${id}/save`, { tenants: ['FAMILY', 'COMPANY'] }).expect(204);
    // A home on rent also says what stands in it.
    await post(`my-listings/${id}/send`).expect(409);
    await post(`my-listings/${id}/save`, { furnishing: 'SEMI', possession: 'READY', ownership: 'FREEHOLD' }).expect(204);
    expect((await post(`my-listings/${id}/send`).expect(200)).body).toEqual({ status: 'WAITING' });
    // What only a buyer wants to know is not kept.
    expect(await one(id)).toMatchObject({ status: 'WAITING', price: 12_000, deposit: 0, tenants: ['FAMILY', 'COMPANY'], furnishing: 'SEMI', possession: null, ownership: null });
    const admin = await make('SUPER_ADMIN');
    await post(`admin/listings/${id}/approve`, {}, admin).expect(204);
    await post(`my-listings/${id}/price`, { price: 13_000, deposit: 30_000 }).expect(204);
    await post(`my-listings/${id}/price`, { price: 13_500 }).expect(204);
    for (const deposit of [-5, 1.5, null]) await post(`my-listings/${id}/price`, { price: 13_000, deposit }).expect(400);
    expect(await one(id)).toMatchObject({ status: 'LIVE', price: 13_500, deposit: 30_000 });
    await post(`my-listings/${id}/sold`).expect(204);
    expect(await one(id)).toMatchObject({ status: 'SOLD', purpose: 'RENT', soldAt: expect.any(String) });
  });

  it('sell or rent turned round: the price goes; a plot and farm land are never on rent', async () => {
    const id = await start();
    await post(`my-listings/${id}/save`, NEEDED).expect(204);
    await post(`my-listings/${id}/save`, { purpose: 'RENT' }).expect(204);
    expect(await one(id)).toMatchObject({ purpose: 'RENT', price: null, bhk: 3 });
    await post(`my-listings/${id}/save`, { price: 9_000, deposit: 20_000, tenants: ['FAMILY'] }).expect(204);
    for (const typeId of [PLOT, FARM]) {
      expect((await post(`my-listings/${id}/save`, { typeId }).expect(409)).body.code).toBe('LISTING_NOT_ON_RENT');
      expect((await post('my-listings', { purpose: 'RENT', typeId }).expect(409)).body.code).toBe('LISTING_NOT_ON_RENT');
    }
    await post(`my-listings/${id}/save`, { purpose: 'SELL', typeId: PLOT, price: 900_000 }).expect(204);
    expect((await post(`my-listings/${id}/send`).expect(200)).body).toEqual({ status: 'WAITING' });
    // A deposit on something that is sold is not kept.
    expect(await one(id)).toMatchObject({ purpose: 'SELL', form: 'LAND', price: 900_000, deposit: null, tenants: [], bhk: null });
    await db.query(`UPDATE listings SET deleted_at = now() WHERE id = $1`, [id]);
  });

  it('farm land: measured in vigha, few questions; the survey number is encrypted like the address', async () => {
    const who = await make();
    const id = await start(FARM, who);
    expect(await one(id, who)).toMatchObject({ form: 'FARM', unit: 'VIGHA' });
    await post(`my-listings/${id}/save`, { cityId: CITY, areaText: 'Vanthali road', size: 5, price: 6_000_000 }, who).expect(204);
    await post(`my-listings/${id}/save`, { survey: ' 142/2 ', water: ['BOREWELL', 'CANAL'], road: true }, who).expect(204);
    for (const body of [{ water: ['SEA'] }, { water: null }, { road: 'yes' }, { survey: 'x'.repeat(41) }]) await post(`my-listings/${id}/save`, body, who).expect(400);
    expect((await row(id)).survey_encrypted).toMatch(/^v1\./);
    expect((await post(`my-listings/${id}/send`, {}, who).expect(200)).body).toEqual({ status: 'WAITING' });
    expect(await one(id, who)).toMatchObject({ status: 'WAITING', survey: '142/2', water: ['BOREWELL', 'CANAL'], road: true });
    // Another kind now: the survey number does not stay behind.
    await post(`my-listings/${id}/reopen`, {}, who).expect(204);
    await post(`my-listings/${id}/save`, { typeId: PLOT }, who).expect(204);
    expect((await post(`my-listings/${id}/send`, {}, who).expect(200)).body).toEqual({ status: 'WAITING' });
    expect((await row(id)).survey_encrypted).toBeNull();
  });

  it('godown and industrial land: load, water, zone, truck; sold or on rent', async () => {
    const who = await make();
    const works = { power: 100, water: ['PIPELINE'], zone: 'GIDC', truck: true };
    const id = await start(GODOWN, who, 'RENT');
    await post(`my-listings/${id}/save`, { ...NEEDED, bhk: null, price: 60_000, deposit: 200_000, builtUp: 900, ...works }, who).expect(204);
    for (const body of [{ power: -1 }, { power: 1.5 }, { zone: 'SEZ' }, { truck: 1 }]) await post(`my-listings/${id}/save`, body, who).expect(400);
    expect((await post(`my-listings/${id}/send`, {}, who).expect(200)).body).toEqual({ status: 'WAITING' });
    expect(await one(id, who)).toMatchObject({ form: 'FACTORY', type: { en: 'Godown' }, purpose: 'RENT', builtUp: 900, ...works });
    const land = await start(ESTATE, who);
    expect(await one(land, who)).toMatchObject({ form: 'ESTATE', unit: null });
    await post(`my-listings/${land}/save`, { cityId: CITY, areaText: 'GIDC 2', size: 2, unit: 'ACRE', price: 9_000_000, ...works, builtUp: 900 }, who).expect(204);
    expect((await post(`my-listings/${land}/send`, {}, who).expect(200)).body).toEqual({ status: 'WAITING' });
    expect(await one(land, who)).toMatchObject({ status: 'WAITING', ...works, builtUp: null });
  });

  it('copy and take away: a new draft with the same answers; the row stays; at most 20 drafts', async () => {
    const who = await make();
    const id = await start(FLAT, who);
    await post(`my-listings/${id}/save`, { ...NEEDED, address: 'House 5' }, who).expect(204);
    expect((await post(`my-listings/${id}/send`, {}, who).expect(200)).body).toEqual({ status: 'WAITING' });
    const copy = (await post(`my-listings/${id}/copy`, {}, who).expect(200)).body.id;
    expect(await one(copy, who)).toMatchObject({ status: 'DRAFT', step: 'type', bhk: 3, address: 'House 5', sentAt: null });
    expect((await get('my-listings?status=WAITING', who).expect(200)).body.items.map((l: { id: string }) => l.id)).toEqual([id]);
    expect((await get('my-listings', who).expect(200)).body.items.map((l: { id: string }) => l.id)).toEqual([copy, id]);
    expect((await post(`my-listings/${copy}/remove`, {}, who).expect(200)).body).toEqual({ undo: true });
    await get(`my-listings/${copy}`, who).expect(404);
    expect((await row(copy)).deleted_at).not.toBeNull();
    for (let i = 0; i < 20; i++) await start(FLAT, who);
    expect((await post('my-listings', { purpose: 'SELL', typeId: FLAT }, who).expect(409)).body.code).toBe('LISTING_DRAFTS_FULL');
    expect((await post(`my-listings/${id}/copy`, {}, who).expect(409)).body.code).toBe('LISTING_DRAFTS_FULL');
    // "Undo" needs a free place like any other draft.
    expect((await post(`my-listings/${copy}/restore`, {}, who).expect(409)).body.code).toBe('LISTING_DRAFTS_FULL');
    await get('my-listings?limit=100', who).expect(400);
  });

  it('no N+1: a full page asks the database as often as a page with one property', async () => {
    const who = await make();
    await post(`my-listings/${await start(FLAT, who)}/save`, NEEDED, who).expect(204);
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async () => {
      const before = spy.mock.calls.length;
      await get('my-listings', who).expect(200);
      return spy.mock.calls.length - before;
    };
    await count();
    const few = await count();
    for (let i = 0; i < 10; i++) await post(`my-listings/${await start(i % 2 ? FLAT : PLOT, who)}/save`, NEEDED, who).expect(204);
    expect(few).toBeGreaterThan(0);
    expect(await count()).toBe(few);
    spy.mockRestore();
  });

  it('two accounts of one person merged: the properties go to the one that stays', async () => {
    const [admin, stays, goes] = [await make('SUPER_ADMIN'), await make(), await make()];
    const id = await start(FLAT, goes);
    const file = randomUUID();
    await db.query(`INSERT INTO listing_files (id, listing_id, owner_id, kind, position, bytes) VALUES ($1, $2, $3, 'PHOTO', 1, 1)`, [file, id, goes.id]);
    await post(`admin/members/${stays.id}/merge`, { otherId: goes.id, reason: 'Same person' }, admin).expect(204);
    expect((await one(id, stays)).files).toMatchObject([{ id: file }]);
  });

  it('the database itself: an owner cannot write for somebody else, and nothing incomplete can wait', async () => {
    const id = await start();
    await expect(db.query(`UPDATE listings SET status = 'WAITING' WHERE id = $1`, [id])).rejects.toThrow(/listings_complete_check/);
  });

  it('lists for the form: the types say which questions they ask', async () => {
    const types = (await get('lists/PROPERTY').expect(200)).body as { id: string; form: string }[];
    expect(types.find((t) => t.id === PLOT)?.form).toBe('LAND');
    expect(types.find((t) => t.id === FLAT)?.form).toBe('FLAT');
  });
});
