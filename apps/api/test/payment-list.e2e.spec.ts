import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const DAY = 24 * 60 * 60_000;
const utr = () => String(100_000_000_000 + Math.floor(Math.random() * 899_999_999_999));

// "Payments aur invoices" (P1, P7 Finance Manager; Phase 11.7): the list, the bill, and who may see them.
describe('Payments and bills (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let finance: Person;

  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Person) => http().get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = (role = 'BROKER', name = 'Kiran Joshi') => memberWithSessions(db, secret, { role, name });
  const choose = async (who: Person, tier = 'BASIC') => ((await post('my-bills', who, { tier }).expect(200)).body as { id: string }).id;
  const pay = async (who: Person, tier = 'BASIC', number = utr()) => {
    const id = await choose(who, tier);
    await post(`my-bills/${id}/sent`, who, { utr: number }).expect(204);
    return id;
  };
  const found = (id: string, who = admin) => post(`admin/payments/${id}/found`, who);
  const listed = async (query: string, who = admin) => (await get(`admin/payments?limit=100${query}`, who).expect(200)).body as { items: Record<string, unknown>[]; total: number };
  const ids = async (query: string, who = admin) => (await listed(query, who)).items.map((r) => r.id);
  const one = async (id: string, who = admin) => (await get(`admin/payments/${id}`, who).expect(200)).body;
  const numbers = async (who = admin, test = '') => (await get(`admin/payments/numbers${test}`, who).expect(200)).body;
  /** One of the test accounts ("Switch panel"). */
  const tester = async (id: string): Promise<Person> => {
    const res = await post('admin/test-panel/open', admin, { id }).expect(204);
    return { id, sessionIds: [], cookies: [`${admin.cookies[0]}; ${String((res.headers['set-cookie'] as unknown as string[])[0]).split(';')[0]}`] };
  };

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    await db.query(`DELETE FROM platform_settings WHERE key LIKE 'payment.%' OR key LIKE 'plans.%'`);
    await db.query(`INSERT INTO platform_settings (key, value, updated_at) VALUES ('payment.upi', '{"id":"aangan.real@okhdfcbank","name":"Aangan"}', now())`);
    app = await createApp(config);
    await app.init();
    admin = await make('SUPER_ADMIN', 'Owner One');
    finance = await staffWith(db, secret, ['finance.view'], 'Finance Hetal');
  });
  afterAll(async () => {
    await db.query(`DELETE FROM platform_settings WHERE key LIKE 'payment.%'`);
    await db.end();
    await app.close();
  });

  it('one line for every payment, however it stands; the numbers on top are those of the lists', async () => {
    const [a, b, c, d] = [await make(), await make(), await make(), await make()];
    const [paid, waits, refused, open] = [await pay(a, 'NORMAL'), await pay(b), await pay(c), await choose(d)];
    const before = await numbers();
    await found(paid).expect(204);
    await post(`admin/payments/${refused}/not-found`, admin, { reason: 'Not in the bank' }).expect(204);
    const shown = { PAID: paid, WAITING: waits, REFUSED: refused, UNPAID: open };
    for (const [show, id] of Object.entries(shown)) {
      const list = await listed(`&show=${show}`);
      expect(list.items.map((r) => r.id), show).toContain(id);
      for (const [other, no] of Object.entries(shown)) if (other !== show) expect(list.items.map((r) => r.id), `${other} under ${show}`).not.toContain(no);
      expect((await numbers())[show]).toBe(list.total);
    }
    const all = await listed('');
    expect(all.items.map((r) => r.id)).toEqual(expect.arrayContaining([paid, waits, refused]));
    expect(all.items.map((r) => r.id)).not.toContain(open);
    const now = await numbers();
    expect(now.total).toBe(all.total);
    expect([now.month.paise - before.month.paise, now.month.n - before.month.n]).toEqual([59_900, 1]);
    expect(all.items.find((r) => r.id === paid)).toEqual({
      id: paid, number: expect.stringMatching(/^INV-\d+$/), state: 'PAID', provider: 'UPI', tier: 'NORMAL', what: null, name: { en: 'Normal', hi: expect.any(String), gu: expect.any(String) }, days: 30, paise: 59_900,
      at: expect.any(String), paidAt: expect.any(String), transactionId: expect.stringMatching(/^\d{12}$/), member: { id: a.id, fullName: 'Kiran Joshi', firm: null, role: 'BROKER' },
    });
  });

  it('one payment: who looked and when, and the bill only once the money is there', async () => {
    const who = await make('VENDOR', 'Mehul Patel');
    await db.query(`INSERT INTO vendor_shops (id, user_id, name, updated_at) VALUES ($1, $2, 'Patel Interiors', now())`, [randomUUID(), who.id]);
    const id = await pay(who);
    expect(await one(id)).toMatchObject({ state: 'WAITING', decidedBy: null, bill: null, test: false, photo: false, member: { fullName: 'Mehul Patel', firm: 'Patel Interiors' } });
    expect((await get(`my-bills/${id}`, who).expect(200)).body.paper).toBeNull();
    await found(id).expect(204);
    const full = await one(id);
    expect(full).toMatchObject({ state: 'PAID', decidedBy: 'Owner One', reason: null });
    const { bill } = full;
    expect(bill).toMatchObject({ number: full.number, payer: 'Mehul Patel', firm: 'Patel Interiors', role: 'VENDOR', paise: 49_900, transactionId: full.transactionId });
    expect(Date.parse(bill.to) - Date.parse(bill.from)).toBe(30 * DAY);
    // The member has the same one, and only he.
    expect((await get(`my-bills/${id}`, who).expect(200)).body.paper).toEqual(bill);
    await get(`my-bills/${id}`, await make('VENDOR')).expect(404);
    // It stays as it was written, also when he has another name later; nobody writes into it.
    await db.query(`UPDATE users SET full_name = 'Somebody Else' WHERE id = $1`, [who.id]);
    await db.query(`UPDATE vendor_shops SET name = 'New Shop' WHERE user_id = $1`, [who.id]);
    expect((await one(id)).bill).toEqual(bill);
    await expect(db.query(`UPDATE payments SET payer_name = 'X' WHERE id = $1`, [id])).rejects.toThrow(/stays as it was written/);
    await get(`admin/payments/${randomUUID()}`, admin).expect(404);
  });

  it('found by the number of the bill or the payment, a name, a firm, an email; a part of a phone number finds nobody', async () => {
    const who = await make('BROKER', 'Zarna Vaghela');
    await db.query(`INSERT INTO broker_profiles (id, user_id, office, updated_at) VALUES ($1, $2, 'Girnar Estate', now())`, [randomUUID(), who.id]);
    const number = utr();
    const id = await pay(who, 'BASIC', number);
    const { number: bill } = await one(id);
    const email = (await db.query('SELECT email FROM users WHERE id = $1', [who.id])).rows[0].email as string;
    for (const q of [bill, bill.toLowerCase(), bill.replace('INV-', ''), number, 'zarna vag', 'girnar est', email]) expect(await ids(`&q=${encodeURIComponent(q)}`), q).toEqual([id]);
    expect(await ids(`&q=${number.slice(0, 8)}`)).toEqual([]);
    expect(await ids('&q=zarna&show=PAID')).toEqual([]);
  });

  it('the Finance Manager sees payments and bills and says whether the money is there; never a method, a key or a price', async () => {
    const who = await make('BUILDER', 'Dhaval Shah');
    await db.query(`DELETE FROM news WHERE user_id = $1`, [finance.id]);
    const id = await pay(who);
    expect((await db.query('SELECT kind, link FROM news WHERE user_id = $1', [finance.id])).rows).toEqual([{ kind: 'WORK.PAYMENT', link: '/app/payments?show=check' }]);
    expect(await ids('&show=WAITING', finance)).toEqual(await ids('&show=WAITING'));
    expect(await numbers(finance)).toEqual(await numbers());
    expect(await one(id, finance)).toMatchObject({ member: { fullName: 'Dhaval Shah' }, state: 'WAITING' });
    expect((await get('admin/payments/check?limit=100', finance).expect(200)).body.items.map((r: { id: string }) => r.id)).toContain(id);
    const todo = (await get('staff/today', finance).expect(200)).body.todo as { kind: string; n: number }[];
    expect(todo.map((w) => w.kind)).toEqual(['payment']);
    expect(todo[0]?.n).toBe((await get('admin/payments/waiting', finance).expect(200)).body.waiting);
    // He has no right to open members: an email tells him nothing.
    const email = (await db.query('SELECT email FROM users WHERE id = $1', [who.id])).rows[0].email as string;
    expect(await ids(`&q=${encodeURIComponent(email)}`, finance)).toEqual([]);

    await found(id, finance).expect(204);
    const { bill, ...full } = await one(id, finance);
    expect(full).toMatchObject({ state: 'PAID', decidedBy: 'Finance Hetal' });
    expect(Date.parse(bill.to) - Date.parse(bill.from)).toBe(30 * DAY);
    expect((await db.query(`SELECT actor_role FROM audit_logs WHERE entity_id = $1 AND action = 'payment.found'`, [who.id])).rows).toEqual([{ actor_role: 'STAFF' }]);
    const wrong = await pay(await make());
    await post(`admin/payments/${wrong}/not-found`, finance, { reason: 'Not in the bank' }).expect(204);

    for (const path of ['admin/payment', 'admin/plans']) await get(path, finance).expect(403);
    for (const path of ['admin/payment', 'admin/payment/keys', 'admin/payment/test', 'admin/payment/tested', 'admin/plans']) await post(path, finance).expect(403);
  });

  it('nobody else: other staff, members, no login; the database gives staff without the right no row either', async () => {
    const who = await make();
    const id = await pay(who);
    const support = await staffWith(db, secret, ['members.view', 'tickets.work'], 'Support Ravi');
    for (const other of [support, await make(), await make('CUSTOMER')]) {
      for (const path of ['admin/payments', 'admin/payments/numbers', `admin/payments/${id}`]) await get(path, other).expect(403);
      await found(id, other).expect(403);
    }
    await http().get('/api/v1/admin/payments').expect(401);
    const seen = async (staff: Person, table: string) => {
      const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
      await client.connect();
      try {
        await client.query('BEGIN');
        await client.query(`SELECT set_config('app.user_id', $1, true), set_config('app.role', 'STAFF', true)`, [staff.id]);
        await client.query('SET LOCAL ROLE aangan_app');
        return (await client.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n as number;
      } finally {
        await client.query('ROLLBACK');
        await client.end();
      }
    };
    expect(await seen(support, 'payments')).toBe(0);
    expect(await seen(support, 'subscriptions')).toBe(0);
    expect(await seen(finance, 'payments')).toBeGreaterThan(0);
  });

  it('the test accounts are a side of their own: for Super Admin behind a button, for real staff not there, and test staff never touch a real payment', async () => {
    const [mine, real] = [await pay(await tester('01992900-0000-7000-8000-000000000052')), await pay(await make())]; // Test Vendor 2
    const manager = await tester('01992900-0000-7000-8000-000000000064'); // Test Finance Manager: one test account is open at a time
    const before = await numbers();
    expect(await ids('')).not.toContain(mine);
    expect(await ids('&test=1')).toContain(mine);
    expect(await ids('&test=1')).not.toContain(real);
    // Real staff who ask for the test ones get what is theirs.
    expect(await ids('&test=1', finance)).not.toContain(mine);
    await get(`admin/payments/${mine}`, finance).expect(404);
    await found(mine, finance).expect(404);
    expect(await ids('', manager)).toContain(mine);
    expect(await ids('', manager)).not.toContain(real);
    await get(`admin/payments/${real}`, manager).expect(404);
    await found(real, manager).expect(404);
    await found(mine, manager).expect(204);
    expect(await numbers()).toEqual(before);
    expect((await one(mine)).bill).toMatchObject({ number: expect.stringMatching(/^TEST-\d+$/) });
    expect((await numbers(admin, '?test=1')).PAID).toBeGreaterThan(0);
  });

  it('his own bills: only his, the newest on top, page by page; one he put away is not there', async () => {
    const who = await make('CUSTOMER');
    const first = await pay(who, 'NORMAL');
    await found(first).expect(204);
    await choose(who, 'NORMAL');
    const last = await choose(who, 'PREMIUM');
    const list = (await get('my-bills', who).expect(200)).body as { items: Record<string, unknown>[]; total: number };
    expect(list.items.map((r) => [r.id, r.state])).toEqual([[last, 'NEW'], [first, 'PAID']]);
    expect(list.total).toBe(2);
    expect(Object.keys(list.items[0]!).sort()).toEqual(['at', 'days', 'id', 'name', 'number', 'paidAt', 'paise', 'provider', 'state', 'tier', 'what']);
    expect((await get('my-bills', await make('CUSTOMER')).expect(200)).body.total).toBe(0);
    await get('my-bills?limit=100', who).expect(400);
    await get('my-bills', admin).expect(403);
  });

  it('page by page the same lines; a long list costs no more questions to the database than a short one', async () => {
    while ((await listed('')).total <= 24) await pay(await make());
    const { items } = await listed('');
    const page = async (query: string) => (await get(`admin/payments?limit=10${query}`, admin).expect(200)).body.items.map((r: { id: string }) => r.id);
    expect(await page('')).toEqual(items.slice(0, 10).map((r) => r.id));
    expect(await page(`&cursor=${String(items[9]!.id)}`)).toEqual(items.slice(10, 20).map((r) => r.id));
    expect(await page(`&cursor=${String(items[10]!.id)}&back=1`)).toEqual(items.slice(0, 10).map((r) => r.id));
    const queries = async (path: string) => {
      const counts: number[] = [];
      for (let i = 0; i < 3; i++) {
        const spy = vi.spyOn(pg.Client.prototype, 'query');
        await get(path, admin).expect(200);
        counts.push(spy.mock.calls.length);
        spy.mockRestore();
      }
      return Math.min(...counts);
    };
    expect(await queries('admin/payments?limit=20')).toBe(await queries('admin/payments?limit=100&show=PAID&q=Mehul'));
  });
});
