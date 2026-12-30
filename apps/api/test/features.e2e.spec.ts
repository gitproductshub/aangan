import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { FEATURES, featureOfPage, SITE_FEATURES } from '@aangan/validation';
import pg from 'pg';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { DatabaseService } from '../src/database/database.service.js';
import { closest, FeaturesService } from '../src/features/features.service.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const WHY = 'Not ready yet';

describe('which feature a page belongs to', () => {
  it('the pages below a page too, the nearer feature first, and nothing where everybody always comes in', () => {
    for (const [path, key] of [
      ['/app/diary', 'diary'], ['/app/diary/property/1/edit', 'diary'], ['/app/projects/7', 'projects'], ['/app/projects/7/units/add', 'projects'], ['/app/projects/7/money', 'money'],
      ['/app/projects/7/vendors', 'vendors'], ['/app/projects/7/open', 'brokers'], ['/app/projects/7/locker', 'locker'], ['/app/find/projects/3', 'find'], ['/app/enquiries?of=investors', 'enquiries'], ['/app/partners', 'enquiries'],
      ['/app', null], ['/app/settings', null], ['/app/help', null], ['/app/my-tickets/1', null], ['/app/notifications', null], ['/app/account', null], ['/app/plan', null], ['/app/agreements/1', null], ['/app/diaryx', null],
    ] as const) expect(featureOfPage(path), path).toBe(key);
    expect(featureOfPage('/vendors/7', SITE_FEATURES)).toBe('siteDirectory');
    expect(featureOfPage('/properties', SITE_FEATURES)).toBeNull();
    // Every page of a feature is found again.
    for (const [key, { pages }] of Object.entries(FEATURES)) for (const page of pages) expect(featureOfPage(page.replaceAll('*', '1'))).toBe(key);
  });

  it('the closest rule wins: one member, plan, role, everybody', () => {
    const rules = ['ROLE', 'MEMBER', 'ALL', 'PLAN'].map((scope) => ({ scope }));
    for (const best of ['MEMBER', 'PLAN', 'ROLE', 'ALL']) {
      expect(closest(rules)?.scope).toBe(best);
      rules.splice(rules.findIndex((r) => r.scope === best), 1);
    }
    expect(closest(rules)).toBeNull();
  });
});

// Super Admin > Aangan control > "Features" (P1 Master Control 1, 2, 3, 6; Phase 10.5).
describe('Master Control: features (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let admin: Person;
  const made: string[] = [];
  const person = async (role: string, status = 'ACTIVE') => {
    const one = await memberWithSessions(db, testConfig().hashSecret, { role, status });
    if (status === 'DEMO') await db.query("UPDATE users SET demo_started_at = now(), demo_ends_at = now() + interval '9 days' WHERE id = $1", [one.id]);
    made.push(one.id);
    return one;
  };
  const get = (path: string, who?: { cookies: string[] }) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, body: object, who: { cookies: string[] } = admin) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const turn = (change: object) => post('admin/features', { reason: WHY, ...change }).expect(204);
  const off = async (who: Person) => (await get('auth/session', who).expect(200)).body.member.off;
  const rules = async () => (await get('admin/features', admin).expect(200)).body as { feature: string; scope: string; state: string }[];
  const clean = async () => {
    await db.query('DELETE FROM feature_rules');
    await app?.get(FeaturesService).refresh();
  };

  beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    app = await createApp(testConfig());
    await app.init();
  });
  beforeEach(async () => {
    await clean();
    admin = await person('SUPER_ADMIN');
  });
  afterEach(clean);
  afterAll(async () => {
    await app.close();
    await db.query('DELETE FROM users WHERE id = ANY ($1::uuid[])', [made]);
    await db.end();
  });

  it('only Super Admin; every change needs a fresh authenticator check and a reason', async () => {
    const staff = await staffWith(db, testConfig().hashSecret, ['tickets.work']);
    made.push(staff.id);
    const broker = await person('BROKER');
    const change = { feature: 'diary', scope: 'ROLE', role: 'BROKER', to: 'SOON' };
    await get('admin/features').expect(401);
    for (const who of [staff, broker]) {
      await get('admin/features', who).expect(403);
      await post('admin/features', { ...change, reason: WHY }, who).expect(403);
      await post('admin/features/reset', { reason: WHY }, who).expect(403);
    }
    await post('admin/features', change).expect(400);
    await db.query("UPDATE sessions SET two_factor_verified_at = now() - interval '1 hour' WHERE user_id = $1", [admin.id]);
    for (const path of ['admin/features', 'admin/features/reset']) expect((await post(path, { ...(path.endsWith('reset') ? {} : change), reason: WHY }).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    expect(await rules()).toEqual([]);
  });

  it('off for a role: refused on the server at once, his screens know it; nobody else is touched, and it can go back', async () => {
    const [broker, customer] = [await person('BROKER'), await person('CUSTOMER')];
    await get('broker/diary/contacts', broker).expect(200);
    expect(await off(broker)).toBeUndefined();
    await turn({ feature: 'diary', scope: 'ROLE', role: 'BROKER', to: 'SOON' });
    expect((await get('broker/diary/contacts', broker).expect(403)).body.code).toBe('FEATURE_OFF');
    expect((await post('broker/diary/contacts', { name: 'A', phone: '9876543210' }, broker).expect(403)).body.code).toBe('FEATURE_OFF');
    expect(await off(broker)).toEqual({ diary: 'SOON' });
    await get('broker/deals', broker).expect(200);
    expect(await off(customer)).toBeUndefined();
    // What a role may not do stays closed as before, whatever a switch says.
    expect((await get('broker/diary/contacts', customer).expect(403)).body.code).toBe('NOT_ALLOWED');
    expect(await off(admin)).toBeUndefined();
    const log = (await get('admin/audit?group=settings&limit=10', admin).expect(200)).body.items[0];
    expect(log).toMatchObject({ action: 'feature.change', reason: WHY, facts: [{ what: 'feature_diary', role: 'BROKER', from: 'ON', to: 'SOON' }] });
    await turn({ feature: 'diary', scope: 'ROLE', role: 'BROKER', to: 'ON' });
    await get('broker/diary/contacts', broker).expect(200);
    // On again is the start: no rule is left, but what was stays as history.
    expect(await rules()).toEqual([]);
    expect((await db.query("SELECT is_on, ended_at IS NOT NULL AS over FROM feature_rules WHERE feature = 'diary'")).rows).toEqual([{ is_on: false, over: true }]);
  });

  it('the closest rule wins: member before plan, plan before role, role before everybody', async () => {
    const [active, demo, one, vendor] = [await person('BROKER'), await person('BROKER', 'DEMO'), await person('BROKER', 'DEMO'), await person('VENDOR')];
    const looks = async () => [await off(active), await off(demo), await off(one), await off(vendor)].map((x) => x?.enquiries ?? 'ON');
    await turn({ feature: 'enquiries', scope: 'ALL', to: 'SOON' });
    expect(await looks()).toEqual(['SOON', 'SOON', 'SOON', 'SOON']);
    await turn({ feature: 'enquiries', scope: 'ROLE', role: 'BROKER', to: 'ON' });
    expect(await looks()).toEqual(['ON', 'ON', 'ON', 'SOON']);
    await turn({ feature: 'enquiries', scope: 'PLAN', role: 'BROKER', plan: 'DEMO', to: 'LOCK' });
    expect(await looks()).toEqual(['ON', 'LOCK', 'LOCK', 'SOON']);
    await turn({ feature: 'enquiries', scope: 'MEMBER', memberId: one.id, to: 'ON' });
    expect(await looks()).toEqual(['ON', 'LOCK', 'ON', 'SOON']);
    await get('enquiries?side=in', one).expect(200);
    await get('enquiries?side=in', demo).expect(403);
    expect((await get('admin/features', admin).expect(200)).body[0]).toMatchObject({ feature: 'enquiries', scope: 'MEMBER', state: 'ON', reason: WHY, by: 'Ramesh Patel', member: { id: one.id, name: 'Ramesh Patel', role: 'BROKER' } });
    // The same said twice is one rule, and a rule that says nothing new is not written.
    await turn({ feature: 'enquiries', scope: 'MEMBER', memberId: one.id, to: 'ON' });
    await turn({ feature: 'enquiries', scope: 'MEMBER', memberId: active.id, to: 'ON' });
    expect(await rules()).toHaveLength(4);
    await turn({ feature: 'enquiries', scope: 'MEMBER', memberId: one.id, to: 'HIDDEN' });
    expect(await looks()).toEqual(['ON', 'LOCK', 'HIDDEN', 'SOON']);
    await turn({ feature: 'enquiries', scope: 'MEMBER', memberId: one.id, to: 'SAME' });
    expect(await looks()).toEqual(['ON', 'LOCK', 'LOCK', 'SOON']);
    expect(await rules()).toHaveLength(3);
    await post('admin/features/reset', { reason: WHY }).expect(204);
    expect(await looks()).toEqual(['ON', 'ON', 'ON', 'ON']);
    expect((await get('admin/audit?group=settings&limit=10', admin).expect(200)).body.items[0]).toMatchObject({ action: 'feature.reset', facts: [{ what: 'rules', to: '3' }] });
  });

  it('a whole panel off: nothing of it answers, but support, his news and his account do; one member can stay in', async () => {
    const [vendor, chosen] = [await person('VENDOR'), await person('VENDOR')];
    await turn({ feature: 'panel', scope: 'ROLE', role: 'VENDOR', to: 'SOON' });
    await turn({ feature: 'panel', scope: 'MEMBER', memberId: chosen.id, to: 'ON' });
    for (const path of ['vendor/dashboard', 'vendor/services', 'enquiries?side=in', 'vendor/shop']) {
      expect((await get(path, vendor).expect(403)).body.code, path).toBe('FEATURE_OFF');
      await get(path, chosen).expect(200);
    }
    for (const path of ['my-tickets/numbers', 'news/numbers', 'agreements/numbers', 'account/consent']) expect((await get(path, vendor)).status, path).toBe(200);
    expect(await off(vendor)).toEqual({ panel: 'SOON' });
    await post('auth/logout', {}, vendor).expect(204);
  });

  it("a builder's team works under the switches of its company", async () => {
    const [owner, manager] = [await person('BUILDER'), await person('BUILDER')];
    const company = randomUUID();
    await db.query("INSERT INTO companies (id, owner_id, name, updated_at) VALUES ($1, $2, 'Shree Builders', now())", [company, owner.id]);
    await db.query("INSERT INTO company_members (id, company_id, user_id, role, name, email_encrypted, email_hash, joined_at, updated_at) VALUES ($1, $2, $3, 'MANAGER', 'Manager', 'x', $4, now(), now())", [randomUUID(), company, manager.id, randomUUID()]);
    await get('builder/reports', manager).expect(200);
    await turn({ feature: 'reports', scope: 'MEMBER', memberId: owner.id, to: 'LOCK' });
    for (const who of [owner, manager]) {
      expect((await get('builder/reports', who).expect(403)).body.code).toBe('FEATURE_OFF');
      expect(await off(who)).toEqual({ reports: 'LOCK' });
    }
    expect((await post('admin/features', { feature: 'reports', scope: 'MEMBER', memberId: manager.id, to: 'ON', reason: WHY }).expect(400)).body.code).toBe('FEATURE_MEMBER');
  });

  it('the website: a page is off for visitors, a panel still shows its data, and the map of the site leaves it out', async () => {
    const customer = await person('CUSTOMER');
    expect((await get('site/off').expect(200)).body).toEqual({});
    await get('site/brokers').expect(200);
    await turn({ feature: 'siteDirectory', scope: 'ALL', to: 'SOON' });
    await turn({ feature: 'siteProjects', scope: 'ALL', to: 'HIDDEN' });
    expect((await get('site/off').expect(200)).body).toEqual({ siteDirectory: 'SOON', siteProjects: 'HIDDEN' });
    for (const path of ['site/brokers', 'site/builders', 'site/vendors', `site/vendors/${randomUUID()}`, 'site/projects', `site/projects/${randomUUID()}/photo`]) expect((await get(path).expect(403)).body.code, path).toBe('FEATURE_OFF');
    await get('site/projects', customer).expect(200);
    for (const path of ['site/home', 'site/map-look', 'site/home-setup']) expect((await get(path)).status, path).toBe(200);
    expect((await get('site/pages').expect(200)).body.filter((p: { of: string }) => p.of === 'projects')).toEqual([]);
    expect(await off(customer)).toEqual({ siteDirectory: 'SOON', siteProjects: 'HIDDEN' });
  });

  it('what makes no sense is refused', async () => {
    const [customer, staff] = [await person('CUSTOMER'), await staffWith(db, testConfig().hashSecret, ['tickets.work'])];
    made.push(staff.id);
    for (const [code, change] of [
      ['FEATURE_INVALID', { feature: 'login', scope: 'ALL', to: 'SOON' }],
      ['FEATURE_INVALID', { feature: 'toString', scope: 'ALL', to: 'SOON' }],
      ['FEATURE_INVALID', { feature: 'diary', scope: 'ROLE', to: 'SOON' }],
      ['FEATURE_INVALID', { feature: 'diary', scope: 'ROLE', role: 'VENDOR', to: 'SOON' }],
      ['FEATURE_INVALID', { feature: 'diary', scope: 'PLAN', role: 'BROKER', to: 'SOON' }],
      ['FEATURE_INVALID', { feature: 'panel', scope: 'ALL', to: 'SOON' }],
      ['FEATURE_INVALID', { feature: 'panel', scope: 'ROLE', role: 'BROKER', to: 'HIDDEN' }],
      ['FEATURE_INVALID', { feature: 'siteMap', scope: 'ROLE', role: 'BROKER', to: 'SOON' }],
      ['FEATURE_INVALID', { feature: 'siteMap', scope: 'ALL', to: 'LOCK' }],
      ['FEATURE_MEMBER', { feature: 'diary', scope: 'MEMBER', to: 'SOON' }],
      ['FEATURE_MEMBER', { feature: 'diary', scope: 'MEMBER', memberId: customer.id, to: 'SOON' }],
      ['FEATURE_MEMBER', { feature: 'panel', scope: 'MEMBER', memberId: staff.id, to: 'SOON' }],
      ['FEATURE_MEMBER', { feature: 'panel', scope: 'MEMBER', memberId: admin.id, to: 'SOON' }],
      ['FEATURE_MEMBER', { feature: 'panel', scope: 'MEMBER', memberId: randomUUID(), to: 'SOON' }],
    ] as const) expect((await post('admin/features', { ...change, reason: WHY }).expect(400)).body.code, JSON.stringify(change)).toBe(code);
    await post('admin/features', { feature: 'panel', scope: 'ROLE', role: 'SUPER_ADMIN', to: 'SOON', reason: WHY }).expect(400);
    expect(await rules()).toEqual([]);
  });

  it('the database: only Super Admin reads and writes, a rule can only end, and never one for the team of Aangan', async () => {
    const broker = await person('BROKER');
    const at = app.get(DatabaseService);
    const as = (who: Person, role: 'SUPER_ADMIN' | 'BROKER') => ({ kind: 'member' as const, userId: who.id, role });
    const row = { id: randomUUID(), feature: 'diary', scope: 'ROLE', role: 'BROKER' as const, isOn: false, look: 'SOON', reason: WHY };
    await expect(at.run(as(broker, 'BROKER'), (x) => x.featureRule.create({ data: { ...row, byId: broker.id } }))).rejects.toThrow();
    await expect(at.run({ kind: 'system', reason: 'test' }, (x) => x.featureRule.create({ data: { ...row, byId: admin.id } }))).rejects.toThrow();
    await at.run(as(admin, 'SUPER_ADMIN'), (x) => x.featureRule.create({ data: { ...row, byId: admin.id } }));
    expect(await at.run(as(broker, 'BROKER'), (x) => x.featureRule.count())).toBe(0);
    await expect(at.run(as(admin, 'SUPER_ADMIN'), (x) => x.featureRule.create({ data: { ...row, id: randomUUID(), look: 'LOCK', byId: admin.id } }))).rejects.toThrow();
    await expect(at.run(as(admin, 'SUPER_ADMIN'), (x) => x.featureRule.update({ where: { id: row.id }, data: { reason: 'Other words' } }))).rejects.toThrow();
    await expect(at.run(as(admin, 'SUPER_ADMIN'), (x) => x.featureRule.delete({ where: { id: row.id } }))).rejects.toThrow();
    await expect(at.run(as(admin, 'SUPER_ADMIN'), (x) => x.featureRule.create({ data: { ...row, id: randomUUID(), scope: 'MEMBER', role: null, userId: admin.id, byId: admin.id } }))).rejects.toThrow();
    await expect(at.run(as(admin, 'SUPER_ADMIN'), (x) => x.featureRule.create({ data: { ...row, id: randomUUID(), role: 'STAFF', byId: admin.id } }))).rejects.toThrow();
    await at.run(as(admin, 'SUPER_ADMIN'), (x) => x.featureRule.update({ where: { id: row.id }, data: { endedAt: new Date() } }));
    await expect(at.run(as(admin, 'SUPER_ADMIN'), (x) => x.featureRule.update({ where: { id: row.id }, data: { endedAt: null } }))).rejects.toThrow();
  });
});
