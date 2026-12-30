import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { encryptText, timeId } from '../src/common/crypto.js';
import { DatabaseService, type DbActor } from '../src/database/database.service.js';
import { LiveEvents } from '../src/live/live-events.js';
import { NEWS_TEXTS } from '../src/news/news-texts.js';
import { NewsSenderService } from '../src/news/news-sender.service.js';
import { sealTicket } from '../src/tickets/ticket-shapes.js';
import { FakePush } from './fake-push.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const FLAT = '01992000-0000-7000-8000-000000000101';

describe('News: the bell and the phone (V4-11; Phase 10.1, e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let sender: NewsSenderService;
  const city = randomUUID();
  const push = new FakePush();
  const http = () => request(app.getHttpServer());
  const call = (method: 'get' | 'post', path: string, who: Person, body: object = {}, login = 0) => http()[method](`/api/v1/${path}`).set('Cookie', who.cookies[login] ?? '').set('Idempotency-Key', randomUUID()).send(method === 'get' ? undefined : body);
  const member = (role = 'BROKER', more: object = {}) => memberWithSessions(db, secret, { role, ...more });
  const list = async (who: Person, more = '') => (await call('get', `news?locale=en${more}`, who).expect(200)).body as { total: number; items: { id: string; kind: string; title: string; text: string; link: string; read: boolean }[] };
  const unread = async (who: Person) => (await call('get', 'news/numbers', who).expect(200)).body.unread as number;
  const kinds = async (who: Person) => (await list(who)).items.map((n) => n.kind);
  const phoneOn = async (who: Person, name: string, locale = 'en', login = 0) => {
    const address = push.phone(name);
    await call('post', 'news/device', who, { ...address, locale }, login).expect(204);
    return address;
  };
  const listing = async (owner: Person, status = 'WAITING') => {
    const id = randomUUID();
    const row: Record<string, unknown> = { id, owner_id: owner.id, purpose: 'SELL', status, type_id: FLAT, city_id: city, area_text: 'Zanzarda Road', size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, sent_at: new Date(), address_encrypted: encryptText(secret, 'listing-address', 'Block 7, Shanti Flats'), confirmed_at: new Date(), updated_at: new Date(), ...(status === 'LIVE' && { approved_at: new Date(), live_until: new Date(Date.now() + 864e5) }) };
    await db.query(`INSERT INTO listings (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
    return id;
  };
  const live = async (owner: Person) => {
    const id = await listing(owner);
    await db.query(`UPDATE listings SET status = 'LIVE', approved_at = now(), live_until = now() + interval '9 days' WHERE id = $1`, [id]);
    return id;
  };
  const ticket = async (who: Person) => (await call('post', 'my-tickets', who, { category: 'LISTING', words: 'My property does not open.' }).expect(201)).body as { id: string; number: number };
  const say = (id: string, more: Record<string, unknown> = {}) => {
    const row: Record<string, unknown> = { id: timeId(), ticket_id: id, side: 'STAFF', words_encrypted: sealTicket(secret, 'Ramesh, call 9825011111'), ...more };
    return db.query(`INSERT INTO ticket_messages (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
  };

  beforeAll(async () => {
    await push.start();
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    sender = app.get(NewsSenderService);
    vi.spyOn(app.get(CaptchaService), 'verify').mockResolvedValue({ human: true, reasons: [] });
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [city, `Newspur ${city.slice(0, 6)}`]);
    // What other tests left waiting.
    await db.query('DELETE FROM news WHERE sent_at IS NULL');
  });
  afterAll(async () => {
    await db.query('DELETE FROM listings WHERE city_id = $1', [city]);
    await db.query('DELETE FROM list_entries WHERE id = $1', [city]);
    await db.end();
    await app.close();
    await push.stop();
  });

  it('support answers: one line in the bell, one message on the phone, in the language of the phone, and no word of the answer in it', async () => {
    const who = await member();
    await phoneOn(who, 'a1', 'gu');
    await vi.waitFor(() => expect(push.texts('a1')).toEqual(['સૂચનાઓ ચાલુ છે']));
    const tell = vi.spyOn(app.get(LiveEvents), 'tell');
    const { id, number } = await ticket(who);
    await say(id);
    // A second word at once is the same news; a note among the team is none.
    await say(id);
    await say(id, { internal: true });
    await sender.sendDue();
    await sender.sendDue();
    expect(push.texts('a1')).toEqual(['સૂચનાઓ ચાલુ છે', 'સપોર્ટે જવાબ આપ્યો છે']);
    expect(tell.mock.calls.filter(([to, what]) => to === who.id && what === 'news')).toHaveLength(1);
    expect(JSON.stringify([...push.got])).not.toMatch(/Ramesh|98250/);
    expect(push.headers.at(-1)).toMatchObject({ 'content-encoding': 'aes128gcm', ttl: '86400', authorization: expect.stringMatching(/^vapid t=.+, k=.+/) });
    const all = await list(who);
    expect(all).toMatchObject({ total: 1, items: [{ kind: 'SUPPORT.ANSWER', title: 'Support has answered you', text: `Ticket ${number}. Tap to read the answer.`, link: `/app/my-tickets/${id}`, read: false }] });
    expect(push.got.get('a1')?.[1]).toMatchObject({ id: all.items[0]?.id, link: `/app/my-tickets/${id}` });
    // Solved in the same moment as an answer: only that.
    const other = await member();
    const second = await ticket(other);
    await say(second.id);
    await say(second.id, { event: 'SOLVED', words_encrypted: null });
    expect(await kinds(other)).toEqual(['SUPPORT.SOLVED']);
    // The test tickets of "Switch panel" are made with a past: no news.
    await say(second.id, { created_at: new Date(Date.now() - 864e5) });
    expect((await list(other)).total).toBe(1);
  });

  it('a new enquiry goes to the owner, a decision about a property too; who did it himself hears nothing', async () => {
    const [owner, buyer] = [await member('BROKER'), await member('CUSTOMER')];
    for (const p of [owner, buyer]) await db.query('UPDATE users SET phone_encrypted = $2 WHERE id = $1', [p.id, encryptText(secret, 'phone', `+9198250${p.id.replace(/\D/g, '').padEnd(5, '7').slice(0, 5)}`)]);
    const place = await live(owner);
    expect(await kinds(owner)).toEqual(['LISTING.LIVE']);
    const { body } = await call('post', 'enquiries', buyer, { listingId: place }).expect(200);
    expect((await list(owner)).items[0]).toMatchObject({ kind: 'ENQUIRY.NEW', link: `/app/enquiries/${body.id}` });
    expect((await list(buyer)).total).toBe(0);
    const bad = await listing(owner);
    await db.query(`UPDATE listings SET status = 'REJECTED', reject_reason = 'The price is missing' WHERE id = $1`, [bad]);
    expect((await list(owner)).items[0]).toMatchObject({ kind: 'LISTING.REFUSED', link: `/app/listings/${bad}` });
    const self = await listing(owner);
    await db.query(`BEGIN`);
    await db.query(`SELECT set_config('app.user_id', $1, true)`, [owner.id]);
    await db.query(`UPDATE listings SET status = 'REJECTED', reject_reason = 'The price is missing' WHERE id = $1`, [self]);
    await db.query(`COMMIT`);
    expect((await list(owner)).total).toBe(3);
  });

  it('read one, read all, only unread, pages; the number at the bell follows', async () => {
    const who = await member();
    for (let i = 0; i < 12; i++) await live(who);
    expect(await unread(who)).toBe(12);
    const first = await list(who, '&limit=10');
    expect(first.items).toHaveLength(10);
    await call('post', 'news/read', who, { link: `${first.items[0]!.link}?from=phone` }).expect(204);
    await call('post', 'news/read', who, { link: 'https://example.com' }).expect(400);
    expect(await unread(who)).toBe(11);
    expect((await list(who, '&unread=1')).total).toBe(11);
    // Read in the app before it went out: the phone stays silent.
    await phoneOn(who, 'r1');
    await call('post', 'news/read', who).expect(204);
    await sender.sendDue();
    expect(await unread(who)).toBe(0);
    expect(push.texts('r1').filter((t) => t !== 'Notifications are on')).toEqual([]);
    await call('get', 'news', who).expect(400);
    await call('get', 'news?locale=en&limit=100', who).expect(400);
  });

  it('only his own: not of another member, not for Super Admin, and in the database nothing but "read" can change', async () => {
    const [who, other, admin] = [await member(), await member(), await member('SUPER_ADMIN')];
    await live(who);
    const [line] = (await list(who)).items;
    for (const he of [other, admin]) {
      await call('post', 'news/read', he).expect(204);
      expect((await list(he)).total).toBe(0);
    }
    expect(await unread(who)).toBe(1);
    const base = app.get(DatabaseService);
    const as = (p: Person, role: 'BROKER' | 'SUPER_ADMIN'): DbActor => ({ kind: 'member', userId: p.id, role });
    expect(await base.run(as(admin, 'SUPER_ADMIN'), (tx) => tx.news.count({ where: { userId: who.id } }))).toBe(0);
    await expect(base.run(as(who, 'BROKER'), (tx) => tx.news.updateMany({ where: { id: line!.id }, data: { link: '/app/other' } }))).rejects.toThrow();
    // Nobody can write one, not even the server itself: only the triggers of the database.
    for (const actor of [as(who, 'BROKER'), { kind: 'system', reason: 'test' } as const]) {
      await expect(base.run(actor, (tx) => tx.news.create({ data: { userId: other.id, kind: 'ACCOUNT.X', link: '/app' } }))).rejects.toThrow();
      await expect(base.run(actor, (tx) => tx.$queryRaw`SELECT app_tell(${other.id}::uuid, 'ACCOUNT.X', '/app')::text`)).rejects.toThrow(/permission denied/);
    }
    await http().get('/api/v1/news?locale=en').expect(401);
  });

  it('what he switched off he does not get, neither in the bell nor on the phone; account and agreement cannot be switched off', async () => {
    const who = await member();
    await phoneOn(who, 'c1');
    expect((await call('get', 'news/choices', who).expect(200)).body).toEqual({ off: [] });
    await call('post', 'news/choices', who, { off: ['ACCOUNT'] }).expect(400);
    await call('post', 'news/choices', who, { off: ['AGREEMENT'] }).expect(400);
    // WORK is not for him: it is left out.
    await call('post', 'news/choices', who, { off: ['LISTING', 'WORK'] }).expect(204);
    expect((await call('get', 'news/choices', who).expect(200)).body).toEqual({ off: ['LISTING'] });
    await live(who);
    const { id } = await ticket(who);
    await say(id);
    await sender.sendDue();
    expect(await kinds(who)).toEqual(['SUPPORT.ANSWER']);
    await vi.waitFor(() => expect(push.texts('c1').sort()).toEqual(['Notifications are on', 'Support has answered you']));
    await call('post', 'news/choices', who, { off: [] }).expect(204);
    await live(who);
    expect(await kinds(who)).toEqual(['LISTING.LIVE', 'SUPPORT.ANSWER']);
    await expect(db.query(`INSERT INTO news_choices (user_id, off) VALUES ($1, '{ACCOUNT}')`, [(await member()).id])).rejects.toThrow();
  });

  it('a phone hangs on a login: logged out = silent; the next member of that phone gets his own news there and the one before none', async () => {
    const [first, second] = [await member('BROKER', { sessions: 2 }), await member()];
    const address = await phoneOn(first, 'p1');
    await phoneOn(first, 'p2', 'hi', 1);
    expect((await call('get', 'news/numbers', first).expect(200)).body).toMatchObject({ device: 'en', key: expect.stringMatching(/^B[\w-]{86}$/) });
    await live(first);
    await sender.sendDue();
    expect(push.texts('p1')).toContain('Your property is live');
    await vi.waitFor(() => expect(push.texts('p2')).toEqual(expect.arrayContaining(['सूचनाएं चालू हैं', 'आपकी प्रॉपर्टी लाइव है'])));
    // The same phone again is no new "Notifications are on".
    await call('post', 'news/device', first, { ...address, locale: 'gu' }).expect(204);
    expect((await call('get', 'news/numbers', first).expect(200)).body.device).toBe('gu');

    await call('post', 'news/device', second, { ...address, locale: 'en' }).expect(204);
    expect((await call('get', 'news/numbers', first).expect(200)).body.device).toBeNull();
    const before = push.texts('p1').length;
    await live(first);
    await sender.sendDue();
    expect(push.texts('p1').filter((t) => t === 'Notifications are on')).toHaveLength(2);
    expect(push.texts('p1').length - before).toBeLessThanOrEqual(1);
    expect(push.texts('p2')).toHaveLength(3);

    await call('post', 'auth/logout', first, {}, 1).expect((r) => expect(r.status).toBeLessThan(300));
    await live(first);
    await sender.sendDue();
    expect(push.texts('p2')).toHaveLength(3);
    await call('post', 'news/device/off', second).expect(204);
    expect((await call('get', 'news/numbers', second).expect(200)).body.device).toBeNull();
    await sender.sweep();
    expect((await db.query('SELECT 1 FROM news_devices WHERE user_id = ANY ($1::uuid[])', [[first.id, second.id]])).rowCount).toBe(0);
  });

  it('a browser that is gone is forgotten, one that fails is tried again later and given up after ten times', async () => {
    const [who, other] = [await member(), await member()];
    await phoneOn(who, 'g1');
    await phoneOn(other, 'g2');
    await vi.waitFor(() => expect(push.texts('g2')).toHaveLength(1));
    push.answers.set('g1', 410);
    push.answers.set('g2', 403);
    await live(who);
    await live(other);
    await sender.sendDue();
    const rows = async (p: Person) => (await db.query('SELECT failures FROM news_devices WHERE user_id = $1', [p.id])).rows as { failures: number }[];
    expect(await rows(who)).toEqual([]);
    expect(await rows(other)).toEqual([{ failures: 1 }]);
    push.answers.delete('g2');
    await live(other);
    await sender.sendDue();
    expect(await rows(other)).toEqual([{ failures: 0 }]);
    push.answers.set('g2', 403);
    await db.query('UPDATE news_devices SET failures = 9 WHERE user_id = $1', [other.id]);
    await live(other);
    await sender.sendDue();
    expect(await rows(other)).toEqual([]);
    // The bell has all of it.
    expect((await list(other)).total).toBe(3);
  });

  it('an address that is not a push company is refused; the address stands sealed in the database', async () => {
    const who = await member();
    const good = push.phone('s1');
    for (const endpoint of ['http://169.254.169.254/latest', 'https://example.com/push', 'https://aangan-db/x']) await call('post', 'news/device', who, { ...good, endpoint, locale: 'en' }).expect(400);
    await call('post', 'news/device', who, { ...good, p256dh: 'abc', locale: 'en' }).expect(400);
    await call('post', 'news/device', who, { ...good, locale: 'en' }).expect(204);
    const { rows } = await db.query('SELECT * FROM news_devices WHERE user_id = $1', [who.id]);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toMatch(/localhost|s1"/);
  });

  it('a blocked member hears only about his account and support; a closed account nothing', async () => {
    const who = await member();
    await phoneOn(who, 'b1');
    const { id } = await ticket(who);
    await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [who.id]);
    await live(who);
    await say(id);
    await sender.sendDue();
    await vi.waitFor(() => expect(push.texts('b1').sort()).toEqual(['Notifications are on', 'Support has answered you']));
    const gone = await member('BROKER', { status: 'CLOSED' });
    await live(gone);
    expect((await db.query('SELECT 1 FROM news WHERE user_id = $1', [gone.id])).rowCount).toBe(0);
  });

  it('every kind the database can write has its words, and two servers never send the same news twice', async () => {
    const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE prosrc LIKE '%app_tell(%'`);
    const written = new Set(rows.flatMap((r: { prosrc: string }) => r.prosrc.match(/'[A-Z]+\.[A-Z_]+'/g) ?? []).map((k) => k.slice(1, -1)));
    expect([...written].sort()).toEqual(Object.keys(NEWS_TEXTS).sort());
    const who = await member();
    await phoneOn(who, 't1');
    for (let i = 0; i < 5; i++) await live(who);
    const sent = await Promise.all([sender.sendDue(), sender.sendDue(), sender.sendDue()]);
    expect(sent.reduce((a, b) => a + b, 0)).toBe(5);
    await vi.waitFor(() => expect(push.texts('t1')).toHaveLength(6));
  });
});
