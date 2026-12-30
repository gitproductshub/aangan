import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const TICKS = { terms: 5, money: 3, lang: 'en' };
const TERMS = { feeKind: 'PERCENT', fee: 50, days: 90, exclusive: false, words: null };
const FLAT = '01992000-0000-7000-8000-000000000101';
const CITY = '01992000-0000-7000-8000-000000000301';

// "Aangan's own properties" (V4 point 9; Phase 10.9): Super Admin works as the account of Aangan. Nobody else can.
/** A name of this run alone: the database can have older ones. */
const TAKER = `Own Taker ${randomUUID().slice(0, 6)}`;

describe('Aangan’s own properties (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let broker: Person;
  let buyer: Person;
  let own: string;
  let house: string;
  const storage = new FakeStorage();

  const get = (path: string, cookie: string) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', cookie);
  const post = (path: string, cookie: string, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', cookie).set('Idempotency-Key', randomUUID()).send(body);
  const of = (who: Person) => who.cookies[0] ?? '';
  const make = async (role: string, name: string) => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = `96${String(randomInt(100_000_000)).padStart(8, '0')}`;
    if (role !== 'SUPER_ADMIN') await db.query(`UPDATE users SET city = 'Junagadh', phone_encrypted = $2, phone_hash = $3 WHERE id = $1`, [who.id, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', `${phone}${who.id}`)]);
    return who;
  };
  const open = async (who = admin) => {
    const res = await post('admin/own/open', of(who)).expect(204);
    return `${of(who)}; ${String((res.headers['set-cookie'] as unknown as string[])[0]).split(';')[0]}`;
  };
  /** Written like by anybody: the first tap, the answers. It stands in "Saved" then. */
  const save = async (more: object = {}, kind: object = {}) => {
    const { id } = (await post('my-listings', own, { purpose: 'SELL', typeId: FLAT, ...kind }).expect(200)).body as { id: string };
    await post(`my-listings/${id}/save`, own, { cityId: CITY, areaText: 'Zanzarda Road', size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, floor: 2, floors: 4, possession: 'READY', ...more }).expect(204);
    return id;
  };
  const tab = async (name: string) => ((await get(`own?tab=${name}&limit=50`, own).expect(200)).body.items as { id: string }[]).map((l) => l.id);
  const line = async (name: string, id: string) => (await get(`own?tab=${name}&limit=50`, own).expect(200)).body.items.find((l: { id: string }) => l.id === id);
  const state = async (id: string) => (await db.query('SELECT status, off_website FROM listings WHERE id = $1', [id])).rows[0];
  const refused = (sql: string, values: unknown[]) => expect(db.query(sql, values)).rejects.toThrow();

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: await storage.start(), S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'test-only' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    vi.spyOn(app.get(CaptchaService), 'verify').mockResolvedValue({ human: true, reasons: [] });
    admin = await make('SUPER_ADMIN', 'Own Opener');
    broker = await make('BROKER', TAKER);
    buyer = await make('CUSTOMER', 'Own Buyer');
    house = (await db.query('SELECT id FROM users WHERE is_house')).rows[0].id;
    own = await open();
  });
  afterAll(async () => {
    await app.close();
    await db.end();
    await storage.stop();
  });

  it('is opened only by Super Admin with his code, and works without the switch of the test panels', async () => {
    expect((await get('auth/session', own).expect(200)).body.member).toMatchObject({ house: true, role: 'BROKER', fullName: 'Aangan', email: '' });
    expect((await get('auth/session', own).expect(200)).body.member.test).toBeUndefined();
    const late = await make('SUPER_ADMIN', 'Own Late');
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '6 minutes' WHERE id = $1`, [late.sessionIds[0]]);
    expect((await post('admin/own/open', of(late)).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    const staff = await make('STAFF', 'Own Staff');
    for (const who of [broker, buyer, staff]) for (const path of ['admin/own', 'own?tab=saved&limit=20', 'own/numbers']) await get(path, of(who)).expect(403);
    for (const who of [broker, buyer, staff]) await post('admin/own/open', of(who)).expect(403);
    for (const path of ['publish', 'unpublish']) await post(`own/${path}`, of(broker), { ids: [randomUUID()] }).expect(403);
    // Super Admin's own panel is not open while he works as Aangan, and a test account is no way in.
    await get('admin/members?limit=20', own).expect(403);
    await post('admin/own/open', own).expect(403);
    // The numbers stand on his own page without opening anything.
    expect(Object.keys((await get('admin/own', of(admin)).expect(200)).body).sort()).toEqual(['agreements', 'broker', 'enquiries', 'network', 'over', 'saved', 'sold', 'website']);
    // Kept in the change log.
    expect((await db.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'house.open' AND actor_user_id = $1`, [admin.id])).rows[0].n).toBe(1);
  });

  it('has no other way in, is in no list, and nobody changes it', async () => {
    // No session of its own, no second one, no other name, role or state, no email that gets a code: also not past the program.
    await refused(`INSERT INTO sessions (id, user_id, token_hash, device_id, expires_at, last_seen_at) SELECT gen_random_uuid(), $1, 'x', device_id, now() + interval '1 day', now() FROM sessions LIMIT 1`, [house]);
    await refused(`INSERT INTO users (id, role, status, full_name, email, email_normalized, is_house, updated_at) VALUES (gen_random_uuid(), 'BROKER', 'ACTIVE', 'Two', 'two@house.aangan.invalid', 'two@house.aangan.invalid', true, now())`, []);
    await refused(`UPDATE users SET is_house = true WHERE id = $1`, [broker.id]);
    await refused(`UPDATE users SET email = 'somebody@example.com' WHERE id = $1`, [house]);
    await refused(`UPDATE users SET status = 'CLOSED' WHERE id = $1`, [house]);
    await db.query('BEGIN');
    await db.query('SET LOCAL ROLE aangan_app');
    await db.query(`SELECT set_config('app.system', 'on', true)`);
    await refused(`UPDATE users SET full_name = 'Other' WHERE id = $1`, [house]);
    await refused(`UPDATE users SET email = 'x@house.aangan.invalid', full_name = 'Other' WHERE id = $1`, [house]);
    await db.query('ROLLBACK');
    // Not a member: no page, no list, nobody looks as it, no number in the lists.
    for (const path of [`admin/members/${house}`]) await get(path, of(admin)).expect(404);
    expect(JSON.stringify((await get('admin/members?limit=20&q=house.aangan', of(admin)).expect(200)).body.items)).toBe('[]');
    await post(`care/members/${house}/look`, of(admin), { reason: 'Try to look at it' }).expect((res) => expect([403, 404]).toContain(res.status));
    // What belongs to a person is not there: no account page, no diary, no plan.
    await post('account/two-factor/start', own).expect((res) => expect(res.status).toBeGreaterThanOrEqual(400));
    for (const path of ['broker/customers?limit=20', 'network?limit=20']) await get(path, own).expect((res) => expect([403, 409, 423]).toContain(res.status));
  });

  it('keeps any number in "Saved", which only Aangan sees, and publishes several at once', async () => {
    const [one, two, half] = [await save(), await save({ price: 5_000_000 }), await save({ price: null })];
    expect(await tab('saved')).toEqual(expect.arrayContaining([one, two, half]));
    await get(`properties/${one}`, of(buyer)).expect(404);
    expect((await post('own/publish', own, { ids: [one, two, half] }).expect(200)).body).toEqual({ done: 2, left: [{ id: half, why: 'NOT_COMPLETE' }] });
    expect(await tab('website')).toEqual(expect.arrayContaining([one, two]));
    expect(await tab('saved')).toEqual(expect.not.arrayContaining([one, two]));
    // Up at once, for 60 days, and "listed by Aangan".
    const seen = (await get(`properties/${one}`, of(buyer)).expect(200)).body;
    expect(JSON.stringify(seen)).toContain('SUPER_ADMIN');
    expect(JSON.stringify(seen)).not.toContain('house.aangan');
    expect((await db.query(`SELECT live_until > now() + interval '59 days' AS ok FROM listings WHERE id = $1`, [one])).rows[0].ok).toBe(true);
    // A second time there is nothing to do; somebody else's is "not there", for all of them.
    expect((await post('own/publish', own, { ids: [one] }).expect(200)).body).toEqual({ done: 0, left: [{ id: one, why: 'NOT_NOW' }] });
    await post('own/publish', own, { ids: [two, randomUUID()] }).expect(404);
    await post('own/publish', own, { ids: [] }).expect(400);
    // More than a member may send on one day, and more drafts than a member may have.
    await db.query(`INSERT INTO listings (id, owner_id, purpose, status, updated_at) SELECT gen_random_uuid(), $1, 'SELL', 'DRAFT', now() FROM generate_series(1, 30)`, [house]);
    const more = await save();
    expect((await post(`my-listings/${more}/send`, own).expect(200)).body.status).toBe('LIVE');
    await db.query(`DELETE FROM listings WHERE owner_id = $1 AND type_id IS NULL`, [house]);
  });

  it('gives it to all brokers or to one, with an agreement for each, and "Unpublish" takes everything back', async () => {
    const [a, b, c] = [await save(), await save(), await save()];
    // The network: not on the website, only for brokers.
    expect((await post('own/network', own, { ids: [a, b], terms: TERMS, access: 'ASK', website: false, ticks: TICKS }).expect(200)).body).toEqual({ done: 2, left: [] });
    expect(await state(a)).toEqual({ status: 'LIVE', off_website: true });
    await get(`properties/${a}`, of(buyer)).expect(404);
    const found = (await get(`network/${a}`, of(broker)).expect(200)).body;
    expect(JSON.stringify(found)).toContain(a);
    const { id: asked } = (await post(`network/${a}/interested`, of(broker), { offerId: found.id, ticks: TICKS }).expect(201)).body;
    expect(await line('network', a)).toMatchObject({ network: true, asked: 1, brokers: 0 });
    expect((await get('own/numbers', own).expect(200)).body.agreements).toBeGreaterThanOrEqual(1);
    await post(`agreements/${asked}/accept`, own, { no: 1, ticks: TICKS }).expect(200);
    expect(await line('broker', a)).toMatchObject({ brokers: 1, asked: 0 });

    // One broker: found by his name, one agreement for each property.
    const { items } = (await get(`brokers?listingId=${c}&q=${encodeURIComponent(TAKER)}`, own).expect(200)).body as { items: { pick: string }[] };
    const pick = items[0]?.pick;
    expect((await post('own/give', own, { ids: [b, c], pick, terms: TERMS, ticks: TICKS }).expect(200)).body).toEqual({ done: 2, left: [] });
    expect(await state(c)).toEqual({ status: 'LIVE', off_website: true });
    const waiting = (await get('agreements?tab=waiting&limit=20', of(broker)).expect(200)).body.items as { id: string }[];
    expect(waiting).toHaveLength(2);
    expect(JSON.stringify((await get(`agreements/${waiting[0]?.id}`, of(broker)).expect(200)).body)).not.toContain('house.aangan');
    // Once more to the same one: nothing.
    expect((await post('own/give', own, { ids: [c], pick, terms: TERMS, ticks: TICKS }).expect(200)).body).toEqual({ done: 0, left: [{ id: c, why: 'NOT_NOW' }] });

    // Back to "Saved": nobody has it any more, and the record of the agreement stays.
    expect((await post('own/unpublish', own, { ids: [a, b, c] }).expect(200)).body).toEqual({ done: 3, left: [] });
    expect(await tab('saved')).toEqual(expect.arrayContaining([a, b, c]));
    await get(`network/${a}`, of(broker)).expect(404);
    expect((await db.query('SELECT status FROM agreements WHERE listing_id = ANY ($1) ORDER BY status', [[a, b, c]])).rows.map((r) => r.status)).toEqual(['ENDED', 'WITHDRAWN', 'WITHDRAWN']);
    expect((await db.query(`SELECT count(*)::int AS n FROM agreement_events WHERE note = 'UNPUBLISHED' AND agreement_id IN (SELECT id FROM agreements WHERE listing_id = ANY ($1))`, [[a, b, c]])).rows[0].n).toBe(3);
    expect((await get(`admin/agreements/${asked}`, of(admin)).expect(200)).body).toBeTruthy();
    // And up again, this time for everybody.
    expect((await post('own/publish', own, { ids: [a] }).expect(200)).body.done).toBe(1);
    expect(await state(a)).toEqual({ status: 'LIVE', off_website: false });
    expect((await line('website', a)).network).toBe(false);
  });

  it('tells Super Admin what comes for Aangan, and an enquiry is answered as Aangan', async () => {
    const id = await save();
    await post('own/publish', own, { ids: [id] }).expect(200);
    const { id: enquiry } = (await post('enquiries', of(buyer), { listingId: id }).expect(200)).body as { id: string };
    const news = (await db.query(`SELECT user_id, kind, link FROM news WHERE link LIKE '%' || $1 || '%' AND user_id IN ($2, $3)`, [enquiry, admin.id, house])).rows;
    expect(news).toEqual([{ user_id: admin.id, kind: 'ENQUIRY.NEW', link: `/app/own?to=/app/enquiries/${enquiry}` }]);
    expect((await get('admin/own', of(admin)).expect(200)).body.enquiries).toBeGreaterThanOrEqual(1);
    expect((await get(`enquiries/${enquiry}`, own).expect(200)).body.name).toBe('Own Buyer');
    // What the buyer sees: Aangan, and no number that is not there.
    expect((await get(`enquiries/${enquiry}`, of(buyer)).expect(200)).body).toMatchObject({ name: 'Aangan', phone: null, broker: false });
  });

  it('ends with "Back to Super Admin", and with his own login', async () => {
    const other = await open();
    await post('auth/test/end', other).expect(204);
    expect((await get('own/numbers', other).expect(409)).body.code).toBe('TEST_OVER');
    const again = await open();
    await post('auth/logout', again).expect(204);
    await get('own/numbers', again).expect(401);
  });
});
