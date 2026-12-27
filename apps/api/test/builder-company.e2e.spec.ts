import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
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
/** All that somebody without a login gets of a company. A new field is added here on purpose, or this file fails. */
const CARD = ['city', 'id', 'logo', 'name', 'projects', 'rera', 'role', 'since'];

// The company of a builder (P2 Company, Web Profiles; Phase 6.1) and of a developer (P3 Company; Phase 7.1).
describe('Company of a builder (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let builder: Person;
  let phone: string;
  const storage = new FakeStorage();
  const city = `Banavpur ${randomUUID().slice(0, 6)}`;

  const get = (path: string, who?: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (role = 'BUILDER') => {
    const who = await memberWithSessions(db, secret, { role, name: 'Hitesh Shah' });
    phone = `98${String(Math.floor(Math.random() * 100_000_000)).padStart(8, '0')}`;
    await db.query('UPDATE users SET phone_encrypted = $2, phone_hash = $3, city = $4 WHERE id = $1', [who.id, encryptText(secret, 'phone', phone), keyedHash(secret, 'phone', `${phone}${who.id}`), city]);
    return who;
  };
  const FULL = { name: 'Shanti Developers', since: 2008, about: 'Flats and shops.\nSince three generations.', address: 'Zanzarda Road, first floor' };
  const save = (who: Person, body: object = {}) => post('builder/company', who, { ...FULL, ...body });
  const mine = async (who = builder) => (await get('builder/company', who).expect(200)).body;
  const onSite = async (id: string) => (await get(`site/builders/${id}`)).status;
  /** Every page of the Directory. */
  const directory = async (): Promise<{ id: string }[]> => {
    const all: { id: string }[] = [];
    for (let cursor: string | null = ''; cursor !== null; ) {
      const { body }: { body: { items: { id: string }[]; nextCursor: string | null } } = await get(`site/builders${cursor && `?cursor=${cursor}`}`).expect(200);
      all.push(...body.items);
      cursor = body.nextCursor;
    }
    return all;
  };

  beforeAll(async () => {
    const endpoint = await storage.start();
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: endpoint, S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'x' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
  });
  beforeEach(async () => {
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE role IN ('BUILDER', 'DEVELOPER') AND city = $1`, [city]);
    builder = await make();
  });
  afterAll(async () => {
    await db.end();
    await app.close();
    await storage.stop();
  });

  it('empty at first and not public; saved, everybody sees it: only the listed fields, never number, email or account', async () => {
    expect(await mine()).toMatchObject({ publicId: null, name: null, since: null, about: null, address: null, city, logo: null, banner: null, rera: { verified: null, waiting: null, refused: null } });
    await save(builder).expect(204);
    const own = await mine();
    expect(own).toMatchObject({ ...FULL });
    expect(own.publicId).not.toBe(builder.id);

    const line = (await directory()).find((c) => c.id === own.publicId) as object;
    expect(Object.keys(line).sort()).toEqual(CARD);
    expect(line).toMatchObject({ name: 'Shanti Developers', city, since: 2008, logo: null, rera: null });
    const page = (await get(`site/builders/${own.publicId}`).expect(200)).body;
    expect(Object.keys(page).sort()).toEqual([...CARD, 'about', 'address', 'banner', 'list', 'picture', 'sold'].sort());
    for (const text of [JSON.stringify(line), JSON.stringify(page)]) for (const no of [phone, builder.id, 'example.com', '@', 'Hitesh']) expect(text).not.toContain(no);
    // A company is changed, never a second one.
    await save(builder, { name: 'Shanti Group', about: null, address: '' }).expect(204);
    expect(await mine()).toMatchObject({ publicId: own.publicId, name: 'Shanti Group', about: null, address: null });
  });

  it('refuses a number, email or link in the words, a wrong year, unknown fields', async () => {
    const next = new Date().getFullYear() + 1;
    for (const body of [{ name: 'Call 98250 12345' }, { name: 'a' }, { name: 'x'.repeat(81) }, { about: 'mail me at x@y.com' }, { about: 'www.shanti.example' }, { about: 'x'.repeat(601) }, { address: '9825012345' }, { since: 1899 }, { since: next }, { since: '2008' }, { ownerId: builder.id }, { rera: 'PR/GJ/1' }]) await save(builder, body).expect(400);
    expect((await mine()).publicId).toBeNull();
  });

  it('only a builder has it, and only its own; the database says the same', async () => {
    await save(builder).expect(204);
    await get('builder/company').expect(401);
    for (const role of ['CUSTOMER', 'BROKER', 'VENDOR', 'STAFF', 'SUPER_ADMIN']) {
      const who = await make(role);
      await get('builder/company', who).expect(403);
      await save(who).expect(403);
      await post('builder/company/pictures/logo/remove', who).expect(403);
    }
    const other = await make();
    expect(await mine(other)).toMatchObject({ publicId: null, name: null });
    const database = app.get(DatabaseService);
    const as = (who: Person, role: 'BUILDER' | 'BROKER') => ({ kind: 'member', userId: who.id, role }) as const;
    expect(await database.run(as(other, 'BUILDER'), (d) => d.company.count({ where: { ownerId: builder.id } }))).toBe(0);
    expect(await database.run({ kind: 'visitor' }, (d) => d.company.count())).toBe(0);
    expect((await database.run(as(other, 'BUILDER'), (d) => d.company.updateMany({ where: { ownerId: builder.id }, data: { name: 'Stolen' } }))).count).toBe(0);
    await expect(database.run(as(other, 'BUILDER'), (d) => d.company.create({ data: { ownerId: builder.id } }))).rejects.toThrow();
    // A broker never gets one, also not by a mistake of ours.
    const broker = await make('BROKER');
    await expect(database.run(as(broker, 'BROKER'), (d) => d.company.create({ data: { ownerId: broker.id } }))).rejects.toThrow();
  });

  // Phase 7.1 (P3 Company): the same page and the same rules; only the word on it is another.
  it('a developer has one too: among the builders in the Directory, said to be a developer; nobody else touches it; two accounts, one company', async () => {
    const developer = await make('DEVELOPER');
    expect((await mine(developer)).publicId).toBeNull();
    await save(developer, { name: 'Sorath Township' }).expect(204);
    await save(builder).expect(204);
    const id = (await mine(developer)).publicId as string;
    const list = (await directory()) as { id: string; role: string }[];
    expect(list.find((c) => c.id === id)?.role).toBe('DEVELOPER');
    expect(list.filter((c) => c.id !== id).every((c) => c.role !== undefined)).toBe(true);
    const page = (await get(`site/builders/${id}`).expect(200)).body;
    expect(page).toMatchObject({ role: 'DEVELOPER', name: 'Sorath Township', list: [], sold: 0 });
    for (const no of [phone, developer.id, '@', 'Hitesh']) expect(JSON.stringify(page)).not.toContain(no);
    const database = app.get(DatabaseService);
    for (const [who, role] of [[builder, 'BUILDER'], [await make('DEVELOPER'), 'DEVELOPER']] as const) {
      expect(await database.run({ kind: 'member', userId: who.id, role }, (d) => d.company.count({ where: { ownerId: developer.id } }))).toBe(0);
      expect((await database.run({ kind: 'member', userId: who.id, role }, (d) => d.company.updateMany({ where: { ownerId: developer.id }, data: { name: 'Stolen' } }))).count).toBe(0);
    }
    // One login only: no team.
    await get('builder/team', developer).expect(403);
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [developer.id]);
    expect(await onSite(id)).toBe(404);
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [developer.id]);
    const kept = await make('DEVELOPER');
    await post(`admin/members/${kept.id}/merge`, await make('SUPER_ADMIN'), { otherId: developer.id, reason: 'Same person with two accounts' }).expect((r) => expect(r.status).toBeLessThan(300));
    expect((await mine(kept)).publicId).toBe(id);
  });

  it('gone from the website while the account cannot work: suspended, blocked, demo over, closed', async () => {
    await save(builder).expect(204);
    const id = (await mine()).publicId as string;
    expect(await onSite(id)).toBe(200);
    for (const [status, ends] of [['SUSPENDED', null], ['BLOCKED', null], ['CLOSED', null], ['PENDING', null], ['DEMO', new Date(Date.now() - 1000)]] as const) {
      await db.query('UPDATE users SET status = $2, demo_ends_at = $3 WHERE id = $1', [builder.id, status, ends]);
      expect(await onSite(id), status).toBe(404);
      expect((await directory()).map((c) => c.id), status).not.toContain(id);
    }
    await db.query(`UPDATE users SET status = 'DEMO', demo_ends_at = now() + interval '3 days' WHERE id = $1`, [builder.id]);
    expect(await onSite(id)).toBe(200);
    // Demo over: his own page opens, nothing can be changed.
    await db.query(`UPDATE users SET status = 'DEMO_EXPIRED' WHERE id = $1`, [builder.id]);
    await save(builder).expect((r) => expect(r.status).toBeGreaterThanOrEqual(400));
  });

  it('the RERA number stands on the page only with the badge, and goes with it', async () => {
    await save(builder).expect(204);
    const id = (await mine()).publicId as string;
    const number = `PR/GJ/JUNAGADH/${Date.now()}`;
    const shown = async () => (await get(`site/builders/${id}`).expect(200)).body.rera;
    await post('account/rera/ask', builder, { number }).expect((r) => expect(r.status).toBeLessThan(300));
    expect((await mine()).rera).toMatchObject({ waiting: number, verified: null });
    expect(await shown()).toBeNull();
    await db.query(`UPDATE rera_numbers SET status = 'VERIFIED' WHERE user_id = $1`, [builder.id]);
    expect(await shown()).toBe(number);
    expect((await directory()).find((c) => c.id === id)).toMatchObject({ rera: number });
    await db.query(`UPDATE rera_numbers SET status = 'REMOVED' WHERE user_id = $1`, [builder.id]);
    expect(await shown()).toBeNull();
  });

  it('logo and banner: the whole logo on white, a wide banner, nothing of what was in the file; a new one takes the place of the old', async () => {
    const picture = await sharp({ create: { width: 1200, height: 300, channels: 4, background: { r: 10, g: 90, b: 80, alpha: 1 } } }).withExif({ IFD0: { Copyright: 'secret place' } }).png().toBuffer();
    const send = (which: string, body: Buffer) => request(app.getHttpServer()).post(`/api/v1/builder/company/pictures/${which}`).set('Cookie', builder.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(body);
    const open = async (link: string) => sharp((await request(app.getHttpServer()).get(link).buffer(true).expect(200)).body);
    const { logo } = (await send('logo', picture).expect(200)).body;
    const seen = await open(logo);
    expect(await seen.metadata()).toMatchObject({ format: 'webp', width: 640, height: 640 });
    expect((await seen.metadata()).exif).toBeUndefined();
    // A wide logo is not cut: white above it.
    const [r, g, b] = await seen.extract({ left: 320, top: 5, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
    expect(Math.min(r ?? 0, g ?? 0, b ?? 0)).toBeGreaterThan(245);
    const count = storage.files.size;
    const { banner } = (await send('banner', picture).expect(200)).body;
    expect(await (await open(banner)).metadata()).toMatchObject({ width: 1500, height: 500 });
    // Only pictures: not public yet, name and year are missing.
    expect((await mine()).publicId).toBeNull();
    await send('logo', picture).expect(200);
    expect(storage.files.size).toBe(count + 2);
    await request(app.getHttpServer()).get(logo).expect(404);
    expect((await send('logo', Buffer.from('no picture at all')).expect(422)).body.code).toBe('FILE_NOT_PHOTO');
    await send('photo', picture).expect(400);
    await post('builder/company/pictures/logo/remove', builder).expect(204);
    expect(await mine()).toMatchObject({ logo: null, banner: expect.stringContaining('/big?') });
    expect(storage.files.size).toBe(count);
  });

  it('test and real never meet: a visitor finds no test company, the company is marked by the database', async () => {
    const tester = '01992900-0000-7000-8000-000000000033';
    const id = randomUUID();
    await db.query('DELETE FROM companies WHERE owner_id = $1', [tester]);
    await db.query(`INSERT INTO companies (id, owner_id, name, since_year) VALUES ($1, $2, 'Test Company Three', 2020)`, [id, tester]);
    expect((await db.query('SELECT is_test FROM companies WHERE id = $1', [id])).rows).toEqual([{ is_test: true }]);
    expect(await onSite(id)).toBe(404);
    expect((await directory()).map((c) => c.id)).not.toContain(id);
    await db.query('DELETE FROM companies WHERE id = $1', [id]);
  });

  it('a full page asks the database as often as a page with one company (no N+1)', async () => {
    await save(builder).expect(204);
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    const reads = async () => {
      const before = spy.mock.calls.length;
      await get('site/builders').expect(200);
      return spy.mock.calls.length - before;
    };
    await reads();
    const one = await reads();
    for (let i = 0; i < 6; i++) await save(await make(), { name: `Company ${i}` }).expect(204);
    expect(await reads()).toBe(one);
    spy.mockRestore();
  });

  it('two accounts of one builder: the company goes along when the one that stays has none', async () => {
    const kept = await make();
    await save(builder).expect(204);
    const id = (await mine()).publicId;
    const admin = await make('SUPER_ADMIN');
    await post(`admin/members/${kept.id}/merge`, admin, { otherId: builder.id, reason: 'Same person with two accounts' }).expect((r) => expect(r.status).toBeLessThan(300));
    expect((await mine(kept)).publicId).toBe(id);
  });
});
