import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { type INestApplication, Logger } from '@nestjs/common';
import { gatewayKeyProblems, isUpiId, SAMPLE_UPI, upiLink } from '@aangan/validation';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { decryptText } from '../src/common/crypto.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
/** Made up, and put together here so that no scan takes it for a real key. */
const madeUp = (...parts: string[]) => parts.join('');
const RAZORPAY = { provider: 'RAZORPAY', mode: 'LIVE', id: madeUp('rzp_live_', '8example', 'xxQa'), secret: madeUp('only-', 'for-', 'this-test'), webhook: madeUp('its-', 'own-word') };
const CASHFREE = { provider: 'CASHFREE', mode: 'TEST', id: madeUp('TEST', '0000', 'example'), secret: madeUp('cfsk_ma_test_', 'example') };

describe('what a UPI ID and a key look like', () => {
  it('UPI ID: name@bank; the link carries whole paise as rupees, the name and the note', () => {
    for (const id of ['aangan@okaxis', '9876543210@ybl', 'a.b-c_d@kotak811']) expect(isUpiId(id), id).toBe(true);
    for (const id of ['', 'aangan', 'a@okaxis', 'aangan@', 'aangan@x', 'aangan@gmail.com', 'aan gan@okaxis', `${'a'.repeat(100)}@okaxis`, null]) expect(isUpiId(id), String(id)).toBe(false);
    expect(upiLink({ id: 'aangan@okaxis', name: 'Aangan & Co', paise: 49_900, note: 'Aangan INV-1024' })).toBe('upi://pay?pa=aangan%40okaxis&pn=Aangan%20%26%20Co&am=499.00&cu=INR&tn=Aangan%20INV-1024');
  });
  it('a key for testing never goes in as a live one, nor the other way round', () => {
    expect(gatewayKeyProblems('RAZORPAY', 'LIVE', RAZORPAY)).toEqual([]);
    expect(gatewayKeyProblems('RAZORPAY', 'TEST', RAZORPAY)).toEqual(['id']);
    expect(gatewayKeyProblems('RAZORPAY', 'LIVE', { ...RAZORPAY, webhook: undefined })).toEqual(['webhook']);
    expect(gatewayKeyProblems('CASHFREE', 'TEST', CASHFREE)).toEqual([]);
    expect(gatewayKeyProblems('CASHFREE', 'LIVE', CASHFREE)).toEqual(['id', 'secret']);
    expect(gatewayKeyProblems('CASHFREE', 'TEST', { id: 'has a space', secret: 'short' })).toEqual(['id', 'secret']);
  });
});

// Settings > Payment (V5-17; Phase 11.3): UPI with his own ID, or a company whose keys he types in.
describe('Payment settings (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  const asked: { url: string; headers: Record<string, string> }[] = [];
  let answer: number | 'down';

  const http = () => request(app.getHttpServer());
  const get = (path: string, who = admin) => http().get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, body: object = {}, who = admin) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const settings = async () => (await get('admin/payment').expect(200)).body;
  /** Only what this Super Admin did: another test on the same database may have changed the settings too, with a clock of its own. */
  const record = async () => (await get('admin/audit?group=payments&limit=50').expect(200)).body.items.filter((x: { by: { id: string } | null }) => x.by?.id === admin.id);
  const clean = () => db.query(`DELETE FROM platform_settings WHERE key LIKE 'payment.%'`).then(() => db.query('DELETE FROM payment_keys'));

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    const real = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (!/razorpay|cashfree/.test(String(url))) return real(url, init);
      asked.push({ url: String(url), headers: init?.headers as Record<string, string> });
      if (answer === 'down') throw new TypeError('fetch failed');
      return new Response('{}', { status: answer });
    });
  });
  beforeEach(async () => {
    asked.length = 0;
    answer = 200;
    await clean();
    // The app keeps a setting for 15 seconds.
    vi.setSystemTime(Date.now() + 20_000);
  });
  afterAll(async () => {
    vi.useRealTimers();
    await clean();
    await db.end();
    await app.close();
  });

  it('it comes with UPI and a sample ID; only Super Admin sees it, never staff or a member', async () => {
    expect(await settings()).toMatchObject({ method: { provider: 'UPI', mode: 'LIVE' }, upi: SAMPLE_UPI, sample: true, keys: [], example: { price: 499, days: 30 } });
    for (const role of ['STAFF', 'BROKER', 'CUSTOMER']) {
      const other = await memberWithSessions(db, secret, { role });
      await get('admin/payment', other).expect(403);
      await get('admin/payment/qr?id=a.b@okaxis&name=A', other).expect(403);
      await post('admin/payment', { method: { provider: 'UPI', mode: 'LIVE' } }, other).expect(403);
      await post('admin/payment/keys', RAZORPAY, other).expect(403);
    }
  });

  it('his own ID: the code again, the QR code before it is saved, a line in the record, and back again', async () => {
    const own = { id: 'aangan.shop@okhdfcbank', name: 'Aangan Junagadh' };
    expect((await get(`admin/payment/qr?${new URLSearchParams(own)}`).expect(200)).body.svg).toMatch(/^<svg/);
    expect((await get('admin/payment/qr?id=wrong&name=A').expect(400)).body.code).toBe('UPI_WRONG');
    const old = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '1 hour' WHERE user_id = $1`, [old.id]);
    expect((await post('admin/payment', { upi: own }, old).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    expect((await post('admin/payment', { upi: { id: 'aangan@gmail.com', name: 'A' } }).expect(400)).body.code).toBe('UPI_WRONG');
    await post('admin/payment', { upi: own }).expect(204);
    expect(await settings()).toMatchObject({ upi: own, sample: false });
    const [line] = await record();
    expect(line).toMatchObject({ action: 'payment.upi.change', back: true, facts: [{ what: 'upiId', from: SAMPLE_UPI.id, to: own.id }, { what: 'upiName', from: 'Aangan', to: own.name }] });
    // The same once more changes nothing.
    await post('admin/payment', { upi: own }).expect(204);
    expect((await record()).filter((r: { action: string; facts: unknown[] }) => r.action === 'payment.upi.change' && JSON.stringify(r.facts).includes(own.id))).toHaveLength(1);
    await post(`admin/audit/${line.id}/back`, { reason: 'It was the wrong one' }).expect(204);
    expect(await settings()).toMatchObject({ upi: SAMPLE_UPI, sample: true });
    // Never in the settings file: it belongs to one Aangan, and money goes there.
    expect(JSON.stringify((await get('admin/settings-file').expect(200)).body)).not.toContain('okaxis');
  });

  it('keys: the company is asked first, they are kept encrypted and never come out', async () => {
    answer = 401;
    expect((await post('admin/payment/keys', RAZORPAY).expect(400)).body.code).toBe('PAYMENT_KEYS_REFUSED');
    answer = 'down';
    expect((await post('admin/payment/keys', RAZORPAY).expect(503)).body.code).toBe('PAYMENT_COMPANY_DOWN');
    expect((await post('admin/payment/keys', { ...RAZORPAY, mode: 'TEST' }).expect(400)).body.code).toBe('PAYMENT_KEYS_WRONG');
    expect((await db.query('SELECT count(*)::int AS n FROM payment_keys')).rows[0].n).toBe(0);

    answer = 200;
    asked.length = 0;
    await post('admin/payment/keys', RAZORPAY).expect(204);
    expect(asked).toEqual([{ url: 'https://api.razorpay.com/v1/orders?count=1', headers: { Authorization: `Basic ${Buffer.from(`${RAZORPAY.id}:${RAZORPAY.secret}`).toString('base64')}` } }]);
    answer = 404;
    await post('admin/payment/keys', CASHFREE).expect(204);
    expect(asked[1]).toMatchObject({ url: 'https://sandbox.cashfree.com/pg/orders/aangan-key-check', headers: { 'x-client-id': CASHFREE.id, 'x-client-secret': CASHFREE.secret } });

    const all = await get('admin/payment').expect(200);
    expect(all.body.keys).toMatchObject([{ provider: 'RAZORPAY', mode: 'LIVE', hint: 'rzp_live_8••••Qa', tested: false }, { provider: 'CASHFREE', mode: 'TEST', tested: false }]);
    const logs = JSON.stringify((await db.query(`SELECT * FROM audit_logs WHERE action LIKE 'payment.%' OR entity_id LIKE '%admin/payment%'`)).rows) + JSON.stringify((await db.query('SELECT * FROM idempotency_keys')).rows);
    const rows = JSON.stringify((await db.query('SELECT * FROM payment_keys')).rows);
    for (const key of [RAZORPAY.id, RAZORPAY.secret, RAZORPAY.webhook, CASHFREE.id, CASHFREE.secret]) for (const place of [all.text, logs, rows]) expect(place).not.toContain(key);
    const { secret_sealed: sealed } = (await db.query(`SELECT secret_sealed FROM payment_keys WHERE provider = 'RAZORPAY'`)).rows[0];
    expect(decryptText(secret, 'payment-RAZORPAY-LIVE-secret', sealed)).toBe(RAZORPAY.secret);
    expect(decryptText(secret, 'payment-RAZORPAY-TEST-secret', sealed)).toBeNull();
    expect((await record()).map((r: { facts: unknown }) => r.facts)).toEqual(expect.arrayContaining([[{ what: 'payKeys', role: null, from: null, to: 'RAZORPAY.LIVE' }]]));
  });

  it('a company can only be chosen when a test payment went through with its keys; the others stay as they are', async () => {
    const choose = (provider: string, mode = 'LIVE') => post('admin/payment', { method: { provider, mode } });
    expect((await choose('RAZORPAY').expect(400)).body.code).toBe('PAYMENT_NOT_TESTED');
    await post('admin/payment/keys', RAZORPAY).expect(204);
    expect((await choose('RAZORPAY').expect(400)).body.code).toBe('PAYMENT_NOT_TESTED');
    await db.query('UPDATE payment_keys SET tested_at = now()');
    expect((await choose('RAZORPAY', 'TEST').expect(400)).body.code).toBe('PAYMENT_NOT_TESTED');
    await choose('RAZORPAY').expect(204);
    expect(await settings()).toMatchObject({ method: { provider: 'RAZORPAY', mode: 'LIVE' }, upi: SAMPLE_UPI });
    expect((await record())[0]).toMatchObject({ action: 'payment.method.change', facts: [{ what: 'payMethod', from: 'UPI', to: 'RAZORPAY.LIVE' }] });
    // New keys: they need a test payment of their own.
    await post('admin/payment/keys', { ...RAZORPAY, secret: madeUp('another-', 'one') }).expect(204);
    expect((await settings()).keys[0].tested).toBe(false);
    await choose('UPI').expect(204);
    expect((await choose('RAZORPAY').expect(400)).body.code).toBe('PAYMENT_NOT_TESTED');
  });

  it('nobody but the server reads the keys in the database, and nobody deletes them; a key that can be read is refused', async () => {
    await post('admin/payment/keys', RAZORPAY).expect(204);
    await db.query('BEGIN');
    await db.query('SET LOCAL ROLE aangan_app');
    await db.query(`SELECT set_config('app.user_id', $1, true), set_config('app.role', 'SUPER_ADMIN', true)`, [admin.id]);
    expect((await db.query('SELECT * FROM payment_keys')).rows).toEqual([]);
    await expect(db.query('DELETE FROM payment_keys')).rejects.toThrow(/permission denied/);
    await db.query('ROLLBACK');
    await expect(db.query(`INSERT INTO payment_keys (provider, mode, key_sealed, secret_sealed, hint) VALUES ('CASHFREE', 'LIVE', 'plain', 'plain', 'x')`)).rejects.toThrow(/sealed_check/);
  });
});
