import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { DatabaseService } from '../src/database/database.service.js';
import { LiveEvents } from '../src/live/live-events.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const FLAT = '01992000-0000-7000-8000-000000000101';
const DAY = 24 * 3_600_000;
const TICKS = { terms: 5, money: 3, lang: 'en' };
const TERMS = { feeKind: 'PERCENT', fee: 1.5, days: 90, exclusive: false, words: 'Keys are with the guard.' };

// Agreements between two members (V4 1-6), "Sell with a broker" (V3-5, V4-8), "Add a property for me" (P5 Extra); Phase 3.9.
describe('Agreements (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let owner: Person;
  let broker: Person;
  let buyer: Person;
  const city = randomUUID();
  const cityName = `Samjhota ${city.slice(0, 6)}`;

  const get = (path: string, who: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const other = () => `9825${String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0')}`;
  const phones = new Map<string, string>();
  const make = async (name: string, role = 'CUSTOMER', more: Record<string, unknown> = {}) => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = other();
    phones.set(who.id, phone);
    const set = { phone_encrypted: encryptText(secret, 'phone', phone), phone_hash: keyedHash(secret, 'phone', `${phone}${who.id}`), city: cityName, ...more };
    await db.query(`UPDATE users SET ${Object.keys(set).map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`, [who.id, ...Object.values(set)]);
    return who;
  };
  const put = async (who: Person = owner, more: Record<string, unknown> = {}): Promise<string> => {
    const row = {
      id: randomUUID(), owner_id: who.id, purpose: 'SELL', status: 'LIVE', type_id: FLAT, city_id: city, area_text: 'Zanzarda Road', address_encrypted: encryptText(secret, 'listing-address', 'B-402, Shanti Flats'),
      size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, sent_at: new Date(Date.now() - 5 * DAY), approved_at: new Date(), live_until: new Date(Date.now() + 50 * DAY), confirmed_at: new Date(), updated_at: new Date(), ...more,
    };
    await db.query(`INSERT INTO listings (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
    return row.id;
  };
  const pickOf = async (listing: string, name: string, who = owner): Promise<string> => (await get(`brokers?listingId=${listing}&q=${encodeURIComponent(name)}`, who).expect(200)).body.items[0].pick;
  const send = async (listing: string, terms: object = TERMS) => (await post('agreements', owner, { listingId: listing, pick: await pickOf(listing, 'Bharat Realtors'), terms, ticks: TICKS }).expect(201)).body.id as string;
  const one = async (id: string, who: Person) => (await get(`agreements/${id}`, who).expect(200)).body;
  const tab = async (name: string, who: Person) => (await get(`agreements?tab=${name}`, who).expect(200)).body.items.map((a: { id: string }) => a.id);
  const accept = (id: string, who: Person, no = 1) => post(`agreements/${id}/accept`, who, { no, ticks: TICKS });
  const as = (who: Person, role: 'CUSTOMER' | 'BROKER' = 'CUSTOMER') => ({ kind: 'member', userId: who.id, role, market: true }) as const;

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
    [owner, broker, buyer] = [await make('Meena Shah'), await make('Bharat Realtors', 'BROKER'), await make('Kiran Joshi')];
  });
  afterAll(async () => {
    await db.query('DELETE FROM helper_links WHERE owner_id IN (SELECT id FROM users WHERE city = $1)', [cityName]);
    await db.query('DELETE FROM agreements WHERE listing_id IN (SELECT id FROM listings WHERE city_id = $1)', [city]);
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = $1', [city]);
    await db.end();
    await app.close();
  });

  it('the brokers of the city, ten at a time, another order at every opening, never a number (V3-5, V4-8)', async () => {
    const listing = await put();
    for (let i = 0; i < 11; i++) await make(`Broker ${i}`, 'BROKER');
    await make('Broker elsewhere', 'BROKER', { city: 'Rajkot' });
    await make('Broker over', 'BROKER', { status: 'DEMO', demo_ends_at: new Date(Date.now() - DAY) });
    const away = await make('Broker away', 'BROKER');
    await db.query(`UPDATE sessions SET last_seen_at = now() - interval '31 days' WHERE user_id = $1`, [away.id]);
    const fake = await make('Broker fake', 'BROKER');
    const theirs = await put(fake);
    await db.query(`INSERT INTO listing_reports (id, listing_id, from_id, reason) VALUES ($1, $2, $3, 'FAKE')`, [randomUUID(), theirs, buyer.id]);
    await db.query(`UPDATE listing_reports SET outcome = 'DOWN', done_at = now() WHERE listing_id = $1`, [theirs]);

    const first = (await get(`brokers?listingId=${listing}&seed=7`, owner).expect(200)).body;
    const second = (await get(`brokers?listingId=${listing}&seed=7&page=1`, owner).expect(200)).body;
    expect([first.items.length, first.more, second.items.length, second.more, first.seed]).toEqual([10, true, 2, false, 7]);
    const names = [...first.items, ...second.items].map((b: { name: string }) => b.name);
    expect(new Set(names).size).toBe(12);
    expect(names.join()).not.toMatch(/elsewhere|over|away|fake/);
    expect(JSON.stringify(first)).not.toMatch(new RegExp(`${broker.id}|${phones.get(broker.id)}|@example`));
    const orders = await Promise.all([1, 2, 3].map(async (seed) => (await get(`brokers?listingId=${listing}&seed=${seed}`, owner)).body.items.map((b: { name: string }) => b.name).join()));
    expect(new Set(orders).size).toBeGreaterThan(1);
    // By name also one of another city, or one who was not here for a while; never one whose plan is over or who was proven fake.
    const found = async (q: string) => (await get(`brokers?listingId=${listing}&q=${encodeURIComponent(q)}`, owner).expect(200)).body.items.map((b: { name: string }) => b.name);
    expect(await found('ELSEWHERE')).toEqual(['Broker elsewhere']);
    expect(await found('Broker away')).toEqual(['Broker away']);
    for (const q of ['Broker over', 'Broker fake', '%%']) expect(await found(q)).toEqual([]);
    await get(`brokers?listingId=${listing}`, buyer).expect(404);
    await get(`brokers?listingId=${listing}`, broker).expect(404);
  });

  it('nothing is shared before both said yes; then the broker has the property, the number and the enquiries (V4-1, V4-4, V3-5)', async () => {
    const listing = await put();
    const old = (await post('enquiries', buyer, { listingId: listing }).expect(200)).body;
    const told: string[] = [];
    const stop = app.get(LiveEvents).bus.subscribe(broker.id, (e) => told.push(e));
    const id = await send(listing);
    stop();
    expect(told).toEqual(['agreements']);
    const waits = await one(id, broker);
    expect(waits).toMatchObject({ kind: 'OWNER_BROKER', state: 'PENDING', turn: 'ME', mine: false, other: 'Meena Shah', me: 'Bharat Realtors', no: 1, agreedNo: null, terms: TERMS, phone: null, open: null, listingId: null, property: { purpose: 'SELL', bhk: 3, price: 4_500_000, area: { en: 'Zanzarda Road' } } });
    expect(waits.number).toMatch(/^AG-\d{5,}$/);
    expect(waits.line.en).toContain('not responsible');
    expect((await get('agreements/line', owner).expect(200)).body).toEqual(waits.line);
    expect(JSON.stringify(waits)).not.toMatch(new RegExp(`Shanti|${owner.id}|${listing}|${phones.get(owner.id)}`));
    expect(await one(id, owner)).toMatchObject({ turn: 'OTHER', mine: true, other: 'Bharat Realtors', phone: null, listingId: listing });
    expect([await tab('waiting', broker), await tab('sent', owner), await tab('waiting', owner), await tab('active', broker)]).toEqual([[id], [id], [], []]);
    expect((await get('agreements/numbers', broker).expect(200)).body).toEqual({ waiting: 1 });
    const database = app.get(DatabaseService);
    const sealed = () => database.run(as(broker, 'BROKER'), (d) => d.$queryRaw<{ sealed: string | null }[]>`SELECT agreement_phone(${id}::uuid) AS sealed`);
    expect((await sealed())[0]?.sealed).toBeNull();

    // Only who has the turn, only with both ticks, only the version that was on the screen.
    expect((await accept(id, owner).expect(409)).body.code).toBe('AGREEMENT_CHANGED');
    expect((await accept(id, broker, 2).expect(409)).body.code).toBe('AGREEMENT_CHANGED');
    for (const ticks of [undefined, { terms: 1 }, { ...TICKS, money: -1 }, { ...TICKS, lang: 'fr' }]) await post(`agreements/${id}/accept`, broker, { no: 1, ticks }).expect(400);
    await accept(id, buyer).expect(404);
    const [a, b] = await Promise.all([accept(id, broker), accept(id, broker)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);

    const active = await one(id, broker);
    expect(active).toMatchObject({ state: 'ACTIVE', turn: null, agreedNo: 1, phone: phones.get(owner.id), open: { id: listing, address: 'B-402, Shanti Flats' } });
    expect(new Date(active.validUntil).getTime() - Date.now()).toBeGreaterThan(89 * DAY);
    expect(active.acts.map((e: { what: string; mine: boolean }) => [e.what, e.mine])).toEqual([['SENT', false], ['ACCEPTED', true]]);
    expect(active.acts.every((e: { termsAt: string; moneyAt: string }) => e.termsAt && e.moneyAt)).toBe(true);
    expect((await one(id, owner)).phone).toBe(phones.get(broker.id));

    // New enquiries go to the broker; the old one stays with the owner. The property still belongs to its owner.
    const third = await make('Third Person');
    expect((await get(`properties/${listing}`, third).expect(200)).body).toMatchObject({ broker: true, asked: null });
    const asked = (await post('enquiries', third, { listingId: listing }).expect(200)).body;
    expect(asked).toMatchObject({ name: 'Bharat Realtors', phone: phones.get(broker.id), broker: true });
    expect((await get('enquiries?side=in', broker).expect(200)).body).toMatchObject({ total: 1, items: [{ id: asked.id, name: 'Third Person', property: { id: listing, mine: false } }] });
    expect((await get('enquiries?side=in', owner).expect(200)).body.items.map((e: { id: string }) => e.id)).toEqual([old.id]);
    await post(`enquiries/${asked.id}/status`, broker, { status: 'CONTACTED' }).expect(204);
    // Who asked the owner before asks the broker anew: one with each.
    expect((await get(`properties/${listing}`, buyer).expect(200)).body.asked).toBeNull();
    const again = (await post('enquiries', buyer, { listingId: listing }).expect(200)).body;
    expect(again.id).not.toBe(old.id);
    expect((await post('enquiries', buyer, { listingId: listing }).expect(200)).body.id).toBe(again.id);
    await get(`my-listings/${listing}`, broker).expect(404);

    // One broker at a time.
    expect((await post('agreements', owner, { listingId: listing, pick: await pickOf(listing, 'Bharat Realtors'), terms: TERMS, ticks: TICKS }).expect(409)).body.code).toBe('AGREEMENT_OPEN');

    // Ended with a reason by one of them: closed at once, the record stays.
    await post(`agreements/${id}/end`, owner, { reason: 'x' }).expect(400);
    await post(`agreements/${id}/end`, owner, { reason: 'We sell it ourselves now' }).expect(204);
    const over = await one(id, broker);
    expect(over).toMatchObject({ state: 'ENDED', phone: null, open: null, terms: TERMS });
    expect(over.acts.at(-1)).toMatchObject({ what: 'ENDED', mine: false, note: 'We sell it ourselves now' });
    expect(await tab('old', broker)).toEqual([id]);
    expect((await sealed())[0]?.sealed).toBeNull();
    expect((await get(`properties/${listing}`, third).expect(200)).body).toMatchObject({ broker: false, asked: null });
    expect((await post('enquiries', third, { listingId: listing }).expect(200)).body).toMatchObject({ name: 'Meena Shah', broker: false });
    for (const [what, body] of [['accept', { no: 1, ticks: TICKS }], ['reject', { no: 1 }], ['withdraw', { no: 1 }], ['end', { reason: 'Once more' }]] as const) expect((await post(`agreements/${id}/${what}`, broker, body).expect(409)).body.code).toBe('AGREEMENT_CHANGED');
  });

  it('a change of the terms: a new version, the other one answers; also while it is active the old terms count until both agree (V4-5, V4-6)', async () => {
    const listing = await put();
    const id = await send(listing);
    const two = { ...TERMS, feeKind: 'AMOUNT', fee: 60_000, words: null };
    await post(`agreements/${id}/counter`, broker, { no: 1, terms: two, ticks: TICKS }).expect(204);
    expect(await one(id, owner)).toMatchObject({ state: 'COUNTER', turn: 'ME', no: 2, terms: two, versions: [{ no: 2, mine: false }, { no: 1, mine: true, terms: TERMS }] });
    expect((await accept(id, broker, 2).expect(409)).body.code).toBe('AGREEMENT_CHANGED');
    expect((await accept(id, owner, 1).expect(409)).body.code).toBe('AGREEMENT_CHANGED');
    await accept(id, owner, 2).expect(200);
    const until = (await one(id, owner)).validUntil;

    await post(`agreements/${id}/counter`, owner, { no: 2, terms: { ...two, fee: 50_000 }, ticks: TICKS }).expect(204);
    expect(await one(id, broker)).toMatchObject({ state: 'ACTIVE', turn: 'ME', agreedNo: 2, no: 3, validUntil: until, terms: { fee: 50_000 }, open: { address: 'B-402, Shanti Flats' } });
    // Super Admin always sees the terms that count.
    expect((await get(`admin/listings/${listing}`, admin).expect(200)).body.agreements).toMatchObject([{ id, state: 'ACTIVE', terms: { fee: 60_000 } }]);
    expect([await tab('waiting', broker), await tab('active', broker), await tab('sent', owner)]).toEqual([[id], [id], []]);
    await post(`agreements/${id}/reject`, broker, { no: 3, note: 'Too little for me' }).expect(204);
    expect(await one(id, owner)).toMatchObject({ state: 'ACTIVE', turn: null, agreedNo: 2, terms: { fee: 60_000 } });
    await post(`agreements/${id}/counter`, broker, { no: 3, terms: { ...two, days: 180 }, ticks: TICKS }).expect(204);
    await post(`agreements/${id}/withdraw`, broker, { no: 4 }).expect(204);
    await post(`agreements/${id}/counter`, broker, { no: 4, terms: { ...two, days: 180 }, ticks: TICKS }).expect(204);
    await accept(id, owner, 5).expect(200);
    expect(new Date((await one(id, broker)).validUntil).getTime() - Date.now()).toBeGreaterThan(179 * DAY);
  });

  it('take back, no, no answer in 7 days, and the days over: nothing is shared, and the next broker can be asked', async () => {
    const listing = await put();
    const now = async () => (await get(`my-listings/${listing}/broker`, owner).expect(200)).body.agreement;
    expect(await now()).toBeNull();
    const first = await send(listing);
    expect(await now()).toMatchObject({ id: first, name: 'Bharat Realtors', state: 'PENDING' });
    expect((await get(`my-listings/${listing}/broker`, buyer).expect(200)).body.agreement).toBeNull();
    expect((await post(`agreements/${first}/withdraw`, broker, { no: 1 }).expect(409)).body.code).toBe('AGREEMENT_CHANGED');
    await post(`agreements/${first}/withdraw`, owner, { no: 1 }).expect(204);
    const second = await send(listing);
    await post(`agreements/${second}/reject`, broker, { no: 1 }).expect(204);
    const third = await send(listing);
    await db.query(`UPDATE agreements SET answer_by = now() - interval '1 minute' WHERE id = $1`, [third]);
    expect(await one(third, broker)).toMatchObject({ state: 'EXPIRED', turn: null });
    expect([await tab('waiting', broker), await tab('old', broker)]).toEqual([[], [third, second, first]]);
    expect((await accept(third, broker).expect(409)).body.code).toBe('AGREEMENT_CHANGED');
    const fourth = await send(listing);
    expect((await one(third, owner)).acts.at(-1)).toMatchObject({ what: 'EXPIRED', mine: null });
    await accept(fourth, broker).expect(200);
    expect(await now()).toMatchObject({ id: fourth, state: 'ACTIVE' });
    // The database keeps the dates; only a clock can end it.
    await db.query('ALTER TABLE agreements DISABLE TRIGGER agreements_guard');
    await db.query(`UPDATE agreements SET valid_until = now() - interval '1 minute' WHERE id = $1`, [fourth]);
    await db.query('ALTER TABLE agreements ENABLE TRIGGER agreements_guard');
    expect(await one(fourth, broker)).toMatchObject({ state: 'ENDED', phone: null, open: null });
    expect((await get(`properties/${listing}`, buyer).expect(200)).body.broker).toBe(false);
    expect(await now()).toBeNull();
    await send(listing);
  });

  it('what does not fit is refused: terms, property, broker, too many a day', async () => {
    const listing = await put();
    const pick = await pickOf(listing, 'Bharat Realtors');
    const body = (terms: object, more: object = {}) => ({ listingId: listing, pick, terms: { ...TERMS, ...terms }, ticks: TICKS, ...more });
    for (const bad of [{ fee: 0 }, { fee: 21 }, { fee: 1.234 }, { feeKind: 'AMOUNT', fee: 1.5 }, { feeKind: 'MONTHS' }, { days: 45 }, { exclusive: null }, { words: 'Call me on 98250 12345' }, { words: 'x'.repeat(501) }, { more: 1 }]) await post('agreements', owner, body(bad)).expect(400);
    const rent = await put(owner, { purpose: 'RENT', price: 12_000, deposit: 24_000, tenants: ['FAMILY'], furnishing: 'SEMI' });
    await post('agreements', owner, body({}, { listingId: rent })).expect(400);
    await post('agreements', owner, body({ feeKind: 'AMOUNT', fee: 12_000 }, { listingId: rent })).expect(201);
    expect((await post('agreements', owner, body({}, { pick: 'v1.a.b.c' })).expect(409)).body.code).toBe('BROKER_GONE');
    await post('agreements', buyer, body({})).expect(404);
    expect((await post('agreements', broker, body({})).expect(409)).body.code).toBe('BROKER_GONE');
    const waiting = await put(owner, { status: 'WAITING', approved_at: null, live_until: null, confirmed_at: null });
    expect((await post('agreements', owner, body({}, { listingId: waiting })).expect(409)).body.code).toBe('LISTING_CHANGED');
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [broker.id]);
    expect((await post('agreements', owner, body({})).expect(409)).body.code).toBe('BROKER_GONE');
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [broker.id]);
    for (let i = 0; i < 9; i++) await post(`agreements/${await send(listing)}/withdraw`, owner, { no: 1 }).expect(204);
    expect((await post('agreements', owner, body({})).expect(409)).body.code).toBe('AGREEMENT_DAY_FULL');
  });

  it('the database watches it itself: no third person, no yes without the other one, nothing changed or deleted afterwards (V4-6)', async () => {
    const listing = await put();
    const id = await send(listing);
    const database = app.get(DatabaseService);
    expect(await database.run(as(buyer), async (d) => [await d.agreement.count(), await d.agreementVersion.count(), await d.agreementEvent.count()])).toEqual([0, 0, 0]);
    // The owner cannot say yes for the broker, the broker not without the event of his ticks.
    const active = { status: 'ACTIVE', agreedNo: 1, acceptedAt: new Date(), validUntil: new Date(Date.now() + DAY), turnId: null, answerBy: null };
    for (const [who, role] of [[owner, 'CUSTOMER'], [broker, 'BROKER']] as const) await expect(database.run(as(who, role), (d) => d.agreement.update({ where: { id }, data: active }))).rejects.toThrow();
    await expect(database.run(as(broker, 'BROKER'), (d) => d.agreementEvent.create({ data: { agreementId: id, no: 1, byId: owner.id, what: 'REJECTED' } }))).rejects.toThrow();
    await expect(database.run(as(broker, 'BROKER'), (d) => d.agreementEvent.create({ data: { agreementId: id, no: 1, byId: broker.id, what: 'ACCEPTED' } }))).rejects.toThrow();
    await expect(database.run(as(owner), (d) => d.agreement.create({ data: { kind: 'OWNER_BROKER', listingId: listing, fromId: owner.id, toId: buyer.id, turnId: buyer.id, answerBy: new Date() } }))).rejects.toThrow();
    // Until it is active the address does not leave the database for the broker... and the property that is only shared is not there at all.
    await db.query(`UPDATE listings SET confirmed_at = now() - interval '19 days' WHERE id = $1`, [listing]);
    const reads = () => database.run(as(broker, 'BROKER'), (d) => d.listing.count({ where: { id: listing } }));
    expect(await reads()).toBe(0);
    await db.query(`UPDATE listings SET confirmed_at = now() WHERE id = $1`, [listing]);
    await accept(id, broker).expect(200);
    await db.query(`UPDATE listings SET confirmed_at = now() - interval '19 days' WHERE id = $1`, [listing]);
    expect(await reads()).toBe(1);
    expect(await database.run({ ...as(broker, 'BROKER'), market: false }, (d) => d.listing.count({ where: { id: listing } }))).toBe(0);
    await post(`agreements/${id}/end`, broker, { reason: 'No time for it' }).expect(204);
    expect(await reads()).toBe(0);
    for (const who of [as(owner), as(broker, 'BROKER'), { kind: 'member', userId: admin.id, role: 'SUPER_ADMIN' } as const]) {
      await expect(database.run(who, (d) => d.agreement.update({ where: { id }, data: { status: 'PENDING', turnId: broker.id, answerBy: new Date(Date.now() + DAY) } }))).rejects.toThrow();
      await expect(database.run(who, (d) => d.agreement.deleteMany({ where: { id } }))).rejects.toThrow();
      await expect(database.run(who, (d) => d.agreementEvent.updateMany({ where: { agreementId: id }, data: { note: 'other' } }))).rejects.toThrow();
      await expect(database.run(who, (d) => d.agreementVersion.updateMany({ where: { agreementId: id }, data: { fee: 5 } }))).rejects.toThrow();
    }
    // Super Admin reads it at the property.
    expect((await get(`admin/listings/${listing}`, admin).expect(200)).body.agreements).toMatchObject([{ id, state: 'ENDED', from: 'Meena Shah', to: 'Bharat Realtors', terms: TERMS }]);
  });

  it('the property is deleted, gets another owner, or the broker is stopped: he loses it at once', async () => {
    const [gone, moved, kept] = [await put(), await put(), await put()];
    const ids = [];
    for (const listing of [gone, moved, kept]) {
      const id = await send(listing);
      await accept(id, broker).expect(200);
      ids.push(id);
    }
    expect((await post(`my-listings/${gone}/remove`, owner).expect(200)).body).toEqual({ undo: false });
    await post(`my-listings/${gone}/restore`, owner).expect(404);
    await post(`admin/listings/${moved}/owner`, admin, { memberId: buyer.id, reason: 'It is his' }).expect(204);
    expect(await one(ids[0] ?? '', broker)).toMatchObject({ state: 'ENDED', open: null, acts: [{}, {}, { what: 'ENDED', mine: null, note: 'PROPERTY_REMOVED' }] });
    expect(await one(ids[1] ?? '', broker)).toMatchObject({ state: 'ENDED', open: null, acts: [{}, {}, { mine: null, note: 'OWNER_CHANGED' }] });
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [broker.id]);
    expect((await post('enquiries', buyer, { listingId: kept }).expect(200)).body).toMatchObject({ name: 'Meena Shah', broker: false });
    expect((await one(ids[2] ?? '', owner)).phone).toBeNull();
    await get('agreements?tab=active', broker).expect(403);
  });

  it('demo or plan over (V5-22): he still reads what he agreed to, says no and ends it; a new yes and new terms need an open panel', async () => {
    const [waits, runs] = [await send(await put()), await send(await put())];
    await accept(runs, broker).expect(200);
    await db.query(`UPDATE users SET status = 'DEMO_EXPIRED' WHERE id = $1`, [broker.id]);
    expect([await tab('waiting', broker), await tab('active', broker)]).toEqual([[waits], [runs]]);
    expect((await get('agreements/numbers', broker).expect(200)).body).toEqual({ waiting: 1 });
    expect((await one(runs, broker)).state).toBe('ACTIVE');
    expect((await accept(waits, broker).expect(403)).body.code).toBe('ACCOUNT_NOT_ACTIVE');
    expect((await post(`agreements/${waits}/counter`, broker, { no: 1, terms: TERMS, ticks: TICKS }).expect(403)).body.code).toBe('ACCOUNT_NOT_ACTIVE');
    await post(`agreements/${waits}/reject`, broker, { no: 1 }).expect(204);
    await post(`agreements/${runs}/end`, broker, { reason: 'I stop here' }).expect(204);
    expect((await tab('old', broker)).sort()).toEqual([waits, runs].sort());
  });

  it('Super Admin keeps every record: both people in full, all terms, also when the property is deleted; nobody else reads it (V4-6)', async () => {
    const [listing, open] = [await put(), await put()];
    const [id, waits] = [await send(listing), await send(open)];
    await accept(id, broker).expect(200);
    await post(`my-listings/${listing}/remove`, owner).expect(200);
    const record = (await get(`admin/agreements/${id}`, admin).expect(200)).body;
    expect(record).toMatchObject({
      state: 'ENDED', kind: 'OWNER_BROKER', mine: true, me: 'Meena Shah', other: 'Bharat Realtors', terms: TERMS, agreedNo: 1, test: false,
      from: { id: owner.id, fullName: 'Meena Shah', role: 'CUSTOMER', phone: phones.get(owner.id), city: cityName, closed: false },
      to: { id: broker.id, fullName: 'Bharat Realtors', role: 'BROKER', phone: phones.get(broker.id) },
      listing: { id: listing, there: false, address: 'B-402, Shanti Flats', deletedAt: expect.any(String) },
      acts: [{ what: 'SENT', mine: true }, { what: 'ACCEPTED', mine: false }, { what: 'ENDED', mine: null, note: 'PROPERTY_REMOVED' }],
    });
    expect(record.from.email).toContain('@');
    expect((await get(`admin/agreements/${waits}`, admin).expect(200)).body).toMatchObject({ state: 'PENDING', listing: { there: true, deletedAt: null } });

    const list = async (query: string) => (await get(`admin/agreements?limit=100&${query}`, admin).expect(200)).body.items.map((a: { id: string }) => a.id);
    expect(await list('stand=old')).toContain(id);
    expect(await list('stand=old')).not.toContain(waits);
    expect(await list('stand=waiting')).toContain(waits);
    expect(await list('stand=active')).not.toContain(id);
    const digits = String(Number(record.number.slice(3)));
    for (const q of [record.number, `ag ${digits}`, digits, 'meena', record.to.email]) expect(await list(`q=${encodeURIComponent(q)}`), q).toContain(id);
    expect(await list('q=Nobody%20at%20all')).toEqual([]);
    expect(await list('test=1')).not.toContain(id);
    const numbers = (await get('admin/agreements/numbers', admin).expect(200)).body;
    expect(numbers.total).toBe(numbers.waiting + numbers.active + numbers.old);
    expect(numbers.total).toBe((await db.query('SELECT count(*)::int AS n FROM agreements WHERE NOT is_test')).rows[0].n);
    for (const path of [`admin/agreements/${id}`, 'admin/agreements', 'admin/agreements/numbers']) for (const who of [owner, broker]) await get(path, who).expect(403);
    await get(`admin/agreements/${randomUUID()}`, admin).expect(404);
    // Read only: there is no way to change or delete one.
    for (const what of ['end', 'reject', 'remove']) await post(`admin/agreements/${id}/${what}`, admin, { reason: 'Only to try it' }).expect(404);
  });

  it('two accounts of one person: the agreement goes along (P1 Members)', async () => {
    const listing = await put();
    const id = await send(listing);
    const second = await make('Meena S Shah');
    await post(`admin/members/${second.id}/merge`, admin, { otherId: owner.id, reason: 'The same person' }).expect(204);
    await accept(id, broker).expect(200);
    expect(await one(id, second)).toMatchObject({ state: 'ACTIVE', mine: true, phone: phones.get(broker.id), listingId: listing });
    expect(await one(id, broker)).toMatchObject({ other: 'Meena Shah', open: { id: listing } });
  });

  it('"Add a property for me": the helper writes, the owner reads it in full and says yes, then it is his (P5 Extra, V4-2)', async () => {
    const helper = buyer;
    const { code } = (await post('helping', owner).expect(201)).body;
    expect((await get(`helping/${code}`, owner).expect(200)).body.state).toBe('OWN');
    expect((await get(`helping/${code}`, helper).expect(200)).body).toEqual({ owner: 'Meena Shah', state: 'OPEN', listingId: null });
    await get(`helping/${code}`, await make('Another role', 'BUILDER')).expect(403);
    await post(`helping/${code}/start`, owner, { purpose: 'SELL', typeId: FLAT }).expect(409);
    // Quick taps, one shortly after the other: every one gets the same property, whoever was first.
    const taps = await Promise.all([0, 0, 4, 8, 12, 20].map(async (ms) => { await new Promise((r) => setTimeout(r, ms)); return post(`helping/${code}/start`, helper, { purpose: 'SELL', typeId: FLAT }); }));
    expect(taps.map((t) => t.status)).toEqual(taps.map(() => 201));
    const a = taps[0];
    expect(new Set(taps.map((t) => t.body.id)).size).toBe(1);
    const listing = a?.body.id as string;
    const third = await make('Third Person');
    expect((await get(`helping/${code}`, third).expect(200)).body).toEqual({ owner: '', state: 'GONE', listingId: null });
    await post(`helping/${code}/start`, third, { purpose: 'SELL', typeId: FLAT }).expect(409);
    expect((await get('helping', owner).expect(200)).body).toMatchObject([{ code, state: 'WRITING', helper: 'Kiran Joshi' }]);
    expect((await get('my-listings/summary', helper).expect(200)).body.drafts).toMatchObject([{ id: listing, helping: { name: 'Meena Shah', state: 'WRITING' } }]);

    expect((await post(`my-listings/${listing}/to-owner`, helper, { ticks: TICKS }).expect(409)).body.code).toBe('LISTING_NOT_COMPLETE');
    await post(`my-listings/${listing}/save`, helper, { cityId: city, areaText: 'Zanzarda Road', address: 'C-1, Asha Park', size: 1200, unit: 'SQFT', price: 5_000_000, bhk: 2 }).expect(204);
    const missing = (await get(`my-listings/${listing}`, helper).expect(200)).body;
    if (!missing.complete) await db.query(`UPDATE listings SET floor = 1, floors = 4, possession = 'READY', facing = 'EAST', ownership = 'FREEHOLD' WHERE id = $1`, [listing]);
    expect((await get(`my-listings/${listing}`, helper)).body.complete).toBe(true);
    // Never to Aangan in his own name.
    expect((await post(`my-listings/${listing}/send`, helper).expect(409)).body.code).toBe('LISTING_FOR_OWNER');
    const { id } = (await post(`my-listings/${listing}/to-owner`, helper, { ticks: TICKS }).expect(201)).body;
    expect((await post(`my-listings/${listing}/save`, helper, { price: 1 }).expect(409)).body.code).toBe('LISTING_SENT');
    expect((await post(`my-listings/${listing}/remove`, helper).expect(409)).body.code).toBe('LISTING_SENT');
    expect(await one(id, owner)).toMatchObject({ kind: 'FOR_OWNER', state: 'PENDING', turn: 'ME', other: 'Kiran Joshi', terms: null, open: { id: listing, address: 'C-1, Asha Park', price: 5_000_000 } });
    expect((await one(id, helper)).open).toBeNull();
    await post(`agreements/${id}/counter`, owner, { no: 1, terms: TERMS, ticks: TICKS }).expect(409);

    // Not right: back to the helper, who changes it and sends it again.
    await post(`agreements/${id}/reject`, owner, { no: 1, note: 'The price is 48 lakh' }).expect(204);
    expect((await one(id, owner)).open).toBeNull();
    await post(`my-listings/${listing}/save`, helper, { price: 4_800_000 }).expect(204);
    const next = (await post(`my-listings/${listing}/to-owner`, helper, { ticks: TICKS }).expect(201)).body.id;
    expect((await accept(next, owner).expect(200)).body).toEqual({ sent: 'WAITING', listingId: listing });
    expect((await get(`my-listings/${listing}`, owner).expect(200)).body).toMatchObject({ status: 'WAITING', price: 4_800_000, address: 'C-1, Asha Park', helping: null });
    await get(`my-listings/${listing}`, helper).expect(404);
    expect(await one(next, helper)).toMatchObject({ state: 'DONE', open: null, phone: null });
    expect((await get('helping', owner).expect(200)).body).toEqual([]);
    expect((await get(`helping/${code}`, helper).expect(200)).body.state).toBe('GONE');
  });

  it('"Add a property for me": no free place = it waits as a draft of the owner; the owner may stop; five links at a time', async () => {
    const helper = buyer;
    const { code } = (await post('helping', owner).expect(201)).body;
    const listing = (await post(`helping/${code}/start`, helper, { purpose: 'SELL', typeId: FLAT }).expect(201)).body.id;
    await post(`my-listings/${listing}/save`, helper, { cityId: city, areaText: 'Zanzarda Road', address: 'C-1, Asha Park', size: 1200, unit: 'SQFT', price: 5_000_000, bhk: 2, floor: 1, floors: 4, possession: 'READY' }).expect(204);
    const id = (await post(`my-listings/${listing}/to-owner`, helper, { ticks: TICKS }).expect(201)).body.id;
    for (let i = 0; i < 3; i++) await put();
    expect((await accept(id, owner).expect(200)).body).toEqual({ sent: null, listingId: listing });
    expect((await get(`my-listings/${listing}`, owner).expect(200)).body).toMatchObject({ status: 'DRAFT', complete: true, helping: null });

    const link = (await post('helping', owner).expect(201)).body.code;
    const draft = (await post(`helping/${link}/start`, helper, { purpose: 'SELL', typeId: FLAT }).expect(201)).body.id;
    const [mine] = (await get('helping', owner).expect(200)).body;
    await post(`helping/${mine.id}/stop`, helper).expect(404);
    await post(`helping/${mine.id}/stop`, owner).expect(204);
    expect((await get(`my-listings/${draft}`, helper).expect(200)).body.helping).toMatchObject({ state: 'CLOSED' });
    expect((await post(`my-listings/${draft}/send`, helper)).status).toBe(409);
    expect((await post(`my-listings/${draft}/remove`, helper).expect(200)).body).toEqual({ undo: false });
    await post(`my-listings/${draft}/restore`, helper).expect(404);
    const made = await Promise.all(Array.from({ length: 6 }, () => post('helping', owner)));
    expect(made.map((r) => r.status).sort()).toEqual([201, 201, 201, 201, 201, 409]);
  });

  it('a list asks the same number of questions for one as for many', async () => {
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async (path: string, who: Person) => {
      const before = spy.mock.calls.length;
      await get(path, who).expect(200);
      return spy.mock.calls.length - before;
    };
    const both = async () => [await count('agreements?tab=waiting', broker), await count('admin/agreements?limit=100', admin)];
    await send(await put());
    await both();
    const few = await both();
    for (let i = 0; i < 4; i++) await send(await put());
    expect(await both()).toEqual(few);
    spy.mockRestore();
  });
});
