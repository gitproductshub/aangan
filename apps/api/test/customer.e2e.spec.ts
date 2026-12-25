import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { encryptText } from '../src/common/crypto.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;

// Customer panel, start (P5 Mode switch + Onboarding; Phase 3.1).
describe('Customer panel start (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let config: ReturnType<typeof testConfig>;
  let customer: Person;
  let other: Person;
  let broker: Person;
  let admin: Person;
  const city = `Zq${randomUUID().replace(/[^a-z]/g, '').padEnd(8, 'x').slice(0, 8)}`;
  const get = (path: string, who: Person | null = customer) => {
    const r = request(app.getHttpServer()).get(`/api/v1/${path}`);
    return who ? r.set('Cookie', who.cookies[0] ?? '') : r;
  };
  const post = (path: string, body: object = {}, who: Person = customer) =>
    request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const start = async (who: Person = customer) => (await get('customer/start', who).expect(200)).body;

  beforeAll(async () => {
    config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    const make = (role: string) => memberWithSessions(db, config.hashSecret, { role, name: 'Kiran Vyas' });
    [customer, other, broker, admin] = [await make('CUSTOMER'), await make('CUSTOMER'), await make('BROKER'), await make('SUPER_ADMIN')];
    await db.query('UPDATE users SET city = $2, phone_encrypted = $3 WHERE id = $1', [customer.id, city, encryptText(config.hashSecret, 'phone', '+919800003210')]);
  });
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('first time: the questions are open, with what the registration knows; the phone is never shown in full', async () => {
    expect(await start()).toEqual({ guide: true, kinds: [], mode: 'BUY', city, phoneMasked: '+91 98••••3210' });
  });

  it('only a logged-in customer; the other roles have no such panel', async () => {
    await get('customer/start', null).expect(401);
    for (const who of [broker, admin]) await get('customer/start', who).expect(403);
    await post('customer/mode', { mode: 'SELL' }, broker).expect(403);
  });

  it('the answers are kept, the questions are over; only this customer changes', async () => {
    await post('customer/answers', { kinds: ['SELLER', 'FARMER'], city: `  ${city}  `, mode: 'SELL' }).expect(204);
    expect(await start()).toMatchObject({ guide: false, kinds: ['SELLER', 'FARMER'], mode: 'SELL', city });
    // The same city: nothing changed in the profile, so nothing is logged; another one is.
    const logged = async () => (await db.query(`SELECT count(*)::int AS n FROM audit_logs WHERE entity_id = $1 AND action = 'account.profile_update'`, [customer.id])).rows[0].n;
    expect(await logged()).toBe(0);
    await post('customer/answers', { kinds: ['SELLER'], city: 'Rajkot', mode: 'RENT' }).expect(204);
    expect(await start()).toMatchObject({ kinds: ['SELLER'], mode: 'RENT', city: 'Rajkot' });
    expect(await logged()).toBe(1);
    expect(await start(other)).toMatchObject({ guide: true, kinds: [], mode: 'BUY' });
  });

  it('wrong answers are refused', async () => {
    const right = { kinds: ['BUYER'], city: 'Junagadh', mode: 'BUY' };
    for (const wrong of [{ kinds: [] }, { kinds: ['BROKER'] }, { kinds: ['BUYER', 'BUYER'] }, { city: '1' }, { mode: 'GIFT' }, { userId: other.id }]) await post('customer/answers', { ...right, ...wrong }).expect(400);
    await post('customer/mode', { mode: 'buy' }).expect(400);
  });

  it('no Skip any more: who skipped before is asked again; the switch is remembered', async () => {
    await post('customer/skip', {}, other).expect(404);
    await post('customer/mode', { mode: 'RENT' }, other).expect(204);
    await db.query('UPDATE customer_profiles SET guide_over_at = now() WHERE user_id = $1', [other.id]);
    expect(await start(other)).toMatchObject({ guide: true, kinds: [], mode: 'RENT' });
  });

  it('Super Admin: kind of customer in the details and as a filter of the list (one question more is never asked)', async () => {
    await post('customer/answers', { kinds: ['BUYER', 'INDUSTRY'], city, mode: 'BUY' }).expect(204);
    expect((await get(`admin/members/${customer.id}`, admin).expect(200)).body.kinds).toEqual(['BUYER', 'INDUSTRY']);
    expect((await get(`admin/members/${broker.id}`, admin).expect(200)).body.kinds).toEqual([]);
    const ids = async (kind: string) => (await get(`admin/members?role=CUSTOMER&city=${city}&kind=${kind}`, admin).expect(200)).body.items.map((m: { id: string }) => m.id);
    expect(await ids('INDUSTRY')).toEqual([customer.id]);
    expect(await ids('FARMER')).toEqual([]);
    await get('admin/members?kind=NONE', admin).expect(400);
  });

  it('the lists of Super Admin for the forms: every member, only what is shown', async () => {
    await get('lists/CITY', null).expect(401);
    const id = randomUUID();
    const hidden = randomUUID();
    await db.query(`INSERT INTO list_entries (id, kind, name_en, name_gu, hidden_at) VALUES ($1, 'CITY', $2, 'ગામ', NULL), ($3, 'CITY', $4, NULL, now())`, [id, `${city} A`, hidden, `${city} B`]);
    await db.query(`INSERT INTO list_entries (id, kind, parent_id, name_en) VALUES ($1, 'AREA', $2, 'Station Road')`, [randomUUID(), id]);
    const cities = (await get('lists/CITY', broker).expect(200)).body;
    expect(cities).toContainEqual({ id, en: `${city} A`, hi: null, gu: 'ગામ', form: null });
    expect(cities.map((c: { id: string }) => c.id)).not.toContain(hidden);
    expect((await get(`lists/AREA?of=${id}`).expect(200)).body.map((a: { en: string }) => a.en)).toEqual(['Station Road']);
    expect((await get('lists/AREA').expect(200)).body).toEqual([]);
    await get('lists/OTHER').expect(400);
    await db.query('DELETE FROM list_entries WHERE parent_id = $1', [id]);
    await db.query('DELETE FROM list_entries WHERE id = ANY($1)', [[id, hidden]]);
  });
});
