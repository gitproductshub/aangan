import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { LiveEvents } from '../src/live/live-events.js';
import { memberWithSessions, withWhy } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const FLAT = '01992000-0000-7000-8000-000000000101';
const CITY = '01992000-0000-7000-8000-000000000301';

// From "sent" to Live, 60 days, "still available?" and Sold (P1 Listing, P5 Bechna, V3-3, V3-6, V3-7; Phase 3.4).
describe('A property goes Live (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let staff: Person;

  const get = (path: string, who: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) =>
    request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(withWhy(path, body));
  const make = (role = 'CUSTOMER', name?: string) => memberWithSessions(db, secret, { role, name });
  const draft = async (who: Person, areaText = 'Zanzarda Road'): Promise<string> => {
    const { id } = (await post('my-listings', who, { purpose: 'SELL', typeId: FLAT }).expect(200)).body;
    await post(`my-listings/${id}/save`, who, { cityId: CITY, areaText, size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, floor: 2, floors: 4, possession: 'READY' }).expect(204);
    return id;
  };
  const sent = async (who: Person, areaText?: string) => {
    const id = await draft(who, areaText);
    await post(`my-listings/${id}/send`, who).expect(200);
    return id;
  };
  const live = async (who: Person) => {
    const id = await sent(who);
    await post(`admin/listings/${id}/approve`, admin).expect(204);
    return id;
  };
  const one = async (id: string, who: Person) => (await get(`my-listings/${id}`, who).expect(200)).body;
  const summary = async (who: Person) => (await get('my-listings/summary', who).expect(200)).body;
  /** Time goes on: both dates so many days back. */
  const days = (id: string, n: number) => db.query(`UPDATE listings SET live_until = live_until - make_interval(days => $2), confirmed_at = confirmed_at - make_interval(days => $2) WHERE id = $1`, [id, n]);
  const from = (iso: string) => Math.round((Date.parse(iso) - Date.now()) / 86_400_000);

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    [admin, staff] = [await make('SUPER_ADMIN'), await make('STAFF')];
  });
  afterAll(async () => {
    await db.query(`DELETE FROM platform_settings WHERE key IN ('listings.free_per_customer', 'listings.video_minutes')`);
    await db.end();
    await app.close();
  });

  it('approve = Live for 60 days, the owner is told at once; only Super Admin decides', async () => {
    const who = await make();
    const id = await sent(who);
    for (const other of [staff, who]) {
      await get('admin/listings', other).expect(403);
      await post(`admin/listings/${id}/approve`, other).expect(403);
    }
    const told: string[] = [];
    const stop = app.get(LiveEvents).bus.subscribe(who.id, (event) => told.push(event));
    await post(`admin/listings/${id}/approve`, admin).expect(204);
    stop();
    expect(told).toEqual(['listings']);
    const l = await one(id, who);
    expect(l).toMatchObject({ status: 'LIVE', ask: false, renew: false, negotiating: false });
    expect(from(l.liveUntil)).toBe(60);
    expect(from(l.hiddenFrom)).toBe(18);
    // Decided is decided.
    expect((await post(`admin/listings/${id}/approve`, admin).expect(409)).body.code).toBe('LISTING_CHANGED');
    const log = (await get('admin/audit?group=listings&limit=10', admin).expect(200)).body.items[0];
    expect(log).toMatchObject({ action: 'listing.approve', on: { id: who.id }, facts: [{ what: 'property', to: '3 BHK Flat, Zanzarda Road' }] });
  });

  it('reject: the owner reads why, puts it right and sends again; a Live one can be taken down', async () => {
    const who = await make();
    const id = await sent(who);
    await post(`admin/listings/${id}/reject`, admin).expect(400);
    await post(`admin/listings/${id}/reject`, admin, { reason: 'Price is not right' }).expect(204);
    expect(await one(id, who)).toMatchObject({ status: 'REJECTED', rejectReason: 'Price is not right' });
    await post(`my-listings/${id}/reopen`, who).expect(204);
    // Still there while it is put right, gone once it is sent.
    expect(await one(id, who)).toMatchObject({ status: 'DRAFT', rejectReason: 'Price is not right' });
    await post(`my-listings/${id}/send`, who).expect(200);
    expect(await one(id, who)).toMatchObject({ status: 'WAITING', rejectReason: null });
    await post(`admin/listings/${id}/approve`, admin).expect(204);
    await post(`admin/listings/${id}/reject`, admin, { reason: 'Not a real property' }).expect(204);
    expect(await one(id, who)).toMatchObject({ status: 'REJECTED', liveUntil: null });
  });

  it('several at once; what was taken back meanwhile is counted, not decided', async () => {
    const who = await make();
    const [a, b, c] = [await sent(who), await sent(who), await sent(who)];
    await post(`my-listings/${c}/reopen`, who).expect(204);
    expect((await post('admin/listings/together', admin, { ids: [a, b, c], action: 'approve' }).expect(200)).body).toEqual({ done: 2, skipped: 1 });
    await post('admin/listings/together', admin, { ids: [a, b], action: 'reject' }).expect(400);
    expect((await post('admin/listings/together', admin, { ids: [a, b], action: 'reject', reason: 'Same flat twice' }).expect(200)).body).toEqual({ done: 2, skipped: 0 });
  });

  it('"still available?" after 15 days, hidden after 18, back with one tap', async () => {
    const who = await make();
    const id = await live(who);
    await days(id, 14);
    expect(await one(id, who)).toMatchObject({ status: 'LIVE', ask: false });
    await days(id, 1);
    expect(await one(id, who)).toMatchObject({ status: 'LIVE', ask: true });
    expect((await summary(who)).ask).toMatchObject([{ id }]);
    await days(id, 3);
    expect(await one(id, who)).toMatchObject({ status: 'HIDDEN', ask: true });
    expect((await get('my-listings?status=HIDDEN', who).expect(200)).body.items).toMatchObject([{ id }]);
    expect((await get('my-listings?status=LIVE', who).expect(200)).body.total).toBe(0);
    await post(`my-listings/${id}/available`, who).expect(204);
    expect(await one(id, who)).toMatchObject({ status: 'LIVE', ask: false });
    // The answer does not make the 60 days longer.
    expect(from((await one(id, who)).liveUntil)).toBe(42);
  });

  it('60 days: renew in the last week or after the end, not before', async () => {
    const who = await make();
    const id = await live(who);
    expect((await post(`my-listings/${id}/renew`, who).expect(409)).body.code).toBe('LISTING_CHANGED');
    await days(id, 54);
    expect((await summary(who)).renew).toMatchObject([{ id, renew: true }]);
    await post(`my-listings/${id}/renew`, who).expect(204);
    expect(from((await one(id, who)).liveUntil)).toBe(60);
    await days(id, 61);
    expect(await one(id, who)).toMatchObject({ status: 'EXPIRED', ask: false, renew: true });
    // Over: neither the price nor the answer brings it back, only Renew.
    for (const [what, body] of [['available', {}], ['price', { price: 5 }], ['deal', { on: true }]] as const) await post(`my-listings/${id}/${what}`, who, body).expect(409);
    await post(`my-listings/${id}/renew`, who).expect(204);
    expect(await one(id, who)).toMatchObject({ status: 'LIVE' });
  });

  it('the owner of a Live one: price, offer under negotiation, sold; other changes need a new check', async () => {
    const who = await make();
    const id = await live(who);
    await post(`my-listings/${id}/save`, who, { price: 1 }).expect(409);
    for (const price of [0, 1.5, 'x']) await post(`my-listings/${id}/price`, who, { price }).expect(400);
    await post(`my-listings/${id}/price`, who, { price: 4_200_000 }).expect(204);
    await post(`my-listings/${id}/deal`, who, { on: true }).expect(204);
    expect(await one(id, who)).toMatchObject({ status: 'LIVE', price: 4_200_000, negotiating: true });
    const stranger = await make();
    for (const what of ['available', 'sold', 'renew']) await post(`my-listings/${id}/${what}`, stranger).expect(404);
    await post(`my-listings/${id}/sold`, who).expect(204);
    expect(await one(id, who)).toMatchObject({ status: 'SOLD', negotiating: false, soldAt: expect.any(String), ask: false });
    await post(`my-listings/${id}/sold`, who).expect(409);
    // For sale again: a draft, so Aangan looks at it again.
    await post(`my-listings/${id}/reopen`, who).expect(204);
    expect(await one(id, who)).toMatchObject({ status: 'DRAFT', soldAt: null, liveUntil: null });
    const copy = (await post(`my-listings/${await live(who)}/copy`, who).expect(200)).body.id;
    expect(await one(copy, who)).toMatchObject({ status: 'DRAFT', liveUntil: null, confirmedAt: null });
  });

  const RENT = { cityId: CITY, areaText: 'Zanzarda Road', address: 'B-402', size: 1000, unit: 'SQFT', price: 12_000, deposit: 30_000, bhk: 2, floor: 2, floors: 4, tenants: ['FAMILY'], furnishing: 'SEMI', amenities: ['GYM', 'WATER'] };
  const rented = async (who: Person) => {
    const { id } = (await post('my-listings', who, { purpose: 'RENT', typeId: FLAT }).expect(200)).body;
    await post(`my-listings/${id}/save`, who, RENT).expect(204);
    await post(`my-listings/${id}/send`, who).expect(200);
    await post(`admin/listings/${id}/approve`, admin).expect(204);
    await post(`my-listings/${id}/sold`, who).expect(204);
    return id as string;
  };

  it('rented out and free again: with only another rent it is Live at once, 60 new days, no check', async () => {
    const who = await make();
    const id = await rented(who);
    await days(id, 70);
    await post(`my-listings/${id}/again`, await make(), { price: 1, deposit: 0 }).expect(404);
    for (const body of [{}, { price: 0 }, { price: 10, deposit: -1 }, { price: 10, bhk: 4 }]) await post(`my-listings/${id}/again`, who, body).expect(400);
    expect((await post(`my-listings/${id}/again`, who, { price: 13_000, deposit: 26_000 }).expect(200)).body).toEqual({ status: 'LIVE' });
    const l = await one(id, who);
    expect(l).toMatchObject({ status: 'LIVE', price: 13_000, deposit: 26_000, soldAt: null, ask: false, renew: false });
    expect(from(l.liveUntil)).toBe(60);
    await post(`my-listings/${id}/again`, who, { price: 13_000, deposit: 0 }).expect(409);
    const { rows } = await db.query(`SELECT action FROM audit_logs WHERE entity_id = $1 ORDER BY created_at DESC, id DESC LIMIT 2`, [id]);
    expect(rows.map((r) => r.action)).toContain('listing.again');
    // The same by the form: every answer saved once more, only the rent is another one.
    await post(`my-listings/${id}/sold`, who).expect(204);
    await post(`my-listings/${id}/reopen`, who).expect(204);
    expect(await one(id, who)).toMatchObject({ status: 'DRAFT', again: true });
    await post(`my-listings/${id}/save`, who, { ...RENT, price: 14_000, step: 'words' }).expect(204);
    expect((await post(`my-listings/${id}/send`, who).expect(200)).body).toEqual({ status: 'LIVE' });
  });

  it('rented out and changed (a detail, the address, a photo): Aangan looks at it again', async () => {
    const who = await make();
    const changed = async (change: (id: string) => Promise<unknown>) => {
      const id = await rented(who);
      await post(`my-listings/${id}/reopen`, who).expect(204);
      await change(id);
      expect((await post(`my-listings/${id}/send`, who).expect(200)).body).toEqual({ status: 'WAITING' });
      expect(await one(id, who)).toMatchObject({ status: 'WAITING', liveUntil: null, again: false });
      // Taken back while it waits: it stays a new check, also when the old answers come back.
      await post(`my-listings/${id}/reopen`, who).expect(204);
      await post(`my-listings/${id}/save`, who, RENT).expect(204);
      expect((await post(`my-listings/${id}/send`, who).expect(200)).body).toEqual({ status: 'WAITING' });
      await post(`my-listings/${id}/remove`, who).expect(200);
    };
    await changed((id) => post(`my-listings/${id}/save`, who, { furnishing: 'FURNISHED' }).expect(204));
    await changed((id) => post(`my-listings/${id}/save`, who, { address: 'B-403' }).expect(204));
    await changed((id) => db.query(`INSERT INTO listing_files (id, listing_id, owner_id, kind, position, bytes) VALUES ($1, $2, $3, 'PHOTO', 1, 1)`, [randomUUID(), id, who.id]));
  });

  it('deleted and "Undo": Live again as it was, only when its place is still free (Phase 3.10)', async () => {
    const who = await make();
    const id = await sent(who);
    await post(`admin/listings/${id}/approve`, admin).expect(204);
    const before = await one(id, who);
    expect((await post(`my-listings/${id}/remove`, who).expect(200)).body).toEqual({ undo: true });
    await post(`my-listings/${id}/restore`, await make()).expect(404);
    await post(`my-listings/${id}/restore`, who).expect(204);
    expect(await one(id, who)).toEqual({ ...before, updatedAt: expect.any(String) });
    await post(`my-listings/${id}/restore`, who).expect(404);
    await post(`my-listings/${id}/remove`, who).expect(200);
    for (let i = 0; i < 3; i++) await sent(who);
    expect((await post(`my-listings/${id}/restore`, who).expect(409)).body.code).toBe('LISTING_PLACES_FULL');
    const { rows } = await db.query(`SELECT action FROM audit_logs WHERE entity_id = $1`, [id]);
    expect(rows.map((r) => r.action)).toContain('listing.restore');
  });

  it('rented out, but no free place: a complete draft, Live when it is sent later; a sold one is always checked', async () => {
    const who = await make();
    const id = await rented(who);
    const others = [await sent(who), await sent(who), await sent(who)];
    expect((await post(`my-listings/${id}/again`, who, { price: 12_500, deposit: 0 }).expect(200)).body).toEqual({ status: 'DRAFT' });
    expect((await summary(who)).drafts).toMatchObject([{ id, complete: true, price: 12_500 }]);
    expect((await post(`my-listings/${id}/send`, who).expect(409)).body.code).toBe('LISTING_PLACES_FULL');
    await post(`my-listings/${others[0]}/remove`, who).expect(200);
    expect((await post(`my-listings/${id}/send`, who).expect(200)).body).toEqual({ status: 'LIVE' });

    await post(`admin/listings/${others[1]}/approve`, admin).expect(204);
    await post(`my-listings/${others[1]}/sold`, who).expect(204);
    await post(`my-listings/${others[1]}/again`, who, { price: 5, deposit: 0 }).expect(409);
    await post(`my-listings/${others[1]}/reopen`, who).expect(204);
    expect(await one(others[1] ?? '', who)).toMatchObject({ again: false });
    expect((await post(`my-listings/${others[1]}/send`, who).expect(200)).body).toEqual({ status: 'WAITING' });
    // A copy of a rented one is a new property.
    const copy = (await post(`my-listings/${id}/copy`, who).expect(200)).body.id;
    expect(await one(copy, who)).toMatchObject({ again: false });
  });

  it('rented out before a question was new: it is asked first', async () => {
    const who = await make();
    const id = await rented(who);
    await db.query('UPDATE listings SET floor = NULL WHERE id = $1', [id]);
    expect((await post(`my-listings/${id}/again`, who, { price: 5, deposit: 0 }).expect(409)).body.code).toBe('LISTING_NOT_COMPLETE');
    expect(await one(id, who)).toMatchObject({ status: 'SOLD' });
  });

  it('the database itself: an owner cannot make it Live or change what was approved', async () => {
    const who = await make();
    const id = await live(who);
    const waiting = await sent(who);
    const as = async (sql: string) => {
      await db.query('BEGIN');
      try {
        await db.query(`SELECT set_config('role', 'aangan_app', true), set_config('app.user_id', $1, true), set_config('app.role', 'CUSTOMER', true)`, [who.id]);
        await db.query(sql);
      } finally {
        await db.query('ROLLBACK');
      }
    };
    await expect(as(`UPDATE listings SET status = 'LIVE', approved_at = now(), live_until = now(), confirmed_at = now() WHERE id = '${waiting}'`)).rejects.toThrow(/only Super Admin/);
    await expect(as(`UPDATE listings SET description = 'x' WHERE id = '${id}'`)).rejects.toThrow(/only Super Admin/);
    await expect(as(`UPDATE listings SET price = 5 WHERE id = '${id}'`)).resolves.toBeUndefined();
    // Straight to Live only for a rented-out one that is as it was approved, and nobody writes that mark himself.
    const again = await rented(who);
    await post(`my-listings/${again}/reopen`, who).expect(204);
    const up = (more = '') => `UPDATE listings SET status = 'LIVE', approved_at = now(), live_until = now(), confirmed_at = now()${more} WHERE id = '${again}'`;
    await expect(as(up())).resolves.toBeUndefined();
    await expect(as(up(', bhk = 5'))).rejects.toThrow(/only Super Admin/);
    await expect(as(`UPDATE listings SET approved_look = 'x' WHERE id = '${again}'`)).rejects.toThrow(/only Super Admin/);
  });

  it('3 free places: a fourth waits; sold and expired ones give their place back, two taps never take one twice', async () => {
    const who = await make();
    const [a, b] = [await live(who), await live(who)];
    const [c, d] = [await draft(who), await draft(who)];
    const both = await Promise.all([post(`my-listings/${c}/send`, who), post(`my-listings/${d}/send`, who)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(both.find((r) => r.status === 409)?.body.code).toBe('LISTING_PLACES_FULL');
    expect(await summary(who)).toMatchObject({ used: 3, most: 3, counts: { LIVE: 2, WAITING: 1, DRAFT: 1, SOLD: 0 } });
    await post(`my-listings/${a}/sold`, who).expect(204);
    await days(b, 61);
    expect((await summary(who)).used).toBe(1);
    const left = (await get('my-listings?status=DRAFT', who).expect(200)).body.items[0].id;
    await post(`my-listings/${left}/send`, who).expect(200);
    await sent(who);
    // The expired one needs a place to come back.
    expect((await post(`my-listings/${b}/renew`, who).expect(409)).body.code).toBe('LISTING_PLACES_FULL');
  });

  it('Super Admin changes the number of free places: authenticator, change log, default known', async () => {
    const boss = await make('SUPER_ADMIN');
    expect((await get('admin/listings/settings', boss).expect(200)).body).toEqual({ free: 3, videoMinutes: 4, perDay: { listings: 5, enquiries: 10 }, defaults: { free: 3, videoMinutes: 4, perDay: { listings: 5, enquiries: 10 } } });
    for (const free of [0, 51, 1.5, '4']) await post('admin/listings/settings', boss, { free }).expect(400);
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '6 minutes' WHERE user_id = $1`, [boss.id]);
    expect((await post('admin/listings/settings', boss, { free: 4 }).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    await post('admin/listings/settings', admin, { free: 4 }).expect(204);
    expect((await get('admin/listings/settings', admin).expect(200)).body.free).toBe(4);
    expect((await get('admin/audit?group=settings&limit=10', admin).expect(200)).body.items[0]).toMatchObject({ action: 'listing.free_number.change', facts: [{ what: 'freeListings', from: '3', to: '4' }] });
    await post('admin/listings/settings', admin, { free: 3 }).expect(204);
  });

  it('Super Admin changes the minutes of a video: any whole number up to 60, and members get it', async () => {
    const boss = await make('SUPER_ADMIN');
    for (const minutes of [0, 61, 2.5, '9', null]) await post('admin/listings/settings/video', boss, { minutes }).expect(400);
    await post('admin/listings/settings/video', staff, { minutes: 9 }).expect(403);
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '6 minutes' WHERE user_id = $1`, [boss.id]);
    expect((await post('admin/listings/settings/video', boss, { minutes: 9 }).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    await post('admin/listings/settings/video', admin, { minutes: 9 }).expect(204);
    expect((await get('admin/listings/settings', admin).expect(200)).body.videoMinutes).toBe(9);
    expect((await summary(await make())).videoMinutes).toBe(9);
    expect((await get('admin/audit?group=settings&limit=10', admin).expect(200)).body.items[0]).toMatchObject({ action: 'listing.video_minutes.change', facts: [{ what: 'videoMinutes', from: '4', to: '9' }] });
    await post('admin/listings/settings/video', admin, { minutes: 4 }).expect(204);
  });

  it('the queue, the filters, the search and the numbers of the dashboard', async () => {
    const who = await make('CUSTOMER', 'Queue Tester');
    const road = `Road ${randomUUID().slice(0, 8)}`;
    const [first, second] = [await sent(who, road), await sent(who, road)];
    await db.query(`UPDATE listings SET sent_at = now() - interval '2 days' WHERE id = $1`, [first]);
    const ids = async (query: string) => (await get(`admin/listings?limit=100&${query}`, admin).expect(200)).body.items.map((l: { id: string }) => l.id);
    const q = `q=${encodeURIComponent(road)}`;
    expect(await ids(`status=WAITING&${q}`)).toEqual([first, second]);
    expect(await ids(`status=WAITING&late=1&${q}`)).toEqual([first]);
    expect(await ids(`status=LIVE&${q}`)).toEqual([]);
    expect(await ids(q)).toEqual([second, first]);
    expect(await ids('q=queue%20tester')).toEqual(expect.arrayContaining([first, second]));
    await get('admin/listings?areaId=x', admin).expect(400);
    const before = (await get('admin/listings/numbers', admin).expect(200)).body;
    await post(`admin/listings/${first}/approve`, admin).expect(204);
    const after = (await get('admin/listings/numbers', admin).expect(200)).body;
    expect(after.counts.LIVE).toBe(before.counts.LIVE + 1);
    expect(after.counts.WAITING).toBe(before.counts.WAITING - 1);
    expect(after.total).toBe(before.total);
    expect(after.types.reduce((n: number, t: { n: number }) => n + t.n, after.otherTypes)).toBe(after.counts.LIVE);
    expect(after.newest).toHaveLength(5);
    expect(await ids(`status=LIVE&typeId=${FLAT}&areaId=other&purpose=SELL&${q}`)).toEqual([first]);
    // The global search and the to-do card know them too.
    expect((await get(`admin/search?${q}`, admin).expect(200)).body).toMatchObject({ listings: 2, members: 0 });
    expect((await get(`admin/search/listings?${q}`, admin).expect(200)).body.items[0]).toMatchObject({ id: second, owner: { id: who.id, fullName: 'Queue Tester' } });
    const todo = (await get('admin/todo?kind=listing&limit=100', admin).expect(200)).body.items;
    expect(todo.find((l: { id: string }) => l.id === second)).toMatchObject({ kind: 'listing', memberId: who.id });
    // Everything about one, with the full phone number and email of the owner.
    expect((await get(`admin/listings/${second}`, admin).expect(200)).body).toMatchObject({ status: 'WAITING', owner: { fullName: 'Queue Tester', email: expect.stringContaining('@'), phone: null }, files: [] });
  });

  it('another owner: only an open customer, with the photos, a reason and the authenticator code', async () => {
    const [who, next, broker] = [await make(), await make('CUSTOMER', 'New Owner'), await make('BROKER')];
    const id = await live(who);
    const file = randomUUID();
    await db.query(`INSERT INTO listing_files (id, listing_id, owner_id, kind, position, bytes) VALUES ($1, $2, $3, 'PHOTO', 1, 1)`, [file, id, who.id]);
    const reason = 'Sold with the flat';
    for (const memberId of [broker.id, who.id]) expect((await post(`admin/listings/${id}/owner`, admin, { memberId, reason }).expect(409)).body.code).toBe('LISTING_OWNER_WRONG');
    await post(`admin/listings/${id}/owner`, admin, { memberId: next.id, reason }).expect(204);
    await get(`my-listings/${id}`, who).expect(404);
    expect(await one(id, next)).toMatchObject({ status: 'LIVE', files: [{ id: file }] });
  });

  it('no N+1: the list and the numbers ask as often for many properties as for one', async () => {
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async (path: string) => {
      const before = spy.mock.calls.length;
      await get(path, admin).expect(200);
      return spy.mock.calls.length - before;
    };
    const paths = ['admin/listings?limit=10', 'admin/listings/numbers'];
    for (const path of paths) await count(path);
    const few = [await count('admin/listings?limit=10&q=no-such-place-here'), await count(paths[1] ?? '')];
    const who = await make();
    for (let i = 0; i < 3; i++) await sent(who);
    const many = [await count(paths[0] ?? ''), await count(paths[1] ?? '')];
    // The empty list has no names to look up.
    expect(many[0]).toBeLessThanOrEqual((few[0] ?? 0) + 6);
    expect(many[1]).toBe(few[1]);
    spy.mockRestore();
  });
});
