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

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const INTERIOR = '01992000-0000-7000-8000-000000000203';
const NEED = 'Kitchen of 90 sq ft, near the bus stand.';

// A customer asks a vendor; Call, WhatsApp and the map (P6, V4-7, V5-24; Phase 8.3).
describe('Enquiries of a vendor (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let vendor: Person;
  let customer: Person;
  let shop: string;
  let n = 0;

  const get = (path: string, who: Person | null) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (role: string, name: string, status = 'ACTIVE') => {
    const person = await memberWithSessions(db, secret, { role, name, status });
    const phone = `+9198260${String(++n).padStart(5, '0')}`;
    await db.query('UPDATE users SET phone_encrypted = $2, city = $3 WHERE id = $1', [person.id, encryptText(secret, 'phone', phone), 'Junagadh']);
    return { ...person, phone };
  };
  const SHOP = { name: 'Soni Interiors', address: null, opensAt: null, closesAt: null, closedDays: [], categoryIds: [INTERIOR], areaIds: [] };
  const open = async (who: Person, more: object = {}): Promise<string> => {
    await post('vendor/shop', who, { ...SHOP, ...more }).expect(204);
    return (await get('vendor/shop', who).expect(200)).body.publicId;
  };
  const ask = async (who = customer, words: string | null = NEED, shopId = shop) => (await post('enquiries', who, { shopId, ...(words && { words }) }).expect(200)).body;
  const list = async (who: Person, query = 'side=in') => (await get(`enquiries?${query}`, who).expect(200)).body as { items: { id: string; words: string | null; name: string }[]; total: number };
  const as = (who: Person, role: 'CUSTOMER' | 'VENDOR' | 'STAFF'): DbActor => ({ kind: 'member', userId: who.id, role });

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    vi.spyOn(app.get(CaptchaService), 'verify').mockResolvedValue({ human: true, reasons: [] });
  });
  beforeEach(async () => {
    [vendor, customer] = [await make('VENDOR', 'Ramesh Soni'), await make('CUSTOMER', 'Kiran Joshi')];
    shop = await open(vendor);
  });
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('the customer gets the number of the shop, the vendor name, number and words of the customer', async () => {
    const tell = vi.spyOn(app.get(LiveEvents), 'tell');
    expect((await get(`enquiries/of-shop/${shop}`, customer).expect(200)).body).toEqual({ id: null });
    const made = await ask();
    expect(made).toMatchObject({ side: 'out', name: 'Soni Interiors', phone: (vendor as Person & { phone: string }).phone, toShop: true, words: NEED, property: null, project: null, contact: null, status: null, note: null, visit: null });
    expect(made.shop).toMatchObject({ id: shop, name: 'Soni Interiors', city: 'Junagadh', categories: [{ en: expect.any(String) }] });
    expect(JSON.stringify(made)).not.toContain('Ramesh');
    expect(tell).toHaveBeenCalledWith(vendor.id, 'enquiries');
    expect((await get('enquiries/numbers', vendor).expect(200)).body).toMatchObject({ in: 1, out: 0 });
    const { items, total } = await list(vendor);
    expect([total, items[0]]).toEqual([1, expect.objectContaining({ id: made.id, name: 'Kiran Joshi', words: NEED, fresh: true, status: 'NEW' })]);
    expect(JSON.stringify(items)).not.toContain('+91');
    expect((await get(`enquiries/${made.id}`, vendor).expect(200)).body).toMatchObject({ side: 'in', name: 'Kiran Joshi', phone: (customer as Person & { phone: string }).phone, words: NEED });
    expect((await get(`enquiries/of-shop/${shop}`, customer).expect(200)).body).toEqual({ id: made.id });
  });

  it('asked again it is the same one, also when two taps come at once; words are not needed', async () => {
    const [a, b] = await Promise.all([ask(customer, null), ask(customer, null)]);
    expect([a.id === b.id, a.words]).toEqual([true, null]);
    expect((await ask(customer, 'Something else')).words).toBeNull();
    expect((await list(vendor)).total).toBe(1);
  });

  it('nobody else gets it: not another vendor or customer, not a broker, not the staff; also not in the database', async () => {
    const { id } = await ask();
    const [rival, stranger, broker] = [await make('VENDOR', 'Other Vendor'), await make('CUSTOMER', 'Other Customer'), await make('BROKER', 'A Broker')];
    await open(rival, { name: 'Rival Interiors' });
    for (const who of [rival, stranger, broker]) {
      await get(`enquiries/${id}`, who).expect(404);
      expect((await list(who)).total).toBe(0);
      await post(`enquiries/${id}/status`, who, { status: 'CLOSED' }).expect(404);
      await post(`enquiries/${id}/note`, who, { text: 'mine' }).expect(404);
    }
    await get(`enquiries/${id}`, null).expect(401);
    const staff = await make('STAFF', 'Support');
    await get(`enquiries/${id}`, staff).expect(403);
    const database = app.get(DatabaseService);
    const seen = (actor: DbActor) => database.run(actor, async (x) => [await x.enquiry.count({ where: { id } }), (await x.$queryRaw<unknown[]>`SELECT * FROM enquiry_people(${[id]}::uuid[])`).length, (await x.$queryRaw<unknown[]>`SELECT * FROM enquiry_shops(${[id]}::uuid[])`).length]);
    expect(await seen(as(vendor, 'VENDOR'))).toEqual([1, 1, 1]);
    expect(await seen(as(customer, 'CUSTOMER'))).toEqual([1, 1, 1]);
    for (const actor of [as(rival, 'VENDOR'), as(stranger, 'CUSTOMER'), as(staff, 'STAFF')]) expect(await seen(actor)).toEqual([0, 0, 0]);
  });

  it('the database keeps the people and the words, and says to whom it goes', async () => {
    const { id } = await ask();
    const database = app.get(DatabaseService);
    const sealed = await db.query('SELECT words_encrypted FROM enquiries WHERE id = $1', [id]);
    expect(sealed.rows[0].words_encrypted).not.toContain('Kitchen');
    await expect(database.run(as(vendor, 'VENDOR'), (x) => x.enquiry.update({ where: { id }, data: { wordsEncrypted: 'other' } }))).rejects.toThrow();
    const other = await make('CUSTOMER', 'Third');
    await expect(database.run(as(vendor, 'VENDOR'), (x) => x.enquiry.update({ where: { id }, data: { fromId: other.id } }))).rejects.toThrow();
    // Sent in the name of somebody else, or to another person than the vendor of this shop: neither.
    await expect(database.run(as(other, 'CUSTOMER'), (x) => x.enquiry.create({ data: { shopId: shop, fromId: customer.id, toId: vendor.id } }))).rejects.toThrow();
    const made = await database.run(as(other, 'CUSTOMER'), (x) => x.enquiry.create({ data: { shopId: shop, fromId: other.id, toId: customer.id }, select: { toId: true } }));
    expect(made.toId).toBe(vendor.id);
  });

  // Phase 8.9: they need a painter or an interior too.
  it.each(['BROKER', 'BUILDER', 'DEVELOPER'])('a %s asks the same way, has it among what he asked, and gives stars', async (role) => {
    const who = await make(role, 'Bhavesh Mehta');
    expect((await get(`enquiries/of-shop/${shop}`, who).expect(200)).body).toEqual({ id: null });
    expect((await get('enquiries/numbers', who).expect(200)).body).toMatchObject({ in: 0, out: 0, shops: 0 });
    const made = await ask(who);
    expect(made).toMatchObject({ side: 'out', name: 'Soni Interiors', phone: (vendor as Person & { phone: string }).phone, toShop: true, words: NEED });
    expect((await ask(who, 'Again')).id).toBe(made.id);
    expect((await get(`enquiries/of-shop/${shop}`, who).expect(200)).body).toEqual({ id: made.id });
    expect((await get('enquiries/numbers', who).expect(200)).body).toMatchObject({ in: 0, out: 0, shops: 1 });
    expect((await list(who, 'side=out')).items.map((e) => e.id)).toEqual([made.id]);
    expect((await list(who, 'side=in')).total).toBe(0);
    expect((await get(`enquiries/${made.id}`, vendor).expect(200)).body).toMatchObject({ side: 'in', name: 'Bhavesh Mehta', phone: who.phone, words: NEED });
    await post(`enquiries/${made.id}/rating`, who, { stars: 5, points: ['GOOD_WORK'] }).expect(204);
    expect((await get(`enquiries/${made.id}`, who).expect(200)).body.rating).toEqual({ stars: 5, points: ['GOOD_WORK'], words: null, state: null, reason: null });
    // Another one of the same role gets nothing of it, and gives no stars without having asked.
    const other = await make(role, 'Somebody');
    await get(`enquiries/${made.id}`, other).expect(404);
    await post(`enquiries/${made.id}/rating`, other, { stars: 1, points: [] }).expect(404);
    expect((await list(other, 'side=out')).total).toBe(0);
    // Only the shop: a project and the Home Setup Package stay with the customer.
    expect((await post('enquiries', who, { projectId: randomUUID() })).status).toBe(403);
    await post('enquiries/home-setup', who, { shopIds: [shop] }).expect(403);
  });

  it('a broker and a builder ask no owner here; the team of a builder asks nobody', async () => {
    for (const role of ['BROKER', 'BUILDER']) expect((await post('enquiries', await make(role, role), { listingId: randomUUID() })).status, role).toBe(403);
    const [builder, sales] = [await make('BUILDER', 'Boss'), await make('BUILDER', 'Sales')];
    await db.query(`INSERT INTO companies (id, owner_id, name, since_year, updated_at) VALUES ($1, $2, 'Boss Homes', 2010, now())`, [randomUUID(), builder.id]);
    await db.query(`INSERT INTO company_members (id, company_id, user_id, role, name, email_encrypted, email_hash, joined_at, updated_at) SELECT $1, id, $2, 'SALES', 'Sales', 'x', $3, now(), now() FROM companies WHERE owner_id = $4`, [randomUUID(), sales.id, randomUUID(), builder.id]);
    await post('enquiries', sales, { shopId: shop }).expect(403);
    await get(`enquiries/of-shop/${shop}`, sales).expect(403);
  });

  it('a vendor asks no shop, only a shop that everybody sees, never a test account and a real one', async () => {
    for (const who of [vendor, await make('VENDOR', 'Other')]) await post('enquiries', who, { shopId: shop }).expect(403);
    // His own shop: not in the database either.
    await expect(app.get(DatabaseService).run(as(vendor, 'VENDOR'), (x) => x.enquiry.create({ data: { shopId: shop, fromId: vendor.id, toId: customer.id } }))).rejects.toThrow();
    expect((await post('enquiries', customer, { shopId: randomUUID() }).expect(404)).body.code).toBe('LISTING_GONE');
    await db.query(`UPDATE users SET status = 'DEMO_EXPIRED' WHERE id = $1`, [vendor.id]);
    expect((await post('enquiries', customer, { shopId: shop }).expect(404)).body.code).toBe('LISTING_GONE');
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [vendor.id]);
    const { rows } = await db.query(`SELECT id FROM users WHERE is_test AND role = 'CUSTOMER' LIMIT 1`);
    await expect(app.get(DatabaseService).run({ kind: 'system', reason: 'test' }, (x) => x.enquiry.create({ data: { shopId: shop, fromId: rows[0].id, toId: vendor.id } }))).rejects.toThrow('takes no enquiry');
    expect((await list(vendor)).total).toBe(0);
    await post('enquiries', customer, { shopId: shop, words: 'x'.repeat(1001) }).expect(400);
  });

  it('the vendor keeps a state and a note of his own; no visit here', async () => {
    const { id } = await ask();
    await post(`enquiries/${id}/opened`, vendor).expect(204);
    await post(`enquiries/${id}/status`, vendor, { status: 'CONTACTED' }).expect(204);
    await post(`enquiries/${id}/note`, vendor, { text: 'Goes on Sunday' }).expect(204);
    expect((await get(`enquiries/${id}`, vendor)).body).toMatchObject({ status: 'CONTACTED', note: 'Goes on Sunday', fresh: false });
    expect((await get(`enquiries/${id}`, customer)).body).toMatchObject({ status: null, note: null });
    expect((await list(vendor, 'side=in&status=CONTACTED')).total).toBe(1);
    expect((await list(vendor, 'side=in&status=CLOSED')).total).toBe(0);
    const at = new Date(Math.ceil(Date.now() / 86_400_000 + 1) * 86_400_000 + 5.5 * 3_600_000).toISOString();
    for (const who of [vendor, customer]) await post(`enquiries/${id}/visit`, who, { at }).expect(404);
    await post('enquiries/auto-reply', vendor, { text: 'I call back in the evening.' }).expect(204);
    expect((await get(`enquiries/${id}`, customer)).body.autoReply).toBe('I call back in the evening.');
  });

  it('a demo gets everything (V3-11); a closed shop says so and keeps the enquiry', async () => {
    const demo = await make('VENDOR', 'Demo', 'DEMO');
    const { id } = await ask(customer, NEED, await open(demo));
    expect((await get(`enquiries/${id}`, demo).expect(200)).body).toMatchObject({ name: 'Kiran Joshi', words: NEED, phone: expect.stringContaining('+91') });
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [demo.id]);
    expect((await get(`enquiries/${id}`, customer).expect(200)).body).toMatchObject({ toShop: true, shop: null, name: null, phone: null, words: NEED });
  });

  it('counts among the enquiries of the day (V5-24)', async () => {
    const shops: string[] = [];
    for (let i = 0; i < 11; i++) shops.push(await open(await make('VENDOR', `V ${i}`)));
    for (const id of shops.slice(0, 10)) await ask(customer, null, id);
    expect((await post('enquiries', customer, { shopId: shops[10] }).expect(409)).body.code).toBe('ENQUIRY_DAY_FULL');
    // One he asked already opens all the same.
    await ask(customer, null, shops[0]);
  });

  it('on the map: only in India, both numbers or none; everybody sees it, and it can be taken away', async () => {
    const pin = { lat: 21.5205, lng: 70.4622 };
    await open(vendor, { pin });
    expect((await get('vendor/shop', vendor)).body.pin).toEqual(pin);
    expect((await get(`site/vendors/${shop}`, null).expect(200)).body.pin).toEqual(pin);
    await open(vendor);
    expect((await get('vendor/shop', vendor)).body.pin, 'not sent = stays').toEqual(pin);
    for (const bad of [{ lat: 51.5, lng: 0.1 }, { lat: 21.5 }, 'here']) await post('vendor/shop', vendor, { ...SHOP, pin: bad }).expect(400);
    await open(vendor, { pin: null });
    expect((await get(`site/vendors/${shop}`, null).expect(200)).body.pin).toBeNull();
    expect(JSON.stringify((await get(`site/vendors/${shop}`, null)).body)).not.toContain('+91');
  });

  it('two accounts of one person become one: the enquiries come along, one that both have stays once', async () => {
    const admin = await make('SUPER_ADMIN', 'Aangan');
    const [second, twin] = [await make('VENDOR', 'Ramesh again'), await make('CUSTOMER', 'Kiran again')];
    const shop2 = await open(second, { name: 'Soni two' });
    await ask(customer);
    await ask(customer, 'To the second shop', shop2);
    await ask(twin, 'From the twin', shop2);
    await post(`admin/members/${vendor.id}/merge`, admin, { otherId: second.id, reason: 'Same person with two accounts' }).expect((r) => expect(r.status).toBeLessThan(300));
    expect((await list(vendor)).items.map((e) => e.words)).toEqual(['From the twin', NEED]);
    await post(`admin/members/${customer.id}/merge`, admin, { otherId: twin.id, reason: 'Same person with two accounts' }).expect((r) => expect(r.status).toBeLessThan(300));
    expect((await list(vendor)).total).toBe(2);
    // The first shop of a vendor who had none yet.
    const [empty, third] = [await make('VENDOR', 'No shop'), await make('VENDOR', 'With shop')];
    const { id } = await ask(customer, null, await open(third));
    await post(`admin/members/${empty.id}/merge`, admin, { otherId: third.id, reason: 'Same person with two accounts' }).expect((r) => expect(r.status).toBeLessThan(300));
    await get(`enquiries/${id}`, empty).expect(200);
  });
});
