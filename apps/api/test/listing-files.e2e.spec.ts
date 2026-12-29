import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Logger, type INestApplication } from '@nestjs/common';
import pg from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { fileLink } from '../src/files/file-links.js';
import { GoneFilesService } from '../src/listings/gone-files.service.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { makeVideo, PLACE } from './make-video.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const FLAT = '01992000-0000-7000-8000-000000000101';
const PDF = (inside = '') => Buffer.from(`%PDF-1.7\n1 0 obj << /Type /Catalog ${inside} >> endobj\ntrailer\n%%EOF\n`);

// Photos, video, PDFs and the pin of a property (Common p3-4, V5-24 "Files"; Phase 3.3).
describe('Files of my property (e2e)', () => {
  const storage = new FakeStorage();
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let owner: Person;
  let other: Person;

  const post = (path: string, who = owner) => request(app.getHttpServer()).post(`/api/v1/my-listings${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID());
  const start = async (who = owner): Promise<string> => (await post('', who).send({ purpose: 'SELL', typeId: FLAT }).expect(200)).body.id;
  const one = async (id: string, who = owner) => (await request(app.getHttpServer()).get(`/api/v1/my-listings/${id}`).set('Cookie', who.cookies[0] ?? '').expect(200)).body;
  const add = (id: string, kind: string, file: Buffer, { who = owner, more = '' } = {}) => post(`/${id}/files?kind=${kind}${more}`, who).set('Content-Type', 'application/octet-stream').send(file);
  const open = (url: string) => request(app.getHttpServer()).get(url).buffer(true).parse((res, done) => {
    const parts: Buffer[] = [];
    res.on('data', (c: Buffer) => parts.push(c));
    res.on('end', () => done(null, Buffer.concat(parts)));
  });
  const photo = (width = 2400, height = 1800) =>
    sharp({ create: { width, height, channels: 3, background: '#7a9a6a' } })
      .withExif({ IFD0: { Make: 'Phone' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '21/1 31/1 20/1' } })
      .jpeg()
      .toBuffer();

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: await storage.start(), S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'test-only' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    [owner, other] = [await memberWithSessions(db, secret, { role: 'CUSTOMER' }), await memberWithSessions(db, secret, { role: 'CUSTOMER' })];
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await db.end();
    await app.close();
    await storage.stop();
  });

  it('a photo is made small, gets the logo, loses the GPS place, and opens only with its link', async () => {
    const id = await start();
    const sent = await photo();
    expect((await sharp(sent).metadata()).exif).toBeDefined();
    const { body } = await add(id, 'PHOTO', sent).expect(200);
    expect(body).toMatchObject({ kind: 'PHOTO', width: 1600, height: 1200, name: null, seconds: null });
    const big = await open(body.url).expect(200).expect('Content-Type', 'image/webp').expect('Cache-Control', /^private, max-age=\d+, immutable$/).expect('CDN-Cache-Control', 'public, max-age=300');
    const seen = await sharp(big.body).metadata();
    expect([seen.width, seen.exif, seen.format]).toEqual([1600, undefined, 'webp']);
    // The logo stands at the bottom right, nothing at the top left.
    const spread = async (left: number, top: number) => (await sharp(await sharp(big.body).extract({ left, top, width: 200, height: 60 }).png().toBuffer()).stats()).channels[0]!.stdev;
    expect(await spread(0, 0)).toBeLessThan(3);
    expect(await spread(1350, 1110)).toBeGreaterThan(20);
    expect((await sharp((await open(body.small).expect(200)).body).metadata()).width).toBe(480);

    await open(body.url.replace(/sig=(.)/, (_: string, first: string) => `sig=${first === '_' ? 'a' : '_'}`)).expect(403);
    await open(body.url.replace('/big', '/small')).expect(403);
    await open(fileLink(secret, body.id, 'big', Date.now() - 3 * 3_600_000)).expect(403);
    await open(fileLink(secret, randomUUID(), 'big')).expect(404);
  });

  it('photos come in order, the first one is the cover; another order; a removed one comes back with "Undo", else it leaves the storage', async () => {
    const id = await start();
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) ids.push((await add(id, 'PHOTO', await photo(300, 200)).expect(200)).body.id);
    const order = async () => (await one(id)).files.map((f: { id: string }) => f.id);
    expect(await order()).toEqual(ids);
    await post(`/${id}/files/order`).send({ ids: [ids[2], ids[0]] }).expect(204);
    expect(await order()).toEqual([ids[2], ids[0], ids[1]]);
    const list = await request(app.getHttpServer()).get('/api/v1/my-listings').set('Cookie', owner.cookies[0] ?? '').expect(200);
    expect(list.body.items.find((l: { id: string }) => l.id === id).cover).toContain(`/files/${ids[2]}/small?`);
    await post(`/${id}/files/${ids[2]}/remove`).expect(204);
    expect(await order()).toEqual([ids[0], ids[1]]);
    const kept = () => [...storage.files.keys()].filter((k) => k.includes(ids[2]!)).length;
    await app.get(GoneFilesService).takeOld();
    expect(kept()).toBe(2);
    await post(`/${id}/files/${ids[2]}/restore`, other).expect(404);
    expect((await post(`/${id}/files/${ids[2]}/restore`).expect(200)).body).toMatchObject({ id: ids[2], kind: 'PHOTO' });
    expect(await order()).toEqual([ids[2], ids[0], ids[1]]);
    await post(`/${id}/files/${ids[2]}/remove`).expect(204);
    await db.query(`UPDATE listing_files SET deleted_at = now() - interval '11 minutes' WHERE id = $1`, [ids[2]]);
    // The storage does not answer: the next time.
    storage.broken = 500;
    await app.get(GoneFilesService).takeOld();
    storage.broken = null;
    expect(kept()).toBe(2);
    await post(`/${id}/files/${ids[2]}/restore`).expect(404, { statusCode: 404, code: 'FILE_GONE' });
    await app.get(GoneFilesService).takeOld();
    expect(kept()).toBe(0);
    expect((await db.query('SELECT in_storage FROM listing_files WHERE id = $1', [ids[2]])).rows[0].in_storage).toBe(false);
  });

  it('a deleted draft comes back with "Undo"; some minutes later its files leave the storage', async () => {
    const id = await start();
    const file = (await add(id, 'PHOTO', await photo(300, 200)).expect(200)).body.id as string;
    const there = () => [...storage.files.keys()].filter((k) => k.includes(file)).length;
    expect(there()).toBe(2);
    await post(`/${id}/remove`).expect(200, { undo: true });
    await post(`/${id}/restore`, other).expect(404);
    await post(`/${id}/restore`).expect(204);
    expect((await one(id)).files.map((f: { id: string }) => f.id)).toEqual([file]);
    await post(`/${id}/remove`).expect(200, { undo: true });
    await db.query(`UPDATE listings SET deleted_at = now() - interval '11 minutes', undo_until = now() - interval '1 minute' WHERE id = $1`, [id]);
    await post(`/${id}/restore`).expect(404);
    await app.get(GoneFilesService).takeOld();
    expect(there()).toBe(0);
    expect((await db.query('SELECT deleted_at FROM listing_files WHERE id = $1', [file])).rows[0].deleted_at).not.toBeNull();
    await post(`/${id}/remove`).expect(404);
  });

  it('a video of 4 minutes at most (or what Super Admin says), without the place where it was made; a part of it can be asked for', async () => {
    const id = await start();
    await add(id, 'VIDEO', makeVideo(243)).expect(422, { statusCode: 422, code: 'VIDEO_TOO_LONG' });
    await add(id, 'VIDEO', makeVideo(243, { pieces: true })).expect(422, { statusCode: 422, code: 'VIDEO_TOO_LONG' });
    await add(id, 'VIDEO', makeVideo(20, { film: false })).expect(422, { statusCode: 422, code: 'FILE_NOT_VIDEO' });
    await add(id, 'VIDEO', await photo(300, 200)).expect(422, { statusCode: 422, code: 'FILE_NOT_VIDEO' });
    const sent = makeVideo(42);
    expect(sent.includes(PLACE)).toBe(true);
    const { body } = await add(id, 'VIDEO', sent).expect(200);
    expect(body).toMatchObject({ kind: 'VIDEO', seconds: 42, bytes: sent.length });
    const got = await open(body.url).expect(200).expect('Content-Type', 'video/mp4').expect('Accept-Ranges', 'bytes');
    expect(got.body.length).toBe(sent.length);
    expect(got.body.includes(PLACE)).toBe(false);
    expect(got.body.includes(Buffer.alloc(5000, 7))).toBe(true);
    const part = await open(body.url).set('Range', 'bytes=0-99').expect(206).expect('Content-Range', `bytes 0-99/${sent.length}`);
    expect(part.body.length).toBe(100);
    await add(id, 'VIDEO', sent).expect(409, { statusCode: 409, code: 'FILES_FULL' });
    const piece = await start();
    expect((await add(piece, 'VIDEO', makeVideo(30, { pieces: true })).expect(200)).body.seconds).toBe(30);
  });

  it('a PDF keeps its name; one that runs something, or is no PDF, is refused', async () => {
    const id = await start();
    const { body } = await add(id, 'PDF', PDF(), { more: `&name=${encodeURIComponent('Dastavej 7-12.pdf')}` }).expect(200);
    expect(body).toMatchObject({ kind: 'PDF', name: 'Dastavej 7-12.pdf' });
    const paper = await open(body.url).expect(200).expect('Content-Type', 'application/pdf').expect('Content-Disposition', /^inline; filename="aangan-/);
    // Never kept on the way (Phase 4.6).
    expect(paper.headers['cdn-cache-control']).toBeUndefined();
    for (const bad of [PDF('/OpenAction << /S /JavaScript >>'), PDF('/OpenAction << /S /J#61vaScript >>'), PDF('/Names << /EmbeddedFiles 3 0 R >>'), Buffer.from('MZ not a pdf')]) {
      await add(id, 'PDF', bad).expect(422, { statusCode: 422, code: 'FILE_NOT_PDF' });
    }
  });

  it('no photo, too big, a picture of another kind: a plain answer and nothing is kept', async () => {
    const id = await start();
    const before = storage.files.size;
    for (const bad of [Buffer.from('hello'), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), Buffer.alloc(0), (await photo()).subarray(0, 900)]) {
      await add(id, 'PHOTO', bad).expect(422, { statusCode: 422, code: 'FILE_NOT_PHOTO' });
    }
    await add(id, 'PDF', Buffer.alloc(10 * 1024 * 1024 + 1, 1)).expect(413, { statusCode: 413, code: 'FILE_TOO_BIG' });
    await add(id, 'EXE', PDF()).expect(400);
    expect(storage.files.size).toBe(before);
    expect((await one(id)).files).toEqual([]);
  });

  it('only the owner, only while it is a draft; at most 15 photos, also when they come together', async () => {
    const id = await start();
    const small = await photo(60, 40);
    await add(id, 'PHOTO', small, { who: other }).expect(404);
    const all = await Promise.all(Array.from({ length: 17 }, () => add(id, 'PHOTO', small)));
    expect(all.filter((r) => r.status === 200)).toHaveLength(15);
    expect(all.filter((r) => r.status === 409).map((r) => r.body.code)).toEqual(['FILES_FULL', 'FILES_FULL']);
    const files = (await one(id)).files as { id: string }[];
    expect(files).toHaveLength(15);
    await post(`/${id}/files/${files[0]!.id}/remove`, other).expect(404);
    await db.query(`UPDATE listings SET city_id = '01992000-0000-7000-8000-000000000301', area_text = 'Zanzarda Road', size = 900, price = 100000, bhk = 2, floor = 1, floors = 3, possession = 'READY' WHERE id = $1`, [id]);
    await post(`/${id}/send`).expect(200);
    await post(`/${id}/files/${files[0]!.id}/remove`).expect(409, { statusCode: 409, code: 'LISTING_SENT' });
    await add(id, 'PDF', PDF()).expect(409, { statusCode: 409, code: 'LISTING_SENT' });

    // A copy starts without photos.
    const copy = (await post(`/${id}/copy`).expect(200)).body.id;
    expect((await one(copy)).files).toEqual([]);
  });

  it('at most 150 files in a day', async () => {
    const who = await memberWithSessions(db, secret, { role: 'CUSTOMER' });
    const id = await start(who);
    await db.query(`INSERT INTO listing_files (id, listing_id, owner_id, kind, position, bytes, deleted_at) SELECT gen_random_uuid(), $1, $2, 'PHOTO', 1, 1, now() FROM generate_series(1, 150)`, [id, who.id]);
    await add(id, 'PHOTO', await photo(60, 40), { who }).expect(429, { statusCode: 429, code: 'FILES_TOO_MANY' });
  });

  it('the pin on the map: only in India, both numbers, and it can be taken away', async () => {
    const id = await start();
    const save = (pin: unknown) => post(`/${id}/save`).send({ pin });
    for (const bad of [{ lat: 21.5 }, { lat: 51.5, lng: 0 }, { lat: 'x', lng: 'y' }, 'here', { lat: 21.5, lng: 70.4, more: 1 }]) await save(bad).expect(400);
    await save({ lat: 21.522212, lng: 70.457945 }).expect(204);
    expect((await one(id)).pin).toEqual({ lat: 21.522212, lng: 70.457945 });
    await save(null).expect(204);
    expect((await one(id)).pin).toBeNull();
  });

  it('the storage does not work: a plain message, nothing half done, everything else goes on', async () => {
    const id = await start();
    const { body } = await add(id, 'PHOTO', await photo(300, 200)).expect(200);
    storage.broken = 500;
    await add(id, 'PHOTO', await photo(300, 200)).expect(503, { statusCode: 503, code: 'FILES_OFF' });
    await open(body.url).expect(503);
    expect((await one(id)).files).toHaveLength(1);
    storage.broken = null;
    await add(id, 'PHOTO', await photo(300, 200)).expect(200);

    const without = await createApp(testConfig());
    await without.init();
    const answer = await request(without.getHttpServer()).post(`/api/v1/my-listings/${id}/files?kind=PHOTO`).set('Cookie', owner.cookies[0] ?? '').set('Content-Type', 'application/octet-stream').send(Buffer.from('x'));
    expect([answer.status, answer.body.code]).toEqual([503, 'FILES_OFF']);
    await without.close();
  });

  // Phase 4.4: what WhatsApp shows of a link to the public page.
  it('the cover as a small JPEG for the preview of a link, only while the property is open', async () => {
    const id = await start();
    await add(id, 'PHOTO', await photo()).expect(200);
    const url = `/api/v1/site/properties/${id}/photo`;
    await open(url).expect(404);
    await db.query(`UPDATE listings SET status = 'LIVE', city_id = (SELECT id FROM list_entries WHERE kind = 'CITY' LIMIT 1), area_text = 'Zanzarda Road', size = 1000, unit = 'SQFT', price = 4500000, bhk = 3, floor = 2, floors = 4, possession = 'READY', sent_at = now(), approved_at = now(), live_until = now() + interval '9 days', confirmed_at = now() WHERE id = $1`, [id]);
    const res = await open(url).expect(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.headers['cache-control']).toBe('public, max-age=300');
    expect(await sharp(res.body as Buffer).metadata()).toMatchObject({ format: 'jpeg', width: 1200, height: 630 });
    expect((res.body as Buffer).length).toBeLessThan(300_000);
    await db.query(`UPDATE listings SET deleted_at = now() WHERE id = $1`, [id]);
    await open(url).expect(404);
  });
});
