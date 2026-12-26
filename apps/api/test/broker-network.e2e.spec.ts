import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NETWORK_GLIMPSE } from '@aangan/validation';
import { createApp } from '../src/bootstrap.js';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { type DbActor, DatabaseService } from '../src/database/database.service.js';
import { LiveEvents } from '../src/live/live-events.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
type Role = 'BROKER' | 'CUSTOMER' | 'STAFF' | 'SUPER_ADMIN' | 'BUILDER';
const DAY = 24 * 3_600_000;
const TICKS = { terms: 5, money: 3, lang: 'en' };
const TERMS = { feeKind: 'PERCENT', fee: 50, days: 90, exclusive: false, words: 'Visits with me only.' };
const OWNER = { name: 'Savitaben Vaghasiya', phone: '9825099887' };
/** What another broker never gets, whatever he asks for (V3-9; DECISIONS.md rule 8). */
const NEVER = /Savita|Vaghasiya|98250\s?99887|Shanti|SURVEY-771|21\.51234|70\.45678|362099|agreement-paper/i;
const TYPE = '01992000-0000-7000-8000-000000000101';

// A broker puts a property in for all brokers of Aangan (P4 Network, V3-9, V3-11, V4-2; Phase 5.7).
describe('Broker Network (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let giver: Person;
  let taker: Person;
  let third: Person;
  const storage = new FakeStorage();
  const city = randomUUID();
  const cityName = `Jaal ${city.slice(0, 6)}`;
  const phones = new Map<string, string>();

  const get = (path: string, who: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (name: string, role: Role = 'BROKER', status = 'ACTIVE') => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = `97${String(randomInt(100_000_000)).padStart(8, '0')}`;
    phones.set(who.id, phone);
    await db.query('UPDATE users SET city = $2, phone_encrypted = $3, phone_hash = $4, status = $5, demo_ends_at = $6 WHERE id = $1', [who.id, cityName, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', `${phone}${who.id}`), status, status === 'DEMO' ? new Date(Date.now() + 5 * DAY) : null]);
    return who;
  };
  const put = async (who: Person = giver, more: Record<string, unknown> = {}): Promise<string> => {
    const row = {
      id: randomUUID(), owner_id: who.id, purpose: 'SELL', status: 'LIVE', type_id: TYPE, city_id: city, area_text: 'Zanzarda Road', address_encrypted: encryptText(secret, 'listing-address', 'B-402, Shanti Flats'), survey_encrypted: encryptText(secret, 'listing-survey', 'SURVEY-771'), pincode: '362099',
      lat: 21.51234, lng: 70.45678, size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, sent_at: new Date(Date.now() - 5 * DAY), approved_at: new Date(), live_until: new Date(Date.now() + 50 * DAY), confirmed_at: new Date(), updated_at: new Date(), ...more,
    };
    await db.query(`INSERT INTO listings (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
    await db.query(`INSERT INTO listing_owners (listing_id, broker_id, whose, name_encrypted, phone_encrypted) VALUES ($1, $2, 'OWNER', $3, $4)`, [row.id, who.id, encryptText(secret, 'listing-owner', OWNER.name), encryptText(secret, 'listing-owner', OWNER.phone)]);
    for (const [kind, name] of [['PHOTO', null], ['PDF', 'agreement-paper']]) await db.query(`INSERT INTO listing_files (id, listing_id, owner_id, kind, position, name, bytes) VALUES ($1, $2, $3, $4, 1, $5, 10)`, [randomUUID(), row.id, who.id, kind, name]);
    return row.id;
  };
  const enter = (listing: string, { access = 'OPEN', website = true, terms = TERMS, who = giver } = {}) => post(`my-listings/${listing}/network`, who, { terms, access, website, ticks: TICKS });
  /** A property in the network, and the number of its offer. */
  const inside = async (more: Parameters<typeof enter>[1] = {}, row: Record<string, unknown> = {}) => {
    const listing = await put(more.who ?? giver, row);
    return { listing, offer: (await enter(listing, more).expect(201)).body.id as string };
  };
  const want = (listing: string, offerId: string, who = taker) => post(`network/${listing}/interested`, who, { offerId, ticks: TICKS });
  const list = async (who = taker, more = '') => (await get(`network?q=${encodeURIComponent(cityName)}${more}`, who).expect(200)).body as { total: number; items: { property: { id: string }; from: string; mine: boolean; taken: number; access: string; agreement: { id: string; active: boolean } | null }[] };
  const one = async (id: string, who: Person) => (await get(`agreements/${id}`, who).expect(200)).body;
  const lent = async (who: Person) => (await get('agreements/properties', who).expect(200)).body;
  const as = (who: Person, role: Role = 'BROKER') => ({ kind: 'member', userId: who.id, role, market: true }) as DbActor;

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: await storage.start(), S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'test-only' });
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
    await db.query('UPDATE listings SET deleted_at = now() WHERE city_id = $1 AND deleted_at IS NULL', [city]);
    [giver, taker, third] = [await make('Giver Estate'), await make('Taker Homes'), await make('Third Realty')];
  });
  afterAll(async () => {
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE role = 'BROKER' AND city = $1`, [cityName]);
    await db.query('DELETE FROM agreements WHERE listing_id IN (SELECT id FROM listings WHERE city_id = $1)', [city]);
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = $1', [city]);
    await db.end();
    await app.close();
    await storage.stop();
  });

  it('a broker puts his own Live property in with fixed terms; every active broker finds it, without address, owner and number', async () => {
    const { listing, offer } = await inside({ access: 'ASK' });
    const { total, items } = await list();
    expect(total).toBe(1);
    expect(items[0]).toMatchObject({ id: offer, from: 'Giver Estate', mine: false, access: 'ASK', taken: 0, agreement: null, terms: TERMS, property: { id: listing, price: 4_500_000, bhk: 3 } });
    const page = (await get(`network/${listing}`, taker).expect(200)).body;
    expect(page).toEqual(items[0]);
    expect(JSON.stringify([items, page])).not.toMatch(new RegExp(`${NEVER.source}|${giver.id}|${phones.get(giver.id)}`, 'i'));
    expect((await list(giver)).items[0]).toMatchObject({ mine: true });
    expect((await get('network/mine', giver).expect(200)).body).toMatchObject({ total: 1, items: [{ asks: 0, taken: 0, listing: { id: listing, status: 'LIVE' } }] });
    expect((await get('network/mine', taker).expect(200)).body.total).toBe(0);
    // On rent and for sale, newest offer first, page after page.
    const rent = await inside({ who: third }, { purpose: 'RENT', price: 12_000 });
    expect((await list()).items.map((i) => i.property.id)).toEqual([rent.listing, listing]);
    expect((await list(taker, '&purpose=RENT')).items.map((i) => i.property.id)).toEqual([rent.listing]);
    const first = (await get(`network?q=${encodeURIComponent(cityName)}&limit=10`, taker).expect(200)).body;
    expect(first.items).toHaveLength(2);
    // Twice, not his own, not sent yet, or words with a number: refused.
    expect((await enter(listing).expect(409)).body.code).toBe('NETWORK_CHANGED');
    await enter(listing, { who: taker }).expect(404);
    expect((await enter(await put(giver, { status: 'DRAFT', approved_at: null, live_until: null, confirmed_at: null })).expect(409)).body.code).toBe('LISTING_CHANGED');
    const free = await put();
    for (const bad of [{ fee: 0 }, { fee: 101 }, { exclusive: true }, { days: 45 }, { words: 'Call 98250 12345' }]) await enter(free, { terms: { ...TERMS, ...bad } }).expect(400);
    await enter(free, { access: 'ALL' }).expect(400);
  });

  it('nobody but brokers: no customer, builder or staff member, not logged out, and nothing of it on the website', async () => {
    const { listing, offer } = await inside({ website: false });
    for (const role of ['CUSTOMER', 'BUILDER', 'STAFF', 'SUPER_ADMIN'] as const) {
      const who = role === 'SUPER_ADMIN' ? admin : await make('Somebody Else', role);
      for (const path of ['network', 'network/glimpse', 'network/mine', `network/${listing}`]) await get(path, who).expect(403);
      await want(listing, offer, who).expect(403);
    }
    await request(app.getHttpServer()).get('/api/v1/network').expect(401);
    // Only in the network: no page, not in the search, not for the enquiry of a customer.
    const buyer = await make('Buyer Shah', 'CUSTOMER');
    const found = async () => (await get(`properties?purpose=SELL&q=${encodeURIComponent(cityName)}`, buyer).expect(200)).body.items.map((l: { id: string }) => l.id);
    expect(await found()).toEqual([]);
    await get(`properties/${listing}`, buyer).expect(404);
    await request(app.getHttpServer()).get(`/api/v1/site/properties/${listing}`).expect(404);
    expect((await list()).total).toBe(1);
    // The database says the same, also of rows that are asked for by name.
    const rows = (who: Person, role: Role) => app.get(DatabaseService).run(as(who, role), (tx) => tx.listing.findMany({ where: { id: listing }, select: { id: true } }));
    expect(await rows(buyer, 'CUSTOMER')).toEqual([]);
    expect(await rows(taker, 'BROKER')).toHaveLength(1);
    expect(await app.get(DatabaseService).run(as(buyer, 'CUSTOMER'), (tx) => tx.networkOffer.count())).toBe(0);
    // One tap and it is on the website too, and off again; what Aangan approved stays approved.
    await post(`my-listings/${listing}/website`, giver, { on: true }).expect(204);
    expect(await found()).toEqual([listing]);
    await get(`properties/${listing}`, buyer).expect(200);
    expect((await get(`my-listings/${listing}/doors`, giver).expect(200)).body).toMatchObject({ website: true, offer: { id: offer } });
    await post(`my-listings/${listing}/website`, taker, { on: false }).expect(404);
    await post(`my-listings/${listing}/website`, giver, { on: false }).expect(204);
    expect(await found()).toEqual([]);
    expect((await get(`my-listings/${listing}`, giver).expect(200)).body).toMatchObject({ status: 'LIVE', offWebsite: true });
  });

  it('a demo sees a number and a few without a name; the server leaves the rest out (V3-11)', async () => {
    const demo = await make('Demo Dalal', 'BROKER', 'DEMO');
    const { listing, offer } = await inside();
    for (let i = 0; i < NETWORK_GLIMPSE + 1; i++) await inside({ who: third });
    const seen = (await get('network/glimpse', demo).expect(200)).body;
    const { rows } = await db.query('SELECT count(*)::int AS n FROM network_offers o JOIN listings l ON l.id = o.listing_id WHERE o.ended_at IS NULL AND l.deleted_at IS NULL AND NOT l.is_test');
    expect(seen.total).toBe(rows[0].n);
    expect(seen.items).toHaveLength(NETWORK_GLIMPSE);
    expect(Object.keys(seen)).toEqual(['total', 'items']);
    expect(JSON.stringify(seen)).not.toMatch(new RegExp(`${NEVER.source}|Giver|Third|"terms"|"fee"|${third.id}`, 'i'));
    for (const path of ['network', `network/${listing}`]) expect((await get(path, demo).expect(403)).body.code).toBe('NETWORK_DEMO');
    expect((await want(listing, offer, demo).expect(403)).body.code).toBe('NETWORK_DEMO');
    // He may put his own in, as every other work of his demo.
    await inside({ who: demo });
    // And the database takes no agreement of a demo, whatever the server said.
    const now = new Date();
    await expect(app.get(DatabaseService).run(as(demo), (tx) => tx.agreement.create({ data: { kind: 'NETWORK', listingId: listing, offerId: offer, fromId: giver.id, toId: demo.id, turnId: giver.id, answerBy: new Date(now.getTime() + DAY) } }))).rejects.toThrow();
  });

  it('"Interested" with a yes of its broker: nothing is shared before; then the property without address and owner, and his number', async () => {
    const { listing, offer } = await inside({ access: 'ASK' });
    const told: string[] = [];
    const stop = app.get(LiveEvents).bus.subscribe(giver.id, (e) => told.push(e));
    const { id, active } = (await want(listing, offer).expect(201)).body;
    stop();
    expect([told, active]).toEqual([['agreements'], false]);
    expect(await one(id, taker)).toMatchObject({ kind: 'NETWORK', state: 'PENDING', turn: 'OTHER', mine: false, other: 'Giver Estate', terms: TERMS, phone: null, open: null, lent: null });
    expect((await list()).items[0]).toMatchObject({ agreement: { id, active: false }, taken: 0 });
    expect(await lent(taker)).toMatchObject({ total: 0 });
    expect((await want(listing, offer).expect(409)).body.code).toBe('AGREEMENT_OPEN');
    // The one who asked cannot say yes for the other one, and nobody bargains (V3-9).
    await post(`agreements/${id}/accept`, taker, { no: 1, ticks: TICKS }).expect(409);
    for (const who of [giver, taker]) await post(`agreements/${id}/counter`, who, { no: 1, terms: { ...TERMS, fee: 60 }, ticks: TICKS }).expect(409);
    expect(await one(id, giver)).toMatchObject({ kind: 'NETWORK', turn: 'ME', mine: true, other: 'Taker Homes', phone: null, listingId: listing });
    expect((await get('network/mine', giver).expect(200)).body.items[0].asks).toBe(1);
    expect((await get(`my-listings/${listing}/brokers`, giver).expect(200)).body.items).toMatchObject([{ id, asks: true }]);
    await post(`agreements/${id}/accept`, giver, { no: 1, ticks: TICKS }).expect(200);
    const has = await one(id, taker);
    expect(has).toMatchObject({ state: 'ACTIVE', phone: phones.get(giver.id), lent: { id: listing, by: 'BROKER', files: [{ kind: 'PHOTO' }] } });
    expect(JSON.stringify([has, await lent(taker)])).not.toMatch(NEVER);
    expect(await lent(taker)).toMatchObject({ total: 1, items: [{ kind: 'NETWORK', from: 'Giver Estate' }] });
    expect((await list()).items[0]).toMatchObject({ agreement: { id, active: true }, taken: 1 });
    expect((await list(third)).items[0]).toMatchObject({ agreement: null, taken: 1 });
    // He can sell it: it stands in his own book.
    await post('broker/deals', taker, { place: null, note: null, feeKind: null, fee: null, customerId: null, amount: null, kind: 'BUY', name: 'Buyer', listingId: listing }).expect(200);
    // Ended = gone at once, and next time its broker has to say yes himself.
    await post(`agreements/${id}/end`, giver, { reason: 'I show it myself.' }).expect(204);
    expect(await one(id, taker)).toMatchObject({ state: 'ENDED', phone: null, lent: null });
    expect(await lent(taker)).toMatchObject({ total: 0 });
    await post(`my-listings/${listing}/network/access`, giver, { access: 'OPEN' }).expect(204);
    expect((await list()).items[0]).toMatchObject({ access: 'ASK', agreement: null });
    expect((await list(third)).items[0]).toMatchObject({ access: 'OPEN' });
    expect((await want(listing, offer).expect(201)).body.active).toBe(false);
    expect((await want(listing, offer, third).expect(201)).body.active).toBe(true);
  });

  it('open for all: shared at once, and the yes that was given beforehand stands in the record', async () => {
    const { listing, offer } = await inside({ access: 'OPEN' });
    const { id, active } = (await want(listing, offer).expect(201)).body;
    expect(active).toBe(true);
    const mine = await one(id, taker);
    expect(mine).toMatchObject({ state: 'ACTIVE', phone: phones.get(giver.id), lent: { id: listing } });
    expect(mine.acts.map((a: { what: string; mine: boolean | null }) => [a.what, a.mine])).toEqual([['SENT', true], ['ACCEPTED', null]]);
    const { rows } = await db.query('SELECT o.terms_at = e.terms_at AND o.money_at = e.money_at AND o.line = e.line AS same FROM agreement_events e JOIN agreements a ON a.id = e.agreement_id JOIN network_offers o ON o.id = a.offer_id WHERE a.id = $1 AND e.by_id IS NULL', [id]);
    expect(rows).toEqual([{ same: true }]);
    const record = (await get(`admin/agreements/${id}`, admin).expect(200)).body;
    expect(record).toMatchObject({ kind: 'NETWORK' });
    // His own one, one that he has already by name, and one with old terms on the screen.
    expect((await want(listing, offer, giver).expect(409)).body.code).toBe('NETWORK_CHANGED');
    expect((await want(listing, randomUUID(), third).expect(409)).body.code).toBe('NETWORK_CHANGED');
    // The database itself: no yes of its broker where he wants to be asked, and no other terms.
    const asked = await inside({ access: 'ASK' });
    const now = new Date();
    const force = (o: { listing: string; offer: string }, fee: number) =>
      app.get(DatabaseService).run(as(third), async (tx) => {
        const a = await tx.agreement.create({ data: { kind: 'NETWORK', listingId: o.listing, offerId: o.offer, fromId: giver.id, toId: third.id, turnId: giver.id, answerBy: new Date(now.getTime() + DAY) } });
        await tx.agreementVersion.create({ data: { agreementId: a.id, no: 1, byId: third.id, feeKind: 'PERCENT', fee, days: 90, words: TERMS.words, exclusive: false, property: {} } });
        const ticks = { termsAt: now, moneyAt: now, line: 'x' };
        await tx.agreementEvent.create({ data: { agreementId: a.id, no: 1, byId: null, what: 'ACCEPTED', at: now, ...ticks } });
        await tx.agreement.update({ where: { id: a.id }, data: { status: 'ACTIVE', agreedNo: 1, acceptedAt: now, validUntil: new Date(now.getTime() + DAY), turnId: null, answerBy: null } });
      });
    await expect(force(asked, 50)).rejects.toThrow(/both have to accept/);
    await expect(force({ listing, offer }, 90)).rejects.toThrow(/not the terms/);
    await force({ listing, offer }, 50);
  });

  it('at most five: two brokers at the same second for the last place, only one gets it', async () => {
    const { listing, offer } = await inside({ access: 'FIVE' });
    for (let i = 0; i < 4; i++) expect((await want(listing, offer, await make(`Early Broker ${'ABCD'[i]}`)).expect(201)).body.active).toBe(true);
    const both = await Promise.all([want(listing, offer, taker), want(listing, offer, third)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(both.find((r) => r.status === 409)?.body.code).toBe('NETWORK_FULL');
    expect((await list()).items[0]).toMatchObject({ taken: 5 });
    // The database alone, without the server's own queue.
    const late = [await make('Late Broker A'), await make('Late Broker B')];
    const { rows } = await db.query('SELECT id FROM agreements WHERE offer_id = $1 LIMIT 1', [offer]);
    await post(`agreements/${rows[0].id}/end`, giver, { reason: 'Another plan.' }).expect(204);
    const now = new Date();
    const straight = (who: Person) =>
      app.get(DatabaseService).run(as(who), async (tx) => {
        const a = await tx.agreement.create({ data: { kind: 'NETWORK', listingId: listing, offerId: offer, fromId: giver.id, toId: who.id, turnId: giver.id, answerBy: new Date(now.getTime() + DAY) } });
        await tx.agreementVersion.create({ data: { agreementId: a.id, no: 1, byId: who.id, feeKind: 'PERCENT', fee: 50, days: 90, words: TERMS.words, exclusive: false, property: {} } });
        await tx.agreementEvent.create({ data: { agreementId: a.id, no: 1, byId: null, what: 'ACCEPTED', at: now, termsAt: now, moneyAt: now, line: 'x' } });
        await tx.agreement.update({ where: { id: a.id }, data: { status: 'ACTIVE', agreedNo: 1, acceptedAt: now, validUntil: new Date(now.getTime() + DAY), turnId: null, answerBy: null } });
      });
    const done = await Promise.allSettled(late.map(straight));
    expect(done.map((d) => d.status).sort()).toEqual(['fulfilled', 'rejected']);
  });

  it('out of the network: who asked hears it, who has it keeps it; removed or given to another owner = all is over', async () => {
    const { listing, offer } = await inside({ access: 'OPEN' });
    const has = (await want(listing, offer).expect(201)).body.id;
    await post(`my-listings/${listing}/network/access`, giver, { access: 'ASK' }).expect(204);
    const asks = (await want(listing, offer, third).expect(201)).body.id;
    await post(`my-listings/${listing}/network/out`, taker).expect(409);
    await post(`my-listings/${listing}/network/out`, giver).expect(204);
    expect(await one(asks, third)).toMatchObject({ state: 'WITHDRAWN' });
    expect(await one(has, taker)).toMatchObject({ state: 'ACTIVE', lent: { id: listing } });
    expect((await list()).total).toBe(0);
    await get(`network/${listing}`, third).expect(404);
    // In again, with other terms: a new offer; the old one on a screen counts no more. Who has it still does.
    const again = (await enter(listing, { terms: { ...TERMS, fee: 30 } }).expect(201)).body.id;
    expect((await want(listing, offer, third).expect(409)).body.code).toBe('NETWORK_CHANGED');
    expect((await list()).items[0]).toMatchObject({ id: again, agreement: { id: has, active: true } });
    await expect(db.query('UPDATE network_offers SET fee = 10 WHERE id = $1', [again])).rejects.toThrow(/terms in the network stay/);
    await expect(db.query('UPDATE network_offers SET ended_at = NULL WHERE id = $1', [offer])).rejects.toThrow(/terms in the network stay/);
    // Another owner, a customer: out, and on the website.
    await post(`my-listings/${listing}/website`, giver, { on: false }).expect(204);
    const buyer = await make('New Owner', 'CUSTOMER');
    await db.query('UPDATE listings SET owner_id = $2 WHERE id = $1', [listing, buyer.id]);
    expect((await db.query('SELECT off_website FROM listings WHERE id = $1', [listing])).rows).toEqual([{ off_website: false }]);
    expect((await list()).total).toBe(0);
    const gone = await inside();
    const his = (await want(gone.listing, gone.offer).expect(201)).body.id;
    await post(`my-listings/${gone.listing}/remove`, giver).expect((r) => expect(r.status).toBeLessThan(300));
    expect(await one(his, taker)).toMatchObject({ state: 'ENDED', lent: null });
    expect((await list()).total).toBe(0);
  });

  it('two accounts of one broker made one: his property stays in the network', async () => {
    const { listing } = await inside();
    await db.query(`UPDATE users SET status = 'CLOSED', merged_into_id = $2 WHERE id = $1`, [giver.id, third.id]);
    await db.query('UPDATE listings SET owner_id = $2 WHERE id = $1', [listing, third.id]);
    expect((await list()).items[0]).toMatchObject({ from: 'Third Realty', property: { id: listing } });
  });

  it('one tap from the private diary: a draft with all that stands there and its photos; the diary and its note stay private', async () => {
    const said = { purpose: 'SELL', typeId: TYPE, place: 'Zanzarda Road', address: 'B-402, Shanti Flats', price: 4_500_000, size: 1000, unit: 'SQFT', bhk: 3, note: 'Wants to sell fast', contactId: null, owner: OWNER };
    const { id } = (await post('broker/diary/property', giver, said).expect(200)).body;
    const photo = await sharp({ create: { width: 900, height: 700, channels: 3, background: '#668' } }).jpeg().toBuffer();
    await request(app.getHttpServer()).post(`/api/v1/broker/diary/property/${id}/photos`).set('Idempotency-Key', randomUUID()).set('Cookie', giver.cookies[0] ?? '').set('Content-Type', 'application/octet-stream').send(photo).expect((r) => expect(r.status).toBeLessThan(300));
    expect((await get(`broker/diary/property/${id}`, giver).expect(200)).body.listing).toBeNull();
    await post(`broker/diary/property/${id}/put-up`, taker, { door: 'WEBSITE' }).expect(404);
    await post(`broker/diary/property/${id}/put-up`, giver, { door: 'ALL' }).expect(400);
    const two = await Promise.all([post(`broker/diary/property/${id}/put-up`, giver, { door: 'NETWORK' }), post(`broker/diary/property/${id}/put-up`, giver, { door: 'NETWORK' })]);
    expect(two.map((r) => r.status)).toEqual([200, 200]);
    expect(two[0]?.body).toEqual(two[1]?.body);
    const made = two[0]?.body.id as string;
    const draft = (await get(`my-listings/${made}`, giver).expect(200)).body;
    expect(draft).toMatchObject({ status: 'DRAFT', step: 'place', offWebsite: true, price: 4_500_000, size: 1000, unit: 'SQFT', bhk: 3, areaText: 'Zanzarda Road', address: said.address, whose: 'OWNER', ownerName: OWNER.name, ownerPhone: OWNER.phone, files: [{ kind: 'PHOTO' }] });
    expect(JSON.stringify(draft)).not.toContain('sell fast');
    expect((await get(`broker/diary/property/${id}`, giver).expect(200)).body).toMatchObject({ note: said.note, listing: { id: made, status: 'DRAFT' } });
    expect((await get('my-listings', giver).expect(200)).body.total).toBe(1);
    // Taken away there: it can be put up once more, now for the website.
    await post(`my-listings/${made}/remove`, giver).expect((r) => expect(r.status).toBeLessThan(300));
    const next = (await post(`broker/diary/property/${id}/put-up`, giver, { door: 'WEBSITE' }).expect(200)).body.id;
    expect(next).not.toBe(made);
    expect((await get(`my-listings/${next}`, giver).expect(200)).body.offWebsite).toBe(false);
  });

  it('always the same number of questions, however long the page is', async () => {
    const count = async (path: string) => {
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      await get(path, taker).expect(200);
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    const path = `network?q=${encodeURIComponent(cityName)}`;
    await inside();
    await count(path);
    const few = await count(path);
    for (let i = 0; i < 6; i++) await inside({ who: i % 2 ? third : giver });
    expect(await count(path)).toBe(few);
  });
});
