import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { encryptText } from '../src/common/crypto.js';
import { DatabaseService, type DbActor } from '../src/database/database.service.js';
import { LiveEvents } from '../src/live/live-events.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>> & { name: string };
const INTERIOR = '01992000-0000-7000-8000-000000000203';

// Stars, ready words and the "Verified" badge of a vendor (P6; Phase 8.4).
describe('Rating and badge of a vendor (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let vendor: Person;
  let shop: string;
  let n = 0;

  const get = (path: string, who: { cookies: string[] } | null) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (role: string, name: string, status = 'ACTIVE') => {
    const person = await memberWithSessions(db, secret, { role, name, status });
    await db.query('UPDATE users SET phone_encrypted = $2, city = $3 WHERE id = $1', [person.id, encryptText(secret, 'phone', `+9198261${String(++n).padStart(5, '0')}`), 'Junagadh']);
    return { ...person, name };
  };
  const SHOP = { name: 'Soni Interiors', address: '12, Station Road', opensAt: null, closesAt: null, closedDays: [], categoryIds: [INTERIOR], areaIds: [] };
  /** Every test its own address: a shop has the badge once. */
  const open = async (who: Person, more: object = {}): Promise<string> => {
    await post('vendor/shop', who, { ...SHOP, address: `${++n}, Station Road`, ...more }).expect(204);
    return (await get('vendor/shop', who).expect(200)).body.publicId;
  };
  const as = (who: Person, role: 'CUSTOMER' | 'VENDOR'): DbActor => ({ kind: 'member', userId: who.id, role });
  const page = async (id = shop) => (await get(`site/vendors/${id}`, null).expect(200)).body;
  const ask = async (name: string) => {
    const who = await make('CUSTOMER', name);
    return { who, id: (await post('enquiries', who, { shopId: shop }).expect(200)).body.id as string };
  };
  const badge = async (who = vendor) => (await get('vendor/shop', who).expect(200)).body.badge;
  const row = async (who = vendor, view = 'waiting') => (await get(`admin/shops?view=${view}&limit=100${view === 'waiting' ? '&end=1' : ''}`, admin).expect(200)).body.items.find((r: { fullName: string }) => r.fullName === who.name);
  const count = async (path: string) => {
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    await get(path, null).expect(200);
    const asked = spy.mock.calls.length;
    spy.mockRestore();
    return asked;
  };

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    vi.spyOn(app.get(CaptchaService), 'verify').mockResolvedValue({ human: true, reasons: [] });
    admin = { ...(await memberWithSessions(db, secret, { role: 'SUPER_ADMIN', name: 'Owner One' })), name: 'Owner One' };
  });
  beforeEach(async () => {
    vendor = await make('VENDOR', `Vendor ${randomUUID().slice(0, 8)}`);
    shop = await open(vendor);
    await db.query('UPDATE sessions SET two_factor_verified_at = now() WHERE user_id = $1', [admin.id]);
  });
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('stars only from who asked this shop, with its own ready words; shown from three on, never who said it', async () => {
    expect((await page()).reviews).toEqual({ n: 0, stars: null, spread: [], points: [], words: [] });
    const [a, b, c] = [await ask('Asha Mehta'), await ask('Bharat Shah'), await ask('Chirag Dave')];
    await post(`enquiries/${a.id}/rating`, a.who, { stars: 5, points: ['GOOD_WORK', 'POLITE', 'AS_SAID'] }).expect(204);
    // Only words of a shop; said again = the new one counts.
    expect((await get(`enquiries/${a.id}`, a.who).expect(200)).body.rating).toEqual({ stars: 5, points: ['GOOD_WORK', 'POLITE'], words: null, state: null, reason: null });
    await post(`enquiries/${b.id}/rating`, b.who, { stars: 1, points: ['RUDE'] }).expect(204);
    await post(`enquiries/${b.id}/rating`, b.who, { stars: 2, points: ['LATE', 'GOOD_WORK'] }).expect(204);
    expect(await page()).toMatchObject({ rating: null, reviews: { n: 2, stars: null, spread: [], points: [], words: [] } });
    await post(`enquiries/${c.id}/rating`, c.who, { stars: 4, points: ['GOOD_WORK'] }).expect(204);
    const seen = await page();
    expect(seen).toMatchObject({ rating: { stars: 3.7, n: 3 }, reviews: { n: 3, stars: 3.7, spread: [0, 1, 0, 1, 1], points: [{ point: 'GOOD_WORK', n: 2 }, { point: 'POLITE', n: 1 }, { point: 'LATE', n: 1 }] } });
    for (const name of ['Asha', 'Bharat', 'Chirag', a.who.id]) expect(JSON.stringify(seen)).not.toContain(name);
    // The vendor sees the same numbers, and nothing of one customer.
    expect((await get('vendor/shop/stars', vendor).expect(200)).body).toEqual(seen.reviews);
    expect((await get(`enquiries/${b.id}`, vendor).expect(200)).body.rating).toBeNull();
    expect(await app.get(DatabaseService).run(as(vendor, 'VENDOR'), (d) => d.rating.count())).toBe(0);
    await get('vendor/shop/stars', a.who).expect(403);
  });

  it('not by himself, not by who never asked, not a test account for a real shop: the database decides', async () => {
    const { id } = await ask('Asha Mehta');
    await post(`enquiries/${id}/rating`, vendor, { stars: 5, points: [] }).expect(403);
    const stranger = await make('CUSTOMER', 'Stranger');
    const database = app.get(DatabaseService);
    for (const [who, role] of [[stranger, 'CUSTOMER'], [vendor, 'VENDOR']] as const) await expect(database.run(as(who, role), (d) => d.rating.create({ data: { fromId: who.id, toId: vendor.id, stars: 5 } }))).rejects.toThrow();
    const test = '01992900-0000-7000-8000-000000000001';
    await expect(database.run({ kind: 'system', reason: 'a test account rates a real shop' }, (d) => d.rating.create({ data: { fromId: test, toId: vendor.id, stars: 5 } }))).rejects.toThrow('no enquiry between these two');
  });

  it('the badge: asked with an address, given by Super Admin with his code; on the website and in the change log', async () => {
    const bare = await make('VENDOR', `Bare ${randomUUID().slice(0, 8)}`);
    expect((await post('vendor/shop/badge', bare).expect(409)).body.code).toBe('SHOP_NOT_READY');
    await open(bare, { address: null });
    expect((await post('vendor/shop/badge', bare).expect(409)).body.code).toBe('SHOP_NOT_READY');
    expect(await badge()).toEqual({ verified: null, waiting: null, refused: null });
    expect((await page()).verified).toBe(false);
    await post('vendor/shop/badge', vendor).expect(204);
    expect((await post('vendor/shop/badge', vendor).expect(409)).body.code).toBe('RERA_WAITING');
    const waits = await row();
    expect(waits).toMatchObject({ role: 'VENDOR', outcome: null, otherAccount: false, number: expect.stringMatching(/^Soni Interiors, \d+, Station Road$/), shop: { id: shop, phone: expect.stringMatching(/^\+9198261/), categories: [{ en: expect.any(String) }] } });
    // Not among the RERA numbers, and one more thing to do on Home.
    expect((await get('admin/rera?limit=100&end=1', admin).expect(200)).body.items.some((r: { id: string }) => r.id === waits.id)).toBe(false);
    expect((await get('admin/dashboard', admin).expect(200)).body.todo.counts.shop).toBeGreaterThan(0);
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '6 minutes' WHERE user_id = $1`, [admin.id]);
    await post(`admin/shops/${waits.id}/approve`, admin).expect(403);
    await db.query('UPDATE sessions SET two_factor_verified_at = now() WHERE user_id = $1', [admin.id]);
    // A RERA door does not open a shop.
    await post(`admin/rera/${waits.id}/approve`, admin).expect(409);
    const told = vi.spyOn(app.get(LiveEvents), 'tell');
    await post(`admin/shops/${waits.id}/approve`, admin).expect(204);
    expect(told).toHaveBeenCalledWith(vendor.id, 'listings');
    expect((await page()).verified).toBe(true);
    expect(await badge()).toMatchObject({ verified: waits.number, waiting: null });
    expect((await get(`admin/members/${vendor.id}`, admin).expect(200)).body).toMatchObject({ rera: { verified: null }, history: [{ action: 'member.shop_give' }] });
    expect((await get('admin/audit?group=members', admin).expect(200)).body.items[0]).toMatchObject({ action: 'member.shop_give', facts: [{ what: 'shop', from: null, to: waits.number }] });
  });

  it('refused, taken away and given again; another name or address = the badge is gone', async () => {
    await post('vendor/shop/badge', vendor).expect(204);
    const first = await row();
    await post(`admin/shops/${first.id}/refuse`, admin, {}).expect(400);
    await post(`admin/shops/${first.id}/refuse`, admin, { reason: 'Nobody at this address' }).expect(204);
    expect(await badge()).toMatchObject({ verified: null, refused: { reason: 'Nobody at this address' } });
    await post('vendor/shop/badge', vendor).expect(204);
    await post('vendor/shop/badge/take-back', vendor).expect(204);
    expect((await post('vendor/shop/badge/take-back', vendor).expect(409)).body.code).toBe('RERA_GONE');
    await post('vendor/shop/badge', vendor).expect(204);
    await post(`admin/shops/${(await row()).id}/approve`, admin).expect(204);
    const given = await row(vendor, 'decided');
    await post(`admin/shops/${given.id}/remove`, admin, { reason: 'By mistake' }).expect(204);
    expect((await page()).verified).toBe(false);
    expect(await row(vendor, 'decided')).toMatchObject({ outcome: 'REMOVED', canGiveAgain: true });
    await post(`admin/shops/${given.id}/again`, admin).expect(204);
    expect((await page()).verified).toBe(true);
    // Hours change nothing, the name does; what waits goes too.
    const own = (await get('vendor/shop', vendor)).body;
    const same = { ...SHOP, address: own.address };
    await post('vendor/shop', vendor, { ...same, opensAt: 600, closesAt: 1200 }).expect(204);
    expect((await page()).verified).toBe(true);
    await post('vendor/shop', vendor, { ...same, name: 'Soni Interiors and Sons' }).expect(204);
    expect((await page()).verified).toBe(false);
    expect(await badge()).toMatchObject({ verified: null, waiting: null });
    await post('vendor/shop/badge', vendor).expect(204);
    await post('vendor/shop', vendor, same).expect(204);
    expect(await badge()).toMatchObject({ waiting: null });
  });

  it('one shop, one badge: the same name and address in another account is marked and refused', async () => {
    const twin = await make('VENDOR', `Twin ${randomUUID().slice(0, 8)}`);
    const { address } = (await get('vendor/shop', vendor)).body;
    await open(twin, { name: 'SONI Interiors', address });
    for (const who of [vendor, twin]) await post('vendor/shop/badge', who).expect(204);
    const [a, b] = [await row(), await row(twin)];
    expect([a.otherAccount, b.otherAccount]).toEqual([true, true]);
    const both = await Promise.all([a.id, b.id].map((id) => post(`admin/shops/${id}/approve`, admin)));
    expect(both.map((r) => r.status).sort()).toEqual([204, 409]);
  });

  it('only Super Admin and staff with the right give it: not other staff, not the vendor in the database, and never for a shop that says something else', async () => {
    await post('vendor/shop/badge', vendor).expect(204);
    const { id, number } = await row();
    const officer = await memberWithSessions(db, secret, { role: 'STAFF' });
    await db.query(`UPDATE users SET staff_role_id = (SELECT id FROM staff_roles WHERE key = 'support') WHERE id = $1`, [officer.id]);
    await get('admin/shops', officer).expect(403);
    await get('admin/shops', vendor).expect(403);
    const database = app.get(DatabaseService);
    await expect(database.run(as(vendor, 'VENDOR'), (d) => d.reraNumber.update({ where: { id }, data: { status: 'VERIFIED' } }))).rejects.toThrow('only Super Admin or staff with the right gives this badge');
    await expect(database.run(as(vendor, 'VENDOR'), (d) => d.reraNumber.update({ where: { id }, data: { number: 'Another shop' } }))).rejects.toThrow('what was asked stays');
    await expect(database.run({ kind: 'system', reason: 'test' }, (d) => d.reraNumber.create({ data: { userId: vendor.id, kind: 'SHOP', number: `${number} 2`, status: 'VERIFIED' } }))).rejects.toThrow('not the shop as it is now');
  });

  it('shops of test accounts: a list of their own; the website list asks the same number of questions for one and for many', async () => {
    expect((await get('admin/shops?test=1', admin).expect(200)).body.items.every((r: { fullName: string }) => r.fullName.startsWith('Test '))).toBe(true);
    const solar = '01992000-0000-7000-8000-000000000213';
    await open(vendor, { categoryIds: [solar] });
    const one = await count(`site/vendors?category=${solar}`);
    for (let i = 0; i < 5; i++) await open(await make('VENDOR', `More ${i}`), { categoryIds: [solar] });
    expect((await get(`site/vendors?category=${solar}`, null).expect(200)).body.items.length).toBeGreaterThan(5);
    expect(await count(`site/vendors?category=${solar}`)).toBe(one);
  });
});
