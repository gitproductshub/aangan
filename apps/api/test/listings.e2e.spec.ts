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
const CITY = '01992000-0000-7000-8000-000000000301';

// A member's own properties: from the first tap to "sent" (Common p3, P5 Bechna; Phase 3.2).
describe('My property (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let owner: Person;
  let other: Person;
  let broker: Person;
  let otherCity: string;
  let area: string;

  const get = (path: string, who: Person | null = owner) => {
    const r = request(app.getHttpServer()).get(`/api/v1/${path}`);
    return who ? r.set('Cookie', who.cookies[0] ?? '') : r;
  };
  const post = (path: string, body: object = {}, who: Person = owner) =>
    request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = (role = 'CUSTOMER') => memberWithSessions(db, secret, { role });
  const start = async (typeId = FLAT, who = owner): Promise<string> => (await post('my-listings', { purpose: 'SELL', typeId }, who).expect(200)).body.id;
  const one = async (id: string, who = owner) => (await get(`my-listings/${id}`, who).expect(200)).body;
  const row = async (id: string) => (await db.query('SELECT * FROM listings WHERE id = $1', [id])).rows[0];
  const NEEDED = { cityId: CITY, areaText: 'Zanzarda Road', size: 1250.5, unit: 'SQFT', price: 4_500_000, bhk: 3 };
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
    [owner, other, broker] = [await make(), await make(), await make('BROKER')];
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
    expect(await one(id)).toMatchObject({ status: 'DRAFT', step: 'place', form: 'HOME', type: { en: 'Flat' }, price: null });
    await post(`my-listings/${id}/send`).expect(409);
    await post(`my-listings/${id}/save`, { cityId: CITY, areaText: '  Zanzarda   Road ', address: 'B-402, Shanti Flats', step: 'price' }).expect(204);
    await post(`my-listings/${id}/save`, { size: 1250.5, unit: 'SQFT', price: 4_500_000, step: 'details' }).expect(204);
    const res = await post(`my-listings/${id}/send`).expect(409);
    expect(res.body.code).toBe('LISTING_NOT_COMPLETE');
    await post(`my-listings/${id}/save`, { bhk: 3, floor: 4, floors: 7, lift: true, amenities: ['GYM', 'WATER'], description: 'Near the park. In good order.' }).expect(204);
    // An answer can be taken away again.
    await post(`my-listings/${id}/save`, { lift: null }).expect(204);
    expect(await one(id)).toMatchObject({ area: { en: 'Zanzarda Road' }, address: 'B-402, Shanti Flats', size: 1250.5, price: 4_500_000, floor: 4, lift: null, amenities: ['GYM', 'WATER'], step: 'details' });
    expect((await row(id)).address_encrypted).toMatch(/^v1\./);
    await post(`my-listings/${id}/send`).expect(204);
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
    await get('my-listings', broker).expect(403);
    await get(`my-listings/${id}`, other).expect(404);
    for (const what of ['save', 'send', 'reopen', 'copy', 'remove']) await post(`my-listings/${id}/${what}`, {}, other).expect(404);
    expect((await get('my-listings', other).expect(200)).body.total).toBe(0);
    // A waiting or stopped account cannot add either.
    const waiting = await make();
    await db.query(`UPDATE users SET status = 'PENDING' WHERE id = $1`, [waiting.id]);
    await post('my-listings', { purpose: 'SELL', typeId: FLAT }, waiting).expect(403);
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
    await post(`my-listings/${id}/save`, { ...NEEDED, floor: 2, floors: 3, amenities: ['GYM'], facing: 'EAST', possession: 'READY' }).expect(204);
    await post(`my-listings/${id}/save`, { typeId: PLOT }).expect(204);
    await post(`my-listings/${id}/send`).expect(204);
    expect(await one(id)).toMatchObject({ form: 'LAND', bhk: null, floor: null, amenities: [], facing: 'EAST', possession: null });
  });

  it('copy and take away: a new draft with the same answers; the row stays; at most 20 drafts', async () => {
    const who = await make();
    const id = await start(FLAT, who);
    await post(`my-listings/${id}/save`, { ...NEEDED, address: 'House 5' }, who).expect(204);
    await post(`my-listings/${id}/send`, {}, who).expect(204);
    const copy = (await post(`my-listings/${id}/copy`, {}, who).expect(200)).body.id;
    expect(await one(copy, who)).toMatchObject({ status: 'DRAFT', step: 'type', bhk: 3, address: 'House 5', sentAt: null });
    expect((await get('my-listings?status=WAITING', who).expect(200)).body.items.map((l: { id: string }) => l.id)).toEqual([id]);
    expect((await get('my-listings', who).expect(200)).body.items.map((l: { id: string }) => l.id)).toEqual([copy, id]);
    await post(`my-listings/${copy}/remove`, {}, who).expect(204);
    await get(`my-listings/${copy}`, who).expect(404);
    expect((await row(copy)).deleted_at).not.toBeNull();
    for (let i = 0; i < 20; i++) await start(FLAT, who);
    expect((await post('my-listings', { purpose: 'SELL', typeId: FLAT }, who).expect(409)).body.code).toBe('LISTING_DRAFTS_FULL');
    expect((await post(`my-listings/${id}/copy`, {}, who).expect(409)).body.code).toBe('LISTING_DRAFTS_FULL');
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
    expect(types.find((t) => t.id === FLAT)?.form).toBe('HOME');
  });
});
