import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEAM } from '@aangan/validation';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { DatabaseService } from '../src/database/database.service.js';
import { MessagingService } from '../src/messaging/messaging.service.js';
import { livePolicyVersion, memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
interface Line {
  id: string;
  name: string;
  email: string;
  role: string;
  state: string;
  change: boolean;
  me: boolean;
}

// The team of a builder's company: Owner, Manager, Sales (P2 "Team users"; Phase 6.4).
describe('Team of a company (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let owner: Person;
  let manager: Person;
  let sales: Person;
  const invites: { to: string; code: string; role: string; company: string }[] = [];

  const http = () => request(app.getHttpServer());
  const get = (path: string, who?: Person) => http().get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, body: object = {}, who: Person = owner) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const email = () => `team-${randomUUID().slice(0, 12)}@gmail.com`;
  const builder = async (name = 'Hitesh Shah', status = 'ACTIVE') => {
    const who = await memberWithSessions(db, secret, { role: 'BUILDER', name, status });
    const phone = `97${String(Math.floor(Math.random() * 100_000_000)).padStart(8, '0')}`;
    await db.query(`UPDATE users SET phone_encrypted = $2, phone_hash = $3, city = 'Junagadh' WHERE id = $1`, [who.id, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', `${phone}${who.id}`)]);
    return who;
  };
  const withCompany = async (name = 'Shanti Developers') => {
    const who = await builder();
    await post('builder/company', { name, since: 2008, about: null, address: null }, who).expect(204);
    return who;
  };
  const list = async (who = owner): Promise<Line[]> => (await get('builder/team?limit=50', who).expect(200)).body.items;
  const invite = (role: string, to = email(), who = owner, name = 'Kiran Vyas') => post('builder/team', { name, email: to, role }, who);
  /** An account without a company that says yes to an invite on its own screen (somebody who was in a team before). */
  const join = async (role: string, who?: Person) => {
    const person = who ?? (await builder('Kiran Vyas'));
    const to = `t-${person.id}@example.com`;
    await db.query(`UPDATE users SET email_normalized = $2, email = $2 WHERE id = $1`, [person.id, to]);
    if (!who) {
      // As if he had been in the team of somebody else before.
      const other = await withCompany('Earlier Ltd');
      await db.query(`INSERT INTO company_members (id, company_id, user_id, role, name, email_hash, email_encrypted, joined_at, left_at) VALUES ($1, (SELECT id FROM companies WHERE owner_id = $2), $3, 'SALES', 'x', $4, 'x', now(), now())`, [randomUUID(), other.id, person.id, randomUUID()]);
    }
    await invite(role, to).expect(201);
    const [offer] = (await get('builder/team/offers', person).expect(200)).body;
    await post(`builder/team/offers/${offer.id}/join`, {}, person).expect(204);
    return person;
  };
  const session = async (who: Person) => (await get('auth/session', who).expect(200)).body.member;

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    vi.spyOn(app.get(MessagingService), 'sendTeamInvite').mockImplementation(async (to, { url, role, company }) => void invites.push({ to, code: new URL(url).searchParams.get('code')!, role, company }));
    owner = await withCompany();
    manager = await join('MANAGER');
    sales = await join('SALES');
  });
  beforeEach(() => void (invites.length = 0));
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  const answers = async (to: string) => {
    const phone = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    return { body: { policyVersion: await livePolicyVersion(db), fullName: 'Meera Joshi', phone, email: to, city: 'Junagadh' } };
  };

  it('an invite by email: the link says which team; only that email makes the account; it is open at once, without a demo of its own', async () => {
    const to = email();
    expect((await invite('SALES', to).expect(201)).body).toEqual({ sent: true });
    const [mail] = invites;
    expect(mail).toMatchObject({ to, role: 'SALES', company: 'Shanti Developers' });
    // The code itself stands nowhere in the database.
    const row = (await db.query('SELECT * FROM company_members WHERE company_id = (SELECT id FROM companies WHERE owner_id = $1) AND user_id IS NULL', [owner.id])).rows.at(-1);
    expect(JSON.stringify(row)).not.toContain(mail!.code);
    expect(JSON.stringify(row)).not.toContain(to);
    expect((await http().post('/api/v1/auth/invite').send({ code: mail!.code }).expect(200)).body).toEqual({ role: 'BUILDER', days: 0, team: { company: 'Shanti Developers', role: 'SALES' } });
    expect((await list()).find((l) => l.email === to)).toMatchObject({ name: 'Kiran Vyas', role: 'SALES', state: 'INVITED', change: true, me: false });

    // Another email with the same link: refused, and the invite stays good.
    const { RegistrationService } = await import('../src/auth/registration.service.js');
    const { OtpService } = await import('../src/otp/otp.service.js');
    const proofs = (['proofIsValid', 'useProof'] as const).map((name) => vi.spyOn(app.get(OtpService), name).mockResolvedValue(true as never));
    const go = async (address: string, role: 'BUILDER' | 'BROKER' = 'BUILDER') => {
      const { body } = await answers(address);
      return app.get(RegistrationService).register({ ...body, role, emailProof: 'x'.repeat(43), inviteCode: mail!.code, ticket: null, device: { token: undefined, kind: 'PHONE', label: 'Test' } } as never);
    };
    await expect(go(email())).rejects.toMatchObject({ code: 'TEAM_INVITE_EMAIL' });
    await expect(go(to, 'BROKER')).rejects.toMatchObject({ code: 'INVITE_NOT_VALID' });
    const { member } = (await go(to)) as unknown as { member: { userId: string; status: string; team: object; demo: null } };
    expect(member).toMatchObject({ status: 'ACTIVE', demo: null, team: { role: 'SALES', company: 'Shanti Developers' } });
    expect((await db.query('SELECT count(*)::int AS n FROM demo_grants WHERE user_id = $1', [member.userId])).rows[0].n).toBe(0);
    // Used: the link is over, and the team has the name of the account.
    await http().post('/api/v1/auth/invite').send({ code: mail!.code }).expect(404);
    await expect(go(to)).rejects.toMatchObject({ code: expect.any(String) });
    expect((await list()).find((l) => l.email === to)).toMatchObject({ name: 'Meera Joshi', state: 'IN' });
    for (const p of proofs) p.mockRestore();
  });

  it('Owner everything; Manager projects and Sales only; Sales looks at live projects and books nothing', async () => {
    expect(await session(owner)).not.toHaveProperty('team');
    expect((await session(manager)).team).toEqual({ role: 'MANAGER', company: 'Shanti Developers' });
    expect((await session(sales)).team).toEqual({ role: 'SALES', company: 'Shanti Developers' });
    // The company itself is only the owner's.
    for (const who of [manager, sales]) {
      await get('builder/company', who).expect(403);
      await post('builder/company', { name: 'Other name', since: 2000, about: null, address: null }, who).expect(403);
    }
    // Projects: a manager makes them, for the company of the owner.
    const { body } = await post('builder/projects', { name: 'Shanti Heights', kinds: ['FLAT'], stage: 'BUILDING' }, manager).expect(200);
    expect((await get('builder/projects', owner).expect(200)).body.items.map((p: { id: string }) => p.id)).toContain(body.id);
    await post(`builder/projects/${body.id}/units`, { kind: 'FLAT', bhk: 2, area: 900, price: 100, names: ['A-1'] }, manager).expect(200);
    // Sales: a draft is not there; once it is live it is, with its units, and nothing can be changed.
    expect((await get('builder/projects', sales).expect(200)).body.items).toEqual([]);
    await get(`builder/projects/${body.id}`, sales).expect(404);
    await app.get(DatabaseService).run({ kind: 'system', reason: 'test' }, (tx) => tx.project.update({ where: { id: body.id }, data: { status: 'LIVE', approvedAt: new Date() } }));
    await get(`builder/projects/${body.id}`, sales).expect(200);
    const [unit] = (await get(`builder/projects/${body.id}/units`, sales).expect(200)).body.items;
    for (const [path, more] of [['save', {}], ['send', {}], ['reopen', {}], ['remove', {}], ['units', { kind: 'FLAT', bhk: 2, area: 900, price: 100, names: ['A-2'] }], [`units/${unit.id}/status`, { from: 'AVAILABLE', to: 'BOOKED' }]] as const)
      await post(`builder/projects/${body.id}/${path}`, more, sales).expect(403);
    await post(`builder/projects/${body.id}/units/${unit.id}/status`, { from: 'AVAILABLE', to: 'BOOKED' }, manager).expect(204);

    // The team: Sales never sees it; a manager only adds and takes out Sales.
    await get('builder/team', sales).expect(403);
    await invite('SALES', email(), sales).expect(403);
    expect((await invite('MANAGER', email(), manager)).body.code).toBe('COMPANY_ROLE');
    await invite('SALES', email(), manager).expect(201);
    const lines = await list(manager);
    const own = lines.find((l) => l.me)!;
    expect(own).toMatchObject({ role: 'MANAGER', change: false });
    expect((await post(`builder/team/${own.id}/remove`, {}, manager)).body.code).toBe('COMPANY_ROLE');
    await post(`builder/team/${lines.find((l) => l.role === 'SALES')!.id}/role`, { role: 'MANAGER' }, manager).expect(403);
  });

  it('the database itself keeps to it: what the code forgets is refused', async () => {
    const database = app.get(DatabaseService);
    const as = (who: Person) => ({ kind: 'member' as const, userId: who.id, role: 'BUILDER' as const });
    const stranger = await withCompany('Girnar Buildcon');
    const company = (await db.query('SELECT id FROM companies WHERE owner_id = $1', [owner.id])).rows[0].id;
    const place = { companyId: company, role: 'MANAGER', name: 'X', emailHash: randomUUID(), emailEncrypted: 'x' };
    // Another company sees nothing of the team or the company; Sales only the own place.
    await database.run(as(stranger), async (tx) => {
      expect(await tx.companyMember.count({ where: { companyId: company } })).toBe(0);
      expect(await tx.company.count({ where: { id: company } })).toBe(0);
      expect(await tx.companyMember.updateMany({ where: { companyId: company }, data: { role: 'SALES' } })).toEqual({ count: 0 });
    });
    await database.run(as(sales), async (tx) => {
      expect((await tx.companyMember.findMany({ where: { companyId: company } })).map((m) => m.userId)).toEqual([sales.id]);
      expect(await tx.companyMember.updateMany({ where: { companyId: company }, data: { role: 'MANAGER' } })).toEqual({ count: 0 });
      expect(await tx.company.updateMany({ where: { id: company }, data: { name: 'Mine' } })).toEqual({ count: 0 });
    });
    await database.run(as(manager), async (tx) => {
      expect(await tx.companyMember.updateMany({ where: { companyId: company, role: 'MANAGER' }, data: { role: 'SALES' } })).toEqual({ count: 0 });
      expect(await tx.company.updateMany({ where: { id: company }, data: { name: 'Mine' } })).toEqual({ count: 0 });
    });
    for (const who of [stranger, sales, manager]) await expect(database.run(as(who), (tx) => tx.companyMember.create({ data: { ...place, emailHash: randomUUID() } }))).rejects.toThrow();
    await expect(database.run(as(manager), (tx) => tx.companyMember.updateMany({ where: { companyId: company, role: 'SALES' }, data: { role: 'MANAGER' } }))).rejects.toThrow();
    // Nobody of a team makes a company; nobody with a company joins a team; nobody is in two teams.
    await expect(database.run(as(sales), (tx) => tx.company.create({ data: { ownerId: sales.id } }))).rejects.toThrow();
    await expect(database.run({ kind: 'system', reason: 'test' }, (tx) => tx.companyMember.create({ data: { ...place, emailHash: randomUUID(), userId: stranger.id, joinedAt: new Date() } }))).rejects.toThrow();
    await expect(database.run({ kind: 'system', reason: 'test' }, (tx) => tx.companyMember.create({ data: { ...place, emailHash: randomUUID(), userId: sales.id, joinedAt: new Date() } }))).rejects.toThrow();
  });

  it('out of the team: nothing of the company from the next request on, the work stays; back only with a new invite', async () => {
    const person = await join('MANAGER');
    const { body } = await post('builder/projects', { name: 'Made by him', kinds: ['FLAT'], stage: 'SOON' }, person).expect(200);
    const line = (await list()).find((l) => l.email === `t-${person.id}@example.com`)!;
    await post(`builder/team/${line.id}/remove`).expect(204);
    expect((await session(person)).team).toEqual({ role: 'OUT', company: null });
    for (const path of ['builder/projects', `builder/projects/${body.id}`, 'builder/company', 'builder/team']) await get(path, person).expect(403);
    await app.get(DatabaseService).run({ kind: 'member', userId: person.id, role: 'BUILDER' }, async (tx) => expect(await tx.project.count({ where: { id: body.id } })).toBe(0));
    expect((await get('builder/projects?limit=50', owner).expect(200)).body.items.map((p: { id: string }) => p.id)).toContain(body.id);
    expect((await post(`builder/team/${line.id}/remove`)).body.code).toBe('TEAM_CHANGED');
    expect((await get('builder/team/offers', person).expect(200)).body).toEqual([]);
    await join('SALES', person);
    expect((await session(person)).team).toMatchObject({ role: 'SALES' });
    // RERA is the company's matter, not his.
    expect((await get('account/profile', person).expect(200)).body.rera).toBeNull();
    // The owner makes him a manager: at once.
    const again = (await list()).find((l) => l.email === `t-${person.id}@example.com`)!;
    await post(`builder/team/${again.id}/role`, { role: 'MANAGER' }).expect(204);
    expect((await session(person)).team).toMatchObject({ role: 'MANAGER' });
    await post(`builder/team/${again.id}/remove`).expect(204);
  });

  it('the team works only while the account of the owner does: his demo is theirs, suspended = nobody', async () => {
    await db.query(`UPDATE users SET status = 'DEMO', demo_started_at = now() - interval '2 days', demo_ends_at = now() + interval '5 days' WHERE id = $1`, [owner.id]);
    expect(await session(manager)).toMatchObject({ status: 'DEMO', demo: { daysLeft: 5 }, team: { role: 'MANAGER' } });
    await get('builder/projects', manager).expect(200);
    for (const state of [`status = 'SUSPENDED'`, `status = 'DEMO', demo_ends_at = now() - interval '1 minute'`]) {
      await db.query(`UPDATE users SET ${state} WHERE id = $1`, [owner.id]);
      expect(await session(manager), state).toMatchObject({ status: 'ACTIVE', team: { role: 'OUT', company: null } });
      await get('builder/projects', manager).expect(403);
    }
    await db.query(`UPDATE users SET status = 'ACTIVE', demo_ends_at = NULL WHERE id = $1`, [owner.id]);
    await get('builder/projects', manager).expect(200);
    // His own account stopped: the state of his own account counts.
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [sales.id]);
    expect(await session(sales)).toMatchObject({ status: 'SUSPENDED' });
    await get('builder/projects', sales).expect(403);
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [sales.id]);
  });

  it('limits and refusals: twice the same email, the own one, a throwaway one, too many in a day, no company yet; nobody hears who has an account', async () => {
    const boss = await withCompany('Limit Ltd');
    const to = email();
    await invite('SALES', to, boss).expect(201);
    expect((await invite('SALES', to.toUpperCase(), boss)).body.code).toBe('TEAM_THERE');
    expect((await invite('SALES', `t-${boss.id}@example.com`, boss)).body.code).toBe('TEAM_THERE');
    expect((await invite('SALES', 'x@mailinator.com', boss)).status).toBeGreaterThanOrEqual(400);
    // An email that has an account gives the very same answer.
    expect((await invite('SALES', `t-${owner.id}@example.com`, boss).expect(201)).body).toEqual({ sent: true });
    const line = (await list(boss)).find((l) => l.email === to)!;
    expect((await post(`builder/team/${line.id}/again`, {}, boss)).body.code).toBe('TEAM_SOON');
    await db.query(`UPDATE company_members SET updated_at = now() - interval '2 minutes', code_until = now() - interval '1 day' WHERE id = $1`, [line.id]);
    expect((await list(boss)).find((l) => l.id === line.id)!.state).toBe('LATE');
    const old = invites[0]!.code;
    expect((await post(`builder/team/${line.id}/again`, {}, boss).expect(200)).body).toEqual({ sent: true });
    await http().post('/api/v1/auth/invite').send({ code: old }).expect(404);
    await http().post('/api/v1/auth/invite').send({ code: invites.at(-1)!.code }).expect(200);
    for (let i = 2; i < TEAM.day; i++) await invite('SALES', email(), boss).expect(201);
    expect((await invite('SALES', email(), boss)).body.code).toBe('TEAM_DAY_FULL');
    // Strangers: another company cannot touch the line, and a builder without a company writes that first.
    expect((await post(`builder/team/${line.id}/remove`, {}, owner)).body.code).toBe('TEAM_CHANGED');
    const fresh = await builder();
    expect((await invite('SALES', email(), fresh)).body.code).toBe('COMPANY_FIRST');
    // His lists are empty until then, not an error.
    for (const list of ['team', 'brokers', 'deals']) expect((await get(`builder/${list}`, fresh).expect(200)).body).toMatchObject({ items: [], total: 0 });
    await post(`builder/team/${line.id}/remove`, {}, boss).expect(204);
    await http().post('/api/v1/auth/invite').send({ code: invites.at(-TEAM.day + 1)?.code ?? 'x' }).expect((r) => expect([400, 404]).toContain(r.status));
    // The email did not go out: the place is there, and he is told.
    vi.spyOn(app.get(MessagingService), 'sendTeamInvite').mockRejectedValueOnce(new Error('mail down'));
    expect((await invite('SALES', email()).expect(201)).body).toEqual({ sent: false });
  });

  it('two accounts of one builder become one: projects and team go to the company that stays; somebody of a team is not merged', async () => {
    const [a, b] = [await withCompany('Kept Ltd'), await withCompany('Other Ltd')];
    const both = email();
    await invite('SALES', both, a).expect(201);
    await invite('SALES', both, b).expect(201);
    await invite('MANAGER', email(), b).expect(201);
    const { body } = await post('builder/projects', { name: 'Goes along', kinds: ['FLAT'], stage: 'SOON' }, b).expect(200);
    const admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    await post(`admin/members/${a.id}/merge`, { otherId: b.id, reason: 'Same person' }, admin).expect(204);
    expect((await get('builder/projects', a).expect(200)).body.items.map((p: { id: string }) => p.id)).toEqual([body.id]);
    expect((await list(a)).map((l) => [l.email === both, l.role]).sort()).toEqual([[false, 'MANAGER'], [true, 'SALES']]);
    expect((await post(`admin/members/${a.id}/merge`, { otherId: sales.id, reason: 'Same person' }, admin)).body.code).toBe('MERGE_NOT_POSSIBLE');
    // Super Admin sees whose team somebody is in.
    expect((await get(`admin/members/${sales.id}`, admin).expect(200)).body.team).toEqual({ ownerId: owner.id, company: 'Shanti Developers', role: 'SALES' });
  });
});
