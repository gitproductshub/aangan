import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { monthOf, todayDay } from '../src/broker/figures.js';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { encryptText } from '../src/common/crypto.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const INTERIOR = '01992000-0000-7000-8000-000000000203';

// Home of a vendor (P6; Phase 8.8): counted from what is there, closed to everybody else.
describe('Dashboard of a vendor (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let vendor: Person;
  let shop: string;
  let n = 0;

  const get = (path: string, who: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (role: string, name: string, status = 'ACTIVE') => {
    const person = await memberWithSessions(db, secret, { role, name, status });
    await db.query('UPDATE users SET phone_encrypted = $2, city = $3 WHERE id = $1', [person.id, encryptText(secret, 'phone', `+9198250${String(++n).padStart(5, '0')}`), 'Junagadh']);
    return person;
  };
  const open = async (who: Person, name: string): Promise<string> => {
    await post('vendor/shop', who, { name, address: '12, Station Road', opensAt: null, closesAt: null, closedDays: [], categoryIds: [INTERIOR], areaIds: [] }).expect(204);
    return (await get('vendor/shop', who).expect(200)).body.publicId;
  };
  const ask = async (shopId = shop, at?: Date) => {
    const customer = await make('CUSTOMER', `Kiran ${n}`);
    const { id } = (await post('enquiries', customer, { shopId, words: 'Two rooms' }).expect(200)).body;
    if (at) await db.query('UPDATE enquiries SET created_at = $2 WHERE id = $1', [id, at]);
    return { id, customer };
  };
  const board = async (who = vendor) => (await get('vendor/dashboard', who).expect(200)).body;

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    vi.spyOn(app.get(CaptchaService), 'verify').mockResolvedValue({ human: true, reasons: [] });
  });
  beforeEach(async () => {
    vendor = await make('VENDOR', 'Ramesh Soni');
    shop = await open(vendor, 'Soni Interiors');
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await db.end();
    await app.close();
  });

  it('a new shop: six months of nothing, the running one last', async () => {
    const now = todayDay();
    expect(await board()).toEqual({
      months: [-5, -4, -3, -2, -1, 0].map((k) => ({ month: monthOf(now, k), n: 0 })),
      latest: [],
      works: { items: [], total: 0 },
      stars: { n: 0, stars: null },
      shop: { services: 0, photos: 0, videos: 0, badge: { verified: null, waiting: null, refused: null } },
    });
  });

  it('enquiries in the month they came, as in India; the five newest without a number; what is deleted does not count', async () => {
    const [first, before] = [monthOf(todayDay()), monthOf(todayDay(), -1)];
    // The first minute of the month in India is still the month before in London.
    await ask(shop, new Date(`${first}T00:01:00+05:30`));
    await ask(shop, new Date(new Date(`${first}T00:00:00+05:30`).getTime() - 60_000));
    await ask(shop, new Date(`${monthOf(todayDay(), -6)}T12:00:00+05:30`));
    for (let i = 0; i < 4; i++) await ask();
    await ask(await open(await make('VENDOR', 'Rival'), 'Rival Interiors'));
    const seen = await board();
    expect(seen.months.map((m: { n: number }) => m.n)).toEqual([0, 0, 0, 0, 1, 5]);
    expect(seen.months[4].month).toBe(before);
    expect(seen.latest).toHaveLength(5);
    expect(seen.latest[0]).toMatchObject({ side: 'in', words: 'Two rooms', fresh: true, status: 'NEW' });
    expect(JSON.stringify(seen)).not.toMatch(/\+91|@|Rival/);

    const made = (await post('vendor/services', vendor, { name: 'Wall paint', about: null, rate: 18, unit: 'SQFT' }).expect((r) => expect(r.status).toBeLessThan(300))).body;
    await post('vendor/services', vendor, { name: 'Wardrobe', about: null, rate: null, unit: null }).expect((r) => expect(r.status).toBeLessThan(300));
    await post(`vendor/services/${made.id}/remove`, vendor).expect(204);
    await db.query(`INSERT INTO vendor_files (id, shop_id, kind, position, bytes, deleted_at) SELECT gen_random_uuid(), $1, 'PHOTO', k, 5, CASE WHEN k = 3 THEN now() END FROM generate_series(1, 3) k`, [shop]);
    await post('vendor/shop/badge', vendor).expect((r) => expect(r.status).toBeLessThan(300));
    expect((await board()).shop).toMatchObject({ services: 1, photos: 2, videos: 0, badge: { verified: null, waiting: expect.stringContaining('Soni Interiors') } });
  });

  it('only a vendor who may work now', async () => {
    for (const role of ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'STAFF', 'SUPER_ADMIN']) await get('vendor/dashboard', await make(role, role)).expect(403);
    await request(app.getHttpServer()).get('/api/v1/vendor/dashboard').expect(401);
    await db.query(`UPDATE users SET status = 'DEMO', demo_ends_at = now() + interval '1 day' WHERE id = $1`, [vendor.id]);
    await board();
    await db.query(`UPDATE users SET demo_ends_at = now() - interval '1 second' WHERE id = $1`, [vendor.id]);
    await get('vendor/dashboard', vendor).expect(403);
  });

  it('asks the database as often for much as for nothing (no N+1)', async () => {
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async () => {
      const before = spy.mock.calls.length;
      await board();
      return spy.mock.calls.length - before;
    };
    await ask();
    await count();
    const few = await count();
    for (let i = 0; i < 6; i++) await ask();
    expect(await count()).toBe(few);
    spy.mockRestore();
  });
});
