import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { DatabaseService, type DbActor } from '../src/database/database.service.js';
import { MessagingService } from '../src/messaging/messaging.service.js';
import { livePolicyVersion, memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const FLAT = '01992000-0000-7000-8000-000000000101';
const CITY = '01992000-0000-7000-8000-000000000301';
const WHY = 'He asked for it on the phone';
const UA = 'Mozilla/5.0 (Linux; Android 14) Chrome/140 Mobile Safari/537.36';

// Super Admin's own hand on an account, a property and the copy of the data (P1 Master Control, V3-2; Phase 10.7).
describe('Add, edit, close, bring back, delete for good (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Person | string) => http().get(`/api/v1/${path}`).set('Cookie', typeof who === 'string' ? who : (who.cookies[0] ?? ''));
  const post = (path: string, who: Person | string, body: object = { reason: WHY }) => http().post(`/api/v1/${path}`).set('Cookie', typeof who === 'string' ? who : (who.cookies[0] ?? '')).set('Idempotency-Key', randomUUID()).send(body);
  const make = (role = 'BROKER', name?: string) => memberWithSessions(db, secret, { role, name });
  const phone = () => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  const facts = (more: object = {}) => ({ role: 'BROKER', fullName: 'Nayan Vora', phone: phone(), email: `n-${randomUUID()}@example.com`, city: 'Junagadh', as: 'demo', ...more });
  const user = async (id: string) => (await db.query('SELECT * FROM users WHERE id = $1', [id])).rows[0];
  const count = async (sql: string, ...values: unknown[]) => (await db.query(`SELECT count(*)::int AS n FROM ${sql}`, values)).rows[0].n as number;
  const log = async (id: string, action: string) => (await db.query('SELECT details FROM audit_logs WHERE entity_id = $1 AND action = $2 ORDER BY created_at DESC', [id, action])).rows.map((r) => r.details);
  const longAgo = (id: string, days = 31) => db.query('UPDATE users SET closed_at = closed_at - make_interval(days => $2) WHERE id = $1', [id, days]);
  const put = async (owner: string, more: object = {}): Promise<string> => {
    const row = {
      id: randomUUID(), owner_id: owner, purpose: 'SELL', status: 'LIVE', type_id: FLAT, city_id: CITY, area_text: 'Zanzarda Road', address_encrypted: encryptText(secret, 'listing-address', 'B-402, Shanti Flats'), description: 'Corner flat',
      size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, sent_at: new Date(), approved_at: new Date(), live_until: new Date(Date.now() + 50 * 86_400_000), confirmed_at: new Date(), updated_at: new Date(), ...more,
    };
    await db.query(`INSERT INTO listings (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
    return row.id;
  };
  const login = async (email: string) => {
    const code = '481516';
    const target = keyedHash(secret, 'otp-target-email', email);
    await db.query(`INSERT INTO otp_challenges (id, purpose, channel, target_hash, code_hash, expires_at, created_at) VALUES ($1, 'LOGIN', 'EMAIL', $2, $3, now() + interval '5 minutes', now())`, [randomUUID(), target, keyedHash(secret, 'otp-code', `${target}:LOGIN:${code}`)]);
    const res = await http().post('/api/v1/auth/login/email').set('User-Agent', UA).send({ email, code, rememberMe: false }).expect(200);
    return (res.headers['set-cookie'] as unknown as string[]).map((c) => c.split(';')[0]).join('; ');
  };

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await make('SUPER_ADMIN', 'Owner');
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('nothing of it without the authenticator code, for staff or for a member', async () => {
    const [who, late] = [await make(), await make('SUPER_ADMIN')];
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '1 hour' WHERE user_id = $1`, [late.id]);
    const listing = await put(who.id);
    const calls: [string, object][] = [
      ['admin/members', facts()], [`admin/members/${who.id}/edit`, { ...facts({ role: undefined, as: undefined }), reason: WHY }], ...['close', 'open-closed', 'delete', 'look'].map((p): [string, object] => [`admin/members/${who.id}/${p}`, { reason: WHY }]),
      ...['delete', 'bring-back', 'forget'].map((p): [string, object] => [`admin/listings/${listing}/${p}`, { reason: WHY }]), [`admin/deletions/data/${randomUUID()}/ready`, {}],
    ];
    const staff = await staffWith(db, secret, ['members.view', 'members.suspend', 'members.view_as', 'listings.status', 'listings.edit', 'listings.approve']);
    for (const [path, body] of calls) {
      expect((await post(path, late, body).expect(403)).body.code, path).toBe('TWO_FACTOR_REQUIRED');
      await post(path, staff, body).expect(403);
      await post(path, who, body).expect(403);
    }
    for (const path of ['numbers', 'accounts?tab=back', 'data', 'listings']) await get(`admin/deletions/${path}`, staff).expect(403);
    expect([(await user(who.id)).status, await count('listings WHERE id = $1 AND deleted_at IS NULL', listing)]).toEqual(['ACTIVE', 1]);
  });

  it('adds a member with the demo of the role; he logs in with a code, agrees himself, and hears it by email', async () => {
    const mail = vi.spyOn(app.get(MessagingService), 'sendMemberAdded').mockResolvedValue();
    const input = facts();
    const { id, mailed } = (await post('admin/members', admin, input).expect(200)).body;
    expect([mailed, mail.mock.calls]).toEqual([true, [[input.email, expect.stringMatching(/\/login$/)]]]);
    const row = await user(id);
    expect(row).toMatchObject({ role: 'BROKER', status: 'DEMO', full_name: 'Nayan Vora', city: 'Junagadh', email: input.email, email_verified_at: null, review_flags: [] });
    expect(Math.round((row.demo_ends_at - Date.now()) / 86_400_000)).toBe(7);
    expect([await count('consents WHERE user_id = $1', id), await count('demo_grants WHERE user_id = $1', id), await log(id, 'member.add')]).toEqual([0, 1, [{ as: 'demo', days: 7 }]]);
    const cookie = await login(input.email);
    expect((await user(id)).email_verified_at).not.toBeNull();
    const consent = (await get('account/consent', cookie).expect(200)).body;
    expect(consent).toMatchObject({ current: false, first: true });
    await post('account/consent', cookie, { acceptTerms: true, acceptPrivacy: true, policyVersion: await livePolicyVersion(db) }).expect(204);
    expect((await get('account/consent', cookie).expect(200)).body).toMatchObject({ current: true, first: false });
    // A customer has no demo; the email that does not go out does not stop anything.
    mail.mockRejectedValue(new Error('down'));
    const buyer = (await post('admin/members', admin, facts({ role: 'CUSTOMER' })).expect(200)).body;
    expect([buyer.mailed, await user(buyer.id)]).toMatchObject([false, { status: 'ACTIVE', demo_ends_at: null }]);
  });

  it('one email and one number = one account, no second free demo, and only right answers', async () => {
    const mine = facts();
    const { id } = (await post('admin/members', admin, mine).expect(200)).body;
    const code = async (more: object, status = 409) => (await post('admin/members', admin, facts(more)).expect(status)).body.code;
    expect(await code({ email: mine.email.toUpperCase() })).toBe('EMAIL_TAKEN');
    expect(await code({ phone: mine.phone })).toBe('PHONE_TAKEN');
    expect(await code({ email: 'x@mailinator.com' }, 400)).toBe('EMAIL_DISPOSABLE');
    for (const bad of [{ role: 'STAFF' }, { role: 'SUPER_ADMIN' }, { phone: '12345' }, { email: 'no' }, { fullName: '' }, { city: '' }, { as: 'free' }, { status: 'ACTIVE' }]) await post('admin/members', admin, facts(bad)).expect(400);
    // His number is another one now: the old one had its demo.
    const other = phone();
    await post(`admin/members/${id}/edit`, admin, { fullName: mine.fullName, city: mine.city, email: mine.email, phone: other, reason: WHY }).expect(204);
    expect(await code({ phone: mine.phone })).toBe('DEMO_USED');
    const opened = (await post('admin/members', admin, facts({ phone: mine.phone, as: 'active' })).expect(200)).body;
    expect(await user(opened.id)).toMatchObject({ status: 'ACTIVE', demo_ends_at: null });
    // Two taps at the same moment: one account.
    const twice = facts();
    const answers = await Promise.all([post('admin/members', admin, twice), post('admin/members', admin, twice)]);
    expect(answers.map((a) => a.status).sort()).toEqual([200, 409]);
  });

  it('corrects name, city, number and email; another email ends the logins, frees Google and keeps the old one', async () => {
    const mail = vi.spyOn(app.get(MessagingService), 'sendEmailChangedNotice').mockResolvedValue();
    const who = await make('VENDOR');
    const old = (await user(who.id)).email as string;
    await db.query('UPDATE users SET google_subject_hash = $2, email_verified_at = now() WHERE id = $1', [who.id, `g-${who.id}`]);
    const first = { fullName: 'Kiran Joshi', city: 'Keshod', phone: phone(), email: old, reason: WHY };
    await post(`admin/members/${who.id}/edit`, admin, first).expect(204);
    expect(await user(who.id)).toMatchObject({ full_name: 'Kiran Joshi', city: 'Keshod', google_subject_hash: `g-${who.id}` });
    await get('account/profile', who).expect(200);
    expect((await post(`admin/members/${who.id}/edit`, admin, first).expect(409)).body.code).toBe('NOTHING_CHANGED');
    const next = `k-${randomUUID()}@example.com`;
    await post(`admin/members/${who.id}/edit`, admin, { ...first, email: next }).expect(204);
    expect(await user(who.id)).toMatchObject({ email: next, email_verified_at: null, google_subject_hash: null });
    await get('account/profile', who).expect(401);
    expect(mail.mock.calls).toEqual([[old, expect.stringMatching(/^k-[^@]+@example.com$/), expect.any(String)]]);
    const seen = (await get(`admin/members/${who.id}`, admin).expect(200)).body;
    expect(seen.oldEmails).toMatchObject([{ email: old }]);
    expect(JSON.stringify(await log(who.id, 'member.edit'))).not.toContain(old);
    // The old one belongs to him: nobody else gets it, he may have it back.
    expect((await post('admin/members', admin, facts({ email: old })).expect(409)).body.code).toBe('EMAIL_RESERVED');
    await post(`admin/members/${who.id}/edit`, admin, { ...first, email: old }).expect(204);
    expect((await user(who.id)).email).toBe(old);
    expect((await post(`admin/members/${admin.id}/edit`, admin, { ...first, email: next }).expect(404)).body.code).toBe('MEMBER_NOT_FOUND');
  });

  it('closed: logged out and off everywhere, open again as it was for 30 days, never after them', async () => {
    const who = await make('BROKER');
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [who.id]);
    await post(`admin/members/${who.id}/close`, admin).expect(204);
    await get('account/profile', who).expect(401);
    expect((await post(`admin/members/${who.id}/close`, admin).expect(409)).body.code).toBe('MEMBER_STATE_CHANGED');
    expect((await get(`admin/members/${who.id}`, admin).expect(200)).body.closed).toMatchObject({ by: 'AANGAN', gone: null });
    const back = (await get('admin/deletions/accounts?tab=back&limit=100', admin).expect(200)).body.items as { id: string }[];
    expect(back.find((i) => i.id === who.id)).toMatchObject({ by: 'AANGAN' });
    expect((await post(`admin/members/${who.id}/delete`, admin).expect(409)).body.code).toBe('BACK_RUNS');
    await post(`admin/members/${who.id}/open-closed`, admin).expect(204);
    expect(await user(who.id)).toMatchObject({ status: 'SUSPENDED', closed_at: null, status_before_close: null });
    await post(`admin/members/${who.id}/close`, admin).expect(204);
    await longAgo(who.id);
    expect((await post(`admin/members/${who.id}/open-closed`, admin).expect(409)).body.code).toBe('BACK_OVER');
    // The database says it too, whoever asks.
    await expect(db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [who.id])).rejects.toThrow('30 days are over');
    expect((await get('admin/deletions/accounts?tab=over&limit=100', admin).expect(200)).body.items.map((i: { id: string }) => i.id)).toContain(who.id);
  });

  it('his own request: Super Admin sees that he asked himself, and what became of it', async () => {
    const who = await make('CUSTOMER');
    await db.query(`UPDATE users SET status = 'CLOSED' WHERE id = $1`, [who.id]);
    await db.query(`INSERT INTO account_requests (id, user_id, kind, created_at) VALUES ($1, $2, 'ACCOUNT_DELETE', now())`, [randomUUID(), who.id]);
    expect((await get(`admin/members/${who.id}`, admin).expect(200)).body.closed.by).toBe('MEMBER');
    await post(`admin/members/${who.id}/open-closed`, admin).expect(204);
    expect((await db.query('SELECT status::text, outcome, handled_by FROM account_requests WHERE user_id = $1', [who.id])).rows).toEqual([{ status: 'DONE', outcome: 'OPENED', handled_by: admin.id }]);
  });

  it('for good: what was his alone is gone, his email and number are free, a second free demo is not', async () => {
    const mine = facts();
    const { id } = (await post('admin/members', admin, mine).expect(200)).body;
    const next = `z-${randomUUID()}@example.com`;
    await post(`admin/members/${id}/edit`, admin, { fullName: mine.fullName, city: mine.city, phone: mine.phone, email: next, reason: WHY }).expect(204);
    const cookie = await login(next);
    await post('broker/diary/contacts', cookie, { kind: 'OWNER', name: 'Harsh Dave', phone: '9825011111' });
    const listing = await put(id);
    await db.query(`INSERT INTO listing_files (id, listing_id, owner_id, kind, position, bytes) VALUES ($1, $2, $3, 'PHOTO', 1, 10)`, [randomUUID(), listing, id]);
    await db.query('INSERT INTO saved_listings (id, user_id, listing_id) VALUES ($1, $2, $3)', [randomUUID(), id, await put((await make()).id)]);
    await post(`admin/members/${id}/close`, admin).expect(204);
    await longAgo(id);
    // Not the database function without Super Admin, and not for one whose days still run.
    const service = app.get(DatabaseService);
    const ask = (actor: DbActor, who: string) => service.run(actor, (d) => d.$queryRaw`SELECT app_forget_member(${who}::uuid) AS ok`);
    expect(await ask({ kind: 'system', reason: 'test' }, id)).toEqual([{ ok: false }]);
    expect(await ask({ kind: 'member', userId: id, role: 'BROKER' }, id)).toEqual([{ ok: false }]);
    await post(`admin/members/${id}/delete`, admin).expect(204);
    expect(await user(id)).toMatchObject({ full_name: 'Deleted member', email: `deleted-${id}@aangan.invalid`, phone_hash: null, phone_encrypted: null, city: null, status: 'CLOSED' });
    expect((await user(id)).forgotten_at).not.toBeNull();
    for (const table of ['broker_contacts WHERE broker_id = $1', 'saved_listings WHERE user_id = $1', 'devices WHERE user_id = $1', 'retired_emails WHERE user_id = $1', 'listing_files WHERE owner_id = $1 AND deleted_at IS NULL', 'listings WHERE owner_id = $1 AND (deleted_at IS NULL OR address_encrypted IS NOT NULL OR description IS NOT NULL)']) expect([table, await count(table, id)]).toEqual([table, 0]);
    // The record of what Aangan did stays, without the reason being lost.
    expect([await log(id, 'member.forget'), (await log(id, 'member.close')).length]).toEqual([[{ reason: WHY }], 1]);
    expect((await get(`admin/members?q=${encodeURIComponent('Deleted member')}`, admin).expect(200)).body.total).toBe(0);
    expect((await get(`admin/members/${id}`, admin).expect(200)).body.closed.gone).toEqual(expect.any(String));
    expect((await post(`admin/members/${id}/open-closed`, admin).expect(409)).body.code).toBe('MEMBER_STATE_CHANGED');
    // A new account may have them; the free demo is remembered by number and by each of his emails.
    for (const more of [{ phone: mine.phone }, { email: mine.email }, { email: next }]) expect((await post('admin/members', admin, facts(more)).expect(409)).body.code).toBe('DEMO_USED');
    await post('admin/members', admin, facts({ phone: mine.phone, email: next, as: 'active' })).expect(200);
  });

  it('a property: away for everybody, back within 30 days, for good after them; its owner hears it and cannot bring it back', async () => {
    const owner = await make('CUSTOMER');
    const id = await put(owner.id);
    await post(`admin/listings/${id}/delete`, admin).expect(204);
    await get(`my-listings/${id}`, owner).expect(404);
    await post(`my-listings/${id}/restore`, owner, {}).expect(404);
    await get(`properties/${id}`, owner).expect(404);
    expect((await get('news?locale=en', owner).expect(200)).body.items[0]).toMatchObject({ kind: 'LISTING.TAKEN_AWAY' });
    expect((await get('admin/deletions/listings', admin).expect(200)).body.items.find((l: { id: string }) => l.id === id)).toMatchObject({ owner: { id: owner.id }, over: false });
    expect((await post(`admin/listings/${id}/forget`, admin).expect(409)).body.code).toBe('LISTING_CHANGED');
    await post(`admin/listings/${id}/bring-back`, admin).expect(204);
    await get(`properties/${id}`, owner).expect(200);
    await post(`admin/listings/${id}/delete`, admin).expect(204);
    await db.query(`UPDATE listings SET taken_away_at = taken_away_at - interval '31 days' WHERE id = $1`, [id]);
    await post(`admin/listings/${id}/bring-back`, admin).expect(409);
    await post(`admin/listings/${id}/forget`, admin).expect(204);
    expect((await db.query('SELECT address_encrypted, description, taken_away_at, deleted_at IS NOT NULL AS gone FROM listings WHERE id = $1', [id])).rows).toEqual([{ address_encrypted: null, description: null, taken_away_at: null, gone: true }]);
    await post(`admin/listings/${id}/forget`, admin).expect(404);
    expect((await log(owner.id, 'listing.take_away')).length).toBe(2);
    // The owner's own hand cannot touch it, also straight in the database.
    const other = await put(owner.id);
    await post(`admin/listings/${other}/delete`, admin).expect(204);
    await expect(app.get(DatabaseService).run({ kind: 'member', userId: owner.id, role: 'CUSTOMER' }, (d) => d.listing.updateMany({ where: { id: other }, data: { deletedAt: null, takenAwayAt: null } }))).rejects.toThrow();
  });

  it('the copy of the data: ready only when Super Admin says so, downloaded only by the member, for 7 days', async () => {
    const mail = vi.spyOn(app.get(MessagingService), 'sendDataReady').mockResolvedValue();
    const who = await make('BROKER', 'Bhargav Rana');
    await put(who.id);
    await post('broker/diary/contacts', who, { kind: 'OWNER', name: 'Harsh Dave', phone: '9825011111' });
    await get('account/data-copy', who).expect(409);
    await post('account/data-request', who, {}).expect(204);
    await get('account/data-copy', who).expect(409);
    const ask = (await get('admin/deletions/data?limit=100', admin).expect(200)).body.items.find((i: { member: { id: string } }) => i.member.id === who.id);
    expect((await post(`admin/deletions/data/${ask.id}/ready`, admin, {}).expect(200)).body).toEqual({ mailed: true });
    await post(`admin/deletions/data/${ask.id}/ready`, admin, {}).expect(409);
    expect(mail).toHaveBeenCalledOnce();
    expect((await get('account/profile', who).expect(200)).body).toMatchObject({ dataRequestOpen: false, dataReadyUntil: expect.any(String) });
    const { sections } = (await get('account/data-copy', who).expect(200)).body as { sections: { what: string; rows: Record<string, unknown>[] }[] };
    expect(sections.map((s) => s.what)).toEqual(['account', 'devices', 'properties', 'contacts']);
    expect(sections[0]!.rows[0]).toMatchObject({ name: 'Bhargav Rana' });
    expect(sections[2]!.rows[0]).toMatchObject({ address: 'B-402, Shanti Flats', price: 4_500_000 });
    expect(sections[3]!.rows[0]).toMatchObject({ name: 'Harsh Dave' });
    expect((await log(who.id, 'account.data_download')).length).toBe(1);
    // Nobody else has one, and not somebody who only looks at his screens.
    await get('account/data-copy', await make()).expect(409);
    const look = (await post(`admin/members/${who.id}/look`, admin).expect(204)).headers['set-cookie'] as unknown as string[];
    const cookie = `${admin.cookies[0]}; ${look.find((c) => c.startsWith('aangan_look='))!.split(';')[0]}`;
    expect((await get('account/data-copy', cookie)).status).toBe(403);
    await db.query(`UPDATE account_requests SET handled_at = handled_at - interval '8 days' WHERE user_id = $1`, [who.id]);
    await get('account/data-copy', who).expect(409);
  });

  it('"View as user" for Super Admin: his screens, nothing can be changed, never the private stock of a broker', async () => {
    const who = await make('BROKER', 'Bhargav Rana');
    const [shown, hidden] = [await put(who.id), await put(who.id, { off_website: true })];
    const set = (await post(`admin/members/${who.id}/look`, admin).expect(204)).headers['set-cookie'] as unknown as string[];
    const cookie = `${admin.cookies[0]}; ${set.find((c) => c.startsWith('aangan_look='))!.split(';')[0]}`;
    // His own screen shows the whole email to Super Admin (owner, 24/12/2026).
    expect((await get('auth/session', cookie).expect(200)).body.member).toMatchObject({ id: who.id, email: `t-${who.id}@example.com`, fullName: 'Bhargav Rana', look: { until: expect.any(String) } });
    expect((await get('my-listings', cookie).expect(200)).body.items.map((l: { id: string }) => l.id)).toEqual([shown]);
    expect(hidden).toBeTruthy();
    await post('account/profile', cookie, { fullName: 'Somebody Else', city: 'Keshod' }).expect(403);
    await get('admin/members', cookie).expect(403);
    expect([(await user(who.id)).full_name, await log(who.id, 'member.look')]).toEqual(['Bhargav Rana', [{ reason: WHY }]]);
    await post('auth/look/end', cookie, {}).expect(204);
    await get('admin/members', admin).expect(200);
    // The way of the staff asks no code, so it is not his.
    await post(`care/members/${who.id}/look`, admin).expect(403);
    // Only a member, never somebody of the team, a test account or a closed one.
    for (const id of [admin.id, (await staffWith(db, secret, [])).id]) await post(`admin/members/${id}/look`, admin).expect(404);
  });
});
