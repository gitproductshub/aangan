import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import { type INestApplication, Logger } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { DatabaseService, type DbActor } from '../src/database/database.service.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const DAY = 24 * 3_600_000;
const TICKS = { terms: 5, money: 3, lang: 'en' };
const TERMS = { feeKind: 'PERCENT', fee: 2, days: 90, exclusive: false, words: 'Paid when the booking amount has come.' };
/** Only by agreement: how the units stand, the brochure, the builder's number. */
const CLOSED = /A-10|Rates\.pdf/;

// A project of a builder to a broker, whole or some units (P2 Broker ko Project Share, V4-2; Phase 6.6).
describe('Builder to broker (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let builder: Person;
  let taker: Person;
  let third: Person;
  let admin: Person;
  let project: string;
  let units: Record<string, string>;
  const phones = new Map<string, string>();
  const city = randomUUID();
  const cityName = `Imarat ${city.slice(0, 6)}`;

  const get = (path: string, who: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (name: string, role = 'BROKER', status = 'ACTIVE') => {
    const who = await memberWithSessions(db, secret, { role, name, status });
    const phone = `97${String(randomInt(100_000_000)).padStart(8, '0')}`;
    phones.set(who.id, phone);
    await db.query('UPDATE users SET city = $2, phone_encrypted = $3, phone_hash = $4, demo_ends_at = $5 WHERE id = $1', [who.id, cityName, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', `${phone}${who.id}`), status === 'DEMO' ? new Date(Date.now() + 5 * DAY) : null]);
    return who;
  };
  const company = async (who: Person, name: string) => {
    const id = randomUUID();
    await db.query('INSERT INTO companies (id, owner_id, name, since_year, updated_at) VALUES ($1, $2, $3, 2008, now())', [id, who.id, name]);
    return id;
  };
  /** Of this company, up, with a photo, a brochure and its units. */
  const put = async (companyId: string, name: string, names: string[]) => {
    const id = randomUUID();
    await db.query('BEGIN');
    await db.query(`SELECT set_config('app.role', 'SUPER_ADMIN', true)`);
    await db.query(`INSERT INTO projects (id, company_id, name, kinds, stage, ready_by, city_id, area_text, address, status, sent_at, updated_at) VALUES ($1, $2, $3, '{FLAT}', 'BUILDING', '2028-06', $4, 'Zanzarda Road', 'Near the ring road', 'DRAFT', now(), now())`, [id, companyId, name, city]);
    for (const [kind, file] of [['PHOTO', null], ['BROCHURE', 'Rates.pdf']]) await db.query('INSERT INTO project_files (id, project_id, kind, position, name, bytes) VALUES ($1, $2, $3, 1, $4, 10)', [randomUUID(), id, kind, file]);
    await db.query(`UPDATE projects SET status = 'LIVE', approved_at = now() WHERE id = $1`, [id]);
    await db.query('COMMIT');
    const ids: Record<string, string> = {};
    for (const [i, unit] of names.entries()) {
      ids[unit] = randomUUID();
      await db.query(`INSERT INTO project_units (id, project_id, kind, name, bhk, area, price, updated_at) VALUES ($1, $2, 'FLAT', $3, 2, 950, $4, now())`, [ids[unit], id, unit, 4_000_000 + i * 100_000]);
    }
    return { id, ids };
  };
  const brokers = async (q = '', who = builder, of = project) => (await get(`brokers?projectId=${of}${q}`, who).expect(200)).body as { items: { name: string; pick: string; asked: boolean }[]; more: boolean; total?: number };
  const pick = async (name: string, who = builder, of = project) => (await brokers('', who, of)).items.find((b) => b.name === name)?.pick ?? '';
  const send = async (to: string, body: object = {}, who = builder, of = project) => post(`builder/projects/${of}/brokers`, who, { unitIds: null, pick: await pick(to, who, of), terms: TERMS, ticks: TICKS, ...body });
  const sent = async (to = 'Projecta Homes', body: object = {}) => (await (await send(to, body)).status, (await get(`builder/projects/${project}/brokers`, builder).expect(200)).body.items[0].id as string);
  const one = async (id: string, who: Person) => (await get(`agreements/${id}`, who).expect(200)).body;
  const accept = (id: string, who = taker, no = 1) => post(`agreements/${id}/accept`, who, { no, ticks: TICKS });
  const lent = async (who = taker) => (await get('agreements/projects', who).expect(200)).body.items;
  const names = async (id: string, who = taker) => (await get(`agreements/${id}/units?limit=50`, who).expect(200)).body.items.map((u: { name: string }) => u.name).sort();
  const as = (who: Person, role: 'BROKER' | 'BUILDER' = 'BROKER') => ({ kind: 'member', userId: who.id, role, market: true }) as DbActor;

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await make('Aangan', 'SUPER_ADMIN');
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, cityName]);
  });
  beforeEach(async () => {
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE role IN ('BROKER', 'BUILDER') AND city = $1`, [cityName]);
    [builder, taker, third] = [await make('Hitesh Shah', 'BUILDER'), await make('Projecta Homes'), await make('Sharethird Realty')];
    const made = await put(await company(builder, 'Shanti Developers'), 'Shanti Heights', ['A-101', 'A-102', 'A-103', 'A-104']);
    [project, units] = [made.id, made.ids];
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await db.query('DELETE FROM agreements WHERE project_id IN (SELECT id FROM projects WHERE city_id = $1)', [city]);
    await db.query('DELETE FROM projects WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = $1', [city]);
    await db.end();
    await app.close();
  });

  it('before the yes the broker reads name, place, price and commission, and nothing else', async () => {
    const id = await sent('Projecta Homes', { unitIds: [units['A-102'], units['A-103']] });
    const line = await one(id, taker);
    expect(line).toMatchObject({ kind: 'PROJECT', state: 'PENDING', turn: 'ME', mine: false, other: 'Shanti Developers', phone: null, project: null, projectId: null, listingId: null, terms: TERMS });
    expect(line.property).toMatchObject({ purpose: 'SELL', city: { en: cityName }, area: { en: 'Zanzarda Road' }, price: 4_100_000, project: { name: 'Shanti Heights', kinds: ['FLAT'], units: expect.arrayContaining(['A-102', 'A-103']) } });
    expect(line.property.project.units).toHaveLength(2);
    expect(line.property.cover).toContain('/files/');
    expect(JSON.stringify(line)).not.toContain('Rates.pdf');
    expect(JSON.stringify(line)).not.toContain(phones.get(builder.id));
    await get(`agreements/${id}/units`, taker).expect(404);
    expect(await lent()).toEqual([]);
    const { database } = { database: app.get(DatabaseService) };
    expect(await database.run(as(taker), (tx) => tx.project.count())).toBe(0);
    expect(await database.run(as(taker), (tx) => tx.projectUnit.count())).toBe(0);
    // The builder reads his own copy, and finds the project again.
    expect(await one(id, builder)).toMatchObject({ mine: true, turn: 'OTHER', other: 'Projecta Homes', me: 'Shanti Developers', projectId: project, project: null });
    // Nobody else has it.
    await get(`agreements/${id}`, third).expect(404);
    expect((await get('agreements/numbers', taker).expect(200)).body).toEqual({ waiting: 1 });
  });

  it('after the yes: the page with the brochure, the units as they stand now, and both numbers; ended = all closed at once', async () => {
    const id = await sent();
    await accept(id).expect(200);
    const open = await one(id, taker);
    expect(open).toMatchObject({ state: 'ACTIVE', phone: phones.get(builder.id), project: { id: project, name: 'Shanti Heights', address: 'Near the ring road', from: 4_000_000, units: { total: 4, free: 4 } } });
    expect(open.project.files.map((f: { kind: string }) => f.kind).sort()).toEqual(['BROCHURE', 'PHOTO']);
    expect(open.project).not.toHaveProperty('status');
    expect(await one(id, builder)).toMatchObject({ phone: phones.get(taker.id), project: null });
    await post(`builder/projects/${project}/units/${units['A-101']}/status`, builder, { from: 'AVAILABLE', to: 'BOOKED' }).expect(204);
    const list = (await get(`agreements/${id}/units`, taker).expect(200)).body.items;
    expect(list).toHaveLength(4);
    expect(list.find((u: { name: string }) => u.name === 'A-101')).toEqual({ id: units['A-101'], kind: 'FLAT', name: 'A-101', bhk: 2, area: 950, price: 4_000_000, status: 'BOOKED' });
    expect((await get(`agreements/${id}/units?status=AVAILABLE&q=104`, taker).expect(200)).body.items).toHaveLength(1);
    expect(await lent()).toMatchObject([{ id, from: 'Shanti Developers', units: null, project: { id: project, from: 4_100_000 } }]);
    // Only this broker, and only to read.
    await get(`agreements/${id}/units`, third).expect(404);
    await get(`builder/projects/${project}`, taker).expect(403);
    await post(`agreements/${id}/end`, builder, { reason: 'We sell it ourselves now' }).expect(204);
    expect(await one(id, taker)).toMatchObject({ state: 'ENDED', phone: null, project: null });
    await get(`agreements/${id}/units`, taker).expect(404);
    expect(await lent()).toEqual([]);
    // The record stays, and he can be asked again.
    expect((await send('Projecta Homes')).status).toBe(201);
  });

  it('some units: the broker is told of those and of no other one, in lists, sums and in the database', async () => {
    const chosen = [units['A-103']!, units['A-104']!];
    const id = await sent('Projecta Homes', { unitIds: chosen });
    await accept(id).expect(200);
    expect(await names(id)).toEqual(['A-103', 'A-104']);
    expect((await one(id, taker)).project.units).toMatchObject({ total: 2, free: 2, from: 4_200_000 });
    expect(await lent()).toMatchObject([{ units: 2, project: { from: 4_200_000 } }]);
    const database = app.get(DatabaseService);
    expect(await database.run(as(taker), async (tx) => (await tx.projectUnit.findMany({ select: { name: true } })).map((u) => u.name).sort())).toEqual(['A-103', 'A-104']);
    // Another broker with the whole project does not open more for this one.
    const whole = await sent('Sharethird Realty');
    await accept(whole, third).expect(200);
    expect(await names(whole, third)).toHaveLength(4);
    expect(await names(id)).toHaveLength(2);
    // Which units it is about never changes.
    await expect(database.run(as(builder, 'BUILDER'), (tx) => tx.agreementUnit.create({ data: { agreementId: id, unitId: units['A-101']! } }))).rejects.toThrow();
    await expect(database.run(as(builder, 'BUILDER'), (tx) => tx.agreementUnit.deleteMany({ where: { agreementId: id } }))).rejects.toThrow();
  });

  it('a unit that is gone meanwhile, somebody else’s, a broken fee: refused', async () => {
    await post(`builder/projects/${project}/units/${units['A-102']}/status`, builder, { from: 'AVAILABLE', to: 'BOOKED' }).expect(204);
    expect((await send('Projecta Homes', { unitIds: [units['A-101'], units['A-102']] })).body.code).toBe('UNIT_CHANGED');
    const other = await make('Rival', 'BUILDER');
    const his = await put(await company(other, 'Rival Developers'), 'Rival Park', ['R-1']);
    expect((await send('Projecta Homes', { unitIds: [his.ids['R-1']] })).body.code).toBe('UNIT_CHANGED');
    expect((await post(`builder/projects/${his.id}/brokers`, builder, { unitIds: null, pick: await pick('Projecta Homes'), terms: TERMS, ticks: TICKS })).status).toBe(404);
    await get(`builder/projects/${his.id}/to-share`, builder).expect(404);
    await get(`builder/projects/${his.id}/brokers`, builder).expect(404);
    await get(`brokers?projectId=${his.id}`, builder).expect(404);
    for (const terms of [{ ...TERMS, fee: 25 }, { ...TERMS, exclusive: true }, { ...TERMS, fee: 0 }, { ...TERMS, days: 45 }, { ...TERMS, words: 'Call 9825012345' }]) expect((await send('Projecta Homes', { terms })).status, JSON.stringify(terms)).toBe(400);
    expect((await send('Projecta Homes', { unitIds: [] })).status).toBe(400);
    // Each broker once at a time.
    expect((await send('Projecta Homes')).status).toBe(201);
    expect((await send('Projecta Homes')).body.code).toBe('AGREEMENT_OPEN');
    expect((await brokers()).items.map((b) => [b.name, b.asked]).sort()).toEqual([['Projecta Homes', true], ['Sharethird Realty', false]]);
  });

  it('new terms and the yes to them, no, taking back; both names stay as they were', async () => {
    const id = await sent();
    await post(`agreements/${id}/counter`, taker, { no: 1, terms: { ...TERMS, feeKind: 'AMOUNT', fee: 90_000 }, ticks: TICKS }).expect(204);
    expect(await one(id, builder)).toMatchObject({ state: 'COUNTER', turn: 'ME', terms: { feeKind: 'AMOUNT', fee: 90_000 } });
    expect((await get(`builder/projects/${project}/brokers`, builder)).body.items).toMatchObject([{ name: 'Projecta Homes', state: 'COUNTER', asks: true }]);
    await accept(id, builder, 1).expect(409);
    await accept(id, builder, 2).expect(200);
    await db.query(`UPDATE companies SET name = 'New Name Developers' WHERE owner_id = $1`, [builder.id]);
    expect(await one(id, taker)).toMatchObject({ other: 'Shanti Developers', agreedNo: 2 });
    const back = await sent('Sharethird Realty');
    await post(`agreements/${back}/withdraw`, builder, { no: 1 }).expect(204);
    expect(await one(back, third)).toMatchObject({ state: 'WITHDRAWN', project: null });
    const no = await sent('Sharethird Realty');
    await post(`agreements/${no}/reject`, third, { no: 1, note: 'No customer for it now' }).expect(204);
    expect(await one(no, builder)).toMatchObject({ state: 'REJECTED' });
  });

  it('the project deleted: over at once for good; being changed or the builder stopped: closed until it is up again', async () => {
    const [id, waits] = [await sent(), await sent('Sharethird Realty')];
    await accept(id).expect(200);
    await post(`builder/projects/${project}/reopen`, builder).expect(204);
    expect(await one(id, taker)).toMatchObject({ state: 'ACTIVE', project: null });
    expect(await lent()).toEqual([]);
    // Nobody says yes to what is not up.
    expect((await accept(waits, third)).body.code).toBe('PROJECT_GONE');
    await db.query('BEGIN');
    await db.query(`SELECT set_config('app.role', 'SUPER_ADMIN', true)`);
    await db.query(`UPDATE projects SET status = 'LIVE' WHERE id = $1`, [project]);
    await db.query('COMMIT');
    expect(await lent()).toHaveLength(1);
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [builder.id]);
    expect(await lent()).toEqual([]);
    expect(await one(id, taker)).toMatchObject({ project: null, phone: null });
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [builder.id]);
    await post(`builder/projects/${project}/remove`, builder).expect(200);
    expect(await one(id, taker)).toMatchObject({ state: 'ENDED', acts: expect.arrayContaining([expect.objectContaining({ what: 'ENDED', mine: null, note: 'PROJECT_REMOVED' })]) });
    expect(await one(waits, third)).toMatchObject({ state: 'WITHDRAWN' });
    await post(`builder/projects/${project}/restore`, builder).expect(204);
    expect(await lent()).toEqual([]);
    // Super Admin still reads the record with its project.
    expect((await get(`admin/agreements/${id}`, admin).expect(200)).body).toMatchObject({ kind: 'PROJECT', listing: null, project: { id: project, there: true, address: 'Near the ring road' }, from: { fullName: 'Shanti Developers', role: 'BUILDER' } });
  });

  it('two accounts of one broker made one: his agreements come along; a list of many projects asks the database as often as one (no N+1)', async () => {
    const [id, other] = [await sent(), await sent('Sharethird Realty')];
    await accept(id).expect(200);
    await accept(other, third).expect(200);
    const queries = async (path: string) => {
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      await get(path, third).expect(200);
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    const before = [await queries('agreements/projects'), await queries('agreements?tab=active')];
    const companyId = (await db.query('SELECT company_id FROM projects WHERE id = $1', [project])).rows[0].company_id;
    const more: string[] = [];
    for (const name of ['Shanti Park', 'Shanti Plaza']) {
      const one = await put(companyId, name, ['P-1', 'P-2']);
      const { body } = await send('Sharethird Realty', { unitIds: [one.ids['P-1']] }, builder, one.id);
      await accept(body.id, third).expect(200);
      more.push(body.id);
    }
    expect(await lent(third)).toHaveLength(3);
    expect([await queries('agreements/projects'), await queries('agreements?tab=active')]).toEqual(before);
    // The project that both have stays where it is; the other two move.
    await post(`admin/members/${taker.id}/merge`, admin, { otherId: third.id, reason: 'Same person' }).expect(204);
    expect((await lent()).map((a: { id: string }) => a.id).sort()).toEqual([id, ...more].sort());
    expect(await names(more[0]!)).toEqual(['P-1']);
  });

  it('only the owner of the company: a manager and Sales neither send nor read; in a demo a few names and two brokers', async () => {
    const id = await sent();
    const companyId = (await db.query('SELECT company_id FROM projects WHERE id = $1', [project])).rows[0].company_id;
    for (const role of ['MANAGER', 'SALES']) {
      const who = await make(role, 'BUILDER');
      await db.query(`INSERT INTO company_members (id, company_id, user_id, role, name, email_encrypted, email_hash, joined_at, updated_at) VALUES ($1, $2, $3, $4, $5, 'x', $6, now(), now())`, [randomUUID(), companyId, who.id, role, role, randomUUID()]);
      for (const path of ['agreements?tab=sent', `agreements/${id}`, `builder/projects/${project}/brokers`, `builder/projects/${project}/to-share`, `brokers?projectId=${project}`]) await get(path, who).expect(403);
      await post(`builder/projects/${project}/brokers`, who, { unitIds: null, pick: 'x', terms: TERMS, ticks: TICKS }).expect(403);
      await expect(app.get(DatabaseService).run(as(who, 'BUILDER'), (tx) => tx.agreement.count())).resolves.toBe(0);
    }
    for (const name of ['Fourth', 'Fifth', 'Sixth']) await make(name);
    const trial = await make('Kiran Vora', 'BUILDER', 'DEMO');
    const his = await put(await company(trial, 'Trial Homes'), 'Trial Park', ['T-1']);
    const seen = await brokers('&q=Sixth&page=3&seed=77', trial, his.id);
    expect(seen).toMatchObject({ total: 5, more: false, area: null });
    expect(seen.items).toHaveLength(3);
    // The same three every time: nobody turns the pages of the list with new openings.
    expect((await brokers('&seed=5', trial, his.id)).items.map((b) => b.name)).toEqual(seen.items.map((b) => b.name));
    const [a, b, c] = seen.items.map((x) => x.name);
    // Two at the same moment, and then a third one.
    const both = await Promise.all([a!, b!, c!].map((to) => send(to, {}, trial, his.id)));
    expect(both.map((r) => r.status).sort()).toEqual([201, 201, 409]);
    expect(both.find((r) => r.status === 409)?.body.code).toBe('NETWORK_DEMO');
    // The database says it too, whatever the app would write.
    const { rows } = await db.query(`SELECT id FROM users WHERE city = $1 AND role = 'BROKER' AND status = 'ACTIVE' AND id NOT IN (SELECT to_id FROM agreements WHERE from_id = $2) LIMIT 1`, [cityName, trial.id]);
    await expect(app.get(DatabaseService).run(as(trial, 'BUILDER'), (tx) => tx.agreement.create({ data: { kind: 'PROJECT', projectId: his.id, fromId: trial.id, toId: rows[0].id, turnId: rows[0].id, answerBy: new Date(Date.now() + DAY) } }))).rejects.toThrow(/no agreement between these two/);
    expect(JSON.stringify(seen)).not.toMatch(CLOSED);
  });
});
