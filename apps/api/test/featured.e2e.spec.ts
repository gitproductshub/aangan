import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { encryptText } from '../src/common/crypto.js';
import { DatabaseService } from '../src/database/database.service.js';
import { dayOf, lastMoment, todays } from '../src/featured/featured-now.js';
import { memberWithSessions, putAuthenticator, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const DAY = 86_400_000;
const FLAT = '01992000-0000-7000-8000-000000000101';
const WHY = 'Shown for the opening week';

describe('Featured places on the start page (P1 "Featured / premium listing"; Phase 10.13, e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let city: string;
  const get = (path: string, who?: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = { reason: WHY }) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const listing = async (ownerId: string, more: object = {}): Promise<string> => {
    const it = {
      id: randomUUID(), owner_id: ownerId, purpose: 'SELL', status: 'LIVE', type_id: FLAT, city_id: city, area_text: 'Mu Road', address_encrypted: encryptText(secret, 'listing-address', 'B-402, Shanti Flats'),
      size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, floor: 4, floors: 7, possession: 'READY', sent_at: new Date(Date.now() - 5 * DAY), approved_at: new Date(), live_until: new Date(Date.now() + 50 * DAY), confirmed_at: new Date(), updated_at: new Date(), ...more,
    };
    await db.query(`INSERT INTO listings (${Object.keys(it).join(', ')}) VALUES (${Object.keys(it).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(it));
    return it.id;
  };
  const project = async () => {
    const owner = await memberWithSessions(db, secret, { role: 'BUILDER', name: 'Mansukh Vora' });
    const [company, id] = [randomUUID(), randomUUID()];
    await db.query('INSERT INTO companies (id, owner_id, name, since_year, updated_at) VALUES ($1, $2, $3, 2008, now())', [company, owner.id, 'Shanti Homes']);
    await db.query('BEGIN');
    await db.query(`SELECT set_config('app.role', 'SUPER_ADMIN', true)`);
    await db.query(`INSERT INTO projects (id, company_id, name, kinds, stage, ready_by, city_id, area_text, address, status, sent_at, updated_at) VALUES ($1, $2, 'Shanti Heights', '{FLAT}', 'BUILDING', '2028-06', $3, 'Zanzarda Road', 'Near the ring road', 'DRAFT', now(), now())`, [id, company, city]);
    await db.query(`INSERT INTO project_files (id, project_id, kind, position, bytes) VALUES ($1, $2, 'PHOTO', 1, 10)`, [randomUUID(), id]);
    await db.query(`UPDATE projects SET status = 'LIVE', approved_at = now() WHERE id = $1`, [id]);
    await db.query('COMMIT');
    return { owner, id };
  };
  const customer = (name = 'Kiran Joshi') => memberWithSessions(db, secret, { role: 'CUSTOMER', name });
  const add = (body: object, who = admin) => post('admin/featured', who, { days: 7, reason: WHY, ...body });
  const tab = async (name: string) => (await get(`admin/featured?tab=${name}`, admin).expect(200)).body.items as { id: string; listing: { id: string } | null; project: { id: string } | null; owner: object; open: boolean; until: string }[];
  const home = async () => ((await get('site/home').expect(200)).body.featured as { property: { id: string } | null; project: { id: string; name: string } | null }[]).map((f) => f.property?.id ?? f.project?.id);
  const news = async (who: Person) => (await db.query('SELECT kind, link FROM news WHERE user_id = $1 ORDER BY created_at, id', [who.id])).rows;
  const log = async (id: string, action: string) => (await db.query('SELECT details FROM audit_logs WHERE entity_id = $1 AND action = $2 ORDER BY created_at DESC', [id, action])).rows.map((r) => r.details);

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    city = randomUUID();
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, `First ${city.slice(0, 6)}`]);
  });
  beforeEach(async () => {
    await db.query('DELETE FROM featured_spots');
  });
  afterAll(async () => {
    await db.query('DELETE FROM featured_spots');
    await db.end();
    await app.close();
  });

  it('a property and a project stand on the start page until the end of the last day in India; the owner hears it', async () => {
    const [seller, { owner, id: tower }] = [await customer(), await project()];
    const flat = await listing(seller.id);
    expect(await home()).toEqual([]);
    const { id } = (await add({ listingId: flat }).expect(201)).body;
    await add({ projectId: tower, days: 30 }).expect(201);
    expect((await home()).sort()).toEqual([flat, tower].sort());
    const now = await tab('now');
    expect(now).toMatchObject([{ project: { id: tower, name: 'Shanti Heights' }, listing: null, owner: { fullName: 'Mansukh Vora', company: 'Shanti Homes' }, open: true }, { id, listing: { id: flat }, project: null, owner: { fullName: 'Kiran Joshi', company: null }, open: true }]);
    expect(now[1]?.until).toBe(lastMoment(7).toISOString());
    // The last moment of a day in India.
    expect(new Date(Date.parse(now[1]!.until) + 1).toISOString().slice(11)).toBe('18:30:00.000Z');
    expect(await news(seller)).toEqual([{ kind: 'LISTING.FEATURED', link: `/app/listings/${flat}` }]);
    expect(await news(owner)).toEqual([{ kind: 'LISTING.PROJECT_FEATURED', link: `/app/projects/${tower}` }]);
    expect(await log(flat, 'featured.add')).toEqual([{ of: 'LISTING', name: '3 BHK Flat, Mu Road', to: dayOf(lastMoment(7)), reason: WHY }]);
    expect((await get('admin/featured/numbers', admin).expect(200)).body).toMatchObject({ now: 2, over: 0 });
    // What visitors get has no word about the owner.
    expect(JSON.stringify((await get('site/home')).body.featured)).not.toMatch(/Kiran|Mansukh|Shanti Flats/);
  });

  it('never the same one twice; sold, waiting, off the website, a test property or a draft: no; after its days it may stand there again', async () => {
    const seller = await customer();
    const flat = await listing(seller.id);
    const both = await Promise.all([add({ listingId: flat }), add({ listingId: flat })]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await add({ listingId: flat }).expect(409)).body.code).toBe('FEATURED_THERE');
    for (const more of [{ status: 'WAITING', approved_at: null, live_until: null, confirmed_at: null }, { status: 'SOLD', sold_at: new Date() }, { live_until: new Date(Date.now() - DAY) }]) expect((await add({ listingId: await listing(seller.id, more) }).expect(409)).body.code).toBe('FEATURED_CLOSED');
    for (const body of [{}, { listingId: flat, projectId: randomUUID() }, { listingId: flat, days: 0 }, { listingId: flat, days: 366 }, { listingId: flat, reason: 'x' }, { listingId: flat, until: '2099-01-01' }]) await add(body).expect(400);
    await db.query(`UPDATE featured_spots SET until = now() - interval '1 minute' WHERE listing_id = $1`, [flat]);
    expect(await home()).toEqual([]);
    await add({ listingId: flat }).expect(201);
    expect([(await tab('now')).length, (await tab('over')).length]).toEqual([1, 1]);
  });

  it('sold or hidden meanwhile: gone from the start page by itself, and the list says so', async () => {
    const seller = await customer();
    const flat = await listing(seller.id);
    await add({ listingId: flat }).expect(201);
    await db.query(`UPDATE listings SET status = 'SOLD', sold_at = now() WHERE id = $1`, [flat]);
    expect(await home()).toEqual([]);
    expect(await tab('now')).toMatchObject([{ listing: { id: flat }, open: false }]);
  });

  it('other days, and an end: with a reason, both in the change log', async () => {
    const seller = await customer();
    const flat = await listing(seller.id);
    const { id } = (await add({ listingId: flat }).expect(201)).body;
    await post(`admin/featured/${id}/days`, admin, { days: 15, reason: WHY }).expect(204);
    expect((await tab('now'))[0]?.until).toBe(lastMoment(15).toISOString());
    await post(`admin/featured/${id}/end`, admin, {}).expect(400);
    await post(`admin/featured/${id}/end`, admin).expect(204);
    await post(`admin/featured/${id}/end`, admin).expect(404);
    expect([await home(), await tab('now'), (await tab('over')).map((s) => s.id)]).toEqual([[], [], [id]]);
    expect(await log(flat, 'featured.change')).toEqual([{ of: 'LISTING', name: '3 BHK Flat, Mu Road', from: dayOf(lastMoment(7)), to: dayOf(lastMoment(15)), reason: WHY }]);
    const items = (await get('admin/audit?limit=100', admin).expect(200)).body.items as { action: string; facts: { what: string }[] }[];
    expect(items.find((l) => l.action === 'featured.change')?.facts.map((f) => f.what)).toEqual(['property', 'until']);
  });

  it('what support handed on: yes puts it there, no does not; the member reads the answer, and the ticket is solved', async () => {
    const [seller, agent] = [await customer(), await staffWith(db, secret, ['tickets.work', 'listings.status', 'members.view'], 'Officer Hina', 'ALL')];
    const [one, two] = [await listing(seller.id), await listing(seller.id, { area_text: 'Nu Road' })];
    const ask = async (listingId: string) => (await post('tickets/featured', agent, { listingId, source: 'CALL', words: 'He wants it on top for a week' }).expect(201)).body.id as string;
    const [a, b] = [await ask(one), await ask(two)];
    const mine = async () => ((await get('admin/featured/asked?limit=100', admin).expect(200)).body.items as { id: string }[]).filter((t) => t.id === a || t.id === b);
    expect(await mine()).toMatchObject([{ id: a, listing: { id: one }, words: 'He wants it on top for a week', there: false, open: true, owner: { fullName: 'Kiran Joshi' } }, { id: b }]);
    await post(`admin/featured/asked/${a}/yes`, admin, { days: 7, reason: 'It stands there for a week now.' }).expect(201);
    await post(`admin/featured/asked/${b}/no`, admin, { reason: 'All places are taken this week.' }).expect(204);
    for (const [id, what] of [[a, 'yes'], [b, 'no']]) expect((await post(`admin/featured/asked/${id}/${what}`, admin, what === 'yes' ? { days: 7, reason: WHY } : { reason: WHY }).expect(409)).body.code).toBe('TICKET_CHANGED');
    expect([await mine(), await home()]).toEqual([[], [one]]);
    expect((await get(`my-tickets/${a}`, seller).expect(200)).body).toMatchObject({ status: 'SOLVED' });
    expect(JSON.stringify((await get(`my-tickets/${b}`, seller).expect(200)).body)).toContain('All places are taken this week.');
    // Asked again while it stands there: "yes" gives it new days.
    const more = await ask(one);
    expect(await mine()).toEqual([]);
    await post(`admin/featured/asked/${more}/yes`, admin, { days: 30, reason: 'Some more days for you.' }).expect(201);
    expect((await tab('now')).map((s) => s.until)).toEqual([lastMoment(30).toISOString()]);
    expect(await log(two, 'featured.refuse')).toMatchObject([{ name: '3 BHK Flat, Nu Road', reason: 'All places are taken this week.' }]);
  });

  it('asks for the authenticator code again when the last one is older than five minutes', async () => {
    const late = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    const code = await putAuthenticator(db, secret, late.id);
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '6 minutes' WHERE user_id = $1`, [late.id]);
    const flat = await listing((await customer()).id);
    expect((await add({ listingId: flat }, late).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    expect(await tab('now')).toEqual([]);
    await post('admin/2fa/confirm', late, { code: code() }).expect((r) => expect(r.status).toBeLessThan(300));
    await add({ listingId: flat }, late).expect(201);
  });

  it('six on the start page, other ones every day; as many questions to the database for one as for many', async () => {
    const seller = await customer();
    const ids: string[] = [];
    for (let i = 0; i < 9; i++) ids.push(await listing(seller.id));
    /** The least of a few looks: now and then one meets a question of the clock. */
    const count = async () => {
      const looks: number[] = [];
      for (let i = 0; i < 4; i++) {
        const spy = vi.spyOn(pg.Client.prototype, 'query');
        await get('site/home').expect(200);
        looks.push(spy.mock.calls.length);
        spy.mockRestore();
      }
      return Math.min(...looks);
    };
    await add({ listingId: ids[0] }).expect(201);
    const one = await count();
    for (const listingId of ids.slice(1)) await add({ listingId }).expect(201);
    expect(await count()).toBe(one);
    const shown = await home();
    expect([shown.length, new Set(shown).size, shown.every((id) => ids.includes(id ?? ''))]).toEqual([6, 6, true]);
    const days = Array.from({ length: 20 }, (_, i) => todays(ids, 6, Date.now() + i * DAY));
    // The same all day long, and within some days each one had its turn.
    expect(todays(ids, 6, Date.parse('2027-01-05T19:00:00Z'))).toEqual(todays([...ids].reverse(), 6, Date.parse('2027-01-06T18:00:00Z')));
    expect(new Set(days.flat()).size).toBe(9);
  });

  it('only Super Admin; the database says the same: others see what runs, and write nothing', async () => {
    const seller = await customer();
    const flat = await listing(seller.id);
    const { id } = (await add({ listingId: flat }).expect(201)).body;
    await get('admin/featured?tab=now').expect(401);
    const database = app.get(DatabaseService);
    for (const role of ['STAFF', 'BROKER', 'CUSTOMER']) {
      const who = await memberWithSessions(db, secret, { role });
      for (const path of ['admin/featured?tab=now', 'admin/featured/numbers', 'admin/featured/asked']) await get(path, who).expect(403);
      await add({ listingId: flat }, who).expect(403);
      await post(`admin/featured/${id}/end`, who).expect(403);
      const actor = { kind: 'member', userId: who.id, role } as Parameters<typeof database.run>[0];
      expect((await database.run(actor, (d) => d.featuredSpot.updateMany({ data: { until: new Date(Date.now() + 99 * DAY) } }))).count).toBe(0);
      await expect(database.run(actor, (d) => d.featuredSpot.create({ data: { listingId: flat, until: new Date(Date.now() + DAY) } }))).rejects.toThrow();
    }
    await post(`admin/featured/${id}/end`, admin).expect(204);
    expect(await database.run({ kind: 'visitor' }, (d) => d.featuredSpot.count())).toBe(0);
  });
});
