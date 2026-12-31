import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { undone } from '../src/admin/settings-back.js';
import { createApp } from '../src/bootstrap.js';
import { FeaturesService } from '../src/features/features.service.js';
import { indiaDay } from '../src/common/india-day.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const WHY = 'The server moves tonight';
const KEYS = ['emergency', 'limits', 'news.off', 'listings.per_day', 'security.device_limits', 'security.login_session'];
const inDays = (n: number) => indiaDay(new Date(Date.now() + n * 86_400_000));

describe('one change taken back', () => {
  it('only what that change touched; later changes of the same setting stay', () => {
    expect(undone({ login: 300, search: 100 }, { login: 600, search: 600 }, { login: 300, search: 600 })).toEqual({ login: 600, search: 100 });
    expect(undone(['a', 'b', 'c'], ['a'], ['a', 'b'])).toEqual(['a', 'c']);
    expect(undone(['c'], ['a', 'c'], ['c'])).toEqual(['c', 'a']);
    expect(undone({ readOnly: 'x' }, {}, { maintenance: 'y' })).toEqual({ readOnly: 'x' });
    expect(undone({}, { google: 'x' }, {})).toEqual({ google: 'x' });
    expect(undone({ days: { BROKER: 9 }, on: true }, { days: { BROKER: 7 }, on: true }, { days: { BROKER: 9 }, on: true })).toEqual({ days: { BROKER: 7 }, on: true });
    expect(undone(9, 5, 9)).toBe(5);
  });
});

// P1 Master Control: emergency switches, a switch for some days, going back, settings as a file (Phase 10.6).
describe('Master Control 2 (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let admin: Person;
  const made: string[] = [];
  const person = async (role: string) => {
    const one = await memberWithSessions(db, testConfig().hashSecret, { role });
    made.push(one.id);
    return one;
  };
  const get = (path: string, who?: { cookies: string[] }) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, body: object, who: { cookies: string[] } | null = admin) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const pull = (what: string, stop = true) => post('admin/emergency', { what, stop, reason: WHY }).expect(204);
  const stopped = async () => Object.keys((await get('admin/emergency', admin).expect(200)).body.stopped);
  const log = async () => (await get('admin/audit?group=settings&limit=10', admin).expect(200)).body.items as { id: string; action: string; back?: true; facts: object[]; reason: string }[];
  const back = (id: string) => post(`admin/audit/${id}/back`, { reason: 'It was a mistake' });
  const refused = async (answer: request.Test, code: string) => expect((await answer.expect(403)).body.code).toBe(code);
  const clean = async () => {
    await db.query('DELETE FROM feature_rules');
    await db.query('DELETE FROM platform_settings WHERE key = ANY ($1)', [KEYS]);
  };

  beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
  });
  beforeEach(async () => {
    await clean();
    await app?.close();
    app = await createApp(testConfig());
    await app.init();
    admin = await person('SUPER_ADMIN');
  });
  afterEach(clean);
  afterAll(async () => {
    await app.close();
    await db.query('DELETE FROM users WHERE id = ANY ($1::uuid[])', [made]);
    await db.end();
  });

  it('only Super Admin, with a reason and a fresh authenticator check', async () => {
    const staff = await staffWith(db, testConfig().hashSecret, ['tickets.work']);
    made.push(staff.id);
    const broker = await person('BROKER');
    const calls: [string, object][] = [
      ['admin/emergency', { what: 'maintenance', stop: true }],
      ['admin/emergency/reset', {}],
      [`admin/audit/${randomUUID()}/back`, {}],
      ['admin/settings-file', { file: '{}' }],
    ];
    for (const path of ['admin/emergency', 'admin/settings-file']) {
      await get(path).expect(401);
      for (const who of [staff, broker]) await get(path, who).expect(403);
    }
    for (const [path, body] of calls) {
      for (const who of [staff, broker]) await post(path, { ...body, reason: WHY }, who).expect(403);
      await post(path, body).expect(400);
    }
    await db.query("UPDATE sessions SET two_factor_verified_at = now() - interval '1 hour' WHERE user_id = $1", [admin.id]);
    for (const [path, body] of calls) await refused(post(path, { ...body, reason: WHY }), 'TWO_FACTOR_REQUIRED');
    expect(await stopped()).toEqual([]);
  });

  it('maintenance: closed for everybody, also staff; Super Admin works on, and anybody can still reach the login', async () => {
    const staff = await staffWith(db, testConfig().hashSecret, ['tickets.work']);
    made.push(staff.id);
    const broker = await person('BROKER');
    await pull('maintenance');
    for (const who of [undefined, broker, staff]) {
      await refused(get('auth/session', who), 'MAINTENANCE');
      await refused(get('site/home', who), 'MAINTENANCE');
    }
    await refused(post('my-listings', {}, broker), 'MAINTENANCE');
    for (const open of ['auth/login-options', 'captcha/config', 'support/contact', 'app/version-policy', 'health']) expect((await get(open)).status, open).not.toBe(403);
    // His own login: every step of it answers, and then he is in.
    expect((await post('otp/email/send', { email: 'nobody', purpose: 'login', captchaToken: 'x' }, null)).status).toBe(400);
    expect((await get('auth/session', admin).expect(200)).body).toMatchObject({ member: { role: 'SUPER_ADMIN' }, notices: [{ words: { en: 'Emergency switch: Aangan is closed' } }] });
    await get('admin/members', admin).expect(200);
    await pull('maintenance', false);
    await get('auth/session', broker).expect(200);
    expect((await log()).slice(0, 2)).toMatchObject([
      { action: 'emergency.change', reason: WHY, facts: [{ what: 'stop_maintenance', from: 'true', to: 'false' }] },
      { action: 'emergency.change', facts: [{ what: 'stop_maintenance', from: 'false', to: 'true' }] },
    ]);
  });

  it('a bad version is switched off: every copy made before that moment refreshes itself; over again with one tap (V5-19; Phase 10.14)', async () => {
    const policy = async () => (await get('app/version-policy').expect(200)).body;
    expect(await policy()).toEqual({ minBuild: 0, blocked: [] });
    const before = Number(new Date().toISOString().replace(/\D/g, '').slice(0, 12));
    await pull('oldApps');
    expect((await policy()).minBuild).toBeGreaterThanOrEqual(before);
    expect(String((await policy()).minBuild)).toHaveLength(12);
    const broker = await person('BROKER');
    // Nobody is shut out by it, and members read nothing about it.
    expect((await get('auth/session', broker).expect(200)).body.notices ?? []).toEqual([]);
    expect((await get('auth/session', admin).expect(200)).body.notices[0].words.en).toBe('Emergency switch: old versions of the app are switched off');
    await pull('oldApps', false);
    expect(await policy()).toEqual({ minBuild: 0, blocked: [] });
  });

  it('only looking: everything can be read, nothing changes, the ways in and out stay; the members are told', async () => {
    const staff = await staffWith(db, testConfig().hashSecret, ['tickets.work']);
    made.push(staff.id);
    const broker = await person('BROKER');
    await pull('readOnly');
    await get('broker/deals', broker).expect(200);
    await get('site/home').expect(200);
    await refused(post('broker/diary/contacts', { name: 'Kiran Vyas', phone: '9825012345' }, broker), 'READ_ONLY');
    await refused(post('tickets', {}, staff), 'READ_ONLY');
    await refused(post('site/message', {}, null), 'READ_ONLY');
    for (const who of [broker, staff]) expect((await get('auth/session', who).expect(200)).body.notices[0].words.en).toMatch(/You can look at everything/);
    expect((await post('auth/logout', {}, broker)).status).toBeLessThan(300);
    // Super Admin still changes what he wants.
    await post('admin/watch/limits', { what: 'search', value: 500, reason: WHY }).expect(204);
    expect((await get('auth/session', admin).expect(200)).body.notices[0].words.en).toBe('Emergency switch: only looking');
  });

  it('no new accounts, no new properties, no Google login: only that, everything else goes on', async () => {
    const [customer, broker, builder] = [await person('CUSTOMER'), await person('BROKER'), await person('BUILDER')];
    expect((await get('auth/login-options').expect(200)).body).toMatchObject({ email: true, google: true, signup: true });
    await pull('signup');
    await refused(post('auth/register', {}, null), 'SIGNUP_OFF');
    await refused(post('auth/register/check', {}, null), 'SIGNUP_OFF');
    await refused(post('otp/email/send', { email: 'new@example.com', purpose: 'register', captchaToken: 'x' }, null), 'SIGNUP_OFF');
    expect((await post('otp/email/send', { email: 'nobody', purpose: 'login', captchaToken: 'x' }, null)).status).toBe(400);
    await pull('listing');
    for (const [path, who] of [['my-listings', customer], [`my-listings/${randomUUID()}/send`, broker], [`my-listings/${randomUUID()}/again`, broker], [`my-listings/${randomUUID()}/copy`, broker], ['builder/projects', builder], [`builder/projects/${randomUUID()}/send`, builder]] as const) {
      await refused(post(path, {}, who), 'LISTING_OFF');
    }
    // One he has already: price, sold, taking it away go on.
    expect((await post(`my-listings/${randomUUID()}/available`, {}, broker)).body.code).not.toBe('LISTING_OFF');
    await pull('google');
    await refused(post('auth/google/start', { captchaToken: 'x', rememberMe: false }, null), 'GOOGLE_OFF');
    expect((await get('auth/google/callback?code=x&state=y')).headers.location).toMatch(/GOOGLE_(OFF|FAILED)/);
    expect((await get('auth/login-options').expect(200)).body).toMatchObject({ email: true, google: false, signup: false });
    await get('auth/session', customer).expect(200);
    expect(await stopped()).toEqual(['signup', 'listing', 'google']);
    await post('admin/emergency/reset', { reason: WHY }).expect(204);
    expect(await stopped()).toEqual([]);
    expect((await post('auth/register', {}, null)).body.code).not.toBe('SIGNUP_OFF');
  });

  it('a switch for some days: before them and after them it is as always, and the lasting rule waits behind it', async () => {
    const broker = await person('BROKER');
    const off = async () => (await get('auth/session', broker).expect(200)).body.member.off;
    const turn = (change: object, status = 204) => post('admin/features', { feature: 'diary', scope: 'ROLE', role: 'BROKER', reason: WHY, ...change }).expect(status);
    const move = async (from: string | null, until: string | null) => {
      await db.query('ALTER TABLE feature_rules DISABLE TRIGGER feature_rules_guard');
      await db.query('UPDATE feature_rules SET from_at = $1, until_at = $2 WHERE ended_at IS NULL AND (from_at IS NOT NULL OR until_at IS NOT NULL)', [from, until]);
      await db.query('ALTER TABLE feature_rules ENABLE TRIGGER feature_rules_guard');
      await app.get(FeaturesService).refresh();
    };
    for (const wrong of [{ from: inDays(3), until: inDays(2) }, { until: inDays(-1) }, { from: '2027-02-31' }, { timed: true }]) expect((await turn({ to: 'SOON', ...wrong }, 400)).body.code, JSON.stringify(wrong)).toBe('FEATURE_TIME');
    await turn({ to: 'SOON', from: inDays(1), until: inDays(3) });
    expect((await get('admin/features', admin)).body).toMatchObject([{ feature: 'diary', state: 'SOON', from: inDays(1), until: inDays(3), running: false }]);
    expect(await off()).toBeUndefined();
    await get('broker/diary/contacts', broker).expect(200);
    await move(new Date(Date.now() - 60_000).toISOString(), new Date(Date.now() + 60_000).toISOString());
    expect(await off()).toEqual({ diary: 'SOON' });
    await refused(get('broker/diary/contacts', broker), 'FEATURE_OFF');
    // The lasting rule of the same people stands behind it.
    await turn({ to: 'LOCK' });
    expect(await off()).toEqual({ diary: 'SOON' });
    await move(null, new Date(Date.now() - 1000).toISOString());
    expect(await off()).toEqual({ diary: 'LOCK' });
    expect((await get('admin/features', admin)).body).toHaveLength(1);
    // Off for good, on for some days: from today, so at once.
    await turn({ to: 'ON', from: inDays(0), until: inDays(0) });
    expect(await off()).toBeUndefined();
    expect((await log())[0]).toMatchObject({ action: 'feature.change', facts: [{ what: 'feature_diary', from: 'LOCK', to: 'ON' }, { what: 'from', to: inDays(0) }, { what: 'until', to: inDays(0) }] });
    // Taken away: only the one with a time.
    await turn({ to: 'SAME', timed: true });
    expect(await off()).toEqual({ diary: 'LOCK' });
  });

  it('put it back: settings and switches, by the line of the change log; what came later stays', async () => {
    const broker = await person('BROKER');
    const off = async () => (await get('auth/session', broker).expect(200)).body.member.off;
    await post('admin/watch/limits', { what: 'search', value: 500, reason: WHY }).expect(204);
    const [first] = await log();
    expect(first).toMatchObject({ action: 'limits.change', back: true });
    await post('admin/watch/limits', { what: 'login', value: 400, reason: WHY }).expect(204);
    await back(first!.id).expect(204);
    expect((await get('admin/watch', admin).expect(200)).body.limits.now).toMatchObject({ search: 600, login: 400 });
    expect((await log())[0]).toMatchObject({ action: 'limits.change', reason: 'It was a mistake', facts: [{ what: 'limit_search', from: '500', to: '600' }] });

    await pull('google');
    await back((await log())[0]!.id).expect(204);
    expect(await stopped()).toEqual([]);

    const turn = (to: string, more = {}) => post('admin/features', { feature: 'diary', scope: 'ROLE', role: 'BROKER', to, reason: WHY, ...more }).expect(204);
    await turn('SOON');
    const made = (await log())[0]!;
    await turn('LOCK');
    await back((await log())[0]!.id).expect(204);
    expect(await off()).toEqual({ diary: 'SOON' });
    await back(made.id).expect(204);
    expect(await off()).toBeUndefined();

    await turn('LOCK');
    await post('admin/features', { feature: 'deals', scope: 'MEMBER', memberId: broker.id, to: 'HIDDEN', reason: WHY }).expect(204);
    await post('admin/features/reset', { reason: WHY }).expect(204);
    expect(await off()).toBeUndefined();
    const reset = (await log())[0]!;
    expect(reset).toMatchObject({ action: 'feature.reset', back: true });
    await turn('SOON');
    await back(reset.id).expect(204);
    // The diary was changed after it: that stays.
    expect(await off()).toEqual({ diary: 'SOON', deals: 'HIDDEN' });
    expect((await log())[0]).toMatchObject({ action: 'feature.restore', facts: [{ what: 'rules', to: '1' }] });
    expect((await log())[0]!.back).toBeUndefined();

    expect((await back(randomUUID()).expect(404)).body.code).toBe('NOT_FOUND');
    await db.query("DELETE FROM platform_settings WHERE key = 'security.login_session'");
  });

  it('the settings as a file: saved, looked at, used again; a wrong file changes nothing', async () => {
    const broker = await person('BROKER');
    await post('admin/watch/limits', { what: 'search', value: 500, reason: WHY }).expect(204);
    await post('admin/features', { feature: 'diary', scope: 'ROLE', role: 'BROKER', to: 'SOON', reason: WHY }).expect(204);
    await post('admin/features', { feature: 'deals', scope: 'MEMBER', memberId: broker.id, to: 'HIDDEN', reason: WHY }).expect(204);
    const file = (await get('admin/settings-file', admin).expect(200)).body;
    expect(file).toMatchObject({ aangan: 'settings', version: 1, settings: { limits: { search: 500 }, 'news.off': [], 'listings.per_day': 5 }, features: [{ feature: 'diary', scope: 'ROLE', role: 'BROKER', to: 'SOON' }] });
    // Nothing about one member, no company and no key leaves with it.
    expect(JSON.stringify(file)).not.toMatch(new RegExp('provider|secret|@', 'i'));
    // "deals" is a tick of the plans, but his own switch is not in it.
    expect(JSON.stringify(file.features)).not.toContain('deals');
    const check = async (text: string) => (await post('admin/settings-file/check', { file: text }).expect(200)).body;
    expect(await check(JSON.stringify(file))).toEqual([]);

    await post('admin/watch/limits', { what: 'search', value: 300, reason: WHY }).expect(204);
    await post('admin/features', { feature: 'diary', scope: 'ROLE', role: 'BROKER', to: 'SAME', reason: WHY }).expect(204);
    await post('admin/features', { feature: 'reports', scope: 'ALL', to: 'SOON', reason: WHY }).expect(204);
    expect(await check(JSON.stringify(file))).toMatchObject([
      { action: 'limits.change', facts: [{ what: 'limit_search', from: '300', to: '500' }] },
      { action: 'feature.change', facts: [{ what: 'feature_diary', role: 'BROKER', from: 'ON', to: 'SOON' }] },
      { action: 'feature.change', facts: [{ what: 'feature_reports', from: 'SOON', to: 'ON' }] },
    ]);
    expect((await get('admin/watch', admin)).body.limits.now.search).toBe(300);
    await post('admin/settings-file', { file: JSON.stringify(file), reason: WHY }).expect(204);
    expect(await check(JSON.stringify(file))).toEqual([]);
    expect((await get('admin/watch', admin)).body.limits.now.search).toBe(500);
    // His rule about one member was never in the file: it stays.
    expect((await get('auth/session', broker).expect(200)).body.member.off).toEqual({ diary: 'SOON', deals: 'HIDDEN' });

    for (const wrong of ['', 'x', '[]', 'null', '{"aangan":"settings"}', JSON.stringify({ ...file, version: 2 }), JSON.stringify({ ...file, features: [{ feature: 'panel', scope: 'ALL', to: 'SOON' }] }), JSON.stringify({ ...file, features: [{ feature: 'diary', scope: 'MEMBER', to: 'SOON' }] }), JSON.stringify({ ...file, features: [null] }), JSON.stringify({ ...file, settings: { ...file.settings, 'listings.per_day': 'many' } })]) {
      expect((await post('admin/settings-file', { file: wrong, reason: WHY }).expect(400)).body.code, wrong.slice(0, 60)).toBe('FILE_NOT_OURS');
    }
    await post('admin/settings-file', { file: 'x'.repeat(60_001), reason: WHY }).expect(400);
  });
});
