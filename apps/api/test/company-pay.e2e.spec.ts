import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { type INestApplication, Logger } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { BillClock } from '../src/payments/bill-clock.service.js';
import { CashfreeAdapter } from '../src/payments/cashfree.adapter.js';
import { RazorpayAdapter } from '../src/payments/razorpay.adapter.js';
import { cashfreeMessage, FakeCompany, razorpayMessage } from './fake-company.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
/** Made up, and put together here so that no scan takes it for a real key. */
const madeUp = (...parts: string[]) => parts.join('');
const razorpay = (mode: 'TEST' | 'LIVE') => ({ provider: 'RAZORPAY', mode, id: madeUp(`rzp_${mode.toLowerCase()}_`, '8example', 'xxQa'), secret: madeUp('only-', 'for-', 'this-test'), webhook: madeUp('its-', 'own-word-', mode) });
const cashfree = (mode: 'TEST' | 'LIVE') => ({ provider: 'CASHFREE', mode, id: madeUp(mode === 'TEST' ? 'TEST' : '', '0000', 'example'), secret: madeUp(mode === 'TEST' ? 'cfsk_ma_test_' : 'cfsk_ma_prod_', 'example') });
const DAY = 24 * 60 * 60_000;

describe('the signature of a message (V5-24)', () => {
  const now = Date.parse('2026-12-31T10:00:00Z');
  const heard = (m: { body: string; headers: Record<string, string> }, body = m.body) => ({ raw: Buffer.from(body), headers: Object.fromEntries(Object.entries(m.headers).map(([k, v]) => [k.toLowerCase(), v])) });
  it('Razorpay: the body exactly as it came, with the secret of the messages', () => {
    const adapter = new RazorpayAdapter();
    const m = razorpayMessage(razorpay('LIVE').webhook, 'plink_abc1234');
    expect(adapter.signed(razorpay('LIVE'), heard(m))).toBe(m.headers['X-Razorpay-Signature']);
    expect(adapter.signed(razorpay('TEST'), heard(m))).toBeNull();
    expect(adapter.signed(razorpay('LIVE'), heard(m, `${m.body} `))).toBeNull();
    expect(adapter.signed(razorpay('LIVE'), { raw: Buffer.from(m.body), headers: {} })).toBeNull();
    expect(adapter.about(JSON.parse(m.body))).toBe('plink_abc1234');
    for (const other of [null, 'x', {}, { payload: { payment: { entity: { id: 'pay_1' } } } }]) expect(adapter.about(other)).toBeNull();
  });
  it('Cashfree: time and body together, and never older than five minutes', () => {
    const adapter = new CashfreeAdapter();
    const m = cashfreeMessage(cashfree('LIVE').secret, 'one-link', now);
    expect(adapter.signed(cashfree('LIVE'), heard(m), now)).toBe(m.headers['x-webhook-signature']);
    expect(adapter.signed(cashfree('LIVE'), heard(m), now + 6 * 60_000)).toBeNull();
    expect(adapter.signed(cashfree('TEST'), heard(m), now)).toBeNull();
    expect(adapter.signed(cashfree('LIVE'), heard({ ...m, headers: { ...m.headers, 'x-webhook-timestamp': String(now + 1) } }), now)).toBeNull();
    expect(adapter.about(JSON.parse(m.body))).toBe('one-link');
  });
});

// Paying through Razorpay or Cashfree (V5-17, V5-24 "Payment"; Phase 11.6). No real payment was ever tried: there is no account at a company yet.
describe('Paying through a company (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let company: FakeCompany;

  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Person) => http().get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = (role = 'BROKER') => memberWithSessions(db, secret, { role, status: 'ACTIVE' });
  /** Super Admin in one of the test accounts ("Switch panel"). */
  const tester = async (): Promise<Person> => {
    const id = '01992900-0000-7000-8000-000000000042'; // Test Developer 2: no other test pays with it, and all tests share one database
    const res = await post('admin/test-panel/open', admin, { id }).expect(204);
    return { id, sessionIds: [], cookies: [`${admin.cookies[0]}; ${String((res.headers['set-cookie'] as unknown as string[])[0]).split(';')[0]}`] };
  };
  const bill = async (who: Person, id: string) => (await get(`my-bills/${id}`, who).expect(200)).body;
  const plansOf = async (who: Person) => (await db.query('SELECT tier, state, starts_at, ends_at, payment_id FROM subscriptions WHERE user_id = $1 ORDER BY starts_at, id', [who.id])).rows;
  const wait = (ms = 20_000) => vi.setSystemTime(Date.now() + ms);
  /** Keys, the Rs 1 test payment, and the company is chosen. */
  const ready = async (keys: { provider: string; mode: string }) => {
    await post('admin/payment/keys', admin, keys).expect(204);
    await post('admin/payment/test', admin, { provider: keys.provider, mode: keys.mode }).expect(200);
    company.pay(company.links.at(-1)!);
    expect((await post('admin/payment/tested', admin, { provider: keys.provider, mode: keys.mode }).expect(200)).body).toEqual({ tested: true });
  };
  const choose = async (provider: string, mode = 'LIVE') => {
    await post('admin/payment', admin, { method: { provider, mode } }).expect(204);
    wait();
  };
  const open = async (who: Person, tier = 'BASIC') => (await post('my-bills', who, { tier }).expect(200)).body.id as string;
  /** Open on the page of the company. */
  const started = async (who: Person, tier = 'BASIC') => {
    const id = await open(who, tier);
    const { url } = (await post(`my-bills/${id}/page`, who).expect(200)).body as { url: string };
    return { id, url, link: company.links.find((l) => l.key === id)! };
  };
  const say = (name: string, { body, headers }: { body: string; headers: Record<string, string> }) => http().post(`/api/v1/payment-messages/${name}`).set('Content-Type', 'application/json').set(headers).send(body);
  const tick = () => app.get(BillClock).tick(new Date());

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() - 60 * 60_000 });
    for (const level of ['error', 'warn'] as const) vi.spyOn(Logger.prototype, level).mockImplementation(() => undefined);
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', SUPPORT_PHONE: '+919876543210' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await make('SUPER_ADMIN');
    const real = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => (company.handles(String(url)) ? company.answer(String(url), init) : real(url, init)));
  });
  const clean = () => db.query(`DELETE FROM platform_settings WHERE key LIKE 'payment.%'`).then(() => db.query('DELETE FROM payment_keys'));
  beforeEach(async () => {
    company = new FakeCompany();
    await clean();
    wait();
  });
  afterAll(async () => {
    vi.useRealTimers();
    await clean();
    await db.end();
    await app.close();
  });

  for (const keys of [razorpay, cashfree]) {
    const name = keys('LIVE').provider;
    it(`${name}: Rs 1 test, chosen, a member pays on its page and comes back, the plan runs for all its days`, async () => {
      // Not one rupee, not tested.
      await post('admin/payment/keys', admin, keys('LIVE')).expect(204);
      expect((await post('admin/payment', admin, { method: { provider: name, mode: 'LIVE' } }).expect(400)).body.code).toBe('PAYMENT_NOT_TESTED');
      const { url } = (await post('admin/payment/test', admin, { provider: name, mode: 'LIVE' }).expect(200)).body;
      expect(new URL(url).hostname).toMatch(/rzp\.io$|cashfree\.com$/);
      expect(company.links.at(-1)).toMatchObject({ paise: 100 });
      expect((await post('admin/payment/tested', admin, { provider: name, mode: 'LIVE' }).expect(200)).body).toEqual({ tested: false });
      company.pay(company.links.at(-1)!);
      expect((await post('admin/payment/tested', admin, { provider: name, mode: 'LIVE' }).expect(200)).body).toEqual({ tested: true });
      await choose(name);

      const who = await make();
      const { id, url: page, link } = await started(who, 'NORMAL');
      expect(link).toMatchObject({ paise: 59_900 });
      expect(JSON.stringify(link.order)).toContain(`/app/plan/${id}?back=1`);
      expect(await bill(who, id)).toMatchObject({ state: 'NEW', provider: name, pay: { company: name, started: true } });
      // Once more: the same page, never a second one.
      expect((await post(`my-bills/${id}/page`, who).expect(200)).body.url).toBe(page);
      expect(company.links.filter((l) => l.key === id)).toHaveLength(1);
      // Back without having paid.
      await post(`my-bills/${id}/look`, who).expect(204);
      expect((await bill(who, id)).state).toBe('NEW');
      expect(await plansOf(who)).toEqual([]);

      company.pay(link);
      wait(5000);
      await post(`my-bills/${id}/look`, who).expect(204);
      expect(await bill(who, id)).toMatchObject({ state: 'PAID', transactionId: link.transactionId, runs: true, pay: null });
      const [plan, ...more] = await plansOf(who);
      expect(more).toEqual([]);
      expect(plan).toMatchObject({ tier: 'NORMAL', state: 'FIXED', payment_id: id });
      expect(plan.ends_at - plan.starts_at).toBe(30 * DAY);
      // Never for "UPI check": nobody has to look into the bank.
      expect(JSON.stringify((await get('admin/payments/check', admin).expect(200)).body)).not.toContain(id);
      const log = (await get('admin/audit?group=payments&limit=50', admin).expect(200)).body.items;
      expect(log.find((x: { action: string; facts: { to: string }[] }) => x.action === 'payment.company' && x.facts[1]?.to === `${name}.LIVE`)).toBeTruthy();
    });
  }

  it('messages: only with the right signature, each once; a forged or replayed one opens nothing', async () => {
    await ready(razorpay('LIVE'));
    await choose('RAZORPAY');
    const who = await make();
    const { id, link } = await started(who);
    const message = razorpayMessage(razorpay('LIVE').webhook, link.ref);
    for (const wrong of [razorpayMessage('a-guess-of-somebody', link.ref), { ...message, headers: {} }, { ...message, body: message.body.replace('paid', 'Paid') }]) expect((await say('razorpay', wrong).expect(401)).body.code).toBe('PAY_NOT_SIGNED');
    await say('cashfree', message).expect(401);
    await say('somebody', message).expect(401);
    // Rightly signed, but nobody has paid: the company is asked, not believed.
    await say('razorpay', message).expect(200);
    await vi.waitFor(() => expect(company.asked.at(-1)).toContain(link.ref));
    expect((await bill(who, id)).state).toBe('NEW');

    company.pay(link);
    const asked = company.asked.length;
    // The same message again is heard and does nothing.
    await say('razorpay', message).expect(200);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(company.asked).toHaveLength(asked);
    const next = razorpayMessage(razorpay('LIVE').webhook, link.ref, { created_at: 2 });
    await Promise.all([say('razorpay', next).expect(200), say('razorpay', next).expect(200), post(`my-bills/${id}/look`, who).expect(204)]);
    await vi.waitFor(async () => expect((await bill(who, id)).state).toBe('PAID'));
    expect(await plansOf(who)).toHaveLength(1);
    // About something else of the same company, and about a page that is not ours.
    await say('razorpay', razorpayMessage(razorpay('LIVE').webhook, 'plink_ofsomebody')).expect(200);
    await say('razorpay', razorpayMessage(razorpay('LIVE').webhook, 'x', { payload: {} })).expect(200);
    expect((await db.query(`SELECT count(*)::int AS n FROM payment_messages WHERE signature_hash = $1`, [message.headers['X-Razorpay-Signature']])).rows[0].n).toBe(0);
  });

  it('a lost message is no harm: the clock asks by itself; an old Cashfree message is refused', async () => {
    await ready(cashfree('LIVE'));
    await choose('CASHFREE');
    const [who, slow] = [await make('VENDOR'), await make('CUSTOMER')];
    const { id, link } = await started(who);
    const old = cashfreeMessage(cashfree('LIVE').secret, link.ref, Date.now() - 10 * 60_000);
    await say('cashfree', old).expect(401);
    company.pay(link);
    await tick();
    expect((await bill(who, id)).state).toBe('PAID');
    // Nobody pays: after its day the page is over, and so is the bill.
    const other = await started(slow, 'NORMAL');
    other.link.status = 'over';
    wait(60_000);
    await tick();
    expect((await bill(slow, other.id)).state).toBe('CANCELLED');
    // And paid in the last second all the same: the plan comes, the money is not lost.
    company.pay(other.link);
    await say('cashfree', cashfreeMessage(cashfree('LIVE').secret, other.link.ref)).expect(200);
    await vi.waitFor(async () => expect((await bill(slow, other.id)).state).toBe('PAID'));
    expect((await plansOf(slow))[0]).toMatchObject({ state: 'FIXED', payment_id: other.id });
  });

  it('another plan: the page of the first bill is shut before the second opens; paid in that moment, it is that one', async () => {
    await ready(razorpay('LIVE'));
    await choose('RAZORPAY');
    const who = await make();
    const first = await started(who);
    const second = await started(who, 'PREMIUM');
    expect(first.link.status).toBe('over');
    expect((await bill(who, first.id)).state).toBe('CANCELLED');
    company.pay(second.link);
    expect(await open(who, 'NORMAL')).toBe(second.id);
    expect(await bill(who, second.id)).toMatchObject({ state: 'PAID', runs: true });
    // The company does not answer: nothing is opened beside a page where he could still pay.
    const third = await started(who, 'PREMIUM');
    company.down = true;
    expect((await post('my-bills', who, { tier: 'BASIC' }).expect(503)).body.code).toBe('PAYMENT_COMPANY_DOWN');
    expect((await bill(who, third.id)).state).toBe('NEW');
  });

  it('refused: another amount, another member, a UTR on such a bill, a page before the company answers, a page of a stranger', async () => {
    await ready(razorpay('LIVE'));
    await choose('RAZORPAY');
    const [who, other] = [await make(), await make()];
    const id = await open(who);
    await post(`my-bills/${id}/page`, other).expect(404);
    await post(`my-bills/${id}/look`, other).expect(404);
    company.down = true;
    expect((await post(`my-bills/${id}/page`, who).expect(503)).body.code).toBe('PAYMENT_COMPANY_DOWN');
    company.down = false;
    // The answer got lost: asked again, the same page.
    company.loseNext = true;
    await post(`my-bills/${id}/page`, who).expect(200);
    const link = company.links.find((l) => l.key === id)!;
    expect(company.links.filter((l) => l.key === id)).toHaveLength(1);
    expect((await post(`my-bills/${id}/sent`, who, { utr: '412345678901' }).expect(409)).body.code).toBe('BILL_CLOSED');
    company.pay(link, 100);
    wait(5000);
    await post(`my-bills/${id}/look`, who).expect(204);
    expect((await bill(who, id)).state).toBe('NEW');
    expect(await plansOf(who)).toEqual([]);
    const spy = vi.spyOn(company, 'answer').mockImplementation(() => new Response(JSON.stringify({ id: 'plink_abc1234', short_url: 'https://rzp.io.example.com/x' })));
    expect((await post(`my-bills/${await open(other)}/page`, other).expect(503)).body.code).toBe('PAYMENT_COMPANY_DOWN');
    spy.mockRestore();
  });

  it('Test and Live are apart: test money only for test accounts, and in the database too', async () => {
    await ready(razorpay('TEST'));
    await choose('RAZORPAY', 'TEST');
    const [real, test] = [await make(), await tester()];
    expect((await get('my-bills/now', real).expect(200)).body.open).toBe(false);
    expect((await post('my-bills', real, { tier: 'BASIC' }).expect(409)).body.code).toBe('PAY_SOON');
    const { id, link } = await started(test);
    expect((await db.query('SELECT mode, number FROM payments WHERE id = $1', [id])).rows[0]).toMatchObject({ mode: 'TEST', number: expect.stringMatching(/^TEST-/) });
    company.pay(link);
    wait(5000);
    await post(`my-bills/${id}/look`, test).expect(204);
    expect((await bill(test, id)).state).toBe('PAID');
    // Live: the test account stays with test money.
    await ready(razorpay('LIVE'));
    await choose('RAZORPAY');
    expect((await bill(test, await open(test, 'PREMIUM'))).provider).toBe('RAZORPAY');
    expect((await db.query(`SELECT DISTINCT mode FROM payments WHERE user_id = $1`, [test.id])).rows).toEqual([{ mode: 'TEST' }]);
    // Without test keys it goes through UPI, where nothing has to be paid.
    await db.query(`DELETE FROM payment_keys WHERE mode = 'TEST'`);
    expect((await bill(test, await open(test, 'NORMAL'))).pay.link).toContain('upi://');
    for (const [who, mode] of [[real, 'TEST'], [test, 'LIVE']] as const)
      await expect(db.query(`INSERT INTO payments (user_id, kind, role, tier, item, amount_paise, provider, mode) SELECT id, 'PLAN', role, 'BASIC', '{}', 100, 'RAZORPAY', $2 FROM users WHERE id = $1`, [who.id, mode])).rejects.toThrow(/apart/);
    const paid = `state = 'PAID', transaction_id = 'x-${randomUUID()}', sent_at = now()`;
    const upi = (await db.query(`SELECT id FROM payments WHERE user_id = $1 AND provider = 'UPI'`, [test.id])).rows[0].id;
    // A UPI payment is never "paid" without a look.
    await expect(db.query(`UPDATE payments SET ${paid} WHERE id = $1`, [upi])).rejects.toThrow(/does not go/);
    await expect(db.query(`UPDATE payments SET gateway_ref = 'plink_other' WHERE id = $1`, [id])).rejects.toThrow();
  });

  it('the Rs 1 test: only Super Admin with his code; new keys need a new one; the message of the company is enough too', async () => {
    const body = { provider: 'RAZORPAY', mode: 'LIVE' };
    for (const role of ['STAFF', 'BROKER']) {
      const other = await make(role);
      await post('admin/payment/test', other, body).expect(403);
      await post('admin/payment/tested', other, body).expect(403);
    }
    expect((await post('admin/payment/test', admin, body).expect(409)).body.code).toBe('PAYMENT_KEYS_WRONG');
    await post('admin/payment/keys', admin, razorpay('LIVE')).expect(204);
    const tired = await make('SUPER_ADMIN');
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '3 hours' WHERE user_id = $1`, [tired.id]);
    expect((await post('admin/payment/test', tired, body).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    await post('admin/payment/test', admin, body).expect(200);
    const link = company.links.at(-1)!;
    company.pay(link);
    await say('razorpay', razorpayMessage(razorpay('LIVE').webhook, link.ref)).expect(200);
    const tested = async () => (await get('admin/payment', admin).expect(200)).body.keys[0].tested;
    await vi.waitFor(async () => expect(await tested()).toBe(true));
    await post('admin/payment/keys', admin, razorpay('LIVE')).expect(204);
    expect(await tested()).toBe(false);
    // Paid with the old keys, and the clock: the new ones stay untested.
    await tick();
    expect(await tested()).toBe(false);
    expect((await db.query(`SELECT count(*)::int AS n FROM payments WHERE amount_paise = 100 AND provider = 'RAZORPAY'`)).rows[0].n).toBe(0);
  });
});
