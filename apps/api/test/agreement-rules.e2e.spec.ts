import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AGREEMENT_KINDS } from '@aangan/validation';
import { AANGAN_LINE } from '../src/agreements/aangan-line.js';
import { createApp } from '../src/bootstrap.js';
import { encryptText } from '../src/common/crypto.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const FLAT = '01992000-0000-7000-8000-000000000101';
const DAY = 24 * 3_600_000;
const TICKS = { terms: 5, money: 3, lang: 'en' };
const TERMS = { feeKind: 'PERCENT', fee: 1.5, days: 90, exclusive: false, words: null };
const WHY = 'The lawyer sent new words';
const MINE = { en: 'Aangan keeps the record only, the money is between you two.', hi: 'आंगन सिर्फ रिकॉर्ड रखता है, पैसा आप दोनों के बीच है।', gu: 'આંગણ ફક્ત રેકોર્ડ રાખે છે, પૈસા તમારા બંને વચ્ચે છે.' };

// Super Admin's rules for new agreements (V4-1, V4-5, V4-6; Phase 10.8).
describe('Rules of the agreements (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let owner: Person;
  let broker: Person;
  const city = randomUUID();
  const cityName = `Niyam ${city.slice(0, 6)}`;
  const get = (path: string, who: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const rule = (body: object, who = admin) => post('admin/agreement-rules', who, { reason: WHY, ...body });
  const make = async (name: string, role: string, more: Record<string, unknown> = {}) => {
    const who = await memberWithSessions(db, secret, { role, name });
    await db.query('UPDATE users SET city = $2 WHERE id = $1', [who.id, cityName]);
    for (const [key, value] of Object.entries(more)) await db.query(`UPDATE users SET ${key} = $2 WHERE id = $1`, [who.id, value]);
    return who;
  };
  const put = async (who: Person): Promise<string> => {
    const id = randomUUID();
    await db.query(`INSERT INTO listings (id, owner_id, purpose, status, type_id, city_id, area_text, address_encrypted, size, unit, price, bhk, sent_at, approved_at, live_until, confirmed_at, updated_at)
      VALUES ($1, $2, 'SELL', 'LIVE', $3, $4, 'Zanzarda Road', $5, 1000, 'SQFT', 4500000, 3, now(), now(), now() + interval '50 days', now(), now())`, [id, who.id, FLAT, city, encryptText(secret, 'listing-address', 'A-1')]);
    return id;
  };
  const send = async (listingId = '', who = owner) => {
    const listing = listingId || (await put(who));
    const pick = (await get(`brokers?listingId=${listing}&q=Niyati`, who).expect(200)).body.items[0].pick;
    return post('agreements', who, { listingId: listing, pick, terms: TERMS, ticks: TICKS });
  };
  const one = async (id: string, who: Person) => (await get(`agreements/${id}`, who).expect(200)).body;
  const daysOf = (a: { answerBy: string }) => Math.round((Date.parse(a.answerBy) - Date.now()) / DAY);

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, cityName]);
    [admin, owner, broker] = [await make('Aangan', 'SUPER_ADMIN'), await make('Meena Shah', 'CUSTOMER'), await make('Niyati Realty', 'BROKER')];
  });
  // Everything back as Aangan came.
  beforeEach(async () => {
    await db.query('UPDATE sessions SET two_factor_verified_at = now() WHERE user_id = $1', [admin.id]);
    await rule({ days: 7, line: AANGAN_LINE, off: [] }).expect(204);
  });
  afterAll(async () => {
    await rule({ days: 7, line: AANGAN_LINE, off: [] });
    await db.query(`DELETE FROM platform_settings WHERE key LIKE 'agreement.%'`);
    await db.query('DELETE FROM agreements WHERE listing_id IN (SELECT id FROM listings WHERE city_id = $1)', [city]);
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = $1', [city]);
    await db.end();
    await app.close();
  });

  it('only Super Admin, with a reason and the authenticator code; never an empty line, no strange kind or number', async () => {
    const body = (await get('admin/agreement-rules', admin).expect(200)).body;
    expect(body).toEqual({ days: 7, line: AANGAN_LINE, off: [], defaults: { days: 7, line: AANGAN_LINE, off: [] } });
    const staff = await staffWith(db, secret, ['members.view', 'members.view_as']);
    for (const who of [owner, broker, staff]) {
      await get('admin/agreement-rules', who).expect(403);
      await rule({ days: 3 }, who).expect(403);
    }
    await post('admin/agreement-rules', admin, { days: 3 }).expect(400);
    for (const bad of [{ days: 0 }, { days: 31 }, { days: 2.5 }, { line: { ...MINE, hi: '' } }, { line: { en: MINE.en } }, { line: { ...MINE, gu: 'x'.repeat(401) } }, { off: ['EVERYTHING'] }, { off: ['WORK', 'WORK'] }]) await rule(bad).expect(400);
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '1 hour' WHERE user_id = $1`, [admin.id]);
    expect((await rule({ days: 3 }).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    expect((await get('admin/agreement-rules', admin).expect(200)).body.days).toBe(7);
  });

  it('days to answer: a new one takes the new number, one that was sent keeps its own', async () => {
    const first = (await send()).body.id;
    await rule({ days: 3 }).expect(204);
    const second = (await send()).body.id;
    expect([daysOf(await one(first, owner)), daysOf(await one(second, owner))]).toEqual([7, 3]);
    await post(`agreements/${first}/counter`, broker, { no: 1, terms: { ...TERMS, fee: 2 }, ticks: TICKS }).expect(204);
    expect(daysOf(await one(first, owner))).toBe(3);
    const log = (await get('admin/audit?group=settings&limit=10', admin).expect(200)).body.items[0];
    expect(log).toMatchObject({ action: 'agreement.days.change', reason: WHY, back: true, facts: [{ what: 'answerDays', from: '7', to: '3' }] });
    await post(`admin/audit/${log.id}/back`, admin, { reason: 'Seven was better' }).expect(204);
    expect((await get('admin/agreement-rules', admin).expect(200)).body.days).toBe(7);
  });

  it("Aangan's line: the new words from now on; what both agreed to keeps the words of that day", async () => {
    const old = (await send()).body.id;
    await post(`agreements/${old}/accept`, broker, { no: 1, ticks: TICKS }).expect(200);
    await rule({ line: MINE }).expect(204);
    expect((await get('agreements/line', owner).expect(200)).body).toEqual(MINE);
    const fresh = (await send()).body.id;
    expect((await one(fresh, broker)).line).toEqual(MINE);
    await post(`agreements/${fresh}/accept`, broker, { no: 1, ticks: { ...TICKS, lang: 'gu' } }).expect(200);
    expect((await db.query(`SELECT what, line FROM agreement_events WHERE agreement_id = $1 ORDER BY id`, [fresh])).rows).toEqual([{ what: 'SENT', line: MINE.en }, { what: 'ACCEPTED', line: MINE.gu }]);
    expect([(await one(old, owner)).line, (await one(fresh, owner)).line]).toEqual([AANGAN_LINE, MINE]);
    // Other words again: of the two agreed ones nothing changes, for the members and for Super Admin.
    await rule({ line: { ...MINE, en: `${MINE.en} Really.`, hi: `${MINE.hi} सच।`, gu: `${MINE.gu} ખરેખર.` } }).expect(204);
    expect((await one(fresh, owner)).line).toEqual({ en: MINE.gu, hi: MINE.gu, gu: MINE.gu });
    expect((await get(`admin/agreements/${old}`, admin).expect(200)).body.line).toEqual(AANGAN_LINE);
  });

  it('a kind that is off: no new one, every way of it; what runs or waits goes on; his screens know it', async () => {
    const waits = (await send()).body.id;
    const builder = await make('Shakti Infra', 'BUILDER');
    const id = randomUUID();
    const split = { ...TERMS, fee: 50 };
    const pick = 'v1.a.b.c';
    const ways: Record<(typeof AGREEMENT_KINDS)[number], [string, Person, object][]> = {
      OWNER_BROKER: [['agreements', owner, { listingId: id, pick, terms: TERMS, ticks: TICKS }]],
      BROKER_BROKER: [['agreements', broker, { listingId: id, pick, terms: split, ticks: TICKS }]],
      NETWORK: [[`my-listings/${id}/network`, broker, { terms: split, access: 'ASK', website: true, ticks: TICKS }], [`network/${id}/interested`, broker, { offerId: id, ticks: TICKS }]],
      NEED: [['broker/needs', broker, { customerId: id, pick, terms: split, ticks: TICKS }]],
      PROJECT: [[`builder/projects/${id}/brokers`, builder, { unitIds: null, pick, terms: TERMS, ticks: TICKS }], [`builder/projects/${id}/open`, builder, { unitIds: null, terms: TERMS, ticks: TICKS }], [`network/projects/${id}/interested`, broker, { offerId: id, ticks: TICKS }]],
      WORK: [[`builder/projects/${id}/vendors`, builder, { pick, terms: { ...TERMS, feeKind: 'AMOUNT', fee: 20_000, words: 'Paint the wall' }, ticks: TICKS }]],
      FOR_OWNER: [['helping', owner, {}], [`my-listings/${id}/to-owner`, broker, { ticks: TICKS }]],
    };
    for (const kind of AGREEMENT_KINDS) {
      await rule({ off: [kind] }).expect(204);
      expect((await get('auth/session', owner).expect(200)).body.member.noNew).toEqual([kind]);
      for (const [path, who, body] of ways[kind]) {
        const res = await post(path, who, body);
        expect([kind, path, res.status, res.body.code]).toEqual([kind, path, 409, 'AGREEMENT_OFF']);
      }
      // Every other kind goes on as before.
      for (const other of AGREEMENT_KINDS.filter((k) => k !== kind)) for (const [path, who, body] of ways[other]) if (path !== 'helping') expect((await post(path, who, body)).body.code, `${other} while ${kind} is off`).not.toBe('AGREEMENT_OFF');
    }
    await rule({ off: ['OWNER_BROKER'] }).expect(204);
    await post(`agreements/${waits}/counter`, broker, { no: 1, terms: { ...TERMS, fee: 2 }, ticks: TICKS }).expect(204);
    await post(`agreements/${waits}/accept`, owner, { no: 2, ticks: TICKS }).expect(200);
    expect((await one(waits, broker)).state).toBe('ACTIVE');
    await rule({ off: [] }).expect(204);
    expect((await get('auth/session', owner).expect(200)).body.member).not.toHaveProperty('noNew');
    expect((await send()).status).toBe(201);
  });
});
