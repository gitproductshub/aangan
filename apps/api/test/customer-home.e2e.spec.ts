import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const FLAT = '01992000-0000-7000-8000-000000000101';
const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY);

// Home of a customer: the dashboard (owner rule 22 Dec; Phase 3.10). Only the member's own numbers, all of them real.
describe('Dashboard of a customer (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let me: Person;
  let other: Person;
  const city = randomUUID();
  const elsewhere = randomUUID();
  const name = `Homepur ${city.slice(0, 6)}`;

  const get = (path: string, who: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const board = async (who = me) => (await get('customer/home', who).expect(200)).body;
  const insert = async (table: string, row: Record<string, unknown>) => {
    const keys = Object.keys(row);
    await db.query(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
    return row.id as string;
  };
  const put = (owner: Person, more: Record<string, unknown> = {}) =>
    insert('listings', { id: randomUUID(), owner_id: owner.id, purpose: 'SELL', status: 'LIVE', type_id: FLAT, city_id: city, area_text: 'Zanzarda Road', size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, sent_at: inDays(-1), approved_at: inDays(-1), live_until: inDays(50), confirmed_at: new Date(), updated_at: new Date(), ...more });
  const enquiry = (listing: string, from: Person, to: Person, more: Record<string, unknown> = {}) => insert('enquiries', { id: randomUUID(), listing_id: listing, from_id: from.id, to_id: to.id, ...more });

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    for (const [id, text] of [[city, name], [elsewhere, `Farpur ${city.slice(0, 6)}`]]) await db.query(`INSERT INTO list_entries (id, kind, name_en, name_hi, updated_at) VALUES ($1, 'CITY', $2, 'होमपुर', now())`, [id, text]);
  });
  beforeEach(async () => {
    await db.query('DELETE FROM listings WHERE city_id IN ($1, $2)', [city, elsewhere]);
    [me, other] = [await memberWithSessions(db, secret, { role: 'CUSTOMER', name: 'Kiran Joshi' }), await memberWithSessions(db, secret, { role: 'CUSTOMER', name: 'Meena Shah' })];
    await db.query('UPDATE users SET city = $2 WHERE id = $1', [me.id, name.toUpperCase()]);
  });
  afterAll(async () => {
    await db.query('DELETE FROM listings WHERE city_id IN ($1, $2)', [city, elsewhere]);
    await db.query('DELETE FROM requirements WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id IN ($1, $2)', [city, elsewhere]);
    await db.end();
    await app.close();
  });

  it('a new member: his city, and zeros', async () => {
    expect(await board()).toEqual({
      city: { en: name, hi: 'होमपुर', gu: null },
      fresh: { SELL: 0, RENT: 0 },
      newest: { SELL: [], RENT: [] },
      saved: 0,
      needs: { open: 0, fits: 0 },
      mine: { SELL: { live: 0, waiting: 0 }, RENT: { live: 0, waiting: 0 } },
      waiting: { in: 0, out: 0 },
      asked: 0,
      visits: [],
      latest: [],
    });
  });

  it('new properties of others in his city; his own ones apart; saved ones that are still open', async () => {
    const sale = await put(other);
    const old = await put(other, { approved_at: inDays(-8) });
    const rent = await put(other, { purpose: 'RENT', price: 12_000 });
    await put(other, { city_id: elsewhere });
    await put(other, { status: 'WAITING', approved_at: null, live_until: null, confirmed_at: null });
    await put(me);
    await put(me, { status: 'WAITING', approved_at: null, live_until: null, confirmed_at: null });
    await put(me, { purpose: 'RENT', deleted_at: new Date() });
    for (const id of [sale, old]) await insert('saved_listings', { id: randomUUID(), user_id: me.id, listing_id: id });
    await db.query(`UPDATE listings SET deleted_at = now() WHERE id = $1`, [await put(other).then(async (id) => (await insert('saved_listings', { id: randomUUID(), user_id: me.id, listing_id: id }), id))]);
    const home = await board();
    expect(home).toMatchObject({ fresh: { SELL: 1, RENT: 1 }, saved: 2, mine: { SELL: { live: 1, waiting: 1 }, RENT: { live: 0, waiting: 0 } } });
    expect(home.newest.SELL.map((l: { id: string }) => l.id)).toEqual([sale, old]);
    expect(home.newest.RENT.map((l: { id: string }) => l.id)).toEqual([rent]);
    expect(JSON.stringify(home)).not.toContain('Meena');
  });

  it('a requirement: every property that fits counts once', async () => {
    await put(other);
    await put(other, { price: 6_000_000 });
    const need = (max: number) => insert('requirements', { id: randomUUID(), user_id: me.id, purpose: 'SELL', type_id: FLAT, city_id: city, max, updated_at: new Date() });
    await need(5_000_000);
    await need(4_600_000);
    expect((await board()).needs).toEqual({ open: 2, fits: 1 });
    expect((await board(other)).needs).toEqual({ open: 0, fits: 0 });
  });

  it('visits of both sides with the next one first; who asked last; what waits for an answer', async () => {
    const [mine, his] = [await put(me), await put(other)];
    const third = await memberWithSessions(db, secret, { role: 'CUSTOMER', name: 'Ravi Vyas' });
    const later = await enquiry(mine, other, me, { visit_at: inDays(3), visit_state: 'ASKED', visit_by: 'FROM' });
    const soon = await enquiry(his, me, other, { visit_at: inDays(1), visit_state: 'AGREED', visit_by: 'TO' });
    await enquiry(mine, third, me, { status: 'CLOSED', visit_at: inDays(2), visit_state: 'OFF', visit_by: 'FROM' });
    const home = await board();
    expect(home.visits.map((v: { id: string; side: string }) => [v.id, v.side])).toEqual([[soon, 'out'], [later, 'in']]);
    expect(home.latest.map((l: { id: string; name: string }) => [l.id, l.name])).toEqual([[later, 'Meena Shah']]);
    expect(home).toMatchObject({ waiting: { in: 1, out: 0 }, asked: 1 });
  });

  it('only a customer; it asks the database as often with a full Home as with an almost empty one (no N+1)', async () => {
    for (const role of ['BROKER', 'STAFF', 'SUPER_ADMIN']) await get('customer/home', await memberWithSessions(db, secret, { role })).expect(403);
    await request(app.getHttpServer()).get('/api/v1/customer/home').expect(401);
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async () => {
      const before = spy.mock.calls.length;
      await board();
      return spy.mock.calls.length - before;
    };
    const fill = async () => {
      await put(other);
      await put(other, { purpose: 'RENT' });
      await enquiry(await put(me), other, me, { visit_at: inDays(1), visit_state: 'ASKED', visit_by: 'FROM' });
      await insert('requirements', { id: randomUUID(), user_id: me.id, purpose: 'SELL', type_id: FLAT, city_id: city, max: 5_000_000, updated_at: new Date() });
    };
    await fill();
    await count();
    const one = await count();
    for (let i = 0; i < 4; i++) await fill();
    expect(await count()).toBe(one);
    spy.mockRestore();
  });
});
