import 'reflect-metadata';
import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { retiredEmailHash } from '../src/auth/retired-email.js';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { HoldsService } from '../src/auth/holds.service.js';
import { LiveEvents } from '../src/live/live-events.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

// Super Admin's member tools (Phase 2.2; P1 Members, V5-23).
describe('Super Admin member tools (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let config: ReturnType<typeof testConfig>;
  let admin: Awaited<ReturnType<typeof memberWithSessions>>;
  const http = () => request(app.getHttpServer());
  const post = (path: string, body: object = {}, cookie = admin.cookies[0] ?? '') =>
    http().post(`/api/v1/admin/members/${path}`).set('Cookie', cookie).send(body);
  const detail = async (id: string) => (await http().get(`/api/v1/admin/members/${id}`).set('Cookie', admin.cookies[0] ?? '').expect(200)).body;
  const add = (role: string, status = 'ACTIVE', sessions = 1) => memberWithSessions(db, config.hashSecret, { role, status, sessions });
  const row = async (id: string) => (await db.query('SELECT * FROM users WHERE id = $1', [id])).rows[0];
  const loggedIn = async (cookie = '') => (await http().get('/api/v1/auth/me').set('Cookie', cookie)).status === 200;
  const audits = async (id: string) =>
    (await db.query(`SELECT action, details FROM audit_logs WHERE entity_type = 'user' AND entity_id = $1 ORDER BY id`, [id])).rows as { action: string; details: Record<string, string> }[];
  const listen = (id: string) => {
    const told: string[] = [];
    return { told, stop: app.get(LiveEvents).bus.subscribe(id, (e) => told.push(e)) };
  };
  /** The member changed the email from `old` to the one in use now, like Manage account does it. */
  const changedFrom = async (id: string, old: string) => {
    const changeId = randomUUID();
    await db.query('INSERT INTO retired_emails (email_hash, user_id) VALUES ($1, $2)', [retiredEmailHash(config.hashSecret, old), id]);
    await db.query(
      `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, entity_type, entity_id, details) VALUES ($1, $2, 'BROKER', 'account.email_change', 'user', $3, $4)`,
      [changeId, id, id, { oldEmailEncrypted: encryptText(config.hashSecret, 'audit-email', old) }],
    );
    return changeId;
  };
  const reserved = async (email: string) => (await db.query('SELECT user_id FROM retired_emails WHERE email_hash = $1', [retiredEmailHash(config.hashSecret, email)])).rows[0]?.user_id;

  beforeAll(async () => {
    config = testConfig();
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await add('SUPER_ADMIN');
  });
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('logout: one device, then all; the member\u2019s screens hear it at once; staff and strangers are untouchable', async () => {
    const m = await add('BROKER', 'ACTIVE', 3);
    const before = await detail(m.id);
    expect(before.devices).toHaveLength(3);
    expect(before.devices[0]).toEqual({ id: expect.any(String), kind: expect.stringMatching(/PHONE|COMPUTER/), label: 'Test', lastSeenAt: expect.any(String) });
    const computer = before.devices.find((d: { kind: string }) => d.kind === 'COMPUTER').id;
    const live = listen(m.id);
    await post(`${m.id}/logout`, { deviceId: computer }).expect(204);
    expect(await Promise.all(m.cookies.map(loggedIn))).toEqual([false, true, true]);
    await post(`${m.id}/logout`).expect(204);
    live.stop();
    expect(live.told).toEqual(['session', 'session']);
    expect(await Promise.all(m.cookies.map(loggedIn))).toEqual([false, false, false]);
    // Nothing left to end: no second line in the history.
    await post(`${m.id}/logout`).expect(204);
    expect((await audits(m.id)).map((a) => [a.action, a.details.devices])).toEqual([['member.logout', 'one'], ['member.logout', 'all']]);
    expect((await detail(m.id)).devices).toEqual([]);

    const [one, two] = [await add('BROKER'), await add('BROKER')];
    const device = (await detail(two.id)).devices[0].id;
    await post(`${one.id}/logout`, { deviceId: device }).expect(204);
    expect(await loggedIn(two.cookies[0])).toBe(true);
    const staff = await add('STAFF');
    await post(`${staff.id}/logout`).expect(404);
    expect(await loggedIn(staff.cookies[0])).toBe(true);
    await post(`${m.id}/logout`, { deviceId: 'x' }).expect(400);
  });

  it('two-step login reset: key and backup codes are gone, sessions stay; needs a reason; nothing to reset = said so', async () => {
    const m = await add('BROKER');
    await db.query(`UPDATE users SET two_factor_secret_encrypted = 'x', two_factor_enabled_at = now(), two_factor_failures = 3, two_factor_locked_until = now() + interval '9 minutes' WHERE id = $1`, [m.id]);
    await db.query(`INSERT INTO two_factor_backup_codes (user_id, code_hash) VALUES ($1, 'a'), ($1, 'b')`, [m.id]);
    await post(`${m.id}/2fa-reset`).expect(400);
    await post(`${m.id}/2fa-reset`, { reason: 'Phone is lost' }).expect(204);
    expect(await row(m.id)).toMatchObject({ two_factor_secret_encrypted: null, two_factor_enabled_at: null, two_factor_failures: 0, two_factor_locked_until: null });
    expect((await db.query('SELECT 1 FROM two_factor_backup_codes WHERE user_id = $1', [m.id])).rowCount).toBe(0);
    expect(await loggedIn(m.cookies[0])).toBe(true);
    expect((await detail(m.id)).history[0]).toMatchObject({ action: 'member.two_factor_reset', reason: 'Phone is lost' });
    expect((await post(`${m.id}/2fa-reset`, { reason: 'Phone is lost' }).expect(409)).body.code).toBe('MEMBER_STATE_CHANGED');
  });

  it('old email: given back after a lock; the new one is reserved instead, every login ends, account stays closed till opened', async () => {
    const m = await add('BROKER', 'SUSPENDED', 2);
    const now = `t-${m.id}@example.com`;
    const old = `old-${m.id}@example.com`;
    const changeId = await changedFrom(m.id, old);
    await db.query(`UPDATE users SET google_subject_hash = $2 WHERE id = $1`, [m.id, `g-${m.id}`]);
    expect((await detail(m.id)).oldEmails).toEqual([{ changeId, email: old, changedAt: expect.any(String) }]);
    // The change of another member is not this member's.
    const stranger = await add('BROKER');
    await post(`${stranger.id}/old-emails/${changeId}/give-back`, { reason: 'Not theirs' }).expect(409);
    await post(`${m.id}/old-emails/${changeId}/give-back`, { reason: 'Someone changed it' }).expect(204);
    expect(await row(m.id)).toMatchObject({ email: old, email_normalized: old, google_subject_hash: null, status: 'SUSPENDED' });
    expect([await reserved(old), await reserved(now)]).toEqual([undefined, m.id]);
    expect(await Promise.all(m.cookies.map(loggedIn))).toEqual([false, false]);
    const after = await detail(m.id);
    expect(after.oldEmails.map((e: { email: string }) => e.email)).toEqual([now]);
    expect(after.history[0]).toMatchObject({ action: 'member.email_back', reason: 'Someone changed it' });
    expect(JSON.stringify(await audits(m.id))).not.toContain(old);
    await post(`${m.id}/old-emails/${changeId}/give-back`, { reason: 'Once more' }).expect(409);

    const closed = await add('BROKER', 'CLOSED');
    const change = await changedFrom(closed.id, `old-${closed.id}@example.com`);
    await post(`${closed.id}/old-emails/${change}/give-back`, { reason: 'Closed one' }).expect(409);
  });

  it('old email: freed for a new account; an account that had its demo leaves the email in the demo memory', async () => {
    const hash = (email: string) => keyedHash(config.hashSecret, 'demo-email', email);
    for (const hadDemo of [true, false]) {
      const m = await add('BROKER');
      const old = `old-${m.id}@example.com`;
      const changeId = await changedFrom(m.id, old);
      if (hadDemo) await db.query(`INSERT INTO demo_grants (id, user_id, phone_hash, email_hash) VALUES ($1, $2, 'p', 'e')`, [randomUUID(), m.id]);
      const results = await Promise.all([1, 2].map(() => post(`${m.id}/old-emails/${changeId}/free`, { reason: 'Asked by phone' })));
      expect(results.map((r) => r.status).sort()).toEqual([204, 409]);
      expect(await reserved(old)).toBeUndefined();
      expect((await db.query('SELECT 1 FROM demo_grants WHERE email_hash = $1', [hash(old)])).rowCount).toBe(hadDemo ? 1 : 0);
      expect(await row(m.id)).toMatchObject({ email: `t-${m.id}@example.com`, status: 'ACTIVE' });
      expect(await loggedIn(m.cookies[0])).toBe(true);
      expect((await detail(m.id)).oldEmails).toEqual([]);
    }
  });

  it('merge: the other account closes for good and is logged out; both histories say so', async () => {
    const [kept, other] = [await add('BROKER'), await add('BROKER', 'DEMO', 2)];
    const live = listen(other.id);
    await post(`${kept.id}/merge`, { otherId: other.id, reason: 'Same person' }).expect(204);
    live.stop();
    expect(live.told).toEqual(['session']);
    expect(await row(other.id)).toMatchObject({ status: 'CLOSED', merged_into_id: kept.id, email: `t-${other.id}@example.com` });
    expect(await Promise.all(other.cookies.map(loggedIn))).toEqual([false, false]);
    expect(await loggedIn(kept.cookies[0])).toBe(true);
    const gone = await detail(other.id);
    expect(gone).toMatchObject({ status: 'CLOSED', mergedInto: { id: kept.id, fullName: 'Ramesh Patel' } });
    expect(gone.history[0]).toMatchObject({ action: 'member.merged', reason: 'Same person' });
    expect((await detail(kept.id)).history[0]).toMatchObject({ action: 'member.merge', reason: 'Same person' });
    await post(`${kept.id}/merge`, { otherId: other.id, reason: 'Same person' }).expect(409);
  });

  it('merge: refused for itself, another role, staff, a closed one, or when the open account would close', async () => {
    const [kept, vendor, staff, closed] = [await add('BROKER', 'DEMO'), await add('VENDOR'), await add('STAFF'), await add('BROKER', 'CLOSED')];
    const active = await add('BROKER');
    const tried: [string, number, string][] = [
      [kept.id, 400, 'MERGE_NOT_POSSIBLE'],
      [vendor.id, 400, 'MERGE_NOT_POSSIBLE'],
      [staff.id, 404, 'MEMBER_NOT_FOUND'],
      [closed.id, 409, 'MEMBER_STATE_CHANGED'],
      [active.id, 409, 'MERGE_OTHER_ACTIVE'],
    ];
    for (const [otherId, status, code] of tried) {
      const res = await post(`${kept.id}/merge`, { otherId, reason: 'Same person' });
      expect([res.status, res.body.code]).toEqual([status, code]);
    }
    expect((await row(active.id)).status).toBe('ACTIVE');
    // Each into the other at the same moment: one of them stays open.
    const [a, b] = [await add('BROKER'), await add('BROKER')];
    const both = await Promise.all([post(`${a.id}/merge`, { otherId: b.id, reason: 'Same person' }), post(`${b.id}/merge`, { otherId: a.id, reason: 'Same person' })]);
    expect(both.map((r) => r.status).sort()).toEqual([204, 409]);
    expect([(await row(a.id)).status, (await row(b.id)).status].sort()).toEqual(['ACTIVE', 'CLOSED']);
  });

  it('merge: every table that belongs to a member was thought of', async () => {
    // A new table of a later Part fails here on purpose: decide what a merge does with it (move it to the account that
    // stays, in MemberToolsService.merge, with a test), then add it to this list.
    const stays = {
      account_requests: 'requests of the closed account, kept as proof',
      admin_notes: 'own notes of a Super Admin; Super Admin is never merged',
      agreement_asks: 'who of the team asked to read one, and who said yes; the ticket moves',
      agreement_events: 'who did what stays as it was; the agreement itself moves',
      agreement_versions: 'who wrote which version stays as it was; the agreement itself moves',
      agreements: 'moved with the names that stand on them (test in agreements.e2e.spec.ts)',
      alerts: 'what was unusual at that account, gone after 90 days',
      api_use: 'how often that account used what, gone after 30 days',
      blocked_ips: 'which Super Admin blocked a connection; Super Admin is never merged',
      broker_contacts: 'moved by the database itself (test in broker-diary.e2e.spec.ts)',
      broker_customer_notes: 'go along with the customers, by the database itself',
      broker_customers: 'moved by the database itself (test in broker-customers.e2e.spec.ts)',
      broker_deal_payments: 'go along with the deals, by the database itself',
      broker_deals: 'moved by the database itself (test in broker-deals.e2e.spec.ts)',
      broker_files: 'go along with the diary, by the database itself',
      broker_notes: 'go along with the diary, by the database itself',
      broker_profiles: 'moved when the account that stays has none (test in broker-profile.e2e.spec.ts)',
      broker_properties: 'go along with the diary, by the database itself',
      broker_visits: 'go along with the customers, by the database itself',
      companies: 'moved when the account that stays has none, else its projects and team go over (tests in builder-company and builder-team.e2e.spec.ts)',
      company_members: 'somebody of a team is never merged while he is in it',
      complaints: 'moved, on both sides (test in complaints.e2e.spec.ts)',
      consents: 'what that account agreed to, append-only',
      customer_claim_tries: 'only the count of one day',
      customer_claims: 'moved by the database itself (test in broker-needs.e2e.spec.ts)',
      customer_needs: 'go along with the customers, by the database itself (test in broker-needs.e2e.spec.ts)',
      customer_profiles: 'what the closed account came for; the account that stays has its own answers',
      demo_gifts: 'free days of the staff, once; also counted for the account that stays (app_help_free_days)',
      devices: 'logins of the closed account (ended)',
      enquiries: 'moved with the properties and to the one who asked (test in enquiries.e2e.spec.ts)',
      feature_rules: 'what was switched on or off for that one account stays with it; the change log has it too',
      featured_spots: 'his own paid place goes along (test in paid-places.e2e.spec.ts); that of a property goes with the property',
      helper_links: 'moved, on both sides',
      idempotency_keys: 'expires by itself',
      listing_doubles: 'who of the team decided about two that look the same',
      listing_files: 'moved with the properties (test in listings.e2e.spec.ts)',
      listing_owners: 'goes along with the property, by the database itself (test in broker-listings.e2e.spec.ts)',
      listing_reports: 'what the closed account reported, kept as it was said',
      listings: 'moved to the account that stays (test in listings.e2e.spec.ts)',
      locker_doors: 'Aangan verified the person of that account: the account that stays asks again (Phase 7.6)',
      member_looks: 'who of the staff looked at the screens of the account',
      member_talks: 'what the team wrote stays with the closed account; its page leads to the one that stays',
      network_offers: 'go along with the property, by the database itself (test in broker-network.e2e.spec.ts)',
      news: 'what that account was told; what is new goes to the account that stays',
      news_choices: 'his own choice for that account',
      news_devices: 'go with the logins, which the merge ends',
      partner_asks: 'moved, on both sides (test in developer-partners.e2e.spec.ts)',
      payments: 'the bills go along, by the database itself (test in bills.e2e.spec.ts)',
      phone_changes: 'asked by the closed account; an open one cannot be approved any more',
      problem_notices: 'who of the team said it; staff are never merged',
      project_claims: 'moved by the database itself (test in builder-network.e2e.spec.ts)',
      project_deals: 'moved by the database itself (test in builder-network.e2e.spec.ts)',
      project_leads: 'go along with the project, by the database itself (test in builder-leads.e2e.spec.ts)',
      project_offers: 'go along with the project, by the database itself',
      project_units: 'belong to a project of the company; who changed one last stays as it was',
      ratings: 'the stars he got move along (test in help.e2e.spec.ts); the ones he gave stay his word',
      referrals: 'the friends he invited move along (test in help.e2e.spec.ts)',
      requirements: 'moved to the account that stays (test in help.e2e.spec.ts)',
      rera_numbers: 'the RERA number (and badge) of the closed account; the account that stays sends it again',
      retired_emails: 'reserved until the final delete',
      saved_listings: 'copied to the account that stays (test in properties.e2e.spec.ts)',
      seen_listings: 'what the closed account looked at, only a help for the member',
      sessions: 'ended by the merge',
      site_banners: 'the ads he asked for go along (test in paid-places.e2e.spec.ts)',
      site_events: 'go along, as his banners do',
      subscriptions: 'a plan he paid goes along, by the database itself (test in plans.e2e.spec.ts)',
      ticket_messages: 'who wrote which word stays as it was; the ticket itself moves',
      tickets: 'moved to the account that stays (test in tickets.e2e.spec.ts)',
      two_factor_backup_codes: 'useless without the account',
      users: 'merged_into_id itself',
      vendor_shops: 'moved when the account that stays has none (test in vendor-shop.e2e.spec.ts)',
    };
    const tables = await db.query(`SELECT DISTINCT conrelid::regclass::text AS name FROM pg_constraint WHERE contype = 'f' AND confrelid = 'users'::regclass ORDER BY 1`);
    expect(tables.rows.map((t) => t.name)).toEqual(Object.keys(stays));
  });

  it('bulk: suspend, block and not approve; the state before is kept, what does not fit is left out, each has its history', async () => {
    const list = [await add('BROKER', 'ACTIVE'), await add('VENDOR', 'DEMO'), await add('BUILDER', 'PENDING'), await add('BROKER', 'CLOSED'), await add('STAFF')];
    const ids = list.map((m) => m.id);
    const states = async (key = 'status') => Promise.all(ids.map(async (id) => (await row(id))[key]));
    const live = listen(ids[1] ?? '');
    expect((await post('together', { ids, action: 'reject', reason: 'Papers missing' }).expect(200)).body).toEqual({ done: 1, skipped: 4 });
    expect((await row(ids[2] ?? '')).rejected_at).not.toBeNull();
    expect((await post('together', { ids, action: 'suspend', reason: 'Checking papers' }).expect(200)).body).toEqual({ done: 3, skipped: 2 });
    expect(await states()).toEqual(['SUSPENDED', 'SUSPENDED', 'SUSPENDED', 'CLOSED', 'ACTIVE']);
    expect((await post('together', { ids, action: 'suspend', reason: 'Checking papers' }).expect(200)).body).toEqual({ done: 0, skipped: 5 });
    expect((await post('together', { ids, action: 'block', reason: 'Fake papers' }).expect(200)).body).toEqual({ done: 3, skipped: 2 });
    live.stop();
    expect(live.told).toEqual(['session', 'session']);
    expect(await states()).toEqual(['BLOCKED', 'BLOCKED', 'BLOCKED', 'CLOSED', 'ACTIVE']);
    expect(await states('status_before_hold')).toEqual(['ACTIVE', 'DEMO', 'PENDING', null, null]);
    expect((await audits(ids[2] ?? '')).map((a) => [a.action, a.details.from, a.details.reason])).toEqual([
      ['member.reject', 'PENDING', 'Papers missing'],
      ['member.suspend', 'PENDING', 'Checking papers'],
      ['member.block', 'SUSPENDED', 'Fake papers'],
    ]);

    const x = randomUUID();
    const good = { ids: [x], action: 'block', reason: 'Fake papers' };
    for (const bad of [{ ids: [] }, { ids: [x, x] }, { ids: ['x'] }, { action: 'approve' }, { reason: ' ' }, { days: 0 }, { days: 366 }, { days: 2.5 }, { days: '7' }, { ids: Array.from({ length: 101 }, () => randomUUID()) }]) {
      await post('together', { ...good, ...bad }).expect(400);
    }
  });

  it('bulk: suspend for days, then open again; each account gets its own earlier state back, open ones stay as they are', async () => {
    const list = [await add('BROKER', 'ACTIVE'), await add('BUILDER', 'PENDING'), await add('BROKER', 'DEMO'), await add('VENDOR', 'ACTIVE')];
    const ids = list.map((m) => m.id);
    const states = async (key = 'status') => Promise.all(ids.map(async (id) => (await row(id))[key]));
    expect((await post('together', { ids: ids.slice(0, 3), action: 'suspend', reason: 'Checking papers', days: 12 }).expect(200)).body).toEqual({ done: 3, skipped: 0 });
    for (const until of (await states('suspended_until')).slice(0, 3)) expect(Math.round((until.getTime() - Date.now()) / 60_000)).toBe(12 * 24 * 60);
    // Suspended once more in the same go: the days already running stay. Block has no days.
    expect((await post('together', { ids, action: 'suspend', reason: 'Checking papers', days: 3 }).expect(200)).body).toEqual({ done: 1, skipped: 3 });
    expect(Math.round(((await row(ids[0] ?? '')).suspended_until.getTime() - Date.now()) / 60_000)).toBe(12 * 24 * 60);
    await post(`${ids[0]}/block`, { reason: 'Fake papers' }).expect(204);
    expect((await row(ids[0] ?? '')).suspended_until).toBeNull();
    await post(`${ids[3]}/restore`, { reason: 'Sorted' }).expect(204);
    // A blocked one never gets days by the way: it would open by itself.
    expect((await post('together', { ids: [ids[0]], action: 'suspend', reason: 'Checking papers', days: 3 }).expect(200)).body).toEqual({ done: 0, skipped: 1 });
    const live = listen(ids[2] ?? '');
    expect((await post('together', { ids, action: 'restore', reason: 'Papers are fine' }).expect(200)).body).toEqual({ done: 3, skipped: 1 });
    live.stop();
    expect(live.told).toEqual(['session']);
    expect(await states()).toEqual(['ACTIVE', 'PENDING', 'DEMO', 'ACTIVE']);
    expect(await states('suspended_until')).toEqual([null, null, null, null]);
    expect(await states('status_before_hold')).toEqual([null, null, null, null]);
    expect((await audits(ids[2] ?? '')).map((a) => [a.action, a.details.from, a.details.to, a.details.days])).toEqual([
      ['member.suspend', 'DEMO', 'SUSPENDED', 12],
      ['member.restore', 'SUSPENDED', 'DEMO', undefined],
    ]);
    // Staff and Super Admin accounts are never opened from here.
    const staff = await add('STAFF', 'SUSPENDED');
    expect((await post('together', { ids: [staff.id], action: 'restore', reason: 'Sorted' }).expect(200)).body).toEqual({ done: 0, skipped: 1 });
  });

  it('suspended for days: opens by itself when they are over, once, and the member sees it at once', async () => {
    const m = await add('BROKER', 'DEMO');
    const other = await add('BROKER', 'ACTIVE');
    const forever = await add('BROKER', 'ACTIVE');
    const seen = async (cookie = '') => (await http().get('/api/v1/auth/session').set('Cookie', cookie).expect(200)).body.member;
    await post(`${m.id}/suspend`, { reason: 'Checking papers', days: 7 }).expect(204);
    await post(`${other.id}/suspend`, { reason: 'Checking papers', days: 7 }).expect(204);
    await post(`${forever.id}/suspend`, { reason: 'Checking papers' }).expect(204);
    const until = (await row(m.id)).suspended_until.toISOString();
    expect(await seen(m.cookies[0])).toMatchObject({ status: 'SUSPENDED', suspendedUntil: until });
    expect(await seen(forever.cookies[0])).toMatchObject({ status: 'SUSPENDED', suspendedUntil: null });
    expect(await detail(m.id)).toMatchObject({ status: 'SUSPENDED', suspendedUntil: until });
    const holds = app.get(HoldsService);
    await holds.openDue();
    expect((await row(m.id)).status).toBe('SUSPENDED');

    await db.query(`UPDATE users SET suspended_until = now() - interval '1 second' WHERE id = ANY($1)`, [[m.id, other.id]]);
    // The member's own screen asks first: open at that moment.
    expect(await seen(m.cookies[0])).toMatchObject({ status: 'DEMO', suspendedUntil: null });
    // Two servers at the same minute: opened and written down once.
    const live = listen(other.id);
    await db.query(`UPDATE users SET status = 'SUSPENDED', status_before_hold = 'ACTIVE', suspended_until = now() - interval '1 second' WHERE id = $1`, [other.id]);
    await Promise.all([holds.openDue(), holds.openDue()]);
    live.stop();
    expect(live.told).toEqual(['session']);
    expect((await audits(m.id)).map((a) => a.action)).toEqual(['member.suspend', 'member.hold_over']);
    expect((await row(forever.id)).status).toBe('SUSPENDED');
    expect((await detail(m.id)).history.map((h: { action: string }) => h.action)).toEqual(['member.hold_over', 'member.suspend']);
  });

  it('bulk: the number of database questions does not grow with the number of accounts', async () => {
    const make = async (n: number) => {
      const ids: string[] = [];
      for (let i = 0; i < n; i++) ids.push((await add('VENDOR')).id);
      return ids;
    };
    const [one, many] = [await make(1), await make(15)];
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const count = async (ids: string[]) => {
      const before = spy.mock.calls.length;
      await post('together', { ids, action: 'suspend', reason: randomBytes(4).toString('hex') }).expect(200);
      await new Promise((r) => setTimeout(r, 100));
      return spy.mock.calls.length - before;
    };
    const small = await count(one);
    expect(small).toBeGreaterThan(0);
    expect(await count(many)).toBe(small);
    spy.mockRestore();
  });

  it('big tools ask for a fresh authenticator check; logout and "not approve" do not', async () => {
    const boss = await add('SUPER_ADMIN');
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '6 minutes' WHERE user_id = $1`, [boss.id]);
    const cookie = boss.cookies[0] ?? '';
    const [m, other] = [await add('BROKER', 'PENDING'), await add('BROKER', 'PENDING')];
    const changeId = await changedFrom(m.id, `old-${m.id}@example.com`);
    const reason = 'Fresh check';
    const big: [string, object][] = [
      [`${m.id}/2fa-reset`, { reason }],
      [`${m.id}/old-emails/${changeId}/give-back`, { reason }],
      [`${m.id}/old-emails/${changeId}/free`, { reason }],
      [`${m.id}/merge`, { otherId: other.id, reason }],
      ['together', { ids: [m.id], action: 'suspend', reason }],
      ['together', { ids: [m.id], action: 'block', reason }],
    ];
    for (const [path, body] of big) {
      const res = await post(path, body, cookie);
      expect([res.status, res.body.code], path).toEqual([403, 'TWO_FACTOR_REQUIRED']);
    }
    await post(`${m.id}/logout`, {}, cookie).expect(204);
    await post('together', { ids: [m.id], action: 'reject', reason }, cookie).expect(200);
    expect((await row(m.id)).status).toBe('PENDING');
  });
});
