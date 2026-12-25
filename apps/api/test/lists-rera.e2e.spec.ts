import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { LiveEvents } from '../src/live/live-events.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;

// The lists of Super Admin (P1 Master data, V3-1) and the RERA badge (P1 Members, V5-21); Phase 2.6.
describe('Lists and RERA badge (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let config: ReturnType<typeof testConfig>;
  let admin: Person;
  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Person = admin) => http().get(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '');
  const post = (path: string, body: object = {}, who: Person = admin) => http().post(`/api/v1/${path}`).set('Cookie', who.cookies[0] ?? '').send(body);
  const stale = (minutes: number, who = admin) => db.query(`UPDATE sessions SET two_factor_verified_at = now() - make_interval(mins => $2) WHERE user_id = $1`, [who.id, minutes]);
  const word = () => randomUUID().replace(/[^a-z]/g, '').slice(0, 8).padEnd(8, 'x');
  const reraNo = () => `PR/GJ/JUNAGADH/RAA${String(randomInt(0, 1e9)).padStart(9, '0')}`;
  const builder = (role = 'BUILDER', status = 'ACTIVE') => memberWithSessions(db, config.hashSecret, { role, status });
  const reraOf = async (who: Person) => (await get('account/profile', who).expect(200)).body.rera;
  const rowOf = async (who: Person, view = 'waiting') => {
    const id = (await db.query('SELECT id FROM rera_numbers WHERE user_id = $1 ORDER BY id DESC LIMIT 1', [who.id])).rows[0].id as string;
    const items = (await get(`admin/rera?view=${view}&limit=100${view === 'waiting' ? '&end=1' : ''}`).expect(200)).body.items as { id: string }[];
    return { id, row: items.find((r) => r.id === id) };
  };
  const count = async (path: string) => {
    const spy = vi.spyOn(pg.Client.prototype, 'query');
    await get(path).expect(200);
    const n = spy.mock.calls.length;
    spy.mockRestore();
    return n;
  };

  beforeAll(async () => {
    config = testConfig();
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, config.hashSecret, { role: 'SUPER_ADMIN', name: 'Owner One' });
  });
  beforeEach(() => stale(0));
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('starts with the PDF: property types, vendor categories, Junagadh; no area made up', async () => {
    const names = async (kind: string) => ((await get(`admin/lists?kind=${kind}&limit=100`).expect(200)).body.items as { en: string }[]).map((e) => e.en);
    expect((await names('PROPERTY')).slice(0, 9)).toEqual(['Flat', 'House', 'Bungalow', 'Plot', 'Land', 'Farm', 'Shop', 'Office', 'Factory']);
    expect((await names('VENDOR')).slice(0, 13)).toHaveLength(13);
    // By name: other test files leave their own made-up cities in the same database.
    const city = (await get('admin/lists?kind=CITY&limit=100').expect(200)).body.items.find((e: { en: string }) => e.en === 'Junagadh');
    expect(city).toMatchObject({ en: 'Junagadh', hi: 'जूनागढ़', gu: 'જૂનાગઢ', shown: true });
    await get('admin/lists').expect(400);
    await get('admin/lists?kind=COUNTRY').expect(400);
  });

  it('add, rename, take out and bring back; the same name once; everything in the change log; nothing is deleted', async () => {
    const en = `Zz${word()}`;
    await post('admin/lists', { kind: 'CITY', en: 'x' }).expect(400);
    await post('admin/lists', { kind: 'CITY', en, hidden: true }).expect(400);
    await post('admin/lists', { kind: 'CITY', en: `  ${en}  `, gu: 'વેરાવળ' }).expect(204);
    expect((await post('admin/lists', { kind: 'CITY', en: en.toUpperCase() }).expect(409)).body.code).toBe('LIST_NAME_USED');
    // The same word in another list is fine.
    await post('admin/lists', { kind: 'VENDOR', en }).expect(204);
    const { id } = (await db.query(`SELECT id FROM list_entries WHERE kind = 'CITY' AND name_en = $1`, [en])).rows[0];
    await post(`admin/lists/${id}`, { en: `${en} New`, hi: 'वेरावल' }).expect(204);
    expect((await get(`admin/lists/${id}`).expect(200)).body).toEqual({ id, kind: 'CITY', en: `${en} New`, hi: 'वेरावल', gu: null, shown: true, areas: 0 });
    expect((await post(`admin/lists/${id}`, { en: 'junagadh' }).expect(409)).body.code).toBe('LIST_NAME_USED');
    await post(`admin/lists/${id}/remove`).expect(204);
    await post(`admin/lists/${id}/remove`).expect(409);
    expect((await get(`admin/lists/${id}`).expect(200)).body.shown).toBe(false);
    await post(`admin/lists/${id}/back`).expect(204);
    const log = (await get('admin/audit?group=settings&limit=10').expect(200)).body.items.slice(0, 5) as { action: string; facts: object[] }[];
    expect(log.map((l) => l.action)).toEqual(['list.back', 'list.remove', 'list.change', 'list.add', 'list.add']);
    expect(log[2]?.facts).toEqual([{ what: 'entry', role: null, from: en, to: `${en} New` }]);
    expect((await post(`admin/lists/${randomUUID()}`, { en: 'Nothing' }).expect(409)).body.code).toBe('LIST_ENTRY_GONE');
    await get(`admin/lists/${randomUUID()}`).expect(404);
  });

  it('areas lie in a city: the same name in two cities, never twice in one, never without a city', async () => {
    const cities: string[] = [];
    for (const en of [`Aa${word()}`, `Bb${word()}`]) {
      await post('admin/lists', { kind: 'CITY', en }).expect(204);
      cities.push((await db.query(`SELECT id FROM list_entries WHERE name_en = $1`, [en])).rows[0].id as string);
    }
    for (const parentId of cities) await post('admin/lists', { kind: 'AREA', parentId, en: 'Station Road' }).expect(204);
    await post('admin/lists', { kind: 'AREA', parentId: cities[0], en: 'station road' }).expect(409);
    await post('admin/lists', { kind: 'AREA', en: 'Nowhere' }).expect(409);
    const flat = (await db.query(`SELECT id FROM list_entries WHERE name_en = 'Flat'`)).rows[0].id;
    await post('admin/lists', { kind: 'AREA', parentId: flat, en: 'In a flat' }).expect(409);
    const list = (await get(`admin/lists?kind=AREA&parentId=${cities[0]}`).expect(200)).body;
    expect(list).toMatchObject({ total: 1, items: [{ en: 'Station Road', kind: 'AREA' }] });
    expect((await get(`admin/lists/${cities[0]}`).expect(200)).body.areas).toBe(1);
    // Two at the same moment: one of them.
    const both = await Promise.all([1, 2].map(() => post('admin/lists', { kind: 'AREA', parentId: cities[1], en: 'Twice' })));
    expect(both.map((r) => r.status).sort()).toEqual([204, 409]);
  });

  it('RERA: only builder and developer; one at a time; the badge after a check; the member hears it live', async () => {
    const m = await builder();
    const number = reraNo();
    expect(await reraOf(m)).toEqual({ verified: null, waiting: null, refused: null });
    for (const bad of ['123', 'no digits here', 'PR/GJ/<b>1</b>', `PR${'1'.repeat(90)}`]) await post('account/rera/ask', { number: bad }, m).expect(400);
    await post('account/rera/ask', { number: ` ${number.toLowerCase().replaceAll('/', ' / ')} ` }, m).expect(204);
    expect(await reraOf(m)).toEqual({ verified: null, waiting: number, refused: null });
    expect((await post('account/rera/ask', { number: reraNo() }, m).expect(409)).body.code).toBe('RERA_WAITING');
    for (const role of ['CUSTOMER', 'BROKER', 'VENDOR']) {
      const other = await builder(role);
      await post('account/rera/ask', { number: reraNo() }, other).expect(403);
      expect(await reraOf(other)).toBeNull();
    }
    await post('account/rera/ask', { number: reraNo() }, await builder('BUILDER', 'PENDING')).expect(403);
    const { id, row } = await rowOf(m);
    expect(row).toMatchObject({ number, role: 'BUILDER', otherAccount: false, outcome: null });
    await stale(6);
    expect((await post(`admin/rera/${id}/approve`).expect(403)).body.code).toBe('TWO_FACTOR_REQUIRED');
    await stale(0);
    const told: string[] = [];
    const off = app.get(LiveEvents).bus.subscribe(m.id, (e) => told.push(e));
    await post(`admin/rera/${id}/approve`).expect(204);
    off();
    expect(told).toEqual(['account']);
    expect((await post(`admin/rera/${id}/approve`).expect(409)).body.code).toBe('RERA_GONE');
    expect((await post('account/rera/ask', { number }, m).expect(409)).body.code).toBe('RERA_SAME');
    expect((await get(`admin/members/${m.id}`).expect(200)).body).toMatchObject({ rera: { verified: number, waiting: null }, history: [{ action: 'member.rera_give' }] });
    const log = (await get('admin/audit?group=members').expect(200)).body.items[0];
    expect(log).toMatchObject({ action: 'member.rera_give', facts: [{ what: 'rera', from: null, to: number }] });

    // A new number: the old badge stays until the new one is checked.
    const next = reraNo();
    await post('account/rera/ask', { number: next }, m).expect(204);
    expect(await reraOf(m)).toEqual({ verified: number, waiting: next, refused: null });
    await post(`admin/rera/${(await rowOf(m)).id}/approve`).expect(204);
    expect(await reraOf(m)).toEqual({ verified: next, waiting: null, refused: null });
    // Taken away again, with a reason the member reads.
    const last = (await rowOf(m, 'decided')).id;
    await post(`admin/rera/${last}/remove`, {}).expect(400);
    await post(`admin/rera/${last}/remove`, { reason: 'Registration ended' }).expect(204);
    expect(await reraOf(m)).toEqual({ verified: null, waiting: null, refused: { number: next, reason: 'Registration ended' } });
  });

  it('RERA: refused, taken back; the number of another account: marked, one badge only; one RERA = one demo gets a red mark', async () => {
    const [a, b] = [await builder(), await builder('DEVELOPER', 'DEMO')];
    const number = reraNo();
    for (const m of [a, b]) await db.query(`INSERT INTO demo_grants (id, user_id, phone_hash, email_hash) VALUES ($1, $2, $3, $4)`, [randomUUID(), m.id, randomUUID(), randomUUID()]);
    await post('account/rera/ask', { number }, a).expect(204);
    await post('account/rera/ask', { number }, b).expect(204);
    const flags = async (m: Person) => (await db.query('SELECT review_flags, status FROM users WHERE id = $1', [m.id])).rows[0];
    expect(await flags(a)).toEqual({ review_flags: [], status: 'ACTIVE' });
    // Only a mark: Super Admin decides, the running demo goes on.
    expect(await flags(b)).toEqual({ review_flags: ['RERA_USED_DEMO'], status: 'DEMO' });
    const [ra, rb] = [await rowOf(a), await rowOf(b)];
    expect([ra.row, rb.row]).toMatchObject([{ otherAccount: true }, { otherAccount: true }]);
    const both = await Promise.all([ra.id, rb.id].map((id) => post(`admin/rera/${id}/approve`)));
    expect(both.map((r) => r.status).sort()).toEqual([204, 409]);
    expect(both.find((r) => r.status === 409)?.body.code).toBe('RERA_TAKEN');

    const c = await builder();
    await post('account/rera/ask', { number: reraNo() }, c).expect(204);
    await post(`admin/rera/${(await rowOf(c)).id}/refuse`, { reason: 'Not on the RERA site' }).expect(204);
    expect((await reraOf(c)).refused.reason).toBe('Not on the RERA site');
    await post('account/rera/ask', { number: reraNo() }, c).expect(204);
    await post('account/rera/take-back', {}, c).expect(204);
    expect((await post('account/rera/take-back', {}, c).expect(409)).body.code).toBe('RERA_GONE');
  });

  it('RERA give again: the same number without the member; never with something newer or when another account has the badge', async () => {
    const m = await builder();
    const number = reraNo();
    const give = async (n: string, who: Person) => {
      await post('account/rera/ask', { number: n }, who).expect(204);
      const { id } = await rowOf(who);
      await post(`admin/rera/${id}/approve`).expect(204);
      return id;
    };
    const id = await give(number, m);
    expect((await post(`admin/rera/${id}/again`).expect(409)).body.code).toBe('RERA_GONE');
    expect(await rowOf(m, 'decided')).toMatchObject({ row: { canGiveAgain: false } });
    await post(`admin/rera/${id}/remove`, { reason: 'By mistake' }).expect(204);
    expect(await rowOf(m, 'decided')).toMatchObject({ row: { outcome: 'REMOVED', canGiveAgain: true } });
    // A number sent and taken back by the member changes nothing; a waiting one does.
    await post('account/rera/ask', { number }, m).expect(204);
    expect((await post(`admin/rera/${id}/again`).expect(409)).body.code).toBe('RERA_GONE');
    await post('account/rera/take-back', {}, m).expect(204);
    // Two taps at the same moment: one badge.
    const both = await Promise.all([1, 2].map(() => post(`admin/rera/${id}/again`)));
    expect(both.map((r) => r.status).sort()).toEqual([204, 409]);
    expect(await reraOf(m)).toEqual({ verified: number, waiting: null, refused: null });
    const rows = (await db.query('SELECT status, reason FROM rera_numbers WHERE user_id = $1 ORDER BY id', [m.id])).rows;
    expect(rows).toEqual([{ status: 'REMOVED', reason: 'By mistake' }, { status: 'CANCELLED', reason: null }, { status: 'VERIFIED', reason: null }]);
    expect((await get(`admin/members/${m.id}`).expect(200)).body.history[0]).toMatchObject({ action: 'member.rera_give' });

    // Meanwhile another account got the badge of this number.
    const last = (await rowOf(m, 'decided')).id;
    await post(`admin/rera/${last}/remove`, { reason: 'Moved to the other firm' }).expect(204);
    await give(number, await builder());
    expect((await post(`admin/rera/${last}/again`).expect(409)).body.code).toBe('RERA_TAKEN');
  });

  it('staff: only with the right "Check RERA numbers"; never the lists', async () => {
    const staff = async (key: string) => {
      const s = await memberWithSessions(db, config.hashSecret, { role: 'STAFF' });
      await db.query('UPDATE users SET staff_role_id = (SELECT id FROM staff_roles WHERE key = $2) WHERE id = $1', [s.id, key]);
      return s;
    };
    const [officer, agent] = [await staff('verification'), await staff('support')];
    await get('admin/rera', officer).expect(200);
    await get('admin/rera', agent).expect(403);
    await get('admin/lists?kind=CITY', officer).expect(403);
    const m = await builder();
    await post('account/rera/ask', { number: reraNo() }, m).expect(204);
    await post(`admin/rera/${(await rowOf(m)).id}/approve`, {}, officer).expect(204);
    expect((await reraOf(m)).verified).not.toBeNull();
  });

  it('the lists ask the database the same number of questions for 10 and for 20 rows (no N+1)', async () => {
    for (let i = 0; i < 12; i++) await post('account/rera/ask', { number: reraNo() }, await builder()).expect(204);
    await new Promise((r) => setTimeout(r, 300));
    for (const path of ['admin/rera?', 'admin/lists?kind=VENDOR&']) expect(await count(`${path}limit=20`)).toBe(await count(`${path}limit=10`));
  });
});
