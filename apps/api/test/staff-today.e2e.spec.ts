import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { StaffRight } from '@aangan/validation';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { DatabaseService } from '../src/database/database.service.js';
import type { StaffToday } from '../src/staff/staff-today.service.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;

describe('Home of staff, and what the team sends on to Super Admin (Phase 9.11, e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let agent: Person;
  let lead: Person;
  let who: Person;
  const http = () => request(app.getHttpServer());
  const get = (path: string, by: Person) => http().get(`/api/v1/${path}`).set('Cookie', by.cookies[0] ?? '');
  const post = (path: string, by: Person, body: object = {}) => http().post(`/api/v1/${path}`).set('Cookie', by.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const today = async (by: Person) => (await get('staff/today', by).expect(200)).body as StaffToday;
  const kinds = (t: StaffToday) => t.todo?.map((w) => w.kind).sort() ?? null;
  const waits = async (by: Person, kind: string) => (await today(by)).todo?.find((w) => w.kind === kind);
  const make = async (more = '') => {
    // One member may send only a few a day.
    who = await memberWithSessions(db, secret, { role: 'BROKER', name: 'Kiran Joshi' });
    const { id } = (await post('my-tickets', who, { category: 'LISTING', words: 'My property does not open.', page: '/app/listings', appVersion: '1' }).expect(201)).body as { id: string };
    if (more) await db.query(`UPDATE tickets SET ${more} WHERE id = $1`, [id]);
    return id;
  };
  const complaint = async (more: { sent?: boolean } = {}) => {
    const system = { kind: 'system', reason: 'test' } as const;
    const data = { kind: 'BEHAVIOUR', fromId: who.id, createdAt: new Date(Date.now() - 400 * 86_400_000), ...(more.sent && { sentOnAt: new Date(), sentOnWords: 'Please look.' }) };
    return (await app.get(DatabaseService).run(system, (d) => d.complaint.create({ data, select: { id: true } }))).id;
  };
  const todo = async (kind: string) => (await get(`admin/todo?limit=100&kind=${kind}`, admin).expect(200)).body as { total: number; items: { id: string; fullName: string; memberId: string | null; role: string | null; at: string }[] };

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN', name: 'Owner One' });
    agent = await staffWith(db, secret, ['tickets.work', 'complaints.work'], 'Agent Meena', 'OWN');
    lead = await staffWith(db, secret, ['tickets.work', 'tickets.lead'], 'Lead Asha', 'ALL');
    who = await memberWithSessions(db, secret, { role: 'BROKER', name: 'Kiran Joshi' });
  });
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('only the kinds of his rights; without work of that kind nothing; a member and Super Admin have another Home', async () => {
    const all: [StaffRight[], string[] | null][] = [
      [['content.help'], null],
      [['reports.view', 'members.view'], null],
      [['finance.view'], ['payment']],
      [['listings.approve', 'listings.check'], ['check', 'listing']],
      [['verify.rera', 'verify.vendor', 'members.phone'], ['phone', 'rera', 'shop']],
      [['outreach.work'], ['call', 'demo']],
      [['tickets.work', 'complaints.work'], ['complaint', 'ticket']],
    ];
    for (const [rights, seen] of all) {
      const answer = await today(await staffWith(db, secret, rights));
      expect(kinds(answer)).toEqual(seen);
      expect([answer.mine !== null, answer.team]).toEqual([rights.includes('tickets.work'), null]);
    }
    for (const by of [who, admin]) await get('staff/today', by).expect(403);
  });

  it('new tickets are those that nobody has; late is after the promised time, not after a day; who waits longest stands first', async () => {
    const before = await waits(agent, 'ticket');
    await make("asked_at = now() - interval '500 days', due_at = now() + interval '1 hour'");
    const id = await make("asked_at = now() - interval '1 hour', due_at = now() - interval '1 minute'");
    const after = await today(agent);
    const row = after.todo?.find((w) => w.kind === 'ticket');
    expect([row?.n, row?.late]).toEqual([(before?.n ?? 0) + 2, (before?.late ?? 0) + 1]);
    expect(Date.now() - Date.parse(row?.oldest ?? '')).toBeGreaterThan(499 * 86_400_000);
    const times = (after.todo ?? []).map((w) => w.oldest).filter((at) => at !== null);
    expect(times).toEqual([...times].sort());
    // Taken: it is his own now.
    await post(`tickets/${id}/assign`, agent, { to: agent.id }).expect(204);
    expect((await waits(agent, 'ticket'))?.n).toBe((before?.n ?? 0) + 1);
    expect((await today(agent)).mine).toMatchObject({ n: 1, first: [{ id, status: 'NEW' }] });
  });

  it('the numbers are those of the pages: complaints, listings, papers, calls', async () => {
    const before = (await waits(agent, 'complaint'))?.n ?? 0;
    await complaint();
    await complaint({ sent: true });
    const row = await waits(agent, 'complaint');
    expect(row).toMatchObject({ n: before + 1, late: expect.any(Number) });
    expect(row?.late).toBeGreaterThan(0);
    expect(row?.n).toBe((await get('complaints/numbers', agent).expect(200)).body.open);
    const everything = await staffWith(db, secret, ['listings.approve', 'verify.rera', 'verify.vendor', 'members.phone', 'listings.check', 'outreach.work']);
    const home = await today(everything);
    // The same as the pages where it is done.
    const listings = (await get('admin/listings/numbers', everything).expect(200)).body.counts.WAITING;
    const checks = (await get('admin/checks/numbers', everything).expect(200)).body;
    const n = (kind: string) => home.todo?.find((w) => w.kind === kind)?.n;
    expect([n('listing'), n('check')]).toEqual([listings, checks.doubles + checks.photos]);
    const count = async (from: string) => (await db.query(`SELECT count(*)::int AS n FROM ${from} w JOIN users u ON u.id = w.user_id WHERE w.status = 'WAITING' AND u.status <> 'CLOSED' AND NOT u.is_test`)).rows[0].n;
    expect([n('rera'), n('shop'), n('phone')]).toEqual([await count(`(SELECT * FROM rera_numbers WHERE kind = 'RERA')`), await count(`(SELECT * FROM rera_numbers WHERE kind = 'SHOP')`), await count('phone_changes')]);
    const lists = (await get('follow-up/numbers', everything).expect(200)).body;
    expect([n('call'), n('demo')]).toEqual([lists.TODAY, lists.ENDING]);
  });

  it('his tickets: the first answer that is due first, then who wrote again, then what waits for the member; six of them', async () => {
    const mine = await staffWith(db, secret, ['tickets.work'], 'Agent Ravi', 'OWN');
    const has = `assigned_to = '${mine.id}'`;
    const waiting = await make(`${has}, status = 'WAITING', answered_at = now(), asked_at = now() - interval '9 days'`);
    const again = await make(`${has}, status = 'OPEN', answered_at = now() - interval '3 days', asked_at = now()`);
    const second = await make(`${has}, due_at = now() + interval '5 hours'`);
    const first = await make(`${has}, status = 'OPEN', due_at = now() - interval '5 hours'`);
    await make(`${has}, status = 'SOLVED'`);
    const answer = (await today(mine)).mine;
    expect([answer?.n, answer?.first.map((t) => t.id)]).toEqual([4, [first, second, again, waiting]]);
    expect(answer?.first[0]).toMatchObject({ member: { name: 'Kiran Joshi' }, words: 'My property does not open.', dueAt: expect.any(String) });
    expect(answer?.first[2]?.dueAt).toBeNull();
    for (let i = 0; i < 4; i++) await make(has);
    expect([(await today(mine)).mine?.n, (await today(mine)).mine?.first.length]).toEqual([8, 6]);
    // The work of the team: only the lead reads it.
    expect((await today(mine)).team).toBeNull();
    const team = (await today(lead)).team;
    expect(team?.people.find((p) => p.id === mine.id)).toEqual({ id: mine.id, name: 'Agent Ravi', role: expect.any(String), open: 8, late: 1, solved: 0 });
    expect(team?.people.map((p) => p.open)).toEqual([...(team?.people ?? [])].map((p) => p.open).sort((a, b) => b - a));
    expect(team?.free).toBe((await waits(lead, 'ticket'))?.n);
    await post(`tickets/${first}/answer`, mine, { words: 'It opens again now.', after: 'SOLVED' }).expect(200);
    expect((await today(lead)).team?.people.find((p) => p.id === mine.id)).toMatchObject({ open: 7, late: 0, solved: 1 });
  });

  it('Super Admin: what was sent on, his own, and what nobody took in time; the rest is the work of the team', async () => {
    const sent = await make(`assigned_to = '${agent.id}', status = 'WAITING', escalated_to = 'ADMIN', escalated_at = now()`);
    const own = await make(`assigned_to = '${admin.id}', answered_at = now()`);
    const forgotten = await make("due_at = now() - interval '1 minute'");
    const [fresh, taken] = [await make(), await make(`assigned_to = '${agent.id}', due_at = now() - interval '1 day'`)];
    const { id: call } = (await post('tickets', agent, { source: 'CALL', category: 'OTHER', priority: 'NORMAL', words: 'Asks what a plan costs.', name: 'Bhavna Rathod', email: 'bhavna@example.com' }).expect(201)).body;
    await post(`tickets/${call}/send-on`, agent, { to: 'ADMIN', words: 'What do I tell her?' }).expect((res) => expect(res.status).toBeLessThan(300));
    // Those of the other tests may be there too: only these count.
    const mine = [sent, own, forgotten, fresh, taken, call];
    const { items } = await todo('ticket');
    expect(items.map((t) => t.id).filter((id) => mine.includes(id)).sort()).toEqual([sent, own, forgotten, call].sort());
    expect(items.find((t) => t.id === call)).toMatchObject({ memberId: null, fullName: 'Bhavna Rathod', role: null });
    expect(items.find((t) => t.id === sent)).toMatchObject({ memberId: expect.any(String), fullName: 'Kiran Joshi', role: 'BROKER' });
    expect(items.map((t) => t.at)).toEqual(items.map((t) => t.at).sort());

    const [open, high] = [await complaint(), await complaint({ sent: true })];
    const seen = (await todo('complaint')).items.map((c) => c.id);
    expect([seen.includes(open), seen.includes(high)]).toEqual([false, true]);
    const { todo: card } = (await get('admin/dashboard', admin).expect(200)).body;
    expect(card.late.complaint).toBeGreaterThanOrEqual(1);
    expect(card.counts.ticket).toBe(items.length);
    // The next page goes on after a ticket and after a complaint.
    for (const id of [sent, high]) await get(`admin/todo?limit=10&cursor=${id}`, admin).expect(200);
  });

  it('without anybody in the team every open ticket and complaint waits for Super Admin', async () => {
    const [ticket, open] = [await make(), await complaint()];
    const there = async () => [(await todo('ticket')).items.some((t) => t.id === ticket), (await todo('complaint')).items.some((c) => c.id === open)];
    expect(await there()).toEqual([false, false]);
    const { rows } = await db.query(`UPDATE users SET status = 'SUSPENDED' WHERE role = 'STAFF' AND status = 'ACTIVE' AND NOT is_test RETURNING id`);
    try {
      expect(await there()).toEqual([true, true]);
    } finally {
      await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = ANY ($1)`, [rows.map((r) => r.id)]);
    }
  });
});
