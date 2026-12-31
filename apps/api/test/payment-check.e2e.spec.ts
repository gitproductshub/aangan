import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { NEWS_TEXTS } from '../src/news/news-texts.js';
import { NewsSenderService } from '../src/news/news-sender.service.js';
import { BillClock } from '../src/payments/bill-clock.service.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const utr = () => String(100_000_000_000 + Math.floor(Math.random() * 899_999_999_999));
const CHECK = '/app/settings/payment?show=check';

// "UPI check" (V5-18; Phase 11.5): Super Admin looks into the bank app and says whether the money is there.
describe('Payment received / Not received (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;

  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Person) => http().get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}, key: string = randomUUID()) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', key).send(body);
  const make = (role = 'BROKER', status = 'ACTIVE') => memberWithSessions(db, secret, { role, status });
  const demo = async (days: number) => {
    const who = await make('BROKER', 'DEMO');
    await db.query(`UPDATE users SET demo_started_at = now() - interval '7 days', demo_ends_at = now() + $2::int * interval '24 hours' WHERE id = $1`, [who.id, days]);
    return who;
  };
  const pay = async (who: Person, tier = 'BASIC', number = utr()) => {
    const { id } = (await post('my-bills', who, { tier }).expect(200)).body as { id: string };
    await post(`my-bills/${id}/sent`, who, { utr: number }).expect(204);
    return id;
  };
  const bill = async (who: Person, id: string) => (await get(`my-bills/${id}`, who).expect(200)).body;
  const found = (id: string) => post(`admin/payments/${id}/found`, admin);
  const missing = (id: string, reason = 'Not in the bank') => post(`admin/payments/${id}/not-found`, admin, { reason });
  const plansOf = async (who: Person) => (await db.query('SELECT tier, state, starts_at, ends_at FROM subscriptions WHERE user_id = $1 ORDER BY starts_at, id', [who.id])).rows as { tier: string; state: string; starts_at: Date; ends_at: Date }[];
  const has = (who: Person, tier: string, from: number, to: number) =>
    db.query(`INSERT INTO subscriptions (user_id, role, tier, terms, starts_at, ends_at) VALUES ($1, 'BROKER', $2, '{"name":{"en":"x","hi":"x","gu":"x"},"price":1,"days":30,"limits":{}}', now() + $3::int * interval '1 day', now() + $4::int * interval '1 day')`, [who.id, tier, from, to]);
  const status = async (who: Person) => (await get('auth/session', who).expect(200)).body.member.status as string;
  const kinds = async (who: Person) => (await db.query('SELECT kind, link FROM news WHERE user_id = $1 ORDER BY id', [who.id])).rows as { kind: string; link: string }[];
  const listed = async (query = '') => (await get(`admin/payments/check?limit=100${query}`, admin).expect(200)).body as { items: Record<string, unknown>[]; total: number };
  const inDays = (at: Date) => Math.round((at.getTime() - Date.now()) / DAY) + 0;

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    await db.query(`DELETE FROM platform_settings WHERE key LIKE 'payment.%' OR key LIKE 'plans.%'`);
    await db.query(`INSERT INTO platform_settings (key, value, updated_at) VALUES ('payment.upi', '{"id":"aangan.real@okhdfcbank","name":"Aangan"}', now())`);
    app = await createApp(config);
    await app.init();
    admin = await make('SUPER_ADMIN');
  });
  afterAll(async () => {
    await db.query(`DELETE FROM platform_settings WHERE key LIKE 'payment.%'`);
    await db.end();
    await app.close();
  });

  it('received: the plan stays for all its days from the hour it began; the member hears it; it is final and done once', async () => {
    const who = await demo(3);
    const id = await pay(who, 'NORMAL');
    const row = (await listed()).items.find((r) => r.id === id);
    expect(row).toMatchObject({ state: 'WAITING', member: { id: who.id, role: 'BROKER' }, tier: 'NORMAL', paise: 59_900, days: 30, utr: (await bill(who, id)).transactionId, photo: false, decidedAt: null });
    expect(new Date(String(row?.until)).getTime() - Date.now()).toBeGreaterThan(23 * HOUR);

    const answers = await Promise.all(Array.from({ length: 10 }, () => found(id)));
    expect(answers.map((r) => r.status).sort()).toEqual([204, ...Array<number>(9).fill(409)]);
    expect(answers.find((r) => r.status === 409)?.body.code).toBe('BILL_DECIDED');
    const plans = await plansOf(who);
    expect(plans.map((p) => [p.tier, p.state])).toEqual([['NORMAL', 'FIXED']]);
    expect(plans[0]!.ends_at.getTime() - plans[0]!.starts_at.getTime()).toBe(30 * DAY);
    expect(await status(who)).toBe('ACTIVE');
    expect(await bill(who, id)).toMatchObject({ state: 'PAID', runs: true });
    expect((await get('my-plan', who).expect(200)).body.plan).toMatchObject({ tier: 'NORMAL', provisional: false });
    expect(await kinds(who)).toContainEqual({ kind: 'ACCOUNT.PAID', link: `/app/plan/${id}` });
    expect((await missing(id).expect(409)).body.code).toBe('BILL_DECIDED');
    // It stays on the list for a week, under the open ones.
    expect((await listed()).items.find((r) => r.id === id)).toMatchObject({ state: 'PAID', until: null, decidedAt: expect.any(String) });
    expect((await db.query(`SELECT action, details FROM audit_logs WHERE entity_id = $1 AND action LIKE 'payment.%'`, [who.id])).rows).toEqual([{ action: 'payment.found', details: { bill: row?.number } }]);
  });

  it('not received: the plan is off at once, the demo is what it was, the member reads why; found after all, it runs from then', async () => {
    const [inDemo, over] = [await demo(3), await demo(-2)];
    const [one, two] = [await pay(inDemo), await pay(over)];
    await post(`admin/payments/${one}/not-found`, admin, {}).expect(400);
    await missing(one, 'This number is not in our bank').expect(204);
    await missing(two).expect(204);
    expect((await missing(two).expect(409)).body.code).toBe('BILL_DECIDED');
    expect(await bill(inDemo, one)).toMatchObject({ state: 'REFUSED', reason: 'This number is not in our bank', runs: false });
    expect([await status(inDemo), await status(over)]).toEqual(['DEMO', 'DEMO_EXPIRED']);
    expect((await plansOf(over)).map((p) => p.state)).toEqual(['OFF']);
    expect(await kinds(inDemo)).toContainEqual({ kind: 'ACCOUNT.PAY_REFUSED', link: `/app/plan/${one}` });

    await found(two).expect(204);
    expect((await plansOf(over)).map((p) => [p.state, inDays(p.ends_at)])).toEqual([['OFF', 1], ['FIXED', 30]]);
    expect(await status(over)).toBe('ACTIVE');
    expect(await bill(over, two)).toMatchObject({ state: 'PAID', reason: null });
  });

  it('24 hours without a look: the member hears it, it still waits on the list, and received later it runs for all its days', async () => {
    const who = await demo(-1);
    const id = await pay(who);
    await app.get(BillClock).tick(new Date(Date.now() + 25 * HOUR));
    expect((await bill(who, id)).state).toBe('EXPIRED');
    expect((await kinds(who)).at(-1)).toEqual({ kind: 'ACCOUNT.PAY_LATE', link: `/app/plan/${id}` });
    expect((await listed()).items.find((r) => r.id === id)).toMatchObject({ state: 'EXPIRED', until: null });
    await found(id).expect(204);
    expect((await plansOf(who)).map((p) => [p.state, inDays(p.ends_at)])).toEqual([['OFF', 1], ['FIXED', 30]]);
    expect(await status(who)).toBe('ACTIVE');
  });

  it('a bigger plan over a smaller one: what was left of the smaller one goes on after it; the same plan begins after its last day', async () => {
    const [up, again] = [await make(), await make()];
    await has(up, 'BASIC', -10, 20);
    await has(up, 'BASIC', 20, 50);
    await found(await pay(up, 'PREMIUM')).expect(204);
    expect((await plansOf(up)).map((p) => [p.tier, inDays(p.starts_at), inDays(p.ends_at)])).toEqual([['BASIC', -10, 50], ['PREMIUM', 0, 30], ['BASIC', 50, 80]]);
    expect((await get('my-plan', up).expect(200)).body.plan.tier).toBe('PREMIUM');

    await has(again, 'BASIC', -10, 20);
    const id = await pay(again);
    await found(id).expect(204);
    expect((await plansOf(again)).map((p) => [inDays(p.starts_at), inDays(p.ends_at)])).toEqual([[-10, 20], [20, 50]]);
    expect(await bill(again, id)).toMatchObject({ state: 'PAID', runs: false });
  });

  it('three payments that were not there: the next plan starts only when the money was seen; after one that was, 24 hours again', async () => {
    const who = await demo(3);
    for (let i = 0; i < 3; i++) {
      const id = await pay(who);
      expect((await plansOf(who)).filter((p) => p.state === 'PROVISIONAL'), `payment ${i + 1}`).toHaveLength(1);
      await missing(id).expect(204);
    }
    const { id } = (await post('my-bills', who, { tier: 'BASIC' }).expect(200)).body as { id: string };
    expect(await bill(who, id)).toMatchObject({ state: 'NEW', trusted: false });
    await post(`my-bills/${id}/sent`, who, { utr: utr() }).expect(204);
    expect((await plansOf(who)).filter((p) => p.state !== 'OFF')).toEqual([]);
    expect(await status(who)).toBe('DEMO');
    expect((await listed()).items.find((r) => r.id === id)).toMatchObject({ state: 'WAITING', until: null });
    await found(id).expect(204);
    expect((await plansOf(who)).filter((p) => p.state !== 'OFF').map((p) => [p.state, inDays(p.ends_at)])).toEqual([['FIXED', 30]]);
    const next = (await post('my-bills', who, { tier: 'PREMIUM' }).expect(200)).body as { id: string };
    expect(await bill(who, next.id)).toMatchObject({ trusted: true });
  });

  it('a number that was not found and that somebody else used since counts for one only', async () => {
    const [first, second] = [await make(), await make()];
    const number = utr();
    const one = await pay(first, 'BASIC', number);
    await missing(one).expect(204);
    const theirs = await pay(second, 'BASIC', number);
    expect((await found(one).expect(409)).body.code).toBe('UTR_USED');
    await found(theirs).expect(204);
    expect((await plansOf(first)).map((p) => p.state)).toEqual(['OFF']);
  });

  it('the list: the longest waiting on top, the decided ones below, page by page the same lines; one of a test account never between them', async () => {
    const all = (await listed()).items;
    const open = all.filter((r) => ['WAITING', 'EXPIRED'].includes(String(r.state)));
    expect(all.slice(0, open.length)).toEqual(open);
    expect(open.map((r) => r.sentAt)).toEqual(open.map((r) => r.sentAt).sort());
    const decided = all.slice(open.length).map((r) => String(r.decidedAt));
    expect(decided).toEqual([...decided].sort().reverse());
    while ((await listed()).total <= 24) await pay(await make());
    const { items, total } = await listed();
    const page = async (query: string) => (await get(`admin/payments/check?limit=10${query}`, admin).expect(200)).body.items.map((r: { id: string }) => r.id);
    expect(await page('')).toEqual(items.slice(0, 10).map((r) => r.id));
    expect(await page(`&cursor=${String(items[9]!.id)}`)).toEqual(items.slice(10, 20).map((r) => r.id));
    expect(await page(`&cursor=${String(items[10]!.id)}&back=1`)).toEqual(items.slice(0, 10).map((r) => r.id));
    expect(await page('&end=1')).toEqual(items.slice(-(total % 10 || 10)).map((r) => r.id));
    expect((await get('admin/payments/waiting', admin).expect(200)).body.waiting).toBe(items.filter((r) => ['WAITING', 'EXPIRED'].includes(String(r.state))).length);

    const id = '01992900-0000-7000-8000-000000000055'; // Test Vendor 5, in a demo
    const res = await post('admin/test-panel/open', admin, { id }).expect(204);
    const tester: Person = { id, sessionIds: [], cookies: [`${admin.cookies[0]}; ${String((res.headers['set-cookie'] as unknown as string[])[0]).split(';')[0]}`] };
    const bought = await pay(tester);
    expect((await listed()).items.some((r) => r.id === bought)).toBe(false);
    expect((await listed('&test=1')).items.map((r) => r.id)).toContain(bought);
    expect((await get('admin/todo?kind=payment&limit=100', admin).expect(200)).body.items.some((r: { id: string }) => r.id === bought)).toBe(false);
    await found(bought).expect(204);
    expect((await get('my-plan', tester).expect(200)).body.plan).toMatchObject({ tier: 'BASIC', provisional: false });
  });

  it('"To do today" has every payment that waits, until somebody looked', async () => {
    const id = await pay(await make());
    const todo = async () => (await get('admin/todo?kind=payment&limit=100', admin).expect(200)).body.items.map((r: { id: string }) => r.id) as string[];
    expect(await todo()).toContain(id);
    expect((await get('admin/todo/counts', admin).expect(200)).body.payment).toBe((await get('admin/payments/waiting', admin).expect(200)).body.waiting);
    await found(id).expect(204);
    expect(await todo()).not.toContain(id);
  });

  it('Super Admin hears of each payment, and once a day of those that still wait', async () => {
    await db.query('DELETE FROM news WHERE user_id = $1', [admin.id]);
    const who = await make();
    await pay(who);
    expect(await kinds(admin)).toEqual([{ kind: 'WORK.PAYMENT', link: CHECK }]);
    // Only by day in India, and only when one waits for three hours: the clock of the database cannot be moved, so the row is looked at with its function.
    const hour = Number((await db.query(`SELECT EXTRACT(hour FROM now() AT TIME ZONE 'Asia/Kolkata')::int AS h`)).rows[0].h);
    await db.query('ALTER TABLE payments DISABLE TRIGGER payments_guard');
    await db.query(`UPDATE payments SET sent_at = now() - interval '4 hours' WHERE user_id = $1`, [who.id]);
    await db.query('ALTER TABLE payments ENABLE TRIGGER payments_guard');
    await app.get(NewsSenderService).askClock();
    await app.get(NewsSenderService).askClock();
    const n = (await get('admin/payments/waiting', admin).expect(200)).body.waiting as number;
    const told = (await db.query(`SELECT number, link FROM news WHERE user_id = $1 AND kind = 'WORK.PAYMENTS'`, [admin.id])).rows;
    expect(told).toEqual(hour >= 9 && hour <= 20 ? [{ number: n, link: CHECK }] : []);
    for (const kind of ['WORK.PAYMENT', 'WORK.PAYMENTS', 'ACCOUNT.PAID', 'ACCOUNT.PAY_REFUSED', 'ACCOUNT.PAY_LATE'] as const) expect(NEWS_TEXTS[kind]).toBeDefined();
  });

  it('nobody else: not a member, not staff, not without a login; what is not a payment is not there', async () => {
    const id = await pay(await make());
    const { id: untouched } = (await post('my-bills', await make(), { tier: 'BASIC' }).expect(200)).body as { id: string };
    for (const role of ['BROKER', 'STAFF']) {
      const other = await make(role);
      await get('admin/payments/check', other).expect(403);
      await post(`admin/payments/${id}/found`, other).expect(403);
      await post(`admin/payments/${id}/not-found`, other, { reason: 'No money' }).expect(403);
      await get(`admin/payments/${id}/photo/small`, other).expect(403);
    }
    await http().get('/api/v1/admin/payments/check').expect(401);
    await get(`admin/payments/${id}/photo/small`, admin).expect(404);
    await found(randomUUID()).expect(404);
    // A bill that nobody paid cannot be called paid.
    expect((await found(untouched).expect(409)).body.code).toBe('BILL_CLOSED');
  });
});
