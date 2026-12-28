import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { DatabaseService } from '../src/database/database.service.js';
import { GoneFilesService } from '../src/listings/gone-files.service.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
interface Banner {
  id: string;
  title: string;
  photo: string | null;
  shown: boolean;
}

// The ad banner on top of the public Home (owner, 28/12/2026; Phase 7.11).
describe('Banner of the public Home (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let photo: Buffer;
  const storage = new FakeStorage();

  const get = (path: string, who?: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const send = (id: string, who = admin, body = photo) => request(app.getHttpServer()).post(`/api/v1/admin/banners/${id}/photo`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(body);
  const AD = { kind: 'BUILDER', title: 'New flats near the lake', line: 'Two and three rooms', by: 'Shanti Developers', place: 'Zanzarda, Junagadh', price: 'from ₹32 lakh', link: '/projects' };
  const add = async (body: object = {}): Promise<string> => (await post('admin/banners', admin, { ...AD, ...body }).expect(201)).body.id;
  const live = async (body: object = {}) => {
    const id = await add(body);
    await send(id).expect(204);
    await post(`admin/banners/${id}/on`, admin).expect(204);
    return id;
  };
  const list = async (): Promise<Banner[]> => (await get('admin/banners', admin).expect(200)).body.items;
  const ads = async () => (await get('site/home').expect(200)).body.ads as (Record<string, unknown> & { title: string; photo: { big: string; small: string } })[];

  beforeAll(async () => {
    const endpoint = await storage.start();
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: endpoint, S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'x' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    photo = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: '#3a7' } }).jpeg().withExif({ IFD0: { Copyright: 'secret place' } }).toBuffer();
  });
  beforeEach(async () => {
    await db.query('DELETE FROM site_banners');
  });
  afterAll(async () => {
    vi.useRealTimers();
    await db.query('DELETE FROM site_banners');
    await db.end();
    await app.close();
    await storage.stop();
  });

  it('is on the website only with its photo and switched on; visitors get only the listed fields', async () => {
    expect(await ads()).toEqual([]);
    const id = await add();
    expect(await list()).toEqual([{ id, ...AD, photo: null, shown: false }]);
    expect((await post(`admin/banners/${id}/on`, admin).expect(409)).body.code).toBe('BANNER_NO_PHOTO');
    await send(id).expect(204);
    expect(await ads()).toEqual([]);
    await post(`admin/banners/${id}/on`, admin).expect(204);
    const [ad] = await ads();
    expect(ad).toEqual({ id, ...AD, photo: { big: expect.stringContaining('/big?'), small: expect.stringContaining('/small?') } });
    const file = await request(app.getHttpServer()).get(ad?.photo.big ?? '').expect(200);
    const seen = await sharp(file.body as Buffer).metadata();
    expect([seen.format, seen.width, seen.height, seen.exif]).toEqual(['webp', 1200, 760, undefined]);
    await post(`admin/banners/${id}/off`, admin).expect(204);
    expect(await ads()).toEqual([]);
  });

  it('is changed, put in another order and gets a new photo; the old photo leaves the storage', async () => {
    const [a, b, c] = [await live({ title: 'First ad' }), await live({ title: 'Second ad' }), await live({ title: 'Third ad' })];
    await post('admin/banners/order', admin, { ids: [c, a, b] }).expect(204);
    expect((await ads()).map((x) => x.title)).toEqual(['Third ad', 'First ad', 'Second ad']);
    expect((await post('admin/banners/order', admin, { ids: [c, a] }).expect(409)).body.code).toBe('BANNERS_CHANGED');
    await post('admin/banners/order', admin, { ids: [c, c, a] }).expect(400);
    await post(`admin/banners/${a}`, admin, { ...AD, kind: 'AANGAN', title: '  First   again ', line: null, by: null, place: null, price: null, link: 'https://example.com/a?b=1' }).expect(204);
    expect((await ads())[1]).toMatchObject({ id: a, kind: 'AANGAN', title: 'First again', line: null, by: null, place: null, price: null, link: 'https://example.com/a?b=1' });
    const before = storage.files.size;
    await send(a).expect(204);
    expect(storage.files.size).toBe(before);
    // A file that is no photo changes nothing.
    await send(a, admin, Buffer.from('<script>')).expect(422);
    expect(await ads()).toHaveLength(3);
  });

  it('refuses a link that is neither our own page nor https, wrong words, unknown fields, and the ninth banner', async () => {
    for (const link of ['javascript:alert(1)', 'http://example.com', '//example.com', '/\\example.com', 'https://', 'https://user:pass@example.com', 'data:text/html,x', 'example.com', '', `/${'x'.repeat(300)}`, '/a b']) await post('admin/banners', admin, { ...AD, link }).expect(400);
    for (const body of [{ title: 'a' }, { title: 'x'.repeat(61) }, { line: 'x'.repeat(91) }, { by: 'x'.repeat(41) }, { kind: 'VENDOR' }, { shown: true }, { photoId: randomUUID() }, { title: undefined }]) await post('admin/banners', admin, { ...AD, ...body }).expect(400);
    await expect(db.query(`INSERT INTO site_banners (id, kind, title, link, position) VALUES ($1, 'OWNER', 'x', 'javascript:1', 1)`, [randomUUID()])).rejects.toThrow('link_check');
    for (let i = 0; i < 8; i++) await add();
    expect((await post('admin/banners', admin, AD).expect(409)).body.code).toBe('BANNERS_FULL');
  });

  it('taken away: gone at once, back with "Undo", and after that its photo leaves the storage', async () => {
    const id = await live();
    await post(`admin/banners/${id}/remove`, admin).expect(204);
    expect([await ads(), await list()]).toEqual([[], []]);
    await post(`admin/banners/${id}`, admin, AD).expect(404);
    await post(`admin/banners/${id}/restore`, admin).expect(204);
    expect(await ads()).toHaveLength(1);
    await post(`admin/banners/${id}/remove`, admin).expect(204);
    await db.query(`UPDATE site_banners SET deleted_at = now() - interval '11 minutes' WHERE id = $1`, [id]);
    const before = storage.files.size;
    await app.get(GoneFilesService).takeOld();
    expect(storage.files.size).toBe(before - 2);
    await post(`admin/banners/${id}/restore`, admin).expect(404);
  });

  it('only Super Admin has it, and the database says the same; every change is in "Who changed what"', async () => {
    const id = await add({ title: 'Not on yet' });
    await get('admin/banners').expect(401);
    for (const role of ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR', 'STAFF']) {
      const who = await memberWithSessions(db, secret, { role });
      await get('admin/banners', who).expect(403);
      await post('admin/banners', who, AD).expect(403);
      await send(id, who).expect(403);
      for (const what of ['on', 'off', 'remove', 'restore']) await post(`admin/banners/${id}/${what}`, who).expect(403);
      await post('admin/banners/order', who, { ids: [id] }).expect(403);
    }
    const builder = await memberWithSessions(db, secret, { role: 'BUILDER' });
    const database = app.get(DatabaseService);
    for (const who of [{ kind: 'visitor' }, { kind: 'member', userId: builder.id, role: 'BUILDER' }] as const) {
      expect(await database.run(who, (d) => d.siteBanner.count())).toBe(0);
      expect((await database.run(who, (d) => d.siteBanner.updateMany({ data: { shown: true } }))).count).toBe(0);
      await expect(database.run(who, (d) => d.siteBanner.create({ data: { kind: 'OWNER', title: 'Mine', link: '/', position: 1 } }))).rejects.toThrow();
    }
    await post(`admin/banners/${id}`, admin, { ...AD, title: 'Now ready' }).expect(204);
    const log = (await get('admin/audit?group=settings&limit=10', admin).expect(200)).body.items as { action: string; facts: object[] }[];
    expect(log.find((l) => l.action === 'banner.change')?.facts).toEqual([{ what: 'banner', role: null, from: 'Not on yet', to: 'Now ready' }]);
  });
});
