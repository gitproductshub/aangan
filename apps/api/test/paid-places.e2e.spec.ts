import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { encryptText } from '../src/common/crypto.js';
import { DatabaseService } from '../src/database/database.service.js';
import { NewsSenderService } from '../src/news/news-sender.service.js';
import { BillClock } from '../src/payments/bill-clock.service.js';
import { emptyTestPlans } from '../src/payments/test-plans.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const FLAT = '01992000-0000-7000-8000-000000000101';
const PAINTER = '01992000-0000-7000-8000-000000000207';
const utr = () => String(100_000_000_000 + Math.floor(Math.random() * 899_999_999_999));
const AD = { title: 'Diwali offer on paint', line: 'Ten percent less', place: null, price: null, link: '/vendors' };
const EVENT = { kind: 'SEMINAR', title: 'First home', about: 'What to look at before you buy', cityId: null, place: 'Town hall', startsAt: new Date(Date.now() + 2 * DAY).toISOString(), endsAt: new Date(Date.now() + 3 * DAY).toISOString(), link: null };

// Paid places (P1, P2, P4 / V4-8, P6; Phase 11.9): Featured for a property, a project, a shop and a broker; a banner and an event.
describe('Paid places (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let photo: Buffer;
  let city: string;
  let cityName: string;
  const storage = new FakeStorage();

  const http = () => request(app.getHttpServer());
  const get = (path: string, who?: Person) => http().get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const send = (path: string, who: Person, body = photo) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(body);
  const make = async (role = 'CUSTOMER', status = 'ACTIVE', name = 'Kiran Joshi') => {
    const who = await memberWithSessions(db, secret, { role, status, name });
    await db.query('UPDATE users SET city = $2 WHERE id = $1', [who.id, cityName]);
    return who;
  };
  const listing = async (ownerId: string, more: object = {}): Promise<string> => {
    const it = {
      id: randomUUID(), owner_id: ownerId, purpose: 'SELL', status: 'LIVE', type_id: FLAT, city_id: city, area_text: 'Mu Road', address_encrypted: encryptText(secret, 'listing-address', 'B-402, Shanti Flats'),
      size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, floor: 4, floors: 7, possession: 'READY', sent_at: new Date(Date.now() - 5 * DAY), approved_at: new Date(), live_until: new Date(Date.now() + 50 * DAY), confirmed_at: new Date(), updated_at: new Date(), ...more,
    };
    await db.query(`INSERT INTO listings (${Object.keys(it).join(', ')}) VALUES (${Object.keys(it).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(it));
    return it.id;
  };
  const project = async (owner: Person, sinceYear: number | null = 2008) => {
    const [company, id] = [randomUUID(), randomUUID()];
    await db.query('INSERT INTO companies (id, owner_id, name, since_year, updated_at) VALUES ($1, $2, $3, $4, now())', [company, owner.id, 'Shanti Homes', sinceYear]);
    await db.query('BEGIN');
    await db.query(`SELECT set_config('app.role', 'SUPER_ADMIN', true)`);
    await db.query(`INSERT INTO projects (id, company_id, name, kinds, stage, ready_by, city_id, area_text, address, status, sent_at, updated_at) VALUES ($1, $2, 'Shanti Heights', '{FLAT}', 'BUILDING', '2028-06', $3, 'Zanzarda Road', 'Near the ring road', 'DRAFT', now(), now())`, [id, company, city]);
    await db.query(`INSERT INTO project_files (id, project_id, kind, position, bytes) VALUES ($1, $2, 'PHOTO', 1, 10)`, [randomUUID(), id]);
    await db.query(`UPDATE projects SET status = 'LIVE', approved_at = now() WHERE id = $1`, [id]);
    await db.query('COMMIT');
    return id;
  };
  const vendor = async (name = 'Patel Paints') => {
    const who = await make('VENDOR');
    const shop = randomUUID();
    await db.query('INSERT INTO vendor_shops (id, user_id, name, updated_at) VALUES ($1, $2, $3, now())', [shop, who.id, name]);
    await db.query('INSERT INTO vendor_categories (shop_id, category_id) VALUES ($1, $2)', [shop, PAINTER]);
    return { who, shop };
  };
  const broker = async (name: string) => {
    const who = await make('BROKER', 'ACTIVE', name);
    await db.query(`INSERT INTO broker_profiles (id, user_id, office, since_year, updated_at) VALUES ($1, $2, 'Girnar Estate', 2015, now())`, [randomUUID(), who.id]);
    return who;
  };
  const open = (who: Person, what: string, ref?: string) => post('my-bills/place', who, { what, ref });
  const pay = async (who: Person, what: string, ref?: string): Promise<string> => {
    const { id } = (await open(who, what, ref).expect(200)).body as { id: string };
    await post(`my-bills/${id}/sent`, who, { utr: utr() }).expect(204);
    return id;
  };
  const found = (id: string) => post(`admin/payments/${id}/found`, admin);
  const missing = (id: string) => post(`admin/payments/${id}/not-found`, admin, { reason: 'Not in the bank' });
  const mine = async (who: Person) => (await get('my-places', who).expect(200)).body as { locked: boolean; offers: Record<string, unknown>[]; mine: Record<string, unknown>[] };
  const bill = async (who: Person, id: string) => (await get(`my-bills/${id}`, who).expect(200)).body;
  const home = async () => (await get('site/home').expect(200)).body as { ads: { id: string; title: string }[]; featured: { property: { id: string } | null; project: { id: string } | null }[]; events: { id: string }[] };
  const featured = async () => (await home()).featured.map((f) => f.property?.id ?? f.project?.id);
  const days = (at: unknown) => Math.round(((Date.parse(String(at)) - Date.now()) / DAY) * 10) / 10;
  const kinds = async (who: Person) => (await db.query('SELECT kind, link FROM news WHERE user_id = $1 ORDER BY created_at, id', [who.id])).rows as { kind: string; link: string }[];
  const askBanner = async (who: Person, body: object = {}) => {
    const { id } = (await post('my-places/banners', who, { ...AD, ...body }).expect(201)).body as { id: string };
    await send(`my-places/banners/${id}/photo`, who).expect(204);
    return id;
  };
  const yes = (of: string, id: string) => post(`admin/ads/${of}/${id}/yes`, admin);
  const no = (of: string, id: string, reason = 'The photo is not clear') => post(`admin/ads/${of}/${id}/no`, admin, { reason });
  const line = async (who: Person, ref: string) => (await mine(who)).mine.find((m) => m.ref === ref);

  beforeAll(async () => {
    const endpoint = await storage.start();
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: endpoint, S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'x' });
    secret = config.hashSecret;
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    await db.query(`DELETE FROM platform_settings WHERE key LIKE 'payment.%' OR key LIKE 'places.%'`);
    await db.query(`INSERT INTO platform_settings (key, value, updated_at) VALUES ('payment.upi', '{"id":"aangan.real@okhdfcbank","name":"Aangan"}', now())`);
    app = await createApp(config);
    await app.init();
    admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    city = randomUUID();
    cityName = `Paid ${city.slice(0, 6)}`;
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, cityName]);
    photo = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: '#3a7' } }).jpeg().toBuffer();
  });
  beforeEach(async () => {
    await db.query('DELETE FROM featured_spots');
    await db.query('DELETE FROM site_banners');
    await db.query('DELETE FROM site_events');
  });
  afterAll(async () => {
    await db.query(`DELETE FROM platform_settings WHERE key LIKE 'payment.%' OR key LIKE 'places.%'`);
    await db.query('DELETE FROM featured_spots');
    await db.query('DELETE FROM site_banners');
    await db.query('DELETE FROM site_events');
    await db.end();
    await app.close();
    await storage.stop();
  });

  it('a property: first on the start page at once for 24 hours, and for all its days when the money is found; the bill says what it was', async () => {
    const who = await make();
    const flat = await listing(who.id);
    const { offers, locked } = await mine(who);
    expect([locked, offers]).toEqual([false, [{ what: 'PROPERTY', price: 199, days: 7, ready: true, full: false }, { what: 'BANNER', price: 999, days: 30, ready: true, full: false }]]);

    const [a, b] = await Promise.all([open(who, 'PROPERTY', flat), open(who, 'PROPERTY', flat)]);
    const id = (a.body as { id: string }).id;
    expect(b.body.id).toBe(id);
    expect(await bill(who, id)).toMatchObject({ state: 'NEW', tier: null, what: 'PROPERTY', name: { en: '3 BHK Flat, Mu Road', hi: expect.stringContaining('3 BHK'), gu: expect.any(String) }, days: 7, paise: 19_900, runs: false, gone: false, trusted: true, pay: { id: 'aangan.real@okhdfcbank' } });
    expect(await featured()).toEqual([]);
    const number = utr();
    await post(`my-bills/${id}/sent`, who, { utr: number }).expect(204);
    await post(`my-bills/${id}/sent`, who, { utr: number }).expect(204);
    expect(await featured()).toEqual([flat]);
    expect(await bill(who, id)).toMatchObject({ state: 'WAITING', runs: true });
    expect((await mine(who)).mine).toEqual([expect.objectContaining({ what: 'PROPERTY', ref: flat, state: 'CHECK', bill: id })]);
    expect((await open(who, 'PROPERTY', flat).expect(409)).body.code).toBe('PAY_WAITS');
    const row = ((await get('admin/payments/check?limit=100', admin).expect(200)).body.items as { id: string }[]).find((r) => r.id === id);
    expect(row).toMatchObject({ tier: null, what: 'PROPERTY', days: 7, paise: 19_900, until: expect.any(String) });

    const answers = await Promise.all([found(id), found(id)]);
    expect(answers.map((r) => r.status).sort()).toEqual([204, 409]);
    expect((await db.query('SELECT paid, pending_id FROM featured_spots')).rows).toEqual([{ paid: true, pending_id: null }]);
    const [now] = (await mine(who)).mine;
    expect([now?.state, days(now?.until), now?.bill]).toEqual(['RUNS', 7, null]);
    const paid = await bill(who, id);
    expect(paid).toMatchObject({ state: 'PAID', runs: true, paper: { what: 'PROPERTY', days: 7, from: expect.any(String), to: expect.any(String) } });
    expect([days(paid.paper.from), days(paid.paper.to)].map((n) => n + 0)).toEqual([0, 7]);
    // Said with the payment, not twice.
    expect((await kinds(who)).filter((n) => n.kind !== 'LISTING.NEW')).toEqual([{ kind: 'ACCOUNT.PLACE_PAID', link: `/app/plan/${id}` }]);
    // His account and his plan have nothing to do with it.
    expect((await db.query('SELECT count(*)::int AS n FROM subscriptions WHERE user_id = $1', [who.id])).rows[0].n).toBe(0);
    const spot = ((await get('admin/featured?tab=now', admin).expect(200)).body.items as object[])[0];
    expect(spot).toMatchObject({ listing: { id: flat }, person: null, paid: true, checked: false });
  });

  it('renewed: the new days come after the old ones; not found: the old days stay; nobody looked for 24 hours: off, and on again when it is found', async () => {
    const who = await make();
    const flat = await listing(who.id);
    await found(await pay(who, 'PROPERTY', flat)).expect(204);
    await found(await pay(who, 'PROPERTY', flat)).expect(204);
    expect(days((await line(who, flat))?.until)).toBe(14);
    await missing(await pay(who, 'PROPERTY', flat)).expect(204);
    expect(days((await line(who, flat))?.until)).toBe(14);
    expect((await kinds(who)).at(-1)?.kind).toBe('ACCOUNT.PLACE_PAY_REFUSED');

    const other = await make();
    const house = await listing(other.id);
    const id = await pay(other, 'PROPERTY', house);
    expect((await featured()).sort()).toEqual([flat, house].sort());
    await app.get(BillClock).tick(new Date(Date.now() + 25 * HOUR));
    expect(await featured()).toEqual([flat]);
    expect((await kinds(other)).at(-1)?.kind).toBe('ACCOUNT.PLACE_PAY_LATE');
    expect(await line(other, house)).toMatchObject({ state: 'CHECK', until: null, bill: id });
    await found(id).expect(204);
    expect(days((await line(other, house))?.until)).toBe(7);
    // It ended, and is paid again: a new row, nothing of the old one counts.
    await db.query(`UPDATE featured_spots SET until = now() - interval '1 hour' WHERE listing_id = $1`, [house]);
    await found(await pay(other, 'PROPERTY', house)).expect(204);
    expect(days((await line(other, house))?.until)).toBe(7);
  });

  it('a project, a shop and a broker: each role only its own places, only what is his and open, never in a demo', async () => {
    const builder = await make('BUILDER');
    const tower = await project(builder);
    await found(await pay(builder, 'PROJECT', tower)).expect(204);
    expect(await featured()).toEqual([tower]);
    const { who: seller, shop } = await vendor();
    await found(await pay(seller, 'SHOP')).expect(204);
    expect((await mine(seller)).mine).toEqual([expect.objectContaining({ what: 'SHOP', ref: null, name: { en: 'Patel Paints', hi: 'Patel Paints', gu: 'Patel Paints' }, state: 'RUNS' })]);
    for (let i = 0; i < 2; i++) await vendor(`Another ${i}`);
    const shops = (await get(`site/vendors?city=${city}`).expect(200)).body.items as { id: string; featured?: boolean }[];
    expect([shops.length, shops[0]?.id, shops.map((s) => s.featured)]).toEqual([3, shop, [true, undefined, undefined]]);
    // "Services near you" on the page of a property.
    const near = (await get(`site/properties/${await listing((await make()).id)}/services`).expect(200)).body.items as { id: string; featured?: boolean }[];
    expect([near.length, near[0]?.id, near.filter((s) => s.featured).length]).toEqual([3, shop, 1]);

    const [customer, other, demo] = [await make(), await make(), await make('BROKER', 'DEMO')];
    const flat = await listing(other.id);
    const refused = async (who: Person, what: string, ref: string | undefined, code: string) => expect([what, (await open(who, what, ref).expect(409)).body.code]).toEqual([what, code]);
    await refused(customer, 'PROPERTY', flat, 'PLACE_GONE');
    await refused(customer, 'PROJECT', tower, 'PLACE_GONE');
    await refused(customer, 'SHOP', undefined, 'PLACE_GONE');
    await refused(customer, 'EVENT', randomUUID(), 'PLACE_GONE');
    await refused(builder, 'BROKER', undefined, 'PLACE_GONE');
    await refused(await make('BUILDER'), 'PROJECT', tower, 'PLACE_GONE');
    await refused(demo, 'BROKER', undefined, 'PLACE_DEMO');
    await refused(demo, 'PROPERTY', await listing(demo.id), 'PLACE_DEMO');
    await refused(await make('BROKER'), 'BROKER', undefined, 'PLACE_PAGE');
    await refused(await make('VENDOR'), 'SHOP', undefined, 'PLACE_PAGE');
    for (const more of [{ status: 'WAITING', approved_at: null, live_until: null, confirmed_at: null }, { status: 'SOLD', sold_at: new Date() }, { off_website: true }]) await refused(customer, 'PROPERTY', await listing(customer.id, more), 'PLACE_GONE');
    await open(customer, 'NOTHING', flat).expect(400);
    await post('my-bills/place', customer, { what: 'PROPERTY', ref: flat, price: 1 }).expect(400);
    expect((await mine(demo)).locked).toBe(true);
    // Nobody opens the bill of another one.
    const id = (await open(other, 'PROPERTY', flat).expect(200)).body.id as string;
    await get(`my-bills/${id}`, customer).expect(404);
    await post(`my-bills/${id}/sent`, customer, { utr: utr() }).expect(404);
    // Sold while the bill was open: the page says it, and nobody is asked to pay for it.
    await db.query(`UPDATE listings SET status = 'SOLD', sold_at = now() WHERE id = $1`, [flat]);
    expect(await bill(other, id)).toMatchObject({ state: 'NEW', gone: true, pay: null });
  });

  it('brokers for an owner (V4-8): two that paid stand on top with "Featured", all the others stay in their fair order', async () => {
    const owner = await make();
    const flat = await listing(owner.id);
    const all: Person[] = [];
    for (let i = 0; i < 12; i++) all.push(await broker(`Broker ${i}`));
    for (const who of all.slice(0, 3)) await found(await pay(who, 'BROKER')).expect(204);
    const page = async (seed: number, more = '') => (await get(`brokers?listingId=${flat}&seed=${seed}${more}`, owner).expect(200)).body as { items: { name: string; featured?: boolean }[]; more: boolean };
    const tops = new Set<string>();
    for (let seed = 1; seed < 25; seed++) {
      const { items } = await page(seed);
      expect(items.map((b) => !!b.featured)).toEqual([true, true, ...Array<boolean>(8).fill(false)]);
      for (const b of items.slice(0, 2)) tops.add(b.name);
    }
    // Three paid for two places: each one has its turn.
    expect([...tops].sort()).toEqual(['Broker 0', 'Broker 1', 'Broker 2']);
    const [one, two] = [await page(7), await page(7, '&page=1')];
    const named = [...one.items, ...two.items].flatMap((b) => (b.name.startsWith('Broker ') ? [b.name] : []));
    expect([named.length, new Set(named).size]).toEqual([12, 12]);
    expect(two.items.some((b) => b.featured)).toBe(false);
    expect((await page(7, '&q=Broker')).items.some((b) => b.featured)).toBe(false);
    const site = (await get('site/brokers').expect(200)).body.items as { name: string; featured?: boolean }[];
    expect(site.slice(0, 3).map((b) => !!b.featured)).toEqual([true, true, false]);
    expect(JSON.stringify(site)).not.toContain(all[0]!.id);
  });

  it('a banner: Aangan says yes first, then it is paid, then it stands on the start page; a no says why and it can be put right', async () => {
    const { who } = await vendor();
    const id = (await post('my-places/banners', who, AD).expect(201)).body.id as string;
    expect(await line(who, id)).toMatchObject({ state: 'DRAFT' });
    expect((await get('admin/ads?tab=asked', admin).expect(200)).body.total).toBe(0);
    await send(`my-places/banners/${id}/photo`, who, Buffer.from('<script>')).expect(422);
    await send(`my-places/banners/${id}/photo`, who).expect(204);
    expect((await get('admin/ads?tab=asked', admin).expect(200)).body).toMatchObject({ total: 1, items: [{ id, of: 'BANNER', kind: 'VENDOR', title: AD.title, by: 'Patel Paints', owner: { id: who.id, role: 'VENDOR' }, photo: { big: expect.any(String) }, until: null }] });
    expect(await kinds(admin)).toContainEqual({ kind: 'WORK.AD', link: '/app/featured?show=ads' });
    expect((await get('admin/todo/counts', admin).expect(200)).body.ad).toBe(1);
    expect((await open(who, 'BANNER', id).expect(409)).body.code).toBe('PLACE_GONE');

    await post(`admin/ads/banners/${id}/no`, admin, {}).expect(400);
    await no('banners', id).expect(204);
    expect(await line(who, id)).toMatchObject({ state: 'NO', reason: 'The photo is not clear' });
    expect((await kinds(who)).at(-1)).toEqual({ kind: 'ACCOUNT.AD_NO', link: '/app/promote' });
    await post(`my-places/banners/${id}`, who, { ...AD, title: 'Paint for your home' }).expect(204);
    expect(await line(who, id)).toMatchObject({ state: 'ASKED', reason: null });
    await yes('banners', id).expect(204);
    expect((await yes('banners', id).expect(409)).body.code).toBe('AD_DECIDED');
    expect((await post(`my-places/banners/${id}`, who, AD).expect(409)).body.code).toBe('AD_DECIDED');
    await send(`my-places/banners/${id}/photo`, who).expect(409);
    expect(await line(who, id)).toMatchObject({ state: 'PAY' });
    expect((await home()).ads).toEqual([]);

    const paid = await pay(who, 'BANNER', id);
    expect((await home()).ads).toMatchObject([{ id, title: 'Paint for your home' }]);
    expect((await post(`my-places/banners/${id}/remove`, who).expect(409)).body.code).toBe('PAY_WAITS');
    await missing(paid).expect(204);
    expect((await home()).ads).toEqual([]);
    await found(await pay(who, 'BANNER', id)).expect(204);
    expect(days((await line(who, id))?.until)).toBe(30);
    // Not among the ads of Aangan: those keep their own number and order.
    expect((await get('admin/banners', admin).expect(200)).body.items).toEqual([]);
    await post(`admin/banners/${id}/remove`, admin).expect(404);
    expect((await get('admin/ads?tab=yes', admin).expect(200)).body).toMatchObject({ total: 1, items: [{ id, checked: false, until: expect.any(String) }] });

    // His account is closed for a while: so is his ad. Stopped by Aangan: off at once, and his days stay his.
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [who.id]);
    expect((await home()).ads).toEqual([]);
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [who.id]);
    await no('banners', id, 'The offer is over').expect(204);
    expect((await home()).ads).toEqual([]);
    await post(`my-places/banners/${id}`, who, AD).expect(204);
    await yes('banners', id).expect(204);
    expect(await line(who, id)).toMatchObject({ state: 'RUNS' });
    expect((await home()).ads.length).toBe(1);
    await post(`my-places/banners/${id}/remove`, who).expect(204);
    expect([(await home()).ads.length, (await mine(who)).mine.length]).toEqual([0, 0]);
    await post(`my-places/banners/${id}/restore`, who).expect(204);
    expect((await home()).ads.length).toBe(1);
    expect((await db.query(`SELECT action FROM audit_logs WHERE entity_id = $1 AND action LIKE 'ad.%' ORDER BY created_at, id`, [who.id])).rows.map((r) => r.action)).toEqual(['ad.ask', 'ad.no', 'ad.yes', 'ad.no', 'ad.yes']);
  });

  it('five paid banners at a time, three asked at a time, and nobody touches the ad of another one', async () => {
    const { who } = await vendor();
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) ids.push(await askBanner(who, { title: `Banner ${i}` }));
    expect((await post('my-places/banners', who, AD).expect(409)).body.code).toBe('ADS_FULL');
    const stranger = await make();
    for (const path of ['', '/remove', '/restore']) expect([path, (await post(`my-places/banners/${ids[0]}${path}`, stranger, path ? {} : AD)).status]).toEqual([path, 404]);
    await send(`my-places/banners/${ids[0]}/photo`, stranger).expect(404);
    await yes('banners', ids[0]!).expect(204);
    expect((await open(stranger, 'BANNER', ids[0]).expect(409)).body.code).toBe('PLACE_GONE');
    // Five others run.
    for (let i = 0; i < 5; i++) await db.query(`INSERT INTO site_banners (id, kind, title, link, photo_id, shown, position, owner_id, ask, paid_until, updated_at) VALUES ($1, 'OWNER', 'Runs', '/', $2, true, 0, $3, 'YES', now() + interval '5 days', now())`, [randomUUID(), randomUUID(), stranger.id]);
    expect((await open(who, 'BANNER', ids[0]).expect(409)).body.code).toBe('PLACE_FULL');
    expect((await mine(who)).offers.find((o) => o.what === 'BANNER')).toMatchObject({ full: true });
    for (const bad of [{ link: 'javascript:alert(1)' }, { title: 'x' }, { title: '' }, { shown: true }, { kind: 'AANGAN' }, { paidUntil: '2099-01-01' }]) await post('my-places/banners', stranger, { ...AD, ...bad }).expect(400);
  });

  it('an event: asked, yes, paid once, on the page "Events" until it is over; another last day moves it along', async () => {
    const builder = await make('BUILDER', 'ACTIVE', 'Mansukh Vora');
    for (const bad of [{ endsAt: EVENT.startsAt }, { startsAt: new Date(Date.now() - 3 * DAY).toISOString(), endsAt: new Date(Date.now() - DAY).toISOString() }, { kind: 'PARTY' }]) await post('my-places/events', builder, { ...EVENT, ...bad }).expect(400);
    await post('my-places/events', await make(), EVENT).expect(409);
    const id = (await post('my-places/events', builder, { ...EVENT, cityId: city }).expect(201)).body.id as string;
    const list = async () => ((await get('site/events').expect(200)).body.items as { id: string }[]).map((e) => e.id);
    await yes('events', id).expect(204);
    expect(await list()).toEqual([]);
    await get(`site/events/${id}`).expect(404);
    await found(await pay(builder, 'EVENT', id)).expect(204);
    expect(await list()).toEqual([id]);
    expect(await line(builder, id)).toMatchObject({ state: 'RUNS', until: EVENT.endsAt });
    expect((await open(builder, 'EVENT', id).expect(409)).body.code).toBe('PLACE_THERE');
    // Super Admin sees it among his own events, and can write it in the other languages.
    const [row] = (await get('admin/events', admin).expect(200)).body.items as Record<string, unknown>[];
    expect(row).toMatchObject({ id, by: 'Mansukh Vora', paid: { by: 'Mansukh Vora', until: EVENT.endsAt } });
    const later = new Date(Date.now() + 60 * DAY).toISOString();
    await post(`admin/events/${id}`, admin, { ...EVENT, title: { en: 'First home', hi: 'पहला घर', gu: 'પહેલું ઘર' }, about: { en: 'About', hi: 'बारे में', gu: 'વિશે' }, by: null, endsAt: later }).expect(204);
    await db.query(`UPDATE site_events SET starts_at = now() - interval '1 day' WHERE id = $1`, [id]);
    expect(await list()).toEqual([id]);
    expect((await db.query('SELECT paid_until > ends_at AS ok FROM site_events')).rows[0].ok).toBe(true);
  });

  it('two accounts of one member become one: his ads and his place come along', async () => {
    const [kept, other] = [await vendor('Kept'), await vendor('Other')];
    const id = await askBanner(other.who);
    await yes('banners', id).expect(204);
    await found(await pay(other.who, 'BANNER', id)).expect(204);
    await found(await pay(other.who, 'SHOP')).expect(204);
    await post(`admin/members/${kept.who.id}/merge`, admin, { otherId: other.who.id, reason: 'Same person' }).expect(204);
    expect((await mine(kept.who)).mine.map((m) => [m.what, m.state]).sort()).toEqual([['BANNER', 'RUNS'], ['SHOP', 'RUNS']]);
  });

  it('prices: Super Admin writes them with a reason and his code; they count for the next bill; switched off nobody can buy', async () => {
    const who = await make();
    const flat = await listing(who.id);
    const first = (await open(who, 'PROPERTY', flat).expect(200)).body.id as string;
    const set = (body: object, by = admin) => post('admin/places', by, { what: 'PROPERTY', price: 249, days: 10, on: true, reason: 'New price for the season', ...body });
    for (const bad of [{ price: 0 }, { price: 1.5 }, { days: 0 }, { days: null }, { what: 'EVENT' }, { what: 'X' }, { reason: '' }, { more: 1 }]) await set(bad).expect(400);
    await set({}, who).expect(403);
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '2 hours' WHERE user_id = $1`, [admin.id]);
    await set({}).expect(403);
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() WHERE user_id = $1`, [admin.id]);
    await set({}).expect(204);
    expect((await get('admin/places', admin).expect(200)).body).toMatchObject({ places: { PROPERTY: { price: 249, days: 10, on: true }, EVENT: { price: 499, days: null } }, defaults: { PROPERTY: { price: 199, days: 7 } } });
    const second = (await open(who, 'PROPERTY', flat).expect(200)).body.id as string;
    expect(second).not.toBe(first);
    expect([await bill(who, first), await bill(who, second)]).toMatchObject([{ state: 'CANCELLED', paise: 19_900 }, { state: 'NEW', paise: 24_900, days: 10 }]);
    await set({ on: false }).expect(204);
    expect((await open(who, 'PROPERTY', flat).expect(409)).body.code).toBe('PLACE_GONE');
    expect((await mine(who)).offers.map((o) => o.what)).toEqual(['BANNER']);
    const facts = ((await get('admin/audit?limit=100', admin).expect(200)).body.items as { action: string; facts: object[] }[]).filter((r) => r.action === 'place.change');
    expect(facts[1]?.facts).toEqual(expect.arrayContaining([expect.objectContaining({ what: 'paidPlace', to: 'PROPERTY' }), expect.objectContaining({ what: 'planPrice', from: '199', to: '249' })]));
    await set({ price: 199, days: 7 }).expect(204);
  });

  it('a day before it ends the member hears it once; test accounts and real ones never meet', async () => {
    const who = await make();
    const flat = await listing(who.id);
    await found(await pay(who, 'PROPERTY', flat)).expect(204);
    await db.query(`UPDATE featured_spots SET until = now() + interval '20 hours'`);
    const database = app.get(DatabaseService);
    const hour = new Date(Date.now() + 5.5 * HOUR).getUTCHours();
    for (let i = 0; i < 2; i++) await app.get(NewsSenderService).askClock();
    expect((await kinds(who)).filter((n) => n.kind === 'ACCOUNT.PLACE_ENDS')).toEqual(hour >= 9 && hour <= 20 ? [{ kind: 'ACCOUNT.PLACE_ENDS', link: '/app/promote' }] : []);

    const tester = (await db.query(`SELECT id FROM users WHERE is_test AND role = 'VENDOR' LIMIT 1`)).rows[0]?.id as string;
    await database.run({ kind: 'system', reason: 'test' }, async (sys) => {
      await sys.featuredSpot.create({ data: { userId: tester, until: new Date(Date.now() + DAY), paid: true } });
      await sys.siteBanner.create({ data: { ownerId: tester, kind: 'VENDOR', title: 'Test ad', link: '/', position: 0, photoId: randomUUID(), shown: true, ask: 'YES', paidUntil: new Date(Date.now() + DAY) } });
    });
    expect((await home()).ads).toEqual([]);
    expect(((await get('admin/featured?tab=now', admin).expect(200)).body.items as { person: object | null }[]).filter((s) => s.person)).toEqual([]);
    expect((await get('admin/ads?tab=yes', admin).expect(200)).body.total).toBe(0);
    expect((await get('admin/ads?tab=yes&test=1', admin).expect(200)).body.items).toMatchObject([{ title: 'Test ad', owner: { id: tester } }]);
    // The database itself: a member writes none of it, and the mark follows its member.
    const asMember = { kind: 'member', userId: who.id, role: 'CUSTOMER' } as const;
    await expect(database.run(asMember, (m) => m.featuredSpot.create({ data: { userId: who.id, until: new Date(Date.now() + DAY) } }))).rejects.toThrow();
    await expect(database.run(asMember, (m) => m.siteBanner.create({ data: { ownerId: who.id, kind: 'OWNER', title: 'x', link: '/', position: 0, ask: 'YES' } }))).rejects.toThrow();
    expect((await database.run(asMember, (m) => m.featuredSpot.updateMany({ data: { until: new Date(Date.now() + 99 * DAY) } }))).count).toBe(0);
    expect((await db.query('SELECT is_test FROM featured_spots ORDER BY is_test')).rows).toEqual([{ is_test: false }, { is_test: true }]);

    // "Empty" ends what the test accounts tried, and nothing of a real member.
    await emptyTestPlans(database, [{ id: tester, name: 'Test Vendor 1' }] as Parameters<typeof emptyTestPlans>[1]);
    expect((await db.query('SELECT is_test FROM featured_spots WHERE ended_at IS NULL')).rows).toEqual([{ is_test: false }]);
    expect((await get('admin/ads?tab=yes&test=1', admin).expect(200)).body.total).toBe(0);
  });
});
