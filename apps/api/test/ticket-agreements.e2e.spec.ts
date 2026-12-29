import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { writeTest } from '../src/agreements/test-agreements.js';
import { createApp } from '../src/bootstrap.js';
import { encryptText } from '../src/common/crypto.js';
import { DatabaseService, type DbActor } from '../src/database/database.service.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const PROPERTY = { purpose: 'SELL', form: 'HOME', type: null, city: null, area: { en: 'Zanzarda Road', hi: null, gu: null }, bhk: 3, size: 1200, unit: 'SQFT', price: 4_500_000 } as const;
const TERMS = { feeKind: 'PERCENT', fee: 50, days: 90, exclusive: false, words: 'I come along to every visit.' } as const;

/** V4-6: "Support can only read the record in a dispute, with the permission of Super Admin; never the private data of a broker" (Phase 9.11). */
describe('An agreement in a dispute (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let agent: Person;
  let other: Person;
  let giver: Person;
  let taker: Person;
  let city: string;
  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Person) => http().get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const as = (who: { id: string }, role: 'STAFF' | 'BROKER' = 'STAFF'): DbActor => ({ kind: 'member', userId: who.id, role });
  const service = () => app.get(DatabaseService);
  /** An active agreement between two brokers; `off` = the giver keeps the property for himself. */
  const paper = async (off = false, from = giver, to = taker) => {
    const listingId = randomUUID();
    const now = new Date();
    const row = {
      id: listingId, owner_id: from.id, purpose: 'SELL', status: 'LIVE', type_id: '01992000-0000-7000-8000-000000000101', city_id: city, area_text: 'Zanzarda Road', address_encrypted: encryptText(secret, 'listing-address', 'B-402, Shanti Flats'),
      size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, sent_at: now, approved_at: now, live_until: new Date(now.getTime() + 50 * 86_400_000), confirmed_at: now, updated_at: now,
    };
    await db.query(`INSERT INTO listings (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
    const side = (p: Person, name: string) => ({ id: p.id, role: 'BROKER', name });
    await writeTest(service(), side(from, 'Kiran Joshi'), side(to, 'Hitesh Vora'), { terms: { ...TERMS }, as: 'ACTIVE' }, () => Promise.resolve({ data: { kind: 'BROKER_BROKER', listingId }, about: { ...PROPERTY } }));
    if (off) await db.query('UPDATE listings SET off_website = true WHERE id = $1', [listingId]);
    const { rows } = await db.query('SELECT id, number FROM agreements WHERE listing_id = $1', [listingId]);
    return rows[0] as { id: string; number: number };
  };
  const ticketOf = async (who: Person, by = agent) => {
    const { id } = (await post('my-tickets', who, { category: 'OTHER', words: 'He does not pay my part.', page: '/app/agreements', appVersion: '1' }).expect(201)).body as { id: string };
    await post(`tickets/${id}/assign`, by, { to: by.id }).expect(204);
    return id;
  };
  const one = async (id: string, who: Person) => (await get(`tickets/${id}`, who).expect(200)).body;
  const ask = (id: string, number: number, by = agent) => post(`tickets/${id}/agreements`, by, { number, words: 'I have to read what both agreed to.' });

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    city = (await db.query(`SELECT id FROM list_entries WHERE kind = 'CITY' ORDER BY id LIMIT 1`)).rows[0].id;
    admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN', name: 'Owner One' });
    agent = await staffWith(db, secret, ['tickets.work', 'complaints.work', 'members.view'], 'Agent Meena', 'OWN');
    other = await staffWith(db, secret, ['tickets.work'], 'Agent Ravi', 'OWN');
    giver = await memberWithSessions(db, secret, { role: 'BROKER', name: 'Kiran Joshi' });
    taker = await memberWithSessions(db, secret, { role: 'BROKER', name: 'Hitesh Vora' });
  });
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('asked in the ticket, yes of Super Admin for this one, read, written down; closed again with the ticket', async () => {
    const [a, more] = [await paper(), await paper()];
    const id = await ticketOf(giver);
    const nr = `AG-${String(a.number).padStart(5, '0')}`;
    await ask(id, a.number).expect(204);
    let ticket = await one(id, agent);
    expect(ticket).toMatchObject({ sentTo: 'ADMIN', agreements: [{ number: nr, allowed: null, agreementId: null }] });
    const asked = ticket.agreements[0].id as string;
    const look = (by = agent, of = asked, at = id) => post(`tickets/${at}/agreements/${of}/open`, by);
    // Before the yes nothing opens, and no staff member says yes himself.
    expect((await look().expect(404)).body.code).toBe('AGREEMENT_GONE');
    await post(`tickets/${id}/agreements/${asked}/answer`, agent, { allow: true }).expect(403);
    await look(admin).expect(403);
    expect((await one(id, admin)).agreements).toEqual([{ id: asked, number: nr, allowed: null, agreementId: a.id }]);
    await post(`tickets/${id}/agreements/${asked}/answer`, admin, { allow: true }).expect(204);
    await post(`tickets/${id}/agreements/${asked}/answer`, admin, { allow: false }).expect(409);

    const { body } = await look().expect(200);
    expect(body).toMatchObject({ number: nr, kind: 'BROKER_BROKER', state: 'ACTIVE', agreedNo: 1, from: { name: 'Kiran Joshi', role: 'BROKER' }, to: { name: 'Hitesh Vora', role: 'BROKER' }, property: { bhk: 3, price: 4_500_000 } });
    expect(body.versions).toEqual([expect.objectContaining({ no: 1, terms: TERMS })]);
    expect(body.acts.map((e: { what: string }) => e.what)).toEqual(['SENT', 'ACCEPTED']);
    expect(body.acts[0].termsAt).toEqual(expect.any(String));
    // No number, email or address of anybody.
    expect(JSON.stringify(body)).not.toMatch(/@|phone|email|address/i);
    // Only this one, only for who has the ticket.
    await look(other).expect(404);
    const foreign = await ticketOf(taker, other);
    await look(other, asked, foreign).expect(404);
    ticket = await one(id, agent);
    expect(ticket).toMatchObject({ sentTo: null, agreements: [{ allowed: true }] });
    expect(ticket.list.map((m: { event: string | null; internal: boolean }) => [m.event, m.internal])).toEqual(expect.arrayContaining([['AGREEMENT_ASKED', true], ['AGREEMENT_YES', true]]));
    expect((await ask(id, a.number).expect(409)).body.code).toBe('AGREEMENT_OPEN');
    const { rows } = await db.query('SELECT action, actor_user_id AS by FROM audit_logs WHERE entity_id = $1 AND action LIKE $2 ORDER BY created_at', [id, 'ticket.agreement%']);
    expect(rows).toEqual([{ action: 'ticket.agreement_ask', by: agent.id }, { action: 'ticket.agreement_yes', by: admin.id }, { action: 'ticket.agreement_look', by: agent.id }]);
    // The member hears nothing of it.
    expect(JSON.stringify((await get(`my-tickets/${id}`, giver).expect(200)).body)).not.toContain(nr);

    await db.query(`UPDATE tickets SET status = 'CLOSED', closed_at = now() WHERE id = $1`, [id]);
    await look().expect(404);
    await ask(id, more.number).expect(409);
  });

  it('only an agreement of the member who wrote; a "no" opens nothing; what a broker keeps for himself stays hidden', async () => {
    const stranger = await memberWithSessions(db, secret, { role: 'BROKER', name: 'Nita Shah' });
    const [his, foreign] = [await paper(true), await paper(false, stranger, await memberWithSessions(db, secret, { role: 'BROKER' }))];
    const id = await ticketOf(taker);
    for (const number of [foreign.number, 999_999_998]) expect((await ask(id, number).expect(409)).body.code).toBe('AGREEMENT_NOT_HIS');
    await ask(id, 0).expect(400);
    await ask(id, his.number, other).expect(404);
    await ask(id, his.number, taker).expect(403);
    await ask(id, his.number, admin).expect(403);
    const answer = async (allow: boolean) => {
      await ask(id, his.number).expect(204);
      const asked = (await one(id, admin)).agreements.at(-1).id as string;
      await post(`tickets/${id}/agreements/${asked}/answer`, admin, { allow }).expect(204);
      return post(`tickets/${id}/agreements/${asked}/open`, agent);
    };
    expect((await answer(false)).status).toBe(404);
    const opened = await answer(true);
    expect(opened.status).toBe(200);
    expect(opened.body).toMatchObject({ property: null, versions: [{ terms: TERMS }] });
    expect(JSON.stringify(opened.body)).not.toMatch(/Zanzarda|4500000/);
  });

  it('the database says the same: no agreement for staff, no yes of their own, no look by a member, nothing decided twice', async () => {
    const a = await paper();
    const id = await ticketOf(giver);
    const run = <T>(by: DbActor, fn: Parameters<DatabaseService['run']>[1]) => service().run(by, fn) as Promise<T>;
    const make = (by: DbActor, data: object = {}) => run(by, (d) => d.agreementAsk.create({ data: { ticketId: id, agreementId: a.id, number: a.number, askedBy: agent.id, ...data } }));
    expect(await run(as(agent), (d) => d.agreement.count())).toBe(0);
    expect(await run(as(agent), (d) => d.agreementVersion.count())).toBe(0);
    await expect(make(as(agent), { allowed: true, decidedAt: new Date() })).rejects.toThrow();
    await expect(make(as(agent), { agreementId: (await paper()).id })).rejects.toThrow();
    await expect(make(as(giver, 'BROKER'), { askedBy: giver.id })).rejects.toThrow();
    const { id: asked } = (await make(as(agent))) as { id: string };
    expect(await run(as(giver, 'BROKER'), (d) => d.agreementAsk.count())).toBe(0);
    const yes = (by: DbActor, allowed = true) => run<{ count: number }>(by, (d) => d.agreementAsk.updateMany({ where: { id: asked }, data: { allowed, decidedAt: new Date() } }));
    expect((await yes(as(agent))).count).toBe(0);
    const boss: DbActor = { kind: 'member', userId: admin.id, role: 'SUPER_ADMIN' };
    expect((await yes(boss)).count).toBe(1);
    await expect(yes(boss, false)).rejects.toThrow();
    const read = async (by: DbActor) => (await run<{ r: object | null }[]>(by, (d) => d.$queryRaw`SELECT app_agreement_for_staff(${asked}::uuid) AS r`))[0]?.r ?? null;
    expect(await read(as(agent))).toMatchObject({ number: a.number });
    for (const by of [as(other), as(giver, 'BROKER'), boss]) expect(await read(by)).toBeNull();
    // Without the right the same person reads nothing any more.
    await db.query(`UPDATE staff_roles SET rights = array_remove(rights, 'tickets.work') WHERE id = (SELECT staff_role_id FROM users WHERE id = $1)`, [agent.id]);
    expect(await read(as(agent))).toBeNull();
  });

  it('Super Admin opens those of the test accounts by themselves, answers what they sent on, and never has one himself; staff see none of them', async () => {
    const { rows: people } = await db.query(`SELECT (SELECT id FROM users WHERE is_test AND role = 'BROKER' ORDER BY id LIMIT 1) AS broker, (SELECT u.id FROM users u JOIN staff_roles r ON r.id = u.staff_role_id WHERE u.is_test AND 'tickets.work' = ANY (r.rights) ORDER BY u.id LIMIT 1) AS staff`);
    const { broker, staff } = people[0] as { broker: string; staff: string };
    const make = async (status: string, has: string | null) => {
      const id = randomUUID();
      await db.query(`INSERT INTO tickets (id, user_id, category, status, assigned_to, escalated_to, escalated_at, asked_at, due_at, updated_at) VALUES ($1, $2, 'OTHER', $3, $4, $5, $6, now() - interval '900 days', now() + interval '1 day', now())`, [id, broker, status, has, has && 'ADMIN', has && new Date()]);
      return id;
    };
    const [sent, free] = [await make('OPEN', staff), await make('NEW', null)];
    const boss = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN' });
    const ids = async (query: string, who: Person) => (await get(`tickets?view=ANY&limit=20${query}`, who).expect(200)).body.items.map((t: { id: string }) => t.id) as string[];
    const all = async (query: string) => (await db.query('SELECT count(*)::int AS n FROM tickets WHERE is_test AND id = ANY ($1)', [await ids(query, boss)])).rows[0].n;
    expect(await all('')).toBe(0);
    expect(await ids('&test=1', boss)).toEqual(expect.arrayContaining([sent, free]));
    expect(await all('&test=1')).toBe((await ids('&test=1', boss)).length);
    expect((await get('tickets/numbers?test=1', boss).expect(200)).body.sent).toBeGreaterThan(0);
    const reader = await staffWith(db, secret, ['tickets.work', 'tickets.lead', 'complaints.work'], 'Lead Asha', 'ALL');
    expect(await ids('&test=1', reader)).toEqual([]);
    await get(`tickets/${sent}`, reader).expect(404);
    await get('complaints?view=OPEN&test=1', boss).expect(200);
    await get('complaints/numbers?test=1', boss).expect(200);

    expect(await one(sent, boss)).toMatchObject({ test: true, assigned: { id: staff } });
    await post(`tickets/${sent}/send-on`, boss, { to: null, words: 'Tell him we look at it.' }).expect(204);
    expect(await one(sent, boss)).toMatchObject({ sentTo: null, assigned: { id: staff } });
    // The test staff keep them: also a free one never becomes his.
    await post(`tickets/${free}/answer`, boss, { words: 'We look at it.', after: 'OPEN' }).expect(200);
    expect(await one(free, boss)).toMatchObject({ status: 'OPEN', assigned: null });
    await post(`tickets/${free}/assign`, boss, { to: boss.id }).expect(404);
    await db.query('DELETE FROM tickets WHERE id = ANY ($1)', [[sent, free]]);
  });
});
