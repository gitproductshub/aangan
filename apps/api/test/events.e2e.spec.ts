import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { DatabaseService } from '../src/database/database.service.js';
import { FeaturesService } from '../src/features/features.service.js';
import { GoneFilesService } from '../src/listings/gone-files.service.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const DAY = 86_400_000;
const day = (n: number) => new Date(Date.now() + n * DAY).toISOString();
const three = (text: string) => ({ en: text, hi: `${text} हि`, gu: `${text} ગુ` });

// Offers, expos and seminars on the website (P1 "Event aur expo management", "seminar events"; Phase 10.13).
describe('Events of the website (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let admin: Person;
  let city: string;
  let picture: Buffer;
  const storage = new FakeStorage();
  const get = (path: string, who?: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const photo = (id: string, who = admin, body = picture) => request(app.getHttpServer()).post(`/api/v1/admin/events/${id}/photo`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(body);
  const EVENT = { kind: 'EXPO', title: three('Property expo'), about: three('Builders of the city under one roof.'), by: 'Junagadh Builders', cityId: null, place: 'Town hall', startsAt: day(3), endsAt: day(5), link: null };
  const add = async (body: object = {}): Promise<string> => (await post('admin/events', admin, { ...EVENT, ...body }).expect(201)).body.id;
  const up = async (body: object = {}) => {
    const id = await add(body);
    await post(`admin/events/${id}/on`, admin).expect(204);
    return id;
  };
  const seen = async (query = '') => ((await get(`site/events${query}`).expect(200)).body.items as { id: string }[]).map((e) => e.id);

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: await storage.start(), S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'x' });
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, config.hashSecret, { role: 'SUPER_ADMIN' });
    city = randomUUID();
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, `Mela ${city.slice(0, 6)}`]);
    picture = await sharp({ create: { width: 1600, height: 900, channels: 3, background: '#a53' } }).jpeg().toBuffer();
  });
  beforeEach(async () => {
    await db.query('DELETE FROM site_events');
  });
  afterAll(async () => {
    await db.query('DELETE FROM site_events');
    await db.end();
    await app.close();
    await storage.stop();
  });

  it('stands on the website from "on" to its last moment, the next one first; a link still opens for 30 days', async () => {
    const [later, soon] = [await up({ kind: 'SEMINAR', startsAt: day(9), endsAt: day(9.1) }), await up({ kind: 'OFFER', startsAt: day(-1), endsAt: day(1), cityId: city })];
    const off = await add({ startsAt: day(2), endsAt: day(4) });
    expect(await seen()).toEqual([soon, later]);
    expect(await seen('?kind=SEMINAR')).toEqual([later]);
    const { body } = await get('site/events');
    expect(body.items[0]).toEqual({ id: soon, kind: 'OFFER', title: three('Property expo'), by: 'Junagadh Builders', city: { en: `Mela ${city.slice(0, 6)}`, hi: null, gu: null }, place: 'Town hall', startsAt: expect.any(String), endsAt: expect.any(String), photo: null });
    expect((await get(`site/events/${soon}`).expect(200)).body).toMatchObject({ about: EVENT.about, link: null });
    expect((await get(`site/events/${off}`).expect(404)).body.code).toBe('EVENT_GONE');
    expect((await get('site/home').expect(200)).body.events.map((e: { id: string }) => e.id)).toEqual([soon, later]);
    expect((await get('site/pages').expect(200)).body.filter((p: { of: string }) => p.of === 'events').map((p: { id: string }) => p.id).sort()).toEqual([soon, later].sort());
    await db.query(`UPDATE site_events SET starts_at = now() - interval '3 days', ends_at = now() - interval '1 minute' WHERE id = $1`, [soon]);
    expect(await seen()).toEqual([later]);
    await get(`site/events/${soon}`).expect(200);
    await db.query(`UPDATE site_events SET starts_at = now() - interval '40 days', ends_at = now() - interval '31 days' WHERE id = $1`, [soon]);
    await get(`site/events/${soon}`).expect(404);
    const tab = async (name: string) => ((await get(`admin/events?tab=${name}`, admin).expect(200)).body.items as { id: string }[]).map((e) => e.id);
    expect([await tab('next'), await tab('over')]).toEqual([[off, later], [soon]]);
    expect((await get('admin/events/numbers', admin).expect(200)).body).toEqual({ next: 2, over: 1 });
  });

  it('page after page, in the order of the days, also back; the start page shows three', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 23; i++) ids.push(await up({ startsAt: day(30 - i), endsAt: day(40) }));
    const order = [...ids].reverse();
    const first = (await get('site/events').expect(200)).body;
    expect([first.items.map((e: { id: string }) => e.id), first.total, first.nextCursor]).toEqual([order.slice(0, 20), 23, order[19]]);
    const second = (await get(`site/events?cursor=${first.nextCursor}`).expect(200)).body;
    expect([second.items.map((e: { id: string }) => e.id), second.nextCursor]).toEqual([order.slice(20), null]);
    expect((await get(`site/events?cursor=${order[20]}&back=1`).expect(200)).body.items.map((e: { id: string }) => e.id)).toEqual(order.slice(0, 20));
    await get('site/events?limit=50').expect(400);
    expect((await get('site/home').expect(200)).body.events).toHaveLength(3);
  });

  it('a photo without what was in the file, also for a link that is sent around; a new one takes the place of the old', async () => {
    const id = await up();
    await photo(id, admin, Buffer.from('not a picture')).expect(422);
    await photo(id).expect(204);
    const { photo: links } = (await get(`site/events/${id}`).expect(200)).body;
    expect(Object.keys(links)).toEqual(['big', 'small']);
    const [before] = (await db.query('SELECT photo_id FROM site_events WHERE id = $1', [id])).rows;
    expect((await get(`site/events/${id}/photo`).expect(200)).headers['content-type']).toBe('image/jpeg');
    await photo(id).expect(204);
    expect((await db.query('SELECT photo_id FROM site_events WHERE id = $1', [id])).rows[0].photo_id).not.toBe(before.photo_id);
    expect([...storage.files.keys()].some((k) => k.includes(before.photo_id))).toBe(false);
  });

  it('refuses a wrong time, a wrong link, a city that is not in the list, an empty language and unknown fields', async () => {
    for (const body of [{ endsAt: EVENT.startsAt }, { startsAt: 'tomorrow' }, { endsAt: day(900) }, { link: 'javascript:alert(1)' }, { kind: 'PARTY' }, { title: { ...three('a b'), gu: '' } }, { about: { en: 'Only English' } }, { by: 'x'.repeat(41) }, { shown: true }]) await post('admin/events', admin, { ...EVENT, ...body }).expect(400);
    await post('admin/events', admin, { ...EVENT, cityId: randomUUID() }).expect(404);
    expect((await get('admin/events/numbers', admin)).body).toEqual({ next: 0, over: 0 });
  });

  it('removing has Undo for ten minutes, then the photo leaves the storage; each step stands in the change log', async () => {
    const id = await up();
    await photo(id).expect(204);
    await post(`admin/events/${id}`, admin, { ...EVENT, title: three('Big expo') }).expect(204);
    await post(`admin/events/${id}/remove`, admin).expect(204);
    expect(await seen()).toEqual([]);
    await post(`admin/events/${id}/restore`, admin).expect(204);
    expect(await seen()).toEqual([id]);
    await post(`admin/events/${id}/remove`, admin).expect(204);
    await db.query(`UPDATE site_events SET deleted_at = now() - interval '11 minutes' WHERE id = $1`, [id]);
    const [{ photo_id: file }] = (await db.query('SELECT photo_id FROM site_events WHERE id = $1', [id])).rows;
    await app.get(GoneFilesService).takeOld();
    expect([...storage.files.keys()].some((k) => k.includes(file))).toBe(false);
    await post(`admin/events/${id}/restore`, admin).expect(404);
    const { rows } = await db.query(`SELECT action, details FROM audit_logs WHERE entity_id = $1 ORDER BY created_at, id`, [id]);
    expect(rows.map((r) => r.action)).toEqual(['event.add', 'event.on', 'event.photo', 'event.change', 'event.remove', 'event.restore', 'event.remove']);
    const log = (await get('admin/audit?limit=100', admin).expect(200)).body.items as { action: string; facts: unknown }[];
    expect(log.find((l) => l.action === 'event.change')?.facts).toEqual([{ what: 'event', role: null, from: 'Property expo', to: 'Big expo' }]);
  });

  it('only Super Admin; the database says the same: a visitor and a member see what is on, and write nothing', async () => {
    const [id, off] = [await up(), await add()];
    await get('admin/events').expect(401);
    const database = app.get(DatabaseService);
    for (const role of ['STAFF', 'BROKER', 'CUSTOMER']) {
      const who = await memberWithSessions(db, testConfig().hashSecret, { role });
      for (const path of ['admin/events', 'admin/events/numbers']) await get(path, who).expect(403);
      await post('admin/events', who, EVENT).expect(403);
      for (const what of ['', '/on', '/off', '/remove', '/restore', '/photo']) await post(`admin/events/${id}${what}`, who, what ? {} : EVENT).expect(403);
      const actor = { kind: 'member', userId: who.id, role } as Parameters<typeof database.run>[0];
      expect((await database.run(actor, (d) => d.siteEvent.findMany({ select: { id: true } }))).map((e) => e.id)).toEqual([id]);
      expect((await database.run(actor, (d) => d.siteEvent.updateMany({ data: { shown: true } }))).count).toBe(0);
    }
    expect((await database.run({ kind: 'visitor' }, (d) => d.siteEvent.count({ where: { id: off } })))).toBe(0);
  });

  it('switched off by Super Admin: neither the page nor the start page nor Google has it', async () => {
    await up();
    await db.query(`INSERT INTO feature_rules (feature, scope, is_on, look, reason) VALUES ('siteEvents', 'ALL', false, 'HIDDEN', 'Not now')`);
    try {
      await app.get(FeaturesService).refresh();
      await get('site/events').expect(403);
      expect((await get('site/home').expect(200)).body.events).toEqual([]);
      expect((await get('site/pages').expect(200)).body.some((p: { of: string }) => p.of === 'events')).toBe(false);
    } finally {
      await db.query(`DELETE FROM feature_rules WHERE feature = 'siteEvents'`);
      await app.get(FeaturesService).refresh();
    }
  });
});
