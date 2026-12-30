import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { type INestApplication, RequestMethod } from '@nestjs/common';
import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ModulesContainer } from '@nestjs/core';
import type { StaffRight } from '@aangan/validation';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FOR_A_LOOK } from '../src/auth/look.service.js';
import { SessionGuard } from '../src/auth/session.guard.js';
import { createApp } from '../src/bootstrap.js';
import { encryptText } from '../src/common/crypto.js';
import { DatabaseService, type DbActor } from '../src/database/database.service.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const DAY = 86_400_000;
const CITY = randomUUID();
const FLAT = '01992000-0000-7000-8000-000000000101';
const WHY = 'He asked for it on the phone';
/** What may be seen while looking, read one by one: nothing of other people, no phone or email, nothing a broker or a company keeps for itself. */
const LOOKED_AT = [
  'GET account/consent', 'GET broker/profile', 'GET builder/company', 'GET builder/projects', 'GET builder/projects/:id', 'GET builder/projects/:id/plots', 'GET builder/projects/:id/units', 'GET builder/projects/:id/units/counts',
  'GET builder/projects/summary', 'GET customer/start', 'GET help-articles', 'GET lists/:kind', 'GET live', 'GET map/look', 'GET my-listings', 'GET my-listings/:id', 'GET my-listings/summary', 'GET my-tickets', 'GET my-tickets/:id', 'GET my-tickets/numbers',
  'GET properties', 'GET properties/:id', 'GET properties/saved', 'GET properties/seen', 'GET requirements', 'GET requirements/:id', 'GET vendor/services', 'GET vendor/shop', 'GET vendor/shop/stars', 'GET vendor/work',
];

describe('What staff do for one member (Phase 9.6, e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  const http = () => request(app.getHttpServer());
  const get = (path: string, cookie: string) => http().get(`/api/v1/${path}`).set('Cookie', cookie);
  const post = (path: string, who: Person | string, body: object = { reason: WHY }) => http().post(`/api/v1/${path}`).set('Cookie', typeof who === 'string' ? who : (who.cookies[0] ?? '')).set('Idempotency-Key', randomUUID()).send(body);
  const as = (who: { id: string }): DbActor => ({ kind: 'member', userId: who.id, role: 'STAFF' });
  const staff = (...rights: StaffRight[]) => staffWith(db, secret, ['members.view', ...rights], 'Agent Meena', 'OWN');
  const user = async (id: string) => (await db.query('SELECT * FROM users WHERE id = $1', [id])).rows[0];
  const log = async (id: string, action: string) => (await db.query('SELECT details FROM audit_logs WHERE entity_id = $1 AND action = $2 ORDER BY created_at DESC', [id, action])).rows.map((r) => r.details);
  const help = async (id: string, who: Person) => (await get(`care/members/${id}`, who.cookies[0]!).expect(200)).body.help;
  const pending = async (role = 'BROKER', more = '') => {
    const who = await memberWithSessions(db, secret, { role, status: 'PENDING' });
    if (more) await db.query(`UPDATE users SET ${more} WHERE id = $1`, [who.id]);
    return who;
  };
  const onDemo = async (days: number) => {
    const who = await memberWithSessions(db, secret, { role: 'BROKER', status: 'DEMO' });
    await db.query('UPDATE users SET demo_started_at = $2, demo_ends_at = $3 WHERE id = $1', [who.id, new Date(Date.now() - 10 * DAY), new Date(Date.now() + days * DAY)]);
    return who;
  };
  const put = async (owner: string, more: object = {}): Promise<string> => {
    const row = {
      id: randomUUID(), owner_id: owner, purpose: 'SELL', status: 'LIVE', type_id: FLAT, city_id: CITY, area_text: 'Zanzarda Road', address_encrypted: encryptText(secret, 'listing-address', 'B-402, Shanti Flats'),
      size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, sent_at: new Date(Date.now() - 5 * DAY), approved_at: new Date(), live_until: new Date(Date.now() + 50 * DAY), confirmed_at: new Date(), updated_at: new Date(), ...more,
    };
    await db.query(`INSERT INTO listings (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
    return row.id;
  };
  const cookieOf = (res: request.Response) => ((res.headers['set-cookie'] as unknown as string[]) ?? []).find((c) => c.startsWith('aangan_look='))!.split(';')[0]!;
  /** Both cookies: his own login and what he looks at. */
  const lookAt = async (by: Person, id: string) => `${by.cookies[0]}; ${cookieOf(await post(`care/members/${id}/look`, by).expect(204))}`;

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [CITY, `Help ${CITY.slice(0, 6)}`]);
  });
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('login help: every device logged out, Google unlinked; with a reason in the change log; never without the right', async () => {
    const who = await memberWithSessions(db, secret, { role: 'VENDOR', sessions: 2 });
    await db.query('UPDATE users SET google_subject_hash = $2 WHERE id = $1', [who.id, `g-${who.id}`]);
    const [agent, viewer] = [await staff('members.login'), await staff()];
    expect(await help(who.id, agent)).toEqual({ logOut: true, google: true, open: null, freeDays: null, suspend: false, openAgain: null, look: false, code: { sentAt: null, used: false, why: null, waitUntil: null } });
    expect(await help(who.id, viewer)).toEqual({ logOut: false, google: false, open: null, freeDays: null, suspend: false, openAgain: null, look: false, code: null });
    for (const path of ['log-out', 'google-off']) await post(`care/members/${who.id}/${path}`, viewer).expect(403);
    await post(`care/members/${who.id}/log-out`, agent, {}).expect(400);
    await get('my-tickets', who.cookies[0]!).expect(200);
    await post(`care/members/${who.id}/log-out`, agent).expect(204);
    for (const cookie of who.cookies) await get('my-tickets', cookie).expect(401);
    await post(`care/members/${who.id}/google-off`, agent).expect(204);
    expect((await user(who.id)).google_subject_hash).toBeNull();
    // Nothing left to unlink.
    await post(`care/members/${who.id}/google-off`, agent).expect(409);
    expect([await log(who.id, 'member.logout'), await log(who.id, 'member.google_off')]).toEqual([[{ devices: 'all', reason: WHY }], [{ reason: WHY }]]);
    // The database itself says no, also to somebody who has another right.
    const service = app.get(DatabaseService);
    expect(await service.run(as(viewer), (d) => d.$queryRaw`SELECT app_help_log_out(${who.id}::uuid) AS n`)).toEqual([{ n: null }]);
    await expect(service.run(as(agent), (d) => d.user.update({ where: { id: who.id }, data: { googleSubjectHash: null } }))).rejects.toThrow();
  });

  it('Pending to Active: with the demo of the role, a customer simply open; one with a warning or refused stays with Super Admin', async () => {
    const agent = await staff('members.activate');
    const [broker, customer, flagged, refused] = [await pending(), await pending('CUSTOMER'), await pending('BROKER', `review_flags = '{DEVICE_USED}'`), await pending('BROKER', 'rejected_at = now()')];
    expect([(await help(broker.id, agent)).open, (await help(flagged.id, agent)).open, (await help(refused.id, agent)).open]).toEqual(['YES', 'ADMIN', 'ADMIN']);
    await post(`care/members/${broker.id}/open`, await staff('members.demo')).expect(403);
    await post(`care/members/${broker.id}/open`, agent).expect(204);
    const open = await user(broker.id);
    expect([open.status, Math.round((open.demo_ends_at - Date.now()) / DAY)]).toEqual(['DEMO', 7]);
    expect((await db.query('SELECT count(*)::int AS n FROM demo_grants WHERE user_id = $1', [broker.id])).rows[0].n).toBe(1);
    await post(`care/members/${customer.id}/open`, agent).expect(204);
    expect(await user(customer.id)).toMatchObject({ status: 'ACTIVE', demo_ends_at: null });
    for (const id of [broker.id, flagged.id, refused.id]) await post(`care/members/${id}/open`, agent).expect(409);
    expect([await log(broker.id, 'member.approve'), await log(customer.id, 'member.approve')]).toEqual([[{ as: 'demo', days: 7, reason: WHY }], [{ as: 'active', reason: WHY }]]);
    // A business role is never opened without a demo, whatever the server asks.
    const other = await pending('BUILDER');
    expect(await app.get(DatabaseService).run(as(agent), (d) => d.$queryRaw`SELECT * FROM app_help_open(${other.id}::uuid, NULL::int, 'x')`)).toEqual([]);
  });

  it('free days: at most 7, once for a member whoever gives them; added to a demo that runs, from now when it is over', async () => {
    const [agent, second] = [await staff('members.demo'), await staff('members.demo')];
    const [running, over, active] = [await onDemo(3), await onDemo(-4), await memberWithSessions(db, secret)];
    expect([(await help(running.id, agent)).freeDays, (await help(active.id, agent)).freeDays]).toEqual(['YES', null]);
    for (const days of [0, 31, 2.5, null]) await post(`care/members/${running.id}/free-days`, agent, { days, reason: WHY }).expect(400);
    // More than Super Admin allows (7 from the start): the database says no.
    await post(`care/members/${running.id}/free-days`, agent, { days: 8, reason: WHY }).expect(409);
    // Two at the same moment: only one counts.
    const both = await Promise.all([agent, second].map((by) => post(`care/members/${running.id}/free-days`, by, { days: 5, reason: WHY })));
    expect(both.map((r) => r.status).sort()).toEqual([204, 409]);
    await post(`care/members/${over.id}/free-days`, agent, { days: 7, reason: WHY }).expect(204);
    const left = async (id: string) => Math.round(((await user(id)).demo_ends_at - Date.now()) / DAY);
    expect([await left(running.id), await left(over.id)]).toEqual([8, 7]);
    expect((await user(over.id)).status).toBe('DEMO');
    expect((await help(running.id, second)).freeDays).toBe('GIVEN');
    await post(`care/members/${active.id}/free-days`, agent, { days: 3, reason: WHY }).expect(409);
    expect(await log(over.id, 'member.free_days')).toEqual([{ days: 7, reason: WHY }]);
    // Nor again through a second account of his that was closed into this one.
    const main = await onDemo(2);
    await db.query(`UPDATE users SET status = 'CLOSED', merged_into_id = $2 WHERE id = $1`, [running.id, main.id]);
    expect((await help(main.id, agent)).freeDays).toBe('GIVEN');
    await post(`care/members/${main.id}/free-days`, agent, { days: 1, reason: WHY }).expect(409);
    // Not longer by asking the database directly.
    const third = await onDemo(1);
    expect(await app.get(DatabaseService).run(as(agent), (d) => d.$queryRaw`SELECT app_help_free_days(${third.id}::uuid, 30) AS until`)).toEqual([{ until: null }]);
  });

  it('suspend: at most 7 days, opens by itself; staff open again only what staff suspended; blocking there is not', async () => {
    const agent = await staff('members.suspend');
    const who = await onDemo(3);
    for (const days of [undefined, 31, 0]) await post(`care/members/${who.id}/suspend`, agent, { days, reason: WHY }).expect(400);
    await post(`care/members/${who.id}/suspend`, agent, { days: 8, reason: WHY }).expect(409);
    await post(`care/members/${who.id}/suspend`, agent, { days: 7, reason: WHY }).expect(204);
    const held = await user(who.id);
    expect([held.status, held.held_by_staff, Math.round((held.suspended_until - Date.now()) / DAY)]).toEqual(['SUSPENDED', true, 7]);
    expect(await help(who.id, agent)).toMatchObject({ suspend: false, openAgain: 'YES' });
    await post(`care/members/${who.id}/suspend`, agent, { days: 7, reason: WHY }).expect(409);
    await post(`care/members/${who.id}/open-again`, agent).expect(204);
    expect(await user(who.id)).toMatchObject({ status: 'DEMO', held_by_staff: false, suspended_until: null });
    // The days are over: open by itself, like with Super Admin.
    await post(`care/members/${who.id}/suspend`, agent, { days: 1, reason: WHY }).expect(204);
    await db.query(`UPDATE users SET suspended_until = now() - interval '1 minute' WHERE id = $1`, [who.id]);
    expect((await get(`care/members/${who.id}`, agent.cookies[0]!)).body.status).toBe('DEMO');
    // Suspended or blocked by Super Admin: not his to open.
    const admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    for (const to of ['suspend', 'block']) {
      const other = await memberWithSessions(db, secret);
      await post(`care/members/${other.id}/suspend`, agent, { days: 3, reason: WHY }).expect(204);
      if (to === 'suspend') await post(`admin/members/${other.id}/restore`, admin).expect(204);
      await post(`admin/members/${other.id}/${to}`, admin).expect(204);
      expect(await help(other.id, agent)).toMatchObject({ suspend: false, openAgain: to === 'suspend' ? 'ADMIN' : null });
      await post(`care/members/${other.id}/open-again`, agent).expect(409);
    }
    expect(await log(who.id, 'member.suspend')).toHaveLength(2);
  });

  it('test staff help only test members, real staff only real ones; nobody of the team is a member', async () => {
    const all = await staff('members.login', 'members.suspend', 'members.demo', 'members.activate', 'members.view_as');
    const test = (await db.query(`SELECT id FROM users WHERE is_test AND role = 'VENDOR' LIMIT 1`)).rows[0].id as string;
    for (const id of [test, all.id, randomUUID()]) {
      await post(`care/members/${id}/log-out`, all).expect(409);
      await post(`care/members/${id}/suspend`, all, { days: 1, reason: WHY }).expect(409);
      await post(`care/members/${id}/look`, all).expect(404);
    }
  });

  describe('"View as user"', () => {
    /** Every route behind the login, with its marks. */
    const routes = () => {
      const all: { route: string; method: string; path: string; marked: boolean }[] = [];
      for (const module of app.get(ModulesContainer).values()) {
        for (const { metatype } of module.controllers.values()) {
          if (!metatype) continue;
          for (const name of Object.getOwnPropertyNames(metatype.prototype)) {
            const handler = metatype.prototype[name] as object;
            const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
            const guards: unknown[] = [...(Reflect.getMetadata(GUARDS_METADATA, metatype) ?? []), ...(method === undefined ? [] : (Reflect.getMetadata(GUARDS_METADATA, handler) ?? []))];
            if (method === undefined || !guards.includes(SessionGuard)) continue;
            const path = [Reflect.getMetadata(PATH_METADATA, metatype), Reflect.getMetadata(PATH_METADATA, handler)].filter((x) => x && x !== '/').join('/');
            all.push({ route: `${RequestMethod[method]} ${path}`, method: RequestMethod[method].toLowerCase(), path, marked: Reflect.getMetadata(FOR_A_LOOK, handler) === true });
          }
        }
      }
      return all;
    };

    it('only the reviewed pages answer; everything else, and every change, is refused, whatever the role of the member', async () => {
      expect(routes().filter((r) => r.marked).map((r) => r.route).sort()).toEqual([...LOOKED_AT].sort());
      const by = await staff('members.view_as');
      const wrong: string[] = [];
      for (const role of ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR']) {
        const who = await memberWithSessions(db, secret, { role });
        const cookie = await lookAt(by, who.id);
        for (const { route, method, path, marked } of routes()) {
          if (route === 'GET live' || /^POST auth\/(look\/end|logout)$/.test(route)) continue;
          const url = path.replace(':kind', 'CITY').replace(/:\w+/g, randomUUID());
          const res = await (http() as unknown as Record<string, (p: string) => request.Test>)[method]!(`/api/v1/${url}${{ 'help-articles': '?lang=en', properties: '?purpose=SELL' }[url] ?? ''}`).set('Cookie', cookie);
          // Marked: his own role decides, as for himself; never an error of the server.
          if (marked ? ![200, 403, 404].includes(res.status) || res.body.code === 'LOOK_ONLY' : res.status !== 403 || res.body.code !== 'LOOK_ONLY') wrong.push(`${role} ${route} ${res.status} ${res.body.code}`);
        }
      }
      expect(wrong).toEqual([]);
    }, 120_000);

    it('who it is on the screen: his name and state, the email short, the end; ended, over, or without the own login it is worth nothing', async () => {
      const by = await staff('members.view_as');
      const who = await memberWithSessions(db, secret, { role: 'VENDOR', name: 'Kiran Joshi' });
      const cookie = await lookAt(by, who.id);
      const session = async (c: string) => (await get('auth/session', c).expect(200)).body.member;
      const seen = await session(cookie);
      expect(seen).toMatchObject({ id: who.id, fullName: 'Kiran Joshi', role: 'VENDOR', status: 'ACTIVE', sessionKind: 'admin', rights: [], look: { until: expect.any(String) } });
      expect(JSON.stringify(seen)).not.toContain(who.id.concat('@'));
      expect(new Date(seen.look.until).getTime() - Date.now()).toBeLessThanOrEqual(15 * 60_000);
      const only = cookie.split('; ')[1]!;
      expect(await session(only)).toBeNull();
      // Somebody else's login with this cookie: himself.
      expect((await session(`${(await staff('members.view_as')).cookies[0]}; ${only}`)).role).toBe('STAFF');
      await post('auth/look/end', cookie, {}).expect(204);
      expect(await session(cookie)).toMatchObject({ id: by.id, role: 'STAFF' });
      expect([await log(who.id, 'member.look'), (await log(who.id, 'member.look_end')).length]).toEqual([[{ reason: WHY }], 1]);
      // The 15 minutes are over: a tap that was meant for the member's screen is not done as himself.
      const again = await lookAt(by, who.id);
      await db.query('UPDATE member_looks SET created_at = created_at - interval \'20 minutes\', ends_at = ends_at - interval \'20 minutes\' WHERE by_id = $1', [by.id]);
      expect((await post(`care/members/${who.id}/talks`, again, { kind: 'NOTE', words: 'Written too late' }).expect(409)).body.code).toBe('LOOK_OVER');
      // "Log out" on the member's screen ends only the looking.
      const third = await lookAt(by, who.id);
      await post('auth/logout', third, {}).expect(204);
      expect((await session(by.cookies[0]!)).id).toBe(by.id);
      // The right is taken away in the middle.
      const fourth = await lookAt(by, who.id);
      await db.query(`UPDATE staff_roles SET rights = '{members.view}' WHERE id = (SELECT staff_role_id FROM users WHERE id = $1)`, [by.id]);
      expect((await session(fourth)).id).toBe(by.id);
      await post(`care/members/${who.id}/look`, by).expect(403);
      await post(`care/members/${who.id}/look`, await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' })).expect(403);
    });

    it('his own properties as he sees them, but never the private stock of a broker; the member notices nothing', async () => {
      const by = await staff('members.view_as');
      const broker = await memberWithSessions(db, secret, { role: 'BROKER' });
      const [shown, secretOne] = [await put(broker.id), await put(broker.id, { off_website: true })];
      const cookie = await lookAt(by, broker.id);
      const ids = async (c: string) => ((await get('my-listings', c).expect(200)).body.items as { id: string }[]).map((l) => l.id).sort();
      expect(await ids(broker.cookies[0]!)).toEqual([shown, secretOne].sort());
      expect(await ids(cookie)).toEqual([shown]);
      await get(`my-listings/${shown}`, cookie).expect(200);
      await get(`my-listings/${secretOne}`, cookie).expect(404);
      const before = (await db.query('SELECT last_seen_at FROM sessions WHERE user_id = $1', [broker.id])).rows;
      expect(before).toHaveLength(1);
      expect((await db.query('SELECT count(*)::int AS n FROM devices WHERE user_id = $1', [broker.id])).rows[0].n).toBe(1);
    });

    it('the database: while looking nothing can be written, and every private table is empty, also for the system', async () => {
      const { rows } = await db.query(`SELECT tablename FROM pg_policies WHERE policyname LIKE '%_not_for_a_look' AND permissive = 'RESTRICTIVE' AND cmd IN ('ALL', 'SELECT')`);
      const shut = rows.map((r) => r.tablename as string);
      for (const { tablename } of (await db.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND (tablename LIKE 'broker\\_%' OR tablename LIKE 'locker\\_%' OR tablename LIKE 'agreement%' OR tablename IN ('lands', 'project_money', 'project_leads', 'enquiries')) AND tablename NOT IN ('broker_profiles', 'broker_areas')`)).rows) expect(shut).toContain(tablename);
      const who = await memberWithSessions(db, secret, { role: 'BROKER' });
      await db.query('BEGIN');
      await db.query(`SELECT set_config('role', 'aangan_app', true), set_config('app.system', 'on', true), set_config('app.looking', 'on', true), set_config('transaction_read_only', 'on', true)`);
      const readable = (await db.query(`SELECT t FROM unnest($1::text[]) t WHERE has_table_privilege('aangan_app', t, 'SELECT')`, [shut])).rows.map((r) => r.t as string);
      expect(readable.length).toBeGreaterThan(30);
      for (const table of readable) if (table !== 'listings') expect([table, (await db.query(`SELECT 1 FROM ${table} LIMIT 1`)).rowCount]).toEqual([table, 0]);
      await expect(db.query('UPDATE users SET full_name = full_name WHERE id = $1', [who.id])).rejects.toThrow('read-only');
      await db.query('ROLLBACK');
    });
  });
});
