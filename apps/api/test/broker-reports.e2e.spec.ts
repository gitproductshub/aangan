import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { addDays, monthOf, todayDay } from '../src/broker/figures.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const FLAT = '01992000-0000-7000-8000-000000000101';
const now = todayDay();
const noon = (day: string) => `${day}T12:00:00+05:30`;

// Home and the report of a broker (P4 "Baaki: Reports", dashboard; Phase 5.9): counted from what he has, closed to everybody else.
describe('Reports of a broker (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let broker: Person;
  let other: Person;
  const city = randomUUID();
  const cityName = `Hisab ${city.slice(0, 6)}`;

  const get = (path: string, who: Person = broker) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const home = async (query = '', who: Person = broker) => (await get(`broker/dashboard${query}`, who).expect(200)).body;
  const report = async (query = '', who: Person = broker) => (await get(`broker/reports${query}`, who).expect(200)).body;
  /** The app gives its rows ids that follow the time; so do these. */
  let rows = Date.now();
  const nextId = () => `${(rows++).toString(16).padStart(12, '0').replace(/^(.{8})/, '$1-')}-7${randomUUID().slice(15)}`;
  const row = async (table: string, values: Record<string, unknown>): Promise<string> => {
    const all = { id: nextId(), ...values };
    await db.query(`INSERT INTO ${table} (${Object.keys(all).join(', ')}) VALUES (${Object.keys(all).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(all));
    return all.id;
  };
  const make = async (role: 'BROKER' | 'CUSTOMER' | 'STAFF' | 'SUPER_ADMIN' = 'BROKER', since = '2024-05-10') => {
    const who = await memberWithSessions(db, secret, { role, name: 'Hisab Properties' });
    const phone = `98${String(randomInt(100_000_000)).padStart(8, '0')}`;
    await db.query('UPDATE users SET city = $2, phone_encrypted = $3, phone_hash = $4, created_at = $5 WHERE id = $1', [who.id, cityName, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', `${phone}${who.id}`), noon(since)]);
    return who;
  };
  const put = (who: Person = broker, on = now) =>
    row('listings', {
      owner_id: who.id, purpose: 'SELL', status: 'LIVE', type_id: FLAT, city_id: city, area_text: 'Zanzarda Road', address_encrypted: encryptText(secret, 'listing-address', 'B-402, Shanti Flats'),
      size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, sent_at: noon(on), approved_at: noon(on), live_until: new Date(Date.now() + 40 * 86_400_000), confirmed_at: new Date(), updated_at: new Date(),
    });
  /** A closed deal, and what came of its commission: how much, on which day. */
  const deal = async (kind: string, on: string, fee: number, paid: [number, string][] = [], who: Person = broker) => {
    const id = await row('broker_deals', { broker_id: who.id, kind, name_encrypted: encryptText(secret, 'broker-book', 'Ramesh Zinzuvadia'), search_keys: [], stage: 'DONE', stage_at: noon(on), amount: 100_000, fee_kind: 'AMOUNT', fee, fee_total: fee, received: paid.reduce((n, [a]) => n + a, 0), updated_at: new Date() });
    for (const [amount, day] of paid) await row('broker_deal_payments', { broker_id: who.id, deal_id: id, amount, paid_on: day });
    return id;
  };
  const enquiry = async (listing: string, on = now, visit: object = {}, to: Person = broker) => {
    const from = await memberWithSessions(db, secret, { role: 'CUSTOMER', name: 'Asker' });
    return row('enquiries', { listing_id: listing, from_id: from.id, to_id: to.id, created_at: noon(on), updated_at: new Date(), ...visit });
  };

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, cityName]);
  });
  beforeEach(async () => {
    [broker, other] = [await make(), await make()];
  });
  afterAll(async () => {
    await db.query('DELETE FROM enquiries WHERE listing_id IN (SELECT id FROM listings WHERE city_id = $1)', [city]);
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = $1', [city]);
    await db.end();
    await app.close();
  });

  it('a new broker: noughts, no property, and he looks back to the year he came', async () => {
    expect(await home()).toEqual({
      period: 'month', year: Number(now.slice(0, 4)), since: 2024, earned: [0, 0], points: expect.any(Array), top: null, recent: [], fees: { total: 0, came: 0 },
      stats: { enquiries: [0, 0], visits: [0, 0], listings: [0, 0], deals: [0, 0] },
    });
    const { since, months, asked } = await report();
    expect({ since, asked }).toEqual({ since: 2024, asked: [] });
    expect(months[0]).toEqual({ month: expect.stringMatching(/-04-01$/), earned: 0, enquiries: 0, visits: 0, listings: 0, customers: 0, agreements: 0, deals: { BUY: { n: 0, fee: 0 }, SELL: { n: 0, fee: 0 }, RENT: { n: 0, fee: 0 } } });
  });

  it('commission counts on the day it came, not on the day of the deal; a deleted deal not at all', async () => {
    const before = monthOf(now, -1);
    await deal('BUY', addDays(now, -70), 50_000, [[20_000, now], [5_000, before]]);
    const gone = await deal('SELL', now, 9_000, [[9_000, now]]);
    await db.query('UPDATE broker_deals SET deleted_at = now() WHERE id = $1', [gone]);
    const month = await home('?period=month');
    expect(month).toMatchObject({ earned: [20_000, 5_000], fees: { total: 50_000, came: 25_000 }, stats: { deals: [0, 0] } });
    expect(month.points).toHaveLength(6);
    expect(month.points.slice(-2)).toEqual([{ day: before, amount: 5_000 }, { day: monthOf(now), amount: 20_000 }]);
    const today = await home('?period=today');
    expect(today).toMatchObject({ earned: [20_000, 0], points: { length: 6 } });
    expect(today.points.at(-1)).toEqual({ day: now, amount: 20_000 });
  });

  it('this week: Monday to Sunday, the days to come are empty', async () => {
    const { points } = await home('?period=week');
    expect(points).toHaveLength(7);
    for (const { day, amount } of points) expect(amount).toBe(day > now ? null : 0);
  });

  it('an older year; never before he came and never to come', async () => {
    await deal('BUY', '2025-02-10', 30_000, [[30_000, '2025-02-14']]);
    await deal('RENT', '2024-06-01', 8_000, [[8_000, '2024-06-02']]);
    const old = await home('?period=year&year=2025');
    expect(old).toMatchObject({ year: 2025, earned: [30_000, 8_000], stats: { deals: [1, 1] } });
    expect(old.points[1]).toEqual({ day: '2025-02-01', amount: 30_000 });
    expect(await home('?period=year&year=2010')).toMatchObject({ year: 2024, earned: [8_000, 0] });
    expect((await home('?period=year&year=2999')).year).toBe(Number(now.slice(0, 4)));
    // Commission of a time before he came to Aangan, written down later: he can look back to it.
    await deal('BUY', '2023-08-01', 4_000, [[4_000, '2023-08-01']]);
    expect((await home()).since).toBe(2023);
  });

  it('enquiries, visits, properties and deals of this month against the last; a visit that was called off does not count', async () => {
    const [mine, better] = [await put(), await put(broker, monthOf(now, -1))];
    await enquiry(mine, monthOf(now, -1));
    await enquiry(better, now, { visit_at: noon(now), visit_state: 'AGREED', visit_by: 'FROM' });
    await enquiry(better, now, { visit_at: noon(now), visit_state: 'OFF', visit_by: 'FROM' });
    const customer = await row('broker_customers', { broker_id: broker.id, name_encrypted: encryptText(secret, 'broker-book', 'Geeta'), search_keys: [], purpose: 'SELL', status: 'NEW', updated_at: new Date() });
    await row('broker_visits', { broker_id: broker.id, customer_id: customer, at: noon(now), state: 'DONE', listing_id: better });
    await row('broker_visits', { broker_id: broker.id, customer_id: customer, at: noon(now), state: 'OFF', listing_id: better });
    await deal('SELL', now, 1_000);
    const found = await home('?period=month');
    expect(found.stats).toEqual({ enquiries: [2, 1], visits: [2, 0], listings: [1, 1], deals: [1, 0] });
    expect(found.recent).toHaveLength(3);
    expect(found.recent[0]).toMatchObject({ side: 'in', name: 'Asker', status: 'NEW', fresh: true, property: { id: better } });
    // The property most people ask about, with its own numbers; never the full address.
    expect(found.top).toMatchObject({ property: { id: better, mine: true }, enquiries: 2, visits: 2 });
    expect(JSON.stringify(found)).not.toMatch(/Shanti|Zinzuvadia|Geeta/);
  });

  it('the report: April to March, per month, sale and rent never in one sum', async () => {
    const listing = await put();
    await enquiry(listing, '2025-04-02');
    await enquiry(listing, '2025-03-31');
    await deal('BUY', '2025-04-05', 40_000, [[10_000, '2025-04-30'], [30_000, '2026-03-31']]);
    await deal('RENT', '2025-04-20', 9_000);
    await deal('RENT', '2026-04-01', 7_000);
    const year = await report('?year=2025');
    expect(year.year).toBe(2025);
    expect(year.months.map((m: { month: string }) => m.month)).toEqual(['2025-04-01', '2025-05-01', '2025-06-01', '2025-07-01', '2025-08-01', '2025-09-01', '2025-10-01', '2025-11-01', '2025-12-01', '2026-01-01', '2026-02-01', '2026-03-01']);
    expect(year.months[0]).toMatchObject({ earned: 10_000, enquiries: 1, deals: { BUY: { n: 1, fee: 40_000 }, SELL: { n: 0, fee: 0 }, RENT: { n: 1, fee: 9_000 } } });
    expect(year.months[11].earned).toBe(30_000);
    expect(year.asked).toEqual([{ property: expect.objectContaining({ id: listing }), n: 1 }]);
    // The running year ends with this month.
    expect((await report()).months.at(-1).month).toBe(monthOf(now));
  });

  it('nobody else: another broker sees only his own noughts, every other role is refused', async () => {
    await enquiry(await put());
    await deal('BUY', now, 5_000, [[5_000, now]]);
    expect(await home('', other)).toMatchObject({ earned: [0, 0], fees: { total: 0, came: 0 }, top: null, recent: [], stats: { enquiries: [0, 0], listings: [0, 0], deals: [0, 0] } });
    expect((await report('', other)).months.at(-1)).toMatchObject({ earned: 0, enquiries: 0 });
    for (const role of ['CUSTOMER', 'STAFF', 'SUPER_ADMIN'] as const) {
      const who = await make(role);
      for (const path of ['broker/dashboard', 'broker/reports']) await get(path, who).expect(403);
    }
    for (const bad of ['dashboard?period=ever', 'dashboard?year=x', 'reports?year=1']) await get(`broker/${bad}`).expect(400);
  });

  it('asks the database as often for much as for nothing (no N+1)', async () => {
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async (path: string) => {
      const before = spy.mock.calls.length;
      await get(path).expect(200);
      return spy.mock.calls.length - before;
    };
    const one = await put();
    await enquiry(one);
    await count('broker/reports');
    const paths = ['broker/dashboard?period=year', 'broker/reports'];
    const few = [await count(paths[0] ?? ''), await count(paths[1] ?? '')];
    for (let i = 0; i < 6; i++) {
      await enquiry(await put());
      await deal('BUY', addDays(now, -30 * i), 1_000, [[500, now]]);
    }
    expect([await count(paths[0] ?? ''), await count(paths[1] ?? '')]).toEqual(few);
    spy.mockRestore();
  });
});
