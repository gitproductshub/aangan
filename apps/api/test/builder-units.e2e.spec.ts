import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { type INestApplication, Logger } from '@nestjs/common';
import pg from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { DatabaseService } from '../src/database/database.service.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
interface Unit {
  id: string;
  name: string;
  status: string;
  price: number | null;
  area: number | null;
}
const FLAT = { kind: 'FLAT', bhk: 2, area: 950, price: 3_850_000 };

// The units of a project: booked and sold once, and the page of a project on the website (P2 Project; Phase 6.3).
describe('Units of a project (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let builder: Person;
  let rival: Person;
  let admin: Person;
  let project: string;
  const storage = new FakeStorage();

  const http = () => request(app.getHttpServer());
  const get = (path: string, who?: Person) => http().get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, body: object = {}, who: Person = builder) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const at = (path = '') => `builder/projects/${project}${path}`;
  const make = async (role = 'BUILDER') => {
    const who = await memberWithSessions(db, secret, { role, name: 'Hitesh Shah' });
    const phone = `97${String(Math.floor(Math.random() * 100_000_000)).padStart(8, '0')}`;
    await db.query(`UPDATE users SET phone_encrypted = $2, phone_hash = $3, city = 'Junagadh' WHERE id = $1`, [who.id, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', `${phone}${who.id}`)]);
    return who;
  };
  const units = async (query = ''): Promise<Unit[]> => (await get(at(`/units${query}`), builder).expect(200)).body.items;
  const add = (names: string[], more: object = {}, who = builder) => post(at('/units'), { ...FLAT, names, ...more }, who);
  const unit = async (name: string): Promise<Unit> => (await units('?limit=50')).find((u) => u.name === name)!;
  const change = (id: string, from: string, to: string, who = builder) => post(at(`/units/${id}/status`), { from, to }, who);
  const live = async () => {
    const files = `builder/projects/${project}/files`;
    const photo = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#7a9a6a' } }).jpeg().toBuffer();
    for (const [kind, body] of [['PHOTO', photo], ['BROCHURE', Buffer.from('%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\ntrailer\n%%EOF\n')]] as const)
      await http().post(`/api/v1/${files}?kind=${kind}&name=Rates.pdf`).set('Cookie', builder.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(body).expect(200);
    await post(at('/save'), { areaText: 'Zanzarda Road', address: 'Near the ring road', step: 'check' }).expect(204);
    await post(at('/send')).expect(204);
    await post(`admin/projects/${project}/approve`, {}, admin).expect(204);
  };

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: await storage.start(), S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'x' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
  });
  beforeEach(async () => {
    [builder, rival] = [await make(), await make()];
    await post('builder/company', { name: 'Shanti Developers', since: 2008, about: null, address: null }).expect(204);
    await post('builder/company', { name: 'Rival Developers', since: 2010, about: null, address: null }, rival).expect(204);
    project = (await post('builder/projects', { name: 'Shanti Heights', kinds: ['FLAT'], stage: 'BUILDING', readyBy: `${new Date().getFullYear() + 1}-06` }).expect(200)).body.id;
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await db.end();
    await app.close();
    await storage.stop();
  });

  it('many at once, a number only once, each with size and price; the numbers on the tabs, search and state', async () => {
    expect((await add(['A-101', 'A-102', 'A-103']).expect(200)).body).toEqual({ added: 3, there: 0 });
    // The same number, also in small letters, is there already.
    expect((await add(['a-103', 'A-104']).expect(200)).body).toEqual({ added: 1, there: 1 });
    expect((await units()).map((u) => u.name)).toEqual(['A-101', 'A-102', 'A-103', 'A-104']);
    await add(['S-01'], { kind: 'SHOP', bhk: 3, area: 300, price: null }).expect(200);
    // Rooms are kept for a home only; the project has shops now.
    expect(await unit('S-01')).toMatchObject({ bhk: null, area: 300, price: null });
    expect((await get(at(), builder)).body).toMatchObject({ kinds: ['FLAT', 'SHOP'], from: 3_850_000, units: { total: 5, free: 5, types: [{ kind: 'FLAT', bhk: 2, total: 4, free: 4, area: [950, 950], price: [3_850_000, 3_850_000] }, { kind: 'SHOP', bhk: null, total: 1, area: [300, 300], price: null }] } });
    await change((await unit('A-102')).id, 'AVAILABLE', 'BOOKED').expect(204);
    expect((await get(at('/units/counts'), builder)).body).toEqual({ total: 5, counts: { AVAILABLE: 4, BOOKED: 1, SOLD: 0 } });
    expect((await units('?status=BOOKED')).map((u) => u.name)).toEqual(['A-102']);
    expect((await units('?q=s-')).map((u) => u.name)).toEqual(['S-01']);
  });

  it('nothing wrong is kept: a number with a phone in it, too many, twice the same, wrong kind, price or state', async () => {
    for (const [names, more] of [[['9876543210'], {}], [[''], {}], [['<b>'], {}], [[], {}], [['A-1', 'a-1'], {}], [Array.from({ length: 201 }, (_, i) => `A-${i}`), {}], [['A-1'], { kind: 'LAND' }], [['A-1'], { price: 0 }], [['A-1'], { price: '5' }], [['A-1'], { bhk: 99 }], [['A-1'], { status: 'SOLD' }]] as const) await add([...names], more).expect(400);
    await add(['A-1']).expect(200);
    const { id } = await unit('A-1');
    await change(id, 'AVAILABLE', 'GONE').expect(400);
    await db.query(`INSERT INTO project_units (id, project_id, kind, name) SELECT gen_random_uuid(), $1, 'FLAT', 'X-' || n FROM generate_series(1, 990) n`, [project]);
    expect((await add(Array.from({ length: 10 }, (_, i) => `Z-${i}`)).expect(409)).body.code).toBe('UNITS_FULL');
  });

  it('a unit is booked once: of ten in the same second one gets it, the others are told; the database alone would refuse too', async () => {
    await add(['A-101', 'A-102']).expect(200);
    const { id } = await unit('A-101');
    const answers = await Promise.all(Array.from({ length: 10 }, (_, i) => change(id, 'AVAILABLE', i % 2 ? 'BOOKED' : 'SOLD')));
    expect(answers.map((a) => a.status).sort()).toEqual([204, ...Array<number>(9).fill(409)]);
    expect(answers.find((a) => a.status === 409)?.body.code).toBe('UNIT_CHANGED');
    const { rows } = await db.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'unit.status' AND entity_id = $1`, [project]);
    expect(rows[0].n).toBe(1);

    const second = await unit('A-102');
    await change(second.id, 'AVAILABLE', 'BOOKED').expect(204);
    // Even a program that forgot to ask first cannot book it again.
    await expect(db.query(`UPDATE project_units SET status = 'BOOKED', booked_at = now() + interval '1 minute' WHERE id = $1`, [second.id])).rejects.toThrow('taken already');
    await change(second.id, 'BOOKED', 'SOLD').expect(204);
    expect(await unit('A-102')).toMatchObject({ status: 'SOLD', bookedAt: expect.any(String), soldAt: expect.any(String) });
    await expect(db.query(`UPDATE project_units SET status = 'BOOKED' WHERE id = $1`, [second.id])).rejects.toThrow('not booked');
    await expect(db.query(`UPDATE project_units SET price = 1 WHERE id = $1`, [second.id])).rejects.toThrow('not changed');
    // What was sold by mistake is free again.
    await change(second.id, 'SOLD', 'AVAILABLE').expect(204);
    expect(await unit('A-102')).toMatchObject({ status: 'AVAILABLE', bookedAt: null, soldAt: null });
  });

  it('change: one, or the size and price of all free ones of the kind; a sold one stays; delete with Undo, only a free one', async () => {
    await add(['A-101', 'A-102', 'A-103', 'A-104']).expect(200);
    await change((await unit('A-104')).id, 'AVAILABLE', 'SOLD').expect(204);
    const { id } = await unit('A-101');
    expect((await post(at(`/units/${id}/save`), { ...FLAT, name: 'A-101', price: 4_000_000, all: true }).expect(200)).body).toEqual({ changed: 3 });
    expect((await units()).map((u) => u.price)).toEqual([4_000_000, 4_000_000, 4_000_000, 3_850_000]);
    expect((await post(at(`/units/${id}/save`), { ...FLAT, name: 'a-102', all: false }).expect(409)).body.code).toBe('UNIT_NAME_TAKEN');
    await post(at(`/units/${id}/save`), { ...FLAT, name: 'A-1', price: null, all: false }).expect(200);
    expect((await unit('A-1')).price).toBeNull();
    const sold = (await unit('A-104')).id;
    await post(at(`/units/${sold}/save`), { ...FLAT, name: 'A-104', all: false }).expect(409);
    await post(at(`/units/${sold}/remove`)).expect(409);
    await post(at(`/units/${id}/remove`)).expect(204);
    expect(await units()).toHaveLength(3);
    await post(at(`/units/${id}/restore`)).expect(204);
    expect(await units()).toHaveLength(4);
    await post(at(`/units/${id}/restore`)).expect(404);
  });

  it('payment plan: steps that make 100; none is fine too', async () => {
    for (const steps of [[{ what: 'Booking', percent: 50 }], [{ what: 'x', percent: 100 }], [{ what: 'Call 9876543210', percent: 100 }], [{ what: 'Booking', percent: 0 }, { what: 'Keys', percent: 100 }], 'no']) await post(at('/plan'), { steps }).expect(400);
    const steps = [{ what: 'Booking', percent: 10 }, { what: 'Keys', percent: 90 }];
    await post(at('/plan'), { steps }).expect(204);
    expect((await get(at(), builder)).body.plan).toEqual(steps);
    await post(at('/plan'), { steps: [] }).expect(204);
    expect((await get(at(), builder)).body.plan).toEqual([]);
  });

  it('another company, a broker, a customer and a vendor get nothing and change nothing; the database too', async () => {
    await add(['A-101']).expect(200);
    const { id } = await unit('A-101');
    for (const path of [at('/units'), at('/units/counts')]) await get(path, rival).expect(404);
    await add(['A-102'], {}, rival).expect(404);
    await change(id, 'AVAILABLE', 'SOLD', rival).expect(404);
    await post(at(`/units/${id}/save`), { ...FLAT, name: 'A-9', all: true }, rival).expect(404);
    await post(at(`/units/${id}/remove`), {}, rival).expect(404);
    await post(at('/plan'), { steps: [] }, rival).expect(404);
    // A developer has units of his own (Phase 7.4): this one is not there for him.
    const developer = await make('DEVELOPER');
    await get(at('/units'), developer).expect(404);
    await change(id, 'AVAILABLE', 'SOLD', developer).expect(404);
    for (const role of ['BROKER', 'CUSTOMER', 'VENDOR']) {
      const other = await make(role);
      await get(at('/units'), other).expect(403);
      await change(id, 'AVAILABLE', 'SOLD', other).expect(403);
    }
    const database = app.get(DatabaseService);
    for (const actor of [{ kind: 'member', userId: rival.id, role: 'BUILDER' }, { kind: 'visitor' }] as const) {
      const [seen, changed] = await database.run(actor, async (tx) => [await tx.projectUnit.count({ where: { projectId: project } }), (await tx.projectUnit.updateMany({ where: { id }, data: { status: 'SOLD' } })).count]);
      expect([seen, changed]).toEqual([0, 0]);
    }
    expect((await unit('A-101')).status).toBe('AVAILABLE');
  });

  it('the page on the website: only while the project is up; what it costs and how many are free, never which one or who; the brochure after the login', async () => {
    await add(['A-101', 'A-102']).expect(200);
    await change((await unit('A-101')).id, 'AVAILABLE', 'SOLD').expect(204);
    await get(`site/projects/${project}`).expect(404);
    await live();
    const { body } = await get(`site/projects/${project}`).expect(200);
    expect(body).toMatchObject({ name: 'Shanti Heights', from: 3_850_000, brochures: 1, units: { total: 2, free: 1 }, company: { name: 'Shanti Developers', city: 'Junagadh', projects: 1 } });
    expect(Object.keys(body).sort()).toEqual(['about', 'address', 'amenities', 'area', 'brochures', 'city', 'company', 'cover', 'files', 'from', 'id', 'kinds', 'name', 'papers', 'pin', 'plan', 'plots', 'progress', 'readyBy', 'rera', 'stage', 'type', 'units']);
    const text = JSON.stringify(body);
    for (const never of ['A-101', 'A-102', builder.id, 'Rates.pdf', 'Hitesh']) expect(text).not.toContain(never);
    await get(`site/projects/${project}/brochures`).expect(401);
    const customer = await make('CUSTOMER');
    expect((await get(`site/projects/${project}/brochures`, customer).expect(200)).body).toMatchObject([{ kind: 'BROCHURE', name: 'Rates.pdf' }]);
    expect((await get(`site/projects/${project}/photo`).expect(200)).headers['content-type']).toBe('image/jpeg');
    expect((await get('site/pages')).body).toContainEqual({ id: project, at: expect.any(String), of: 'projects' });
    const { body: company } = await get(`site/builders/${body.company.id}`).expect(200);
    expect(company).toMatchObject({ projects: 1, sold: 1, list: [{ id: project, from: 3_850_000 }] });

    // A new price and a booking are seen at once, without a new check.
    await post(at(`/units/${(await unit('A-102')).id}/save`), { ...FLAT, name: 'A-102', price: 4_100_000, all: false }).expect(200);
    expect((await get(`site/projects/${project}`)).body.from).toBe(4_100_000);
    // Taken down, the company closed or suspended: nobody finds it.
    await db.query(`UPDATE users SET status = 'BLOCKED' WHERE id = $1`, [builder.id]);
    await get(`site/projects/${project}`).expect(404);
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [builder.id]);
    await post(`admin/projects/${project}/reject`, { reason: 'The photos are of another place' }, admin).expect(204);
    await get(`site/projects/${project}`).expect(404);
    await get(`site/projects/${project}/brochures`, customer).expect(404);
  });

  it('a whole tower of 200 at once stands in the list in the order it was made', async () => {
    const names = Array.from({ length: 200 }, (_, i) => `T-${Math.floor(i / 4) + 1}0${(i % 4) + 1}`);
    await add(names).expect(200);
    const seen: string[] = [];
    for (let cursor = ''; seen.length < 200; ) {
      const { items, nextCursor } = (await get(at(`/units?limit=50${cursor}`), builder).expect(200)).body as { items: Unit[]; nextCursor: string | null };
      seen.push(...items.map((u) => u.name));
      if (!nextCursor) break;
      cursor = `&cursor=${nextCursor}`;
    }
    expect(seen).toEqual(names);
  });

  it('the page of a company with many projects asks the database as often as with one (no N+1)', async () => {
    await add(['A-1', 'A-2']).expect(200);
    await live();
    const { id } = (await get(`site/projects/${project}`)).body.company as { id: string };
    const queries = async () => {
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      await get(`site/builders/${id}`).expect(200);
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    const before = await queries();
    for (const name of ['Shanti Park', 'Shanti Plaza']) {
      project = (await post('builder/projects', { name, kinds: ['SHOP'], stage: 'READY', readyBy: null }).expect(200)).body.id;
      await add(['S-1'], { kind: 'SHOP', bhk: null }).expect(200);
      await live();
    }
    expect((await get(`site/builders/${id}`)).body.list).toHaveLength(3);
    expect(await queries()).toBe(before);
  });
});
