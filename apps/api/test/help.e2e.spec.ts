import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { keyedHash } from '../src/common/crypto.js';
import { DatabaseService } from '../src/database/database.service.js';
import { LiveEvents } from '../src/live/live-events.js';
import { livePolicyVersion, memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const FLAT = '01992000-0000-7000-8000-000000000101';
const DAY = 24 * 3_600_000;

// Requirement, report, rating, "Invite friends" (P5, Common p3, V3-7; Phase 3.8).
describe('Help of the customer (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let owner: Person;
  let buyer: Person;
  let plot: string;
  const city = randomUUID();
  const area = randomUUID();

  const get = (path: string, who: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = (name: string, role = 'CUSTOMER') => memberWithSessions(db, secret, { role, name });
  const insert = (table: string, row: Record<string, unknown>) =>
    db.query(`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
  const put = async (who: Person = owner, more: Record<string, unknown> = {}): Promise<string> => {
    const id = randomUUID();
    await insert('listings', {
      id, owner_id: who.id, purpose: 'SELL', status: 'LIVE', type_id: FLAT, city_id: city, area_id: area, size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, sent_at: new Date(Date.now() - 5 * DAY),
      approved_at: new Date(), live_until: new Date(Date.now() + 50 * DAY), confirmed_at: new Date(), updated_at: new Date(), ...more,
    });
    return id;
  };
  const asked = async (from: Person, listing: string) => {
    const id = randomUUID();
    await insert('enquiries', { id, listing_id: listing, from_id: from.id, to_id: owner.id });
    return id;
  };
  const need = (more: object = {}) => ({ purpose: 'SELL', typeId: FLAT, cityId: city, areaId: null, min: null, max: 5_000_000, bhk: 3, furnishing: null, tenant: null, possession: null, zone: null, road: false, note: null, ...more });

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await make('Aangan', 'SUPER_ADMIN');
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, `Helppur ${city.slice(0, 6)}`]);
    await db.query(`INSERT INTO list_entries (id, kind, parent_id, name_en, updated_at) VALUES ($1, 'AREA', $2, 'Station Road', now())`, [area, city]);
    plot = (await db.query(`SELECT id FROM list_entries WHERE kind = 'PROPERTY' AND form = 'LAND' LIMIT 1`)).rows[0].id;
  });
  beforeEach(async () => {
    [owner, buyer] = [await make('Meena Shah'), await make('Kiran Joshi')];
  });
  afterAll(async () => {
    await db.query('DELETE FROM requirements WHERE city_id = $1', [city]);
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE parent_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = $1', [city]);
    await db.end();
    await app.close();
  });

  it('a requirement: kept as it was said, with the number of properties that fit now; the same number as the search', async () => {
    await put();
    await put(owner, { price: 6_000_000 });
    await put(owner, { area_id: null, area_text: 'station road' });
    const { id } = (await post('requirements', buyer, need({ areaId: area, note: '  Ground   floor, near a school ' })).expect(201)).body;
    const mine = (await get(`requirements/${id}`, buyer).expect(200)).body;
    expect(mine).toMatchObject({ purpose: 'SELL', type: { en: expect.any(String) }, form: 'FLAT', area: { en: 'Station Road' }, max: 5_000_000, bhk: 3, note: 'Ground floor, near a school', open: true, found: 2 });
    expect((await get(`properties?purpose=SELL&typeId=${FLAT}&cityId=${city}&areaId=${area}&max=5000000&bhk=3`, buyer).expect(200)).body.total).toBe(2);
    await post(`requirements/${id}`, buyer, need({ max: 7_000_000 })).expect(204);
    expect((await get('requirements', buyer).expect(200)).body).toMatchObject({ total: 1, items: [{ id, max: 7_000_000, area: null, note: null, found: 3 }] });

    // Only his own, also for the database.
    for (const [path, body] of [['', need()], ['/open', { open: false }]] as const) await post(`requirements/${id}${path}`, owner, body).expect(404);
    await get(`requirements/${id}`, owner).expect(404);
    await get('requirements', await make('Broker', 'BROKER')).expect(403);
    const as = (who: Person) => ({ kind: 'member', userId: who.id, role: 'CUSTOMER' }) as const;
    expect(await app.get(DatabaseService).run(as(owner), (d) => d.requirement.count())).toBe(0);

    await post(`requirements/${id}/open`, buyer, { open: false }).expect(204);
    expect((await get('requirements', buyer).expect(200)).body.total).toBe(0);
    expect((await get('requirements?closed=1', buyer).expect(200)).body.items).toMatchObject([{ id, open: false, found: null }]);
    await post(`requirements/${id}`, buyer, need()).expect(404);
  });

  it('a requirement: what does not fit is refused or left out; five open ones at a time', async () => {
    for (const bad of [{ max: 0 }, { min: 6_000_000 }, { note: 'Call me 98250 12345' }, { bhk: 9 }, { purpose: 'BUY' }, { userId: owner.id }]) await post('requirements', buyer, need(bad)).expect(400);
    for (const gone of [{ typeId: city }, { cityId: area }, { areaId: city }]) expect((await post('requirements', buyer, need(gone)).expect(409)).body.code).toBe('LIST_ENTRY_GONE');
    expect((await post('requirements', buyer, need({ typeId: plot, purpose: 'RENT' })).expect(409)).body.code).toBe('LISTING_NOT_ON_RENT');
    const { id } = (await post('requirements', buyer, need({ typeId: plot, tenant: 'FAMILY' })).expect(201)).body;
    expect((await get(`requirements/${id}`, buyer).expect(200)).body).toMatchObject({ bhk: null, tenant: null });
    const more = await Promise.all(Array.from({ length: 6 }, () => post('requirements', buyer, need())));
    expect(more.map((r) => r.status).sort()).toEqual([201, 201, 201, 201, 409, 409]);
    expect(more.find((r) => r.status === 409)?.body.code).toBe('NEEDS_FULL');
    await post(`requirements/${id}/open`, buyer, { open: false }).expect(204);
    await post('requirements', buyer, need()).expect(201);
    expect((await post(`requirements/${id}/open`, buyer, { open: true }).expect(409)).body.code).toBe('NEEDS_FULL');

    // The same number of questions for one as for all.
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async (who: Person) => {
      const before = spy.mock.calls.length;
      await get('requirements', who).expect(200);
      return spy.mock.calls.length - before;
    };
    await post('requirements', owner, need()).expect(201);
    await count(owner);
    expect(await count(owner)).toBe(await count(buyer));
    spy.mockRestore();
  });

  it('a report goes to Super Admin only, once per member; the owner never learns of it (Common p3, V3-7)', async () => {
    const listing = await put();
    const told: string[] = [];
    const stop = app.get(LiveEvents).bus.subscribe(admin.id, (e) => told.push(e));
    await post('reports', buyer, { listingId: listing, reason: 'SOLD' }).expect(204);
    stop();
    expect(told).toEqual(['approvals']);
    expect((await get(`properties/${listing}`, buyer).expect(200)).body.reported).toBe(true);
    expect((await post('reports', buyer, { listingId: listing, reason: 'FAKE' }).expect(409)).body.code).toBe('REPORTED_ALREADY');
    const second = await make('Third Person');
    for (const bad of [{ reason: 'OTHER' }, { reason: 'NO' }, { reason: 'FAKE', note: 'x'.repeat(201) }]) await post('reports', second, { listingId: listing, ...bad }).expect(400);
    await post('reports', second, { listingId: listing, reason: 'OTHER', note: 'The photos are of another house' }).expect(204);
    expect((await post('reports', owner, { listingId: listing, reason: 'FAKE' }).expect(409)).body.code).toBe('LISTING_CHANGED');
    await post('reports', buyer, { listingId: await put(owner, { status: 'WAITING', approved_at: null, live_until: null, confirmed_at: null }), reason: 'FAKE' }).expect(404);

    // The owner sees nothing, not even in the database.
    for (const path of [`my-listings/${listing}`, `properties/${listing}`]) expect(JSON.stringify((await get(path, owner).expect(200)).body)).not.toMatch(/another house|Kiran|SOLD/);
    const as = (who: Person) => ({ kind: 'member', userId: who.id, role: 'CUSTOMER' }) as const;
    const database = app.get(DatabaseService);
    expect(await database.run(as(owner), (d) => d.listingReport.count())).toBe(0);
    // Who reported it cannot decide about it.
    expect((await database.run(as(buyer), (d) => d.listingReport.updateMany({ data: { outcome: 'DOWN', doneAt: new Date() } }))).count).toBe(0);
    await get('admin/listings?reported=1', buyer).expect(403);

    const shown = async () => (await get(`admin/listings?reported=1&q=${encodeURIComponent('Meena')}&limit=100`, admin).expect(200)).body.items.filter((l: { id: string }) => l.id === listing);
    expect(await shown()).toMatchObject([{ id: listing, reports: 2 }]);
    const before = (await get('admin/listings/numbers', admin).expect(200)).body.reported;
    expect(before).toBeGreaterThanOrEqual(1);
    expect((await get(`admin/listings/${listing}`, admin).expect(200)).body.reports).toMatchObject([{ reason: 'SOLD', note: null, by: { id: buyer.id, fullName: 'Kiran Joshi' } }, { reason: 'OTHER', note: 'The photos are of another house' }]);

    await post(`admin/listings/${listing}/reports-done`, buyer).expect(403);
    await post(`admin/listings/${listing}/reports-done`, admin).expect(204);
    expect((await post(`admin/listings/${listing}/reports-done`, admin).expect(409)).body.code).toBe('LISTING_CHANGED');
    expect(await shown()).toEqual([]);
    expect((await get('admin/listings/numbers', admin).expect(200)).body.reported).toBe(before - 1);
    expect((await get(`properties/${listing}`, second).expect(200)).body.reported).toBe(true);
    const log = await db.query(`SELECT entity_id FROM audit_logs WHERE action = 'listing.reports_done' AND actor_user_id = $1`, [admin.id]);
    expect(log.rows).toEqual([{ entity_id: owner.id }]);

    // Taken down: its reports are answered with it.
    const bad = await put();
    await post('reports', buyer, { listingId: bad, reason: 'FAKE' }).expect(204);
    await post(`admin/listings/${bad}/reject`, admin, { reason: 'It is sold already' }).expect(204);
    expect((await db.query('SELECT outcome FROM listing_reports WHERE listing_id = $1', [bad])).rows).toEqual([{ outcome: 'DOWN' }]);
  });

  it('ten reports a day', async () => {
    const all = await Promise.all(Array.from({ length: 11 }, () => put()));
    const states: number[] = [];
    for (const listingId of all) states.push((await post('reports', buyer, { listingId, reason: 'SOLD' })).status);
    expect(states).toEqual([...Array(10).fill(204), 409]);
  });

  it('stars: only by somebody who asked, shown from three on, never who gave them', async () => {
    const listing = await put();
    const people = [buyer, await make('Two'), await make('Three')];
    const ids: string[] = [];
    for (const who of people) ids.push(await asked(who, listing));
    for (const bad of [{ stars: 0, points: [] }, { stars: 6, points: [] }, { stars: 4.5, points: [] }, { stars: 5, points: ['NICE'] }]) await post(`enquiries/${ids[0]}/rating`, buyer, bad).expect(400);
    // The owner cannot rate himself or answer with stars.
    await post(`enquiries/${ids[0]}/rating`, owner, { stars: 5, points: [] }).expect(404);
    await post(`enquiries/${ids[0]}/rating`, buyer, { stars: 1, points: ['RUDE'] }).expect(204);
    // Said again: the new one counts, and only words that belong to these stars.
    await post(`enquiries/${ids[0]}/rating`, buyer, { stars: 5, points: ['RUDE', 'POLITE'] }).expect(204);
    expect((await get(`enquiries/${ids[0]}`, buyer).expect(200)).body.rating).toEqual({ stars: 5, points: ['POLITE'], words: null, state: null, reason: null });
    expect((await get(`enquiries/${ids[0]}`, owner).expect(200)).body.rating).toBeNull();
    await post(`enquiries/${ids[1]}/rating`, people[1] ?? buyer, { stars: 4, points: [] }).expect(204);
    expect((await get(`properties/${listing}`, buyer).expect(200)).body.rating).toBeNull();
    await post(`enquiries/${ids[2]}/rating`, people[2] ?? buyer, { stars: 4, points: [] }).expect(204);
    expect((await get(`properties/${listing}`, buyer).expect(200)).body.rating).toEqual({ stars: 4.3, n: 3 });
    const as = (who: Person) => ({ kind: 'member', userId: who.id, role: 'CUSTOMER' }) as const;
    const database = app.get(DatabaseService);
    expect(await database.run(as(owner), (d) => d.rating.count())).toBe(0);
    // Without an enquiry the database refuses, whatever the app would do.
    const stranger = await make('Stranger');
    await expect(database.run(as(stranger), (d) => d.rating.create({ data: { fromId: stranger.id, toId: owner.id, stars: 1 } }))).rejects.toThrow();
  });

  it('"Invite friends": points once the friend did something real, none for the same phone', async () => {
    const mine = async () => (await get('referral', buyer).expect(200)).body;
    const { code } = await mine();
    expect(code).toMatch(/^[A-Z2-9]{10}$/);
    expect((await mine()).code).toBe(code);

    const http = () => request(app.getHttpServer());
    const policyVersion = await livePolicyVersion(db);
    const register = async (referralCode: string, cookie = '') => {
      const email = `friend-${randomUUID()}@example.com`;
      const target = keyedHash(secret, 'otp-target-email', email);
      await db.query(`INSERT INTO otp_challenges (id, purpose, channel, target_hash, code_hash, expires_at, created_at) VALUES ($1, 'REGISTER', 'EMAIL', $2, $3, now() + interval '5 minutes', now())`, [randomUUID(), target, keyedHash(secret, 'otp-code', `${target}:REGISTER:123456`)]);
      const emailProof = (await http().post('/api/v1/otp/email/verify').send({ email, purpose: 'register', code: '123456' }).expect(200)).body.proof;
      const res = await http().post('/api/v1/auth/register').set('Cookie', cookie).send({ role: 'customer', acceptTerms: true, acceptPrivacy: true, policyVersion, fullName: 'New Friend', phone: `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`, city: 'Junagadh', email, emailProof, referralCode });
      expect(res.status).toBeLessThan(300);
      return (await db.query('SELECT id FROM users WHERE email = $1', [email])).rows[0].id as string;
    };
    const friend = await register(code);
    expect(await mine()).toMatchObject({ each: 100, joined: 1, waiting: 1, points: 0 });
    await insert('enquiries', { id: randomUUID(), listing_id: await put(), from_id: friend, to_id: owner.id });
    expect(await mine()).toMatchObject({ joined: 1, waiting: 0, points: 100 });

    // On the phone of the one who invited: counted as a friend, never with points.
    const device = 'd'.repeat(43);
    await db.query(`INSERT INTO devices (id, user_id, kind, fingerprint_hash, label) VALUES ($1, $2, 'PHONE', $3, 'Phone')`, [randomUUID(), buyer.id, keyedHash(secret, 'device', device)]);
    const cheat = await register(code, `aangan_did=${device}`);
    await insert('enquiries', { id: randomUUID(), listing_id: await put(), from_id: cheat, to_id: owner.id });
    expect(await mine()).toMatchObject({ joined: 2, waiting: 0, points: 100 });
    // A code that nobody has never stops a registration.
    await register('ABCDEFGHJK');
    expect((await get('referral', owner).expect(200)).body).toMatchObject({ joined: 0, points: 0 });
  });

  it('two accounts of one person merged: requirements, friends and stars go along', async () => {
    const twin = await make('Meena Shah');
    const listing = await put(twin);
    const id = randomUUID();
    await insert('enquiries', { id, listing_id: listing, from_id: buyer.id, to_id: twin.id });
    await post(`enquiries/${id}/rating`, buyer, { stars: 4, points: [] }).expect(204);
    await post('requirements', twin, need()).expect(201);
    await insert('referrals', { id: randomUUID(), from_id: twin.id, to_id: buyer.id, points: 100 });
    await post(`admin/members/${owner.id}/merge`, admin, { otherId: twin.id, reason: 'Same person' }).expect(204);
    expect((await get('requirements', owner).expect(200)).body.total).toBe(1);
    expect((await get('referral', owner).expect(200)).body).toMatchObject({ joined: 1, points: 100 });
    expect((await db.query('SELECT to_id FROM ratings WHERE from_id = $1', [buyer.id])).rows).toEqual([{ to_id: owner.id }]);
  });
});
