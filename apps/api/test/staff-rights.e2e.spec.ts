import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import { STAFF_RIGHTS, type StaffRight } from '@aangan/validation';
import { type INestApplication, RequestMethod } from '@nestjs/common';
import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ModulesContainer } from '@nestjs/core';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { STAFF_ROLE_DEFAULTS } from '../src/admin/staff-role-defaults.js';
import { SessionGuard } from '../src/auth/session.guard.js';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { DatabaseService, type DbActor } from '../src/database/database.service.js';
import { memberWithSessions, putAuthenticator, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;

/** Every route that a right opens for staff, looked at one by one (P7, V5-24; Phase 9.1). A route that is not here opens for no staff member. */
const STAFF_ROUTES: Partial<Record<StaffRight, string[]>> = {
  'members.view': ['GET care/members', 'GET care/members/:id', 'GET care/members/:id/talks', 'POST care/members/:id/number', 'POST care/members/:id/talks'],
  // The method, the keys, plans and prices are not here: only what came in, its bill, and "received / not received" (Phase 11.7).
  'finance.view': ['GET admin/payments', 'GET admin/payments/:id', 'GET admin/payments/:id/photo/:size', 'GET admin/payments/check', 'GET admin/payments/numbers', 'GET admin/payments/waiting', 'POST admin/payments/:id/found', 'POST admin/payments/:id/not-found'],
  'members.login': ['POST care/members/:id/code', 'POST care/members/:id/google-off', 'POST care/members/:id/log-out'],
  'members.activate': ['POST care/members/:id/open'],
  'members.demo': ['POST care/members/:id/free-days'],
  'members.suspend': ['POST care/members/:id/open-again', 'POST care/members/:id/suspend'],
  'members.view_as': ['POST care/members/:id/look'],
  'members.phone': ['GET admin/phone-changes', 'POST admin/phone-changes/:id/approve', 'POST admin/phone-changes/:id/number', 'POST admin/phone-changes/:id/refuse'],
  // A list and a page that more than one job needs: any of the four rights opens them.
  'listings.approve': ['GET admin/listings', 'GET admin/listings/:id', 'GET admin/listings/numbers', 'POST admin/listings/:id/approve', 'POST admin/listings/:id/reject', 'POST admin/listings/together'],
  'listings.edit': ['GET admin/listings', 'GET admin/listings/:id', 'GET admin/listings/numbers', 'GET help-listings/:id', 'POST admin/listings/:id/correct', 'POST admin/listings/:id/files', 'POST help-listings', 'POST help-listings/:id/files', 'POST help-listings/:id/files/:file/remove', 'POST help-listings/:id/files/:file/restore', 'POST help-listings/:id/files/order', 'POST help-listings/:id/remove', 'POST help-listings/:id/save', 'POST help-listings/:id/send'],
  'listings.status': ['GET admin/listings', 'GET admin/listings/:id', 'GET admin/listings/numbers', 'POST admin/listings/:id/end', 'POST admin/listings/:id/hide', 'POST admin/listings/:id/renew', 'POST admin/listings/:id/show', 'POST admin/listings/:id/sold', 'POST admin/listings/together/hide'],
  'listings.check': ['GET admin/checks/doubles', 'GET admin/checks/numbers', 'GET admin/checks/photos', 'GET admin/listings', 'GET admin/listings/:id', 'GET admin/listings/numbers', 'POST admin/checks/doubles/:id/different', 'POST admin/checks/doubles/:id/join', 'POST admin/checks/doubles/:id/remove', 'POST admin/checks/photos/:id/files/:file/remove', 'POST admin/checks/photos/:id/fine', 'POST admin/listings/:id/reports-done'],
  'verify.documents': ['GET admin/papers', 'GET admin/papers/:id', 'GET locker/open/:id', 'POST admin/papers/files/:id/look'],
  'complaints.work': ['GET complaints', 'GET complaints/:id', 'GET complaints/numbers', 'GET support-reports', 'GET tickets/person', 'POST admin/listings/:id/reports-done', 'POST complaints', 'POST complaints/:id/about', 'POST complaints/:id/decide', 'POST complaints/:id/send-on'],
  'content.help': ['GET help-content/articles', 'GET help-content/notices', 'GET help-content/replies', 'POST help-content/articles', 'POST help-content/articles/:id', 'POST help-content/articles/:id/shown', 'POST help-content/notices', 'POST help-content/notices/:id/end', 'POST help-content/replies', 'POST help-content/replies/:id', 'POST help-content/replies/:id/shown', 'POST help-content/translate'],
  'reports.view': ['GET support-reports'],
  'tickets.lead': ['GET support-reports'],
  'outreach.work': ['GET care/members/:id/talks', 'GET follow-up', 'GET follow-up/numbers', 'POST care/members/:id/number', 'POST care/members/:id/talks'],
  'tickets.work': ['GET support-reports', 'GET tickets', 'GET tickets/:id', 'GET tickets/:id/files/:file/:size', 'GET tickets/numbers', 'GET tickets/people', 'GET tickets/person', 'GET tickets/replies', 'POST tickets', 'POST tickets/:id/agreements', 'POST tickets/:id/agreements/:ask/open', 'POST tickets/:id/answer', 'POST tickets/:id/assign', 'POST tickets/:id/change', 'POST tickets/:id/merge', 'POST tickets/:id/messages/:message/files', 'POST tickets/:id/note', 'POST tickets/:id/number', 'POST tickets/:id/send-on', 'POST tickets/featured'],
  'verify.rera': ['GET admin/rera', 'POST admin/rera/:id/again', 'POST admin/rera/:id/approve', 'POST admin/rera/:id/refuse', 'POST admin/rera/:id/remove'],
  'verify.vendor': ['GET admin/shops', 'POST admin/shops/:id/again', 'POST admin/shops/:id/approve', 'POST admin/shops/:id/number', 'POST admin/shops/:id/refuse', 'POST admin/shops/:id/remove'],
};
/** Routes that name the role STAFF itself: every staff member, whatever the rights. */
const EVERY_STAFF = ['GET news', 'GET news/choices', 'GET news/numbers', 'GET staff/today', 'POST admin/2fa/confirm', 'POST news/choices', 'POST news/device', 'POST news/device/off', 'POST news/read'];
/** Tables a right of staff opens in the database, looked at one by one. Never here: the book of a broker, the land bank, money of a project, codes, sessions. */
const STAFF_TABLES = ['agreement_asks', 'complaints', 'demo_grants', 'help_articles', 'listing_doubles', 'listing_files', 'listing_reports', 'listings', 'locker_files', 'member_looks', 'member_talks', 'payments', 'phone_changes', 'problem_notices', 'ready_replies', 'rera_numbers', 'subscriptions', 'tickets', 'users', 'vendor_shops'];

describe('Rights of staff (Phase 9.1, e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  const ROLES = Object.keys(STAFF_ROLE_DEFAULTS);
  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Person | string) => http().get(`/api/v1/${path}`).set('Cookie', typeof who === 'string' ? who : (who.cookies[0] ?? ''));
  const post = (path: string, who: Person | string, body: object = {}) => http().post(`/api/v1/${path}`).set('Cookie', typeof who === 'string' ? who : (who.cookies[0] ?? '')).set('Idempotency-Key', randomUUID()).send(body);
  const as = (who: { id: string }): DbActor => ({ kind: 'member', userId: who.id, role: 'STAFF' });
  const staff = (rights: StaffRight[], name?: string) => staffWith(db, secret, rights, name);
  const phoneOf = () => `9${String(randomInt(0, 1e9)).padStart(9, '0')}`;
  const withPhone = async (role: string, name = 'Kiran Joshi') => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = phoneOf();
    await db.query('UPDATE users SET phone_hash = $2, phone_encrypted = $3 WHERE id = $1', [who.id, keyedHash(secret, 'phone', `+91${phone}`), encryptText(secret, 'phone', `+91${phone}`)]);
    return { ...who, phone };
  };
  const vendor = async () => {
    const who = await withPhone('VENDOR');
    const [name, address] = [`Shop ${who.id.slice(0, 8)}`, 'Zanzarda Road'];
    await db.query('INSERT INTO vendor_shops (id, user_id, name, address, updated_at) VALUES (gen_random_uuid(), $1, $2, $3, now())', [who.id, name, address]);
    const { rows } = await db.query(`INSERT INTO rera_numbers (id, user_id, kind, number, status) VALUES (gen_random_uuid(), $1, 'SHOP', $2, 'WAITING') RETURNING id`, [who.id, `${name}, ${address}`]);
    return { ...who, asked: rows[0].id as string };
  };
  /** Every route behind the login, with what its guards read. */
  const routes = () => {
    const all: { route: string; method: string; path: string; roles: string[] | undefined; rights: StaffRight[] | undefined }[] = [];
    for (const module of app.get(ModulesContainer).values()) {
      for (const { metatype } of module.controllers.values()) {
        if (!metatype) continue;
        for (const name of Object.getOwnPropertyNames(metatype.prototype)) {
          const handler = metatype.prototype[name] as object;
          const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
          if (method === undefined) continue;
          const guards: unknown[] = [...(Reflect.getMetadata(GUARDS_METADATA, metatype) ?? []), ...(Reflect.getMetadata(GUARDS_METADATA, handler) ?? [])];
          if (!guards.includes(SessionGuard)) continue;
          const of = <T>(key: string) => (Reflect.getMetadata(key, handler) ?? Reflect.getMetadata(key, metatype)) as T | undefined;
          const path = [Reflect.getMetadata(PATH_METADATA, metatype), Reflect.getMetadata(PATH_METADATA, handler)].filter((x) => x && x !== '/').join('/');
          all.push({ route: `${RequestMethod[method]} ${path}`, method: RequestMethod[method].toLowerCase(), path, roles: of('aangan:roles'), rights: of('aangan:staffRight') });
        }
      }
    }
    return all;
  };

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN', name: 'Owner One' });
  });
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('only the reviewed routes are open to staff, each with its right', () => {
    const open: Partial<Record<StaffRight, string[]>> = {};
    for (const { route, rights } of routes()) for (const right of rights ?? []) (open[right] ??= []).push(route);
    for (const list of Object.values(open)) list.sort();
    expect(open).toEqual(STAFF_ROUTES);
    expect(routes().filter((r) => r.roles?.includes('STAFF')).map((r) => r.route).sort()).toEqual(EVERY_STAFF);
  });

  it('only the reviewed tables have a rule for staff in the database', async () => {
    const { rows } = await db.query(`SELECT DISTINCT tablename AS name FROM pg_policies WHERE qual ~ 'app_staff_may|app_ticket_scope' OR with_check ~ 'app_staff_may|app_ticket_scope' ORDER BY 1`);
    expect(rows.map((r) => r.name)).toEqual(STAFF_TABLES);
  });

  it('every staff role x every route: without its right the server says no, with it the door opens', async () => {
    const list = routes().filter((r) => r.roles !== undefined && !r.roles.includes('STAFF'));
    expect(list.length).toBeGreaterThan(250);
    const people = new Map<string, Person>([['none', await staff([])]]);
    for (const key of ROLES) people.set(key, await staff(STAFF_ROLE_DEFAULTS[key]?.rights ?? []));
    const wrong: string[] = [];
    await Promise.all(
      [...people].map(async ([key, person]) => {
        for (const { route, method, path, rights } of list) {
          const res = await (http() as unknown as Record<string, (p: string) => request.Test>)[method]!(`/api/v1/${path.replace(/:\w+/g, randomUUID())}`).set('Cookie', person.cookies[0] ?? '');
          const may = rights?.some((right) => (STAFF_ROLE_DEFAULTS[key]?.rights ?? []).includes(right));
          if (may ? res.body.code === 'NOT_ALLOWED' || res.status >= 500 : res.status !== 403) wrong.push(`${key} ${route} ${res.status}`);
        }
      }),
    );
    expect(wrong).toEqual([]);
  }, 180_000);

  it('what P7 says staff can never do has no right at all, so nobody can tick it', () => {
    for (const word of ['price', 'plan', 'refund', 'payment', 'role', 'brand', 'export', 'security', 'control', 'delete', 'block', 'diary', 'private', 'land', 'agreement']) expect(STAFF_RIGHTS.filter((r) => r.includes(word))).toEqual([]);
  });

  it('the database: without a right no member; with one only what it is about; never the team; nothing for a closed access', async () => {
    const service = app.get(DatabaseService);
    const member = await withPhone('CUSTOMER');
    const seen = (who: { id: string }) => service.run(as(who), (d) => d.user.count({ where: { id: { in: [member.id, admin.id] } } }));
    const [none, analyst, viewer, phones] = [await staff([]), await staff(['reports.view']), await staff(['members.view']), await staff(['members.phone'])];
    expect(await Promise.all([none, analyst, viewer, phones].map(seen))).toEqual([0, 0, 1, 1]);
    const change = (who: { id: string }, data: object, id = member.id) => service.run(as(who), (d) => d.user.updateMany({ where: { id }, data }));
    expect((await change(viewer, { phoneVerifiedAt: null })).count).toBe(0);
    expect((await change(phones, { phoneVerifiedAt: null })).count).toBe(1);
    for (const data of [{ status: 'BLOCKED' }, { fullName: 'X' }, { email: 'x@example.com' }, { demoEndsAt: new Date() }, { twoFactorSecretEncrypted: 'x' }]) await expect(change(phones, data)).rejects.toThrow();
    // Nobody gives himself another role.
    const { rows } = await db.query(`SELECT id FROM staff_roles WHERE key = 'admin'`);
    await expect(change(phones, { staffRoleId: rows[0].id }, phones.id)).rejects.toThrow();
    // The things of the member that are no business of staff.
    const counts = await service.run(as(await staff([...STAFF_RIGHTS])), async (d) => [await d.session.count({ where: { userId: member.id } }), await d.device.count({ where: { userId: member.id } }), await d.auditLog.count()]);
    expect(counts).toEqual([0, 0, 0]);
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [viewer.id]);
    expect(await seen(viewer)).toBe(0);
  });

  it('a phone change: short numbers for staff, in full only by "Show number", and that is written down', async () => {
    const [member, agent] = [await withPhone('BROKER'), await staff(['members.phone'], 'Agent Meena')];
    const phone = phoneOf();
    await post('account/phone/ask', member, { phone }).expect(204);
    const { rows } = await db.query('SELECT id FROM phone_changes WHERE user_id = $1', [member.id]);
    const id = rows[0].id as string;
    const row = async (who: Person) => (await get(`admin/phone-changes?only=${id}`, who).expect(200)).body.items[0];
    const full = (p: string) => `+91 ${p.slice(0, 5)} ${p.slice(5)}`;
    expect(await row(admin)).toMatchObject({ oldPhone: full(member.phone), newPhone: full(phone) });
    expect(JSON.stringify(await row(agent))).not.toMatch(new RegExp(`${phone.slice(2, 6)}|${member.phone.slice(2, 6)}`));
    expect((await post(`admin/phone-changes/${id}/number`, agent).expect(200)).body).toEqual({ oldPhone: full(member.phone), newPhone: full(phone) });
    const log = (await get('admin/audit?group=members&limit=20', admin).expect(200)).body.items;
    expect(log[0]).toMatchObject({ action: 'member.phone_show', by: { id: agent.id, role: 'STAFF' }, on: { id: member.id } });
    expect(JSON.stringify(log)).not.toContain(phone);
    await post(`admin/phone-changes/${id}/approve`, agent).expect(204);
    expect((await get('admin/phone-changes?view=decided&limit=100', admin).expect(200)).body.items.find((r: { id: string }) => r.id === id)).toMatchObject({ decidedBy: 'Agent Meena' });
    // In the database too: the number that was asked stays, whoever decides.
    const other = await withPhone('BROKER');
    await post('account/phone/ask', other, { phone: phoneOf() }).expect(204);
    await expect(app.get(DatabaseService).run(as(agent), (d) => d.phoneChange.updateMany({ where: { userId: other.id }, data: { newPhoneHash: 'x', decidedBy: agent.id } }))).rejects.toThrow();
  });

  it('Home: counts only what the rights open', async () => {
    const { todo } = (await get('staff/today', await staff(['members.phone', 'verify.vendor'])).expect(200)).body;
    expect(todo.map((w: { kind: string }) => w.kind).sort()).toEqual(['phone', 'shop']);
    expect((await get('staff/today', await staff([])).expect(200)).body).toEqual({ todo: null, mine: null, team: null });
    await get('staff/today', admin).expect(403);
  });

  it('the badge of a shop: Verification Officer and Team Lead give it too, with the reason and the log; the right for RERA is not enough', async () => {
    const shop = await vendor();
    const officer = await staff(STAFF_ROLE_DEFAULTS.verification?.rights ?? [], 'Officer Asha');
    const rera = await staff(['verify.rera']);
    await get('admin/shops', rera).expect(403);
    const { items } = (await get(`admin/shops?only=${shop.asked}`, officer).expect(200)).body;
    expect(items[0].shop.phone).toMatch(/^\+91 \d\d••••\d{4}$/);
    expect((await post(`admin/shops/${shop.asked}/number`, officer).expect(200)).body.phone).toBe(`+91 ${shop.phone.slice(0, 5)} ${shop.phone.slice(5)}`);
    await expect(app.get(DatabaseService).run(as(rera), (d) => d.reraNumber.updateMany({ where: { id: shop.asked }, data: { status: 'VERIFIED' } })).then((r) => r.count)).resolves.toBe(0);
    await post(`admin/shops/${shop.asked}/approve`, officer).expect(204);
    await post(`admin/shops/${shop.asked}/remove`, officer, {}).expect(400);
    await post(`admin/shops/${shop.asked}/remove`, officer, { reason: 'Shop is closed' }).expect(204);
    const lead = await staff(STAFF_ROLE_DEFAULTS.lead?.rights ?? []);
    await post(`admin/shops/${shop.asked}/again`, lead).expect(204);
    const log = (await get('admin/audit?group=members&limit=20', admin).expect(200)).body.items.filter((r: { on: { id: string } | null }) => r.on?.id === shop.id);
    expect(log.map((r: { action: string; reason: string | null }) => [r.action, r.reason])).toEqual([['member.shop_give', null], ['member.shop_remove', 'Shop is closed'], ['member.shop_give', null], ['member.phone_show', null]]);
    // A fresh authenticator check stays for a badge.
    const second = await vendor();
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '6 minutes' WHERE user_id = $1`, [officer.id]);
    expect((await post(`admin/shops/${second.asked}/approve`, officer).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
  });

  describe('test staff ("Switch panel")', () => {
    const TEST = { agent: '01992900-0000-7000-8000-000000000006', officer: '01992900-0000-7000-8000-000000000063' };
    const open = async (id: string) => {
      const res = await post('admin/test-panel/open', admin, { id }).expect(204);
      return `${admin.cookies[0]}; ${String((res.headers['set-cookie'] as unknown as string[])[0]).split(';')[0]}`;
    };

    it('each has the rights of its role, and sees only test members; real staff never see a test member', async () => {
      const { rows } = await db.query(`SELECT u.id, u.full_name, r.key FROM users u JOIN staff_roles r ON r.id = u.staff_role_id WHERE u.is_test AND u.role = 'STAFF' ORDER BY u.id`);
      expect(rows.map((r) => [r.full_name, r.key])).toEqual([['Test Support Agent 1', 'support'], ['Test Support Agent 2', 'support'], ['Test Team Lead', 'lead'], ['Test Verification Officer', 'verification'], ['Test Finance Manager', 'finance'], ['Test Analyst', 'analyst'], ['Test Content Writer', 'content']]);
      for (const { id, key } of rows) {
        const cookie = await open(id);
        const rights = (await db.query('SELECT rights FROM staff_roles WHERE key = $1', [key])).rows[0].rights;
        expect((await get('auth/session', cookie).expect(200)).body.member).toMatchObject({ id, role: 'STAFF', test: true, rights });
      }
      const real = await withPhone('BROKER');
      const test = (await db.query(`SELECT id FROM users WHERE is_test AND role = 'BROKER' LIMIT 1`)).rows[0].id as string;
      const service = app.get(DatabaseService);
      const seen = (id: string) => service.run(as({ id }), async (d) => (await d.user.findMany({ where: { id: { in: [real.id, test] } }, select: { id: true } })).map((u) => u.id));
      expect(await seen(TEST.agent)).toEqual([test]);
      expect(await seen((await staff([...STAFF_RIGHTS])).id)).toEqual([real.id]);
      // Their lists too: the request of a real member is not there, and cannot be decided.
      await post('account/phone/ask', real, { phone: phoneOf() }).expect(204);
      const change = (await db.query('SELECT id FROM phone_changes WHERE user_id = $1', [real.id])).rows[0].id as string;
      const cookie = await open(TEST.agent);
      expect((await get('admin/phone-changes?limit=100', cookie).expect(200)).body).toMatchObject({ items: [], total: 0 });
      for (const path of ['number', 'approve']) await post(`admin/phone-changes/${change}/${path}`, cookie).expect(409);
    });

    it('a decision asks for the authenticator of the Super Admin behind it', async () => {
      const cookie = await open(TEST.officer);
      const code = await putAuthenticator(db, secret, admin.id);
      await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '6 minutes' WHERE id = $1`, [admin.sessionIds[0]]);
      expect((await post(`admin/shops/${randomUUID()}/approve`, cookie).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
      await post('admin/2fa/confirm', cookie, { code: '000000' }).expect(400);
      await post('admin/2fa/confirm', cookie, { code: code() }).expect(204);
      expect((await post(`admin/shops/${randomUUID()}/approve`, cookie).expect(409)).body.code).toBe('RERA_GONE');
    });
  });
});
