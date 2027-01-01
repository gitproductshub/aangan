import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { type INestApplication, Logger } from '@nestjs/common';
import { FEATURES, PLAN_FEATURES, PLAN_ROLES } from '@aangan/validation';
import pg from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { LiveEvents } from '../src/live/live-events.js';
import { MessagingService } from '../src/messaging/messaging.service.js';
import { PlanClock } from '../src/plans/plan-clock.service.js';
import { PLAN_DEFAULTS } from '../src/plans/plan-defaults.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const FLAT = '01992000-0000-7000-8000-000000000101';
const CITY = '01992000-0000-7000-8000-000000000301';
const WHY = 'New prices from today';

// Every role has its own three plans; Super Admin fills them in, the server keeps to their numbers (P1 Plan; Phase 11.1).
describe('Plans and their numbers (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  const storage = new FakeStorage();

  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Person) => http().get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (role = 'CUSTOMER', name = 'Bhavesh Solanki') => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = `97${String(Math.floor(Math.random() * 100_000_000)).padStart(8, '0')}`;
    await db.query(`UPDATE users SET phone_encrypted = $2, phone_hash = $3, city = 'Junagadh' WHERE id = $1`, [who.id, encryptText(secret, 'phone', `+91${phone}`), keyedHash(secret, 'phone', `${phone}${who.id}`)]);
    return who;
  };
  /** Bought already: how that goes is Phase 11.4. */
  const plan = async (who: Person, role: string, limits: object, { tier = 'BASIC', from = '-1 day', to = '20 days', state = 'FIXED' } = {}) =>
    (await db.query(`INSERT INTO subscriptions (user_id, role, tier, terms, state, starts_at, ends_at) VALUES ($1, $2, $3, $4, $5, now() + $6::interval, now() + $7::interval) RETURNING id`, [who.id, role, tier, { name: { en: 'Small', hi: 'Small', gu: 'Small' }, price: 499, days: 30, limits }, state, from, to])).rows[0].id as string;
  const change = (role: string, tier: string, body: object = {}, who = admin) => {
    const { name, price, days, on, limits, features } = PLAN_DEFAULTS[role as 'BROKER'][tier as 'BASIC'];
    return post('admin/plans', who, { role, tier, name, price, days, on, limits, features, reason: WHY, ...body });
  };
  const plans = async () => (await get('admin/plans', admin).expect(200)).body;
  const mine = async (who: Person) => (await get('my-plan', who).expect(200)).body;
  const draft = async (who: Person) => {
    const { id } = (await post('my-listings', who, { purpose: 'SELL', typeId: FLAT }).expect(200)).body;
    await post(`my-listings/${id}/save`, who, { cityId: CITY, areaText: 'Zanzarda Road', size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, floor: 2, floors: 4, possession: 'READY', whose: 'MINE' }).expect(204);
    return id as string;
  };
  const listing = async (who: Person) => {
    const id = await draft(who);
    await post(`my-listings/${id}/send`, who).expect(200);
    await post(`admin/listings/${id}/approve`, admin).expect(204);
    return id;
  };
  const project = async (who: Person) => {
    const { id } = (await post('builder/projects', who, { name: 'Shanti Heights', kinds: ['FLAT'], stage: 'BUILDING', readyBy: '2030-01', cityId: CITY }).expect(200)).body;
    await post(`builder/projects/${id}/save`, who, { cityId: CITY, areaText: 'Zanzarda Road', address: 'Near the ring road', step: 'check' }).expect(204);
    return id as string;
  };
  const company = (who: Person) => post('builder/company', who, { name: 'Shanti Developers', since: 2008, about: null, address: null }).expect(204);
  const file = async (path: string, who: Person) =>
    http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(await sharp({ create: { width: 640, height: 480, channels: 3, background: '#7a9a6a' } }).jpeg().toBuffer());

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: await storage.start(), S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'x' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await make('SUPER_ADMIN');
    vi.spyOn(app.get(CaptchaService), 'human').mockResolvedValue(undefined);
  });
  afterAll(async () => {
    await db.query(`DELETE FROM platform_settings WHERE key LIKE 'plans.%' OR key IN ('listings.free_per_customer', 'listings.video_minutes')`);
    await db.end();
    await app.close();
    await storage.stop();
  });

  it('five roles with three plans each, as Aangan came; only Super Admin reads and changes them, with a reason', async () => {
    const { plans: all, defaults } = await plans();
    expect(all).toEqual(defaults);
    expect(Object.fromEntries(Object.entries(all as typeof PLAN_DEFAULTS).map(([role, p]) => [role, [p.BASIC.price, p.NORMAL.price, p.PREMIUM.price]]))).toEqual({ CUSTOMER: [0, 499, 599], BROKER: [499, 599, 699], BUILDER: [499, 599, 699], DEVELOPER: [499, 599, 699], VENDOR: [499, 599, 699] });
    for (const role of ['STAFF', 'BROKER']) {
      await get('admin/plans', await make(role)).expect(403);
      await change('BROKER', 'BASIC', { price: 1 }, await make(role)).expect(403);
    }
    await change('BROKER', 'BASIC', { reason: '' }).expect(400);
  });

  it('name, price, days, ON / OFF and every number can be changed; the change log says what; "Put it back" and "Reset to default" work', async () => {
    const limits = { properties: 40, leads: null, photos: 20, videoMinutes: 5 };
    await change('BROKER', 'BASIC', { name: { en: 'Starter', hi: 'स्टार्टर', gu: 'સ્ટાર્ટર' }, price: 550, days: 45, on: false, limits }).expect(204);
    expect((await plans()).plans.BROKER.BASIC).toEqual({ role: 'BROKER', tier: 'BASIC', name: { en: 'Starter', hi: 'स्टार्टर', gu: 'સ્ટાર્ટર' }, price: 550, days: 45, on: false, limits, features: PLAN_DEFAULTS.BROKER.BASIC.features });
    const [line] = (await get('admin/audit?group=settings&limit=10', admin).expect(200)).body.items;
    expect(line).toMatchObject({ action: 'plan.change', reason: WHY });
    expect(line.facts).toEqual(
      expect.arrayContaining([
        { what: 'plan', role: null, from: null, to: 'BROKER.BASIC' },
        { what: 'planPrice', role: null, from: '499', to: '550' },
        { what: 'planDays', role: null, from: '30', to: '45' },
        { what: 'planOn', role: null, from: 'true', to: 'false' },
        { what: 'plan_leads', role: null, from: '100', to: 'none' },
      ]),
    );
    // The other plans stay as they are.
    expect((await plans()).plans.BROKER.NORMAL).toEqual(PLAN_DEFAULTS.BROKER.NORMAL);
    await post(`admin/audit/${line.id}/back`, admin, { reason: 'Too early for this' }).expect(204);
    expect((await plans()).plans.BROKER.BASIC).toEqual(PLAN_DEFAULTS.BROKER.BASIC);
    // "Reset to default" sends the starting values; saved as it is = nothing happens, no line in the log.
    const before = (await db.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'plan.change'`)).rows[0].n;
    await change('BROKER', 'BASIC').expect(204);
    expect((await db.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'plan.change'`)).rows[0].n).toBe(before);
  });

  it('wrong values are refused by the server', async () => {
    const { limits } = PLAN_DEFAULTS.BROKER.NORMAL;
    for (const wrong of [{ price: 0 }, { price: 99.5 }, { price: -1 }, { days: 0 }, { days: 5000 }, { name: { en: '', hi: 'a', gu: 'a' } }, { limits: { ...limits, photos: null } }, { limits: { ...limits, photos: 51 } }, { limits: { ...limits, properties: 0 } }, { limits: { ...limits, leads: 'many' } }, { on: 'yes' }, { tier: 'GOLD' }, { role: 'STAFF' }]) {
      await change('BROKER', 'NORMAL', wrong).expect(400);
    }
    // A number that the role does not have is not kept.
    await change('BROKER', 'NORMAL', { price: 600, limits: { ...limits, team: 5 } }).expect(204);
    expect((await plans()).plans.BROKER.NORMAL.limits).toEqual(limits);
  });

  it('the free plan of a customer: no price and no end, never off; its two old numbers are the same ones as in "Listings"', async () => {
    const free = PLAN_DEFAULTS.CUSTOMER.BASIC;
    await change('CUSTOMER', 'BASIC', { price: 100 }).expect(400);
    await change('CUSTOMER', 'BASIC', { limits: { ...free.limits, properties: null } }).expect(400);
    await change('CUSTOMER', 'BASIC', { on: false, limits: { properties: 5, photos: 12, videoMinutes: 3 } }).expect(204);
    expect((await plans()).plans.CUSTOMER.BASIC).toMatchObject({ on: true, limits: { properties: 5, photos: 12, videoMinutes: 3 } });
    expect((await get('admin/listings/settings', admin).expect(200)).body).toMatchObject({ free: 5, videoMinutes: 3 });
    await post('admin/listings/settings', admin, { free: 2, reason: WHY }).expect(204);
    expect((await plans()).plans.CUSTOMER.BASIC.limits).toEqual({ properties: 2, photos: 12, videoMinutes: 3 });
    const who = await make();
    expect(await mine(who)).toMatchObject({ plan: null, free: { en: 'Free' }, numbers: [{ what: 'properties', most: 2, used: 0 }, { what: 'photos', most: 12, used: null }, { what: 'videoMinutes', most: 3, used: null }] });
    expect((await get('my-listings/summary', who).expect(200)).body).toMatchObject({ most: 2, photos: 12, videoMinutes: 3 });
    await change('CUSTOMER', 'BASIC').expect(204);
    expect((await plans()).plans.CUSTOMER.BASIC).toEqual(free);
  });

  it('who has no plan (demo, active) keeps everything as before; a customer with a plan has its numbers, and what he bought stays when the plan is changed', async () => {
    const broker = await make('BROKER');
    expect(await mine(broker)).toEqual({ plan: null, next: null, last: null, free: null, numbers: [], features: null, waiting: 0 });
    expect((await get('my-listings/summary', broker).expect(200)).body).toMatchObject({ most: null, photos: 15, videoMinutes: 4 });
    const who = await make();
    await plan(who, 'CUSTOMER', { properties: 7, photos: 20, videoMinutes: 8 }, { tier: 'NORMAL' });
    await change('CUSTOMER', 'NORMAL', { price: 999, limits: { properties: 1, photos: 1, videoMinutes: 1 } }).expect(204);
    expect(await mine(who)).toMatchObject({ plan: { tier: 'NORMAL', name: { en: 'Small' }, provisional: false }, free: null, numbers: [{ what: 'properties', most: 7, used: 0 }, { most: 20 }, { most: 8 }] });
    await change('CUSTOMER', 'NORMAL').expect(204);
  });

  it('the highest plan that runs counts; one that is over, has not begun or is off does not', async () => {
    const who = await make('BROKER');
    await plan(who, 'BROKER', { properties: 1, leads: 1, photos: 1, videoMinutes: 1 });
    await plan(who, 'BROKER', { properties: 9, leads: 9, photos: 9, videoMinutes: 9 }, { tier: 'NORMAL', state: 'PROVISIONAL' });
    await plan(who, 'BROKER', { properties: null, leads: null, photos: 50, videoMinutes: 60 }, { tier: 'PREMIUM', from: '1 day' });
    await plan(who, 'BROKER', { properties: null, leads: null, photos: 50, videoMinutes: 60 }, { tier: 'PREMIUM', from: '-9 days', to: '-1 day' });
    const off = await plan(who, 'BROKER', { properties: null, leads: null, photos: 50, videoMinutes: 60 }, { tier: 'PREMIUM' });
    await db.query(`UPDATE subscriptions SET state = 'OFF' WHERE id = $1`, [off]);
    expect(await mine(who)).toMatchObject({ plan: { tier: 'NORMAL', provisional: true }, numbers: [{ most: 9 }, { most: 9 }, { most: 9 }, { most: 9 }] });
    // What was bought never changes, and off stays off.
    await expect(db.query(`UPDATE subscriptions SET terms = '{}' WHERE id = $1`, [off])).rejects.toThrow('stays');
    await expect(db.query(`UPDATE subscriptions SET state = 'FIXED' WHERE id = $1`, [off])).rejects.toThrow('stays');
    await expect(plan(who, 'BUILDER', {})).rejects.toThrow('another role');
  });

  it('properties: one more than the plan is refused, also two at the same moment; photos too', async () => {
    const who = await make('BROKER');
    await plan(who, 'BROKER', { properties: 2, leads: 5, photos: 2, videoMinutes: 2 });
    await listing(who);
    const [a, b] = [await draft(who), await draft(who)];
    expect((await file(`my-listings/${a}/files?kind=PHOTO`, who)).status).toBe(200);
    const both = await Promise.all([1, 2].map(() => file(`my-listings/${a}/files?kind=PHOTO`, who)));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(both.find((r) => r.status === 409)?.body.code).toBe('FILES_FULL');
    const answers = await Promise.all([a, b].map((id) => post(`my-listings/${id}/send`, who)));
    expect(answers.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(answers.find((r) => r.status === 409)?.body.code).toBe('LISTING_PLACES_FULL');
    expect((await mine(who)).numbers[0]).toEqual({ what: 'properties', most: 2, used: 2 });
  });

  it('projects and team of a builder; the team has the plan of the owner', async () => {
    const who = await make('BUILDER', 'Hitesh Shah');
    vi.spyOn(app.get(MessagingService), 'sendTeamInvite').mockResolvedValue(undefined);
    await company(who);
    await plan(who, 'BUILDER', { projects: 1, team: 1, leads: 5, photos: 2, videoMinutes: 2 });
    const [a, b] = [await project(who), await project(who)];
    await post(`builder/projects/${a}/send`, who).expect(204);
    expect((await post(`builder/projects/${b}/send`, who).expect(409)).body.code).toBe('PROJECT_PLACES_FULL');
    expect((await get('builder/projects/summary', who).expect(200)).body).toMatchObject({ photos: 2, videoMinutes: 2 });
    await post('builder/team', who, { name: 'Kiran Vyas', email: `k-${randomUUID()}@gmail.com`, role: 'SALES' }).expect(201);
    expect((await post('builder/team', who, { name: 'Raju Patel', email: `r-${randomUUID()}@gmail.com`, role: 'SALES' }).expect(409)).body.code).toBe('TEAM_PLAN_FULL');
    const manager = await make('BUILDER', 'Meera Joshi');
    await db.query(`UPDATE company_members SET user_id = $1, role = 'MANAGER', joined_at = now() WHERE company_id = (SELECT id FROM companies WHERE owner_id = $2)`, [manager.id, who.id]);
    await get('my-plan', manager).expect(403);
    expect((await get('builder/projects/summary', manager).expect(200)).body).toMatchObject({ photos: 2, videoMinutes: 2 });
    expect((await post(`builder/projects/${b}/send`, manager).expect(409)).body.code).toBe('PROJECT_PLACES_FULL');
    expect((await mine(who)).numbers).toEqual([{ what: 'projects', most: 1, used: 1 }, { what: 'team', most: 1, used: 1 }, { what: 'leads', most: 5, used: 0 }, { what: 'photos', most: 2, used: null }, { what: 'videoMinutes', most: 2, used: null }]);
    // Taken back = the place is free again.
    await post(`builder/projects/${a}/reopen`, who).expect(204);
    await post(`builder/projects/${b}/send`, who).expect(204);
  });

  it('enquiries over the number of the month wait: the owner sees that somebody asked, not who; the one who asked is not harmed; more room opens the oldest first', async () => {
    const who = await make('BROKER', 'Broker Patel');
    await plan(who, 'BROKER', { properties: 5, leads: 1, photos: 2, videoMinutes: 2 });
    const id = await listing(who);
    const [one, two, three] = [await make('CUSTOMER', 'First One'), await make('CUSTOMER', 'Second One'), await make('CUSTOMER', 'Third One')];
    // The last place at the same moment: one gets it.
    const asked = await Promise.all([one, two].map((c) => post('enquiries', c, { listingId: id, captchaToken: 'x' }).expect(200)));
    expect(asked.map((r) => r.body.phone)).toEqual([expect.stringContaining('+91'), expect.stringContaining('+91')]);
    const third = (await post('enquiries', three, { listingId: id, captchaToken: 'x' }).expect(200)).body;
    expect(third).toMatchObject({ side: 'out', name: 'Broker Patel', waits: false });
    const inbox = async () => (await get('enquiries?side=in&limit=10', who).expect(200)).body.items as { id: string; name: string | null; waits: boolean }[];
    expect((await inbox()).map((e) => [e.waits, e.name === null])).toEqual([[true, true], expect.anything(), expect.anything()]);
    expect((await inbox()).filter((e) => e.waits)).toHaveLength(2);
    expect((await get(`enquiries/${third.id}`, who).expect(200)).body).toMatchObject({ waits: true, name: null, phone: null });
    expect((await post('broker/customers/from-enquiry', who, { enquiryId: third.id })).body.code).toBe('ENQUIRY_WAITS');
    expect(await mine(who)).toMatchObject({ waiting: 2, numbers: [{}, { what: 'leads', most: 1, used: 1 }, {}, {}] });
    // Nobody opens one by himself in the database.
    await expect(db.query(`UPDATE enquiries SET waits = false WHERE id = $1`, [third.id])).rejects.toThrow('only the plan');

    await post(`enquiries/${third.id}/opened`, who).expect(204);
    expect((await get(`enquiries/${third.id}`, who).expect(200)).body.fresh).toBe(false);
    // Nothing changes as long as there is no room.
    const clock = app.get(PlanClock);
    const tell = vi.spyOn(app.get(LiveEvents), 'tell');
    await clock.tick();
    expect((await mine(who)).waiting).toBe(2);
    // The next month: the first one is of the month before now.
    await db.query(`ALTER TABLE enquiries DISABLE TRIGGER USER`);
    await db.query(`UPDATE enquiries SET created_at = created_at - interval '40 days' WHERE to_id = $1`, [who.id]);
    await db.query(`ALTER TABLE enquiries ENABLE TRIGGER USER`);
    await clock.tick();
    expect(tell).toHaveBeenCalledWith(who.id, 'enquiries');
    expect((await inbox()).filter((e) => e.waits).map((e) => e.id)).toEqual([third.id]);
    // A higher plan without a limit: all of them.
    await plan(who, 'BROKER', { properties: 5, leads: null, photos: 2, videoMinutes: 2 }, { tier: 'PREMIUM' });
    await clock.tick();
    expect((await get(`enquiries/${third.id}`, who).expect(200)).body).toMatchObject({ waits: false, fresh: true, name: 'Third One', phone: expect.stringContaining('+91') });
  });

  it('customers of a project wait in the same way, for the whole company', async () => {
    const who = await make('BUILDER', 'Hitesh Shah');
    await company(who);
    await plan(who, 'BUILDER', { projects: 1, team: 1, leads: 1, photos: 2, videoMinutes: 2 });
    const id = await project(who);
    await post(`builder/projects/${id}/send`, who).expect(204);
    await post(`admin/projects/${id}/approve`, admin).expect(204);
    for (const name of ['First One', 'Second One']) await post('enquiries', await make('CUSTOMER', name), { projectId: id, captchaToken: 'x' }).expect(200);
    const [second, first] = (await get('builder/leads?limit=10', who).expect(200)).body.items;
    expect([second, first]).toMatchObject([{ name: null, waits: true }, { name: 'First One', waits: false }]);
    expect((await get(`builder/leads/${second.id}`, who).expect(200)).body).toMatchObject({ name: null, phone: null, waits: true });
    await post(`builder/leads/${second.id}/opened`, who).expect(204);
    await plan(who, 'BUILDER', { projects: 1, team: 1, leads: 2, photos: 2, videoMinutes: 2 }, { tier: 'NORMAL' });
    await app.get(PlanClock).tick();
    expect((await get(`builder/leads/${second.id}`, who).expect(200)).body).toMatchObject({ name: 'Second One', phone: expect.stringContaining('+91'), waits: false, fresh: true });
  });

  it('two accounts of one person: the plan goes along with the one that stays', async () => {
    const [stays, other] = [await make('BROKER'), await make('BROKER')];
    await plan(other, 'BROKER', { properties: 9, leads: 9, photos: 9, videoMinutes: 9 }, { tier: 'NORMAL' });
    await expect(db.query('UPDATE subscriptions SET user_id = $1 WHERE user_id = $2', [stays.id, other.id])).rejects.toThrow('stays');
    await post(`admin/members/${stays.id}/merge`, admin, { otherId: other.id, reason: 'Same person' }).expect(204);
    expect(await mine(stays)).toMatchObject({ plan: { tier: 'NORMAL' } });
  });

  it('nobody reads the plan of somebody else, and only the server writes one', async () => {
    const [who, other] = [await make('BROKER'), await make('BROKER')];
    await plan(who, 'BROKER', { properties: 1, leads: 1, photos: 1, videoMinutes: 1 });
    const as = async (id: string, sql: string) => {
      await db.query('BEGIN');
      try {
        await db.query(`SELECT set_config('app.user_id', $1, true), set_config('app.role', 'BROKER', true)`, [id]);
        await db.query('SET LOCAL ROLE aangan_app');
        return (await db.query(sql)).rowCount;
      } finally {
        await db.query('ROLLBACK');
      }
    };
    expect(await as(who.id, 'SELECT 1 FROM subscriptions')).toBe(1);
    expect(await as(other.id, 'SELECT 1 FROM subscriptions')).toBe(0);
    expect(await as(who.id, `UPDATE subscriptions SET ends_at = now() + interval '9 years'`)).toBe(0);
    await expect(as(who.id, 'DELETE FROM subscriptions')).rejects.toThrow('permission denied');
    await expect(as(who.id, `INSERT INTO subscriptions (id, user_id, role, tier, terms, starts_at, ends_at) VALUES (gen_random_uuid(), '${who.id}', 'BROKER', 'PREMIUM', '{}', now(), now() + interval '9 years')`)).rejects.toThrow('row-level security');
  });

  it('the settings file has the plans too', async () => {
    const { body } = await get('admin/settings-file', admin);
    expect(body.settings?.['plans.VENDOR.PREMIUM'] ?? JSON.parse(JSON.stringify(body)).settings).toMatchObject({ price: 699 });
  });

  // Phase 11.2: which plan has which feature.
  describe('features of a plan', () => {
    const off = async (who: Person) => (await get('auth/session', who).expect(200)).body.member.off ?? {};
    const buy = async (who: Person, role: string, features: string[] | undefined, tier = 'BASIC') =>
      db.query(`INSERT INTO subscriptions (user_id, role, tier, terms, starts_at, ends_at) VALUES ($1, $2, $3, $4, now(), now() + interval '20 days')`, [who.id, role, tier, JSON.stringify({ name: { en: 'x', hi: 'x', gu: 'x' }, price: 1, days: 20, limits: {}, features })]);
    const turn = (body: object) => post('admin/features', admin, { reason: WHY, ...body }).expect(204);
    const over = () => post('admin/features/reset', admin, { reason: WHY }).expect(204);

    it('Premium has everything, a smaller plan never more than a bigger one; what is never for money is in no list', () => {
      for (const role of PLAN_ROLES) {
        const { BASIC, NORMAL, PREMIUM } = PLAN_DEFAULTS[role];
        expect(PREMIUM.features).toEqual(PLAN_FEATURES[role]);
        expect(NORMAL.features).toEqual(expect.arrayContaining(BASIC.features));
        for (const key of PLAN_FEATURES[role]) expect(FEATURES[key].roles, `${role} ${key}`).toContain(role);
        for (const never of ['panel', 'listings', 'projects', 'enquiries', 'services', 'ratings', 'profile', 'friends']) expect(PLAN_FEATURES[role]).not.toContain(never);
      }
      // A customer loses nothing that he had before the plans.
      expect(PLAN_DEFAULTS.CUSTOMER.BASIC.features).toEqual(PLAN_FEATURES.CUSTOMER);
    });

    it('Super Admin ticks what a plan has; one of another role is refused; the change log says what came and what went', async () => {
      for (const features of [['money'], ['listings'], ['panel'], ['customers', 'customers'], 'customers', undefined]) await change('BROKER', 'BASIC', { features }).expect(400);
      await change('BROKER', 'BASIC', { features: ['network', 'customers'] }).expect(204);
      expect((await plans()).plans.BROKER.BASIC.features).toEqual(['customers', 'network']);
      const [line] = (await get('admin/audit?group=settings&limit=10', admin).expect(200)).body.items;
      expect(line.facts).toEqual([{ what: 'plan', role: null, from: null, to: 'BROKER.BASIC' }, { what: 'planHas', role: null, from: null, to: 'network' }, { what: 'planLacks', role: null, from: null, to: 'diary' }]);
      await post(`admin/audit/${line.id}/back`, admin, { reason: 'Too early for this' }).expect(204);
      expect((await plans()).plans.BROKER.BASIC).toEqual(PLAN_DEFAULTS.BROKER.BASIC);
      // Saved in 11.1, when a plan did not say it yet: it has what it starts with.
      await db.query(`INSERT INTO platform_settings (key, value, updated_by, updated_at) VALUES ('plans.BROKER.NORMAL', $1, $2, now()) ON CONFLICT (key) DO UPDATE SET value = $1`, [JSON.stringify({ ...PLAN_DEFAULTS.BROKER.NORMAL, features: undefined, price: 650 }), admin.id]);
      vi.setSystemTime(Date.now() + 20_000);
      expect((await plans()).plans.BROKER.NORMAL).toEqual({ ...PLAN_DEFAULTS.BROKER.NORMAL, price: 650 });
      vi.useRealTimers();
    });

    it('what the plan does not have is locked, on the screen and on the server; a demo, active without a plan and an older purchase have all', async () => {
      const [basic, old, none, demo] = [await make('BROKER'), await make('BROKER'), await make('BROKER'), await make('BROKER')];
      await db.query(`UPDATE users SET status = 'DEMO', demo_started_at = now(), demo_ends_at = now() + interval '9 days' WHERE id = $1`, [demo.id]);
      await buy(basic, 'BROKER', ['customers']);
      await buy(old, 'BROKER', undefined);
      expect(await off(basic)).toEqual({ diary: 'LOCK', deals: 'LOCK', network: 'LOCK', reports: 'LOCK' });
      expect((await get('broker/deals', basic).expect(403)).body.code).toBe('FEATURE_OFF');
      expect((await post('broker/diary/contacts', basic, { name: 'A', phone: '9876543210' }).expect(403)).body.code).toBe('FEATURE_OFF');
      await get('broker/customers', basic).expect(200);
      // Never for money: selling, who asked, agreements, help, his own data.
      for (const path of ['my-listings', 'enquiries?side=in', 'agreements/numbers', 'my-tickets/numbers', 'account/consent', 'broker/profile']) await get(path, basic).expect(200);
      for (const who of [old, none, demo]) {
        expect(await off(who)).toEqual({});
        await get('broker/deals', who).expect(200);
      }
      // A bigger one that runs too opens it at once.
      await buy(basic, 'BROKER', [...PLAN_FEATURES.BROKER], 'PREMIUM');
      expect(await off(basic)).toEqual({});
      expect((await mine(basic)).features).toEqual(PLAN_FEATURES.BROKER);
    });

    it('together with "Features on and off": off for all keeps its look; on for a role opens no plan; on for one member does', async () => {
      const who = await make('BROKER');
      const other = await make('BROKER');
      await buy(who, 'BROKER', ['customers', 'diary', 'network']);
      expect((await get(`admin/features/plan/${who.id}`, admin).expect(200)).body).toEqual(['deals', 'reports']);
      expect((await get(`admin/features/plan/${other.id}`, admin).expect(200)).body).toEqual([]);
      await get(`admin/features/plan/${who.id}`, other).expect(403);
      await turn({ feature: 'deals', scope: 'ROLE', role: 'BROKER', to: 'SOON' });
      await turn({ feature: 'diary', scope: 'ROLE', role: 'BROKER', to: 'HIDDEN' });
      expect(await off(who)).toEqual({ deals: 'SOON', diary: 'HIDDEN', reports: 'LOCK' });
      await turn({ feature: 'deals', scope: 'PLAN', role: 'BROKER', plan: 'ACTIVE', to: 'ON' });
      expect(await off(who)).toEqual({ deals: 'LOCK', diary: 'HIDDEN', reports: 'LOCK' });
      expect(await off(other)).toEqual({ diary: 'HIDDEN' });
      await turn({ feature: 'reports', scope: 'MEMBER', memberId: who.id, to: 'ON' });
      expect(await off(who)).toEqual({ deals: 'LOCK', diary: 'HIDDEN' });
      await get('broker/reports', who).expect(200);
      await turn({ feature: 'reports', scope: 'MEMBER', memberId: who.id, to: 'SAME' });
      expect((await off(who)).reports).toBe('LOCK');
      // For one whose plan has it "on" says nothing new: no rule is written.
      const before = (await get('admin/features', admin).expect(200)).body.length;
      await turn({ feature: 'reports', scope: 'MEMBER', memberId: other.id, to: 'ON' });
      expect((await get('admin/features', admin).expect(200)).body).toHaveLength(before);
      await over();
    });

    it('the free plan of a customer counts at once for everybody without a paid one', async () => {
      const [free, paid] = [await make(), await make()];
      await buy(paid, 'CUSTOMER', [...PLAN_FEATURES.CUSTOMER], 'NORMAL');
      expect(await off(free)).toEqual({});
      await change('CUSTOMER', 'BASIC', { features: ['requirements', 'homeSetup', 'papers'] }).expect(204);
      expect(await off(free)).toEqual({ loan: 'LOCK' });
      expect((await mine(free)).features).toEqual(['requirements', 'homeSetup', 'papers']);
      expect(await off(paid)).toEqual({});
      await change('CUSTOMER', 'BASIC').expect(204);
      expect(await off(free)).toEqual({});
    });

    it("a builder's team has the features of the company's plan", async () => {
      const [owner, seller] = [await make('BUILDER'), await make('BUILDER')];
      await company(owner);
      await db.query(`INSERT INTO company_members (id, company_id, user_id, role, name, email_encrypted, email_hash, joined_at, updated_at) SELECT $1, c.id, $2, 'MANAGER', 'Manager', 'x', $3, now(), now() FROM companies c WHERE c.owner_id = $4`, [randomUUID(), seller.id, randomUUID(), owner.id]);
      await get('builder/reports', seller).expect(200);
      await buy(owner, 'BUILDER', ['team']);
      expect(await off(seller)).toMatchObject({ reports: 'LOCK', locker: 'LOCK' });
      await get('builder/reports', seller).expect(403);
    });

    it('a member reads the plans of his own role that can be chosen, with what is in them', async () => {
      const [broker, vendor] = [await make('BROKER'), await make('VENDOR')];
      await change('BROKER', 'NORMAL', { on: false }).expect(204);
      const choices = (await get('my-plan/choices', broker).expect(200)).body;
      expect(choices.map((c: { tier: string }) => c.tier)).toEqual(['BASIC', 'PREMIUM']);
      const { tier, name, price, days, limits, features } = PLAN_DEFAULTS.BROKER.BASIC;
      expect(choices[0]).toEqual({ tier, name, price, days, limits, features, starts: null });
      expect((await get('my-plan/choices', vendor).expect(200)).body).toHaveLength(3);
      await get('my-plan/choices', admin).expect(403);
      await change('BROKER', 'NORMAL').expect(204);
    });
  });
});
