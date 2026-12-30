import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { Brand } from '@aangan/validation';
import pg from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { BrandService, OWN_BRAND } from '../src/brand/brand.service.js';
import { readyPhoto } from '../src/files/photo.js';
import { DatabaseService } from '../src/database/database.service.js';
import { MessagingService } from '../src/messaging/messaging.service.js';
import type { EmailAdapter, EmailMessage } from '../src/messaging/messaging.types.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const NAME = { en: 'Griha', hi: 'गृह', gu: 'ગૃહ' };
const REASON = 'Our new name';

// Name, logo, colour ... for everybody (P1 Master Control "Branding"; Phase 10.12).
describe('Branding (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let member: Person;
  let square: Buffer;
  const storage = new FakeStorage();
  const get = (path: string, who: Person | null = null) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const send = (kind: string, body: Buffer, who = admin) => request(app.getHttpServer()).post(`/api/v1/admin/brand/pictures/${kind}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(body);
  const publish = (brand: Partial<Brand>, who = admin) => post('admin/brand', who, { brand: { ...OWN_BRAND, ...brand }, reason: REASON });
  const seen = async () => (await get('site/brand').expect(200)).body;
  const versions = async () => (await get('admin/brand/versions', admin).expect(200)).body as { total: number; items: { id: string; changed: string[]; reason: string; brand: Brand; pictures: Record<string, string | null> }[] };
  const old = (who: Person) => db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '1 hour' WHERE user_id = $1`, [who.id]);
  /** Append-only for the app; the test clears it as the owner of the database. */
  const clear = async () => {
    await db.query('DELETE FROM brand_versions');
    await db.query('DELETE FROM brand_pictures');
    await db.query(`UPDATE users SET full_name = 'Aangan' WHERE is_house`);
    app.get(BrandService).forget();
  };

  beforeAll(async () => {
    const endpoint = await storage.start();
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: endpoint, S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'x' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    member = await memberWithSessions(db, secret, { role: 'BROKER' });
    square = await sharp({ create: { width: 700, height: 700, channels: 4, background: '#5b2a86' } }).png().withExif({ IFD0: { Copyright: 'secret place' } }).toBuffer();
  });
  beforeEach(clear);
  afterAll(async () => {
    await clear();
    await app.close();
    await db.end();
    await storage.stop();
  });

  it('only Super Admin, with the authenticator code; the database keeps to it, and a version can never be changed', async () => {
    const staff = await staffWith(db, secret, ['content.help', 'tickets.lead']);
    for (const who of [member, staff]) {
      await get('admin/brand', who).expect(403);
      await get('admin/brand/versions', who).expect(403);
      await publish({ name: NAME }, who).expect(403);
      await send('icon', square, who).expect(403);
      await post(`admin/brand/versions/${randomUUID()}/back`, who, { reason: REASON }).expect(403);
    }
    await old(admin);
    expect((await publish({ name: NAME }).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    expect((await post(`admin/brand/versions/${randomUUID()}/back`, admin, { reason: REASON }).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    await db.query('UPDATE sessions SET two_factor_verified_at = now() WHERE user_id = $1', [admin.id]);
    const base = app.get(DatabaseService);
    for (const who of [{ kind: 'member', userId: member.id, role: 'BROKER' }, { kind: 'member', userId: staff.id, role: 'STAFF' }, { kind: 'system', reason: 'test' }] as const) {
      await expect(base.run(who, (tx) => tx.brandVersion.create({ data: { data: {}, reason: 'x' } }))).rejects.toThrow();
    }
    await publish({ name: NAME }).expect(204);
    expect(await base.run({ kind: 'member', userId: member.id, role: 'BROKER' }, (tx) => tx.brandVersion.count())).toBe(0);
    const { items } = await versions();
    const by = { kind: 'member', userId: admin.id, role: 'SUPER_ADMIN' } as const;
    await expect(base.run(by, (tx) => tx.brandVersion.update({ where: { id: items[0]!.id }, data: { reason: 'other' } }))).rejects.toThrow();
    await expect(base.run(by, (tx) => tx.brandVersion.delete({ where: { id: items[0]!.id } }))).rejects.toThrow();
  });

  it('nothing published = Aangan as it came; published = website, emails and the account of Aangan have it, with one line in the change log', async () => {
    expect(await seen()).toMatchObject({ version: null, name: null, color: null, logo: false, icon: false });
    await get('site/brand/icon-192').expect(404);
    const mails: EmailMessage[] = [];
    (app.get(MessagingService).emailAdapters() as EmailAdapter[]).push({ id: 'smtp', send: async (m) => void mails.push(m), checkKeys: async () => 'ok' });
    const brand = { name: NAME, tagline: { en: 'Homes of Junagadh', hi: 'जूनागढ़ के घर', gu: 'જૂનાગઢના ઘર' }, color: '#5b2a86', email: 'help@griha.example', social: { ...OWN_BRAND.social, instagram: 'https://www.instagram.com/griha' } };
    await publish(brand).expect(204);
    // Two taps: the same again is no new version.
    await publish(brand).expect(204);
    const { version, ...all } = await seen();
    expect(version).toEqual(expect.any(String));
    expect(all).toEqual({ ...OWN_BRAND, ...brand, logo: false, logoDark: false, icon: false, favicon: false });
    await app.get(MessagingService).sendEmailOtp('a@example.com', '123456', 'en');
    expect(mails[0]).toMatchObject({ fromName: 'Griha', subject: 'Griha login code: 123456' });
    expect(mails[0]!.html).toContain('help@griha.example');
    expect((await db.query('SELECT full_name AS name FROM users WHERE is_house')).rows.every((r) => r.name === 'Griha')).toBe(true);
    const { total, items } = await versions();
    expect([total, items[0]!.changed, items[0]!.reason]).toEqual([1, ['name', 'tagline', 'color', 'email', 'social'], REASON]);
    const log = (await get('admin/audit?limit=100', admin).expect(200)).body.items.find((l: { action: string }) => l.action === 'brand.publish');
    expect(log).toMatchObject({ reason: REASON, facts: [...['name', 'tagline', 'color', 'email', 'social'].map((to) => ({ what: 'brand', to })), { what: 'brandName', from: 'Aangan', to: 'Griha' }] });
  });

  it('pictures: checked, made small, without hidden data; every size of the app icon; a new version is seen at once', async () => {
    const logo = await sharp({ create: { width: 900, height: 500, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: await sharp({ create: { width: 600, height: 150, channels: 4, background: '#123456' } }).png().toBuffer() }])
      .png()
      .toBuffer();
    const [icon, mark] = [(await send('icon', square).expect(201)).body, (await send('logo', logo).expect(201)).body];
    // Sent is not published.
    expect(await seen()).toMatchObject({ icon: false, logo: false });
    await get(icon.link.replace('/api/v1/', '')).expect(200).expect('Content-Type', 'image/png');
    await publish({ icon: icon.id, logo: mark.id }).expect(204);
    const { version, ...now } = await seen();
    expect(now).toMatchObject({ icon: true, logo: true, logoDark: false });
    expect(JSON.stringify(now)).not.toContain(icon.id);
    for (const [file, side] of [['icon-192', 192], ['icon-512', 512], ['maskable-512', 512], ['icon-180', 180], ['favicon', 48]] as const) {
      const res = await get(`site/brand/${file}?v=${version}`).buffer(true).expect(200).expect('Cache-Control', 'public, max-age=31536000, immutable');
      const about = await sharp(res.body).metadata();
      expect([about.format, about.width, about.height, about.exif], file).toEqual(['png', side, side, undefined]);
    }
    // The empty edge is gone. No logo for Dark: the website puts this one on a light plate.
    await get('site/brand/logo-dark').expect(404);
    expect(await sharp((await get('site/brand/logo').buffer(true).expect(200).expect('Cache-Control', 'no-cache')).body).metadata()).toMatchObject({ width: 600, height: 150 });
    await get('site/brand/other').expect(400);
    // A page that came just before the next publish still finds its picture; an unknown version finds nothing.
    await publish({ name: NAME }).expect(204);
    await get('site/brand/logo').expect(404);
    await get(`site/brand/logo?v=${version}`).expect(200);
    await get(`site/brand/logo?v=${randomUUID()}`).expect(404);
    await get('site/brand/logo?v=1').expect(400);

    expect((await send('icon', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')).expect(422)).body.code).toBe('FILE_NOT_PHOTO');
    await send('banner', square).expect(400);
    // A picture that was never sent here, or as something else.
    for (const brand of [{ icon: randomUUID() }, { icon: mark.id }]) expect((await publish(brand).expect(400)).body.code).toBe('BRAND_NOT_RIGHT');
  });

  it('new photos carry its sign, never our name; the line of agreements and the words to translate have its name', async () => {
    const brand = app.get(BrandService);
    const photo = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#808080' } }).jpeg().toBuffer();
    const corner = async (mark: true | Buffer) => (await sharp((await readyPhoto(photo, { mark }))!.big).extract({ left: 640, top: 520, width: 250, height: 70 }).stats()).channels.map((c) => c.stdev);
    expect(await brand.mark()).toBe(true);
    await publish({ name: NAME }).expect(204);
    const house = (await brand.mark()) as Buffer;
    // Only the house: our word is not in it, and nothing of a picture.
    expect([house.toString().includes('<image'), house.toString().match(/<path/g)?.length]).toEqual([false, 3]);
    expect(Math.max(...(await corner(house)))).toBeGreaterThan(5);
    await publish({ name: NAME, logo: (await send('logo', square).expect(201)).body.id }).expect(204);
    expect((await brand.mark()).toString()).toContain('data:image/png;base64,');
    expect(Math.max(...(await corner((await brand.mark()) as Buffer)))).toBeGreaterThan(10);
    expect((await get('admin/agreement-rules', admin).expect(200)).body.line.gu).toContain('ગૃહ');
  });

  it('what does not fit is refused by the server too', async () => {
    const wrong: object[] = [
      { name: { en: 'Griha', hi: 'गृह' } },
      { name: { ...NAME, en: '<script>' } },
      { color: '#ffffff' },
      { color: 'red' },
      { email: 'nobody' },
      { social: { ...OWN_BRAND.social, instagram: 'https://evil.example/x' } },
      { social: { ...OWN_BRAND.social, telegram: 'https://t.me/x' } },
      { about: { en: 'x'.repeat(171), hi: 'गृह', gu: 'ગૃહ' } },
      { logo: 'x' },
      { version: '1' },
    ];
    for (const brand of wrong) await publish(brand as Partial<Brand>).expect(400);
    await post('admin/brand', admin, { brand: { ...OWN_BRAND, name: NAME } }).expect(400);
    expect((await versions()).total).toBe(0);
  });

  it('back to an older version, with its pictures; what was sent but never published leaves the storage', async () => {
    const [first, second, never] = [(await send('icon', square).expect(201)).body, (await send('icon', square).expect(201)).body, (await send('logo', square).expect(201)).body];
    await publish({ name: NAME, icon: first.id }).expect(204);
    await publish({ icon: second.id }).expect(204);
    const [, older] = (await versions()).items;
    expect(older!.pictures.icon).toContain(first.id);
    await db.query(`UPDATE brand_pictures SET created_at = now() - interval '2 days'`);
    await post(`admin/brand/versions/${older!.id}/back`, admin, { reason: 'The old one was better' }).expect(204);
    expect(await seen()).toMatchObject({ name: NAME, icon: true });
    const { total, items } = await versions();
    expect([total, items[0]!.reason, items[0]!.changed]).toEqual([3, 'The old one was better', ['name', 'icon']]);
    await post(`admin/brand/versions/${randomUUID()}/back`, admin, { reason: REASON }).expect(404);
    // "Reset to default" is a version like every other one.
    await publish({}).expect(204);
    expect(await seen()).toMatchObject({ name: null, icon: false });
    const kept = [...storage.files.keys()].join();
    expect([kept.includes(first.id), kept.includes(second.id), kept.includes(never.id)]).toEqual([true, true, false]);
  });
});
