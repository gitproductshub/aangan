import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>> & { phone: string };
const NEXT = `${new Date().getFullYear() + 1}-06`;
const TOWN = { name: 'Gir Greens', type: 'TOWNSHIP', kinds: ['PLOT', 'BUNGALOW'], stage: 'BUILDING', readyBy: NEXT };
const PIN = { lat: 21.547401, lng: 70.456102 };
const RERA = 'PR/GJ/JUNAGADH/RAA00071';

// Projects of a developer (P3 Project; Phase 7.3), and for every project its own RERA number and pin (owner, 27/12/2026).
describe('Projects of a developer (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let developer: Person;
  let builder: Person;
  const storage = new FakeStorage();

  const get = (path: string, who?: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, body: object, who: Person) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const file = async (id: string, kind: string, who: Person) => {
    const photo = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#7a9a6a' } }).jpeg().toBuffer();
    return request(app.getHttpServer()).post(`/api/v1/builder/projects/${id}/files?kind=${kind}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(photo);
  };
  const make = async (role: string, name: string): Promise<Person> => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = `97${String(Math.floor(Math.random() * 100_000_000)).padStart(8, '0')}`;
    await db.query(`UPDATE users SET phone_encrypted = $2, phone_hash = $3, city = 'Junagadh' WHERE id = $1`, [who.id, encryptText(secret, 'phone', `+91${phone}`), keyedHash(secret, 'phone', `${phone}${who.id}`)]);
    return { ...who, phone };
  };
  const company = async (role: 'BUILDER' | 'DEVELOPER', name: string) => {
    const who = await make(role, 'Jayesh Vora');
    await post('builder/company', { name, since: 2008, about: null, address: null }, who).expect(204);
    return who;
  };
  const start = async (body: object = TOWN, who = developer): Promise<string> => (await post('builder/projects', body, who).expect(200)).body.id;
  const one = async (id: string, who = developer) => (await get(`builder/projects/${id}`, who).expect(200)).body;
  const live = async (body: object = TOWN, more: object = {}, who = developer) => {
    const id = await start(body, who);
    await post(`builder/projects/${id}/save`, { areaText: 'Khamdhrol Road', ...more }, who).expect(204);
    await post(`builder/projects/${id}/send`, {}, who).expect(204);
    await post(`admin/projects/${id}/approve`, {}, admin).expect(204);
    return id;
  };

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: await storage.start(), S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'x' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    vi.spyOn(app.get(CaptchaService), 'human').mockResolvedValue(undefined);
    admin = await make('SUPER_ADMIN', 'Aangan');
  });
  beforeEach(async () => {
    [developer, builder] = [await company('DEVELOPER', 'Sorath Township'), await company('BUILDER', 'Shanti Developers')];
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await db.end();
    await app.close();
    await storage.stop();
  });

  it('a developer says what he develops, and only what fits to it can be in it; a builder has no type and no plots', async () => {
    const id = await start();
    expect(await one(id)).toMatchObject({ ...TOWN, status: 'DRAFT', pin: null, rera: null });
    // Plotting is only plots: that is not asked again. A commercial one has no flats, also when it was a township before.
    await post(`builder/projects/${id}/save`, { type: 'PLOTTING' }, developer).expect(204);
    expect(await one(id)).toMatchObject({ type: 'PLOTTING', kinds: ['PLOT'] });
    await post(`builder/projects/${id}/save`, { type: 'COMMERCIAL', kinds: ['SHOP', 'FLAT', 'PLOT'] }, developer).expect(204);
    expect(await one(id)).toMatchObject({ type: 'COMMERCIAL', kinds: ['SHOP'] });
    for (const wrong of [{ type: null }, { type: 'FARM' }, { kinds: ['FARM'] }]) await post(`builder/projects/${id}/save`, wrong, developer).expect(400);
    await post('builder/projects', { ...TOWN, type: undefined }, developer).expect(400);

    await post('builder/projects', TOWN, builder).expect(400);
    const tower = await start({ ...TOWN, type: undefined, kinds: ['PLOT', 'FLAT'] }, builder);
    expect(await one(tower, builder)).toMatchObject({ type: null, kinds: ['FLAT'] });
    await post(`builder/projects/${tower}/save`, { type: 'PLOTTING' }, builder).expect(400);
    await post(`builder/projects/${tower}/units`, { names: ['1'], kind: 'PLOT', bhk: null, area: 900, price: null }, builder).expect(400);
    // The database says the same.
    await expect(db.query(`UPDATE projects SET type = 'TOWNSHIP' WHERE id = $1`, [tower])).rejects.toThrow(/has a type/);
    await expect(db.query(`UPDATE projects SET type = NULL WHERE id = $1`, [id])).rejects.toThrow(/has a type/);
    // One developer never reaches the project of another company.
    for (const who of [await company('DEVELOPER', 'Other Town'), builder]) await get(`builder/projects/${id}`, who).expect(404);
  });

  it('the master plan is a picture of a developer; Super Admin reads whose project it is, approves, and everybody sees it', async () => {
    const id = await start();
    expect((await file(id, 'MASTER', developer)).body).toMatchObject({ kind: 'MASTER', small: expect.any(String) });
    expect((await file(await start({ ...TOWN, type: undefined, kinds: ['FLAT'] }, builder), 'MASTER', builder)).status).toBe(400);
    await post(`builder/projects/${id}/save`, { areaText: 'Khamdhrol Road', address: 'Beside the water tank', pin: PIN, rera: ' pr/gj/junagadh/raa00071 ' }, developer).expect(204);
    for (const wrong of [{ pin: { lat: 51, lng: 0 } }, { pin: { lat: 21 } }, { rera: 'none' }]) await post(`builder/projects/${id}/save`, wrong, developer).expect(400);
    await get(`site/projects/${id}`).expect(404);
    await post(`builder/projects/${id}/send`, {}, developer).expect(204);
    expect((await get(`admin/projects/${id}`, admin).expect(200)).body).toMatchObject({ type: 'TOWNSHIP', pin: PIN, rera: RERA, owner: { role: 'DEVELOPER', company: 'Sorath Township' } });
    await post(`admin/projects/${id}/approve`, {}, admin).expect(204);

    const { body } = await get(`site/projects/${id}`).expect(200);
    expect(body).toMatchObject({ name: 'Gir Greens', type: 'TOWNSHIP', kinds: ['PLOT', 'BUNGALOW'], pin: PIN, rera: RERA, files: [{ kind: 'MASTER' }], company: { role: 'DEVELOPER' } });
    expect(JSON.stringify(body)).not.toMatch(new RegExp(`${developer.phone}|${developer.id}|Jayesh`));
    expect((await get(`site/builders/${body.company.id}`).expect(200)).body.list).toMatchObject([{ id, type: 'TOWNSHIP' }]);
  });

  it('RERA number and pin: an old project without them stays Live, takes them once without a new check, and never loses or changes them that way', async () => {
    const id = await live({ ...TOWN, type: undefined, kinds: ['FLAT'] }, {}, builder);
    expect((await get(`site/projects/${id}`).expect(200)).body).toMatchObject({ pin: null, rera: null });
    for (const wrong of [{}, { rera: 'none' }, { pin: { lat: 1, lng: 1 } }, { name: 'Other' }]) await post(`builder/projects/${id}/fill`, wrong, builder).expect(400);
    await post(`builder/projects/${id}/fill`, { rera: RERA }, developer).expect(404);
    await post(`builder/projects/${id}/fill`, { rera: RERA }, builder).expect(204);
    await post(`builder/projects/${id}/fill`, { pin: PIN }, builder).expect(204);
    expect(await one(id, builder)).toMatchObject({ status: 'LIVE', pin: PIN, rera: RERA });
    for (const again of [{ rera: 'PR/GJ/RAJKOT/RAA00002' }, { pin: { lat: 21.5, lng: 70.4 } }]) expect((await post(`builder/projects/${id}/fill`, again, builder).expect(409)).body.code).toBe('PROJECT_CHANGED');
    expect((await get(`site/projects/${id}`).expect(200)).body).toMatchObject({ pin: PIN, rera: RERA });
    // A draft is written with its steps.
    expect((await post(`builder/projects/${await start({ ...TOWN, type: undefined, kinds: ['FLAT'] }, builder)}/fill`, { rera: RERA }, builder).expect(409)).body.code).toBe('PROJECT_CHANGED');
    expect((await db.query(`SELECT count(*)::int AS n FROM audit_logs WHERE entity_id = $1 AND action = 'project.fill'`, [id])).rows).toEqual([{ n: 2 }]);
  });

  it('who asks about it on the website comes to this developer alone, with name and number; he answers, notes, and gives it to nobody', async () => {
    const id = await live();
    const buyer = await make('CUSTOMER', 'Bhavesh Solanki');
    const lead = (await post('enquiries', { projectId: id, captchaToken: 'x' }, buyer).expect(200)).body.id;
    expect((await get('builder/leads', developer).expect(200)).body.items).toMatchObject([{ id: lead, name: 'Bhavesh Solanki', project: { name: 'Gir Greens' }, fresh: true }]);
    expect((await get('builder/leads/numbers', developer).expect(200)).body).toMatchObject({ waiting: 1, total: 1 });
    expect((await get(`builder/leads/${lead}`, developer).expect(200)).body.phone).toBe(`+91${buyer.phone}`);
    await post(`builder/leads/${lead}/status`, { status: 'CONTACTED' }, developer).expect(204);
    await post(`builder/leads/${lead}/note`, { text: 'Wants a corner plot' }, developer).expect(204);
    expect((await get(`builder/leads/${lead}`, developer).expect(200)).body).toMatchObject({ status: 'CONTACTED', note: 'Wants a corner plot' });
    for (const who of [await company('DEVELOPER', 'Other Town'), builder]) {
      await get(`builder/leads/${lead}`, who).expect(404);
      expect((await get('builder/leads', who).expect(200)).body.total).toBe(0);
    }
    // The team stands only in the panel of a builder.
    for (const path of ['builder/leads/people', 'builder/visits?from=2026-12-01&days=7', 'builder/team', 'builder/reports']) await get(path, developer).expect(403);
    await post(`builder/leads/${lead}/give`, { to: null }, developer).expect(403);
  });
});
