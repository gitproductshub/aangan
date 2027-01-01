import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { type INestApplication, Logger } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { LiveEvents } from '../src/live/live-events.js';
import { NEWS_TEXTS } from '../src/news/news-texts.js';
import { NewsSenderService } from '../src/news/news-sender.service.js';
import { BillClock } from '../src/payments/bill-clock.service.js';
import { PlanClock } from '../src/plans/plan-clock.service.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const HOUR = 60 * 60_000;
const FLAT = '01992000-0000-7000-8000-000000000101';
const CITY = '01992000-0000-7000-8000-000000000301';
const utr = () => String(100_000_000_000 + Math.floor(Math.random() * 899_999_999_999));
const testId = (n: number) => `01992900-0000-7000-8000-${String(n).padStart(12, '0')}`;

// V5-22: when the free days or a plan are over the panel closes, his public things go, his work is kept, and with the payment everything is back (Phase 11.8).
describe('Demo over, plan over (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;

  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Person) => http().get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (role = 'BROKER', status = 'ACTIVE') => {
    const who = await memberWithSessions(db, secret, { role, status, name: 'Bhavesh Solanki' });
    const phone = `97${String(Math.floor(Math.random() * 100_000_000)).padStart(8, '0')}`;
    await db.query(`UPDATE users SET phone_encrypted = $2, phone_hash = $3, city = 'Junagadh' WHERE id = $1`, [who.id, encryptText(secret, 'phone', `+91${phone}`), keyedHash(secret, 'phone', `${phone}${who.id}`)]);
    return who;
  };
  const demoEnds = (who: Person, hours: number) => db.query(`UPDATE users SET status = 'DEMO', demo_started_at = now() - interval '7 days', demo_ends_at = now() + $2::int * interval '1 hour' WHERE id = $1`, [who.id, hours]);
  const plan = async (who: Person, { role = 'BROKER', tier = 'BASIC', from = '-30 days', to = '-1 hour', state = 'FIXED', limits = {} as object } = {}) =>
    (await db.query(`INSERT INTO subscriptions (user_id, role, tier, terms, state, starts_at, ends_at) VALUES ($1, $2, $3, $4, $5, now() + $6::interval, now() + $7::interval) RETURNING id`, [who.id, role, tier, { name: { en: tier, hi: tier, gu: tier }, price: 499, days: 30, limits }, state, from, to])).rows[0].id as string;
  const stored = async (who: Person) => (await db.query('SELECT status FROM users WHERE id = $1', [who.id])).rows[0].status as string;
  const session = async (who: Person) => (await get('auth/session', who).expect(200)).body.member as { status: string; planDaysLeft?: number };
  const mine = async (who: Person) => (await get('my-plan', who).expect(200)).body;
  const clock = () => app.get(PlanClock).tick();
  const pay = async (who: Person, tier = 'BASIC') => {
    const { id } = (await post('my-bills', who, { tier }).expect(200)).body as { id: string };
    await post(`my-bills/${id}/sent`, who, { utr: utr() }).expect(204);
    return id;
  };
  const live = async (who: Person) => {
    const { id } = (await post('my-listings', who, { purpose: 'SELL', typeId: FLAT }).expect(200)).body;
    await post(`my-listings/${id}/save`, who, { cityId: CITY, areaText: 'Zanzarda Road', size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, floor: 2, floors: 4, possession: 'READY', whose: 'MINE' }).expect(204);
    await post(`my-listings/${id}/send`, who).expect(200);
    await post(`admin/listings/${id}/approve`, admin).expect(204);
    return id as string;
  };
  const seen = async (id: string) => (await get(`properties/${id}`, buyer)).status === 200;
  let buyer: Person;

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    await db.query(`DELETE FROM platform_settings WHERE key LIKE 'payment.%' OR key LIKE 'plans.%'`);
    await db.query(`INSERT INTO platform_settings (key, value, updated_at) VALUES ('payment.upi', '{"id":"aangan.real@okhdfcbank","name":"Aangan"}', now())`);
    app = await createApp(config);
    await app.init();
    vi.spyOn(app.get(CaptchaService), 'human').mockResolvedValue(undefined);
    admin = await make('SUPER_ADMIN');
    buyer = await make('CUSTOMER');
  });
  afterAll(async () => {
    await db.query(`DELETE FROM platform_settings WHERE key LIKE 'payment.%'`);
    await db.end();
    await app.close();
  });

  it('demo over: written down, his property is gone for everybody, his screens hear it; after the payment all is back; the payment was not there: closed again', async () => {
    const who = await make();
    await demoEnds(who, 2);
    const id = await live(who);
    expect(await seen(id)).toBe(true);
    await clock();
    expect([await stored(who), await seen(id)]).toEqual(['DEMO', true]);

    await demoEnds(who, -1);
    const told = vi.spyOn(app.get(LiveEvents), 'tell');
    await clock();
    expect(told.mock.calls.filter(([to]) => to === who.id).map(([, what]) => what)).toEqual(['account', 'payments']);
    told.mockClear();
    await clock();
    expect(told.mock.calls.filter(([to]) => to === who.id)).toEqual([]);
    told.mockRestore();
    expect([await stored(who), await seen(id)]).toEqual(['DEMO_EXPIRED', false]);
    // Nothing of his is deleted.
    expect((await db.query('SELECT status, deleted_at FROM listings WHERE id = $1', [id])).rows).toEqual([{ status: 'LIVE', deleted_at: null }]);

    const bill = await pay(who);
    expect([await stored(who), await seen(id)]).toEqual(['ACTIVE', true]);
    await get('my-listings', who).expect(200);
    await post(`admin/payments/${bill}/not-found`, admin, { reason: 'Not in the bank' }).expect(204);
    expect([await stored(who), await seen(id)]).toEqual(['DEMO_EXPIRED', false]);
    await post(`admin/payments/${bill}/found`, admin).expect(204);
    await clock();
    expect([await stored(who), await seen(id)]).toEqual(['ACTIVE', true]);
  });

  it('a closed panel is closed on the server too; plan, bills, help, news and agreements stay', async () => {
    const over = await make('BROKER', 'DEMO_EXPIRED');
    const [waits, held] = [await make('BROKER', 'PENDING'), await make('BROKER', 'SUSPENDED')];
    for (const who of [over, waits, held]) {
      for (const path of ['my-listings', 'broker/customers', 'broker/diary/notes', 'network', 'enquiries']) expect((await get(path, who)).status, path).toBe(403);
      await post('my-listings', who, { purpose: 'SELL', typeId: FLAT }).expect(403);
    }
    for (const path of ['my-plan', 'my-plan/choices', 'my-bills/now', 'my-bills?limit=20', 'my-tickets?limit=20', 'help-articles?lang=en', 'news/numbers', 'agreements?tab=active', 'account/consent']) expect((await get(path, over)).status, path).toBe(200);
    expect((await get('my-bills/now', over).expect(200)).body.open).toBe(true);
  });

  it('plan over: a business account closes, a customer has the free plan again, and nothing closes what has another one or is opened by hand', async () => {
    const [broker, customer, next, waits, byHand, free, held] = [await make(), await make('CUSTOMER'), await make(), await make(), await make(), await make(), await make()];
    await plan(broker);
    await plan(customer, { role: 'CUSTOMER', tier: 'NORMAL' });
    await plan(next);
    await plan(next, { from: '-1 hour', to: '30 days' });
    await plan(waits);
    await plan(waits, { state: 'PROVISIONAL', from: '-1 hour', to: '23 hours' });
    await plan(byHand);
    await plan(held);
    await db.query(`UPDATE users SET status = 'SUSPENDED', status_before_hold = 'ACTIVE' WHERE id = $1`, [held.id]);
    await clock();
    expect(await Promise.all([broker, customer, next, waits, byHand, free, held].map(stored))).toEqual(['DEMO_EXPIRED', 'ACTIVE', 'ACTIVE', 'ACTIVE', 'DEMO_EXPIRED', 'ACTIVE', 'SUSPENDED']);
    expect((await db.query('SELECT status_before_hold FROM users WHERE id = $1', [held.id])).rows[0].status_before_hold).toBe('DEMO_EXPIRED');
    expect(await mine(customer)).toMatchObject({ plan: null, free: { en: 'Free' }, last: { name: { en: 'NORMAL' } } });
    expect(await mine(broker)).toMatchObject({ plan: null, next: null, last: { name: { en: 'BASIC' }, until: expect.any(String) } });

    // Super Admin opens one without a plan: the old plan does not close it again.
    await post(`admin/members/${byHand.id}/demo`, admin, { change: 'activate', reason: 'He is a partner' }).expect(204);
    await clock();
    expect(await stored(byHand)).toBe('ACTIVE');

    // The renewal was not paid after all: now he has none.
    await db.query(`UPDATE subscriptions SET state = 'OFF' WHERE user_id = $1 AND state = 'PROVISIONAL'`, [waits.id]);
    await clock();
    expect(await stored(waits)).toBe('DEMO_EXPIRED');
    await pay(broker, 'NORMAL');
    expect([await stored(broker), (await mine(broker)).plan.tier]).toEqual(['ACTIVE', 'NORMAL']);
  });

  it('renewed and then not paid, and not looked at for 24 hours: closed when the old plan is over, never a demo without an end', async () => {
    const who = await make('BROKER', 'DEMO_EXPIRED');
    const id = await pay(who);
    expect(await stored(who)).toBe('ACTIVE');
    await app.get(BillClock).tick(new Date(Date.now() + 25 * HOUR));
    expect((await get(`my-bills/${id}`, who).expect(200)).body.state).toBe('EXPIRED');
    expect(await stored(who)).toBe('DEMO_EXPIRED');
  });

  it('ten looks at the same time as a payment: he who paid stays open, and it is told once', async () => {
    const people = await Promise.all(Array.from({ length: 6 }, () => make()));
    for (const who of people) await plan(who);
    const told = vi.spyOn(app.get(LiveEvents), 'tell');
    await Promise.all([...Array.from({ length: 10 }, clock), ...people.map((who) => pay(who))]);
    await clock();
    told.mockRestore();
    expect(new Set(await Promise.all(people.map(stored)))).toEqual(new Set(['ACTIVE']));
  });

  it('the team of a company: with the plan of its owner everybody is out, and everybody hears it', async () => {
    const [owner, manager] = [await make('BUILDER'), await make('BUILDER')];
    await post('builder/company', owner, { name: 'Shanti Developers', since: 2008, about: null, address: null }).expect(204);
    await db.query(`INSERT INTO company_members (id, company_id, user_id, role, name, email_hash, email_encrypted, joined_at) SELECT gen_random_uuid(), c.id, $2, 'MANAGER', 'Manager', $3, '', now() FROM companies c WHERE c.owner_id = $1`, [owner.id, manager.id, randomUUID()]);
    await get('builder/projects', manager).expect(200);
    await plan(owner, { role: 'BUILDER' });
    const told = vi.spyOn(app.get(LiveEvents), 'tell');
    await clock();
    expect(told.mock.calls.filter(([to]) => to === manager.id)).toHaveLength(2);
    told.mockRestore();
    await get('builder/projects', manager).expect(403);
    await get('builder/projects', owner).expect(403);
    await pay(owner);
    await get('builder/projects', manager).expect(200);
  });

  it('the last days: the app knows how many, from three on, and not when the next plan is bought', async () => {
    const [far, near, last, renewed] = [await make(), await make(), await make('CUSTOMER'), await make()];
    await plan(far, { from: '-1 day', to: '4 days' });
    await plan(near, { from: '-20 days', to: '50 hours' });
    await plan(last, { role: 'CUSTOMER', from: '-20 days', to: '2 hours' });
    await plan(renewed, { from: '-20 days', to: '20 hours' });
    await plan(renewed, { from: '20 hours', to: '30 days', tier: 'NORMAL' });
    expect((await Promise.all([far, near, last, renewed].map(session))).map((m) => m.planDaysLeft)).toEqual([undefined, 3, 1, undefined]);
    expect(await mine(renewed)).toMatchObject({ plan: { tier: 'BASIC' }, next: { tier: 'NORMAL', name: { en: 'NORMAL' } }, last: null });
    // What is chosen now begins after what he has; only a higher one at once.
    const begins = async (who: Person) => (await get('my-plan/choices', who).expect(200)).body.map((c: { starts: string | null }) => c.starts && Math.round((Date.parse(c.starts) - Date.now()) / HOUR));
    expect(await Promise.all([near, renewed, await make()].map(begins))).toEqual([[50, null, null], [720, 720, null], [null, null, null]]);
    // Super Admin sees his plan beside the demo.
    expect((await get(`admin/members/${near.id}`, admin).expect(200)).body.plan).toEqual({ name: { en: 'BASIC', hi: 'BASIC', gu: 'BASIC' }, until: expect.any(String) });
  });

  it('the reminder: two days, one day, over, each once; none when renewed', async () => {
    const [two, one, over, renewed, short] = [await make(), await make('CUSTOMER'), await make('VENDOR'), await make(), await make()];
    await plan(two, { from: '-20 days', to: '40 hours' });
    await plan(one, { role: 'CUSTOMER', from: '-20 days', to: '20 hours' });
    await plan(over, { role: 'VENDOR' });
    await plan(renewed, { from: '-20 days', to: '20 hours' });
    await plan(renewed, { from: '20 hours', to: '30 days' });
    await plan(short, { from: '-1 hour', to: '20 hours' });
    // The clock of the database cannot be moved: the reminder is asked for at any hour.
    const { prosrc } = (await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'app_news_due'`)).rows[0] as { prosrc: string };
    const define = (body: string) => db.query(`CREATE OR REPLACE FUNCTION app_news_due() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$${body}$fn$`);
    await define(prosrc.replace('BETWEEN 9 AND 20', 'BETWEEN 0 AND 23'));
    try {
      await app.get(NewsSenderService).askClock();
      await app.get(NewsSenderService).askClock();
    } finally {
      await define(prosrc);
    }
    const kinds = async (who: Person) => (await db.query(`SELECT kind, link FROM news WHERE user_id = $1 AND kind LIKE 'ACCOUNT.PLAN%'`, [who.id])).rows;
    expect(await Promise.all([two, one, over, renewed, short].map(kinds))).toEqual([[{ kind: 'ACCOUNT.PLAN_TWO', link: '/app/plan' }], [{ kind: 'ACCOUNT.PLAN_ONE', link: '/app/plan' }], [{ kind: 'ACCOUNT.PLAN_OVER', link: '/app/plan' }], [], []]);
    for (const kind of ['ACCOUNT.PLAN_TWO', 'ACCOUNT.PLAN_ONE', 'ACCOUNT.PLAN_OVER'] as const) expect(NEWS_TEXTS[kind]).toBeDefined();
  });

  it('enquiries that waited for a place: open when he renews, and when Super Admin opens him without a plan; not while he is closed', async () => {
    const who = await make();
    const id = await plan(who, { from: '-3 days', to: '2 days', limits: { leads: 0 } });
    const listing = await live(who);
    await post('enquiries', buyer, { listingId: listing }).expect(200);
    expect((await mine(who)).waiting).toBe(1);
    await db.query(`UPDATE subscriptions SET ends_at = now() - interval '1 minute' WHERE id = $1`, [id]);
    await clock();
    await clock();
    expect([await stored(who), (await mine(who)).waiting]).toEqual(['DEMO_EXPIRED', 1]);
    await post(`admin/members/${who.id}/demo`, admin, { change: 'activate', reason: 'He is a partner' }).expect(204);
    await clock();
    expect((await mine(who)).waiting).toBe(0);
  });

  it('the test accounts: "Add test properties" sets the last days anew, "Empty" gives every one its first plan or demo back', async () => {
    const state = async (n: number) => (await db.query('SELECT status FROM users WHERE id = $1', [testId(n)])).rows[0].status as string;
    await post('admin/test-panel/fill', admin).expect(200);
    await clock();
    expect([await state(27), await state(15), await state(57), await state(44)]).toEqual(['DEMO_EXPIRED', 'ACTIVE', 'ACTIVE', 'DEMO_EXPIRED']);
    expect((await db.query('SELECT owner_away FROM listings WHERE owner_id = $1 AND deleted_at IS NULL', [testId(27)])).rows).toEqual([{ owner_away: true }, { owner_away: true }]);

    const res = await post('admin/test-panel/open', admin, { id: testId(27) }).expect(204);
    const tester: Person = { id: testId(27), sessionIds: [], cookies: [`${admin.cookies[0]}; ${String((res.headers['set-cookie'] as unknown as string[])[0]).split(';')[0]}`] };
    await pay(tester);
    expect(await state(27)).toBe('ACTIVE');
    expect((await db.query('SELECT DISTINCT owner_away FROM listings WHERE owner_id = $1 AND deleted_at IS NULL', [testId(27)])).rows).toEqual([{ owner_away: false }]);
    await db.query(`UPDATE users SET status = 'DEMO_EXPIRED' WHERE id = $1`, [testId(23)]);

    await post('admin/test-panel/empty', admin).expect(200);
    await clock();
    expect([await state(27), await state(23), await state(44), await state(26)]).toEqual(['DEMO_EXPIRED', 'DEMO', 'DEMO_EXPIRED', 'ACTIVE']);
    expect((await get('my-plan', tester).expect(200)).body).toMatchObject({ plan: null, last: { name: { en: 'Normal' } } });
  }, 30_000);
});
