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
import { GoneFilesService } from '../src/listings/gone-files.service.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const JUNAGADH = '01992000-0000-7000-8000-000000000301';
const PDF = Buffer.from('%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\ntrailer\n%%EOF\n');
const BASE = { name: 'Shanti Heights', kinds: ['FLAT', 'SHOP'], stage: 'BUILDING', readyBy: `${new Date().getFullYear() + 1}-06` };

// The projects of a builder: written step by step, with files, checked by Super Admin (P2 Project; Phase 6.2).
describe('Projects of a builder (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let builder: Person;
  let rival: Person;
  let admin: Person;
  const storage = new FakeStorage();

  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Person = builder) => http().get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, body: object = {}, who: Person = builder) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const file = (id: string, kind: string, body: Buffer, more = '') => http().post(`/api/v1/builder/projects/${id}/files?kind=${kind}${more}`).set('Cookie', builder.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(body);
  const photo = () => sharp({ create: { width: 640, height: 480, channels: 3, background: '#7a9a6a' } }).jpeg().toBuffer();
  const one = async (id: string, who = builder) => (await get(`builder/projects/${id}`, who).expect(200)).body;
  const make = async (role = 'BUILDER') => {
    const who = await memberWithSessions(db, secret, { role, name: 'Hitesh Shah' });
    const phone = `97${String(Math.floor(Math.random() * 100_000_000)).padStart(8, '0')}`;
    await db.query(`UPDATE users SET phone_encrypted = $2, phone_hash = $3, city = 'Junagadh' WHERE id = $1`, [who.id, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', `${phone}${who.id}`)]);
    return who;
  };
  const company = (who = builder) => post('builder/company', { name: 'Shanti Developers', since: 2008, about: null, address: null }, who).expect(204);
  const start = async (body: object = BASE): Promise<string> => (await post('builder/projects', body).expect(200)).body.id;
  const whole = async (): Promise<string> => {
    const id = await start();
    await post(`builder/projects/${id}/save`, { areaText: 'Zanzarda Road', address: 'Near the ring road', step: 'check' }).expect(204);
    return id;
  };
  const sent = async (): Promise<string> => {
    await company();
    const id = await whole();
    await post(`builder/projects/${id}/send`).expect(204);
    return id;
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
    builder = await make();
    rival = await make();
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await db.end();
    await app.close();
    await storage.stop();
  });

  it('starts with the first answers, saves every step, and says what is still missing', async () => {
    expect((await get('builder/projects').expect(200)).body).toEqual({ items: [], nextCursor: null, total: 0 });
    expect((await get('builder/projects/summary').expect(200)).body).toEqual({ counts: { DRAFT: 0, WAITING: 0, LIVE: 0, REJECTED: 0 }, company: false, videoMinutes: expect.any(Number), photos: 15 });
    const id = await start();
    expect(await one(id)).toMatchObject({ ...BASE, status: 'DRAFT', complete: false, cityId: JUNAGADH, areaId: null, amenities: [], files: [], cover: null });
    await post(`builder/projects/${id}/save`, { areaText: 'Zanzarda Road', address: ' Near the  ring road ', amenities: ['WATER', 'GYM'], about: 'Two towers.\nOne garden.', step: 'media' }).expect(204);
    expect(await one(id)).toMatchObject({ complete: true, step: 'media', area: { en: 'Zanzarda Road' }, address: 'Near the ring road', amenities: ['WATER', 'GYM'], about: 'Two towers.\nOne garden.' });
    const [area] = (await db.query(`SELECT id FROM list_entries WHERE kind = 'AREA' AND parent_id = $1 AND hidden_at IS NULL LIMIT 1`, [JUNAGADH])).rows;
    if (area) await post(`builder/projects/${id}/save`, { areaId: area.id, areaText: null }).expect(204);
    // Nothing that is not an answer, no number, no other company, no state.
    for (const wrong of [{ name: 'Call 98250 12345' }, { name: '' }, { kinds: ['FARM'] }, { kinds: null }, { stage: 'DONE' }, { readyBy: '2027-13' }, { readyBy: '1999-01' }, { about: 'www.example.com' }, { address: '98250 12345' }, { cityId: 'x' }, { status: 'LIVE' }, { companyId: randomUUID() }]) await post(`builder/projects/${id}/save`, wrong).expect(400);
    await post(`builder/projects/${id}/save`, { cityId: randomUUID() }).expect(409);
  });

  it('is sent only when it is complete and the company has a name; then Aangan decides, and a change is checked again', async () => {
    const id = await start();
    expect((await post(`builder/projects/${id}/send`).expect(409)).body.code).toBe('PROJECT_NOT_COMPLETE');
    await post(`builder/projects/${id}/save`, { areaText: 'Moti Baug' }).expect(204);
    expect((await post(`builder/projects/${id}/send`).expect(409)).body.code).toBe('COMPANY_FIRST');
    await company();
    await post(`builder/projects/${id}/send`).expect(204);
    expect(await one(id)).toMatchObject({ status: 'WAITING' });
    for (const [path, body] of [['save', { name: 'Other' }], ['send', {}]] as const) expect((await post(`builder/projects/${id}/${path}`, body).expect(409)).body.code).toBe('PROJECT_SENT');

    // Super Admin sees it in full, sends it back with a reason, then puts it up.
    const line = (await get('admin/projects?status=WAITING&limit=100', admin).expect(200)).body.items.find((p: { id: string }) => p.id === id);
    expect(line).toMatchObject({ name: 'Shanti Heights', owner: { fullName: 'Hitesh Shah', company: 'Shanti Developers' } });
    expect((await get(`admin/projects/${id}`, admin).expect(200)).body.owner).toMatchObject({ phone: expect.stringMatching(/^97\d{8}$/), rera: null });
    await post(`admin/projects/${id}/reject`, {}, admin).expect(400);
    await post(`admin/projects/${id}/reject`, { reason: 'Please add photos' }, admin).expect(204);
    expect(await one(id)).toMatchObject({ status: 'REJECTED', rejectReason: 'Please add photos' });
    expect((await post(`admin/projects/${id}/approve`, {}, admin).expect(409)).body.code).toBe('PROJECT_CHANGED');
    await post(`builder/projects/${id}/reopen`).expect(204);
    expect(await one(id)).toMatchObject({ status: 'DRAFT', step: 'base', rejectReason: 'Please add photos' });
    await post(`builder/projects/${id}/send`).expect(204);
    await post(`admin/projects/${id}/approve`, {}, admin).expect(204);
    expect(await one(id)).toMatchObject({ status: 'LIVE', rejectReason: null, approvedAt: expect.any(String) });
    // Changed: nobody sees it until it was checked once more.
    await post(`builder/projects/${id}/reopen`).expect(204);
    expect(await one(id)).toMatchObject({ status: 'DRAFT', approvedAt: null });
    expect((await get('builder/projects/summary').expect(200)).body).toEqual({ counts: { DRAFT: 1, WAITING: 0, LIVE: 0, REJECTED: 0 }, company: true, videoMinutes: expect.any(Number), photos: 15 });
    const { rows } = await db.query(`SELECT action FROM audit_logs WHERE entity_id IN ($1, $2) AND action LIKE 'project.%' ORDER BY id`, [id, builder.id]);
    expect(rows.map((r) => r.action)).toEqual(['project.send', 'project.reject', 'project.reopen', 'project.send', 'project.approve', 'project.reopen']);
  });

  it('photos, floor plans, 3D design, video and brochure: each kind with its own number and order; removed ones come back or leave the storage', async () => {
    const id = await start();
    const plans = [];
    for (let i = 0; i < 3; i++) plans.push((await file(id, 'PLAN', await photo()).expect(200)).body.id);
    const first = (await file(id, 'PHOTO', await photo()).expect(200)).body;
    expect(first).toMatchObject({ kind: 'PHOTO', name: null, small: expect.stringContaining('/small') });
    expect((await file(id, 'BROCHURE', PDF, '&name=Heights.pdf').expect(200)).body).toMatchObject({ kind: 'BROCHURE', name: 'Heights.pdf', small: null });
    expect((await file(id, 'BROCHURE', await photo()).expect(422)).body.code).toBe('FILE_NOT_PDF');
    expect((await file(id, 'DESIGN', PDF).expect(422)).body.code).toBe('FILE_NOT_PHOTO');
    await file(id, 'PDF', PDF).expect(400);
    await post(`builder/projects/${id}/files/order`, { ids: [plans[2], plans[0]] }).expect(204);
    const of = async (kind: string) => (await one(id)).files.filter((f: { kind: string }) => f.kind === kind).map((f: { id: string }) => f.id);
    expect(await of('PLAN')).toEqual([plans[2], plans[0], plans[1]]);
    expect((await one(id)).cover).toContain(first.id);
    for (let i = 0; i < 2; i++) await file(id, 'BROCHURE', PDF).expect(200);
    expect((await file(id, 'BROCHURE', PDF).expect(409)).body.code).toBe('FILES_FULL');

    await post(`builder/projects/${id}/files/${first.id}/remove`).expect(204);
    expect((await one(id)).cover).toBeNull();
    await post(`builder/projects/${id}/files/${first.id}/restore`).expect(200);
    expect(await of('PHOTO')).toEqual([first.id]);
    await post(`builder/projects/${id}/files/${first.id}/remove`).expect(204);
    await db.query(`UPDATE project_files SET deleted_at = now() - interval '11 minutes' WHERE id = $1`, [first.id]);
    await app.get(GoneFilesService).takeOld();
    expect((await db.query('SELECT in_storage FROM project_files WHERE id = $1', [first.id])).rows[0].in_storage).toBe(false);
    expect([...storage.files.keys()].some((k) => k.includes(first.id))).toBe(false);
    expect((await post(`builder/projects/${id}/files/${first.id}/restore`).expect(404)).body.code).toBe('FILE_GONE');
  });

  it('nobody else reads or changes one: another company, a broker, a customer; Super Admin only decides', async () => {
    const id = await sent();
    const picture = await start();
    for (const path of ['', '/save', '/send', '/reopen', '/remove', '/restore', '/files/order'])
      await (path ? post(`builder/projects/${id}${path}`, path === '/files/order' ? { ids: [] } : {}, rival) : get(`builder/projects/${id}`, rival)).expect(404);
    expect((await get('builder/projects', rival).expect(200)).body.total).toBe(0);
    const [broker, customer] = [await memberWithSessions(db, secret, { role: 'BROKER' }), await memberWithSessions(db, secret, { role: 'CUSTOMER' })];
    for (const who of [broker, customer]) for (const path of ['builder/projects', `builder/projects/${id}`, 'admin/projects', `admin/projects/${id}`]) await get(path, who).expect(403);
    for (const path of ['admin/projects', 'admin/projects/numbers', `admin/projects/${id}`]) await get(path).expect(403);
    // The database itself says the same.
    const database = app.get(DatabaseService);
    for (const [who, role] of [[rival, 'BUILDER'], [broker, 'BROKER'], [customer, 'CUSTOMER']] as const) {
      await database.run({ kind: 'member', userId: who.id, role }, async (tx) => {
        expect(await tx.project.count()).toBe(0);
        expect((await tx.project.updateMany({ where: { id }, data: { name: 'Mine' } })).count).toBe(0);
      });
    }
    await database.run({ kind: 'visitor' }, async (tx) => expect(await tx.project.count({ where: { id } })).toBe(0));
    const as = <T>(work: Parameters<typeof database.run<T>>[1]) => database.run({ kind: 'member', userId: builder.id, role: 'BUILDER' }, work);
    // The builder cannot put it up himself, nor change what was sent, nor give it away.
    await expect(as((tx) => tx.project.update({ where: { id }, data: { status: 'LIVE' } }))).rejects.toThrow(/only Aangan/);
    await expect(as((tx) => tx.project.update({ where: { id }, data: { name: 'Other' } }))).rejects.toThrow(/not changed/);
    await expect(as((tx) => tx.projectFile.create({ data: { projectId: id, kind: 'PHOTO', position: 1, bytes: 1 } }))).rejects.toThrow();
    await company(rival);
    const { id: theirs } = (await db.query('SELECT id FROM companies WHERE owner_id = $1', [rival.id])).rows[0];
    await expect(as((tx) => tx.project.update({ where: { id: picture }, data: { companyId: theirs } }))).rejects.toThrow();
    await expect(as((tx) => tx.project.create({ data: { companyId: theirs } }))).rejects.toThrow();
  });

  it('deleted with "Undo"; 20 drafts at most; so many are sent in a day', async () => {
    const id = await sent();
    expect((await post(`builder/projects/${id}/remove`).expect(200)).body).toEqual({ undo: true });
    await get(`builder/projects/${id}`).expect(404);
    await get(`admin/projects/${id}`, admin).expect(404);
    await post(`builder/projects/${id}/restore`).expect(204);
    expect(await one(id)).toMatchObject({ status: 'WAITING' });
    await post(`builder/projects/${id}/remove`).expect(200);
    await db.query(`UPDATE projects SET undo_until = now() - interval '1 minute' WHERE id = $1`, [id]);
    await post(`builder/projects/${id}/restore`).expect(404);
    // The one that was deleted counts too (V5-24).
    for (let i = 0; i < 4; i++) await post(`builder/projects/${await whole()}/send`).expect(204);
    expect((await post(`builder/projects/${await whole()}/send`).expect(409)).body.code).toBe('LISTING_DAY_FULL');
    for (let i = 1; i < 20; i++) await start();
    expect((await post('builder/projects', BASE).expect(409)).body.code).toBe('LISTING_DRAFTS_FULL');
  });

  it('a list costs the same number of questions however long it is', async () => {
    const queries = async (path: string, who: Person) => {
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      await get(path, who).expect(200);
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    await sent();
    const before = [await queries('builder/projects', builder), await queries('admin/projects?limit=100', admin)];
    for (let i = 0; i < 4; i++) await post(`builder/projects/${await whole()}/send`).expect(204);
    expect([await queries('builder/projects', builder), await queries('admin/projects?limit=100', admin)]).toEqual(before);
  });
});
