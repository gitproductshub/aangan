import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceLimitService } from '../src/auth/device-limit.service.js';
import { retiredEmailHash } from '../src/auth/retired-email.js';
import { TwoFactorService } from '../src/auth/two-factor.service.js';
import { createApp } from '../src/bootstrap.js';
import { LiveEvents } from '../src/live/live-events.js';
import { memberWithSessions, withWhy } from './session-helpers.js';
import { testConfig } from './test-config.js';

const OFF = { CUSTOMER: false, BROKER: false, BUILDER: false, DEVELOPER: false, VENDOR: false };
const DEVICES = { CUSTOMER: 2, BROKER: 1, BUILDER: 1, DEVELOPER: 1, VENDOR: 1 };

// Super Admin > Settings: Security, "Who changed what", Super Admins (V5-23, P1 Security; Phase 2.4).
describe('Super Admin security, change log, more Super Admins (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let config: ReturnType<typeof testConfig>;
  let admin: Awaited<ReturnType<typeof memberWithSessions>>;
  const http = () => request(app.getHttpServer());
  const get = (path: string, cookie = admin.cookies[0]) => http().get(`/api/v1/admin/${path}`).set('Cookie', cookie ?? '');
  const post = (path: string, body: object = {}, cookie = admin.cookies[0]) => http().post(`/api/v1/admin/${path}`).set('Cookie', cookie ?? '').send(withWhy(path, body));
  const stale = (minutes: number) => db.query(`UPDATE sessions SET two_factor_verified_at = now() - make_interval(mins => $2) WHERE user_id = $1`, [admin.id, minutes]);
  const word = () => randomUUID().slice(0, 8).replace(/[0-9]/g, 'x');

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
    await db.query(`DELETE FROM platform_settings WHERE key IN ('security.two_factor_roles', 'security.device_limits')`);
    await db.end();
    await app.close();
  });

  it('starts exactly as before: no role must have two-step login; customer 2 devices, the others 1 + 1', async () => {
    expect((await get('security').expect(200)).body).toEqual({ twoFactor: OFF, devices: DEVICES, defaults: { twoFactor: OFF, devices: DEVICES } });
  });

  it('"Reset to default" (owner, 24/12/2026): the starting values stay known after a change, and bring everything back', async () => {
    await post('security/devices', { ...DEVICES, BROKER: 4 }).expect(204);
    const changed = (await get('security').expect(200)).body;
    expect([changed.devices.BROKER, changed.defaults.devices]).toEqual([4, DEVICES]);
    await post('security/devices', changed.defaults.devices).expect(204);
    expect((await get('security').expect(200)).body.devices).toEqual(DEVICES);
    const row = (await get('audit?group=settings').expect(200)).body.items[0];
    expect(row).toMatchObject({ action: 'security.device_limits.change', facts: [{ what: 'devices', role: 'BROKER', from: '4', to: '1' }] });
  });

  it('two-step login per role: fresh check, only the 5 member roles, works at the next login, is in the log', async () => {
    const next = { ...OFF, BROKER: true };
    await stale(6);
    expect((await post('security/two-factor', next).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    await stale(0);
    for (const bad of [{ BROKER: 'yes' }, { STAFF: false }, { SUPER_ADMIN: false }]) await post('security/two-factor', { ...next, ...bad }).expect(400);
    await post('security/two-factor', { BROKER: true }).expect(400);
    await post('security/two-factor', next).expect(204);
    expect((await get('security').expect(200)).body.twoFactor).toEqual(next);
    const svc = app.get(TwoFactorService);
    expect([await svc.required('BROKER', null), await svc.required('VENDOR', null), await svc.required('STAFF', null)]).toEqual([true, false, true]);
    const row = (await get('audit?group=settings').expect(200)).body.items[0];
    expect(row).toMatchObject({ action: 'security.two_factor_roles.change', by: { id: admin.id, fullName: 'Owner One' }, on: null, facts: [{ what: 'twoFactor', role: 'BROKER', from: 'false', to: 'true' }] });
    await post('security/two-factor', OFF).expect(204);
    expect(await svc.required('BROKER', null)).toBe(false);
  });

  it('devices per role: 1 to 5; the new number is what a login asks for; nobody is logged out by the change', async () => {
    const member = await memberWithSessions(db, config.hashSecret, { role: 'CUSTOMER', sessions: 2 });
    for (const bad of [0, 6, 1.5, '2']) await post('security/devices', { ...DEVICES, BROKER: bad }).expect(400);
    await post('security/devices', { ...DEVICES, CUSTOMER: 1, BROKER: 3 }).expect(204);
    const limits = app.get(DeviceLimitService);
    expect(await Promise.all((['CUSTOMER', 'BROKER', 'VENDOR', 'STAFF', 'SUPER_ADMIN'] as const).map((r) => limits.of(r)))).toEqual([1, 3, 1, 1, 1]);
    expect((await db.query('SELECT 1 FROM sessions WHERE user_id = $1 AND revoked_at IS NULL', [member.id])).rowCount).toBe(2);
    const row = (await get('audit?group=settings').expect(200)).body.items[0];
    expect(row.facts).toEqual([
      { what: 'devices', role: 'CUSTOMER', from: '2', to: '1' },
      { what: 'devices', role: 'BROKER', from: '1', to: '3' },
    ]);
    await post('security/devices', DEVICES).expect(204);
  });

  it('change log: who, on whom, why; search by name; groups; logins are not changes; nothing private leaves', async () => {
    const tag = `Log${word()}`;
    const member = await memberWithSessions(db, config.hashSecret, { role: 'BROKER', name: `${tag} Patel` });
    await http().post('/api/v1/account/profile').set('Cookie', member.cookies[0] ?? '').send({ fullName: `${tag} Patel`, city: 'Junagadh' }).expect(204);
    await post(`members/${member.id}/suspend`, { reason: 'Wrong papers', days: 5 }).expect(204);
    await db.query(
      `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, entity_type, entity_id, details, created_at)
       VALUES (gen_random_uuid(), $1, 'BROKER', 'auth.login', 'session', 'x', '{}', now()),
              ('01999999-0000-7000-8000-${randomUUID().slice(-12)}', $1, 'BROKER', 'account.email_change', 'user', $1::text, '{"oldEmailEncrypted": "sealed-secret-text"}', now())`,
      [member.id],
    );
    const all = (await get(`audit?q=${tag}`).expect(200)).body;
    expect(all.total).toBe(3);
    expect(all.items.map((i: { action: string }) => i.action).sort()).toEqual(['account.email_change', 'account.profile_update', 'member.suspend']);
    expect(JSON.stringify(all)).not.toContain('sealed-secret-text');
    expect(JSON.stringify(all)).not.toContain('@example.com');
    const held = all.items.find((i: { action: string }) => i.action === 'member.suspend');
    expect(held).toMatchObject({
      by: { id: admin.id, role: 'SUPER_ADMIN' },
      on: { id: member.id, fullName: `${tag} Patel`, role: 'BROKER' },
      reason: 'Wrong papers',
      facts: [{ what: 'state', role: null, from: 'ACTIVE', to: 'SUSPENDED' }, { what: 'days', role: null, from: null, to: '5' }],
    });
    // Done to one's own account: the name stands once.
    expect(all.items.find((i: { action: string }) => i.action === 'account.profile_update')).toMatchObject({ by: { id: member.id }, on: null });
    expect((await get(`audit?q=${tag}&group=members`).expect(200)).body.total).toBe(1);
    expect((await get(`audit?q=${tag}&group=team`).expect(200)).body).toEqual({ items: [], nextCursor: null, total: 0 });
    await get('audit?group=logins').expect(400);
    await get('audit?limit=30').expect(400);
  });

  it('change log: the number of database questions does not grow with the rows (no N+1)', async () => {
    const count = async (limit: number) => {
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      await get(`audit?limit=${limit}`).expect(200);
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    for (let i = 0; i < 12; i++) {
      const m = await memberWithSessions(db, config.hashSecret, { role: 'VENDOR' });
      await post(`members/${m.id}/block`, { reason: 'Not real' }).expect(204);
    }
    // The log row of the last request is written after its answer.
    await new Promise((r) => setTimeout(r, 300));
    expect(await count(20)).toBe(await count(10));
  });

  it('a second Super Admin: a new email only, fresh check, logs in with the code, no password anywhere', async () => {
    const email = `sa-${randomUUID()}@example.com`;
    await stale(6);
    expect((await post('team/super-admins', { fullName: 'Second Admin', email }).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    await stale(0);
    await post('team/super-admins', { fullName: 'S', email: 'not-an-email' }).expect(400);
    await post('team/super-admins', { fullName: 'Second Admin', email, role: 'BROKER' }).expect(400);
    await post('team/super-admins', { fullName: 'Second Admin', email }).expect(204);
    // Taken, reserved by a member who changed away from it, or a throw-away address: the same plain answer.
    const member = await memberWithSessions(db, config.hashSecret);
    const reserved = `old-${randomUUID()}@example.com`;
    await db.query('INSERT INTO retired_emails (email_hash, user_id) VALUES ($1, $2)', [retiredEmailHash(config.hashSecret, reserved), member.id]);
    for (const used of [email.toUpperCase(), `t-${member.id}@example.com`, reserved, 'a@mailinator.com']) {
      expect((await post('team/super-admins', { fullName: 'Second Admin', email: used }).expect(409)).body.code).toBe('TEAM_EMAIL_USED');
    }
    const row = (await db.query('SELECT id, role, status, two_factor_enabled_at FROM users WHERE email = $1', [email])).rows[0];
    expect(row).toMatchObject({ role: 'SUPER_ADMIN', status: 'ACTIVE', two_factor_enabled_at: null });
    const list = (await get('team?limit=100').expect(200)).body;
    expect(list.items.find((p: { id: string }) => p.id === row.id)).toMatchObject({ fullName: 'Second Admin', email, open: true, twoFactorOn: false, lastSeenAt: null, me: false });
    const log = (await get('audit?group=team').expect(200)).body.items[0];
    expect(log).toMatchObject({ action: 'team.super_admin_add', by: { id: admin.id }, on: { id: row.id, fullName: 'Second Admin' } });
  });

  it('close and open the access of another Super Admin; never your own; a closed one opens nothing', async () => {
    const other = await memberWithSessions(db, config.hashSecret, { role: 'SUPER_ADMIN', name: 'Other Admin', sessions: 2 });
    expect((await post(`team/${admin.id}/close`, { reason: 'Leaving' }).expect(409)).body.code).toBe('TEAM_NOT_YOURSELF');
    const member = await memberWithSessions(db, config.hashSecret);
    expect((await post(`team/${member.id}/close`, { reason: 'A member' }).expect(409)).body.code).toBe('MEMBER_STATE_CHANGED');
    await post(`team/${other.id}/close`, {}).expect(400);
    const told: string[] = [];
    const off = app.get(LiveEvents).bus.subscribe(other.id, (e) => told.push(e));
    await get('team', other.cookies[0]).expect(200);
    await post(`team/${other.id}/close`, { reason: 'Left Aangan' }).expect(204);
    off();
    expect(told).toEqual(['session']);
    await get('team', other.cookies[0]).expect(401);
    // Even with a login (he may still log in to see "blocked"), every admin route stays shut.
    await db.query('UPDATE sessions SET revoked_at = NULL WHERE user_id = $1', [other.id]);
    expect((await get('team', other.cookies[0]).expect(403)).body.code).toBe('NOT_ALLOWED');
    expect((await post(`team/${admin.id}/close`, { reason: 'Revenge' }, other.cookies[0]).expect(403)).body.code).toBe('NOT_ALLOWED');
    expect((await post(`team/${other.id}/close`, { reason: 'Again' }).expect(409)).body.code).toBe('MEMBER_STATE_CHANGED');
    await post(`team/${other.id}/open`, { reason: 'Back again' }).expect(204);
    await get('team', other.cookies[0]).expect(200);
    const log = (await get('audit?group=team&limit=10').expect(200)).body.items;
    expect(log.slice(0, 2).map((i: { action: string; reason: string }) => [i.action, i.reason])).toEqual([['team.access_open', 'Back again'], ['team.access_close', 'Left Aangan']]);
  });

  it('two Super Admins close each other at the same moment: one of them stays', async () => {
    const [a, b] = [await memberWithSessions(db, config.hashSecret, { role: 'SUPER_ADMIN' }), await memberWithSessions(db, config.hashSecret, { role: 'SUPER_ADMIN' })];
    await Promise.all([post(`team/${b.id}/close`, { reason: 'You go' }, a.cookies[0]), post(`team/${a.id}/close`, { reason: 'No you go' }, b.cookies[0])]);
    expect((await db.query(`SELECT 1 FROM users WHERE id IN ($1, $2) AND status = 'ACTIVE'`, [a.id, b.id])).rowCount).toBe(1);
  });
});
