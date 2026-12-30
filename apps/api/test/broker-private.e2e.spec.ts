import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { encryptText } from '../src/common/crypto.js';
import { DatabaseService } from '../src/database/database.service.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const FLAT = '01992000-0000-7000-8000-000000000101';
const CITY = '01992000-0000-7000-8000-000000000301';
const WHY = 'The police asked in writing, letter 14';
const KEY = 'broker.private';
/** What nobody else may ever read. */
const SECRET = /Zaverchand|9825011111|Kalwa|Ratnasagar|Meet him|Nirmala|9825022222|Token at/;
/** Every page of his private book. */
const PAGES = ['broker/diary/contacts', 'broker/diary/notes?show=NOTES', 'broker/diary/reminders', 'broker/diary/property', 'broker/diary/files', 'broker/customers', 'broker/customers/day', 'broker/customers/number', 'broker/deals?show=ALL', 'broker/deals/summary'];
const TABLES = ['broker_customers', 'broker_customer_notes', 'broker_visits', 'broker_deals', 'broker_deal_payments', 'broker_contacts', 'broker_properties', 'broker_notes', 'broker_files'];

// "Broker Private Data" (V3-10; Phase 10.8): shut from the start, for everybody, on the server and in the database; these tests came before the code.
describe('Super Admin and the private data of a broker (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let broker: Person;
  let other: Person;
  const http = () => request(app.getHttpServer());
  const cookieOf = (who: Person | string) => (typeof who === 'string' ? who : (who.cookies[0] ?? ''));
  const get = (path: string, who: Person | string) => http().get(`/api/v1/${path}`).set('Cookie', cookieOf(who));
  const post = (path: string, who: Person | string, body: object = {}) => http().post(`/api/v1/${path}`).set('Cookie', cookieOf(who)).set('Idempotency-Key', randomUUID()).send(body);
  const turn = (to: { on: boolean; all?: boolean; ids?: string[] }, who: Person | string = admin) => post('admin/private-data', who, { all: false, ids: [], reason: WHY, ...to });
  const look = (id: string, who: Person = admin, more: object = { private: true }) => post(`admin/members/${id}/look`, who, { reason: WHY, ...more });
  const both = (res: request.Response, who: Person = admin) => `${who.cookies[0]}; ${((res.headers['set-cookie'] as unknown as string[]) ?? []).find((c) => c.startsWith('aangan_look='))!.split(';')[0]!}`;
  const log = async (id: string, action: string) => (await db.query('SELECT details, actor_user_id FROM audit_logs WHERE entity_id = $1 AND action = $2 ORDER BY created_at DESC', [id, action])).rows;
  const fill = async (who: Person) => {
    const contact = (await post('broker/diary/contacts', who, { kind: 'OWNER', name: 'Zaverchand Malaviya', phone: '9825011111' }).expect(200)).body.id;
    await post('broker/diary/property', who, { purpose: 'SELL', typeId: FLAT, place: 'Kalwa Chowk', address: 'B-402, Ratnasagar Flats', price: 4_500_000, size: 1200, unit: 'SQFT', bhk: 3, note: null, contactId: contact, owner: null }).expect(200);
    await post('broker/diary/notes', who, { text: 'Meet him about the papers', remindAt: null, contactId: contact, propertyId: null }).expect(200);
    const customer = (await post('broker/customers', who, { name: 'Nirmala Ben', phone: '9825022222', purpose: 'SELL', typeId: null, areaText: null, bhk: null, max: null }).expect(200)).body.id as string;
    await db.query(`INSERT INTO listings (id, owner_id, purpose, status, type_id, city_id, area_text, address_encrypted, size, unit, price, bhk, off_website, sent_at, approved_at, live_until, confirmed_at, updated_at)
      VALUES ($1, $2, 'SELL', 'LIVE', $3, $4, 'Joshipura', $5, 1000, 'SQFT', 4500000, 3, true, now(), now(), now() + interval '50 days', now(), now())`, [randomUUID(), who.id, FLAT, CITY, encryptText(secret, 'listing-address', 'A-1')]);
    return { contact, customer };
  };

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
  });
  beforeEach(async () => {
    [admin, broker, other] = [await memberWithSessions(db, secret, { role: 'SUPER_ADMIN', name: 'Owner' }), await memberWithSessions(db, secret, { role: 'BROKER', name: 'Hiren Joshi' }), await memberWithSessions(db, secret, { role: 'BROKER' })];
    await turn({ on: false }).expect(204);
  });
  afterAll(async () => {
    await db.query('DELETE FROM platform_settings WHERE key = $1', [KEY]);
    await db.end();
    await app.close();
  });

  it('off from the start: no private look opens, "View as user" shows nothing of it, and the database gives no row', async () => {
    await db.query('DELETE FROM platform_settings WHERE key = $1', [KEY]);
    await fill(broker);
    expect((await get('admin/private-data', admin).expect(200)).body).toEqual({ on: false, all: false, brokers: [] });
    expect((await look(broker.id).expect(409)).body.code).toBe('PRIVATE_SHUT');
    const seen = both(await look(broker.id, admin, {}).expect(204));
    for (const path of PAGES) expect((await get(path, seen)).body.code, path).toBe('LOOK_ONLY');
    // Even a row of a look that says "private" opens nothing while the switch is off.
    for (const table of TABLES) {
      await db.query('BEGIN');
      await db.query(`SELECT set_config('role', 'aangan_app', true), set_config('app.user_id', $1, true), set_config('app.role', 'SUPER_ADMIN', true)`, [admin.id]);
      const { rows } = await db.query(`SELECT count(*)::int AS n FROM ${table}`);
      await db.query('ROLLBACK');
      expect(rows[0].n, table).toBe(0);
    }
    await expect(
      app.get(DatabaseService).run({ kind: 'member', userId: admin.id, role: 'SUPER_ADMIN' }, (t) =>
        t.memberLook.create({ data: { id: randomUUID(), tokenHash: randomUUID(), sessionId: admin.sessionIds[0]!, byId: admin.id, userId: broker.id, private: true, endsAt: new Date(Date.now() + 60_000) } }),
      ),
    ).rejects.toThrow();
  });

  it('only Super Admin, with the authenticator code and a reason; the change stands in the log; staff never, with no right', async () => {
    const staff = await staffWith(db, secret, ['members.view', 'members.view_as', 'members.suspend']);
    for (const who of [staff, broker]) {
      await get('admin/private-data', who).expect(403);
      await get('admin/private-data/looks', who).expect(403);
      await turn({ on: true, all: true }, who).expect(403);
      await look(broker.id, who).expect(403);
    }
    await post('admin/private-data', admin, { on: true, all: true, ids: [] }).expect(400);
    const late = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '1 hour' WHERE user_id = $1`, [late.id]);
    expect((await turn({ on: true, all: true }, late).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    // On, but for nobody: that is a mistake. A customer has nothing private.
    expect((await turn({ on: true }).expect(400)).body.code).toBe('PRIVATE_NOBODY');
    expect((await turn({ on: true, ids: [(await memberWithSessions(db, secret, { role: 'CUSTOMER' })).id] }).expect(400)).body.code).toBe('PRIVATE_NOBODY');
    await turn({ on: true, ids: [broker.id] }).expect(204);
    expect((await get('admin/private-data', admin).expect(200)).body).toMatchObject({ on: true, all: false, brokers: [{ id: broker.id, name: 'Hiren Joshi' }] });
    const [line] = await log(KEY, 'broker.private.change');
    expect(line).toMatchObject({ actor_user_id: admin.id, details: { from: { on: false }, to: { on: true, all: false, ids: [broker.id] }, reason: WHY } });
    // Staff who look at this broker see as little as before, also when Super Admin may.
    const agent = await staffWith(db, secret, ['members.view', 'members.view_as']);
    const seen = both(await post(`care/members/${broker.id}/look`, agent, { reason: WHY, private: true }).then(async (r) => (r.status === 204 ? r : post(`care/members/${broker.id}/look`, agent, { reason: WHY }))), agent);
    for (const path of PAGES) expect((await get(path, seen)).body.code, path).toBe('LOOK_ONLY');
  });

  it('chosen brokers: his book opens to look at, nothing can be changed or taken along, another broker stays shut', async () => {
    const { contact, customer } = await fill(broker);
    await turn({ on: true, ids: [broker.id] }).expect(204);
    expect((await look(other.id).expect(409)).body.code).toBe('PRIVATE_SHUT');
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '1 hour' WHERE user_id = $1`, [admin.id]);
    expect((await look(broker.id).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    await db.query('UPDATE sessions SET two_factor_verified_at = now() WHERE user_id = $1', [admin.id]);
    const seen = both(await look(broker.id).expect(204));
    expect((await get('auth/session', seen).expect(200)).body.member).toMatchObject({ id: broker.id, look: { private: true } });
    for (const path of PAGES) await get(path, seen).expect(200);
    expect((await get('broker/diary/contacts', seen).expect(200)).body.items).toMatchObject([{ id: contact, name: 'Zaverchand Malaviya', phone: '9825011111' }]);
    expect((await get(`broker/diary/contacts/${contact}`, seen).expect(200)).body.name).toBe('Zaverchand Malaviya');
    expect((await get('broker/diary/property', seen).expect(200)).body.items[0]).toMatchObject({ place: 'Kalwa Chowk' });
    expect((await get(`broker/customers/${customer}`, seen).expect(200)).body).toMatchObject({ name: 'Nirmala Ben' });
    // The property he keeps off the website.
    expect((await get('my-listings', seen).expect(200)).body.items).toHaveLength(1);
    // Not the whole book as a file, and no change.
    expect((await get('broker/diary/export', seen).expect(403)).body.code).toBe('LOOK_ONLY');
    expect((await post(`broker/diary/contacts/${contact}/remove`, seen).expect(403)).body.code).toBe('LOOK_ONLY');
    expect((await post('broker/customers', seen, { name: 'X' }).expect(403)).body.code).toBe('LOOK_ONLY');
    expect(await log(broker.id, 'member.look_private')).toMatchObject([{ actor_user_id: admin.id, details: { reason: WHY } }]);
    expect((await get('admin/private-data/looks', admin).expect(200)).body.items[0]).toMatchObject({ broker: { id: broker.id, name: 'Hiren Joshi' }, by: 'Owner', reason: WHY });
    // Without his own login the second cookie is worth nothing, also not with another Super Admin's.
    const only = seen.split('; ')[1]!;
    const second = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    expect((await get('auth/session', `${second.cookies[0]}; ${only}`).expect(200)).body.member.id).toBe(second.id);
    expect(JSON.stringify((await get('broker/diary/contacts', `${other.cookies[0]}; ${only}`)).body)).not.toMatch(SECRET);
  });

  it('off again, or this broker taken off the list: the open look ends at that moment', async () => {
    await fill(broker);
    for (const shut of [{ on: false }, { on: true, ids: [other.id] }]) {
      await turn({ on: true, all: true }).expect(204);
      const seen = both(await look(broker.id).expect(204));
      await get('broker/diary/contacts', seen).expect(200);
      await turn(shut).expect(204);
      const after = await get('broker/diary/contacts', seen);
      expect([after.status, after.body.code]).toEqual([409, 'LOOK_OVER']);
      expect(JSON.stringify(after.body)).not.toMatch(SECRET);
    }
  });

  it('the database keeps the rule by itself: only this look, this broker, its 15 minutes, and only while the switch is on', async () => {
    await fill(broker);
    await turn({ on: true, ids: [broker.id] }).expect(204);
    both(await look(broker.id).expect(204));
    const { id } = (await db.query('SELECT id FROM member_looks WHERE by_id = $1 AND private', [admin.id])).rows[0];
    /** As the server asks while a look is open: the member's own id, `app.looking` and the look itself. */
    const seen = async (userId: string, lookId: string) => {
      await db.query('BEGIN');
      try {
        await db.query(`SELECT set_config('role', 'aangan_app', true), set_config('app.user_id', $1, true), set_config('app.role', 'BROKER', true), set_config('app.looking', 'on', true), set_config('app.look', $2, true)`, [userId, lookId]);
        return (await db.query('SELECT count(*)::int AS n FROM broker_contacts')).rows[0].n as number;
      } finally {
        await db.query('ROLLBACK');
      }
    };
    expect(await seen(broker.id, id)).toBe(1);
    expect([await seen(broker.id, ''), await seen(broker.id, randomUUID())]).toEqual([0, 0]);
    await fill(other);
    expect(await seen(other.id, id)).toBe(0);
    await db.query('UPDATE platform_settings SET value = $2 WHERE key = $1', [KEY, JSON.stringify({ on: false, all: true, ids: [broker.id] })]);
    expect(await seen(broker.id, id)).toBe(0);
    // On again: the look that ended stays ended.
    await turn({ on: true, all: true }).expect(204);
    expect(await seen(broker.id, id)).toBe(0);
    await look(broker.id).expect(204);
    const fresh = (await db.query('SELECT id FROM member_looks WHERE by_id = $1 AND private AND ended_at IS NULL', [admin.id])).rows[0].id;
    expect(await seen(broker.id, fresh)).toBe(1);
    await db.query(`UPDATE member_looks SET created_at = created_at - interval '20 minutes', ends_at = ends_at - interval '20 minutes' WHERE id = $1`, [fresh]);
    expect(await seen(broker.id, fresh)).toBe(0);
  });
});
