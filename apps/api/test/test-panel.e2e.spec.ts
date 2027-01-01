import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { DEAL_STAGES, LISTING_FIELDS, type ListingFields, listingAnswerOk, PROJECT_FIELDS, projectAnswerOk, type ProjectFields } from '@aangan/validation';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AccountController } from '../src/account/account.controller.js';
import { TEST_ROLES } from '../src/auth/test-panel.service.js';
import { createApp } from '../src/bootstrap.js';
import { decryptText, keyedHash } from '../src/common/crypto.js';
import { DatabaseService } from '../src/database/database.service.js';
import { TEST_PROPERTIES } from '../src/listings/test-properties.js';
import { TEST_PROJECTS } from '../src/projects/test-projects.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { memberWithSessions, withWhy } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const FLAT = '01992000-0000-7000-8000-000000000101';
const CITY = '01992000-0000-7000-8000-000000000301';

// "Switch panel" (owner, 25/12/2026; Phase 2.9). Rule 7 of the long job: these are the walls.
describe('Switch panel (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  const storage = new FakeStorage();

  const http = () => request(app.getHttpServer());
  const get = (path: string, cookie: string) => http().get(`/api/v1/${path}`).set('Cookie', cookie);
  const post = (path: string, cookie: string, body: object = {}) => http().post(`/api/v1/${path}`).set('Cookie', cookie).set('Idempotency-Key', randomUUID()).send(withWhy(path, body));
  const own = (who = admin) => who.cookies[0] ?? '';
  const make = (role: string, more: object = {}) => memberWithSessions(db, secret, { role, ...more });
  /** Opens the test account of a role; gives the cookies of that browser. */
  const open = async (role: string, who = admin) => {
    const res = await post('admin/test-panel/open', own(who), { id: await testId(role) }).expect(204);
    const set = String((res.headers['set-cookie'] as unknown as string[])[0]);
    expect(set).toMatch(/^aangan_test=[A-Za-z0-9_-]{20,}; Path=\/; HttpOnly; SameSite=Lax$/);
    return `${own(who)}; ${set.split(';')[0]}`;
  };
  const me = async (cookie: string) => (await get('auth/session', cookie).expect(200)).body.member;
  const testId = async (role: string) => (await db.query('SELECT id FROM users WHERE is_test AND role = $1 ORDER BY id LIMIT 1', [role])).rows[0].id as string;
  const wait = async (cookie: string) => {
    const { id } = (await post('my-listings', cookie, { purpose: 'SELL', typeId: FLAT }).expect(200)).body;
    await post(`my-listings/${id}/save`, cookie, { cityId: CITY, areaText: 'Zanzarda Road', size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, floor: 2, floors: 4, possession: 'READY' }).expect(204);
    await post(`my-listings/${id}/send`, cookie).expect(200);
    return id as string;
  };

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: await storage.start(), S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'test-only' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
  });
  beforeEach(async () => {
    admin = await make('SUPER_ADMIN');
  });
  afterAll(async () => {
    await db.query(`DELETE FROM platform_settings WHERE key = 'security.switch_panel'`);
    await db.end();
    await app.close();
    await storage.stop();
  });

  it('marked accounts, without phone, Google or a real email; several where the panel is built', async () => {
    const { rows } = await db.query('SELECT role, email, status, phone_hash, google_subject_hash FROM users WHERE is_test ORDER BY id');
    expect([...new Set(rows.map((r) => r.role))]).toEqual([...TEST_ROLES]);
    const { accounts } = (await get('admin/test-panel', own()).expect(200)).body;
    expect(accounts.map((a: { name: string }) => a.name)).toEqual(['Test Customer 1', 'Test Customer 2', 'Test Customer 3', 'Test Customer 4', 'Test Customer 5', 'Test Customer 6', 'Test Broker 1', 'Test Broker 2', 'Test Broker 3', 'Test Broker 4', 'Test Broker 5', 'Test Broker 6', 'Test Broker 7', 'Test Builder 1', 'Test Builder 1 Manager', 'Test Builder 1 Sales 1', 'Test Builder 1 Sales 2', 'Test Builder 2', 'Test Builder 3', 'Test Builder 4', 'Test Developer 1', 'Test Developer 2', 'Test Developer 3', 'Test Developer 4', 'Test Developer 5', 'Test Vendor 1', 'Test Vendor 2', 'Test Vendor 3', 'Test Vendor 4', 'Test Vendor 5', 'Test Vendor 6', 'Test Vendor 7', 'Test Analyst', 'Test Content Writer', 'Test Finance Manager', 'Test Support Agent 1', 'Test Support Agent 2', 'Test Team Lead', 'Test Verification Officer']);
    expect(Object.keys(accounts[0]).sort()).toEqual(['id', 'name', 'role']);
    // One of each kind of business is in a demo that does not end: what a demo sees (Phase 5.7, 6.1); three more are there to be called (Phase 9.9).
    for (const r of rows) expect(r).toMatchObject({ status: ['broker4@test.aangan.invalid', 'builder3@test.aangan.invalid', 'developer3@test.aangan.invalid', 'vendor4@test.aangan.invalid', 'vendor5@test.aangan.invalid', 'developer4@test.aangan.invalid'].includes(r.email) ? 'DEMO' : r.email === 'broker5@test.aangan.invalid' ? 'PENDING' : 'ACTIVE', phone_hash: null, google_subject_hash: null, email: expect.stringMatching(/@test\.aangan\.invalid$/) });
  });

  it.each([...TEST_ROLES])('%s: that role, its rights only, and back again', async (role) => {
    const cookie = await open(role);
    const who = await me(cookie);
    expect(who).toMatchObject({ id: await testId(role), role, status: 'ACTIVE', test: true, email: '', rights: role === 'STAFF' ? expect.arrayContaining(['tickets.work']) : [] });
    // As after a registration: agreed once, by the first opening.
    expect((await get('account/consent', cookie).expect(200)).body.current).toBe(true);
    expect((await db.query('SELECT count(*)::int AS n FROM consents WHERE user_id = $1', [who.id])).rows[0].n).toBe(2);
    // No admin right while testing.
    for (const path of ['admin/members?limit=20', 'admin/dashboard', 'admin/audit', 'admin/listings/settings', 'admin/security', 'admin/team', 'admin/test-panel', `admin/members/${admin.id}`]) await get(path, cookie).expect(403);
    // The first Support Agent may look at properties (Phase 9.7): only those of test members.
    for (const path of ['admin/listings', 'admin/listings/numbers']) await get(path, cookie).expect(role === 'STAFF' ? 200 : 403);
    await post('admin/test-panel/open', cookie, { id: await testId('STAFF') }).expect(403);
    await post('admin/test-panel/switch', cookie, { on: true }).expect(403);
    await post('admin/test-panel/empty', cookie).expect(403);
    await post('admin/test-panel/fill', cookie).expect(403);
    // Staff decide with the authenticator of the Super Admin behind them (staff-rights.e2e.spec.ts); a member has nothing to confirm.
    await post('admin/2fa/confirm', cookie, { code: '123456' }).expect(role === 'STAFF' ? 400 : 403);
    const res = await post('auth/test/end', cookie).expect(204);
    expect(String(res.headers['set-cookie'])).toContain('aangan_test=;');
    expect(await me(own())).toEqual(expect.not.objectContaining({ test: true }));
    expect((await me(own())).id).toBe(admin.id);
    // The old test cookie is over: the request is not done as Super Admin, the cookie goes.
    const late = await get('admin/members?limit=20', cookie).expect(409);
    expect(late.body.code).toBe('TEST_OVER');
    expect(String(late.headers['set-cookie'])).toContain('aangan_test=;');
    const log = await db.query(`SELECT action, entity_id FROM audit_logs WHERE actor_user_id = $1 AND action LIKE 'test.%' ORDER BY id`, [admin.id]);
    expect(log.rows).toEqual(['test.open', 'test.close'].map((action) => ({ action, entity_id: who.id })));
  });

  it('nobody else can open it: members, staff, a closed Super Admin, nobody, a locked login', async () => {
    for (const role of ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR', 'STAFF']) {
      const who = await make(role);
      await get('admin/test-panel', own(who)).expect(403);
      await post('admin/test-panel/open', own(who), { id: await testId('BROKER') }).expect(403);
    }
    // Also staff with every right there is.
    const all = await db.query(`INSERT INTO staff_roles (id, name, rights, updated_at) SELECT gen_random_uuid(), 'All ' || gen_random_uuid(), ARRAY(SELECT DISTINCT unnest(rights) FROM staff_roles), now() RETURNING id`);
    const staff = await make('STAFF');
    await db.query('UPDATE users SET staff_role_id = $2 WHERE id = $1', [staff.id, all.rows[0].id]);
    await post('admin/test-panel/open', own(staff), { id: await testId('BROKER') }).expect(403);
    await post('admin/test-panel/open', own(await make('SUPER_ADMIN', { status: 'SUSPENDED' })), { id: await testId('BROKER') }).expect(403);
    await http().post('/api/v1/admin/test-panel/open').send({ id: await testId('BROKER') }).expect(401);
    await post('admin/test-panel/open', own(await make('SUPER_ADMIN', { lastSeenMinutesAgo: 31 })), { id: await testId('BROKER') }).expect(423);
  });

  it('needs a fresh authenticator check; only a role, never an account', async () => {
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '6 minutes' WHERE id = $1`, [admin.sessionIds[0]]);
    for (const [path, body] of [['open', { id: await testId('BROKER') }], ['switch', { on: false }], ['empty', {}], ['fill', {}]] as const) {
      expect((await post(`admin/test-panel/${path}`, own(), body).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    }
    const real = await make('BROKER');
    for (const body of [{ role: 'SUPER_ADMIN' }, { id: 'BROKER' }, { userId: real.id }, { id: await testId('BROKER'), userId: real.id }, {}]) await post('admin/test-panel/open', own(), body).expect(400);
  });

  it('the database itself refuses a test session for a real member, and any other session for a test account', async () => {
    const real = await make('BROKER');
    const device = async (userId: string) => (await db.query(`INSERT INTO devices (id, user_id, kind, fingerprint_hash, label) VALUES (gen_random_uuid(), $1, 'COMPUTER', gen_random_uuid()::text, 'x') RETURNING id`, [userId])).rows[0].id as string;
    const put = async (userId: string, parent: string | null) =>
      db.query(`INSERT INTO sessions (id, user_id, device_id, token_hash, remember_me, expires_at, parent_session_id) VALUES (gen_random_uuid(), $1, $2, gen_random_uuid()::text, false, now() + interval '1 hour', $3)`, [userId, await device(userId), parent]);
    const test = await testId('BROKER');
    await expect(put(real.id, admin.sessionIds[0] ?? null)).rejects.toThrow(/test session/);
    await expect(put(test, null)).rejects.toThrow(/test session/);
    // Hanging on somebody who is not Super Admin.
    await expect(put(test, real.sessionIds[0] ?? null)).rejects.toThrow(/test session/);
    await expect(db.query('UPDATE users SET is_test = true WHERE id = $1', [real.id])).rejects.toThrow();
    await expect(db.query('UPDATE users SET is_test = false WHERE id = $1', [test])).rejects.toThrow();
    await expect(
      app.get(DatabaseService).run({ kind: 'system', reason: 'test' }, (d) => d.user.create({ data: { role: 'BROKER', fullName: 'X', email: 'x@test.aangan.invalid', emailNormalized: 'x@test.aangan.invalid', isTest: true } })),
    ).rejects.toThrow();
  });

  it('nobody logs in as a test account from outside, also with a right code', async () => {
    const email = 'broker@test.aangan.invalid';
    const code = '123456';
    await db.query(
      `INSERT INTO otp_challenges (id, purpose, channel, target_hash, code_hash, expires_at, created_at) VALUES ($1, 'LOGIN', 'EMAIL', $2, 'x', now() + interval '10 minutes', now())`,
      [randomUUID(), keyedHash(secret, 'otp-target', email)],
    );
    const res = await http().post('/api/v1/auth/login/email').send({ email, code, rememberMe: true });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect((await db.query('SELECT count(*)::int AS n FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.is_test AND s.parent_session_id IS NULL')).rows[0].n).toBe(0);
  });

  it('the test cookie is worth nothing alone, nor with another login', async () => {
    const cookie = await open('BROKER');
    const test = cookie.split('; ')[1] ?? '';
    const token = test.split('=')[1] ?? '';
    await get('auth/me', test).expect(401);
    // As a normal session cookie.
    await get('auth/me', `aangan_sid=${token}`).expect(401);
    const staff = await make('STAFF');
    for (const other of [await make('SUPER_ADMIN'), staff]) {
      await get('auth/me', `${own(other)}; ${test}`).expect(409);
      expect(await me(`${own(other)}; ${test}`)).toMatchObject({ id: other.id, role: other === staff ? 'STAFF' : 'SUPER_ADMIN' });
    }
    expect(await me(cookie)).toMatchObject({ test: true });
  });

  it('ends with the login of the Super Admin: logout, lock, 12 hours, access closed', async () => {
    const out = await open('BROKER');
    await post('auth/logout', out).expect(204);
    await get('auth/me', out).expect(401);
    expect((await db.query('SELECT revoke_reason FROM sessions WHERE id = $1', [admin.sessionIds[0]])).rows[0].revoke_reason).toBe('logout');

    admin = await make('SUPER_ADMIN');
    const locked = await open('BROKER');
    await db.query(`UPDATE sessions SET last_seen_at = now() - interval '31 minutes' WHERE id = $1`, [admin.sessionIds[0]]);
    await get('auth/me', locked).expect(423);
    await db.query(`UPDATE sessions SET last_seen_at = now() WHERE id = $1`, [admin.sessionIds[0]]);
    expect(await me(locked)).toMatchObject({ role: 'BROKER', test: true });
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [admin.id]);
    expect(await me(locked)).toMatchObject({ id: admin.id, role: 'SUPER_ADMIN' });
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [admin.id]);
    await db.query(`UPDATE sessions SET expires_at = now() - interval '1 second' WHERE id = $1`, [admin.sessionIds[0]]);
    await get('auth/me', locked).expect(401);
  });

  it('work as the test account keeps the lock away from the Super Admin, the screen by itself does not', async () => {
    const cookie = await open('BROKER');
    const seen = async () => (await db.query('SELECT last_seen_at FROM sessions WHERE id = $1', [admin.sessionIds[0]])).rows[0].last_seen_at as Date;
    await db.query(`UPDATE sessions SET last_seen_at = now() - interval '10 minutes' WHERE id = $1`, [admin.sessionIds[0]]);
    const before = await seen();
    await get('auth/session', cookie).set('X-Aangan-Background', '1').expect(200);
    expect(await seen()).toEqual(before);
    await get('auth/me', cookie).expect(200);
    expect((await seen()).getTime()).toBeGreaterThan(before.getTime());
  });

  it('switched off: running ones end at once, no new one; on again works', async () => {
    const cookie = await open('VENDOR');
    await post('admin/test-panel/switch', own(), { on: false }).expect(204);
    await get('auth/me', cookie).expect(409);
    expect((await post('admin/test-panel/open', own(), { id: await testId('VENDOR') }).expect(409)).body.code).toBe('TEST_OFF');
    expect((await get('admin/test-panel', own()).expect(200)).body).toMatchObject({ on: false, defaults: { on: true } });
    await post('admin/test-panel/switch', own(), { on: true }).expect(204);
    await open('VENDOR');
    // Only his own lines: other test files leave lines in this database too.
    const items = (await get('admin/audit?limit=20', own()).expect(200)).body.items.filter((r: { by: { id: string } | null }) => r.by?.id === admin.id);
    expect(items[0]).toMatchObject({ action: 'test.open', by: { id: admin.id }, on: { fullName: 'Test Vendor 1' } });
    expect(items[1]).toMatchObject({ action: 'test.switch.change', facts: [{ what: 'switchPanel', from: 'false', to: 'true' }] });
  });

  it('nothing of the account itself: email, phone, RERA, authenticator, data, delete, log out everywhere', async () => {
    const cookie = await open('BUILDER');
    const closed = ['logout-all', 'data-request', '2fa/start', '2fa/replace', '2fa/enable', '2fa/backup-codes', '2fa/disable', 'email/send-old', 'email/verify-old', 'email/send-new', 'email/confirm', 'phone/ask', 'phone/take-back', 'rera/ask', 'rera/take-back', 'delete'];
    for (const path of closed) expect((await post(`account/${path}`, cookie).expect(403)).body.code, path).toBe('TEST_ACCOUNT');
    // A new POST route of the account has to be decided: here, or among the harmless ones.
    const posts = Object.getOwnPropertyNames(AccountController.prototype).flatMap((name) => {
      const f = (AccountController.prototype as unknown as Record<string, object>)[name] as object;
      return Reflect.getMetadata('method', f) === 1 ? [Reflect.getMetadata('path', f) as string] : [];
    });
    expect(posts.filter((p) => !closed.includes(p)).sort()).toEqual(['consent', 'profile', 'rows-per-page']);
  });

  it('test and real never meet: lists, numbers, search, members; the approval still works by the link', async () => {
    const customer = await open('CUSTOMER');
    const before = (await get('admin/listings/numbers', own()).expect(200)).body;
    const id = await wait(customer);
    const real = await make('CUSTOMER');
    const realId = await wait(own(real));
    const after = (await get('admin/listings/numbers', own()).expect(200)).body;
    expect(after.counts.WAITING).toBe(before.counts.WAITING + 1);
    const ids = async (query: string) => ((await get(`admin/listings?limit=100${query}`, own()).expect(200)).body.items as { id: string }[]).map((l) => l.id);
    expect(await ids('&status=WAITING')).toContain(realId);
    expect(await ids('&status=WAITING')).not.toContain(id);
    expect(await ids('&test=1')).toContain(id);
    expect(await ids('&test=1')).not.toContain(realId);
    const members = (await get('admin/members?limit=100&q=Test%20Customer', own()).expect(200)).body.items as { fullName: string }[];
    expect(members.filter((m) => m.fullName === 'Test Customer 1')).toEqual([]);
    await get(`admin/members/${await testId('CUSTOMER')}`, own()).expect(404);
    await post(`admin/members/${await testId('CUSTOMER')}/block`, own(), { reason: 'Only to try it out' }).expect((r) => expect(r.status).toBeGreaterThanOrEqual(400));
    // By its own link: marked, and it can be decided.
    expect((await get(`admin/listings/${id}`, own()).expect(200)).body).toMatchObject({ test: true, owner: { fullName: 'Test Customer 1' } });
    expect((await get(`admin/listings/${realId}`, own()).expect(200)).body.test).toBe(false);
    await post(`admin/listings/${id}/approve`, own()).expect(204);
    expect((await get(`my-listings/${id}`, customer).expect(200)).body.status).toBe('LIVE');
    expect((await get('admin/listings/numbers', own()).expect(200)).body.counts.LIVE).toBe(after.counts.LIVE);
    // A property never goes from one side to the other.
    await post(`admin/listings/${realId}/owner`, own(), { memberId: await testId('CUSTOMER'), reason: 'Only to try it out' }).expect(409);
    await expect(db.query('UPDATE listings SET owner_id = $2 WHERE id = $1', [realId, await testId('CUSTOMER')])).rejects.toThrow(/never mix/);
    await expect(db.query('UPDATE listings SET is_test = true WHERE id = $1', [realId])).resolves.toBeTruthy();
    expect((await db.query('SELECT is_test FROM listings WHERE id = $1', [realId])).rows[0].is_test).toBe(false);

    // One tap empties the test ones; the real one stays.
    expect((await post('admin/test-panel/empty', own()).expect(200)).body.properties).toBeGreaterThanOrEqual(1);
    expect(await ids('&test=1')).toEqual([]);
    expect(await ids('&status=WAITING')).toContain(realId);
    expect((await db.query('SELECT deleted_at FROM listings WHERE id = $1', [id])).rows[0].deleted_at).not.toBeNull();
  });
  // One long test: it looks at everything that is put in, on a slow computer longer than the usual 5 seconds.
  it('"Add test properties": every kind and state, with pictures, only for test accounts; twice adds nothing twice', async () => {
    await post('admin/test-panel/empty', own()).expect(200);
    const before = (await get('admin/listings/numbers', own()).expect(200)).body;
    expect((await post('admin/test-panel/fill', own()).expect(200)).body).toEqual({ properties: TEST_PROPERTIES.length + TEST_PROJECTS.length });
    expect((await post('admin/test-panel/fill', own()).expect(200)).body).toEqual({ properties: 0 });
    // One ticket of every state, with stars and with a number of somebody without an account; twice adds nothing twice (Phase 9.3).
    const tickets = (await db.query(`SELECT status, count(*)::int AS n FROM tickets WHERE is_test AND created_at > now() - interval '11 days' AND (contact_encrypted IS NOT NULL OR user_id IN (SELECT id FROM users WHERE full_name LIKE 'Test %')) GROUP BY 1`)).rows as { status: string; n: number }[];
    expect(Object.fromEntries(tickets.map((r) => [r.status, r.n]))).toEqual({ NEW: 9, OPEN: 5, WAITING: 1, SOLVED: 2, CLOSED: 1 });
    // Complaints of every kind (Phase 9.9): two about one property, one with Super Admin, one decided; and whom to call.
    const said = (await db.query('SELECT kind, count(*)::int AS n, count(with_id)::int AS same, count(sent_on_at)::int AS sent, count(done_at)::int AS done FROM complaints WHERE is_test GROUP BY kind ORDER BY kind')).rows;
    expect(said).toEqual([{ kind: 'BEHAVIOUR', n: 2, same: 0, sent: 1, done: 0 }, { kind: 'LISTING', n: 3, same: 1, sent: 0, done: 0 }, { kind: 'RATING', n: 1, same: 0, sent: 0, done: 0 }, { kind: 'SPAM', n: 2, same: 0, sent: 0, done: 1 }]);
    // Help of the test world (Phase 9.10): two questions, one of them hidden, a ready reply, a notice that runs and one that is over.
    expect((await db.query(`SELECT (SELECT count(*)::int FROM help_articles WHERE is_test) AS articles, (SELECT count(*)::int FROM ready_replies WHERE is_test) AS replies, (SELECT count(*)::int FROM problem_notices WHERE is_test) AS notices, (SELECT count(*)::int FROM problem_notices WHERE is_test AND ends_at > now()) AS running`)).rows[0]).toEqual({ articles: 2, replies: 1, notices: 2, running: 1 });
    // Phase 9.5: notes and calls about test accounts, one of every result, never twice.
    expect((await db.query(`SELECT count(*)::int AS n, count(DISTINCT result)::int AS results, bool_and(t.is_test) AS test FROM member_talks t JOIN users u ON u.id = t.user_id WHERE u.full_name LIKE 'Test %' AND t.is_test`)).rows[0]).toEqual({ n: 5, results: 4, test: true });
    // The RERA number of a test company never stands in the list of the real ones (Phase 6.1).
    expect((await db.query(`SELECT 1 FROM rera_numbers r JOIN users u ON u.id = r.user_id WHERE u.is_test AND r.status = 'VERIFIED'`)).rowCount).toBeGreaterThan(0);
    const decided = (await get('admin/rera?view=decided&limit=100', own()).expect(200)).body.items as { fullName: string }[];
    expect(decided.filter((r) => r.fullName.startsWith('Test Builder'))).toEqual([]);
    // The companies of two test builders, one with the RERA badge; the third one starts empty (Phase 6.1).
    const companies = (await db.query(`SELECT u.full_name, c.name, (SELECT status FROM rera_numbers r WHERE r.user_id = u.id) AS rera FROM users u LEFT JOIN companies c ON c.owner_id = u.id WHERE u.is_test AND u.role = 'BUILDER' ORDER BY 1`)).rows;
    expect(companies).toEqual([{ full_name: 'Test Builder 1', name: 'Test Shanti Developers', rera: 'VERIFIED' }, ...['Manager', 'Sales 1', 'Sales 2'].map((team) => ({ full_name: `Test Builder 1 ${team}`, name: null, rera: null })), { full_name: 'Test Builder 2', name: 'Test Girnar Buildcon', rera: null }, { full_name: 'Test Builder 3', name: null, rera: null }, { full_name: 'Test Builder 4', name: null, rera: null }]);
    // Two developers have one as well, the third one is empty (Phase 7.1).
    const developers = (await db.query(`SELECT u.full_name, c.name, (SELECT status FROM rera_numbers r WHERE r.user_id = u.id) AS rera FROM users u LEFT JOIN companies c ON c.owner_id = u.id WHERE u.is_test AND u.role = 'DEVELOPER' ORDER BY 1`)).rows;
    expect(developers).toEqual([{ full_name: 'Test Developer 1', name: 'Test Sorath Township', rera: 'VERIFIED' }, { full_name: 'Test Developer 2', name: 'Test Vadal Land Developers', rera: null }, { full_name: 'Test Developer 3', name: null, rera: null }, { full_name: 'Test Developer 4', name: null, rera: null }, { full_name: 'Test Developer 5', name: null, rera: null }]);
    // The shops: one with the badge and enough stars to show, one that waits for it in a list of its own, one refused (Phase 8.4).
    const shops = (await db.query(`SELECT u.full_name, (SELECT status FROM rera_numbers r WHERE r.user_id = u.id) AS badge, (SELECT count(*)::int FROM ratings r WHERE r.to_id = u.id) AS stars FROM users u WHERE u.is_test AND u.role = 'VENDOR' ORDER BY 1`)).rows;
    expect(shops).toEqual([{ full_name: 'Test Vendor 1', badge: 'VERIFIED', stars: 3 }, { full_name: 'Test Vendor 2', badge: 'WAITING', stars: expect.any(Number) }, { full_name: 'Test Vendor 3', badge: 'REFUSED', stars: expect.any(Number) }, { full_name: 'Test Vendor 4', badge: null, stars: 0 }, { full_name: 'Test Vendor 5', badge: null, stars: 0 }, { full_name: 'Test Vendor 6', badge: null, stars: 0 }, { full_name: 'Test Vendor 7', badge: null, stars: 0 }]);
    for (const [query, n] of [['test=1', 1], ['limit=100', 0]] as const) expect((await get(`admin/shops?${query}`, own()).expect(200)).body.items.filter((r: { fullName: string }) => r.fullName.startsWith('Test Vendor'))).toHaveLength(n);
    // The land bank: four lands with papers in every state, one of the second developer, twice adds nothing twice; the third one starts empty (Phase 7.2).
    const lands = (await db.query(`SELECT u.full_name, count(l.id)::int AS n, bool_and(l.is_test) AS test FROM users u JOIN companies c ON c.owner_id = u.id JOIN lands l ON l.company_id = c.id WHERE u.is_test GROUP BY 1 ORDER BY 1`)).rows;
    expect(lands).toEqual([{ full_name: 'Test Developer 1', n: 4, test: true }, { full_name: 'Test Developer 2', n: 1, test: true }]);
    // The team of the first one: a manager and two of Sales; whoever was taken out while trying it is back (Phase 6.4).
    const team = async () => (await db.query(`SELECT m.name, m.role FROM company_members m WHERE m.is_test AND m.left_at IS NULL ORDER BY 1`)).rows;
    const trio = [{ name: 'Test Builder 1 Manager', role: 'MANAGER' }, { name: 'Test Builder 1 Sales 1', role: 'SALES' }, { name: 'Test Builder 1 Sales 2', role: 'SALES' }];
    expect(await team()).toEqual(trio);
    await db.query(`UPDATE company_members SET left_at = now() WHERE is_test AND role = 'MANAGER'`);
    await post('admin/test-panel/fill', own()).expect(200);
    expect(await team()).toEqual(trio);
    // The customers of its first project: one that nobody has yet, one who asks to come, one whose visit is fixed, one the office wrote down (Phase 6.5).
    const leads = (await db.query(`SELECT l.source, l.status, u.full_name AS to, v.state, l.is_test, (SELECT count(*)::int FROM project_units x WHERE x.lead_id = l.id) AS units FROM project_leads l LEFT JOIN users u ON u.id = l.assigned_to LEFT JOIN project_visits v ON v.lead_id = l.id ORDER BY l.source, units, l.created_at`)).rows.filter((l) => l.is_test);
    expect(leads).toEqual([
      { source: 'ASKED', status: 'NEW', to: null, state: null, is_test: true, units: 0 },
      { source: 'ASKED', status: 'NEW', to: 'Test Builder 1 Sales 1', state: 'ASKED', is_test: true, units: 0 },
      { source: 'ASKED', status: 'CONTACTED', to: 'Test Builder 1 Sales 2', state: 'AGREED', is_test: true, units: 0 },
      // Of the developer's township (Phase 7.3).
      { source: 'ASKED', status: 'NEW', to: null, state: null, is_test: true, units: 0 },
      { source: 'ASKED', status: 'NEW', to: null, state: 'ASKED', is_test: true, units: 0 },
      // From a broker: one who comes to see it, one who bought two flats (Phase 6.7).
      { source: 'BROKER', status: 'CONTACTED', to: null, state: 'AGREED', is_test: true, units: 0 },
      { source: 'BROKER', status: 'CONTACTED', to: null, state: null, is_test: true, units: 2 },
      // The same for the developer's township: two plots (Phase 7.10).
      { source: 'BROKER', status: 'CONTACTED', to: null, state: null, is_test: true, units: 2 },
      { source: 'OWN', status: 'CONTACTED', to: 'Test Builder 1 Sales 1', state: null, is_test: true, units: 1 },
    ]);
    // Their projects, in every state, with floor plans, 3D design and a brochure; only among the test ones (Phase 6.2).
    const projects = (await get('admin/projects?test=1&limit=100', own()).expect(200)).body.items as { id: string; name: string; status: string; complete: boolean; cover: string | null }[];
    expect(projects.map((p) => p.name).sort()).toEqual(TEST_PROJECTS.filter((p) => !['DRAFT', 'BY_AANGAN'].includes(p.as)).map((p) => p.name).sort());
    expect(new Set(projects.map((p) => p.status))).toEqual(new Set(['WAITING', 'LIVE', 'REJECTED']));
    expect(projects.every((p) => p.complete)).toBe(true);
    expect(projects.filter((p) => p.cover)).toHaveLength(TEST_PROJECTS.filter((p) => p.as !== 'DRAFT' && p.files.PHOTO).length);
    // Those of the developers (Phase 7.3): each type once, one of them in the bin of drafts, all with their type.
    expect((await db.query(`SELECT p.type, count(*)::int AS n FROM projects p JOIN companies c ON c.id = p.company_id JOIN users u ON u.id = c.owner_id WHERE u.role = 'DEVELOPER' AND p.is_test AND p.deleted_at IS NULL GROUP BY p.type ORDER BY p.type`)).rows).toEqual([{ type: 'COMMERCIAL', n: 1 }, { type: 'PLOTTING', n: 2 }, { type: 'RESIDENTIAL', n: 2 }, { type: 'TOWNSHIP', n: 1 }]);
    expect((await get('admin/projects?limit=100', own()).expect(200)).body.items.filter((p: { name: string }) => p.name.startsWith('Test '))).toEqual([]);
    const heights = projects.find((p) => p.name === 'Test Shanti Heights');
    const full = (await get(`admin/projects/${heights?.id}`, own()).expect(200)).body as ProjectFields & { files: { kind: string }[]; test: boolean; units: { total: number; free: number } };
    expect(new Set(full.files.map((f) => f.kind))).toEqual(new Set(['PHOTO', 'PLAN', 'DESIGN', 'BROCHURE']));
    for (const f of PROJECT_FIELDS) expect(projectAnswerOk(f, full[f]), f).toBe(true);
    // How far three of them are, and the money of two (Phase 7.5); the money stands there without a readable word.
    expect((await db.query(`SELECT (SELECT count(DISTINCT project_id)::int FROM project_progress WHERE is_test) AS said, (SELECT count(DISTINCT project_id)::int FROM project_money WHERE is_test) AS money, (SELECT count(*)::int FROM project_money WHERE is_test AND details_encrypted LIKE '%land%') AS open`)).rows[0]).toEqual({ said: 3, money: 2, open: 0 });
    // Papers of two of them in the locker; one customer sees them, one waits for Super Admin, one for the developer (Phase 7.6). Super Admin sees them only among the test ones.
    expect((await db.query(`SELECT count(*)::int AS n, count(DISTINCT project_id)::int AS projects FROM locker_files WHERE is_test AND deleted_at IS NULL`)).rows[0]).toEqual({ n: 5, projects: 2 });
    const doors = async (query: string) => (await get(`admin/locker?${query}&limit=100`, own()).expect(200)).body.items as { id: string; name: string; state: string; project: { id: string } }[];
    expect((await doors('show=ALL&test=1')).map((d) => [d.name, d.state]).sort()).toEqual([['Test Broker 1', 'AGREED'], ['Test Customer 1', 'OPEN'], ['Test Customer 2', 'ASKED']]);
    expect((await doors('show=ALL')).filter((d) => d.name.startsWith('Test '))).toEqual([]);
    const [waits] = await doors('test=1');
    const [sheet] = (await get(`admin/locker/projects/${waits?.project.id}/files`, own()).expect(200)).body as { id: string }[];
    const { url } = (await get(`locker/files/${sheet?.id}/link`, own()).expect(200)).body as { url: string };
    expect((await request(app.getHttpServer()).get(url).set('Cookie', own()).expect(200)).headers['content-type']).toBe('application/pdf');
    await post(`admin/locker/doors/${waits?.id}/open`, own()).expect(204);
    expect((await doors('show=OPEN&test=1')).map((d) => d.name).sort()).toEqual(['Test Broker 1', 'Test Customer 1']);
    // Two who want to invest in the township, and one with land (Phase 7.7).
    expect((await db.query(`SELECT kind, count(*)::int AS n FROM partner_asks WHERE is_test GROUP BY kind ORDER BY kind`)).rows).toEqual([{ kind: 'INVEST', n: 2 }, { kind: 'LAND', n: 1 }]);
    // Units and plots of six of them, free, booked and sold, with a payment plan (Phase 6.3); a second time nothing is added twice.
    expect(full).toMatchObject({ units: { total: 50 }, plan: expect.arrayContaining([{ what: 'Booking', percent: 10 }]) });
    expect(full.units.free).toBeLessThan(full.units.total);
    expect((await db.query(`SELECT count(DISTINCT project_id)::int AS n, count(DISTINCT status)::int AS states, bool_and(is_test) AS test FROM project_units WHERE is_test`)).rows[0]).toEqual({ n: TEST_PROJECTS.filter((p) => p.units).length, states: 3, test: true });
    const { items } = (await get('admin/listings?test=1&limit=100', own()).expect(200)).body as { items: { id: string; status: string; purpose: string; complete: boolean; cover: string | null; owner: { fullName: string } }[] };
    // The one that a broker has not finished yet is only in his own list.
    expect(items).toHaveLength(TEST_PROPERTIES.filter((p) => !['DRAFT', 'BY_AANGAN'].includes(p.as)).length);
    expect(items.every((l) => l.complete)).toBe(true);
    const count = (status: string) => items.filter((l) => l.status === status).length;
    expect({ LIVE: count('LIVE'), WAITING: count('WAITING'), SOLD: count('SOLD'), REJECTED: count('REJECTED') }).toEqual({ LIVE: 27, WAITING: 7, SOLD: 4, REJECTED: 3 });
    expect(items.filter((l) => l.cover).length).toBe(39);
    expect((await get('admin/listings/numbers', own()).expect(200)).body.counts).toEqual(before.counts);

    // "Test Customer 1" sells and has one free place left; "Test Customer 2" finds them, a real member finds none.
    const seller = await open('CUSTOMER');
    const mine = (await get('my-listings?limit=20', seller).expect(200)).body.items as { id: string; purpose: string }[];
    expect(mine.map((l) => l.purpose)).toEqual(['RENT', 'SELL']);
    // "Test Broker 1": his own and those of owners, in every state, one unfinished; the number of an owner is one that nobody can have.
    const dalal = await open('BROKER');
    const his = (await get('my-listings?limit=20', dalal).expect(200)).body.items as { id: string; whose: string; ownerName: string | null; status: string }[];
    expect(new Set(his.map((l) => l.status))).toEqual(new Set(['LIVE', 'WAITING', 'REJECTED', 'SOLD', 'DRAFT']));
    expect(his.filter((l) => l.whose === 'MINE').map((l) => l.ownerName)).toEqual([null]);
    for (const l of his) {
      const one = (await get(`my-listings/${l.id}`, dalal).expect(200)).body as ListingFields;
      expect(one.ownerPhone ?? '0000').toMatch(/^0000/);
      // The form takes every answer, so he can also try "Edit".
      for (const f of LISTING_FIELDS) if (f in one) expect(listingAnswerOk(f, one[f]), f).toBe(true);
    }
    // His customers, in every state, with late and coming calls and visits (Phase 5.3); the second time nothing came twice.
    const book = (await get('broker/customers', dalal).expect(200)).body;
    expect(book).toMatchObject({ total: 5, items: [{ name: 'Test Buyer One' }, {}, {}, {}, {}] });
    expect(new Set(book.items.map((c: { status: string }) => c.status))).toEqual(new Set(['NEW', 'CONTACTED', 'CLOSED']));
    for (const { name, phone, purpose, typeId, areaText, bhk, max, id } of book.items) {
      expect(phone ?? '0000').toMatch(/^0000/);
      await post(`broker/customers/${id}`, dalal, { name, phone, purpose, typeId, areaText, bhk, max }).expect(204);
    }
    const today = (await get('broker/customers/day', dalal).expect(200)).body;
    expect(today.calls).toHaveLength(2);
    expect(today.visits).toHaveLength(2);
    expect(today.visits[0].property).toBeTruthy();
    // His deals in every stage, with all, a part and nothing of the commission (Phase 5.4).
    const deals = (await get('broker/deals?show=ALL', dalal).expect(200)).body;
    expect(deals.total).toBe(15);
    expect(new Set(deals.items.map((d: { stage: string }) => d.stage))).toEqual(new Set(DEAL_STAGES));
    expect(deals.items[0]).toMatchObject({ name: 'Test Buyer One', property: { mine: true }, feeTotal: 45_000 });
    expect((await get('broker/deals/summary', dalal).expect(200)).body).toMatchObject({ due: { n: 2, amount: 205_500 }, running: 45_000 + 14_000 + 64_000 + 75_000 });
    // Older deals, so Home and the report have months to compare (Phase 5.9).
    expect((await get('broker/dashboard?period=today', dalal).expect(200)).body).toMatchObject({ earned: [6_000, 5_000], fees: { total: 440_500, came: 235_000 }, top: { property: { mine: true }, enquiries: 2 } });
    // Three who asked about his property: a new one, one that wants to come, one he has talked to.
    const { recent } = (await get('broker/dashboard', dalal).expect(200)).body as { recent: { name: string; status: string; visit: { state: string } | null }[] };
    expect(recent.map((e) => [e.name, e.status, e.visit?.state ?? null])).toEqual([['Test Customer 2', 'NEW', null], ['Test Customer 3', 'NEW', 'ASKED'], ['Test Customer 4', 'CONTACTED', null]]);
    // His private diary: contacts of every kind, property with a photo, a late reminder, a paper (Phase 5.5); the other test brokers see none of it.
    const contacts = (await get('broker/diary/contacts', dalal).expect(200)).body;
    expect(contacts.items.map((c: { kind: string }) => c.kind)).toEqual(['OWNER', 'CLIENT', 'BROKER', 'OTHER']);
    for (const { name, phone } of contacts.items) expect([name, phone]).toEqual([expect.stringMatching(/^Test /), expect.stringMatching(/^0000/)]);
    const kept = (await get('broker/diary/property', dalal).expect(200)).body;
    expect(kept).toMatchObject({ total: 3, items: [{ place: 'Zanzarda Road', cover: expect.any(String) }, { cover: null }, { purpose: 'RENT' }] });
    await get(kept.items[0].cover.slice('/api/v1/'.length), dalal).expect(200);
    const paper = (await get('broker/diary/files', dalal).expect(200)).body.items[0];
    await get(paper.url.slice('/api/v1/'.length), dalal).expect(200);
    expect(today.notes).toHaveLength(1);
    // Broker to broker in every state (Phase 5.6 to 5.8): four to answer, one of them with new terms and one about a customer; three given to him, one by an owner.
    const papers = async (tab: string) => (await get(`agreements?tab=${tab}`, dalal).expect(200)).body.items as { id: string; state: string }[];
    expect((await papers('waiting')).map((a) => a.state)).toEqual(['PENDING', 'PENDING', 'PENDING', 'PENDING', 'PENDING', 'COUNTER']);
    expect((await papers('sent')).map((a) => a.state)).toEqual(['PENDING', 'PENDING', 'PENDING', 'PENDING']);
    expect(await papers('active')).toHaveLength(8);
    expect((await papers('old')).map((a) => a.state)).toEqual(['ENDED', 'ENDED', 'EXPIRED', 'REJECTED', 'ENDED']);
    // Of a test builder (Phase 6.6) and a test developer (Phase 7.10): a whole project of each that he sells.
    const projectsLent = (await get('agreements/projects', dalal).expect(200)).body.items as { id: string; project: { name: string } }[];
    expect(projectsLent.map((p) => p.project.name).sort()).toEqual(['Test Gir Greens Township', 'Test Shanti Heights']);
    // For all brokers (Phase 6.7): he asked for one, the other one its builder gave him to answer (the other two brokers have one to try each); and whom he brought to the one he sells, with two commissions.
    expect((await get('network/projects', dalal).expect(200)).body.items.map((p: { project: { name: string }; agreement: { active: boolean } | null }) => [p.project.name, p.agreement?.active ?? null])).toEqual([['Test Girnar Meadows', false], ['Test Girnar Square', false], ['Test Shanti Villas', false]]);
    const sells = projectsLent.find((p) => p.project.name === 'Test Shanti Heights')?.id;
    expect((await get(`agreements/${sells}/customers`, dalal).expect(200)).body.items).toMatchObject([
      { customer: { name: 'Test Buyer One' }, now: { status: 'CONTACTED', units: [{ status: 'SOLD' }, { status: 'SOLD' }] } },
      { customer: { name: 'Test Buyer Three' }, now: { visit: { state: 'AGREED' }, units: [] } },
      { customer: { name: 'Test Buyer Five' }, givenAt: null, now: null },
    ]);
    expect((await get(`agreements/${sells}/deals`, dalal).expect(200)).body.items.filter((d: { paidAt: string | null }) => d.paidAt)).toHaveLength(1);
    const lent = (await get('agreements/properties', dalal).expect(200)).body;
    expect(lent).toMatchObject({ total: 4, items: [{ kind: 'NETWORK', from: 'Test Broker 3' }, { kind: 'OWNER_BROKER', from: 'Test Developer 2' }, { kind: 'OWNER_BROKER', from: 'Test Customer 4' }, { kind: 'BROKER_BROKER', from: 'Test Broker 2', terms: { fee: 40 } }] });
    // Whoever registered a customer first has him (Phase 5.8): one is his, for the other one Test Broker 2 was first.
    const shared = (await db.query(`SELECT id FROM listings WHERE description LIKE 'Test property 16.%' AND is_test AND deleted_at IS NULL`)).rows[0].id;
    const all = (await get('broker/customers?limit=50', dalal).expect(200)).body.items as { id: string; name: string }[];
    const claim = async (name: string) => (await post('broker/claims', dalal, { listingId: shared, customerId: all.find((c) => c.name === name)?.id }).expect(200)).body;
    expect(await claim('Test Buyer One')).toMatchObject({ state: 'SAME', by: 'Test Broker 1' });
    expect(await claim('Test Buyer Three')).toMatchObject({ state: 'TAKEN', by: 'Test Broker 2' });
    // The Broker Network (Phase 5.7): one that he has from there, one that another broker asks him for, two that he can try, one of them only there.
    const network = (await get('network', dalal).expect(200)).body.items as { from: string; access: string; taken: number; mine: boolean; agreement: { active: boolean } | null }[];
    expect(network.map((n) => [n.from, n.access, n.taken, n.agreement?.active ?? null])).toEqual([['Test Broker 3', 'ASK', 0, null], ['Test Broker 2', 'OPEN', 0, null], ['Test Broker 3', 'FIVE', 1, null], ['Test Broker 3', 'OPEN', 1, true], ['Test Broker 1', 'ASK', 0, null]]);
    expect((await get('network/mine', dalal).expect(200)).body.items.map((n: { asks: number; listing: { status: string } }) => [n.asks, n.listing.status])).toEqual([[1, 'LIVE'], [0, 'WAITING']]);
    expect((await get(`agreements/${lent.items[3].id}`, dalal).expect(200)).body.acts.at(-1)).toMatchObject({ what: 'DEAL_DONE', mine: false });
    const [second] = (await db.query(`SELECT id FROM users WHERE full_name = 'Test Broker 2' AND is_test`)).rows;
    const his2 = String(((await post('admin/test-panel/open', own(), { id: second.id }).expect(204)).headers['set-cookie'] as unknown as string[])[0]);
    expect((await get('broker/diary/contacts', `${own()}; ${his2.split(';')[0]}`).expect(200)).body.total).toBe(0);
    const demo = (await db.query(`SELECT id FROM users WHERE full_name = 'Test Broker 4' AND is_test`)).rows[0].id;
    const his4 = String(((await post('admin/test-panel/open', own(), { id: demo }).expect(204)).headers['set-cookie'] as unknown as string[])[0]).split(';')[0];
    expect((await get('network/glimpse', `${own()}; ${his4}`).expect(200)).body).toMatchObject({ total: 5, items: [{}, {}, {}, {}, {}] });
    await get('network', `${own()}; ${his4}`).expect(403);
    const [two] = (await db.query(`SELECT id FROM users WHERE full_name = 'Test Customer 2' AND is_test`)).rows;
    const set = String(((await post('admin/test-panel/open', own(), { id: two.id }).expect(204)).headers['set-cookie'] as unknown as string[])[0]);
    const buyer = `${own()}; ${set.split(';')[0]}`;
    const found = (await get('properties?purpose=SELL&limit=50', buyer).expect(200)).body.items as { id: string }[];
    expect(found.map((l) => l.id)).toEqual(expect.arrayContaining([mine[1]?.id]));
    const real = await make('CUSTOMER');
    for (const id of [real.id, admin.id, randomUUID()]) await post('admin/test-panel/open', own(), { id }).expect(404);
    const theirs = (await get('properties?purpose=SELL&limit=50', own(real)).expect(200)).body.items as { id: string }[];
    expect(theirs.filter((l) => items.some((i) => i.id === l.id))).toEqual([]);
    // Call and WhatsApp have a number, which nobody can have.
    const { rows } = await db.query('SELECT phone_encrypted, phone_hash FROM users WHERE is_test');
    expect(new Set(rows.map((r) => decryptText(secret, 'phone', r.phone_encrypted))).size).toBe(rows.length);
    for (const r of rows) {
      expect(decryptText(secret, 'phone', r.phone_encrypted)).toMatch(/^\+9100000000\d\d$/);
      expect(r.phone_hash).toBeNull();
    }
    const items2 = (await get('admin/audit?limit=20', own()).expect(200)).body.items.filter((r: { by: { id: string } | null; action: string }) => r.by?.id === admin.id && r.action === 'test.fill');
    expect(items2).toMatchObject([{ facts: [{ what: 'properties', to: String(TEST_PROPERTIES.length) }] }]);
  }, 30_000);
});
