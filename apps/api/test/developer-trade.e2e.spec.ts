import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>> & { phone: string };
const [FLAT, PLOT, FARM, INDUSTRIAL] = [101, 104, 106, 111].map((n) => `01992000-0000-7000-8000-000000000${n}`) as [string, string, string, string];

// Land to buy and to sell, and everybody who asks a developer in one place (P3 Investor, V3-4, V4-6; Phase 7.8).
describe('A developer buys and sells land (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let mine: Person;
  let other: Person;
  let buyer: Person;
  const city = randomUUID();

  const get = (path: string, who?: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, who?: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (role = 'DEVELOPER', name = 'Jayesh Vora'): Promise<Person> => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = `+9198${String(randomInt(100_000_000)).padStart(8, '0')}`;
    await db.query(`UPDATE users SET city = 'Junagadh', phone_encrypted = $2, phone_hash = $3 WHERE id = $1`, [who.id, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', phone)]);
    return { ...who, phone };
  };
  const put = async (owner: Person, more: Record<string, unknown> = {}): Promise<string> => {
    const row: Record<string, unknown> = { id: randomUUID(), owner_id: owner.id, purpose: 'SELL', status: 'LIVE', type_id: PLOT, city_id: city, area_text: 'Khamdhrol Road', size: 900, unit: 'SQYD', price: 9_000_000, address_encrypted: encryptText(secret, 'listing-address', 'Behind the canal'), sent_at: new Date(), approved_at: new Date(), live_until: new Date(Date.now() + 50 * 86_400_000), confirmed_at: new Date(), updated_at: new Date(), ...more };
    const keys = Object.keys(row);
    await db.query(`INSERT INTO listings (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
    return String(row.id);
  };
  const found = async (query = '', who = mine, purpose = 'SELL') => ((await get(`properties?purpose=${purpose}&cityId=${city}&limit=50${query}`, who).expect(200)).body.items as { id: string }[]).map((l) => l.id);
  const waits = async (who = mine) => (await get('builder/leads/numbers', who).expect(200)).body.others;

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    vi.spyOn(app.get(CaptchaService), 'verify').mockResolvedValue({ human: true, reasons: [] });
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await make('SUPER_ADMIN', 'Aangan');
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, `Landpur ${city.slice(0, 6)}`]);
  });
  beforeEach(async () => {
    [mine, other, buyer] = [await make(), await make('DEVELOPER', 'Other Developer'), await make('CUSTOMER', 'Kiran Joshi')];
    await db.query('UPDATE sessions SET two_factor_verified_at = now() WHERE user_id = $1', [admin.id]);
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
  });
  afterAll(async () => {
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
    await db.query('DELETE FROM requirements WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = $1', [city]);
    await db.end();
    await app.close();
  });

  it('puts up land for sale, and only that: written, sent, checked by Aangan, then everybody finds it', async () => {
    for (const [typeId, purpose, code] of [[FLAT, 'SELL', 400], [FLAT, 'RENT', 400], [PLOT, 'RENT', 409], [INDUSTRIAL, 'RENT', 400]] as const) await post('my-listings', mine, { typeId, purpose }).expect(code);
    const { id } = (await post('my-listings', mine, { typeId: PLOT, purpose: 'SELL' }).expect(200)).body;
    await post(`my-listings/${id}/save`, mine, { typeId: FLAT }).expect(400);
    await post(`my-listings/${id}/save`, mine, { cityId: city, areaText: 'Khamdhrol Road', address: 'Behind the canal', size: 900, unit: 'SQYD', price: 9_000_000, description: 'Open land on two roads.' }).expect(204);
    await get(`my-listings/${id}`, other).expect(404);
    expect((await post(`my-listings/${id}/send`, mine).expect(200)).body).toEqual({ status: 'WAITING' });
    expect(await found('', other)).toEqual([]);
    await post(`admin/listings/${id}/approve`, admin).expect(204);
    expect(await found('', other)).toEqual([id]);
    expect((await get(`site/properties/${id}`).expect(200)).body).toMatchObject({ by: 'DEVELOPER' });
    expect((await get('my-listings/summary', mine).expect(200)).body).toMatchObject({ most: null, counts: { LIVE: 1 } });
    await post(`my-listings/${id}/sold`, mine).expect(204);
  });

  it('finds land that is for sale, from everybody; no home, no shop, nothing on rent, also not by its address', async () => {
    const seller = await make('CUSTOMER', 'Land Owner');
    const [plot, farm, estate] = [await put(seller), await put(other, { type_id: FARM, size: 5, unit: 'VIGHA' }), await put(await make('BROKER'), { type_id: INDUSTRIAL })];
    const [flat, rented] = [await put(seller, { type_id: FLAT, unit: 'SQFT', bhk: 2 }), await put(seller, { type_id: INDUSTRIAL, purpose: 'RENT', price: 40_000 })];
    expect((await found()).sort()).toEqual([plot, farm, estate].sort());
    expect(await found('', mine, 'RENT')).toHaveLength(3);
    expect(await found(`&typeId=${FLAT}`)).toEqual([]);
    for (const id of [flat, rented]) {
      await get(`properties/${id}`, mine).expect(404);
      await post('enquiries', mine, { listingId: id }).expect(404);
      await post(`properties/${id}/save`, mine, { on: true }).expect(404);
    }
    expect((await get(`properties/${plot}`, mine).expect(200)).body).toMatchObject({ by: 'CUSTOMER', asked: null });
    await post(`properties/${plot}/save`, mine, { on: true }).expect(204);
    expect((await get('properties/saved', mine).expect(200)).body.items).toHaveLength(1);
    // A customer still finds everything.
    expect(await found('', buyer)).toHaveLength(4);
  });

  it('asks about land and is asked: name and number only for the two of them; the numbers say what waits', async () => {
    const [mineUp, theirs] = [await put(mine), await put(await make('CUSTOMER', 'Land Owner'))];
    const asked = (await post('enquiries', mine, { listingId: theirs }).expect(200)).body;
    expect(asked).toMatchObject({ side: 'out', name: 'Land Owner', phone: expect.stringMatching(/^\+9198/) });
    const { id } = (await post('enquiries', buyer, { listingId: mineUp }).expect(200)).body;
    await post('enquiries', other, { listingId: mineUp }).expect(200);
    expect(await waits()).toEqual({ INVEST: 0, LAND: 0, SALE: 2, ASKED: 0, PAPERS: 0 });
    const list = (await get('enquiries?side=in', mine).expect(200)).body;
    expect(list.items.map((e: { name: string }) => e.name).sort()).toEqual(['Kiran Joshi', 'Other Developer']);
    expect((await get('enquiries?side=out', mine).expect(200)).body.items).toMatchObject([{ id: asked.id }]);
    expect((await get(`enquiries/${id}`, mine).expect(200)).body).toMatchObject({ side: 'in', name: 'Kiran Joshi', phone: buyer.phone });
    await get(`enquiries/${id}`, other).expect(404);
    await post(`enquiries/${id}/opened`, mine).expect(204);
    await post(`enquiries/${id}/status`, mine, { status: 'CONTACTED' }).expect(204);
    expect(await waits()).toMatchObject({ SALE: 1 });
    // A time to come, proposed by the owner, waits for the developer who asked.
    const { rows: [{ to_id: to }] } = await db.query('SELECT to_id FROM enquiries WHERE id = $1', [asked.id]);
    await db.query(`UPDATE enquiries SET visit_at = now() + interval '2 days', visit_state = 'ASKED', visit_by = 'TO' WHERE id = $1`, [asked.id]);
    expect(to).not.toBe(mine.id);
    expect(await waits()).toMatchObject({ ASKED: 1 });
    await post('enquiries/auto-reply', mine, { text: 'I call in the evening' }).expect(204);
    expect((await get(`enquiries/${id}`, buyer).expect(200)).body.autoReply).toBe('I call in the evening');
  });

  it('who asked about a project stays with the customers of the company; papers of all projects stand in one list, in few questions', async () => {
    const project = async (who: Person) => {
      await post('builder/company', who, { name: 'Sorath Township', since: 2008, about: null, address: null }).expect(204);
      const made = (await post('builder/projects', who, { name: 'Gir Greens', stage: 'READY', readyBy: null, type: 'TOWNSHIP', kinds: ['PLOT'] }).expect(200)).body.id as string;
      await post(`builder/projects/${made}/save`, who, { areaText: 'Bhavnath' }).expect(204);
      await post(`builder/projects/${made}/send`, who).expect(204);
      await post(`admin/projects/${made}/approve`, admin).expect(204);
      return made;
    };
    const [first, second, foreign] = [await project(mine), await project(mine), await project(other)];
    await post('enquiries', mine, { projectId: foreign }).expect(403);
    const { id } = (await post('enquiries', buyer, { projectId: first }).expect(200)).body;
    expect((await get('enquiries?side=in', mine).expect(200)).body.items).toEqual([]);
    await get(`enquiries/${id}`, mine).expect(404);
    await post(`enquiries/${id}/status`, mine, { status: 'CLOSED' }).expect(404);
    expect((await get('builder/leads/numbers', mine).expect(200)).body).toMatchObject({ waiting: 1, others: { SALE: 0 } });
    for (const p of [first, second, foreign]) {
      await db.query(`INSERT INTO locker_files (id, project_id, paper, kind, bytes) VALUES ($1, $2, 'NA', 'PHOTO', 1000)`, [randomUUID(), p]);
      await post(`locker/projects/${p}/ask`, buyer).expect(204);
    }
    const query = vi.spyOn(pg.Client.prototype, 'query');
    const doors = (await get('developer/locker/doors', mine).expect(200)).body;
    // The same number however many projects there are (one of them: the plan of the member, asked with every login).
    expect(query.mock.calls.length).toBeLessThanOrEqual(15);
    query.mockRestore();
    expect(doors).toMatchObject({ total: 2 });
    expect(doors.items.map((d: { project: { id: string } }) => d.project.id).sort()).toEqual([first, second].sort());
    expect(await waits()).toMatchObject({ PAPERS: 2 });
    for (const who of [buyer, await make('BUILDER'), await make('BROKER')]) await get('developer/locker/doors', who).expect(403);
    await get('developer/locker/doors').expect(401);
  });

  it('writes down which land he looks for, and has "My agreements" (empty as long as there is none)', async () => {
    const need = { purpose: 'SELL', typeId: PLOT, cityId: city, areaId: null, min: null, max: 10_000_000, bhk: null, furnishing: null, tenant: null, possession: null, zone: null, road: false, note: null };
    await post('requirements', mine, { ...need, typeId: FLAT }).expect(400);
    const { id } = (await post('requirements', mine, need).expect(201)).body;
    await put(buyer);
    expect((await get('requirements', mine).expect(200)).body.items).toMatchObject([{ id, found: 1 }]);
    await get(`requirements/${id}`, other).expect(404);
    expect((await get('agreements?tab=waiting', mine).expect(200)).body).toMatchObject({ items: [], total: 0 });
    expect((await get('agreements/numbers', mine).expect(200)).body).toEqual({ waiting: 0 });
  });
});
