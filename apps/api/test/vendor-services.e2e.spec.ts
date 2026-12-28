import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { GoneFilesService } from '../src/listings/gone-files.service.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { makeVideo } from './make-video.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const INTERIOR = '01992000-0000-7000-8000-000000000203';

// What a vendor offers with photo and rate, and photos / videos of old work (P6); Phase 8.2.
describe('Services, rates and old work of a vendor (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let vendor: Person;
  let other: Person;
  let photo: Buffer;
  const storage = new FakeStorage();

  const get = (path: string, who: Person | null = vendor) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, body: object = {}, who = vendor) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const send = (path: string, file: Buffer, who = vendor) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(file);
  const FULL = { name: 'Modular kitchen', about: 'Cupboards and stone top.', rate: 1250, unit: 'SQFT' };
  const add = async (body: object = {}, who = vendor): Promise<string> => (await post('vendor/services', { ...FULL, ...body }, who).expect(200)).body.id;
  const list = async (who = vendor) => (await get('vendor/services', who).expect(200)).body as { items: { id: string; name: string; photo: string | null }[]; total: number };
  const work = async (who = vendor) => (await get('vendor/work', who).expect(200)).body.files as { id: string; kind: string; url: string }[];
  const open = async (who = vendor): Promise<string> => {
    await post('vendor/shop', { name: 'Soni Interiors', address: null, opensAt: null, closesAt: null, closedDays: [], categoryIds: [INTERIOR], areaIds: [] }, who).expect(204);
    return (await get('vendor/shop', who).expect(200)).body.publicId;
  };
  const long = (table: string, id: string) => db.query(`UPDATE ${table === 'vendor_files' ? 'vendor_files' : 'vendor_services'} SET deleted_at = now() - interval '11 minutes' WHERE id = $1`, [id]);

  beforeAll(async () => {
    const endpoint = await storage.start();
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: endpoint, S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'x' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    photo = await sharp({ create: { width: 900, height: 700, channels: 3, background: '#668' } }).withExif({ IFD0: { Copyright: 'secret place' } }).jpeg().toBuffer();
  });
  beforeEach(async () => {
    vendor = await memberWithSessions(db, secret, { role: 'VENDOR' });
    other = await memberWithSessions(db, secret, { role: 'VENDOR' });
  });
  afterAll(async () => {
    await db.end();
    await app.close();
    await storage.stop();
  });

  it('writes the rate list, also before the shop has a name; everybody sees it on the page of the shop', async () => {
    const first = await add();
    const second = await add({ name: 'Wardrobe', about: '', rate: null, unit: null });
    expect(await list()).toMatchObject({ total: 2, items: [{ id: first, ...FULL, photo: null, picture: null }, { id: second, name: 'Wardrobe', about: null, rate: null, unit: null }] });
    const shop = await open();
    const page = (await get(`site/vendors/${shop}`, null).expect(200)).body;
    expect(page.services.map((s: { name: string }) => s.name)).toEqual(['Modular kitchen', 'Wardrobe']);
    expect(Object.keys(page.services[0]).sort()).toEqual(['about', 'id', 'name', 'photo', 'picture', 'rate', 'unit']);
    expect(page.files).toEqual([]);
    await post(`vendor/services/${first}`, { ...FULL, rate: 1300 }).expect(204);
    expect((await get(`site/vendors/${shop}`, null).expect(200)).body.services[0].rate).toBe(1300);
    // Nobody else's: not to read, change, or take away.
    expect((await list(other)).total).toBe(0);
    for (const path of ['', '/remove', '/restore', '/photo/remove']) expect((await post(`vendor/services/${first}${path}`, path ? {} : FULL, other).expect(404)).body.code).toBe('SERVICE_GONE');
    expect((await send(`vendor/services/${first}/photo`, photo, other).expect(404)).body.code).toBe('SERVICE_GONE');
    expect((await list()).total).toBe(2);
  });

  it('refuses a number in the words, a wrong rate, half a rate, an unknown unit or field', async () => {
    for (const body of [{ name: 'a' }, { name: 'Call 98250 12345' }, { about: 'mail x@y.com' }, { about: 'a'.repeat(301) }, { rate: 0 }, { rate: 1.5 }, { rate: 10_000_000 }, { rate: '45' }, { rate: null }, { unit: null }, { unit: 'BOX' }, { shopId: randomUUID() }]) await post('vendor/services', { ...FULL, ...body }).expect(400);
    for (const role of ['CUSTOMER', 'BROKER', 'BUILDER', 'SUPER_ADMIN', 'STAFF']) {
      const who = await memberWithSessions(db, secret, { role });
      for (const path of ['vendor/services', 'vendor/work']) await get(path, who).expect(403);
      await post('vendor/services', FULL, who).expect(403);
    }
    await get('vendor/services', null).expect(401);
    expect((await list()).total).toBe(0);
  });

  it('never more than 50; what is taken away comes back with "Undo", ten minutes long; then its photo is gone too', async () => {
    const id = await add();
    await send(`vendor/services/${id}/photo`, photo).expect(204);
    const [before] = (await db.query('SELECT photo_id FROM vendor_services WHERE id = $1', [id])).rows;
    await send(`vendor/services/${id}/photo`, photo).expect(204);
    const [{ photo_id }] = (await db.query('SELECT photo_id FROM vendor_services WHERE id = $1', [id])).rows;
    expect([storage.files.has(`listings/${before.photo_id}/big`), storage.files.has(`listings/${photo_id}/big`)]).toEqual([false, true]);
    const kept = storage.files.get(`listings/${photo_id}/big`)?.body as Buffer;
    expect((await sharp(kept).metadata()).exif).toBeUndefined();
    expect((await send(`vendor/services/${id}/photo`, Buffer.from('not a photo')).expect(422)).body.code).toBe('FILE_NOT_PHOTO');

    await post(`vendor/services/${id}/remove`).expect(204);
    expect((await list()).total).toBe(0);
    await post(`vendor/services/${id}/restore`).expect(204);
    expect((await list()).items[0]?.photo).toContain(photo_id);
    await post(`vendor/services/${id}/remove`).expect(204);
    await long('vendor_services', id);
    await post(`vendor/services/${id}/restore`).expect(404);
    await app.get(GoneFilesService).takeOld();
    expect(storage.files.has(`listings/${photo_id}/big`)).toBe(false);

    const { rows } = await db.query('SELECT id FROM vendor_shops WHERE user_id = $1', [vendor.id]);
    await db.query(`INSERT INTO vendor_services (id, shop_id, name) SELECT gen_random_uuid(), $1, 'Thing ' || n FROM generate_series(1, 49) n`, [rows[0].id]);
    const last = await add({ name: 'Last one' });
    expect((await post('vendor/services', FULL).expect(409)).body.code).toBe('SERVICES_FULL');
    await post(`vendor/services/${last}/remove`).expect(204);
    await add();
    expect((await post(`vendor/services/${last}/restore`).expect(409)).body.code).toBe('SERVICES_FULL');
    expect((await get('vendor/services?limit=100').expect(400)).body.code).toBe('PAGE_SIZE_NOT_ALLOWED');
  });

  it('old work: photos and videos with their order, on the page of the shop; not a PDF, not of somebody else', async () => {
    const shop = await open();
    const one = (await send('vendor/work/files?kind=PHOTO', photo).expect(200)).body;
    const two = (await send('vendor/work/files?kind=PHOTO', photo).expect(200)).body;
    const film = (await send('vendor/work/files?kind=VIDEO', makeVideo(42)).expect(200)).body;
    await send('vendor/work/files?kind=PDF', photo).expect(400);
    await post('vendor/work/files/order', { ids: [two.id] }).expect(204);
    expect((await work()).map((f) => f.id)).toEqual([two.id, one.id, film.id]);
    const page = (await get(`site/vendors/${shop}`, null).expect(200)).body;
    expect(page.files.map((f: { id: string }) => f.id)).toEqual([two.id, one.id, film.id]);
    expect((await request(app.getHttpServer()).get(page.files[2].url).expect(200)).headers['content-type']).toBe('video/mp4');

    await post('vendor/work/files/order', { ids: [one.id] }, other).expect(204);
    await post(`vendor/work/files/${one.id}/remove`, {}, other).expect(204);
    await post(`vendor/work/files/${one.id}/restore`, {}, other).expect(404);
    expect((await work()).map((f) => f.id)).toEqual([two.id, one.id, film.id]);

    await post(`vendor/work/files/${two.id}/remove`).expect(204);
    expect((await get(`site/vendors/${shop}`, null).expect(200)).body.files).toHaveLength(2);
    await post(`vendor/work/files/${two.id}/restore`).expect(200);
    expect((await work())[0]?.id).toBe(two.id);
    await post(`vendor/work/files/${two.id}/remove`).expect(204);
    await long('vendor_files', two.id);
    await app.get(GoneFilesService).takeOld();
    expect(storage.files.has(`listings/${two.id}/big`)).toBe(false);
    expect((await post(`vendor/work/files/${two.id}/restore`).expect(404)).body.code).toBe('FILE_GONE');
  });

  it('no more than 30 photos, also when two come at once; no more than 100 files a day', async () => {
    await open();
    const { rows } = await db.query('SELECT id FROM vendor_shops WHERE user_id = $1', [vendor.id]);
    const fill = (n: number, gone: boolean) => db.query(`INSERT INTO vendor_files (id, shop_id, kind, position, bytes, deleted_at) SELECT gen_random_uuid(), $1, 'PHOTO', n, 5, ${gone ? 'now()' : 'NULL'} FROM generate_series(1, $2::int) n`, [rows[0].id, n]);
    await fill(29, false);
    const both = await Promise.all([1, 2].map(() => send('vendor/work/files?kind=PHOTO', photo)));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    await db.query('UPDATE vendor_files SET deleted_at = now() WHERE shop_id = $1', [rows[0].id]);
    await fill(70, true);
    expect((await send('vendor/work/files?kind=PHOTO', photo).expect(429)).body.code).toBe('FILES_TOO_MANY');
  });

  it('a demo writes too, an ended one does not; two accounts of one vendor become one list', async () => {
    const demo = await memberWithSessions(db, secret, { role: 'VENDOR', status: 'DEMO' });
    await add({}, demo);
    await db.query(`UPDATE users SET status = 'DEMO_EXPIRED' WHERE id = $1`, [demo.id]);
    expect((await post('vendor/services', FULL, demo)).status).toBe(403);
    await open();
    await add({ name: 'Mine' });
    await open(other);
    await add({ name: 'Of the other account' }, other);
    await send('vendor/work/files?kind=PHOTO', photo, other).expect(200);
    const admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    await post(`admin/members/${vendor.id}/merge`, { otherId: other.id, reason: 'Same person with two accounts' }, admin).expect((r) => expect(r.status).toBeLessThan(300));
    expect((await list()).items.map((s) => s.name)).toEqual(['Mine', 'Of the other account']);
    expect(await work()).toHaveLength(1);
  });
});
