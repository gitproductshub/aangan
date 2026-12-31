import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DOWNLOAD_KINDS } from '@aangan/validation';
import { createApp } from '../src/bootstrap.js';
import { encryptText } from '../src/common/crypto.js';
import { sealTicket } from '../src/tickets/ticket-shapes.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const FLAT = '01992000-0000-7000-8000-000000000101';
const WHY = 'For the tax adviser';
/** A day long ago that only this run uses. */
const DAY = `2026-0${randomInt(1, 9)}-${randomInt(10, 28)}`;

describe('Super Admin takes a list out as a file (P1 "Data export"; Phase 10.14, e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let seller: Person;
  let buyer: Person;
  const get = (query: string, who: Person = admin) => request(app.getHttpServer()).get(`/api/v1/admin/download?${query}`).set('Cookie', who.cookies[0] ?? '');
  const take = (body: object, who: Person = admin) => request(app.getHttpServer()).post('/api/v1/admin/download').set('Cookie', who.cookies[0] ?? '').send({ from: DAY, to: DAY, reason: WHY, ...body });
  const rows = async (what: string, more: object = {}) => (await take({ what, ...more }).expect(200)).body.rows;
  const at = `${DAY}T00:01:00+05:30`;
  const put = async (table: string, row: Record<string, unknown>) => {
    const all: Record<string, unknown> = { id: randomUUID(), created_at: at, ...row };
    await db.query(`INSERT INTO ${table} (${Object.keys(all).join(', ')}) VALUES (${Object.keys(all).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(all));
    return all.id as string;
  };

  const city = randomUUID();
  const flat = (road: string) =>
    put('listings', {
      owner_id: seller.id, purpose: 'SELL', status: 'LIVE', type_id: FLAT, city_id: city, area_text: road, address_encrypted: encryptText(secret, 'listing-address', 'B-402, Shanti Flats'), size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, floor: 4, floors: 7, possession: 'READY',
      sent_at: at, approved_at: at, live_until: new Date(Date.now() + 9e8), confirmed_at: new Date(), updated_at: at,
    });

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    seller = await memberWithSessions(db, secret, { role: 'BROKER', name: 'Hitesh Broker' });
    buyer = await memberWithSessions(db, secret, { role: 'CUSTOMER', name: 'Kiran Joshi' });
    for (const [who, phone] of [[seller, '+919825011111'], [buyer, '+919825022222']] as const)
      await db.query('UPDATE users SET created_at = $2, phone_encrypted = $3, city = $4 WHERE id = $1', [who.id, at, encryptText(secret, 'phone', phone), 'Junagadh']);
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, `Fileton ${city.slice(0, 6)}`]);
    const listing = await flat('Mu Road');
    await put('listings', { owner_id: seller.id, purpose: 'SELL', status: 'DRAFT', type_id: FLAT, updated_at: at });
    await put('enquiries', { listing_id: listing, from_id: buyer.id, to_id: seller.id, updated_at: at });
    await put('tickets', { user_id: buyer.id, category: 'LOGIN', due_at: at, updated_at: at });
    await put('tickets', { contact_encrypted: sealTicket(secret, JSON.stringify({ name: 'Ramesh Visitor', phone: '9825033333' })), category: 'OTHER', due_at: at, updated_at: at });
    await db.query('BEGIN');
    await db.query(`SELECT set_config('app.role', 'SUPER_ADMIN', true)`);
    await put('complaints', { kind: 'LISTING', reason: 'FAKE', from_id: buyer.id, listing_id: listing, words: sealTicket(secret, 'My secret words') });
    await db.query('COMMIT');
    await put('audit_logs', { actor_user_id: admin.id, actor_role: 'SUPER_ADMIN', action: 'member.suspend', entity_type: 'user', entity_id: seller.id, details: { reason: 'Wrote bad words' } });
    await put('audit_logs', { actor_user_id: seller.id, actor_role: 'BROKER', action: 'auth.login' });
  });
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('the count, then the lines: everything in full for Super Admin, of these days in India only', async () => {
    const count = async (query: string) => (await get(`from=${DAY}&to=${DAY}&${query}`).expect(200)).body;
    expect(await count('what=members')).toEqual({ count: 2, most: 5000 });
    expect((await count('what=members&role=BROKER')).count).toBe(1);
    const members = await rows('members');
    expect(members).toHaveLength(2);
    expect(members.find((m: { role: string }) => m.role === 'BROKER')).toEqual({ name: 'Hitesh Broker', role: 'BROKER', city: 'Junagadh', phone: '+91 98250 11111', email: expect.stringMatching(/@/), state: 'ACTIVE', at: new Date(at).toISOString(), demoEndsAt: null });
    expect(await rows('members', { role: 'CUSTOMER' })).toHaveLength(1);
    // A draft is the member's own.
    const listings = await rows('listings');
    expect(listings).toEqual([{ type: expect.objectContaining({ en: 'Flat' }), purpose: 'SELL', bhk: 3, size: 1000, unit: 'SQFT', area: { en: 'Mu Road', hi: null, gu: null }, city: expect.objectContaining({ en: expect.stringMatching(/^Fileton/) }), price: 4_500_000, state: 'LIVE', owner: { name: 'Hitesh Broker', role: 'BROKER', phone: '+91 98250 11111' }, at: expect.any(String), liveUntil: expect.any(String) }]);
    expect(await rows('leads')).toEqual([{ about: 'listing', thing: { type: expect.objectContaining({ en: 'Flat' }), area: { en: 'Mu Road', hi: null, gu: null }, name: null }, from: { name: 'Kiran Joshi', role: 'CUSTOMER', phone: '+91 98250 22222' }, to: { name: 'Hitesh Broker', role: 'BROKER', phone: '+91 98250 11111' }, state: 'NEW', visitAt: null, at: expect.any(String) }]);
    expect(await rows('complaints')).toEqual([{ kind: 'LISTING', reason: 'FAKE', from: 'Kiran Joshi', about: 'Hitesh Broker', outcome: null, at: expect.any(String), doneAt: null }]);
    const tickets = await rows('tickets');
    expect(tickets.map((t: { name: string; phone: string }) => [t.name, t.phone]).sort()).toEqual([['Kiran Joshi', '+91 98250 22222'], ['Ramesh Visitor', '9825033333']]);
    // A login is no change.
    expect(await rows('changes')).toEqual([{ at: expect.any(String), action: 'member.suspend', by: expect.objectContaining({ id: admin.id }), on: expect.objectContaining({ fullName: 'Hitesh Broker' }), reason: 'Wrote bad words', facts: expect.any(Array) }]);
  });

  it('never the address, sealed words or an id of a file', async () => {
    const all = JSON.stringify([await rows('listings'), await rows('leads'), await rows('complaints'), await rows('tickets')]);
    for (const secretWord of ['Shanti Flats', 'secret words', 'v1.', 'ncrypted']) expect(all).not.toContain(secretWord);
  });

  it('every kind can be asked; nothing there, and wrong choices, are refused', async () => {
    for (const what of DOWNLOAD_KINDS) expect((await get(`what=${what}&from=${DAY}&to=${DAY}`).expect(200)).body.count).toEqual(expect.any(Number));
    for (const what of ['projects', 'agreements']) expect((await take({ what }).expect(409)).body.code).toBe('DOWNLOAD_EMPTY');
    expect((await take({ what: 'members', from: '2026-12-31', to: '2026-12-01' }).expect(409)).body.code).toBe('DOWNLOAD_EMPTY');
    for (const wrong of [{ what: 'diary' }, { what: 'members', from: 'today' }, { what: 'members', role: 'STAFF' }, { what: 'members', reason: '' }]) await take(wrong).expect(400);
  });

  it('a project and an agreement', async () => {
    const [company, id] = [randomUUID(), randomUUID()];
    const owner = await memberWithSessions(db, secret, { role: 'BUILDER', name: 'Mansukh Vora' });
    await db.query('INSERT INTO companies (id, owner_id, name, since_year, updated_at) VALUES ($1, $2, $3, 2008, now())', [company, owner.id, 'Shanti Homes']);
    await db.query('BEGIN');
    await db.query(`SELECT set_config('app.role', 'SUPER_ADMIN', true)`);
    await db.query(`INSERT INTO projects (id, company_id, name, kinds, stage, area_text, status, sent_at, updated_at, created_at) VALUES ($1, $2, 'Shanti Heights', '{FLAT}', 'READY', 'Zanzarda Road', 'DRAFT', now(), now(), $3)`, [id, company, at]);
    await db.query(`UPDATE projects SET status = 'WAITING' WHERE id = $1`, [id]);
    await db.query('COMMIT');
    expect(await rows('projects')).toEqual([{ name: 'Shanti Heights', company: 'Shanti Homes', owner: expect.objectContaining({ name: 'Mansukh Vora', role: 'BUILDER' }), area: { en: 'Zanzarda Road', hi: null, gu: null }, city: null, state: 'WAITING', at: expect.any(String), approvedAt: null }]);
  });

  it('with the authenticator code, a reason, and a line in the change log that says what it was', async () => {
    const late = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '1 hour' WHERE user_id = $1`, [late.id]);
    expect((await take({ what: 'members' }, late).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    await take({ what: 'members', role: 'BROKER' }).expect(200);
    const log = (await request(app.getHttpServer()).get('/api/v1/admin/audit?group=team&limit=100').set('Cookie', admin.cookies[0] ?? '').expect(200)).body.items.find((r: { action: string }) => r.action === 'data.download');
    expect(log).toMatchObject({ by: { id: admin.id }, reason: WHY, facts: [{ what: 'download', role: 'BROKER', to: 'members' }, { what: 'from', to: DAY }, { what: 'until', to: DAY }, { what: 'lines', to: '1' }] });
  });

  it('only Super Admin; a test account is never in it', async () => {
    const staff = await memberWithSessions(db, secret, { role: 'STAFF' });
    for (const who of [staff, seller]) {
      await get(`what=members&from=${DAY}&to=${DAY}`, who).expect(403);
      await take({ what: 'members' }, who).expect(403);
    }
    await request(app.getHttpServer()).post('/api/v1/admin/download').send({ what: 'members', from: DAY, to: DAY, reason: WHY }).expect(401);
    const tests = (await db.query('SELECT full_name FROM users WHERE is_test AND created_at < now()')).rows.length;
    expect(tests).toBeGreaterThan(0);
    const { rows: real } = (await db.query(`SELECT count(*)::int AS n FROM users WHERE NOT is_test AND NOT is_house AND forgotten_at IS NULL AND role NOT IN ('STAFF', 'SUPER_ADMIN') AND created_at >= '2026-01-01T00:00:00+05:30'`));
    const said = (await get('what=members&from=2026-01-01&to=2099-01-01').expect(200)).body.count;
    expect(Math.abs(said - real[0].n)).toBeLessThan(60);
  });

  it('the number of questions does not grow with the lines', async () => {
    const asked = async () => {
      await rows('leads');
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      await rows('leads');
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    const before = await asked();
    for (let i = 0; i < 8; i++) {
      const listing = await flat(`Road ${i}`);
      await put('enquiries', { listing_id: listing, from_id: (await memberWithSessions(db, secret, { role: 'CUSTOMER' })).id, to_id: seller.id, updated_at: at });
    }
    expect(await rows('leads')).toHaveLength(9);
    // A background look may fall into one of the two.
    expect(Math.abs((await asked()) - before)).toBeLessThan(4);
  });
});
