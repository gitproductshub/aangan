import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { type INestApplication, Logger } from '@nestjs/common';
import { isUtr, SAMPLE_UPI } from '@aangan/validation';
import pg from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { BillClock } from '../src/payments/bill-clock.service.js';
import { PLAN_DEFAULTS } from '../src/plans/plan-defaults.js';
import { startOf } from '../src/payments/plan-days.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
/** A number that nobody has used. */
const utr = () => String(100_000_000_000 + Math.floor(Math.random() * 899_999_999_999));

describe('the number of a payment, and when a plan begins', () => {
  it('12 digits, nothing else', () => {
    expect(isUtr('412345678901')).toBe(true);
    for (const wrong of ['41234567890', '4123456789012', '41234567890a', ' 412345678901', '000000000000', '777777777777', 412345678901, null]) expect(isUtr(wrong), String(wrong)).toBe(false);
  });
  it('at once over a smaller plan; after the last day of the same or a bigger one', () => {
    const now = new Date('2027-01-10T10:00:00Z');
    const row = (tier: string, from: number, to: number) => ({ tier, startsAt: new Date(now.getTime() + from * DAY), endsAt: new Date(now.getTime() + to * DAY) });
    const day = (tier: string, rows: ReturnType<typeof row>[]) => (startOf(tier, rows, now).getTime() - now.getTime()) / DAY;
    expect(day('BASIC', [])).toBe(0);
    expect(day('PREMIUM', [row('BASIC', -5, 25)])).toBe(0);
    expect(day('BASIC', [row('BASIC', -5, 25)])).toBe(25);
    expect(day('BASIC', [row('PREMIUM', -5, 10), row('BASIC', 10, 40)])).toBe(40);
    expect(day('NORMAL', [row('PREMIUM', -5, 10), row('BASIC', 10, 40)])).toBe(10);
  });
});

// A member chooses a plan and pays by UPI: bill, QR code, number of the payment, 24 hours on (V5-17/18; Phase 11.4).
describe('Paying for a plan (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  const storage = new FakeStorage();

  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Person) => http().get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}, key: string = randomUUID()) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', key).send(body);
  const make = (role = 'BROKER', status = 'ACTIVE') => memberWithSessions(db, secret, { role, status });
  const demo = async (days: number, role = 'BROKER') => {
    const who = await make(role, 'DEMO');
    await db.query(`UPDATE users SET demo_started_at = now() - interval '7 days', demo_ends_at = now() + $2::int * interval '24 hours' WHERE id = $1`, [who.id, days]);
    return who;
  };
  const open = async (who: Person, tier = 'BASIC') => (await post('my-bills', who, { tier }).expect(200)).body.id as string;
  const bill = async (who: Person, id: string) => (await get(`my-bills/${id}`, who).expect(200)).body;
  const pay = async (who: Person, tier = 'BASIC', number = utr()) => {
    const id = await open(who, tier);
    await post(`my-bills/${id}/sent`, who, { utr: number }).expect(204);
    return id;
  };
  const plansOf = async (who: Person) => (await db.query('SELECT tier, state, starts_at, ends_at, payment_id FROM subscriptions WHERE user_id = $1 ORDER BY starts_at, id', [who.id])).rows;
  const has = async (who: Person, tier: string, days: number) =>
    db.query(`INSERT INTO subscriptions (user_id, role, tier, terms, starts_at, ends_at) SELECT id, role, $2, '{"name":{"en":"x","hi":"x","gu":"x"},"price":1,"days":30,"limits":{}}', now() - interval '1 day', now() + $3::int * interval '24 hours' FROM users WHERE id = $1`, [who.id, tier, days]);
  const session = async (who: Person) => (await get('auth/session', who).expect(200)).body.member;
  /** The app keeps a setting for 15 seconds. */
  const wait = () => vi.setSystemTime(Date.now() + 20_000);
  const upi = async (id: string) => {
    await post('admin/payment', admin, { upi: { id, name: 'Aangan' } }).expect(204);
    wait();
  };
  const photo = async () => sharp({ create: { width: 640, height: 900, channels: 3, background: '#7a9a6a' } }).jpeg().toBuffer();
  const sendPhoto = async (who: Person, id: string) => http().post(`/api/v1/my-bills/${id}/photo`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(await photo());

  beforeAll(async () => {
    // A little in the past, and moved on by hand from there: lines of the change log from the future would stand over those of the other tests.
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() - 30 * 60_000 });
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: await storage.start(), S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'x' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await make('SUPER_ADMIN');
    await db.query(`DELETE FROM platform_settings WHERE key LIKE 'payment.%'`);
    await upi('aangan.real@okhdfcbank');
  });
  afterAll(async () => {
    vi.useRealTimers();
    await db.query(`DELETE FROM platform_settings WHERE key LIKE 'payment.%' OR key LIKE 'plans.%'`);
    await db.end();
    await app.close();
    await storage.stop();
  });

  it('chooses, sees the bill with the amount of the server and a QR code of the own UPI ID, sends the number: the plan runs for 24 hours', async () => {
    const who = await demo(3);
    expect((await get('my-bills/now', who).expect(200)).body).toEqual({ open: true, waiting: null });
    // An amount in the request is refused, not ignored.
    await post('my-bills', who, { tier: 'NORMAL', price: 1 }).expect(400);
    const id = await open(who, 'NORMAL');
    const first = await bill(who, id);
    expect(first).toMatchObject({ state: 'NEW', tier: 'NORMAL', paise: PLAN_DEFAULTS.BROKER.NORMAL.price * 100, days: 30, starts: null, transactionId: null, photo: false });
    expect(first.number).toMatch(/^INV-\d+$/);
    expect(first.pay.link).toBe(`upi://pay?pa=aangan.real%40okhdfcbank&pn=Aangan&am=599.00&cu=INR&tn=Aangan%20${first.number}`);
    expect(first.pay.qr).toContain('<svg');
    expect(await plansOf(who)).toEqual([]);

    for (const wrong of ['12345', '4123456789012', 'abcdefghijkl', '000000000000']) await post(`my-bills/${id}/sent`, who, { utr: wrong }).expect(400);
    const number = utr();
    await post(`my-bills/${id}/sent`, who, { utr: number }).expect(204);
    const sent = await bill(who, id);
    expect(sent).toMatchObject({ state: 'WAITING', transactionId: number, pay: null });
    expect(new Date(sent.until).getTime() - new Date(sent.sentAt).getTime()).toBe(DAY);
    const [plan] = await plansOf(who);
    expect(plan).toMatchObject({ tier: 'NORMAL', state: 'PROVISIONAL', payment_id: id });
    expect(plan.ends_at.getTime() - plan.starts_at.getTime()).toBe(DAY);
    expect(await session(who)).toMatchObject({ status: 'ACTIVE', demo: null });
    expect((await get('my-plan', who).expect(200)).body.plan).toMatchObject({ tier: 'NORMAL', provisional: true });
    expect((await get('my-bills/now', who).expect(200)).body.waiting).toMatchObject({ id, state: 'WAITING' });
    // No second one while this is looked at.
    expect((await post('my-bills', who, { tier: 'PREMIUM' }).expect(409)).body.code).toBe('PAY_WAITS');
    const logged = await db.query(`SELECT action, details FROM audit_logs WHERE entity_id = $1`, [id]);
    expect(logged.rows).toEqual([{ action: 'payment.sent', details: { bill: sent.number } }]);
  });

  it('nobody looked for 24 hours: the plan is off, the demo is what it was; the number stays used and the payment stays on the list', async () => {
    const [inDemo, over, active] = [await demo(3), await demo(-2), await make()];
    const ids = [await pay(inDemo), await pay(over), await pay(active)];
    expect((await session(over)).status).toBe('ACTIVE');
    const clock = app.get(BillClock);
    await clock.tick(new Date(Date.now() + 23 * HOUR));
    expect((await bill(inDemo, ids[0]!)).state).toBe('WAITING');
    await Promise.all([clock.tick(new Date(Date.now() + 25 * HOUR)), clock.tick(new Date(Date.now() + 25 * HOUR))]);
    for (const [i, who] of [inDemo, over, active].entries()) {
      expect((await bill(who, ids[i]!)).state).toBe('EXPIRED');
      expect((await plansOf(who)).map((p) => p.state)).toEqual(['OFF']);
    }
    expect(await session(inDemo)).toMatchObject({ status: 'DEMO' });
    expect(await session(over)).toMatchObject({ status: 'DEMO_EXPIRED' });
    expect(await session(active)).toMatchObject({ status: 'ACTIVE' });
    const number = (await bill(over, ids[1]!)).transactionId;
    expect((await post(`my-bills/${await open(inDemo)}/sent`, inDemo, { utr: number }).expect(409)).body.code).toBe('UTR_USED');
  });

  it('suspended while it runs, and not paid: later it opens without a plan, its free days were over before', async () => {
    const who = await demo(-1);
    await pay(who);
    await post(`admin/members/${who.id}/suspend`, admin, { reason: 'Wrong photos', days: 7 }).expect(204);
    await app.get(BillClock).tick(new Date(Date.now() + 25 * HOUR));
    expect((await db.query('SELECT status, status_before_hold FROM users WHERE id = $1', [who.id])).rows[0]).toEqual({ status: 'SUSPENDED', status_before_hold: 'DEMO_EXPIRED' });
  });

  it('one number once, also in the same second and with ten taps', async () => {
    const people = await Promise.all(Array.from({ length: 6 }, () => make()));
    const ids = await Promise.all(people.map((p) => open(p)));
    const number = utr();
    const answers = await Promise.all(people.map((p, i) => post(`my-bills/${ids[i]}/sent`, p, { utr: number })));
    expect(answers.map((a) => a.status).sort()).toEqual([204, 409, 409, 409, 409, 409]);
    expect(new Set(answers.filter((a) => a.status === 409).map((a) => a.body.code))).toEqual(new Set(['UTR_USED']));
    expect((await Promise.all(people.map(plansOf))).flat()).toHaveLength(1);

    const one = await make();
    const taps = await Promise.all(Array.from({ length: 10 }, () => post('my-bills', one, { tier: 'BASIC' })));
    expect(new Set(taps.map((t) => t.body.id)).size).toBe(1);
    const again = await Promise.all(Array.from({ length: 10 }, (_, i) => post(`my-bills/${taps[0]!.body.id}/sent`, one, { utr: String(500_000_000_010 + i) })));
    expect(again.filter((a) => a.status === 204).length).toBeGreaterThan(0);
    expect(await plansOf(one)).toHaveLength(1);
  });

  it('a wrong number can be put right while it waits; the 24 hours stay as they began', async () => {
    const who = await make();
    const id = await pay(who);
    const before = await bill(who, id);
    vi.setSystemTime(Date.now() + 60_000);
    const right = utr();
    await post(`my-bills/${id}/sent`, who, { utr: right }).expect(204);
    expect(await bill(who, id)).toMatchObject({ transactionId: right, until: before.until });
    expect(await plansOf(who)).toHaveLength(1);
  });

  it('another plan, or a new price: a new bill, the open one is put away; the same one is taken again', async () => {
    const who = await make();
    const first = await open(who);
    expect(await open(who)).toBe(first);
    const second = await open(who, 'PREMIUM');
    expect(second).not.toBe(first);
    expect(await bill(who, first)).toMatchObject({ state: 'CANCELLED', pay: null });
    expect((await post(`my-bills/${first}/sent`, who, { utr: utr() }).expect(409)).body.code).toBe('BILL_CLOSED');
    const { name, days, on, limits, features } = PLAN_DEFAULTS.BROKER.PREMIUM;
    await post('admin/plans', admin, { role: 'BROKER', tier: 'PREMIUM', name, price: 799, days, on, limits, features, reason: 'New price' }).expect(204);
    wait();
    const third = await open(who, 'PREMIUM');
    expect(third).not.toBe(second);
    expect((await bill(who, third)).paise).toBe(79_900);
    await post('admin/plans', admin, { role: 'BROKER', tier: 'PREMIUM', name, price: 799, days, on: false, limits, features, reason: 'Not now' }).expect(204);
    wait();
    expect((await post('my-bills', await make(), { tier: 'PREMIUM' }).expect(409)).body.code).toBe('PAY_PLAN_GONE');
  });

  it('a smaller plan runs: the bigger one starts at once. The same one: after its last day, nothing opens twice', async () => {
    const [up, again, soon] = [await make(), await make(), await make()];
    await has(up, 'BASIC', 20);
    const id = await open(up, 'NORMAL');
    expect((await bill(up, id)).starts).toBeNull();
    await post(`my-bills/${id}/sent`, up, { utr: utr() }).expect(204);
    expect((await get('my-plan', up).expect(200)).body.plan).toMatchObject({ tier: 'NORMAL', provisional: true });

    await has(again, 'BASIC', 20);
    const renewal = await open(again);
    expect(new Date((await bill(again, renewal)).starts).getTime()).toBeGreaterThan(Date.now() + 19 * DAY);
    await post(`my-bills/${renewal}/sent`, again, { utr: utr() }).expect(204);
    expect(await plansOf(again)).toHaveLength(1);

    // Its last hours: the 24 hours begin when it is over.
    await db.query(`UPDATE subscriptions SET ends_at = now() + interval '5 hours' WHERE user_id = $1`, [soon.id]);
    await has(soon, 'BASIC', 0);
    await db.query(`UPDATE subscriptions SET ends_at = $2::timestamptz WHERE user_id = $1`, [soon.id, new Date(Date.now() + 5 * HOUR)]);
    await pay(soon);
    const [old, next] = await plansOf(soon);
    expect(next.starts_at).toEqual(old.ends_at);
    expect(next.ends_at.getTime() - next.starts_at.getTime()).toBe(19 * HOUR);
  });

  it('a picture of the payment: kept locked, a new one takes the place of the old one, only he sees it', async () => {
    const [who, other] = [await make(), await make()];
    const id = await open(who);
    expect((await sendPhoto(who, id)).status).toBe(204);
    const old = (await db.query('SELECT photo_id FROM payments WHERE id = $1', [id])).rows[0].photo_id;
    expect((await sendPhoto(who, id)).status).toBe(204);
    expect((await db.query('SELECT kind FROM gone_files WHERE id = $1', [old])).rows).toEqual([{ kind: 'PHOTO' }]);
    expect((await bill(who, id)).photo).toBe(true);
    const shown = await get(`my-bills/${id}/photo/small`, who).expect(200);
    expect(shown.headers['content-type']).toBe('image/webp');
    await get(`my-bills/${id}/photo/small`, other).expect(404);
    expect((await sendPhoto(other, id)).status).toBe(404);
    expect((await http().post(`/api/v1/my-bills/${id}/photo`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(Buffer.from('not a picture'))).status).toBe(422);
  });

  it('only his own bills; not for staff, Super Admin, the free plan of a customer, or an account that is not open', async () => {
    const [who, other] = [await make(), await make()];
    const id = await open(who);
    await get(`my-bills/${id}`, other).expect(404);
    await post(`my-bills/${id}/sent`, other, { utr: utr() }).expect(404);
    for (const role of ['STAFF', 'SUPER_ADMIN']) await get('my-bills/now', await make(role)).expect(403);
    const customer = await make('CUSTOMER');
    expect((await post('my-bills', customer, { tier: 'BASIC' }).expect(409)).body.code).toBe('PAY_PLAN_GONE');
    expect((await bill(customer, await open(customer, 'NORMAL'))).paise).toBe(49_900);
    for (const status of ['PENDING', 'SUSPENDED', 'BLOCKED']) expect((await post('my-bills', await make('BROKER', status), { tier: 'BASIC' }).expect(409)).body.code).toBe('PAY_SOON');
    await http().get('/api/v1/my-bills/now').expect(401);
  });

  it('two accounts become one: the bills go along, the open one of the closed account is put away', async () => {
    const [kept, gone] = [await make(), await make()];
    const paid = await pay(gone);
    const waiting = await open(kept);
    await db.query(`UPDATE users SET status = 'CLOSED', merged_into_id = $2 WHERE id = $1`, [gone.id, kept.id]);
    expect((await bill(kept, paid)).state).toBe('WAITING');
    expect((await bill(kept, waiting)).state).toBe('NEW');
    expect((await plansOf(kept)).map((p) => p.payment_id)).toEqual([paid]);
  });

  it('the database itself: a bill stays as written, the state only goes on, nobody deletes one', async () => {
    const who = await make();
    const id = await open(who);
    const change = (sql: string) => db.query(`UPDATE payments SET ${sql} WHERE id = '${id}'`);
    for (const wrong of ['amount_paise = 100', `item = '{}'`, `number = 'INV-1'`, `provider = 'CASHFREE'`, `user_id = '${admin.id}'`, `state = 'REFUSED'`, `state = 'WAITING'`]) await expect(change(wrong), wrong).rejects.toThrow();
    await change(`state = 'WAITING', transaction_id = '${utr()}', sent_at = now()`);
    for (const wrong of [`state = 'NEW'`, `state = 'CANCELLED'`, `sent_at = now() + interval '1 hour'`]) await expect(change(wrong), wrong).rejects.toThrow();
    await change(`state = 'EXPIRED'`);
    await expect(change(`state = 'WAITING'`)).rejects.toThrow();
    await change(`state = 'REFUSED'`);
    await expect(change(`state = 'EXPIRED'`)).rejects.toThrow();
    await change(`state = 'PAID'`);
    for (const wrong of [`state = 'REFUSED'`, `reason = 'x'`, `transaction_id = '${utr()}'`]) await expect(change(wrong), wrong).rejects.toThrow();
    await expect(db.query('DELETE FROM users WHERE id = $1', [who.id])).rejects.toThrow();
    await db.query('BEGIN');
    await db.query(`SELECT set_config('role', 'aangan_app', true), set_config('app.system', 'on', true)`);
    await expect(db.query('DELETE FROM payments WHERE id = $1', [id])).rejects.toThrow(/permission denied/);
    await db.query('ROLLBACK');
    // A member reads his own and writes nothing.
    await db.query('BEGIN');
    await db.query(`SELECT set_config('role', 'aangan_app', true), set_config('app.user_id', $1, true), set_config('app.role', 'BROKER', true)`, [who.id]);
    expect((await db.query('SELECT count(*)::int AS n FROM payments WHERE user_id <> $1', [who.id])).rows[0].n).toBe(0);
    expect((await db.query('SELECT count(*)::int AS n FROM payments')).rows[0].n).toBe(1);
    await expect(db.query(`INSERT INTO payments (user_id, kind, role, tier, item, amount_paise, provider, mode) VALUES ($1, 'PLAN', 'BROKER', 'BASIC', '{}', 100, 'UPI', 'LIVE')`, [who.id])).rejects.toThrow();
    await db.query('ROLLBACK');
  });

  it('the sample ID takes no money: a real member reads "soon", a test account goes through everything with numbers of its own', async () => {
    const who = await make();
    const before = await open(who);
    const number = utr();
    await pay(await make(), 'BASIC', number);
    await upi(SAMPLE_UPI.id);
    expect((await get('my-bills/now', who).expect(200)).body.open).toBe(false);
    expect((await post('my-bills', who, { tier: 'BASIC' }).expect(409)).body.code).toBe('PAY_SOON');
    expect((await bill(who, before)).pay).toBeNull();
    expect((await post(`my-bills/${before}/sent`, who, { utr: utr() }).expect(409)).body.code).toBe('PAY_SOON');
    expect(await plansOf(who)).toEqual([]);

    const id = '01992900-0000-7000-8000-000000000023'; // Test Broker 4, in a demo
    const res = await post('admin/test-panel/open', admin, { id }).expect(204);
    const tester: Person = { id, sessionIds: [], cookies: [`${admin.cookies[0]}; ${String((res.headers['set-cookie'] as unknown as string[])[0]).split(';')[0]}`] };
    // The number a real member used counts apart: test and real never meet.
    const bought = await pay(tester, 'BASIC', number);
    expect(await bill(tester, bought)).toMatchObject({ number: expect.stringMatching(/^TEST-\d+$/), state: 'WAITING' });
    expect((await get('my-plan', tester).expect(200)).body.plan).toMatchObject({ tier: 'BASIC', provisional: true });
  });
});
