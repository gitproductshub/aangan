import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { SUPPORT, supportDue } from '@aangan/validation';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { timeId } from '../src/common/crypto.js';
import { DatabaseService, type DbActor } from '../src/database/database.service.js';
import type { AccountRole } from '../src/generated/prisma/client.js';
import { sealTicket } from '../src/tickets/ticket-shapes.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;

describe('Support of a member: "Problem batao" and "Mere tickets" (Phase 9.2, e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let photo: Buffer;
  const storage = new FakeStorage();
  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Person) => http().get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const file = (path: string, who: Person, body: Buffer) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(body);
  const member = (role = 'BROKER', status = 'ACTIVE') => memberWithSessions(db, secret, { role, status });
  const WORDS = 'My property does not open.\nIt stays white.';
  const make = async (who: Person, more: object = {}) => (await post('my-tickets', who, { category: 'LISTING', words: WORDS, ...more }).expect(201)).body as { id: string; number: number; messageId: string; answerBy: string };
  /** Until staff can answer (Phase 9.3). */
  const answer = async (id: string, by: Person, words = 'Please try again now.', status = 'SOLVED') => {
    await db.query(`INSERT INTO ticket_messages (id, ticket_id, from_id, side, words_encrypted) VALUES ($4, $1, $2, 'STAFF', $3)`, [id, by.id, sealTicket(secret, words), timeId()]);
    await db.query(`INSERT INTO ticket_messages (id, ticket_id, from_id, side, internal, words_encrypted) VALUES ($4, $1, $2, 'STAFF', true, $3)`, [id, by.id, sealTicket(secret, 'He calls every day'), timeId(Date.now() + 1)]);
    await db.query(`UPDATE tickets SET status = $2, unread = true, answered_at = now(), waits_since = now() WHERE id = $1`, [id, status]);
  };

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: await storage.start(), S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'test-only' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    photo = await sharp({ create: { width: 900, height: 1600, channels: 3, background: '#aabbcc' } }).png().toBuffer();
  });
  afterAll(async () => {
    await db.end();
    await app.close();
    await storage.stop();
  });

  it('a ticket gets a number, and the app says itself where he was and with what; the words cannot be read in the database', async () => {
    const who = await member();
    const listing = randomUUID();
    const res = await http()
      .post('/api/v1/my-tickets')
      .set('Cookie', who.cookies[0] ?? '')
      .set('Idempotency-Key', randomUUID())
      .set('User-Agent', 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36')
      .send({ category: 'LISTING', words: WORDS, page: `/app/listings/${listing}?q=Ramesh`, errorCode: 'a1b2c3d4e5', appVersion: '2026-12-29.1' })
      .expect(201);
    expect(res.body.number).toBeGreaterThan(1000);
    const { rows } = await db.query('SELECT t.*, m.words_encrypted FROM tickets t JOIN ticket_messages m ON m.ticket_id = t.id WHERE t.id = $1', [res.body.id]);
    expect(rows[0]).toMatchObject({ user_id: who.id, status: 'NEW', priority: 'NORMAL', source: 'APP', screen: '/app/listings/...', listing_id: null, error_code: 'a1b2c3d4e5', device: 'Chrome on Android, phone', app_version: '2026-12-29.1', is_test: false });
    expect(JSON.stringify(rows)).not.toMatch(/white|Ramesh/);
    expect(Math.abs(new Date(res.body.answerBy as string).getTime() - supportDue(rows[0].created_at as Date, SUPPORT.answer.NORMAL).getTime())).toBeLessThan(5000);
    const list = (await get('my-tickets', who).expect(200)).body;
    expect(list).toMatchObject({ total: 1, items: [{ number: res.body.number, category: 'LISTING', status: 'NEW', unread: false, words: WORDS, stars: null }] });
    const one = (await get(`my-tickets/${res.body.id}`, who).expect(200)).body;
    expect(one).toMatchObject({ status: 'NEW', pictures: true, answerBy: res.body.answerBy, list: [{ mine: true, words: WORDS, files: [], event: null }] });
  });

  it('wrong answers are refused, and nobody makes a ticket for somebody else', async () => {
    const who = await member();
    for (const wrong of [{ words: 'abc' }, { words: 'x'.repeat(2001) }, { category: 'BLOCK' }, { errorCode: '<b>' }, { userId: who.id }, { priority: 'URGENT' }]) await post('my-tickets', who, { category: 'OTHER', words: WORDS, ...wrong }).expect(400);
    await http().post('/api/v1/my-tickets').send({ category: 'OTHER', words: WORDS }).expect(401);
    for (const role of ['SUPER_ADMIN', 'STAFF']) await post('my-tickets', await member(role), { category: 'OTHER', words: WORDS }).expect(403);
  });

  it('also while the account waits, is on hold or blocked: just then he needs help', async () => {
    for (const status of ['PENDING', 'DEMO_EXPIRED', 'SUSPENDED', 'BLOCKED']) {
      const who = await member('VENDOR', status);
      const { id } = await make(who, { category: 'DEMO' });
      await get(`my-tickets/${id}`, who).expect(200);
    }
  });

  it('another member finds nothing of it: not the ticket, not its picture, no answer, no stars', async () => {
    const [who, other] = [await member(), await member()];
    const { id, messageId } = await make(who);
    const pic = (await file(`my-tickets/${id}/messages/${messageId}/files?kind=PHOTO`, who, photo).expect(200)).body.id as string;
    await get(`my-tickets/${id}`, other).expect(404);
    await get(`my-tickets/${id}/files/${pic}/big`, other).expect(404);
    await post(`my-tickets/${id}/reply`, other, { words: WORDS }).expect(404);
    await post(`my-tickets/${id}/rate`, other, { stars: 1 }).expect(404);
    await file(`my-tickets/${id}/messages/${messageId}/files?kind=PHOTO`, other, photo).expect(404);
    await post(`my-tickets/${id}/seen`, other).expect(204);
    expect((await get('my-tickets', other).expect(200)).body.total).toBe(0);
  });

  it('a picture is made new, lies encrypted and comes back only through the API; 3 with one message', async () => {
    const who = await member();
    const { id, messageId } = await make(who);
    const at = `my-tickets/${id}/messages/${messageId}/files?kind=PHOTO`;
    await file(at, who, Buffer.from('<script>')).expect(422);
    const pic = (await file(at, who, photo).expect(200)).body.id as string;
    const kept = [...storage.files].filter(([key]) => key.includes(pic));
    expect(kept.length).toBe(2);
    for (const [, { body }] of kept) expect(body.subarray(0, 4).toString()).not.toBe('RIFF');
    const { list } = (await get(`my-tickets/${id}`, who).expect(200)).body;
    expect(list[0].files).toEqual([{ id: pic, kind: 'PHOTO', url: `/api/v1/my-tickets/${id}/files/${pic}/big`, small: `/api/v1/my-tickets/${id}/files/${pic}/small` }]);
    const back = await get(`my-tickets/${id}/files/${pic}/big`, who).expect(200);
    expect(back.headers).toMatchObject({ 'content-type': 'image/webp', 'cache-control': 'private, no-store' });
    await file(at, who, photo).expect(200);
    await file(at, who, photo).expect(200);
    expect((await file(at, who, photo).expect(409)).body.code).toBe('FILES_FULL');
    // Later the message is closed for pictures.
    const late = await make(who);
    await db.query(`UPDATE ticket_messages SET created_at = now() - interval '40 minutes' WHERE id = $1`, [late.messageId]);
    expect((await file(`my-tickets/${late.id}/messages/${late.messageId}/files?kind=PHOTO`, who, photo).expect(409)).body.code).toBe('TICKET_CHANGED');
  });

  it('from a private page of a broker or a developer only the name of the page goes to support, and no picture', async () => {
    for (const [role, page, screen] of [
      ['BROKER', `/app/diary/contacts/${randomUUID()}`, '/app/diary'],
      ['BROKER', `/app/customers/${randomUUID()}`, '/app/customers'],
      ['DEVELOPER', `/app/land/${randomUUID()}`, '/app/land'],
      ['DEVELOPER', `/app/projects/${randomUUID()}/money`, '/app/projects/.../money'],
    ] as const) {
      const who = await member(role);
      const { id, messageId } = await make(who, { page });
      const { rows } = await db.query('SELECT screen FROM tickets WHERE id = $1', [id]);
      expect(rows[0].screen).toBe(screen);
      expect((await get(`my-tickets/${id}`, who).expect(200)).body.pictures).toBe(false);
      expect((await file(`my-tickets/${id}/messages/${messageId}/files?kind=PHOTO`, who, photo).expect(409)).body.code).toBe('TICKET_NO_PICTURE');
    }
  });

  it('the answer of Aangan is shown as new until he saw it; a note of the team never', async () => {
    const [who, staff] = [await member(), await staffWith(db, secret, ['tickets.work'])];
    const { id } = await make(who);
    expect((await get('my-tickets/numbers', who).expect(200)).body).toEqual({ unread: 0 });
    await answer(id, staff, 'Please try again now.', 'WAITING');
    expect((await get('my-tickets/numbers', who).expect(200)).body).toEqual({ unread: 1 });
    const one = await get(`my-tickets/${id}`, who).expect(200);
    expect(one.body).toMatchObject({ status: 'WAITING', unread: true, answerBy: null });
    expect(one.body.list.map((m: { mine: boolean; words: string }) => [m.mine, m.words])).toEqual([[true, WORDS], [false, 'Please try again now.']]);
    expect(one.text).not.toMatch(/every day|Meena|internal|assigned/);
    await post(`my-tickets/${id}/seen`, who).expect(204);
    expect((await get('my-tickets/numbers', who).expect(200)).body).toEqual({ unread: 0 });
  });

  it('writing again opens a solved ticket again with a new clock; stars only once and only when it is solved', async () => {
    const [who, staff] = [await member(), await staffWith(db, secret, ['tickets.work'])];
    const { id } = await make(who);
    expect((await post(`my-tickets/${id}/rate`, who, { stars: 5 }).expect(409)).body.code).toBe('TICKET_CHANGED');
    await answer(id, staff);
    for (const stars of [0, 6, 2.5]) await post(`my-tickets/${id}/rate`, who, { stars }).expect(400);
    await post(`my-tickets/${id}/rate`, who, { stars: 4, words: 'Quick help' }).expect(204);
    expect((await post(`my-tickets/${id}/rate`, who, { stars: 1 }).expect(409)).body.code).toBe('TICKET_CHANGED');
    await post(`my-tickets/${id}/reply`, who, { words: 'It is white again.' }).expect(200);
    const { rows } = await db.query('SELECT status, answered_at, waits_since, stars, due_at > now() AS clock FROM tickets WHERE id = $1', [id]);
    expect(rows[0]).toEqual({ status: 'OPEN', answered_at: null, waits_since: null, stars: 4, clock: true });
    const { list } = (await get(`my-tickets/${id}`, who).expect(200)).body;
    expect(list.map((m: { event: string | null }) => m.event)).toEqual([null, null, 'RATED', 'REOPENED', null]);
  });

  it('so many a day and no more', async () => {
    const who = await member();
    for (let i = 0; i < 10; i++) await make(who);
    expect((await post('my-tickets', who, { category: 'OTHER', words: WORDS }).expect(429)).body.code).toBe('TICKET_DAY_FULL');
  });

  it('the database itself: a member changes nothing of a ticket that is not his to change, reads no note, and test and real stay apart', async () => {
    const database = app.get(DatabaseService);
    const as = (who: { id: string }, role: AccountRole = 'BROKER'): DbActor => ({ kind: 'member', userId: who.id, role });
    const [who, other, staff] = [await member(), await member(), await staffWith(db, secret, ['tickets.work'])];
    const { id } = await make(who);
    await answer(id, staff);
    for (const data of [{ priority: 'URGENT' }, { assignedTo: who.id }, { category: 'LOGIN' }, { status: 'CLOSED' }, { userId: other.id }]) await expect(database.run(as(who), (d) => d.ticket.updateMany({ where: { id }, data }))).rejects.toThrow();
    expect((await database.run(as(other), (d) => d.ticket.updateMany({ where: { id }, data: { unread: false } }))).count).toBe(0);
    expect(await database.run(as(who), (d) => d.ticketMessage.count({ where: { ticketId: id, internal: true } }))).toBe(0);
    expect(await database.run(as(other), (d) => d.ticketMessage.count({ where: { ticketId: id } }))).toBe(0);
    await expect(database.run(as(who), (d) => d.ticketMessage.create({ data: { ticketId: id, fromId: who.id, side: 'STAFF', wordsEncrypted: 'x' } }))).rejects.toThrow();
    await expect(database.run(as(who), (d) => d.ticketMessage.create({ data: { ticketId: id, fromId: who.id, side: 'MEMBER', event: 'SOLVED' } }))).rejects.toThrow();
    await expect(database.run(as(who), (d) => d.ticketMessage.updateMany({ where: { ticketId: id }, data: { wordsEncrypted: 'x' } }))).rejects.toThrow();
    // Staff: only by right (ticket-inbox.e2e.spec.ts has the rest).
    expect(await database.run(as(await staffWith(db, secret, ['members.view']), 'STAFF'), (d) => d.ticket.count({ where: { id } }))).toBe(0);
    const tester = (await db.query(`SELECT id FROM users WHERE is_test AND role = 'BROKER' ORDER BY id LIMIT 1`)).rows[0].id as string;
    const mine = await database.run(as({ id: tester }), (d) => d.ticket.create({ data: { userId: tester, category: 'OTHER', dueAt: new Date() } }));
    expect(mine.isTest).toBe(true);
    const admin = await member('SUPER_ADMIN');
    expect(await database.run(as(admin, 'SUPER_ADMIN'), (d) => d.ticket.count({ where: { id: { in: [id, mine.id] } } }))).toBe(1);
    await db.query('DELETE FROM tickets WHERE id = $1', [mine.id]);
  });

  it('two accounts of one person merged: the ticket goes along with its words; else it never changes hands', async () => {
    const [stays, goes, stranger] = [await member('CUSTOMER'), await member('CUSTOMER'), await member('CUSTOMER')];
    const { id } = await make(goes);
    await expect(db.query('UPDATE tickets SET user_id = $2 WHERE id = $1', [id, stranger.id])).rejects.toThrow('whose ticket it is stays');
    const admin = await member('SUPER_ADMIN');
    await post(`admin/members/${stays.id}/merge`, admin, { otherId: goes.id, reason: 'Same person' }).expect(204);
    expect((await get(`my-tickets/${id}`, stays).expect(200)).body.list).toHaveLength(1);
    await expect(db.query('UPDATE tickets SET user_id = $2 WHERE id = $1', [id, stranger.id])).rejects.toThrow('whose ticket it is stays');
  });

  it('questions with answers: only of the own role, in the own language; one hidden stays hidden', async () => {
    const [customer, broker] = [await member('CUSTOMER'), await member('BROKER')];
    const mine = (await get('help-articles?lang=hi', customer).expect(200)).body as { topic: string; question: string; video: string | null }[];
    expect(mine.length).toBe(13);
    expect(mine.map((a) => a.topic)).not.toContain('PRIVATE');
    expect(mine.every((a) => /[ऀ-ॿ]/.test(a.question) && a.video === null)).toBe(true);
    const his = (await get('help-articles?lang=en', broker).expect(200)).body as { id: string; question: string }[];
    expect(his.map((a) => a.question)).toContain('Who can read my diary, customers and deals?');
    await db.query('UPDATE help_articles SET shown = false WHERE id = $1', [his[0]!.id]);
    expect(((await get('help-articles?lang=en', broker).expect(200)).body as unknown[]).length).toBe(his.length - 1);
    await db.query('UPDATE help_articles SET shown = true WHERE id = $1', [his[0]!.id]);
    await get('help-articles?lang=fr', broker).expect(400);
  });
});
