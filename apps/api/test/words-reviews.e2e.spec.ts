import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { type INestApplication, RequestMethod } from '@nestjs/common';
import { ModulesContainer } from '@nestjs/core';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BANNED_WORDS } from '@aangan/validation';
import { createApp } from '../src/bootstrap.js';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { encryptText } from '../src/common/crypto.js';
import { DatabaseService, type DbActor } from '../src/database/database.service.js';
import { PUBLIC_WORDS } from '../src/words/public-words.decorator.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const FLAT = '01992000-0000-7000-8000-000000000101';
const INTERIOR = '01992000-0000-7000-8000-000000000203';
const NEED = { purpose: 'SELL', typeId: FLAT, cityId: randomUUID(), areaId: null, min: null, max: 5_000_000, bhk: 3, furnishing: null, tenant: null, possession: null, zone: null, road: false, note: 'Near the Casino' };
const WHY = 'It does not belong on Aangan';

/** Everything a member writes for others to read. A new route of that kind gets `PublicWords()` and stands here. */
const READ_BY_OTHERS = [
  'broker/needs',
  'broker/profile',
  'builder/company',
  'builder/projects/:id/save',
  'enquiries/:id/rating',
  'enquiries/auto-reply',
  'help-listings/:id/save',
  'my-listings/:id/save',
  'requirements',
  'requirements/:id',
  'vendor/services',
  'vendor/services/:id',
  'vendor/shop',
];

// Words that are not allowed, and the own words of customers about a shop (P1; Phase 10.10).
describe('Banned words and reviews (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let vendor: Person;
  let shop: string;
  let n = 0;
  const city = randomUUID();
  const run = city.slice(0, 6);
  const get = (path: string, who: Person | null) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const make = async (role: string, name: string) => {
    const person = await memberWithSessions(db, secret, { role, name });
    await db.query('UPDATE users SET phone_encrypted = $2, city = $3 WHERE id = $1', [person.id, encryptText(secret, 'phone', `+9197261${String(++n).padStart(5, '0')}`), 'Junagadh']);
    return person;
  };
  const words = (list: string[], who = admin) => post('admin/words', who, { words: list, reason: WHY });
  const as = (who: Person, role: 'CUSTOMER' | 'VENDOR' | 'STAFF'): DbActor => ({ kind: 'member', userId: who.id, role });
  const ask = async (name: string) => {
    const who = await make('CUSTOMER', name);
    return { who, id: (await post('enquiries', who, { shopId: shop }).expect(200)).body.id as string };
  };
  const rate = (from: { who: Person; id: string }, text?: string, stars = 5) => post(`enquiries/${from.id}/rating`, from.who, { stars, points: [], ...(text !== undefined && { words: text }) });
  const list = async (state: string) => (await get(`admin/reviews?state=${state}&limit=100`, admin).expect(200)).body.items as { id: string; words: string; stars: number; shop: { name: string }; from: { name: string }; reason: string | null }[];
  const shown = async () => (await get(`site/vendors/${shop}`, null).expect(200)).body.reviews;
  const news = async (who: Person) => (await db.query('SELECT kind, link FROM news WHERE user_id = $1 ORDER BY id DESC', [who.id])).rows as { kind: string; link: string }[];

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    vi.spyOn(app.get(CaptchaService), 'verify').mockResolvedValue({ human: true, reasons: [] });
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, `Shabd ${run}`]);
    admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN', name: 'Owner Words' });
  });
  beforeEach(async () => {
    await db.query('UPDATE sessions SET two_factor_verified_at = now() WHERE user_id = $1', [admin.id]);
    vendor = await make('VENDOR', `Vendor ${randomUUID().slice(0, 8)}`);
    await post('vendor/shop', vendor, { name: `Soni ${run}`, address: `${++n}, Station Road`, opensAt: null, closesAt: null, closedDays: [], categoryIds: [INTERIOR], areaIds: [] }).expect(204);
    shop = (await get('vendor/shop', vendor).expect(200)).body.publicId;
  });
  afterAll(async () => {
    await db.query(`DELETE FROM platform_settings WHERE key = 'words.banned'`);
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = $1', [city]);
    await db.end();
    await app.close();
  });

  it('the routes whose words others read are the reviewed ones', () => {
    const found: string[] = [];
    for (const module of app.get(ModulesContainer).values()) {
      for (const { metatype } of module.controllers.values()) {
        const { prototype } = metatype as unknown as { prototype: Record<string, object> };
        for (const name of Object.getOwnPropertyNames(prototype)) {
          const route = prototype[name]!;
          if (name === 'constructor' || !Reflect.getMetadata(PUBLIC_WORDS, route)) continue;
          expect(Reflect.getMetadata('method', route)).toBe(RequestMethod.POST);
          found.push([Reflect.getMetadata('path', metatype as object), Reflect.getMetadata('path', route)].filter((p) => p && p !== '/').join('/'));
        }
      }
    }
    expect(found.sort()).toEqual([...READ_BY_OTHERS].sort());
  });

  it('only Super Admin has the list, with a reason and the authenticator code; what he adds counts at once, Reset brings back the first one', async () => {
    const staff = await staffWith(db, secret, ['tickets.work', 'content.help']);
    for (const who of [vendor, staff]) {
      await get('admin/words', who).expect(403);
      await get('admin/words/places?word=casino', who).expect(403);
      await words(['x y'], who).expect(403);
      await get('admin/reviews?state=WAITING', who).expect(403);
      await get('admin/reviews/numbers', who).expect(403);
    }
    expect((await get('admin/words', admin).expect(200)).body).toEqual({ words: [...BANNED_WORDS], defaults: [...BANNED_WORDS] });
    await post('admin/words', admin, { words: ['casino'] }).expect(400);
    for (const bad of [['a'.repeat(41)], [''], ['casino', 'casino'], [5], ['UPPER']]) await words(bad as string[]).expect(400);
    await db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '1 hour' WHERE user_id = $1`, [admin.id]);
    expect((await words(['casino'])).body.code).toBe('TWO_FACTOR_REQUIRED');
    await db.query('UPDATE sessions SET two_factor_verified_at = now() WHERE user_id = $1', [admin.id]);

    const service = { name: 'Kitchen work', about: 'Matka king price', price: 100, unit: 'JOB', categoryId: INTERIOR };
    expect((await post('vendor/services', vendor, service)).body.code).not.toBe('WORD_NOT_ALLOWED');
    await words([...BANNED_WORDS, 'matka king']).expect(204);
    const no = await post('vendor/services', vendor, { ...service, about: 'Best MATKA   King here' }).expect(422);
    expect(no.body).toMatchObject({ code: 'WORD_NOT_ALLOWED', word: 'matka king' });
    expect((await post('requirements', await make('CUSTOMER', 'Asked Once'), NEED)).body.code).toBe('WORD_NOT_ALLOWED');
    const log = (await get('admin/audit?limit=20', admin).expect(200)).body.items.find((l: { action: string }) => l.action === 'words.change');
    expect(log.facts).toEqual([{ what: 'wordOn', role: null, from: null, to: 'matka king' }]);
    await words([...BANNED_WORDS]).expect(204);
    expect((await get('admin/words', admin)).body.words).toEqual([...BANNED_WORDS]);
  });

  it('a private note is nobody else\'s business; a word inside another one is no banned word', async () => {
    const broker = await make('BROKER', 'Rasik Broker');
    // The diary is the broker's own.
    const diary = await post('broker/customers', broker, { name: 'Casino Hotel owner', phone: '9826112345' });
    expect(diary.body.code).not.toBe('WORD_NOT_ALLOWED');
    await words(['bet']).expect(204);
    await post('enquiries/auto-reply', vendor, { text: 'Call me for better work' }).expect(204);
    expect((await post('enquiries/auto-reply', vendor, { text: 'I bet you like it' })).body).toMatchObject({ code: 'WORD_NOT_ALLOWED', word: 'bet' });
    await words([...BANNED_WORDS]).expect(204);
  });

  it('a draft that was written before the word came is stopped when it is sent, and Super Admin finds what is up already', async () => {
    const owner = await make('CUSTOMER', 'Meena Words');
    const put = async (status: string, text: string) => {
      const id = randomUUID();
      await db.query(`INSERT INTO listings (id, owner_id, purpose, status, type_id, city_id, area_text, address_encrypted, size, unit, price, bhk, description, sent_at, approved_at, live_until, confirmed_at, updated_at)
        VALUES ($1, $2, 'SELL', $3, $4, $5, 'Zanzarda Road', $6, 1000, 'SQFT', 4500000, 3, $7, now(), now(), now() + interval '50 days', now(), now())`, [id, owner.id, status, FLAT, city, encryptText(secret, 'listing-address', 'A-1'), text]);
      return id;
    };
    const up = await put('LIVE', 'Beside the old Casino, very quiet');
    const other = await put('LIVE', 'Casinowala house, very quiet');
    const draft = await put('DRAFT', 'With a casino in the cellar');
    const found = (await get('admin/words/places?word=casino', admin).expect(200)).body.items as { kind: string; id: string; text: string }[];
    expect(found.find((f) => f.id === up)).toMatchObject({ kind: 'LISTING', memberId: owner.id, text: expect.stringContaining('old Casino') });
    for (const id of [other, draft]) expect(found.some((f) => f.id === id)).toBe(false);
    const sent = await post(`my-listings/${draft}/send`, owner);
    expect(sent.body.code).toBe('WORD_NOT_ALLOWED');
  });

  it('own words about a shop wait for Aangan; then they stand there without a name, from three ratings on', async () => {
    const [a, b, c] = [await ask('Asha Review'), await ask('Bharat Review'), await ask('Chirag Review')];
    for (const bad of ['ab', 'x'.repeat(301), 'Call me on 9826112345', 'see www.example.com now']) await rate(a, bad).expect(400);
    expect((await rate(a, 'He runs a casino')).body.code).toBe('WORD_NOT_ALLOWED');
    await rate(a, 'Clean work and on time.').expect(204);
    await rate(b).expect(204);
    await rate(c, 'He came late.', 2).expect(204);
    expect((await get(`enquiries/${a.id}`, a.who).expect(200)).body.rating).toEqual({ stars: 5, points: [], words: 'Clean work and on time.', state: 'WAITING', reason: null });
    expect((await shown()).words).toEqual([]);
    const waiting = await list('WAITING');
    const [first, second] = [waiting.find((r) => r.words === 'Clean work and on time.')!, waiting.find((r) => r.words === 'He came late.')!];
    expect(first).toMatchObject({ stars: 5, shop: { name: `Soni ${run}` }, from: { name: 'Asha Review' }, reason: null });
    expect((await news(admin))[0]).toMatchObject({ kind: 'WORK.REVIEW', link: '/app/reviews' });
    const before = (await get('admin/reviews/numbers', admin).expect(200)).body;

    // He read other words than the ones that stand there now.
    await rate(a, 'Clean work, on time and cheap.').expect(204);
    await post(`admin/reviews/${first.id}/show`, admin, { words: first.words }).expect(409);
    await post(`admin/reviews/${first.id}/show`, admin, { words: 'Clean work, on time and cheap.' }).expect(204);
    await post(`admin/reviews/${second.id}/refuse`, admin, { words: second.words }).expect(400);
    await post(`admin/reviews/${second.id}/refuse`, admin, { words: second.words, reason: 'Please say what was late' }).expect(204);
    expect((await get('admin/reviews/numbers', admin)).body).toEqual({ WAITING: before.WAITING - 2, SHOWN: before.SHOWN + 1, REFUSED: before.REFUSED + 1 });
    const seen = await shown();
    expect(seen).toMatchObject({ n: 3, stars: 4, words: [{ text: 'Clean work, on time and cheap.' }] });
    for (const hidden of ['Asha', a.who.id, 'He came late']) expect(JSON.stringify(seen)).not.toContain(hidden);
    expect((await get('vendor/shop/stars', vendor).expect(200)).body.words).toHaveLength(1);
    expect((await news(a.who))[0]).toMatchObject({ kind: 'ENQUIRY.REVIEW_SHOWN', link: `/app/enquiries/${a.id}` });
    expect((await news(c.who))[0]!.kind).toBe('ENQUIRY.REVIEW_REFUSED');
    expect((await news(vendor))[0]).toMatchObject({ kind: 'ENQUIRY.REVIEW', link: '/app/ratings' });
    expect((await get(`enquiries/${c.id}`, c.who)).body.rating).toMatchObject({ state: 'REFUSED', reason: 'Please say what was late' });

    // Only the stars again: his words stay as they were decided. Other words wait again and are gone from the page. None = none.
    await rate(a, 'Clean work, on time and cheap.', 4).expect(204);
    expect((await shown()).words).toHaveLength(1);
    await rate(a, 'All is well, thank you.').expect(204);
    expect((await shown()).words).toEqual([]);
    await rate(a).expect(204);
    expect((await get(`enquiries/${a.id}`, a.who)).body.rating).toMatchObject({ words: null, state: null, reason: null });
  });

  it('the database: nobody lets his own words through, and own words are only for a shop', async () => {
    const a = await ask('Dinesh Review');
    await rate(a, 'Very good people.').expect(204);
    const service = app.get(DatabaseService);
    await service.run(as(a.who, 'CUSTOMER'), (tx) => tx.rating.updateMany({ where: { fromId: a.who.id }, data: { wordsState: 'SHOWN' } }));
    expect((await db.query('SELECT words_state FROM ratings WHERE from_id = $1', [a.who.id])).rows[0].words_state).toBe('WAITING');
    await service.run(as(vendor, 'VENDOR'), (tx) => tx.rating.updateMany({ where: { toId: vendor.id }, data: { words: 'I am the best' } }));
    expect((await db.query('SELECT words FROM ratings WHERE from_id = $1', [a.who.id])).rows[0].words).toBe('Very good people.');
    const stranger = await make('CUSTOMER', 'Never Asked');
    await expect(service.run(as(stranger, 'CUSTOMER'), (tx) => tx.rating.create({ data: { fromId: stranger.id, toId: vendor.id, stars: 1, points: [], words: 'Never been there' } }))).rejects.toThrow();
  });
});
