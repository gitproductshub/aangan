import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { DatabaseService } from '../src/database/database.service.js';
import { MessagingService } from '../src/messaging/messaging.service.js';
import type { EmailMessage } from '../src/messaging/messaging.types.js';
import { ChangedTexts } from '../src/texts/changed-texts.service.js';
import { CATALOG, emailTexts } from '../src/texts/text-catalog.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
interface Line {
  key: string;
  was: Record<string, string | null>;
  now: Record<string, string | null>;
}
const NONE = { en: null, hi: null, gu: null };

// The words of Aangan in three languages, and the start page of the website (P1 "Master data aur content"; Phase 10.11).
describe('Words of Aangan (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let member: Person;
  const get = (path: string, who: Person | null) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who?.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const write = (area: string, keys: string | string[], words: object, who = admin) => post('admin/texts', who, { area, texts: [{ keys: [keys].flat(), ...NONE, ...words }] });
  const line = async (area: string, key: string) => ((await get(`admin/texts?area=${area}`, admin).expect(200)).body.items as Line[]).find((l) => l.key === key)!;
  const site = async () => (await get('site/texts', null).expect(200)).body as Record<string, Record<string, string>>;
  const lastChange = async () => (await get('admin/audit?limit=100', admin).expect(200)).body.items.find((l: { action: string }) => l.action === 'text.change') as { facts: { what: string; from: string | null; to: string }[] };
  const old = (who: Person) => db.query(`UPDATE sessions SET two_factor_verified_at = now() - interval '1 hour' WHERE user_id = $1`, [who.id]);

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    member = await memberWithSessions(db, secret, { role: 'BROKER' });
  });
  beforeEach(async () => {
    await db.query('DELETE FROM changed_texts');
    for (const area of ['APP', 'NEWS', 'EMAIL'] as const) app.get(ChangedTexts).forget(area);
  });
  afterAll(async () => {
    await db.query(`DELETE FROM changed_texts`);
    await db.query(`DELETE FROM platform_settings WHERE key = 'site.home'`);
    await app.close();
    await db.end();
  });

  it('only Super Admin, with the authenticator code; the database keeps to it too', async () => {
    const staff = await staffWith(db, secret, ['content.help', 'tickets.lead']);
    for (const who of [member, staff]) {
      await get('admin/texts?area=NEWS', who).expect(403);
      await write('APP', 'site.heroTitle', { en: 'Mine' }, who).expect(403);
      await get('admin/site-home', who).expect(403);
      await post('admin/site-home', who, { newest: 0, reason: 'Because I want' }).expect(403);
    }
    await old(admin);
    expect((await write('APP', 'site.heroTitle', { en: 'New' }).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    await db.query('UPDATE sessions SET two_factor_verified_at = now() WHERE user_id = $1', [admin.id]);
    const base = app.get(DatabaseService);
    for (const [who, role] of [[member, 'BROKER'], [staff, 'STAFF']] as const) {
      await expect(base.run({ kind: 'member', userId: who.id, role }, (tx) => tx.changedText.create({ data: { area: 'APP', key: 'site.heroTitle', locale: 'en', text: 'Mine' } }))).rejects.toThrow();
    }
    expect(await site()).toEqual(NO);
  });
  const NO = { en: {}, hi: {}, gu: {} };

  it('words of the website: in every place they stand, each language alone, and ours again', async () => {
    await write('APP', ['site.heroTitle', 'site.how.0.1'], { en: '  Find   your home ', hi: 'अपना घर ढूंढें' }).expect(204);
    expect(await site()).toEqual({ en: { 'site.heroTitle': 'Find your home', 'site.how.0.1': 'Find your home' }, hi: { 'site.heroTitle': 'अपना घर ढूंढें', 'site.how.0.1': 'अपना घर ढूंढें' }, gu: {} });
    expect((await lastChange()).facts).toEqual([{ what: 'text', role: null, from: null, to: 'Find your home' }, { what: 'text', role: null, from: null, to: 'अपना घर ढूंढें' }, { what: 'places', role: null, from: null, to: '2' }]);
    await write('APP', 'site.heroTitle', { en: 'Your home' }).expect(204);
    expect((await site()).en?.['site.heroTitle']).toBe('Your home');
    expect((await lastChange()).facts).toEqual([{ what: 'text', role: null, from: 'Find your home', to: 'Your home' }, { what: 'textOurs', role: null, from: null, to: 'अपना घर ढूंढें' }]);
    await write('APP', ['site.heroTitle', 'site.how.0.1'], {}).expect(204);
    expect(await site()).toEqual(NO);
  });

  it('nothing strange gets in', async () => {
    for (const key of ['', 'site hero', 'site..hero', '../x', 'a'.repeat(121)]) await write('APP', key, { en: 'New' }).expect(400);
    for (const words of [{ en: '' }, { en: '   ' }, { en: 5 }, { en: 'x'.repeat(2001) }]) await write('APP', 'site.heroTitle', words).expect(400);
    await write('SMS', 'site.heroTitle', { en: 'New' }).expect(400);
    await write('APP', [], { en: 'New' }).expect(400);
    // The same places to fill in, in every language.
    expect((await write('APP', 'site.x', { en: '{n} homes', hi: 'घर' }).expect(400)).body.code).toBe('TEXT_NOT_RIGHT');
    expect((await write('NEWS', 'SOME.THING.0', { en: 'New' }).expect(404)).body.code).toBe('NOT_FOUND');
    for (const en of ['Ticket. Tap to read.', 'Ticket {n} of {name}.', `Ticket {n}. ${'very '.repeat(20)}long`]) {
      expect((await write('NEWS', 'SUPPORT.ANSWER.1', { en }).expect(400)).body.code, en).toBe('TEXT_NOT_RIGHT');
    }
    // An email with all three languages in it has one subject.
    await write('EMAIL', 'DEVICE.subject', { hi: 'नया डिवाइस' }).expect(404);
    expect(await line('EMAIL', 'DEVICE.subject')).toMatchObject({ was: { hi: null, gu: null } });
  });

  it('a notification has the new words behind the bell, for old ones too', async () => {
    await db.query(`INSERT INTO news (id, user_id, kind, link, number) VALUES (gen_random_uuid(), $1, 'SUPPORT.ANSWER', '/app/help', 1007)`, [member.id]);
    const read = async (locale: string) => (await get(`news?locale=${locale}`, member).expect(200)).body.items[0];
    const before = await line('NEWS', 'SUPPORT.ANSWER.1');
    expect(before.now).toEqual(before.was);
    await write('NEWS', 'SUPPORT.ANSWER.1', { en: 'Look at ticket {n} now.', hi: before.was.hi }).expect(204);
    expect(await line('NEWS', 'SUPPORT.ANSWER.1')).toEqual({ ...before, now: { ...before.was, en: 'Look at ticket {n} now.' } });
    expect(await read('en')).toMatchObject({ title: 'Support has answered you', text: 'Look at ticket 1007 now.' });
    expect((await read('hi')).text).toContain('1007');
    // The words that are ours anyway leave no line behind.
    expect((await db.query('SELECT locale FROM changed_texts')).rows).toEqual([{ locale: 'en' }]);
    // The list of the switches shows them too.
    const kinds = (await get('admin/news?locale=en', admin).expect(200)).body.kinds as { kind: string; text: string }[];
    expect(kinds.find((k) => k.kind === 'SUPPORT.ANSWER')?.text).toBe('Look at ticket now.');
  });

  it('an email goes out with the new words, and they are never read as code', async () => {
    const sent: EmailMessage[] = [];
    const messaging = app.get(MessagingService);
    Object.assign(messaging, { emailProvider: () => Promise.resolve('smtp'), email: [{ id: 'smtp', send: (m: EmailMessage) => Promise.resolve(void sent.push(m)) }] });
    await write('EMAIL', 'LOGIN.subject', { en: '{code} is your code' }).expect(204);
    await write('EMAIL', 'COMMON.never', { en: 'Tell <b>nobody</b> this code.' }).expect(204);
    await messaging.sendEmailOtp('a@b.co', '123456', 'en');
    expect(sent[0]).toMatchObject({ subject: '123456 is your code' });
    expect(sent[0]!.html).toContain('Tell &lt;b&gt;nobody&lt;/b&gt; this code.');
    expect(sent[0]!.text).toContain('Tell <b>nobody</b> this code.');
    await messaging.sendEmailOtp('a@b.co', '123456', 'hi', 'REGISTER');
    expect(sent[1]!.subject).toContain('नया खाता कोड: 123456');
    expect(emailTexts({ en: { 'LOGIN.nothing': 'x', 'toString.x': 'y' }, hi: {}, gu: {} }).LOGIN.en).not.toHaveProperty('nothing');
  });

  it('every text of the server stands in all its languages', () => {
    for (const area of ['NEWS', 'EMAIL'] as const) {
      expect(CATALOG[area].size).toBeGreaterThan(30);
      for (const [key, was] of CATALOG[area]) expect([was.en, key.endsWith('.subject') || was.hi, key.endsWith('.subject') || was.gu].every(Boolean), key).toBe(true);
    }
  });

  it('the start page: how many of the newest properties stand there', async () => {
    const home = (newest: number, reason = 'Fewer look better') => post('admin/site-home', admin, { newest, reason });
    expect((await get('admin/site-home', admin).expect(200)).body).toEqual({ newest: 6, standard: 6 });
    for (const wrong of [1, 7, 15, -3]) await home(wrong).expect(400);
    await home(0, '').expect(400);
    await home(0).expect(204);
    expect((await get('site/home', null).expect(200)).body.newest).toEqual([]);
    await home(3).expect(204);
    expect((await get('site/home', null).expect(200)).body.newest.length).toBeLessThanOrEqual(3);
    const log = (await get('admin/audit?limit=100', admin).expect(200)).body.items.find((l: { action: string }) => l.action === 'site.home.change');
    expect(log).toMatchObject({ back: true, facts: [{ what: 'homeNewest', from: '0', to: '3' }] });
    await home(6).expect(204);
  });
});
