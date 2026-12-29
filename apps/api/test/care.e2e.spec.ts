import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';
import { DatabaseService, type DbActor } from '../src/database/database.service.js';
import { memberWithSessions, staffWith } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
const DAY = 86_400_000;
const CITY = randomUUID();
const FLAT = '01992000-0000-7000-8000-000000000101';
const TEST = { agent: '01992900-0000-7000-8000-000000000006' };

describe('Support about one member (Phase 9.5, e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let secret: string;
  let admin: Person;
  let agent: Person;
  const get = (path: string, who: Person) => request(app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, who: Person, body: object = {}) => request(app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
  const as = (who: { id: string }): DbActor => ({ kind: 'member', userId: who.id, role: 'STAFF' });
  const service = () => app.get(DatabaseService);
  const member = async (role = 'CUSTOMER', name = `Kiran ${randomUUID().slice(0, 8)}`) => {
    const who = await memberWithSessions(db, secret, { role, name });
    const phone = `9${String(randomInt(0, 1e9)).padStart(9, '0')}`;
    await db.query(`UPDATE users SET city = 'Junagadh', phone_hash = $2, phone_encrypted = $3 WHERE id = $1`, [who.id, keyedHash(secret, 'phone', `+91${phone}`), encryptText(secret, 'phone', `+91${phone}`)]);
    const { email } = (await db.query('SELECT email FROM users WHERE id = $1', [who.id])).rows[0] as { email: string };
    return { ...who, phone, email, name };
  };
  const put = async (who: { id: string }, more: object = {}): Promise<string> => {
    const row = {
      id: randomUUID(), owner_id: who.id, purpose: 'SELL', status: 'LIVE', type_id: FLAT, city_id: CITY, area_text: 'Zanzarda Road', address_encrypted: encryptText(secret, 'listing-address', 'B-402, Shanti Flats'),
      size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, sent_at: new Date(Date.now() - 5 * DAY), approved_at: new Date(), live_until: new Date(Date.now() + 50 * DAY), confirmed_at: new Date(), updated_at: new Date(), ...more,
    };
    await db.query(`INSERT INTO listings (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
    return row.id;
  };
  const ask = (from: { id: string }, listing: string, to: { id: string }) => db.query('INSERT INTO enquiries (id, listing_id, from_id, to_id) VALUES ($1, $2, $3, $4)', [randomUUID(), listing, from.id, to.id]);
  const found = async (q: string, who = agent) => ((await get(`care/members?limit=100&q=${encodeURIComponent(q)}`, who).expect(200)).body.items as { id: string }[]).map((m) => m.id);
  const one = async (id: string, who = agent) => (await get(`care/members/${id}`, who).expect(200)).body;
  const talks = async (id: string, who = agent) => (await get(`care/members/${id}/talks`, who).expect(200)).body.items;

  beforeAll(async () => {
    const config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    secret = config.hashSecret;
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, secret, { role: 'SUPER_ADMIN', name: 'Owner One' });
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [CITY, `Care ${CITY.slice(0, 6)}`]);
    agent = await staffWith(db, secret, ['members.view', 'tickets.work'], 'Agent Meena', 'OWN');
  });
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('search: name, whole phone, whole email, ticket number, link of a property, name of the shop; a part of a phone or email finds nobody', async () => {
    const who = await member('VENDOR');
    await db.query('INSERT INTO vendor_shops (id, user_id, name, address, updated_at) VALUES (gen_random_uuid(), $1, $2, $3, now())', [who.id, `Lamp ${who.id.slice(0, 8)}`, 'Zanzarda Road']);
    const listing = await put(who);
    const ticket = (await post('my-tickets', who, { category: 'LISTING', words: 'It does not open.' }).expect(201)).body as { number: number };
    for (const q of [who.name.toUpperCase(), who.phone, `+91 ${who.phone.slice(0, 5)} ${who.phone.slice(5)}`, who.email, String(ticket.number), `#${ticket.number}`, `https://aangan.example/property/${listing}`, `lamp ${who.id.slice(0, 8)}`]) expect([q, await found(q)]).toEqual([q, [who.id]]);
    for (const q of [who.phone.slice(0, 8), who.email.slice(0, 14), `${who.email.slice(0, 14)}@example.com`]) expect(await found(q)).toEqual([]);
    // Without the right for tickets their numbers find nobody.
    expect(await found(String(ticket.number), await staffWith(db, secret, ['members.view']))).toEqual([]);
  });

  it('the list: phone and email are short for staff, in full for Super Admin; filters; never somebody of the team', async () => {
    const who = await member('BUILDER');
    const line = (await get(`care/members?q=${who.phone}&role=BUILDER&status=ACTIVE`, agent).expect(200)).body.items[0];
    expect(line).toMatchObject({ id: who.id, fullName: who.name, role: 'BUILDER', city: 'Junagadh', status: 'ACTIVE' });
    expect(JSON.stringify(line)).not.toMatch(new RegExp(`${who.phone.slice(2, 6)}|${who.email}`));
    expect((await get(`care/members?q=${who.phone}&role=BROKER`, agent).expect(200)).body.items).toEqual([]);
    expect((await get(`care/members?q=${who.phone}`, admin).expect(200)).body.items[0]).toMatchObject({ email: who.email, phone: `+91 ${who.phone.slice(0, 5)} ${who.phone.slice(5)}` });
    expect(await found('Agent Meena')).toEqual([]);
    await get(`care/members/${admin.id}`, agent).expect(404);
    await get('care/members', who).expect(403);
  });

  it('one member: account, properties that were sent, what he asked, his tickets; the number only by "Show number", which is written down', async () => {
    const [who, owner] = [await member(), await member('CUSTOMER')];
    const sold = await put(who, { status: 'SOLD', sold_at: new Date() });
    await put(who, { status: 'DRAFT', live_until: null, approved_at: null, sent_at: null, confirmed_at: null });
    const asked = await put(owner);
    await ask(who, asked, owner);
    const ticket = (await post('my-tickets', who, { category: 'LOGIN', words: 'The code does not come.' }).expect(201)).body as { id: string; number: number };
    const page = await one(who.id);
    expect(page).toMatchObject({
      id: who.id, status: 'ACTIVE', twoFactorOn: false, devicesLoggedIn: 1,
      listings: { total: 1, items: [{ id: sold, status: 'SOLD', price: 4_500_000, area: { en: 'Zanzarda Road' } }] },
      enquiries: { total: 1, items: [{ listing: { id: asked }, status: 'NEW' }] },
      tickets: { total: 1, items: [{ id: ticket.id, number: ticket.number, category: 'LOGIN', status: 'NEW' }] },
    });
    expect(page.lastSeenAt).toBeTruthy();
    // No address of a property, no phone, no whole email, nothing of a session.
    expect(JSON.stringify(page)).not.toMatch(new RegExp(`Shanti|${who.phone.slice(2, 6)}|${who.email}|${owner.name}|token|address`, 'i'));
    expect((await post(`care/members/${who.id}/number`, agent).expect(200)).body).toEqual({ phone: `+91 ${who.phone.slice(0, 5)} ${who.phone.slice(5)}` });
    const [log] = (await get('admin/audit?group=members&limit=20', admin).expect(200)).body.items;
    expect(log).toMatchObject({ action: 'member.phone_show', by: { id: agent.id }, on: { id: who.id } });
    // Somebody who works on no tickets does not see that there are some.
    expect((await one(who.id, await staffWith(db, secret, ['members.view']))).tickets).toBeNull();
  });

  it('nothing private of a broker: not his customers, his diary, the stock he keeps off the website, nor that somebody asked him', async () => {
    const [broker, buyer] = [await member('BROKER'), await member()];
    await post('broker/customers', broker, { name: 'Zaverchand Meghani', phone: '9825011111', purpose: 'SELL', typeId: FLAT, areaText: 'Zanzarda Road', bhk: 3, max: 4_500_000 }).expect(200);
    const [hidden, shown] = [await put(broker, { off_website: true }), await put(broker)];
    await ask(buyer, shown, broker);
    const page = await one(broker.id);
    expect(page.listings).toMatchObject({ total: 1, items: [{ id: shown }] });
    expect(JSON.stringify(page)).not.toMatch(/Zaverchand|9825011111/);
    expect((await one(buyer.id)).enquiries).toEqual({ total: 0, items: [] });
    expect(await found(`https://aangan.example/property/${hidden}`)).toEqual([]);
    expect(await found('Zaverchand')).toEqual([]);
    // The database says the same, whatever the server asks.
    const counts = await service().run(as(agent), async (d) => [await d.brokerCustomer.count(), await d.brokerNote.count(), await d.brokerProperty.count(), await d.enquiry.count(), await d.projectLead.count(), await d.land.count(), await d.session.count({ where: { userId: broker.id } }), await d.listing.count({ where: { id: hidden } })]);
    expect(counts).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    await expect(service().run(as(agent), (d) => d.listing.updateMany({ where: { id: shown }, data: { price: 1 } })).then((r) => r.count)).resolves.toBe(0);
  });

  it('notes and calls: who, when, the result and the day to call again; the member never sees them; nobody changes them', async () => {
    const who = await member();
    const path = `care/members/${who.id}/talks`;
    await post(path, agent, { kind: 'NOTE' }).expect(400);
    await post(path, agent, { kind: 'CALL' }).expect(400);
    await post(path, agent, { kind: 'CALL', result: 'TALKED', words: 'x' }).expect(400);
    await post(path, agent, { kind: 'NOTE', words: 'Speaks Gujarati,\nbest after 5 PM.' }).expect(204);
    await post(path, admin, { kind: 'CALL', result: 'LATER', again: 3 }).expect(204);
    const list = await talks(who.id);
    const day = new Date(Date.now() + 5.5 * 3_600_000 + 3 * DAY).toISOString().slice(0, 10);
    expect(list).toMatchObject([{ kind: 'CALL', result: 'LATER', words: null, againOn: day, by: 'Owner One' }, { kind: 'NOTE', result: null, words: 'Speaks Gujarati,\nbest after 5 PM.', againOn: null, by: 'Agent Meena' }]);
    expect(await talks(who.id, admin)).toHaveLength(2);
    expect((await db.query('SELECT words_encrypted FROM member_talks WHERE user_id = $1', [who.id])).rows.map((r) => String(r.words_encrypted)).join()).not.toContain('Gujarati');
    const log = (await get('admin/audit?group=members&limit=10', admin).expect(200)).body.items;
    expect(log.slice(0, 2).map((l: { action: string }) => l.action)).toEqual(['member.call', 'member.note']);
    expect(JSON.stringify(log)).not.toContain('Gujarati');
    await get(path, who).expect(403);
    await post(path, agent, { kind: 'NOTE', words: 'About nobody' }).expect(204);
    await post(`care/members/${admin.id}/talks`, agent, { kind: 'NOTE', words: 'About the boss' }).expect(404);
    // In the database: the member finds nothing, nobody changes or deletes, nobody writes in the name of another, and staff without the right read nothing.
    expect(await service().run({ kind: 'member', userId: who.id, role: 'CUSTOMER' }, (d) => d.memberTalk.count())).toBe(0);
    await expect(service().run(as(agent), (d) => d.memberTalk.updateMany({ data: { result: null } }))).rejects.toThrow();
    await expect(service().run(as(agent), (d) => d.memberTalk.deleteMany({}))).rejects.toThrow();
    await expect(service().run(as(agent), (d) => d.memberTalk.create({ data: { userId: who.id, byId: admin.id, kind: 'CALL', result: 'NO' } }))).rejects.toThrow();
    expect(await service().run(as(await staffWith(db, secret, ['tickets.work'])), (d) => d.memberTalk.count())).toBe(0);
  });

  it('test staff see only test members, real staff only real ones', async () => {
    const real = await member();
    const test = (await db.query(`SELECT id FROM users WHERE full_name = 'Test Customer 2'`)).rows[0].id as string;
    expect(await found('Test Customer 2')).not.toContain(test);
    await get(`care/members/${test}`, agent).expect(404);
    const seen = (id: string) => service().run(as({ id: TEST.agent }), async (d) => [await d.user.count({ where: { id } }), (await d.$queryRaw<unknown[]>`SELECT * FROM app_member_facts(ARRAY[${id}]::uuid[])`).length, (await d.$queryRaw<unknown[]>`SELECT * FROM app_member_devices(${id}::uuid)`).length]);
    expect((await seen(test)).slice(0, 2)).toEqual([1, 1]);
    expect(await seen(real.id)).toEqual([0, 0, 0]);
    await expect(service().run(as({ id: TEST.agent }), (d) => d.memberTalk.create({ data: { userId: real.id, byId: TEST.agent, kind: 'CALL', result: 'NO' } }))).rejects.toThrow();
  });

  it('a longer list and a fuller page need no more questions to the database', async () => {
    const who = await member();
    // The fewest of three: something that still runs after the request before (a live event) may fall into one of them.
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
    await put(who);
    const both = async () => [await queries('care/members?limit=50'), await queries(`care/members/${who.id}`)];
    const few = await both();
    for (let i = 0; i < 4; i++) {
      await member();
      await put(who);
      await post('my-tickets', who, { category: 'LOGIN', words: 'Once more the same.' }).expect(201);
    }
    expect(await both()).toEqual(few);
  });
});
