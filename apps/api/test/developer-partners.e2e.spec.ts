import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PARTNER, STAFF_RIGHTS } from '@aangan/validation';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { type DbActor, DatabaseService } from '../src/database/database.service.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>> & { phone: string };
type Role = 'DEVELOPER' | 'BUILDER' | 'BROKER' | 'CUSTOMER' | 'VENDOR' | 'STAFF' | 'SUPER_ADMIN';
const SECRET = /Kiran Joshi|Khamdhrol|half of the shares/;

// Investors and land owners (P3 Investor, V4-7; Phase 7.7): name and number reach only the developer who was asked. The tests that nobody else gets them come first.
describe('Investors and land owners ask a developer (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let mine: Person;
  let other: Person;
  let buyer: Person;
  let id: string;
  let company: string;

  const get = (path: string, who?: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, who?: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (role: Role = 'DEVELOPER', name = 'Jayesh Vora'): Promise<Person> => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = `+9198${String(randomInt(100_000_000)).padStart(8, '0')}`;
    await db.query(`UPDATE users SET city = 'Junagadh', phone_encrypted = $2, phone_hash = $3 WHERE id = $1`, [who.id, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', phone)]);
    return { ...who, phone };
  };
  const project = async (who: Person): Promise<[string, string]> => {
    await post('builder/company', who, { name: 'Sorath Township', since: 2008, about: null, address: null }).expect(204);
    const made = (await post('builder/projects', who, { name: 'Gir Greens', stage: 'READY', readyBy: null, type: 'TOWNSHIP', kinds: ['PLOT'] }).expect(200)).body.id as string;
    await post(`builder/projects/${made}/save`, who, { areaText: 'Bhavnath' }).expect(204);
    await post(`builder/projects/${made}/send`, who).expect(204);
    await post(`admin/projects/${made}/approve`, admin).expect(204);
    const { rows } = await db.query('SELECT id FROM companies WHERE owner_id = $1', [who.id]);
    return [made, rows[0].id];
  };
  const invest = (who = buyer, body: object = { words: 'half of the shares', amount: 2_500_000 }, to = id) => post(`partners/projects/${to}`, who, body);
  const land = (who = buyer, body: object = { words: 'half of the shares', place: 'Khamdhrol', size: 4, unit: 'VIGHA' }, to = company) => post(`partners/companies/${to}`, who, body);
  const listOf = async (kind: string, who = mine) => (await get(`developer/partners?kind=${kind}`, who).expect(200)).body.items as { id: string; name: string; fresh: boolean; status: string }[];
  const as = (who: { id: string }, role: Role) => ({ kind: 'member', userId: who.id, role }) as DbActor;

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await make('SUPER_ADMIN', 'Aangan');
  });
  beforeEach(async () => {
    [mine, other, buyer] = [await make(), await make('DEVELOPER', 'Other Developer'), await make('CUSTOMER', 'Kiran Joshi')];
    await db.query('UPDATE sessions SET two_factor_verified_at = now() WHERE user_id = $1', [admin.id]);
    [id, company] = await project(mine);
    await project(other);
  });
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('nobody but the developer who was asked gets a name, a number or a word: not another developer, builder, broker, customer, vendor, staff or visitor', async () => {
    await invest().expect(204);
    await land().expect(204);
    const [asked, owner] = [(await listOf('INVEST'))[0], (await listOf('LAND'))[0]];
    const staff = await make('STAFF', 'Support');
    const { rows: [role] } = await db.query('INSERT INTO staff_roles (id, name, scope, rights) VALUES ($1, $2, $3, $4) RETURNING id', [randomUUID(), `All ${randomUUID().slice(0, 8)}`, 'ALL', STAFF_RIGHTS]);
    await db.query('UPDATE users SET staff_role_id = $2 WHERE id = $1', [staff.id, role.id]);
    const others: [Person, Role][] = [[other, 'DEVELOPER'], [await make('BUILDER'), 'BUILDER'], [await make('BROKER'), 'BROKER'], [await make('CUSTOMER'), 'CUSTOMER'], [await make('VENDOR'), 'VENDOR'], [staff, 'STAFF']];
    for (const [who, as_] of others) {
      for (const one of [asked, owner]) {
        const res = await get(`developer/partners/${one?.id}`, who);
        expect(res.status).toBe(as_ === 'DEVELOPER' ? 404 : 403);
        expect(JSON.stringify(res.body)).not.toMatch(SECRET);
        for (const [step, body] of [['opened', {}], ['status', { status: 'CLOSED' }], ['note', { text: 'x' }]] as const) expect((await post(`developer/partners/${one?.id}/${step}`, who, body)).status).toBe(as_ === 'DEVELOPER' ? 404 : 403);
      }
      for (const path of ['developer/partners?kind=INVEST', 'partners', `partners/projects/${id}`, `partners/companies/${company}`]) expect(JSON.stringify((await get(path, who)).body), path).not.toMatch(SECRET);
      // And once more by the database itself.
      const seen = await app.get(DatabaseService).run(as(who, as_), async (d) => [await d.partnerAsk.count(), await d.$queryRaw<unknown[]>`SELECT * FROM partner_people(${[asked?.id, owner?.id]}::uuid[])`] as const);
      expect(seen).toEqual([0, []]);
      const changed = await app.get(DatabaseService).run(as(who, as_), (d) => d.partnerAsk.updateMany({ data: { status: 'CLOSED' } }));
      expect(changed.count).toBe(0);
    }
    expect(await app.get(DatabaseService).run({ kind: 'system', reason: 'test' }, (d) => d.partnerAsk.count())).toBe(0);
    for (const path of ['partners', `partners/projects/${id}`, 'developer/partners?kind=INVEST', `developer/partners/${asked?.id}`]) await get(path).expect(401);
    await post(`partners/projects/${id}`).expect(401);
    expect(JSON.stringify((await get(`site/projects/${id}`).expect(200)).body)).not.toMatch(SECRET);
    // In the database it cannot be read.
    const { rows } = await db.query('SELECT details_encrypted FROM partner_asks WHERE company_id = $1', [company]);
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toMatch(SECRET);
  });

  it('an investor asks about a project: the developer gets name, number and words, says how far he is, and keeps a note', async () => {
    expect((await get(`partners/projects/${id}`, buyer).expect(200)).body).toEqual({ company: 'Sorath Township', project: 'Gir Greens', own: false, asked: null });
    await invest().expect(204);
    // Asked twice is asked once.
    await invest(buyer, { words: null, amount: null }).expect(204);
    expect((await get(`partners/projects/${id}`, buyer).expect(200)).body.asked.details).toEqual({ words: 'half of the shares', amount: 2_500_000 });
    const items = await listOf('INVEST');
    expect(items).toMatchObject([{ name: 'Kiran Joshi', role: 'CUSTOMER', city: 'Junagadh', project: { id, name: 'Gir Greens' }, details: { amount: 2_500_000 }, status: 'NEW', fresh: true }]);
    expect(JSON.stringify(items)).not.toContain(buyer.phone);
    const one = items[0]?.id;
    expect((await get(`developer/partners/${one}`, mine).expect(200)).body).toMatchObject({ phone: buyer.phone, note: null });
    await post(`developer/partners/${one}/opened`, mine).expect(204);
    await post(`developer/partners/${one}/note`, mine, { text: 'Meets me on Monday' }).expect(204);
    await post(`developer/partners/${one}/status`, mine, { status: 'CONTACTED' }).expect(204);
    expect((await get(`developer/partners/${one}`, mine).expect(200)).body).toMatchObject({ note: 'Meets me on Monday', status: 'CONTACTED', fresh: false });
    expect((await get('developer/partners?kind=INVEST&status=NEW', mine).expect(200)).body.items).toEqual([]);
    // Who asked never hears the note or how far it is.
    const own = (await get('partners', buyer).expect(200)).body;
    expect(own.items).toMatchObject([{ kind: 'INVEST', company: 'Sorath Township', project: 'Gir Greens' }]);
    expect(JSON.stringify(own)).not.toMatch(/Monday|CONTACTED/);
    expect((await get('enquiries/numbers', buyer).expect(200)).body).toMatchObject({ partners: 1 });
  });

  it('a land owner asks the company: place, size and words; again for another land', async () => {
    await land().expect(204);
    await land(buyer, { words: null, place: 'Dolatpara', size: null, unit: null }).expect(204);
    expect(await listOf('LAND')).toMatchObject([{ project: null, details: { place: 'Dolatpara', size: null } }, { details: { place: 'Khamdhrol', size: 4, unit: 'VIGHA' } }]);
    expect(await listOf('INVEST')).toEqual([]);
    expect(await listOf('LAND', other)).toEqual([]);
  });

  it('only for a developer whose page is open; never for the own company, a builder or staff; wrong answers and too many are refused', async () => {
    await invest(mine).expect(404);
    await land(mine).expect(404);
    await invest(buyer, { words: null, amount: null }, randomUUID()).expect(404);
    await land(buyer, undefined, randomUUID()).expect(404);
    const builder = await make('BUILDER');
    await post('builder/company', builder, { name: 'Shanti Builders', since: 2008, about: null, address: null }).expect(204);
    const { rows } = await db.query('SELECT id FROM companies WHERE owner_id = $1', [builder.id]);
    await land(buyer, undefined, rows[0].id).expect(404);
    expect((await get('partners', await make('STAFF', 'Support'))).status).toBe(403);
    for (const wrong of [{ words: 'x', amount: null }, { words: null, amount: -5 }, { words: null }, { words: null, amount: 1, status: 'CLOSED' }]) await invest(buyer, wrong).expect(400);
    for (const wrong of [{ words: null, place: '', size: null, unit: null }, { words: null, place: 'Dolatpara', size: 4, unit: null }, { words: null, place: 'Dolatpara', size: null, unit: 'VIGHA' }]) await land(buyer, wrong).expect(400);
    // An investor of a closed project, and a developer whose account is closed.
    await db.query(`UPDATE users SET status = 'BLOCKED' WHERE id = $1`, [mine.id]);
    await invest().expect(404);
    await land().expect(404);
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [mine.id]);
    for (let n = 0; n < PARTNER.asks; n++) await land(buyer, { words: null, place: `Place ${n}`, size: null, unit: null }).expect(204);
    expect((await land().expect(429)).body.code).toBe('PARTNER_DAY_FULL');
  });

  it('the database keeps what was asked and to whom, whoever writes', async () => {
    await invest().expect(204);
    const [one] = await listOf('INVEST');
    const base = app.get(DatabaseService);
    for (const data of [{ fromId: other.id }, { detailsEncrypted: 'x' }, { kind: 'LAND', projectId: null }]) await expect(base.run(as(mine, 'DEVELOPER'), (d) => d.partnerAsk.update({ where: { id: one?.id }, data }))).rejects.toThrow();
    // Never in the name of somebody else, never beside the project.
    await expect(base.run(as(buyer, 'CUSTOMER'), (d) => d.partnerAsk.create({ data: { kind: 'LAND', companyId: company, fromId: other.id, detailsEncrypted: 'x' } }))).rejects.toThrow();
    const made = await base.run(as(await make('CUSTOMER'), 'CUSTOMER'), async (d) => d.$queryRaw<{ id: string }[]>`SELECT app_user_id() AS id`);
    const { rows } = await db.query('SELECT id FROM companies WHERE owner_id = $1', [other.id]);
    const row = await base.run(as({ id: made[0]?.id ?? '' }, 'CUSTOMER'), (d) => d.partnerAsk.create({ data: { kind: 'INVEST', companyId: rows[0].id, projectId: id, fromId: made[0]?.id ?? '', detailsEncrypted: 'x' } }));
    expect(row.companyId).toBe(company);
  });

  it('two accounts of one person become one: what he asked, and who asked his company, goes to the one that stays', async () => {
    const [second, secondBuyer] = [await make('DEVELOPER', 'Jayesh Vora'), await make('CUSTOMER', 'Kiran Joshi')];
    await project(second);
    await invest(secondBuyer).expect(204);
    await land(secondBuyer).expect(204);
    await post(`admin/members/${buyer.id}/merge`, admin, { otherId: secondBuyer.id, reason: 'the same person' }).expect(204);
    expect((await get('partners', buyer).expect(200)).body.total).toBe(2);
    await post(`admin/members/${second.id}/merge`, admin, { otherId: mine.id, reason: 'the same person' }).expect(204);
    expect(await listOf('INVEST', second)).toHaveLength(1);
    expect(await listOf('LAND', second)).toMatchObject([{ name: 'Kiran Joshi' }]);
  });

  it('a list asks the database the same few times, however long it is', async () => {
    const count = async () => {
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      await listOf('LAND');
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    await land().expect(204);
    const one = await count();
    for (let n = 0; n < 5; n++) await land(buyer, { words: null, place: `Place ${n}`, size: null, unit: null }).expect(204);
    expect(await count()).toBe(one);
  });
});
