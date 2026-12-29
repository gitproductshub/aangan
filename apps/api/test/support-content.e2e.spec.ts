import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { StaffRight } from '@aangan/validation';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { DatabaseService, type DbActor } from '../src/database/database.service.js';
import { LiveEvents } from '../src/live/live-events.js';
import { reportStart } from '../src/support-content/support-reports.service.js';
import { TranslationService } from '../src/translation/translation.service.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const HOUR = 3_600_000;
const three = (words: string) => ({ en: words, hi: `${words} हिन्दी`, gu: `${words} ગુજરાતી` });
const ARTICLE = { topic: 'ACCOUNT', roles: ['CUSTOMER', 'VENDOR'], question: three('How do I log out?'), answer: three('Open the menu.\nPress Log out.'), video: null };
const REPLY = { category: 'LISTING', name: three('More photos'), words: three('Please add clear photos.') };
const NOTICE = { roles: ['VENDOR'], words: three('Payments are slow today.'), hours: 6 };

describe('Help and notices, reports of support (Phase 9.10, e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Person) => http().get(`/api/v1/${path}`).set('Cookie', who.cookies[0]!);
  const post = (path: string, who: Person, body: object = {}) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0]!).set('Idempotency-Key', randomUUID()).send(body);
  const as = (who: { id: string }, role: string): DbActor => ({ kind: 'member', userId: who.id, role }) as DbActor;
  const run = <T>(who: DbActor, fn: Parameters<DatabaseService['run']>[1]) => app.get(DatabaseService).run(who, fn) as Promise<T>;
  const staff = (...rights: StaffRight[]) => staffWith(db, secret, rights, `Agent ${randomUUID().slice(0, 5)}`, 'ALL');
  const member = (role: string) => memberWithSessions(db, secret, { role });
  const row = async (table: string, id: string) => (await db.query(`SELECT * FROM ${table} WHERE id = $1`, [id])).rows[0];
  const logged = async (id: string) => (await db.query('SELECT action, details FROM audit_logs WHERE entity_id = $1 ORDER BY id', [id])).rows;
  const notices = async (who: Person) => (await get('auth/session', who).expect(200)).body.notices;
  /** The world of the tests is never the one of the members. */
  const testPerson = async (name: string): Promise<{ id: string }> => (await db.query('SELECT id FROM users WHERE is_test AND full_name = $1', [name])).rows[0];

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
  });
  afterAll(async () => {
    await db.query('UPDATE problem_notices SET ends_at = LEAST(ends_at, now()) WHERE NOT is_test');
    await db.query("DELETE FROM problem_notices WHERE words_en = 'T'");
    // The questions every file starts with stay; what this one wrote goes.
    await db.query("DELETE FROM help_articles WHERE NOT is_test AND id::text NOT LIKE '01992b00-%' OR question_en = 'T'");
    await db.end();
    await app.close();
  });

  it('staff with the right write, change and hide a question; the member sees it in his language, and all of it is in the change log', async () => {
    const [writer, customer, broker] = [await staff('content.help'), await member('CUSTOMER'), await member('BROKER')];
    const { body: made } = await post('help-content/articles', writer, { ...ARTICLE, video: ' https://youtu.be/dQw4w9WgXcQ ' }).expect(201);
    const seen = async (who: Person, lang = 'en') => (await get(`help-articles?lang=${lang}`, who).expect(200)).body.find((a: { id: string }) => a.id === made.id);
    expect(await seen(customer, 'gu')).toEqual({ id: made.id, topic: 'ACCOUNT', question: ARTICLE.question.gu, answer: ARTICLE.answer.gu, video: 'https://youtu.be/dQw4w9WgXcQ' });
    expect(await seen(broker)).toBeUndefined();
    const { body: videos } = await get('help-content/articles?topic=ACCOUNT&video=1&limit=50', writer).expect(200);
    expect(videos.items.find((a: { id: string }) => a.id === made.id)).toMatchObject({ roles: ARTICLE.roles, question: ARTICLE.question, shown: true });
    expect(videos.items.every((a: { video: string | null }) => a.video)).toBe(true);
    await post(`help-content/articles/${made.id}`, writer, { ...ARTICLE, question: three('Where is Log out?') }).expect(204);
    expect(await seen(customer)).toMatchObject({ question: 'Where is Log out?', video: null });
    await post(`help-content/articles/${made.id}/shown`, writer, { shown: false }).expect(204);
    await post(`help-content/articles/${made.id}/shown`, writer, { shown: false }).expect(204);
    expect(await seen(customer)).toBeUndefined();
    await post(`help-content/articles/${made.id}/shown`, writer, { shown: true }).expect(204);
    expect(await logged(made.id)).toEqual([
      { action: 'help.article_add', details: { from: 'How do I log out?', to: 'How do I log out?' } },
      { action: 'help.article_change', details: { from: 'How do I log out?', to: 'Where is Log out?' } },
      { action: 'help.article_hide', details: { from: 'Where is Log out?', to: 'Where is Log out?' } },
      { action: 'help.article_show', details: { from: 'Where is Log out?', to: 'Where is Log out?' } },
    ]);
    await post(`help-content/articles/${randomUUID()}`, writer, ARTICLE).expect(404);
  });

  it('refuses a language that is missing, a text that is too long, no role, and every address that is not a video of YouTube', async () => {
    const writer = await staff('content.help');
    const wrong = [
      { question: { en: 'How?', hi: 'कैसे?' } }, { question: { ...ARTICLE.question, gu: '  ' } }, { answer: three('x'.repeat(1500)) }, { roles: [] }, { roles: ['STAFF'] }, { topic: 'OTHER' }, { question: 'How do I log out?' }, { question: { ...ARTICLE.question, fr: 'Comment' } },
      ...['http://youtu.be/dQw4w9WgXcQ', 'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ', 'https://evil.example/https://youtu.be/dQw4w9WgXcQ', 'javascript:alert(1)', 'https://youtu.be@evil.example/dQw4w9WgXcQ', 'https://www.youtube.com/redirect?q=evil', ''].map((video) => ({ video })),
    ];
    for (const part of wrong) await post('help-content/articles', writer, { ...ARTICLE, ...part }).expect(400);
    for (const part of [{ hours: 5 }, { hours: 1000 }, { roles: [] }, { roles: ['SUPER_ADMIN'] }, { words: three('x'.repeat(160)) }]) await post('help-content/notices', writer, { ...NOTICE, ...part }).expect(400);
    await post('help-content/replies', writer, { ...REPLY, category: 'NOPE' }).expect(400);
  });

  it('a ready reply he writes is there for who answers tickets, until it is hidden', async () => {
    const [writer, agent] = [await staff('content.help'), await staff('tickets.work')];
    const { body: made } = await post('help-content/replies', writer, REPLY).expect(201);
    const there = async () => (await get('tickets/replies', agent).expect(200)).body.find((r: { id: string }) => r.id === made.id);
    expect(await there()).toEqual({ id: made.id, category: 'LISTING', name: REPLY.name, words: REPLY.words });
    await post(`help-content/replies/${made.id}`, writer, { ...REPLY, category: null }).expect(204);
    expect((await there()).category).toBeNull();
    await post(`help-content/replies/${made.id}/shown`, writer, { shown: false }).expect(204);
    expect(await there()).toBeUndefined();
    const { body } = await get('help-content/replies?limit=50', writer).expect(200);
    expect(body.items.find((r: { id: string }) => r.id === made.id)).toMatchObject({ shown: false });
    expect((await logged(made.id)).map((l) => l.action)).toEqual(['help.reply_add', 'help.reply_change', 'help.reply_hide']);
  });

  it('a known problem reaches only its roles, at once, ends by itself or by hand, and never more than three run', async () => {
    const [writer, vendor, customer] = [await staff('content.help'), await member('VENDOR'), await member('CUSTOMER')];
    await db.query('UPDATE problem_notices SET ends_at = LEAST(ends_at, now()) WHERE NOT is_test');
    expect(await notices(vendor)).toBeUndefined();
    // Every open screen is told, whoever it is; it then asks for itself.
    const told: string[] = [];
    const stop = [vendor, customer].map((who) => app.get(LiveEvents).bus.subscribe(who.id, (event) => told.push(event)));
    const { body: made } = await post('help-content/notices', writer, NOTICE).expect(201);
    for (const off of stop) off();
    expect(told).toEqual(['notices', 'notices']);
    expect(await notices(vendor)).toEqual([{ id: made.id, words: NOTICE.words }]);
    expect(await notices(customer)).toBeUndefined();
    expect(await notices(writer)).toBeUndefined();
    const { body: list } = await get('help-content/notices', writer).expect(200);
    expect(list.items[0]).toMatchObject({ id: made.id, running: true, roles: ['VENDOR'], by: expect.stringContaining('Agent') });
    // Its words stay as they were said, and it never runs longer; not through the database either.
    await expect(run(as(writer, 'STAFF'), (d) => d.problemNotice.updateMany({ where: { id: made.id }, data: { wordsEn: 'Other' } }))).rejects.toThrow();
    await expect(run(as(writer, 'STAFF'), (d) => d.problemNotice.updateMany({ where: { id: made.id }, data: { endsAt: new Date(Date.now() + 100 * HOUR) } }))).rejects.toThrow();
    await expect(run(as(writer, 'STAFF'), (d) => d.problemNotice.create({ data: { roles: ['VENDOR'], wordsEn: 'a', wordsHi: 'a', wordsGu: 'a', endsAt: new Date(Date.now() + 900 * HOUR), createdBy: writer.id } }))).rejects.toThrow();
    await post(`help-content/notices/${made.id}/end`, writer).expect(204);
    await post(`help-content/notices/${made.id}/end`, writer).expect(204);
    expect(await notices(vendor)).toBeUndefined();
    expect((await logged(made.id)).map((l) => l.action)).toEqual(['help.notice_add', 'help.notice_end']);
    // Four at the same moment: three run.
    const codes = (await Promise.all(Array.from({ length: 4 }, () => post('help-content/notices', writer, NOTICE)))).map((r) => r.status).sort();
    expect(codes).toEqual([201, 201, 201, 409]);
    expect((await post('help-content/notices', writer, NOTICE).expect(409)).body.code).toBe('NOTICES_FULL');
    expect(await notices(vendor)).toHaveLength(3);
    await db.query('UPDATE problem_notices SET ends_at = LEAST(ends_at, now()) WHERE NOT is_test');
    expect(await notices(vendor)).toBeUndefined();
  });

  it('without the right nothing opens: server and database; nobody deletes', async () => {
    const [others, customer] = [await staff('content.site', 'tickets.work', 'tickets.lead', 'reports.view', 'members.view'), await member('CUSTOMER')];
    const { rows: [article] } = await db.query('SELECT id FROM help_articles WHERE NOT is_test LIMIT 1');
    for (const who of [others, customer]) {
      for (const path of ['articles', 'replies', 'notices']) await get(`help-content/${path}`, who).expect(403);
      await post('help-content/articles', who, ARTICLE).expect(403);
      await post(`help-content/articles/${article.id}/shown`, who, { shown: false }).expect(403);
      await post('help-content/notices', who, NOTICE).expect(403);
      await post('help-content/translate', who, { texts: ['Hello'] }).expect(403);
    }
    for (const [who, role] of [[others, 'STAFF'], [customer, 'CUSTOMER']] as const) {
      expect(await run(as(who, role), (d) => d.helpArticle.updateMany({ data: { shown: false } }))).toEqual({ count: 0 });
      expect(await run(as(who, role), (d) => d.readyReply.updateMany({ data: { shown: false } }))).toEqual({ count: 0 });
      expect(await run(as(who, role), (d) => d.problemNotice.count())).toBe(0);
      await expect(run(as(who, role), (d) => d.problemNotice.create({ data: { roles: ['CUSTOMER'], wordsEn: 'a', wordsHi: 'a', wordsGu: 'a', endsAt: new Date(), createdBy: who.id } }))).rejects.toThrow();
    }
    const writer = await staff('content.help');
    await expect(run(as(writer, 'STAFF'), (d) => d.helpArticle.deleteMany())).rejects.toThrow();
    await expect(run(as(writer, 'STAFF'), (d) => d.problemNotice.deleteMany())).rejects.toThrow();
  });

  it('test and real never meet: a test writer reads the real help but changes only his own, and his notice reaches only test accounts', async () => {
    const [writer, tester, vendor, testVendor] = [await staff('content.help'), await testPerson('Test Content Writer'), await member('VENDOR'), await testPerson('Test Vendor 1')];
    const { body: real } = await post('help-content/articles', writer, { ...ARTICLE, roles: ['VENDOR'] }).expect(201);
    const made = { id: randomUUID() };
    await run(as(tester, 'STAFF'), (d) => d.helpArticle.create({ data: { id: made.id, topic: 'SHOP', roles: ['VENDOR'], position: 1, questionEn: 'T', questionHi: 'T', questionGu: 'T', answerEn: 'T', answerHi: 'T', answerGu: 'T' } }));
    expect((await row('help_articles', made.id)).is_test).toBe(true);
    const ids = (who: { id: string }, role: string) => run<{ id: string }[]>(as(who, role), (d) => d.helpArticle.findMany({ where: { id: { in: [made.id, real.id] } }, select: { id: true } })).then((r) => r.map((x) => x.id).sort());
    expect(await ids(vendor, 'VENDOR')).toEqual([real.id]);
    expect(await ids(writer, 'STAFF')).toEqual([real.id]);
    expect(await ids(testVendor, 'VENDOR')).toEqual([real.id, made.id].sort());
    await expect(run(as(tester, 'STAFF'), (d) => d.helpArticle.updateMany({ where: { id: real.id }, data: { shown: false } }))).rejects.toThrow();
    const { id: notice } = await run<{ id: string }>(as(tester, 'STAFF'), (d) => d.problemNotice.create({ data: { roles: ['VENDOR'], wordsEn: 'T', wordsHi: 'T', wordsGu: 'T', endsAt: new Date(Date.now() + HOUR), createdBy: tester.id } }));
    expect(await run(as(testVendor, 'VENDOR'), (d) => d.problemNotice.count({ where: { id: notice } }))).toBe(1);
    for (const [who, role] of [[vendor, 'VENDOR'], [writer, 'STAFF']] as const) expect(await run(as(who, role), (d) => d.problemNotice.count({ where: { id: notice } }))).toBe(0);
  });

  it('Hindi and Gujarati come out of the English to be read first; without a translator a plain answer', async () => {
    const writer = await staff('content.help');
    expect((await post('help-content/translate', writer, { texts: ['Hello'] }).expect(409)).body.code).toBe('TRANSLATE_OFF');
    const spy = vi.spyOn(app.get(TranslationService), 'fromEnglish').mockResolvedValue({ hi: ['नमस्ते'], gu: ['નમસ્તે'] });
    expect((await post('help-content/translate', writer, { texts: ['Hello'] }).expect(200)).body).toEqual({ hi: ['नमस्ते'], gu: ['નમસ્તે'] });
    spy.mockRestore();
    await post('help-content/translate', writer, { texts: ['a', 'b', 'c'] }).expect(400);
  });

  describe('reports', () => {
    const report = async (who: Person, days = 7) => (await get(`support-reports?days=${days}`, who).expect(200)).body;
    /** Who worked on what: a ticket with its first answer after so many minutes. */
    const ticket = async (agent: Person, more: { minutes: number; late?: boolean; stars?: number; solved?: boolean; category?: string; days?: number; screen?: string; test?: boolean }) => {
      const from = more.test ? await testPerson('Test Customer 1') : await member('CUSTOMER');
      const asked = Date.now() - (more.days ?? 0) * 24 * HOUR - 2 * more.minutes * 60_000;
      const at = new Date(asked + more.minutes * 60_000);
      const id = randomUUID();
      const t = { id, user_id: from.id, is_test: more.test ?? false, source: 'APP', category: more.category ?? 'LOGIN', status: more.solved ? 'SOLVED' : 'OPEN', assigned_to: agent.id, asked_at: new Date(asked), due_at: new Date(at.getTime() + (more.late ? -1 : 1) * 60_000), answered_at: at, stars: more.stars ?? null, stars_at: more.stars ? at : null, screen: more.screen ?? null, created_at: new Date(asked), updated_at: at };
      await db.query(`INSERT INTO tickets (${Object.keys(t).join(', ')}) VALUES (${Object.keys(t).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(t));
      await db.query(`INSERT INTO ticket_messages (id, ticket_id, from_id, side, words_encrypted, created_at) VALUES ($1, $2, $3, 'STAFF', 'x', $4)`, [randomUUID(), id, agent.id, at]);
      if (more.solved) await db.query(`INSERT INTO ticket_messages (id, ticket_id, from_id, side, event, created_at) VALUES ($1, $2, $3, 'STAFF', 'SOLVED', $4)`, [randomUUID(), id, agent.id, at]);
      return id;
    };

    it('an agent sees only his own work, the lead and the Analyst the team; never a member, a word or a ticket', async () => {
      const [agent, other, lead, analyst] = [await staff('tickets.work'), await staff('tickets.work'), await staff('tickets.work', 'tickets.lead'), await staff('reports.view')];
      await ticket(agent, { minutes: 10, stars: 5, solved: true });
      await ticket(agent, { minutes: 30, stars: 2, late: true });
      await ticket(agent, { minutes: 60, days: 20 });
      await ticket(other, { minutes: 5, solved: true });
      const own = await report(agent);
      expect(own).toMatchObject({ all: false, people: [], problems: [], times: [] });
      expect(own.me).toEqual({ id: agent.id, name: expect.any(String), solved: 1, answers: 2, minutes: 20, late: 1, rated: 2, stars: 3.5, decided: 0, open: 2 });
      expect((await report(agent, 30)).me).toMatchObject({ answers: 3, minutes: 33 });
      for (const boss of [lead, analyst]) {
        const team = await report(boss);
        expect(team.all).toBe(true);
        expect(team.people.map((p: { id: string }) => p.id)).toEqual(expect.arrayContaining([agent.id, other.id]));
        expect(team.times).toHaveLength(7);
        expect(team.times.reduce((n: number, t: { solved: number }) => n + t.solved, 0)).toBeGreaterThanOrEqual(2);
      }
      expect((await report(analyst)).me).toBeNull();
      expect((await report(lead)).me).toMatchObject({ solved: 0 });
      const long = await report(analyst, 90);
      expect(long.times).toHaveLength(13);
      expect(new Date(long.times[0].day).getUTCDay()).toBe(1);
      expect(long.times[0].day > long.times[1].day).toBe(true);
      // The Analyst reads counts and opens no row; the agent gets no count of another out of the database.
      expect(await run(as(analyst, 'STAFF'), (d) => d.ticket.count())).toBe(0);
      expect(await run(as(agent, 'STAFF'), (d) => d.$queryRaw`SELECT id FROM app_report_people(now() - interval '7 days')`)).toEqual([{ id: agent.id }]);
      expect(await run(as(agent, 'STAFF'), (d) => d.$queryRaw`SELECT * FROM app_report_times('DAY', now() - interval '7 days')`)).toEqual([]);
      expect(await run(as(agent, 'STAFF'), (d) => d.$queryRaw`SELECT * FROM app_report_problems(now() - interval '7 days')`)).toEqual([]);
    });

    it('Super Admin may open both too: the whole team, and what is written', async () => {
      const boss = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
      expect((await get('support-reports?days=30', boss).expect(200)).body).toMatchObject({ all: true, me: null });
      await get('help-content/articles', boss).expect(200);
      await get('help-content/notices', boss).expect(200);
    });

    it('nobody without the right, no member, and no days of his own choice', async () => {
      const [writer, customer, lead] = [await staff('content.help', 'members.view'), await member('CUSTOMER'), await staff('tickets.lead')];
      for (const who of [writer, customer]) {
        await get('support-reports?days=7', who).expect(403);
        const nothing = await run(as(who, who === writer ? 'STAFF' : 'CUSTOMER'), async (d) => [
          await d.$queryRaw`SELECT * FROM app_report_people(now())`,
          await d.$queryRaw`SELECT * FROM app_report_times('DAY', now() - interval '9 days')`,
          await d.$queryRaw`SELECT * FROM app_report_problems(now() - interval '9 days')`,
        ]);
        expect(nothing).toEqual([[], [], []]);
      }
      await get('support-reports?days=8', lead).expect(400);
      await get('support-reports', lead).expect(400);
    });

    it('what members ask most, with the same time before; tests are not counted', async () => {
      const [agent, analyst] = [await staff('tickets.work'), await staff('reports.view')];
      const of = async () => (await report(analyst)).problems.find((p: { what: string; name: string }) => p.what === 'KIND' && p.name === 'PAYMENT') ?? { n: 0, before: 0 };
      const before = await of();
      await ticket(agent, { minutes: 1, category: 'PAYMENT', screen: '/app/plan' });
      await ticket(agent, { minutes: 1, category: 'PAYMENT', days: 9 });
      await ticket(agent, { minutes: 1, category: 'PAYMENT', test: true });
      expect(await of()).toEqual({ what: 'KIND', name: 'PAYMENT', n: before.n + 1, before: before.before + 1 });
      const pages = (await report(analyst)).problems.filter((p: { what: string }) => p.what === 'PAGE');
      expect(pages.map((p: { n: number }) => p.n)).toEqual(pages.map((p: { n: number }) => p.n).sort((a: number, b: number) => b - a));
    });

    it('the days begin at midnight in India, the weeks on Monday', () => {
      const late = Date.parse('2026-12-29T19:00:00Z'); // 30/12/2026, 12:30 AM in India
      expect(reportStart(7, late)).toMatchObject({ since: new Date('2026-12-23T18:30:00Z'), step: 'DAY' });
      expect(reportStart(7, late).days[0]).toBe('2026-12-30');
      expect(reportStart(90, late)).toMatchObject({ since: new Date('2026-10-04T18:30:00Z'), step: 'WEEK' });
      expect(reportStart(90, late).days[0]).toBe('2026-12-28');
    });

    it('as many questions to the database for a big team as for a small one', async () => {
      const lead = await staff('tickets.lead', 'tickets.work');
      const count = async () => {
        const spy = vi.spyOn(pg.Client.prototype, 'query');
        await report(lead);
        const n = spy.mock.calls.length;
        spy.mockRestore();
        return n;
      };
      await report(lead);
      const small = await count();
      for (let i = 0; i < 4; i++) await ticket(await staff('tickets.work'), { minutes: 3, solved: true });
      expect(await count()).toBe(small);
    });
  });
});
