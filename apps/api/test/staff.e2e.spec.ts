import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { STAFF_RIGHTS } from '@aangan/validation';
import { STAFF_ROLE_DEFAULTS } from '../src/admin/staff-role-defaults.js';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { LiveEvents } from '../src/live/live-events.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;

// Staff, their roles and rights (P1 RBAC) and phone number changes (owner, 18 Dec 2026); Phase 2.5.
describe('Staff roles and phone number changes (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let config: ReturnType<typeof testConfig>;
  let admin: Person;
  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Person = admin) => http().get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, body: object = {}, who: Person = admin) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').send(body);
  const stale = (minutes: number, who = admin) => db.query(`UPDATE sessions SET two_factor_verified_at = now() - make_interval(mins => $2) WHERE user_id = $1`, [who.id, minutes]);
  const roleId = async (key: string) => (await db.query('SELECT id FROM staff_roles WHERE key = $1 OR name = $1', [key])).rows[0].id as string;
  const staff = async (key: string) => {
    const person = await memberWithSessions(db, config.hashSecret, { role: 'STAFF', name: 'Meena Staff' });
    await db.query('UPDATE users SET staff_role_id = $2 WHERE id = $1', [person.id, await roleId(key)]);
    return person;
  };
  const newPhone = () => `9${String(randomInt(0, 1e9)).padStart(9, '0')}`;
  const hash = (phone: string) => keyedHash(config.hashSecret, 'phone', `+91${phone}`);
  const withPhone = async (role = 'BROKER', status = 'ACTIVE') => {
    const phone = newPhone();
    const m = await memberWithSessions(db, config.hashSecret, { role, status });
    await db.query('UPDATE users SET phone_hash = $2, phone_encrypted = $3, phone_verified_at = now() WHERE id = $1', [m.id, hash(phone), encryptText(config.hashSecret, 'phone', `+91${phone}`)]);
    return { ...m, phone };
  };
  const rowOf = async (who: Person, view = 'waiting') => {
    const id = (await db.query('SELECT id FROM phone_changes WHERE user_id = $1 ORDER BY id DESC LIMIT 1', [who.id])).rows[0].id as string;
    const items = (await get(`admin/phone-changes?view=${view}&limit=100&end=1`).expect(200)).body.items as { id: string }[];
    return { id, row: items.find((r) => r.id === id) };
  };

  beforeAll(async () => {
    config = testConfig();
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, config.hashSecret, { role: 'SUPER_ADMIN', name: 'Owner One' });
  });
  beforeEach(() => stale(0));
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('starts with the roles of the PDF; only known rights; no role has the document locker, only the Team Lead "view as user"', async () => {
    const roles = (await get('admin/staff-roles').expect(200)).body as { key: string | null; rights: string[]; scope: string }[];
    const named = roles.filter((r) => r.key !== null);
    expect(named.map((r) => r.key)).toEqual(['admin', 'lead', 'support', 'verification', 'content', 'finance', 'analyst']);
    for (const r of named) for (const right of r.rights) expect(STAFF_RIGHTS).toContain(right);
    expect(named.filter((r) => r.rights.includes('verify.documents')).map((r) => r.key)).toEqual([]);
    expect(named.filter((r) => r.rights.includes('members.view_as')).map((r) => r.key)).toEqual(['lead']);
    expect(named.find((r) => r.key === 'analyst')?.rights).toEqual(['reports.view']);
  });

  it('"Reset to default" (owner, 24/12/2026): each role of the PDF knows how it came, exactly as the migrations made it; an own role has none', async () => {
    const sql = readFileSync(new URL('../prisma/migrations/20261224150000_staff_roles_phone_change/migration.sql', import.meta.url), 'utf8');
    const made = [...sql.matchAll(/\('[0-9a-f-]{36}', '(\w+)', '[^']+', '(\w+)', ARRAY\[([^\]]*)\]\)/g)].map(([, key, scope, rights]) => [key, { scope, rights: (rights ?? '').split(',').map((r) => r.replaceAll("'", '')) }]);
    expect(made).toHaveLength(7);
    // The Team Lead got the two badges with the staff panel (owner, 29/12/2026; migration 20270201000000), and "view as user" with his yes of 30/12/2026 (20270212000000).
    const came = Object.fromEntries(made) as typeof STAFF_ROLE_DEFAULTS;
    came.lead?.rights.push('verify.rera', 'verify.vendor', 'members.view_as');
    expect(came).toEqual(STAFF_ROLE_DEFAULTS);
    expect((await db.query(`SELECT rights FROM staff_roles WHERE key = 'lead'`)).rows[0].rights).toEqual(came.lead?.rights);
    type Role = { id: string; key: string | null; scope: string; rights: string[]; standard: { scope: string; rights: string[] } | null };
    const roles = async () => (await get('admin/staff-roles').expect(200)).body as Role[];
    for (const r of await roles()) expect(r.standard).toEqual(r.key ? STAFF_ROLE_DEFAULTS[r.key] : null);
    const finance = (await roles()).find((r) => r.key === 'finance');
    await post(`admin/staff-roles/${finance?.id}`, { name: 'Finance Manager', scope: 'OWN', rights: ['reports.view'] }).expect(204);
    await post(`admin/staff-roles/${finance?.id}`, { name: 'Finance Manager', ...finance?.standard }).expect(204);
    expect((await roles()).find((r) => r.key === 'finance')).toMatchObject(STAFF_ROLE_DEFAULTS.finance ?? {});
  });

  it('a new role: fresh check, own name, known rights only; changing it reaches its people at once and is in the log', async () => {
    const name = `Night desk ${randomUUID().slice(0, 6)}`;
    const body = { name, scope: 'OWN', rights: ['tickets.work'] };
    await stale(6);
    expect((await post('admin/staff-roles', body).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    await stale(0);
    for (const bad of [{ name: 'x' }, { scope: 'WORLD' }, { rights: ['prices.change'] }, { rights: ['tickets.work', 'tickets.work'] }, { key: 'admin' }]) await post('admin/staff-roles', { ...body, ...bad }).expect(400);
    await post('admin/staff-roles', body).expect(204);
    expect((await post('admin/staff-roles', { ...body, name: name.toUpperCase() }).expect(409)).body.code).toBe('STAFF_ROLE_NAME_USED');
    const person = await staff(name);
    expect((await get('auth/session', person).expect(200)).body.member.rights).toEqual(['tickets.work']);
    const told: string[] = [];
    const off = app.get(LiveEvents).bus.subscribe(person.id, (e) => told.push(e));
    await post(`admin/staff-roles/${await roleId(name)}`, { name, scope: 'ALL', rights: ['members.phone'] }).expect(204);
    off();
    expect(told).toEqual(['account']);
    expect((await get('auth/session', person).expect(200)).body.member.rights).toEqual(['members.phone']);
    const log = (await get('admin/audit?group=team').expect(200)).body.items[0];
    expect(log).toMatchObject({ action: 'staff_role.change', on: null, by: { id: admin.id } });
    expect(log.facts).toEqual([
      { what: 'staffRole', role: null, from: null, to: name },
      { what: 'scope', role: null, from: 'OWN', to: 'ALL' },
      { what: 'rightOn', role: null, from: null, to: 'members.phone' },
      { what: 'rightOff', role: null, from: null, to: 'tickets.work' },
    ]);
    // A role of the PDF keeps its name.
    const analyst = await roleId('analyst');
    await post(`admin/staff-roles/${analyst}`, { name: 'Something else', scope: 'ALL', rights: ['reports.view'] }).expect(204);
    expect((await db.query('SELECT name FROM staff_roles WHERE id = $1', [analyst])).rows[0].name).toBe('Analyst');
  });

  it('staff account: added with email + role, another role, access closed and opened, two-step login reset', async () => {
    const email = `st-${randomUUID()}@example.com`;
    await post('admin/staff', { fullName: 'Meena Joshi', email }).expect(400);
    await post('admin/staff', { fullName: 'Meena Joshi', email, roleId: randomUUID() }).expect(409);
    await post('admin/staff', { fullName: 'Meena Joshi', email, roleId: await roleId('support') }).expect(204);
    expect((await post('admin/staff', { fullName: 'Meena Joshi', email, roleId: await roleId('support') }).expect(409)).body.code).toBe('TEAM_EMAIL_USED');
    const { id } = (await db.query('SELECT id FROM users WHERE email = $1', [email])).rows[0];
    // Other tests leave more than one page of staff in the same database: page by page until he is found.
    const row = async (cursor = ''): Promise<{ roleId: string; open: boolean } | undefined> => {
      const { items, nextCursor } = (await get(`admin/staff?limit=100${cursor && `&cursor=${cursor}`}`).expect(200)).body;
      return items.find((p: { id: string }) => p.id === id) ?? (nextCursor ? row(nextCursor) : undefined);
    };
    expect(await row()).toMatchObject({ fullName: 'Meena Joshi', email, open: true, twoFactorOn: false, roleId: await roleId('support') });
    expect(JSON.stringify((await get('admin/team?limit=100').expect(200)).body)).not.toContain(id);
    await post(`admin/staff/${id}/role`, { roleId: await roleId('finance') }).expect(204);
    await post(`admin/staff/${id}/role`, { roleId: await roleId('finance') }).expect(409);
    expect((await row())?.roleId).toBe(await roleId('finance'));
    expect((await get('admin/audit?group=team').expect(200)).body.items[0]).toMatchObject({ action: 'team.staff_role', on: { id }, facts: [{ what: 'staffRole', from: 'support', to: 'finance' }] });
    // Nothing to reset yet; then a login with an authenticator that is gone.
    await post(`admin/staff/${id}/two-factor-reset`, { reason: 'Lost phone' }).expect(409);
    const other = await staff('support');
    await db.query(`UPDATE users SET two_factor_enabled_at = now(), two_factor_secret_encrypted = 'x' WHERE id = $1`, [other.id]);
    await post(`admin/staff/${other.id}/two-factor-reset`, { reason: 'Lost phone' }).expect(204);
    await get('auth/session', other).expect(200).then((r) => expect(r.body.member).toBeNull());
    expect((await db.query('SELECT two_factor_enabled_at FROM users WHERE id = $1', [other.id])).rows[0].two_factor_enabled_at).toBeNull();
    // Not for a Super Admin or a member.
    const second = await memberWithSessions(db, config.hashSecret, { role: 'SUPER_ADMIN' });
    await post(`admin/staff/${second.id}/two-factor-reset`, { reason: 'Try it' }).expect(409);
    await post(`admin/staff/${second.id}/role`, { roleId: await roleId('finance') }).expect(409);
    await post(`admin/team/${id}/close`, { reason: 'Left Aangan' }).expect(204);
    expect((await row())?.open).toBe(false);
    await post(`admin/team/${id}/open`, { reason: 'Came back' }).expect(204);
  });

  it('a staff role never opens more than its right; without a role nothing opens', async () => {
    const agent = await staff('support');
    const analyst = await staff('analyst');
    const none = await memberWithSessions(db, config.hashSecret, { role: 'STAFF' });
    await get('admin/phone-changes', agent).expect(200);
    for (const who of [analyst, none]) expect((await get('admin/phone-changes', who).expect(403)).body.code).toBe('NOT_ALLOWED');
    for (const path of ['members', 'approvals', 'staff', 'staff-roles', 'team', 'audit', 'security', 'demo/members']) await get(`admin/${path}`, agent).expect(403);
    await post('admin/staff', { fullName: 'Friend', email: `f-${randomUUID()}@example.com`, roleId: await roleId('admin') }, agent).expect(403);
    await db.query(`UPDATE users SET status = 'BLOCKED' WHERE id = $1`, [agent.id]);
    await get('admin/phone-changes', agent).expect(403);
  });

  it('phone change: asked once, approved by staff, the old number stays used, 90 days pause, everybody is told', async () => {
    const member = await withPhone();
    const agent = await staff('support');
    const phone = newPhone();
    expect((await get('account/profile', member).expect(200)).body.phoneChange).toEqual({ waiting: null, refused: null, nextAt: null });
    await post('account/phone/ask', { phone: '12345' }, member).expect(400);
    expect((await post('account/phone/ask', { phone: member.phone }, member).expect(409)).body.code).toBe('PHONE_SAME');
    const told: string[] = [];
    const off = app.get(LiveEvents).bus.subscribe(agent.id, (e) => told.push(e));
    await post('account/phone/ask', { phone }, member).expect(204);
    off();
    expect(told).toEqual(['approvals']);
    expect((await post('account/phone/ask', { phone: newPhone() }, member).expect(409)).body.code).toBe('PHONE_CHANGE_WAITING');
    const waiting = (await get('account/profile', member).expect(200)).body.phoneChange.waiting;
    expect(waiting).toBe(`+91 ${phone.slice(0, 2)}••••${phone.slice(6)}`);
    const { id, row } = await rowOf(member);
    expect(row).toMatchObject({ oldPhone: `+91 ${member.phone.slice(0, 5)} ${member.phone.slice(5)}`, newPhone: `+91 ${phone.slice(0, 5)} ${phone.slice(5)}`, otherAccount: false, approved: null });
    await stale(6, agent);
    expect((await post(`admin/phone-changes/${id}/approve`, {}, agent).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    await stale(0, agent);
    await post(`admin/phone-changes/${id}/approve`, {}, agent).expect(204);
    expect((await post(`admin/phone-changes/${id}/approve`).expect(409)).body.code).toBe('PHONE_CHANGE_GONE');
    const user = (await db.query('SELECT phone_hash, phone_verified_at FROM users WHERE id = $1', [member.id])).rows[0];
    expect(user).toEqual({ phone_hash: hash(phone), phone_verified_at: null });
    expect((await db.query('SELECT 1 FROM demo_grants WHERE phone_hash = $1', [hash(member.phone)])).rowCount).toBe(1);
    const state = (await get('account/profile', member).expect(200)).body.phoneChange;
    expect(state.waiting).toBeNull();
    expect(Math.round((Date.parse(state.nextAt) - Date.now()) / 86_400_000)).toBe(90);
    expect((await post('account/phone/ask', { phone: newPhone() }, member).expect(409)).body.code).toBe('PHONE_CHANGE_TOO_SOON');
    // Decided: Super Admin still sees the full numbers (owner rule 24/12/2026), staff only in part; who and when.
    const decided = (await rowOf(member, 'decided')).row;
    expect(decided).toMatchObject({ approved: true, decidedBy: 'Meena Staff', oldPhone: `+91 ${member.phone.slice(0, 5)} ${member.phone.slice(5)}`, newPhone: `+91 ${phone.slice(0, 5)} ${phone.slice(5)}` });
    const forStaff = (await get('admin/phone-changes?view=decided&limit=100&end=1', agent).expect(200)).body.items as { id: string; newPhone: string }[];
    expect(forStaff.find((r) => r.id === id)?.newPhone).toBe(waiting);
    const log = (await get('admin/audit?group=members').expect(200)).body;
    expect(log.items[0]).toMatchObject({ action: 'member.phone_change', by: { id: agent.id, role: 'STAFF' }, on: { id: member.id } });
    expect(JSON.stringify(log)).not.toContain(phone);
    await db.query(`UPDATE phone_changes SET decided_at = now() - interval '91 days' WHERE id = $1`, [id]);
    await post('account/phone/ask', { phone: newPhone() }, member).expect(204);
  });

  it('phone change: another account has the number = the member hears nothing, it cannot be approved; refused with a reason; taken back', async () => {
    const [member, other] = [await withPhone('CUSTOMER'), await withPhone('VENDOR', 'DEMO')];
    await post('account/phone/ask', { phone: other.phone }, member).expect(204);
    const { id, row } = await rowOf(member);
    expect(row).toMatchObject({ otherAccount: true });
    expect((await post(`admin/phone-changes/${id}/approve`).expect(409)).body.code).toBe('PHONE_TAKEN');
    expect((await rowOf(member)).row).toBeDefined();
    await post(`admin/phone-changes/${id}/refuse`, {}).expect(400);
    await post(`admin/phone-changes/${id}/refuse`, { reason: 'Number is not yours' }).expect(204);
    expect((await get('account/profile', member).expect(200)).body.phoneChange).toEqual({ waiting: null, refused: 'Number is not yours', nextAt: null });
    await post('account/phone/ask', { phone: newPhone() }, member).expect(204);
    await post('account/phone/take-back', {}, member).expect(204);
    expect((await post('account/phone/take-back', {}, member).expect(409)).body.code).toBe('PHONE_CHANGE_GONE');
    expect((await rowOf(member)).row).toBeUndefined();
    // Only accounts that work with Aangan now, and only people with a number.
    await post('account/phone/ask', { phone: newPhone() }, await withPhone('BROKER', 'PENDING')).expect(403);
    await post('account/phone/ask', { phone: newPhone() }, await staff('support')).expect(403);
  });

  it('two at the same moment: one request per member; one new number for one account', async () => {
    const [a, b] = [await withPhone(), await withPhone()];
    const asked = await Promise.all([post('account/phone/ask', { phone: newPhone() }, a), post('account/phone/ask', { phone: newPhone() }, a)]);
    expect(asked.map((r) => r.status).sort()).toEqual([204, 409]);
    await post('account/phone/take-back', {}, a).expect(204);
    const phone = newPhone();
    for (const m of [a, b]) await post('account/phone/ask', { phone }, m).expect(204);
    const ids = [(await rowOf(a)).id, (await rowOf(b)).id];
    const done = await Promise.all(ids.map((id) => post(`admin/phone-changes/${id}/approve`)));
    expect(done.map((r) => r.status).sort()).toEqual([204, 409]);
    expect((await db.query('SELECT 1 FROM users WHERE phone_hash = $1', [hash(phone)])).rowCount).toBe(1);
  });

  it('the lists ask the database the same number of questions for 10 and for 20 rows (no N+1)', async () => {
    for (let i = 0; i < 12; i++) {
      await post('account/phone/ask', { phone: newPhone() }, await withPhone()).expect(204);
      await staff('support');
    }
    const count = async (path: string) => {
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      await get(path).expect(200);
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    await new Promise((r) => setTimeout(r, 300));
    for (const path of ['admin/phone-changes?', 'admin/staff?']) expect(await count(`${path}limit=20`)).toBe(await count(`${path}limit=10`));
  });
});
