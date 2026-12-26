import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { type DbActor, DatabaseService } from '../src/database/database.service.js';
import { LiveEvents } from '../src/live/live-events.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
type Role = 'BROKER' | 'CUSTOMER' | 'STAFF' | 'SUPER_ADMIN';
const DAY = 24 * 3_600_000;
const TICKS = { terms: 5, money: 3, lang: 'en' };
const TERMS = { feeKind: 'PERCENT', fee: 50, days: 90, exclusive: false, words: 'Visits with me only.' };
const OWNER = { name: 'Savitaben Vaghasiya', phone: '9825099887' };
const ADDRESS = 'B-402, Shanti Flats';
/** What another broker never gets, whatever he asks for (V3-9; DECISIONS.md rule 8). */
const NEVER = /Savita|Vaghasiya|98250\s?99887|Shanti|SURVEY-771|21\.51234|70\.45678|362099|agreement-paper/i;

// A broker gives a property to another broker (P4 Network, V3-8, V4-2; Phase 5.6).
describe('Broker to broker (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let giver: Person;
  let taker: Person;
  let third: Person;
  const city = randomUUID();
  const cityName = `Dalal ${city.slice(0, 6)}`;
  const phones = new Map<string, string>();

  const get = (path: string, who: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (name: string, role: Role = 'BROKER') => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = `97${String(randomInt(100_000_000)).padStart(8, '0')}`;
    phones.set(who.id, phone);
    await db.query('UPDATE users SET city = $2, phone_encrypted = $3, phone_hash = $4 WHERE id = $1', [who.id, cityName, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', `${phone}${who.id}`)]);
    return who;
  };
  /** A property of an owner that this broker put in, with everything that is secret about it. */
  const put = async (who: Person = giver, more: Record<string, unknown> = {}): Promise<string> => {
    const row = {
      id: randomUUID(), owner_id: who.id, purpose: 'SELL', status: 'LIVE', type_id: '01992000-0000-7000-8000-000000000101', city_id: city, area_text: 'Zanzarda Road', address_encrypted: encryptText(secret, 'listing-address', ADDRESS), survey_encrypted: encryptText(secret, 'listing-survey', 'SURVEY-771'), pincode: '362099',
      lat: 21.51234, lng: 70.45678, size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, sent_at: new Date(Date.now() - 5 * DAY), approved_at: new Date(), live_until: new Date(Date.now() + 50 * DAY), confirmed_at: new Date(), updated_at: new Date(), ...more,
    };
    await db.query(`INSERT INTO listings (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
    await db.query(`INSERT INTO listing_owners (listing_id, broker_id, whose, name_encrypted, phone_encrypted) VALUES ($1, $2, 'OWNER', $3, $4)`, [row.id, who.id, encryptText(secret, 'listing-owner', OWNER.name), encryptText(secret, 'listing-owner', OWNER.phone)]);
    for (const [kind, name] of [['PHOTO', null], ['PDF', 'agreement-paper']]) await db.query(`INSERT INTO listing_files (id, listing_id, owner_id, kind, position, name, bytes) VALUES ($1, $2, $3, $4, 1, $5, 10)`, [randomUUID(), row.id, who.id, kind, name]);
    return row.id;
  };
  const found = async (listing: string, q: string, who = giver) => (await get(`brokers?listingId=${listing}&q=${encodeURIComponent(q)}`, who).expect(200)).body.items as { name: string; pick: string; code: number | null; asked: boolean }[];
  const pick = async (listing: string, q = 'Taker', who = giver) => (await found(listing, q, who))[0]?.pick ?? '';
  const send = async (listing: string, to = 'Taker', terms: object = TERMS, who = giver) => (await post('agreements', who, { listingId: listing, pick: await pick(listing, to, who), terms, ticks: TICKS }).expect(201)).body.id as string;
  const one = async (id: string, who: Person) => (await get(`agreements/${id}`, who).expect(200)).body;
  const accept = (id: string, who: Person, no = 1) => post(`agreements/${id}/accept`, who, { no, ticks: TICKS });
  const lent = async (who: Person) => (await get('agreements/properties', who).expect(200)).body;
  const as = (who: Person, role: Role = 'BROKER') => ({ kind: 'member', userId: who.id, role, market: true }) as DbActor;

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await make('Aangan', 'SUPER_ADMIN');
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, cityName]);
    vi.spyOn(app.get(CaptchaService), 'verify').mockResolvedValue({ human: true, reasons: [] });
  });
  beforeEach(async () => {
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE role = 'BROKER' AND city = $1`, [cityName]);
    [giver, taker, third] = [await make('Giver Estate'), await make('Taker Homes'), await make('Third Realty')];
  });
  afterAll(async () => {
    await db.query('DELETE FROM agreements WHERE listing_id IN (SELECT id FROM listings WHERE city_id = $1)', [city]);
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = $1', [city]);
    await db.end();
    await app.close();
  });

  it('chooses the other broker by name or ID, never himself; only his own property that is live', async () => {
    const listing = await put();
    const areaIds: string[] = [];
    await post('broker/profile', taker, { office: 'Taker Office', years: 4, address: null, areaIds }).expect(204);
    const { code } = (await get('broker/profile', taker).expect(200)).body;
    expect(code).toBeGreaterThanOrEqual(100_000);
    expect(code).toBeLessThanOrEqual(999_999);
    const [a, b] = [String(code).slice(0, 3), String(code).slice(3)];
    for (const q of [String(code), `${a} ${b}`, `ID ${code}`, 'taker']) expect(await found(listing, q), q).toMatchObject([{ name: 'Taker Homes', code, asked: false }]);
    // It never changes, whatever the app writes.
    await db.query('UPDATE broker_profiles SET code = 111111, office = $2 WHERE user_id = $1', [taker.id, 'Taker Office Two']);
    expect((await get('broker/profile', taker).expect(200)).body).toMatchObject({ code, office: 'Taker Office Two' });
    expect(await found(listing, 'Giver')).toEqual([]);
    const all = (await get(`brokers?listingId=${listing}`, giver).expect(200)).body.items.map((x: { name: string }) => x.name);
    expect(all.sort()).toEqual(['Taker Homes', 'Third Realty']);
    // An owner who looks for a broker is told nothing of IDs, nor of who has this property.
    const owner = await make('Meena Shah', 'CUSTOMER');
    const his = await put(owner);
    expect((await found(his, 'Taker', owner))[0]).not.toHaveProperty('code');
    expect(await found(his, String(code), owner)).toEqual([]);

    await get(`brokers?listingId=${listing}`, taker).expect(404);
    await post('agreements', taker, { listingId: listing, pick: await pick(listing, 'Third'), terms: TERMS, ticks: TICKS }).expect(404);
    const waiting = await put(giver, { status: 'WAITING', approved_at: null, live_until: null, confirmed_at: null });
    expect((await post('agreements', giver, { listingId: waiting, pick: await pick(waiting), terms: TERMS, ticks: TICKS }).expect(409)).body.code).toBe('LISTING_CHANGED');
    for (const bad of [{ fee: 0 }, { fee: 101 }, { fee: 33.333 }, { exclusive: true }, { feeKind: 'AMOUNT', fee: 1.5 }, { days: 45 }, { words: 'Call 98250 12345' }]) await post('agreements', giver, { listingId: listing, pick: await pick(listing), terms: { ...TERMS, ...bad }, ticks: TICKS }).expect(400);
    // On rent a part of the commission is as clear as in a sale.
    await send(await put(giver, { purpose: 'RENT', price: 12_000 }), 'Taker', { ...TERMS, fee: 40 });
  });

  it('nothing is shared before both said yes; then the property without its address and its owner, and the number of the broker', async () => {
    const listing = await put();
    const told: string[] = [];
    const stop = app.get(LiveEvents).bus.subscribe(taker.id, (e) => told.push(e));
    const id = await send(listing);
    stop();
    expect(told).toEqual(['agreements']);
    const waits = await one(id, taker);
    expect(waits).toMatchObject({ kind: 'BROKER_BROKER', state: 'PENDING', turn: 'ME', mine: false, other: 'Giver Estate', terms: TERMS, phone: null, open: null, lent: null, listingId: null });
    expect(waits.line.en).toContain('not responsible');
    expect(JSON.stringify(waits)).not.toMatch(new RegExp(`${listing}|${giver.id}|${phones.get(giver.id)}`));
    expect(await lent(taker)).toMatchObject({ total: 0, items: [] });
    const bare = { place: null, note: null, feeKind: null, fee: null, customerId: null, amount: null };
    await post('broker/deals', taker, { ...bare, kind: 'BUY', name: 'Buyer', listingId: listing }).expect(404);

    expect((await accept(id, giver).expect(409)).body.code).toBe('AGREEMENT_CHANGED');
    await accept(id, third).expect(404);
    const [a, b] = await Promise.all([accept(id, taker), accept(id, taker)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const active = await one(id, taker);
    expect(active).toMatchObject({ state: 'ACTIVE', phone: phones.get(giver.id), open: null, lent: { id: listing, price: 4_500_000, by: 'BROKER', near: { metres: 500 }, files: [{ kind: 'PHOTO' }] } });
    expect((await one(id, giver))).toMatchObject({ phone: phones.get(taker.id), open: null, lent: null, listingId: listing });
    const list = await lent(taker);
    expect(list).toMatchObject({ total: 1, items: [{ id, kind: 'BROKER_BROKER', from: 'Giver Estate', terms: TERMS, property: { id: listing, by: 'BROKER' } }] });
    expect(await lent(third)).toMatchObject({ total: 0 });

    // Every answer that the other broker can get about it: nothing of the owner, the address, the survey number, the pin or the papers.
    const customer = (await post('broker/customers', taker, { name: 'Buyer', phone: null, purpose: 'SELL', typeId: null, areaText: null, bhk: null, max: null }).expect(200)).body.id;
    const deal = (await post('broker/deals', taker, { ...bare, kind: 'BUY', name: 'Buyer', listingId: listing }).expect(200)).body.id;
    const answers = [active, waits, list];
    for (const path of ['agreements?tab=active', `broker/deals/${deal}`, 'broker/deals?show=ALL', `broker/customers/${customer}`, 'broker/customers/day', 'my-listings', 'enquiries?side=in', `site/properties/${listing}`]) answers.push((await get(path, taker).expect(200)).body);
    expect(JSON.stringify(answers)).not.toMatch(NEVER);
    for (const path of [`my-listings/${listing}`, `my-listings/${listing}/brokers`, `admin/listings/${listing}`]) {
      const res = await get(path, taker);
      expect(JSON.stringify(res.body), path).not.toMatch(NEVER);
      expect(res.body.items ?? [], path).toEqual([]);
    }
    expect(await app.get(DatabaseService).run(as(taker), (d) => d.listingOwner.count())).toBe(0);

    // Also when buyers do not find it at the moment. The enquiries stay with the broker who put it in.
    const buyer = await make('Kiran Joshi', 'CUSTOMER');
    expect((await post('enquiries', buyer, { listingId: listing }).expect(200)).body).toMatchObject({ name: 'Giver Estate', phone: phones.get(giver.id) });
    await db.query(`UPDATE listings SET confirmed_at = now() - interval '19 days' WHERE id = $1`, [listing]);
    expect((await one(id, taker)).lent).toMatchObject({ id: listing });
    await get(`properties/${listing}`, buyer).expect(404);

    // Ended: closed at once, the record stays.
    await post(`agreements/${id}/end`, giver, { reason: 'I sell it myself now' }).expect(204);
    expect(await one(id, taker)).toMatchObject({ state: 'ENDED', phone: null, lent: null, terms: TERMS });
    expect(await lent(taker)).toMatchObject({ total: 0 });
    expect(await app.get(DatabaseService).run(as(taker), (d) => d.listing.count({ where: { id: listing } }))).toBe(0);
  });

  it('many brokers side by side, each one once; other terms only when both agree', async () => {
    const listing = await put();
    const [first, second] = [await send(listing), await send(listing, 'Third', { ...TERMS, feeKind: 'AMOUNT', fee: 25_000 })];
    expect((await post('agreements', giver, { listingId: listing, pick: await pick(listing), terms: TERMS, ticks: TICKS }).expect(409)).body.code).toBe('AGREEMENT_OPEN');
    expect(await found(listing, 'Taker')).toMatchObject([{ asked: true }]);
    await accept(first, taker).expect(200);
    await post(`agreements/${second}/counter`, third, { no: 1, terms: { ...TERMS, feeKind: 'AMOUNT', fee: 30_000 }, ticks: TICKS }).expect(204);
    expect((await get(`my-listings/${listing}/brokers`, giver).expect(200)).body.items).toMatchObject([{ id: second, name: 'Third Realty', state: 'COUNTER' }, { id: first, name: 'Taker Homes', state: 'ACTIVE' }]);
    expect((await get(`my-listings/${listing}/brokers`, taker).expect(200)).body).toEqual({ items: [] });
    await accept(second, giver, 2).expect(200);
    expect(await one(second, third)).toMatchObject({ state: 'ACTIVE', agreedNo: 2, terms: { fee: 30_000 }, lent: { id: listing } });
    // Nobody sees with whom else it is.
    expect(JSON.stringify([await one(first, taker), await lent(taker)])).not.toMatch(/Third/);
    // The property goes: both lose it at once.
    await post(`my-listings/${listing}/remove`, giver).expect(200);
    for (const [id, who] of [[first, taker], [second, third]] as const) expect(await one(id, who)).toMatchObject({ state: 'ENDED', lent: null, phone: null, acts: expect.arrayContaining([expect.objectContaining({ note: 'PROPERTY_REMOVED' })]) });
  });

  it('two at the same moment to the same broker: the database lets in only one', async () => {
    const listing = await put();
    const body = { listingId: listing, pick: await pick(listing), terms: TERMS, ticks: TICKS };
    const both = await Promise.all([post('agreements', giver, body), post('agreements', giver, body)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    const { id } = (await db.query('SELECT id FROM agreements WHERE listing_id = $1', [listing])).rows[0];
    await expect(db.query(`INSERT INTO agreements (id, kind, listing_id, from_id, to_id, turn_id, answer_by) SELECT gen_random_uuid(), kind, listing_id, from_id, to_id, to_id, answer_by FROM agreements WHERE id = $1`, [id])).rejects.toThrow(/agreements_one_each_idx/);
  });

  it('a property that an owner lent him stays with him: he can not give it on', async () => {
    const owner = await make('Meena Shah', 'CUSTOMER');
    const listing = await put(owner);
    const id = (await post('agreements', owner, { listingId: listing, pick: await pick(listing, 'Giver', owner), terms: { ...TERMS, fee: 2 }, ticks: TICKS }).expect(201)).body.id;
    await accept(id, giver).expect(200);
    expect(await lent(giver)).toMatchObject({ total: 1, items: [{ kind: 'OWNER_BROKER', from: 'Meena Shah' }] });
    await get(`brokers?listingId=${listing}`, giver).expect(404);
    await expect(app.get(DatabaseService).run(as(giver), (d) => d.agreement.create({ data: { kind: 'BROKER_BROKER', listingId: listing, fromId: giver.id, toId: taker.id, turnId: taker.id, answerBy: new Date(Date.now() + DAY) } }))).rejects.toThrow();
    // Nor does an owner make one of the kind between two brokers.
    await expect(app.get(DatabaseService).run(as(owner, 'CUSTOMER'), (d) => d.agreement.create({ data: { kind: 'BROKER_BROKER', listingId: listing, fromId: owner.id, toId: taker.id, turnId: taker.id, answerBy: new Date(Date.now() + DAY) } }))).rejects.toThrow();
    for (const path of ['agreements/properties', `my-listings/${listing}/brokers`]) await get(path, owner).expect(403);
    await post(`agreements/${id}/mark`, owner, { what: 'DEAL_DONE' }).expect(403);
  });

  it('"deal done" and "commission received": each side once, in this order, also after the end; a record and nothing more (V3-8)', async () => {
    const id = await send(await put());
    const mark = (who: Person, what: string) => post(`agreements/${id}/mark`, who, { what });
    await mark(taker, 'DEAL_DONE').expect(409);
    await accept(id, taker).expect(200);
    await mark(taker, 'FEE_PAID').expect(409);
    const twice = await Promise.all([mark(taker, 'DEAL_DONE'), mark(taker, 'DEAL_DONE')]);
    expect(twice.map((r) => r.status).sort()).toEqual([204, 409]);
    await mark(taker, 'FEE_PAID').expect(204);
    await mark(taker, 'SOLD').expect(400);
    await mark(third, 'DEAL_DONE').expect(404);
    await post(`agreements/${id}/end`, taker, { reason: 'The deal is done' }).expect(204);
    await mark(giver, 'DEAL_DONE').expect(204);
    const record = await one(id, giver);
    expect(record.acts.map((e: { what: string; mine: boolean }) => [e.what, e.mine])).toEqual([['SENT', true], ['ACCEPTED', false], ['DEAL_DONE', false], ['FEE_PAID', false], ['ENDED', false], ['DEAL_DONE', true]]);
    expect(record.state).toBe('ENDED');
    // The database keeps it that way as well.
    await expect(app.get(DatabaseService).run(as(giver), (d) => d.agreementEvent.create({ data: { agreementId: id, no: 1, byId: giver.id, what: 'DEAL_DONE' } }))).rejects.toThrow();
    // Super Admin has the whole record, with both sides in full.
    expect((await get(`admin/agreements/${id}`, admin).expect(200)).body).toMatchObject({ kind: 'BROKER_BROKER', from: { id: giver.id, role: 'BROKER', phone: phones.get(giver.id) }, to: { id: taker.id }, terms: TERMS, acts: expect.arrayContaining([expect.objectContaining({ what: 'FEE_PAID' })]) });
  });

  it('two accounts of one broker: what was given to both stays readable', async () => {
    const listing = await put();
    const [a, b] = [await send(listing), await send(listing, 'Third')];
    await accept(a, taker).expect(200);
    await accept(b, third).expect(200);
    await post(`admin/members/${taker.id}/merge`, admin, { otherId: third.id, reason: 'The same person' }).expect(204);
    expect(await one(a, taker)).toMatchObject({ state: 'ACTIVE', lent: { id: listing } });
    expect((await lent(taker)).total).toBe(1);
  });

  it('"Given to me" asks the same number of questions for one as for many', async () => {
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async () => {
      const before = spy.mock.calls.length;
      await get('agreements/properties', taker).expect(200);
      return spy.mock.calls.length - before;
    };
    await accept(await send(await put()), taker).expect(200);
    await count();
    const few = await count();
    for (let i = 0; i < 3; i++) await accept(await send(await put()), taker).expect(200);
    expect(await count()).toBe(few);
    expect((await lent(taker)).total).toBe(4);
    spy.mockRestore();
  });
});
