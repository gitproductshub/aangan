import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { StaffRight } from '@aangan/validation';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { encryptText } from '../src/common/crypto.js';
import { DatabaseService, type DbActor } from '../src/database/database.service.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const DAY = 86_400_000;
const CITY = randomUUID();
const FLAT = '01992000-0000-7000-8000-000000000101';
const WHY = 'Looked at it, it is so';

describe('Complaints and members to call (Phase 9.9, e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Person) => http().get(`/api/v1/${path}`).set('Cookie', who.cookies[0]!);
  const post = (path: string, who: Person, body: object = {}) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0]!).set('Idempotency-Key', randomUUID()).send(body);
  const as = (who: { id: string }, role: string): DbActor => ({ kind: 'member', userId: who.id, role }) as DbActor;
  const run = <T>(who: DbActor, fn: Parameters<DatabaseService['run']>[1]) => app.get(DatabaseService).run(who, fn) as Promise<T>;
  const staff = (...rights: StaffRight[]) => staffWith(db, secret, ['complaints.work', ...rights], 'Agent Meena', 'ALL');
  const member = (role: string) => memberWithSessions(db, secret, { role });
  const row = async (table: string, id: string) => (await db.query(`SELECT * FROM ${table} WHERE id = $1`, [id])).rows[0];
  const mine = async (who: Person) => (await db.query('SELECT * FROM complaints WHERE from_id = $1 ORDER BY id', [who.id])).rows;
  const talk = async (who: Person) => (await db.query('SELECT m.event, m.detail, t.status, t.unread, t.source FROM ticket_messages m JOIN tickets t ON t.id = m.ticket_id WHERE t.user_id = $1 AND m.event IS NOT NULL ORDER BY m.id', [who.id])).rows;
  const put = async (owner: string, more: object = {}): Promise<string> => {
    const l = {
      id: randomUUID(), owner_id: owner, purpose: 'SELL', status: 'LIVE', type_id: FLAT, city_id: CITY, area_text: 'Zanzarda Road', address_encrypted: encryptText(secret, 'listing-address', 'B-402, Shivam Flats'),
      size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, sent_at: new Date(Date.now() - 5 * DAY), approved_at: new Date(), live_until: new Date(Date.now() + 50 * DAY), confirmed_at: new Date(), updated_at: new Date(), ...more,
    };
    await db.query(`INSERT INTO listings (${Object.keys(l).join(', ')}) VALUES (${Object.keys(l).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(l));
    return l.id;
  };
  /** They wrote to each other about a property. */
  const know = async (from: Person, to: Person) => db.query('INSERT INTO enquiries (id, listing_id, from_id, to_id, updated_at) VALUES ($1, $2, $3, $4, now())', [randomUUID(), await put(to.id), from.id, to.id]);
  const complain = (who: Person, kind: string, aboutId?: string) => post('my-tickets', who, { category: 'MEMBER', words: 'He writes to me ten times a day', complaint: { kind, ...(aboutId && { aboutId }) } });
  const report = (who: Person, listing: string, reason = 'FAKE') => post('reports', who, { listingId: listing, reason, note: 'Another family lives there' });

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [CITY, `Say ${CITY.slice(0, 6)}`]);
  });
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('a member complains only about somebody he knows; it is a ticket and a complaint, and he never reads the complaint', async () => {
    const [who, other, stranger] = [await member('CUSTOMER'), await member('CUSTOMER'), await member('BROKER')];
    await know(who, other);
    const { body } = await get('my-tickets/people', who).expect(200);
    expect(body).toEqual({ people: [{ id: other.id, name: expect.any(String), role: 'CUSTOMER' }], stars: false });
    await post('my-tickets', who, { category: 'MEMBER', words: 'He writes to me ten times a day' }).expect(400);
    expect((await complain(who, 'SPAM', stranger.id).expect(409)).body.code).toBe('COMPLAINT_NOBODY');
    // No stars of his own: nothing to complain about.
    await complain(who, 'RATING').expect(409);
    expect(await mine(who)).toEqual([]);
    const { body: made } = await complain(who, 'SPAM', other.id).expect(201);
    const [c] = await mine(who);
    expect(c).toMatchObject({ kind: 'SPAM', about_id: other.id, ticket_id: made.id, is_test: false, done_at: null });
    // He may leave out who it is.
    await complain(who, 'BEHAVIOUR').expect(201);
    expect((await mine(who))[1].about_id).toBeNull();
    // Not through the database either: he reads none, changes none, and writes none in the name of another or about a stranger.
    for (const p of [who, other]) expect(await run(as(p, 'CUSTOMER'), (d) => d.complaint.count())).toBe(0);
    expect(await run(as(who, 'CUSTOMER'), (d) => d.complaint.updateMany({ data: { aboutId: stranger.id } }))).toEqual({ count: 0 });
    for (const data of [{ kind: 'SPAM', fromId: other.id }, { kind: 'SPAM', fromId: who.id, aboutId: stranger.id, ticketId: made.id }, { kind: 'SPAM', fromId: who.id, aboutId: other.id }, { kind: 'SPAM', fromId: who.id, aboutId: other.id, ticketId: made.id, outcome: 'WARNED', doneAt: new Date() }])
      await expect(run(as(who, 'CUSTOMER'), (d) => d.complaint.createMany({ data: [data] }))).rejects.toThrow();
  });

  it('a complaint waits in the queue, not in the inbox; without the right there is no queue', async () => {
    const [who, other] = [await member('CUSTOMER'), await member('VENDOR')];
    await know(who, other);
    const { body: made } = await complain(who, 'BEHAVIOUR', other.id).expect(201);
    const [c] = await mine(who);
    const agent = await staff('tickets.work');
    const inbox = async (view: string) => (await get(`tickets?view=${view}&limit=100`, agent).expect(200)).body.items.map((t: { id: string }) => t.id);
    expect(await inbox('ALL')).not.toContain(made.id);
    expect(await inbox('FREE')).not.toContain(made.id);
    // By its number it is found.
    expect((await get(`tickets?view=ANY&q=${made.number}`, agent).expect(200)).body.items.map((t: { id: string }) => t.id)).toContain(made.id);
    const { body: queue } = await get('complaints?view=OPEN&limit=100&kind=BEHAVIOUR', agent).expect(200);
    expect(queue.items.find((q: { id: string }) => q.id === c.id)).toMatchObject({ kind: 'BEHAVIOUR', count: 1, words: 'He writes to me ten times a day', from: { id: who.id }, about: { id: other.id, role: 'VENDOR' }, sentOn: false, outcome: null });
    const { body: one } = await get(`complaints/${c.id}`, agent).expect(200);
    // No right to suspend: that step is not there.
    expect(one).toMatchObject({ ticket: { id: made.id, number: made.number }, beforeCount: 0, ends: ['WARNED', 'DONE', 'NOTHING'] });
    expect(JSON.stringify(one)).not.toMatch(/@|\+91|phone|email/i);
    // Every other right together opens nothing of it: server and database.
    const others = await staffWith(db, secret, ['tickets.work', 'members.view', 'outreach.work', 'listings.approve'], 'Agent Other', 'ALL');
    for (const path of ['complaints?view=OPEN', 'complaints/numbers', `complaints/${c.id}`]) await get(path, others).expect(403);
    await post(`complaints/${c.id}/decide`, others, { outcome: 'NOTHING', reason: WHY }).expect(403);
    expect(await run(as(others, 'STAFF'), (d) => d.complaint.count())).toBe(0);
    expect(await run(as(others, 'STAFF'), (d) => d.$queryRaw`SELECT * FROM app_complaint_tell(${c.id}::uuid, true, ${randomUUID()}::uuid, ${randomUUID()}::uuid, 'WARNING', NULL, 'x')`)).toEqual([]);
  });

  it('two reports about one property are one line; hiding it answers both, and nobody hears who complained', async () => {
    const [owner, a, b] = [await member('CUSTOMER'), await member('CUSTOMER'), await member('CUSTOMER')];
    const id = await put(owner.id);
    await report(a, id).expect(204);
    await report(b, id, 'WRONG').expect(204);
    const agent = await staff();
    const line = (await get('complaints?view=OPEN&kind=LISTING&limit=100', agent).expect(200)).body.items.filter((c: { listing: { id: string } | null }) => c.listing?.id === id);
    expect(line).toMatchObject([{ kind: 'LISTING', reason: 'FAKE', count: 2, about: { id: owner.id }, words: 'Another family lives there' }]);
    const { body: one } = await get(`complaints/${line[0].id}`, agent).expect(200);
    expect(one.said.map((s: { from: { id: string } }) => s.from.id)).toEqual([a.id, b.id]);
    expect(one.ends).toEqual(['HIDDEN', 'WARNED', 'DONE', 'NOTHING']);
    await post(`complaints/${one.id}/decide`, agent, { outcome: 'HIDDEN' }).expect(400);
    await post(`complaints/${one.id}/decide`, agent, { outcome: 'HIDDEN', reason: WHY, answer: 'Thank you, we went there.' }).expect(204);
    await post(`complaints/${one.id}/decide`, agent, { outcome: 'NOTHING', reason: WHY }).expect(409);
    const listing = await row('listings', id);
    expect(listing.held_at).not.toBeNull();
    await get(`properties/${id}`, a).expect(404);
    for (const who of [a, b]) {
      expect(await talk(who)).toMatchObject([{ event: 'REPORT_DOWN', status: 'SOLVED', unread: true, source: 'AANGAN' }]);
      const [c] = await mine(who);
      expect(c).toMatchObject({ outcome: 'HIDDEN', done_by: agent.id });
      const { body: t } = await get(`my-tickets?limit=10`, who).expect(200);
      const full = (await get(`my-tickets/${t.items[0].id}`, who).expect(200)).body;
      expect(full.list.at(-1)).toMatchObject({ mine: false, words: 'Thank you, we went there.', event: 'REPORT_DOWN' });
      expect(JSON.stringify(full)).not.toContain('Agent Meena');
    }
    expect((await db.query('SELECT outcome FROM listing_reports WHERE listing_id = $1', [id])).rows).toEqual([{ outcome: 'DOWN' }, { outcome: 'DOWN' }]);
    expect(await talk(owner)).toEqual([]);
    const log = (await db.query(`SELECT action, details FROM audit_logs WHERE actor_user_id = $1 AND action <> 'admin.request' ORDER BY id`, [agent.id])).rows;
    expect(log.map((l) => l.action).sort()).toEqual(['complaint.decide', 'listing.hide']);
    expect(log.find((l) => l.action === 'complaint.decide').details).toMatchObject({ complaint: 'LISTING', outcome: 'HIDDEN', reason: WHY });
  });

  it('decided on the page of the property: the complaint is decided too', async () => {
    const [owner, a] = [await member('CUSTOMER'), await member('CUSTOMER')];
    const id = await put(owner.id);
    await report(a, id).expect(204);
    await db.query(`UPDATE listing_reports SET outcome = 'KEPT', done_at = now() WHERE listing_id = $1`, [id]);
    expect((await mine(a))[0]).toMatchObject({ outcome: 'KEPT' });
    expect((await mine(a))[0].done_at).not.toBeNull();
  });

  it('"All fine", "Take down" and "Approve" on the page of the property tell who reported it (owner, 30/12/2026)', async () => {
    const admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    const officer = await staffWith(db, secret, ['listings.approve', 'listings.check'], 'Officer Asha', 'ALL');
    const go = async (by: Person, path: string, body: object, event: string, status = 'LIVE') => {
      const [owner, a, b] = [await member('CUSTOMER'), await member('CUSTOMER'), await member('CUSTOMER')];
      const id = await put(owner.id);
      for (const who of [a, b]) await report(who, id).expect(204);
      if (status !== 'LIVE') await db.query('UPDATE listings SET status = $2 WHERE id = $1', [id, status]);
      await post(`admin/listings/${id}/${path}`, by, body).expect(204);
      for (const who of [a, b]) {
        expect(await talk(who)).toMatchObject([{ event, detail: expect.stringContaining('Zanzarda Road'), status: 'SOLVED', unread: true, source: 'AANGAN' }]);
        expect((await mine(who))[0]).toMatchObject({ outcome: event === 'REPORT_DOWN' ? 'DOWN' : 'KEPT', done_by: by.id });
      }
      // The owner hears nothing about it, and nobody is told twice.
      expect(await talk(owner)).toEqual([]);
      if (path === 'reports-done') await post(`admin/listings/${id}/${path}`, by, body).expect(409);
      expect(await talk(a)).toHaveLength(1);
      return a;
    };
    for (const by of [admin, officer]) {
      await go(by, 'reports-done', {}, 'REPORT_NONE');
      await go(by, 'reject', { reason: WHY }, 'REPORT_DOWN');
      await go(by, 'approve', {}, 'REPORT_NONE', 'WAITING');
    }
    // Without a right to the complaints or tickets the ticket belongs to nobody; Super Admin has his own.
    const has = async (who: Person) => (await db.query('SELECT assigned_to FROM tickets WHERE user_id = $1', [who.id])).rows[0].assigned_to;
    expect(await has(await go(officer, 'reports-done', {}, 'REPORT_NONE'))).toBeNull();
    expect(await has(await go(admin, 'reports-done', {}, 'REPORT_NONE'))).toBe(admin.id);
    // Both pages in the same moment: one of them decides, and there is one answer.
    const [owner, a] = [await member('CUSTOMER'), await member('CUSTOMER')];
    const id = await put(owner.id);
    await report(a, id).expect(204);
    const agent = await staff();
    const [c] = await mine(a);
    const both = await Promise.all([post(`admin/listings/${id}/reports-done`, admin), post(`complaints/${c.id}/decide`, agent, { outcome: 'NOTHING', reason: WHY })]);
    expect(both.map((r) => r.status).sort()).toEqual([204, 409]);
    expect(await talk(a)).toHaveLength(1);
    // A complaint about a person is not theirs, also not through the database.
    await know(a, owner);
    await complain(a, 'SPAM', owner.id).expect(201);
    const spam = (await mine(a))[1];
    expect(await run(as(officer, 'STAFF'), (d) => d.$queryRaw`SELECT * FROM app_complaint_tell(${spam.id}::uuid, false, ${randomUUID()}::uuid, ${randomUUID()}::uuid, 'COMPLAINT_NONE', NULL, NULL)`)).toEqual([]);
  });

  it('a warning goes to the other one, without a word about who complained; before stands what was said earlier', async () => {
    const [who, other] = [await member('CUSTOMER'), await member('BROKER')];
    await know(who, other);
    const agent = await staff('tickets.work');
    await complain(who, 'SPAM', other.id).expect(201);
    const [first] = await mine(who);
    await post(`complaints/${first.id}/decide`, agent, { outcome: 'WARNED', reason: WHY }).expect(400);
    await post(`complaints/${first.id}/decide`, agent, { outcome: 'WARNED', reason: WHY, warning: 'Please write only when somebody asked you.' }).expect(204);
    expect(await talk(other)).toMatchObject([{ event: 'WARNING', source: 'AANGAN', unread: true }]);
    const t = (await get('my-tickets?limit=10', other).expect(200)).body.items;
    expect(t).toMatchObject([{ category: 'WARNING', words: 'Please write only when somebody asked you.' }]);
    expect(JSON.stringify((await get(`my-tickets/${t[0].id}`, other).expect(200)).body)).not.toMatch(new RegExp(`${who.id}|ten times`));
    expect(await talk(who)).toMatchObject([{ event: 'COMPLAINT_DONE', status: 'SOLVED' }]);
    // His ticket is an ordinary one again.
    expect((await get('tickets?view=DONE&limit=100', agent).expect(200)).body.items.map((x: { id: string }) => x.id)).toContain(first.ticket_id);
    await complain(who, 'BEHAVIOUR', other.id).expect(201);
    const second = (await mine(who))[1];
    expect((await get(`complaints/${second.id}`, agent).expect(200)).body).toMatchObject({ beforeCount: 1, beforeBad: 1, before: [{ id: first.id, outcome: 'WARNED' }] });
    await post(`complaints/${second.id}/decide`, agent, { outcome: 'NOTHING', reason: WHY }).expect(204);
    expect((await talk(who)).at(-1)).toMatchObject({ event: 'COMPLAINT_NONE' });
    // What is decided stays, also for the database.
    await expect(run(as(agent, 'STAFF'), (d) => d.complaint.update({ where: { id: second.id }, data: { outcome: 'WARNED' }, select: { id: true } }))).rejects.toThrow();
  });

  it('suspend: only with that right, at most 7 days; sent on = Super Admin decides', async () => {
    const [who, other] = [await member('CUSTOMER'), await member('CUSTOMER')];
    await know(who, other);
    await complain(who, 'BEHAVIOUR', other.id).expect(201);
    const [c] = await mine(who);
    const without = await staff();
    await post(`complaints/${c.id}/decide`, without, { outcome: 'SUSPENDED', reason: WHY, days: 3 }).expect(409);
    const agent = await staff('members.suspend', 'members.view');
    for (const days of [undefined, 0, 31]) await post(`complaints/${c.id}/decide`, agent, { outcome: 'SUSPENDED', reason: WHY, days }).expect(400);
    for (const days of [8, 30]) await post(`complaints/${c.id}/decide`, agent, { outcome: 'SUSPENDED', reason: WHY, days }).expect(409);
    await post(`complaints/${c.id}/send-on`, without, { words: 'He asks for money in our name' }).expect(204);
    await post(`complaints/${c.id}/send-on`, without, { words: 'He asks for money in our name' }).expect(409);
    const admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    const sent = (await get('complaints?view=SENT&limit=100', admin).expect(200)).body.items;
    expect(sent.find((s: { id: string }) => s.id === c.id)).toMatchObject({ sentOn: true });
    // Super Admin suspends on the page of the member, with his code.
    expect((await get(`complaints/${c.id}`, admin).expect(200)).body).toMatchObject({ sentOnWords: 'He asks for money in our name', ends: ['WARNED', 'DONE', 'NOTHING'] });
    await post(`complaints/${c.id}/decide`, agent, { outcome: 'SUSPENDED', reason: WHY, days: 3 }).expect(204);
    expect(await row('users', other.id)).toMatchObject({ status: 'SUSPENDED' });
    expect((await mine(who))[0]).toMatchObject({ outcome: 'SUSPENDED', days: 3 });
    const log = (await db.query(`SELECT action FROM audit_logs WHERE actor_user_id = $1 AND entity_id = $2`, [agent.id, other.id])).rows.map((l) => l.action).sort();
    expect(log).toEqual(['complaint.decide', 'member.suspend']);
  });

  it('stars that are not fair go out: not counted, not seen; staff never read whose they are', async () => {
    const vendor = await member('VENDOR');
    const givers = [await member('CUSTOMER'), await member('CUSTOMER'), await member('CUSTOMER'), await member('CUSTOMER')];
    for (const [i, g] of givers.entries()) {
      await know(g, vendor);
      await db.query('INSERT INTO ratings (id, from_id, to_id, stars, points, updated_at) VALUES ($1, $2, $3, $4, $5, now())', [randomUUID(), g.id, vendor.id, i === 0 ? 1 : 5, []]);
    }
    expect((await get('my-tickets/people', vendor).expect(200)).body.stars).toBe(true);
    await complain(vendor, 'RATING').expect(201);
    const [c] = await mine(vendor);
    const agent = await staff();
    const { body: one } = await get(`complaints/${c.id}`, agent).expect(200);
    expect(one.ratings.map((r: { stars: number }) => r.stars)).toEqual([1, 5, 5, 5]);
    expect(one.ratings[0]).toMatchObject({ given: 1, low: 1, name: null, out: false });
    for (const g of givers) expect(JSON.stringify(one)).not.toContain(g.id);
    expect(await run(as(agent, 'STAFF'), (d) => d.rating.count())).toBe(0);
    const admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    expect((await get(`complaints/${c.id}`, admin).expect(200)).body.ratings[0].name).toEqual(expect.any(String));
    // Only one of this member, only for this complaint.
    await post(`complaints/${c.id}/decide`, agent, { outcome: 'RATING_OUT', reason: WHY, ratingId: randomUUID() }).expect(409);
    await post(`complaints/${c.id}/decide`, agent, { outcome: 'RATING_OUT', reason: WHY }).expect(400);
    await post(`complaints/${c.id}/decide`, agent, { outcome: 'RATING_OUT', reason: WHY, ratingId: one.ratings[0].id }).expect(204);
    expect((await row('ratings', one.ratings[0].id)).taken_out_at).not.toBeNull();
    // The giver cannot put it back.
    await expect(run(as(givers[0]!, 'CUSTOMER'), (d) => d.rating.updateMany({ where: { id: one.ratings[0].id }, data: { takenOutAt: null } }))).rejects.toThrow();
  });

  it('a ticket becomes a complaint; whom it is about can be said later, by the whole number', async () => {
    const [who, other] = [await member('CUSTOMER'), await member('CUSTOMER')];
    const { body: t } = await post('my-tickets', who, { category: 'OTHER', words: 'Somebody shouts at me on the phone' }).expect(201);
    const agent = await staff('tickets.work');
    await post('complaints', agent, { ticketId: t.id, kind: 'LISTING' }).expect(409);
    await post('complaints', agent, { ticketId: t.id, kind: 'BEHAVIOUR', email: `nobody-${randomUUID()}@example.com` }).expect(409);
    const { email } = await row('users', other.id);
    const { body: c } = await post('complaints', agent, { ticketId: t.id, kind: 'BEHAVIOUR' }).expect(201);
    expect((await post('complaints', agent, { ticketId: t.id, kind: 'SPAM' }).expect(409)).body.code).toBe('COMPLAINT_THERE');
    await post(`complaints/${c.id}/about`, agent, { email: (await row('users', who.id)).email }).expect(409);
    await post(`complaints/${c.id}/about`, agent, { email }).expect(204);
    await post(`complaints/${c.id}/about`, agent, { email }).expect(409);
    expect((await get(`complaints/${c.id}`, agent).expect(200)).body).toMatchObject({ about: { id: other.id }, words: 'Somebody shouts at me on the phone' });
    await get(`complaints/${randomUUID()}`, agent).expect(404);
    await post(`complaints/${c.id}/decide`, agent, { outcome: 'DONE', reason: WHY }).expect(204);
    expect((await row('tickets', t.id)).status).toBe('SOLVED');
  });

  it('test staff see only test complaints and test members, real staff only real ones', async () => {
    const who = await member('CUSTOMER');
    await post('my-tickets', who, { category: 'MEMBER', words: 'He writes to me ten times a day', complaint: { kind: 'SPAM' } }).expect(201);
    const [real] = await mine(who);
    const test = { id: '01992900-0000-7000-8000-000000000062' };
    const tester = { kind: 'member', userId: test.id, role: 'STAFF' } as DbActor;
    const id = randomUUID();
    await run({ kind: 'system', reason: 'test' }, (d) => d.complaint.create({ data: { id, kind: 'SPAM', fromId: '01992900-0000-7000-8000-000000000001', aboutId: '01992900-0000-7000-8000-000000000005' } }));
    expect(await run(tester, (d) => d.complaint.count({ where: { id: real.id } }))).toBe(0);
    expect(await run(tester, (d) => d.complaint.count({ where: { id } }))).toBe(1);
    const agent = await staff('outreach.work');
    await get(`complaints/${id}`, agent).expect(404);
    const seen = async (actor: DbActor) => (await run<{ id: string }[]>(actor, (d) => d.$queryRaw`SELECT id::text FROM app_follow_up('NEW', true)`)).map((r) => r.id);
    const names = async (actor: DbActor) => (await db.query('SELECT DISTINCT is_test FROM users WHERE id = ANY ($1)', [await seen(actor)])).rows.map((r) => r.is_test);
    expect(await names(tester)).toEqual([true]);
    await member('BROKER');
    expect(await names(as(agent, 'STAFF'))).toEqual([false]);
    // Not in the way of the test world of test-panel.e2e.spec.ts, on the same database.
    await db.query('DELETE FROM complaints WHERE id = $1', [id]);
  });

  it('two accounts of one person merged: what was said by him and about him goes along, also the decided ones', async () => {
    const [who, stays, goes] = [await member('CUSTOMER'), await member('CUSTOMER'), await member('CUSTOMER')];
    await know(who, goes);
    await know(goes, stays);
    const agent = await staff();
    await complain(who, 'SPAM', goes.id).expect(201);
    await complain(who, 'BEHAVIOUR', goes.id).expect(201);
    // One against his own other account is not worth anything: it stays where it is.
    await complain(goes, 'SPAM', stays.id).expect(201);
    const [first] = await mine(who);
    await post(`complaints/${first.id}/decide`, agent, { outcome: 'WARNED', reason: WHY, warning: 'Please stop writing so often.' }).expect(204);
    const admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    await post(`admin/members/${stays.id}/merge`, admin, { otherId: goes.id, reason: 'Same person' }).expect(204);
    expect((await mine(who)).map((c) => c.about_id)).toEqual([stays.id, stays.id]);
    expect(await mine(goes)).toHaveLength(1);
  });

  it('members to call: five lists that fill themselves; who was called or said no is not called again', async () => {
    const agent = await staffWith(db, secret, ['outreach.work'], 'Agent Calls', 'ALL');
    const on = async (status: string, more: string) => {
      const who = await memberWithSessions(db, secret, { role: 'VENDOR', status });
      if (more) await db.query(`UPDATE users SET ${more} WHERE id = $1`, [who.id]);
      return who;
    };
    const ending = await on('DEMO', `demo_started_at = now() - interval '13 days', demo_ends_at = now() + interval '2 days'`);
    const later = await on('DEMO', `demo_started_at = now(), demo_ends_at = now() + interval '9 days'`);
    const over = await on('DEMO_EXPIRED', `demo_started_at = now() - interval '20 days', demo_ends_at = now() - interval '5 days'`);
    const waiting = await on('PENDING', '');
    const broker = await member('BROKER');
    type Line = { id: string; phone: string | null; steps: object | null; last: { result: string } | null };
    // Other tests have members too: every page.
    const list = async (name: string, all = ''): Promise<Line[]> => {
      const lines: Line[] = [];
      for (;;) {
        const next = lines.at(-1)?.id;
        const { body } = await get(`follow-up?list=${name}&limit=100${all}${next ? `&cursor=${next}` : ''}`, agent).expect(200);
        lines.push(...body.items);
        if (body.items.length < 100) return lines;
      }
    };
    const has = async (name: string, who: Person, all = '') => (await list(name, all)).some((m) => m.id === who.id);
    expect([await has('ENDING', ending), await has('ENDING', later), await has('OVER', over), await has('WAITING', waiting), await has('NEW', broker), await has('NEW', ending)]).toEqual([true, false, true, true, true, false]);
    const line = (await list('NEW')).find((m) => m.id === broker.id)!;
    expect(line.steps).toEqual({ profile: false, first: false, rera: false });
    // Short number in the list; the whole one after a tap, written down.
    expect(line.phone ?? '').not.toMatch(/\d{10}/);
    await post(`care/members/${broker.id}/number`, agent).expect(200);
    // With this right alone the page of a member stays closed.
    await get(`care/members/${broker.id}`, agent).expect(403);
    await get('care/members', agent).expect(403);
    await post(`care/members/${ending.id}/talks`, agent, { kind: 'CALL', result: 'TALKED' }).expect(204);
    expect([await has('ENDING', ending), await has('ENDING', ending, '&everybody=1')]).toEqual([false, true]);
    await post(`care/members/${over.id}/talks`, agent, { kind: 'CALL', result: 'NO' }).expect(204);
    await db.query(`UPDATE member_talks SET created_at = now() - interval '30 days' WHERE user_id = $1`, [over.id]).catch(() => undefined);
    expect(await has('OVER', over)).toBe(false);
    // A promised day: he stands there when it comes.
    await post(`care/members/${waiting.id}/talks`, agent, { kind: 'WHATSAPP', result: 'LATER', again: 1 }).expect(204);
    expect(await has('TODAY', waiting)).toBe(false);
    const { body: numbers } = await get('follow-up/numbers', agent).expect(200);
    expect(Object.keys(numbers)).toEqual(['TODAY', 'ENDING', 'OVER', 'WAITING', 'NEW']);
    const none = await staffWith(db, secret, ['members.view', 'complaints.work', 'tickets.work'], 'Agent None', 'ALL');
    await get('follow-up?list=NEW', none).expect(403);
    expect(await run(as(none, 'STAFF'), (d) => d.$queryRaw`SELECT * FROM app_follow_up('NEW', true)`)).toEqual([]);
  });

  it('longer lists need no more questions to the database', async () => {
    const agent = await staff('outreach.work');
    const queries = async (path: string) => {
      const counts: number[] = [];
      for (let i = 0; i < 3; i++) {
        const spy = vi.spyOn(pg.Client.prototype, 'query');
        await get(path, agent).expect(200);
        counts.push(spy.mock.calls.length);
        spy.mockRestore();
      }
      return Math.min(...counts);
    };
    const add = async () => {
      const [who, other] = [await member('CUSTOMER'), await member('BROKER')];
      await know(who, other);
      await complain(who, 'SPAM', other.id).expect(201);
      await report(who, await put(other.id)).expect(204);
      return (await mine(who))[0].id as string;
    };
    const id = await add();
    const both = async () => [await queries('complaints?view=OPEN&limit=100'), await queries('follow-up?list=NEW&limit=100'), await queries(`complaints/${id}`)];
    const few = await both();
    for (let i = 0; i < 4; i++) await add();
    expect(await both()).toEqual(few);
  });
});
