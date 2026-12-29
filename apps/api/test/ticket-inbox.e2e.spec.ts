import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import { SUPPORT, supportDue } from '@aangan/validation';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { DatabaseService, type DbActor } from '../src/database/database.service.js';
import { LiveEvents } from '../src/live/live-events.js';
import { MessagingService } from '../src/messaging/messaging.service.js';
import type { TicketAnswer } from '../src/messaging/templates.js';
import { TicketCloserService } from '../src/tickets/ticket-closer.service.js';
import { FAKE_STORAGE_KEY, FakeStorage } from './fake-storage.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;

describe('Inbox of support (Phase 9.3, e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let agent: Person;
  let other: Person;
  let lead: Person;
  let photo: Buffer;
  const mails: { to: string; answer: TicketAnswer }[] = [];
  const storage = new FakeStorage();
  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Person) => http().get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const file = (path: string, who: Person, body: Buffer) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).set('Content-Type', 'application/octet-stream').send(body);
  const as = (who: { id: string }): DbActor => ({ kind: 'member', userId: who.id, role: 'STAFF' });
  const service = () => app.get(DatabaseService);
  const phoneOf = () => `9${String(randomInt(0, 1e9)).padStart(9, '0')}`;
  const member = async (role = 'BROKER', name = 'Kiran Joshi') => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = phoneOf();
    await db.query(`UPDATE users SET city = 'Junagadh', phone_hash = $2, phone_encrypted = $3 WHERE id = $1`, [who.id, keyedHash(secret, 'phone', `+91${phone}`), encryptText(secret, 'phone', `+91${phone}`)]);
    return { ...who, phone, email: `t-${who.id}@example.com` };
  };
  const WORDS = 'My property does not open.';
  const make = async (who: Person, more: object = {}) => (await post('my-tickets', who, { category: 'LISTING', words: WORDS, page: '/app/listings', appVersion: '2026-12-29.1', ...more }).expect(201)).body as { id: string; number: number; messageId: string };
  const one = async (id: string, who: Person) => (await get(`tickets/${id}`, who).expect(200)).body;
  const ids = async (query: string, who: Person) => (await get(`tickets?limit=100&${query}`, who).expect(200)).body.items.map((t: { id: string }) => t.id) as string[];

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000', S3_ENDPOINT: await storage.start(), S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY, S3_SECRET_ACCESS_KEY: 'test-only' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    vi.spyOn(app.get(MessagingService), 'sendTicketAnswer').mockImplementation(async (to, answer) => void mails.push({ to, answer }));
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN', name: 'Owner One' });
    agent = await staffWith(db, secret, ['tickets.work'], 'Agent Meena', 'OWN');
    other = await staffWith(db, secret, ['tickets.work'], 'Agent Ravi', 'OWN');
    lead = await staffWith(db, secret, ['tickets.work', 'tickets.lead'], 'Lead Asha', 'OWN');
    photo = await sharp({ create: { width: 900, height: 1600, channels: 3, background: '#aabbcc' } }).png().toBuffer();
  });
  beforeEach(() => void mails.splice(0));
  afterAll(async () => {
    await db.end();
    await app.close();
    await storage.stop();
  });

  it('an agent sees the ones nobody has and his own, never those of another; a Team Lead and Super Admin see all', async () => {
    const who = await member();
    const [free, his] = [await make(who), await make(who)];
    await post(`tickets/${his.id}/assign`, other, { to: other.id }).expect(204);
    expect(await ids('view=FREE', agent)).toContain(free.id);
    expect(await ids('view=ALL', agent)).not.toContain(his.id);
    expect(await ids('view=MINE', other)).toEqual([his.id]);
    for (const path of [`tickets/${his.id}`]) await get(path, agent).expect(404);
    for (const [path, body] of [['answer', { words: WORDS, after: 'OPEN' }], ['note', { words: WORDS }], ['change', { priority: 'URGENT' }], ['assign', { to: agent.id }], ['number', {}]] as const) await post(`tickets/${his.id}/${path}`, agent, body).expect(404);
    for (const boss of [lead, admin]) expect(await ids('view=ALL', boss)).toEqual(expect.arrayContaining([free.id, his.id]));
    expect((await get('tickets/numbers', agent).expect(200)).body.seesAll).toBe(false);
    expect((await get('tickets/numbers', lead).expect(200)).body).toMatchObject({ seesAll: true, mine: 0 });
    // The database says the same, whatever the code asks.
    const seen = (id: string, by: Person) => service().run(as(by), (d) => d.ticket.count({ where: { id } }));
    expect([await seen(his.id, agent), await seen(his.id, other), await seen(free.id, agent), await seen(his.id, lead)]).toEqual([0, 1, 1, 1]);
    const none = await staffWith(db, secret, ['tickets.lead', 'complaints.work', 'members.view']);
    expect(await seen(free.id, none)).toBe(0);
    await get('tickets?view=ALL', none).expect(403);
    await get('tickets?view=ALL', who).expect(403);
  });

  it('one ticket: who, where he was and with what, by itself; phone and email short for staff, in full only by "Show number", which is written down', async () => {
    const who = await member('VENDOR', 'Paresh Vora');
    const { id, number } = await make(who, { errorCode: 'a1b2c3d4e5' });
    const seen = await one(id, agent);
    expect(seen).toMatchObject({ number, status: 'NEW', priority: 'NORMAL', category: 'LISTING', source: 'APP', member: { id: who.id, name: 'Paresh Vora', role: 'VENDOR', city: 'Junagadh' }, screen: '/app/listings', errorCode: 'a1b2c3d4e5', appVersion: '2026-12-29.1', assigned: null, lead: false, listing: null, others: 0, otherList: [], sentTo: null, list: [{ words: WORDS, by: null, internal: false }] });
    expect(seen.phone).toMatch(/^\+91 \d\d••••\d{4}$/);
    expect(seen.email).toMatch(/^t-••••@example\.com$/);
    expect(JSON.stringify(seen)).not.toContain(who.phone);
    const full = `+91 ${who.phone.slice(0, 5)} ${who.phone.slice(5)}`;
    expect(await one(id, admin)).toMatchObject({ phone: full, email: who.email });
    expect((await post(`tickets/${id}/number`, agent).expect(200)).body).toEqual({ phone: full });
    const [log] = (await get('admin/audit?group=members&limit=20', admin).expect(200)).body.items;
    expect(log).toMatchObject({ action: 'member.phone_show', by: { id: agent.id }, on: { id: who.id } });
  });

  it('the answer reaches the member in the app and by email; the ticket belongs to who answered; the note stays with the team', async () => {
    const who = await member();
    const { id, number } = await make(who);
    const tell = vi.spyOn(app.get(LiveEvents), 'tell');
    await post(`tickets/${id}/note`, agent, { words: 'He called yesterday too.' }).expect(200);
    const { messageId } = (await post(`tickets/${id}/answer`, agent, { words: 'Please try <b>again</b> now.', after: 'WAITING' }).expect(200)).body;
    expect(tell).toHaveBeenCalledWith(who.id, 'tickets');
    await vi.waitFor(() => expect(mails).toHaveLength(1));
    expect(mails[0]).toMatchObject({ to: who.email, answer: { number, words: 'Please try <b>again</b> now.', solved: false } });
    expect(mails[0]?.answer.url).toMatch(new RegExp(`/app/my-tickets/${id}$`));
    const pic = (await file(`tickets/${id}/messages/${messageId}/files?kind=PHOTO`, agent, photo).expect(200)).body.id as string;
    await file(`tickets/${id}/messages/${messageId}/files?kind=PHOTO`, lead, photo).expect(409);
    const his = (await get(`my-tickets/${id}`, who).expect(200)).body;
    expect(his).toMatchObject({ status: 'WAITING', unread: true, answerBy: null });
    expect(his.list.map((m: { words: string; mine: boolean }) => [m.mine, m.words])).toEqual([[true, WORDS], [false, 'Please try <b>again</b> now.']]);
    expect(JSON.stringify(his)).not.toMatch(/yesterday|Meena/);
    await get(`my-tickets/${id}/files/${pic}/big`, who).expect(200);
    const seen = await one(id, agent);
    expect(seen).toMatchObject({ assigned: { id: agent.id, name: 'Agent Meena' }, dueAt: null, status: 'WAITING' });
    expect(new Date(seen.closesAt).getTime()).toBeGreaterThan(Date.now() + (SUPPORT.closeDays - 1) * 86_400_000);
    expect(seen.list.map((m: { by: string | null; internal: boolean }) => [m.by, m.internal])).toEqual([[null, false], ['Agent Meena', true], ['Agent Meena', false]]);
    // The member writes back: in work again, and the one who has it is told.
    await post(`my-tickets/${id}/reply`, who, { words: 'Still white.' }).expect(200);
    await vi.waitFor(() => expect(tell).toHaveBeenCalledWith(agent.id, 'tickets'));
    expect(await one(id, agent)).toMatchObject({ status: 'OPEN', closesAt: null });
    // The words of nobody stand in the change log, only that it was done.
    const log = (await get('admin/audit?group=tickets&limit=20', admin).expect(200)).body.items;
    expect(log.slice(0, 2).map((r: { action: string }) => r.action)).toEqual(['ticket.answer', 'ticket.note']);
    expect(log[0].facts).toEqual([{ what: 'ticket', role: null, from: null, to: String(number) }, { what: 'ticketState', role: null, from: null, to: 'WAITING' }]);
    expect(JSON.stringify(log)).not.toMatch(/yesterday|again/);
    tell.mockRestore();
  });

  it('when the email does not go out, the answer still stands', async () => {
    const who = await member();
    const { id } = await make(who);
    vi.spyOn(app.get(MessagingService), 'sendTicketAnswer').mockRejectedValueOnce(new Error('mail down'));
    await post(`tickets/${id}/answer`, agent, { words: 'It works again.', after: 'SOLVED' }).expect(200);
    const his = (await get(`my-tickets/${id}`, who).expect(200)).body;
    expect(his.status).toBe('SOLVED');
    expect(his.list.map((m: { event: string | null }) => m.event)).toEqual([null, null, 'SOLVED']);
    await post(`my-tickets/${id}/rate`, who, { stars: 5 }).expect(204);
    expect(await one(id, agent)).toMatchObject({ stars: 5 });
  });

  it('urgent = the first answer within 2 support hours of his word; late ones are found; kind and state are changed with a trace', async () => {
    const who = await member();
    const { id } = await make(who);
    await post(`tickets/${id}/change`, agent, { priority: 'URGENT', category: 'LOGIN' }).expect(204);
    const seen = await one(id, agent);
    expect(seen).toMatchObject({ priority: 'URGENT', category: 'LOGIN' });
    expect(new Date(seen.dueAt).getTime()).toBe(supportDue(new Date(seen.askedAt), SUPPORT.answer.URGENT).getTime());
    expect(seen.list.slice(1).map((m: { event: string; detail: string; internal: boolean }) => [m.event, m.detail, m.internal])).toEqual([['CATEGORY', 'LOGIN', true], ['PRIORITY', 'URGENT', true]]);
    expect(await ids('view=FREE&urgent=1', agent)).toContain(id);
    expect(await ids('view=FREE&late=1', agent)).not.toContain(id);
    await db.query(`UPDATE tickets SET due_at = now() - interval '1 minute' WHERE id = $1`, [id]);
    expect(await ids('view=FREE&late=1&category=LOGIN', agent)).toContain(id);
    expect(await ids('view=FREE&category=FAKE', agent)).not.toContain(id);
    await post(`tickets/${id}/change`, agent, { status: 'SOLVED' }).expect(204);
    await vi.waitFor(() => expect(mails.at(-1)).toMatchObject({ to: who.email, answer: { words: null, solved: true } }));
    await post(`tickets/${id}/change`, agent, { status: 'OPEN' }).expect(204);
    expect((await get(`my-tickets/${id}`, who).expect(200)).body.list.map((m: { event: string | null }) => m.event)).toEqual([null, 'SOLVED', 'OPENED']);
    for (const wrong of [{ status: 'CLOSED' }, { priority: 'HIGH' }, { stars: 5 }, { dueAt: '2030-01-01' }]) await post(`tickets/${id}/change`, agent, wrong).expect(400);
  });

  it('an agent takes one and gives it back; only a Team Lead or Super Admin gives it to somebody, and only to who works on tickets', async () => {
    const { id } = await make(await member());
    await post(`tickets/${id}/assign`, agent, { to: other.id }).expect(403);
    const answers = await Promise.all([agent, other].map((by) => post(`tickets/${id}/assign`, by, { to: by.id })));
    expect(answers.map((a) => a.status).sort()).toEqual([204, 404]);
    const has = answers[0]?.status === 204 ? agent : other;
    await post(`tickets/${id}/assign`, has, { to: null }).expect(204);
    await post(`tickets/${id}/assign`, lead, { to: other.id }).expect(204);
    await post(`tickets/${id}/assign`, lead, { to: (await staffWith(db, secret, ['members.view'])).id }).expect(409);
    await post(`tickets/${id}/assign`, lead, { to: (await member()).id }).expect(409);
    await post(`tickets/${id}/assign`, admin, { to: agent.id }).expect(204);
    const people = (await get('tickets/people', lead).expect(200)).body;
    expect(people.find((p: { id: string }) => p.id === agent.id)).toMatchObject({ name: 'Agent Meena', waiting: expect.any(Number) });
    expect(JSON.stringify(people)).not.toContain('@');
    const log = (await get('admin/audit?group=tickets&limit=20', admin).expect(200)).body.items;
    expect(log[0]).toMatchObject({ action: 'ticket.assign', facts: [{ what: 'ticket' }, { what: 'ticketPerson', to: 'Agent Meena' }] });
  });

  it('the database: whose ticket it is, its number and its stars never change; what was said is never changed or taken away', async () => {
    const { id } = await make(await member());
    const change = (by: Person, data: object) => service().run(as(by), (d) => d.ticket.updateMany({ where: { id }, data }));
    for (const data of [{ userId: agent.id }, { stars: 5, starsAt: new Date() }, { number: 1 }, { screen: '/x' }, { errorCode: 'x' }, { assignedTo: other.id }]) await expect(change(agent, data)).rejects.toThrow();
    await expect(change(lead, { assignedTo: (await member()).id })).rejects.toThrow();
    const said = (data: object) => service().run(as(agent), (d) => d.ticketMessage.create({ data: { ticketId: id, fromId: agent.id, side: 'STAFF', event: 'X', ...data } }));
    await expect(said({ side: 'MEMBER' })).rejects.toThrow();
    await expect(said({ fromId: other.id })).rejects.toThrow();
    await expect(service().run(as(agent), (d) => d.ticketMessage.updateMany({ where: { ticketId: id }, data: { event: 'X' } }))).rejects.toThrow();
    await expect(service().run(as(agent), (d) => d.ticketMessage.deleteMany({ where: { ticketId: id } }))).rejects.toThrow();
    await expect(service().run(as(agent), (d) => d.ticket.deleteMany({ where: { id } }))).rejects.toThrow();
    await expect(service().run(as(agent), (d) => d.readyReply.updateMany({ data: { shown: false } })).then((r) => r.count)).resolves.toBe(0);
  });

  it('written down by hand: the member is found by his number or email and sees it; somebody without an account needs a name', async () => {
    const who = await member('CUSTOMER', 'Nita Shah');
    expect((await get(`tickets/person?phone=${who.phone}`, agent).expect(200)).body).toEqual({ member: { id: who.id, name: 'Nita Shah', role: 'CUSTOMER', city: 'Junagadh' } });
    expect((await get(`tickets/person?email=${encodeURIComponent(who.email)}`, agent).expect(200)).body.member.id).toBe(who.id);
    expect((await get(`tickets/person?phone=${phoneOf()}`, agent).expect(200)).body).toEqual({ member: null });
    await get('tickets/person', agent).expect(400);
    const body = { source: 'CALL', category: 'DEMO', priority: 'NORMAL', words: 'Asks when the free days start.' };
    const made = (await post('tickets', agent, { ...body, phone: who.phone }).expect(201)).body;
    expect(await one(made.id, agent)).toMatchObject({ source: 'CALL', status: 'OPEN', assigned: { id: agent.id }, member: { id: who.id }, dueAt: null });
    const his = (await get(`my-tickets/${made.id}`, who).expect(200)).body;
    expect(his).toMatchObject({ unread: true, list: [{ event: 'BY_CALL', words: body.words, mine: false }] });
    await post('tickets', agent, { ...body, phone: phoneOf() }).expect(409);
    await post('tickets', agent, body).expect(409);
    await post('tickets', agent, { ...body, source: 'APP', phone: who.phone }).expect(400);
    const phone = phoneOf();
    const stranger = (await post('tickets', agent, { ...body, source: 'WHATSAPP', phone, name: 'Ramesh Bhai' }).expect(201)).body;
    const seen = await one(stranger.id, agent);
    expect(seen).toMatchObject({ member: null, contact: 'Ramesh Bhai', source: 'WHATSAPP' });
    expect(seen.dueAt).not.toBeNull();
    expect(JSON.stringify(seen)).not.toContain(phone);
    // Nothing in the app reaches him: a call, a note, and solved.
    expect((await post(`tickets/${stranger.id}/answer`, agent, { words: WORDS, after: 'SOLVED' }).expect(409)).body.code).toBe('TICKET_NO_ACCOUNT');
    expect((await post(`tickets/${stranger.id}/number`, agent).expect(200)).body.phone).toBe(`+91 ${phone.slice(0, 5)} ${phone.slice(5)}`);
    await post(`tickets/${stranger.id}/change`, agent, { status: 'SOLVED' }).expect(204);
    const { rows } = await db.query('SELECT * FROM tickets WHERE id = $1', [stranger.id]);
    expect(JSON.stringify(rows)).not.toMatch(new RegExp(`${phone}|Ramesh`));
  });

  it('closes by itself 7 days after "Solved" or without a word of the member; he can open it again', async () => {
    const who = await member();
    const [solved, waiting, fresh] = [await make(who), await make(who), await make(who)];
    for (const [id, after] of [[solved.id, 'SOLVED'], [waiting.id, 'WAITING'], [fresh.id, 'SOLVED']] as const) await post(`tickets/${id}/answer`, agent, { words: 'Please look again.', after }).expect(200);
    await db.query(`UPDATE tickets SET waits_since = now() - interval '7 days 1 minute' WHERE id = ANY($1)`, [[solved.id, waiting.id]]);
    await Promise.all([app.get(TicketCloserService).closeDue(), app.get(TicketCloserService).closeDue()]);
    const his = async (id: string) => (await get(`my-tickets/${id}`, who).expect(200)).body;
    for (const { id } of [solved, waiting]) {
      const t = await his(id);
      expect([t.status, t.list.filter((m: { event: string }) => m.event === 'CLOSED').length]).toEqual(['CLOSED', 1]);
      expect(await ids('view=DONE', agent)).toContain(id);
      await post(`tickets/${id}/answer`, agent, { words: WORDS, after: 'OPEN' }).expect(409);
    }
    expect((await his(fresh.id)).status).toBe('SOLVED');
    await post(`my-tickets/${waiting.id}/reply`, who, { words: 'I was away.' }).expect(200);
    expect(await one(waiting.id, agent)).toMatchObject({ status: 'OPEN', assigned: { id: agent.id } });
  });

  it('search: by the number of a ticket, a name, the full phone or the whole email; only what he may see', async () => {
    const who = await member('BUILDER', `Zaverbhai ${randomUUID().slice(0, 8)}`);
    const [free, his, over] = [await make(who), await make(who), await make(who)];
    await post(`tickets/${his.id}/assign`, other, { to: other.id }).expect(204);
    await post(`tickets/${over.id}/change`, agent, { status: 'SOLVED' }).expect(204);
    const found = (q: string, by: Person) => ids(`view=ANY&q=${encodeURIComponent(q)}`, by);
    const name = (await db.query('SELECT full_name FROM users WHERE id = $1', [who.id])).rows[0].full_name as string;
    for (const q of [name, name.slice(3).toUpperCase(), who.phone, `+91 ${who.phone}`, who.email]) expect(await found(q, agent), q).toEqual([over.id, free.id]);
    expect(await found(name, lead)).toEqual([over.id, his.id, free.id]);
    expect([await found(String(free.number), agent), await found(`#${free.number}`, agent), await found(String(his.number), agent)]).toEqual([[free.id], [free.id], []]);
    // Staff see an email shortened: a part of it finds nobody. Super Admin finds by its start.
    const start = who.email.slice(0, 20);
    expect([await found(start, agent), await found(`${start}@`, agent), (await found(start, admin)).length]).toEqual([[], [], 3]);
    expect(await found(who.phone.slice(0, 9), agent)).toEqual([]);
    expect(await ids(`view=FREE&q=${who.phone}`, agent)).toEqual([free.id]);
    // His other tickets stand on the page of one.
    const seen = await one(free.id, agent);
    expect([seen.others, seen.otherList.map((o: { number: number }) => o.number)]).toEqual([1, [over.number]]);
    expect((await one(free.id, lead)).others).toBe(2);
  });

  it('a duplicate goes on in the other ticket: words, pictures and answers in one place, for the member too; nothing gets lost', async () => {
    const who = await member();
    const first = await make(who);
    const pic = (await file(`my-tickets/${first.id}/messages/${first.messageId}/files?kind=PHOTO`, who, photo).expect(200)).body.id as string;
    const second = await make(who, { words: 'Still the same.', category: 'LOGIN' });
    await post(`tickets/${first.id}/change`, agent, { priority: 'URGENT' }).expect(204);
    await post(`tickets/${second.id}/answer`, agent, { words: 'Which phone do you have?', after: 'WAITING' }).expect(200);
    const stranger = await make(await member());
    expect((await post(`tickets/${first.id}/merge`, agent, { number: stranger.number }).expect(409)).body.code).toBe('TICKET_NOT_SAME');
    for (const number of [first.number, 999_999_999]) await post(`tickets/${first.id}/merge`, agent, { number }).expect(409);
    for (const number of ['x', 0, undefined]) await post(`tickets/${first.id}/merge`, agent, { number }).expect(400);
    expect((await post(`tickets/${first.id}/merge`, agent, { number: second.number }).expect(200)).body).toEqual({ id: second.id });
    // He waited for us in the first one, so he does now; urgent stays urgent.
    const seen = await one(second.id, agent);
    expect(seen).toMatchObject({ id: second.id, status: 'OPEN', priority: 'URGENT', others: 0, assigned: { id: agent.id } });
    expect(seen.list.filter((m: { words: string }) => m.words).map((m: { words: string }) => m.words)).toEqual([WORDS, 'Still the same.', 'Which phone do you have?']);
    expect(seen.list.at(-1)).toMatchObject({ event: 'MERGED', detail: String(first.number) });
    expect(await one(first.id, agent)).toEqual(seen);
    for (const q of [first.number, second.number]) expect(await ids(`view=ANY&q=${q}`, agent)).toEqual([second.id]);
    expect(await ids('view=DONE', agent)).not.toContain(first.id);
    // The member: one ticket, also under the old address; his picture opens.
    const his = (await get(`my-tickets/${first.id}`, who).expect(200)).body;
    expect(his).toMatchObject({ id: second.id, number: second.number });
    expect((await get('my-tickets?limit=20', who).expect(200)).body.items.map((t: { id: string }) => t.id)).toEqual([second.id]);
    const url = his.list[0].files[0].url as string;
    expect(url).toContain(pic);
    await get(url.replace('/api/v1/', ''), who).expect(200);
    await get(seen.list[0].files[0].url.replace('/api/v1/', ''), agent).expect(200);
    await post(`my-tickets/${first.id}/reply`, who, { words: 'An old Samsung.' }).expect(200);
    expect((await one(second.id, agent)).list.at(-1)).toMatchObject({ words: 'An old Samsung.' });
    // Whatever is done under the old address is done in the one that goes on.
    await post(`tickets/${first.id}/note`, agent, { words: 'Known problem.' }).expect(200);
    // Who gets the ticket gets what was said in the duplicate too.
    await post(`tickets/${second.id}/assign`, lead, { to: other.id }).expect(204);
    expect((await one(second.id, other)).list.map((m: { words: string | null }) => m.words)).toEqual(expect.arrayContaining([WORDS, 'Known problem.']));
    await get(`tickets/${first.id}`, agent).expect(404);
    // Another one into this: the first goes along.
    const third = await make(who, { words: 'And once more.' });
    await post(`tickets/${second.id}/merge`, lead, { number: third.number }).expect(200);
    expect((await one(first.id, lead)).id).toBe(third.id);
    expect((await one(third.id, lead)).list.filter((m: { words: string }) => m.words)).toHaveLength(6);
    // The database: never two persons together, never apart again, and what stands in a duplicate stays.
    const change = (id: string, data: object) => service().run(as(lead), (d) => d.ticket.updateMany({ where: { id }, data }));
    await expect(change(stranger.id, { mergedIntoId: third.id, status: 'CLOSED' })).rejects.toThrow();
    for (const data of [{ mergedIntoId: null }, { status: 'OPEN' }, { category: 'FAKE' }]) await expect(change(first.id, data)).rejects.toThrow();
    const log = (await get('admin/audit?group=tickets&limit=20', admin).expect(200)).body.items;
    expect(log[0]).toMatchObject({ action: 'ticket.merge', facts: [{ what: 'ticket', from: String(second.number), to: String(third.number) }] });
  });

  it('sent on to Super Admin or the developer: with a word why, only for the team; the ticket stays where it is; looked at and back', async () => {
    const who = await member();
    const { id, number } = await make(who);
    const tell = vi.spyOn(app.get(LiveEvents), 'tell');
    await post(`tickets/${id}/send-on`, agent, { to: 'ADMIN', words: 'He asks for his money back.' }).expect(204);
    await vi.waitFor(() => expect(tell.mock.calls.map(([to]) => to)).toEqual(expect.arrayContaining([admin.id, lead.id])));
    expect(tell.mock.calls.map(([to]) => to)).not.toContain(who.id);
    expect(await one(id, agent)).toMatchObject({ sentTo: 'ADMIN', status: 'OPEN', assigned: { id: agent.id } });
    for (const boss of [lead, admin]) expect(await ids('view=SENT', boss)).toContain(id);
    expect((await get('tickets/numbers', admin).expect(200)).body.sent).toBeGreaterThan(0);
    expect(JSON.stringify((await get(`my-tickets/${id}`, who).expect(200)).body)).not.toMatch(/money back|SENT_ON|ADMIN/);
    await post(`tickets/${id}/send-on`, agent, { to: 'DEVELOPER', words: 'It is a bug after all.' }).expect(204);
    expect((await one(id, admin)).sentTo).toBe('DEVELOPER');
    await post(`tickets/${id}/send-on`, admin, { to: null, words: 'Put right, tell him.' }).expect(204);
    const back = await one(id, agent);
    expect(back).toMatchObject({ sentTo: null, assigned: { id: agent.id } });
    expect(back.list.slice(-3).map((m: { event: string; detail: string | null; internal: boolean }) => [m.event, m.detail, m.internal])).toEqual([['SENT_ON', 'ADMIN', true], ['SENT_ON', 'DEVELOPER', true], ['LOOKED_AT', null, true]]);
    await post(`tickets/${id}/send-on`, admin, { to: null, words: 'Once more.' }).expect(409);
    for (const wrong of [{ to: 'BROKER', words: 'x' }, { to: 'ADMIN' }, { to: 'ADMIN', words: ' ' }]) await post(`tickets/${id}/send-on`, agent, wrong).expect(400);
    // Solved: nobody has to look at it any more.
    await post(`tickets/${id}/send-on`, agent, { to: 'ADMIN', words: 'Again.' }).expect(204);
    await post(`tickets/${id}/answer`, agent, { words: 'It works again.', after: 'SOLVED' }).expect(200);
    expect(await one(id, agent)).toMatchObject({ status: 'SOLVED', sentTo: null });
    await post(`tickets/${id}/send-on`, agent, { to: 'ADMIN', words: 'Again.' }).expect(409);
    const log = (await get('admin/audit?group=tickets&limit=20', admin).expect(200)).body.items;
    expect(log.find((l: { action: string }) => l.action === 'ticket.send_on').facts).toEqual([{ what: 'ticket', role: null, from: null, to: String(number) }, { what: 'ticketSent', role: null, from: null, to: 'ADMIN' }]);
    tell.mockRestore();
  });

  it('the team opens a closed ticket again; only that is possible with it', async () => {
    const who = await member();
    const { id } = await make(who);
    await post(`tickets/${id}/change`, agent, { status: 'SOLVED' }).expect(204);
    await db.query(`UPDATE tickets SET waits_since = now() - interval '8 days' WHERE id = $1`, [id]);
    await app.get(TicketCloserService).closeDue();
    for (const body of [{ priority: 'URGENT' }, { status: 'SOLVED' }]) await post(`tickets/${id}/change`, agent, body).expect(409);
    await post(`tickets/${id}/change`, agent, { status: 'OPEN' }).expect(204);
    expect(await one(id, agent)).toMatchObject({ status: 'OPEN', closesAt: null });
    expect((await get(`my-tickets/${id}`, who).expect(200)).body.list.map((m: { event: string | null }) => m.event)).toEqual([null, 'SOLVED', 'CLOSED', 'OPENED']);
  });

  it('ready replies in 3 languages, for the kind of ticket and for all', async () => {
    const list = (await get('tickets/replies', agent).expect(200)).body as { category: string | null; name: Record<string, string>; words: Record<string, string> }[];
    expect(list.length).toBeGreaterThan(10);
    for (const r of list) for (const l of ['en', 'hi', 'gu']) expect([r.name[l], (r.words[l] ?? '').length > 10]).toEqual([expect.any(String), true]);
    for (const kind of ['LOGIN', 'LISTING', 'PAYMENT', 'DEMO', 'FAKE', null]) expect(list.some((r) => r.category === kind)).toBe(true);
  });

  it('test and real stay apart: a test agent finds only tickets of test members, a real one never one of them', async () => {
    const test = (await db.query(`SELECT id FROM users WHERE is_test AND role = 'BROKER' LIMIT 1`)).rows[0].id as string;
    const testAgent = { id: '01992900-0000-7000-8000-000000000006' };
    const real = (await make(await member())).id;
    const mine = await service().run({ kind: 'member', userId: test, role: 'BROKER' }, async (d) => (await d.ticket.create({ data: { userId: test, category: 'OTHER', dueAt: new Date() } })).id);
    const seen = (by: { id: string }) => service().run(as(by), async (d) => (await d.ticket.findMany({ where: { id: { in: [real, mine] } }, select: { id: true } })).map((t) => t.id));
    expect([await seen(testAgent), await seen(agent), await seen(lead)]).toEqual([[mine], [real], [real]]);
    const people = await service().run(as(testAgent), (d) => d.$queryRaw<{ name: string }[]>`SELECT name FROM app_ticket_people() ORDER BY name`);
    expect(people.map((p) => p.name)).toEqual(['Test Support Agent 1', 'Test Support Agent 2', 'Test Team Lead']);
    await db.query('DELETE FROM tickets WHERE id = $1', [mine]);
  });

  it('a list asks the database the same number of times, however long it is', async () => {
    for (let i = 0; i < 3; i++) await make(await member());
    const count = async (limit: number) => {
      const run = vi.spyOn(service(), 'run');
      const res = await get(`tickets?view=ALL&limit=${limit}`, lead).expect(200);
      const n = run.mock.calls.length;
      run.mockRestore();
      return [res.body.items.length > 0, n];
    };
    expect(await count(10)).toEqual(await count(100));
  });
});
