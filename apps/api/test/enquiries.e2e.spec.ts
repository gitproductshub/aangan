import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { encryptText } from '../src/common/crypto.js';
import { DatabaseService } from '../src/database/database.service.js';
import { LiveEvents } from '../src/live/live-events.js';
import { today } from '../src/listings/per-day.service.js';
import { memberWithSessions, withWhy } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const FLAT = '01992000-0000-7000-8000-000000000101';
const HOUR = 3_600_000;

// Call, WhatsApp, enquiry and visit (V3-4, V3-5, P5, V5-24, V5-25; Phase 3.7).
describe('Enquiries (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let owner: Person;
  let buyer: Person;
  const city = randomUUID();
  const other = (n: number) => `+9198250${String(n).padStart(5, '0')}`;

  const get = (path: string, who: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(withWhy(path, body));
  const make = async (name: string, phone: string | null = null, role = 'CUSTOMER') => {
    const person = await memberWithSessions(db, secret, { role, name });
    if (phone) await db.query('UPDATE users SET phone_encrypted = $2 WHERE id = $1', [person.id, encryptText(secret, 'phone', phone)]);
    return person;
  };
  const put = async (who: Person = owner, more: Record<string, unknown> = {}): Promise<string> => {
    const id = randomUUID();
    const row: Record<string, unknown> = {
      id, owner_id: who.id, purpose: 'SELL', status: 'LIVE', type_id: FLAT, city_id: city, area_text: 'Zanzarda Road', size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, sent_at: new Date(Date.now() - 5 * 24 * HOUR),
      address_encrypted: encryptText(secret, 'listing-address', 'Block 7, Shanti Flats'), approved_at: new Date(), live_until: new Date(Date.now() + 50 * 24 * HOUR), confirmed_at: new Date(), updated_at: new Date(), ...more,
    };
    const keys = Object.keys(row);
    await db.query(`INSERT INTO listings (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
    return id;
  };
  const ask = async (listingId: string, who: Person = buyer) => (await post('enquiries', who, { listingId }).expect(200)).body as { id: string; name: string; phone: string };
  const one = async (id: string, who: Person) => (await get(`enquiries/${id}`, who).expect(200)).body;
  const list = async (query: string, who: Person) => (await get(`enquiries?${query}`, who).expect(200)).body as { items: { id: string }[]; total: number };
  /** A full hour of a day ahead, in India. */
  const visit = (days: number, hour = 11) => new Date(today(new Date()).getTime() + days * 24 * HOUR + hour * HOUR).toISOString();

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await make('Aangan', null, 'SUPER_ADMIN');
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, `Askpur ${city.slice(0, 6)}`]);
    vi.spyOn(app.get(CaptchaService), 'verify').mockResolvedValue({ human: true, reasons: [] });
  });
  beforeEach(async () => {
    [owner, buyer] = [await make('Meena Shah', other(1)), await make('Kiran Joshi', other(2))];
  });
  afterAll(async () => {
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = $1', [city]);
    await db.end();
    await app.close();
  });

  it('both see each other only after the enquiry; nobody else ever does (V3-4)', async () => {
    const listing = await put();
    const before = (await get(`properties/${listing}`, buyer).expect(200)).body;
    expect(before.asked).toBeNull();
    expect(JSON.stringify(before)).not.toContain('Meena');
    await post('enquiries/auto-reply', owner, { text: 'Please call after 6 in the evening.' }).expect(204);

    const told: string[] = [];
    const stop = app.get(LiveEvents).bus.subscribe(owner.id, (e) => told.push(e));
    const mine = await ask(listing);
    stop();
    expect(told).toEqual(['enquiries']);
    expect(mine).toMatchObject({ side: 'out', name: 'Meena Shah', phone: other(1), autoReply: 'Please call after 6 in the evening.', status: null, note: null, visit: null, fresh: false, property: { id: listing, mine: false } });
    expect((await get(`properties/${listing}`, buyer).expect(200)).body.asked).toBe(mine.id);
    expect(await one(mine.id, owner)).toMatchObject({ side: 'in', name: 'Kiran Joshi', phone: other(2), autoReply: null, status: 'NEW', fresh: true, property: { id: listing, mine: true } });
    // Never the address, in no answer.
    for (const who of [buyer, owner]) for (const path of [`enquiries/${mine.id}`, `enquiries?side=${who === owner ? 'in' : 'out'}`]) expect(JSON.stringify((await get(path, who)).body)).not.toMatch(/Shanti|address|Encrypted|toId|fromId/);
    // The list has the name, the number only stands on the enquiry itself.
    expect(JSON.stringify(await list('side=in', owner))).not.toContain('98250');

    const third = await make('Nobody');
    await get(`enquiries/${mine.id}`, third).expect(404);
    for (const [path, body] of [['status', { status: 'CLOSED' }], ['note', { text: 'x' }], ['visit', { at: visit(2) }], ['visit/answer', { at: visit(2), yes: true }]] as const) await post(`enquiries/${mine.id}/${path}`, third, body).expect(404);
    // A broker has enquiries too (Phase 3.9): his own, not these; he does not ask himself.
    const broker = await make('Broker', null, 'BROKER');
    expect(await list('side=in', broker)).toMatchObject({ total: 0 });
    await post('enquiries', broker, { listingId: listing }).expect(403);
    expect(await list('side=in', await make('Builder', null, 'BUILDER'))).toMatchObject({ total: 0 });
    // The database itself: the third person gets no row and no name, the buyer cannot make himself the owner.
    const database = app.get(DatabaseService);
    const as = (who: Person) => ({ kind: 'member', userId: who.id, role: 'CUSTOMER', market: true }) as const;
    expect(await database.run(as(third), (d) => d.enquiry.count())).toBe(0);
    expect(await database.run(as(third), (d) => d.$queryRaw`SELECT * FROM enquiry_people(${[mine.id]}::uuid[])`)).toEqual([]);
    await expect(database.run(as(buyer), (d) => d.enquiry.update({ where: { id: mine.id }, data: { toId: third.id } }))).rejects.toThrow();
    await expect(database.run(as(third), (d) => d.enquiry.create({ data: { listingId: listing, fromId: buyer.id, toId: owner.id } }))).rejects.toThrow();
    expect(await database.run(as(buyer), (d) => d.user.count({ where: { id: owner.id } }))).toBe(0);
  });

  it('asked once per property, never about the own one or one that is not open; the check against robots comes first (V5-25)', async () => {
    const listing = await put();
    expect((await post('enquiries', owner, { listingId: listing }).expect(409)).body.code).toBe('ENQUIRY_OWN');
    const [first, second] = await Promise.all([ask(listing), ask(listing)]);
    expect(first.id).toBe(second.id);
    const sold = await put(owner, { status: 'SOLD', sold_at: new Date() });
    expect((await post('enquiries', buyer, { listingId: sold }).expect(409)).body.code).toBe('LISTING_CHANGED');
    for (const listingId of [randomUUID(), await put(owner, { status: 'WAITING', approved_at: null, live_until: null, confirmed_at: null })]) await post('enquiries', buyer, { listingId }).expect(404);
    const next = await put();
    const verify = vi.spyOn(app.get(CaptchaService), 'verify').mockResolvedValue({ human: false, reasons: [] });
    expect((await post('enquiries', buyer, { listingId: next, captchaToken: 'robot' }).expect(400)).body.code).toBe('CAPTCHA_FAILED');
    expect(verify).toHaveBeenCalledWith('robot');
    // Asked before = no second check.
    expect((await ask(listing)).id).toBe(first.id);
    verify.mockResolvedValue({ human: true, reasons: [] });
  });

  it('so many enquiries and so many properties a day (V5-24), Super Admin sets the numbers; the day starts at midnight in India', async () => {
    expect(today(new Date('2026-12-25T18:29:00Z')).toISOString()).toBe('2026-12-24T18:30:00.000Z');
    expect(today(new Date('2026-12-25T18:30:00Z')).toISOString()).toBe('2026-12-25T18:30:00.000Z');
    for (const most of [0, 100, 1.5]) await post('admin/listings/settings/per-day', admin, { what: 'enquiries', most }).expect(400);
    await post('admin/listings/settings/per-day', buyer, { what: 'enquiries', most: 50 }).expect(403);
    await post('admin/listings/settings/per-day', admin, { what: 'enquiries', most: 2 }).expect(204);
    await post('admin/listings/settings/per-day', admin, { what: 'listings', most: 1 }).expect(204);
    try {
      const [a, b, c] = [await put(), await put(), await put()];
      const first = await ask(a);
      await ask(b);
      expect((await post('enquiries', buyer, { listingId: c }).expect(409)).body.code).toBe('ENQUIRY_DAY_FULL');
      expect((await ask(a)).id).toBe(first.id);
      await db.query(`UPDATE enquiries SET created_at = $2 WHERE id = $1`, [first.id, new Date(today(new Date()).getTime() - 1000)]);
      await ask(c);

      const draft = () => put(owner, { status: 'DRAFT', approved_at: null, live_until: null, confirmed_at: null, sent_at: null, floor: 2, floors: 4, possession: 'READY' });
      const [x, y] = [await draft(), await draft()];
      await post('admin/listings/settings', admin, { free: 20 }).expect(204);
      await post(`my-listings/${x}/send`, owner).expect(200);
      expect((await post(`my-listings/${y}/send`, owner).expect(409)).body.code).toBe('LISTING_DAY_FULL');
      await db.query('UPDATE listings SET sent_at = $2 WHERE id = $1', [x, new Date(Date.now() - 25 * HOUR)]);
      await post(`my-listings/${y}/send`, owner).expect(200);
    } finally {
      await post('admin/listings/settings', admin, { free: 3 }).expect(204);
      await post('admin/listings/settings/per-day', admin, { what: 'enquiries', most: 10 }).expect(204);
      await post('admin/listings/settings/per-day', admin, { what: 'listings', most: 5 }).expect(204);
    }
    const log = (await get('admin/audit?group=settings&limit=20', admin).expect(200)).body.items as { action: string; facts: unknown[] }[];
    expect(log.find((l) => l.action === 'enquiry.per_day.change')?.facts).toMatchObject([{ what: 'enquiriesPerDay', from: '2', to: '10' }]);
  });

  it('the owner: new, contacted, closed, his own note; filters and what is new', async () => {
    const [flat, plot] = [await put(), await put()];
    const [a, b] = [await ask(flat), await ask(plot)];
    expect((await get('enquiries/numbers', owner).expect(200)).body).toEqual({ in: 2, out: 0, papers: 0, partners: 0, shops: 0 });
    await post(`enquiries/${a.id}/opened`, owner).expect(204);
    expect((await get('enquiries/numbers', owner).expect(200)).body).toEqual({ in: 1, out: 0, papers: 0, partners: 0, shops: 0 });
    await post(`enquiries/${a.id}/status`, owner, { status: 'CONTACTED' }).expect(204);
    await post(`enquiries/${a.id}/note`, owner, { text: '  Wants it   by March ' }).expect(204);
    expect(await one(a.id, owner)).toMatchObject({ status: 'CONTACTED', note: 'Wants it by March', fresh: false });
    expect((await db.query('SELECT note_encrypted FROM enquiries WHERE id = $1', [a.id])).rows[0].note_encrypted).not.toContain('March');
    // How far the owner is, and what he wrote down, is his own.
    expect(await one(a.id, buyer)).toMatchObject({ status: null, note: null });
    for (const path of ['status', 'note', 'opened']) await post(`enquiries/${a.id}/${path}`, buyer, path === 'status' ? { status: 'CLOSED' } : path === 'note' ? { text: 'x' } : {}).expect(path === 'opened' ? 204 : 404);
    expect(await one(a.id, owner)).toMatchObject({ status: 'CONTACTED', note: 'Wants it by March' });
    await post(`enquiries/${a.id}/status`, owner, { status: 'SOLD' }).expect(400);
    await post(`enquiries/${a.id}/note`, owner, { text: '' }).expect(204);
    expect((await one(a.id, owner)).note).toBeNull();

    expect((await list('side=in', owner)).items.map((e) => e.id)).toEqual([b.id, a.id]);
    expect((await list('side=in&status=NEW', owner)).items.map((e) => e.id)).toEqual([b.id]);
    expect((await list(`side=in&listingId=${flat}`, owner)).items.map((e) => e.id)).toEqual([a.id]);
    expect((await list('side=out', buyer)).total).toBe(2);
    expect((await list('side=out', owner)).total).toBe(0);
  });

  it('a visit: one proposes, the other one answers or proposes another time; both can call it off', async () => {
    const { id } = await ask(await put());
    const at = visit(2);
    for (const bad of [visit(0, 0), visit(40), visit(2, 6), visit(2, 20), new Date(Date.parse(at) + 60_000).toISOString(), 'tomorrow']) await post(`enquiries/${id}/visit`, buyer, { at: bad }).expect(400);
    await post(`enquiries/${id}/visit`, buyer, { at }).expect(204);
    await post(`enquiries/${id}/opened`, owner).expect(204);
    expect((await get('enquiries/numbers', owner).expect(200)).body.in).toBe(1);
    expect((await one(id, buyer)).visit).toEqual({ at, state: 'ASKED', mine: true });
    // Nobody says yes to his own question.
    expect((await post(`enquiries/${id}/visit/answer`, buyer, { at, yes: true }).expect(409)).body.code).toBe('VISIT_CHANGED');
    const later = visit(3, 17);
    await post(`enquiries/${id}/visit`, owner, { at: later }).expect(204);
    expect((await get('enquiries/numbers', buyer).expect(200)).body.out).toBe(1);
    // A yes to the time that is not on the table any more agrees to nothing.
    await post(`enquiries/${id}/visit/answer`, buyer, { at, yes: true }).expect(409);
    await post(`enquiries/${id}/visit/answer`, buyer, { at: later, yes: true }).expect(204);
    expect((await one(id, owner)).visit).toEqual({ at: later, state: 'AGREED', mine: true });
    await post(`enquiries/${id}/visit/answer`, owner, { at: later, yes: false }).expect(204);
    expect((await one(id, buyer)).visit.state).toBe('OFF');
    // Closed by the owner, and the other one wants to come after all: it is new again.
    await post(`enquiries/${id}/status`, owner, { status: 'CLOSED' }).expect(204);
    await post(`enquiries/${id}/visit`, buyer, { at }).expect(204);
    expect(await one(id, owner)).toMatchObject({ status: 'NEW', fresh: true });
    await db.query(`UPDATE listings SET status = 'SOLD', sold_at = now() WHERE owner_id = $1`, [owner.id]);
    expect((await post(`enquiries/${id}/visit`, buyer, { at: later }).expect(409)).body.code).toBe('LISTING_CHANGED');
  });

  it('the property is changed or gone, an account is closed: the enquiry stays, without what may not be seen', async () => {
    const listing = await put();
    const { id } = await ask(listing);
    await db.query(`UPDATE listings SET live_until = now() - interval '1 day' WHERE id = $1`, [listing]);
    expect((await one(id, buyer)).property).toMatchObject({ id: listing });
    await db.query(`UPDATE listings SET status = 'DRAFT', approved_at = NULL, live_until = NULL, confirmed_at = NULL WHERE id = $1`, [listing]);
    expect((await one(id, buyer)).property).toBeNull();
    expect((await one(id, owner)).property).toMatchObject({ id: listing });
    await post(`admin/members/${owner.id}/block`, admin, { reason: 'Wrong papers' }).expect(204);
    expect(await one(id, buyer)).toMatchObject({ name: null, phone: null, autoReply: null });
  });

  it('two accounts of one person merged, or a property given to another account: the enquiries go along', async () => {
    const [flat, plot] = [await put(), await put()];
    const twin = await make('Kiran Joshi');
    const [a, both, b] = [await ask(flat, twin), await ask(plot, twin), await ask(plot)];
    await post(`admin/members/${buyer.id}/merge`, admin, { otherId: twin.id, reason: 'Same person' }).expect(204);
    expect((await list('side=out', buyer)).items.map((e) => e.id).sort()).toEqual([a.id, b.id].sort());
    expect((await one(both.id, owner)).name).toBeNull();
    const next = await make('Next Owner');
    await post(`admin/listings/${flat}/owner`, admin, { memberId: next.id, reason: 'Was put up for him' }).expect(204);
    expect((await list('side=in', next)).items.map((e) => e.id)).toEqual([a.id]);
    const old = await make('Next Owner');
    await post(`admin/members/${old.id}/merge`, admin, { otherId: next.id, reason: 'Same person' }).expect(204);
    expect((await list('side=in', old)).items.map((e) => e.id)).toEqual([a.id]);
  });

  it('test and real people never meet in an enquiry', async () => {
    const test = (await db.query(`SELECT id FROM users WHERE is_test AND role = 'CUSTOMER'`)).rows[0].id as string;
    const listing = await put();
    await expect(db.query(`INSERT INTO enquiries (id, listing_id, from_id, to_id) VALUES ($1, $2, $3, $4)`, [randomUUID(), listing, test, owner.id])).rejects.toThrow('takes no enquiry');
  });

  it('a page of 50 asks the database as often as a page of 10 (no N+1)', async () => {
    const listing = await put();
    for (let i = 0; i < 25; i++) {
      const who = await make(`Buyer ${i}`);
      await db.query(`INSERT INTO enquiries (id, listing_id, from_id, to_id) VALUES ($1, $2, $3, $4)`, [randomUUID(), listing, who.id, owner.id]);
    }
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async (limit: number) => {
      const before = spy.mock.calls.length;
      expect((await list(`side=in&limit=${limit}`, owner)).items.length).toBe(Math.min(limit, 25));
      return spy.mock.calls.length - before;
    };
    await count(10);
    const ten = await count(10);
    expect(await count(50)).toBe(ten);
    spy.mockRestore();
  });
});
