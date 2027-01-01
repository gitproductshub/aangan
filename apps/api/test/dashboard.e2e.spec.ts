import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { encryptText } from '../src/common/crypto.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;
interface Line {
  id: string;
  kind: string;
  memberId: string;
  at: string;
}

// Super Admin's Home (P1 Dashboard; Phase 2.7). Other test files write members in the same database at the same time, so
// numbers are compared as "at least" or inside one city of this run.
describe('Super Admin dashboard (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let config: ReturnType<typeof testConfig>;
  let admin: Person;
  let staff: Person;
  const letters = (n: number) => randomUUID().replace(/[^a-z]/g, '').padEnd(n, 'x').slice(0, n);
  /** A city nobody else has: "Zq...". */
  const city = `Zq${letters(8)}`;
  const people = {} as Record<'waiting' | 'refused' | 'rera' | 'phone' | 'closed' | 'soon' | 'later' | 'over', Person>;
  const items = { rera: randomUUID(), phone: randomUUID(), closed: randomUUID() };
  const get = (path: string, who: Person = admin) => request(app.getHttpServer()).get(`/api/v1/admin/${path}`).set('Cookie', who.cookies[0] ?? '');
  const set = (who: Person, sql: string) => db.query(`UPDATE users SET ${sql} WHERE id = $1`, [who.id]);
  /** Every line of the to-do list, page by page. */
  const allTodo = async (kind = ''): Promise<Line[]> => {
    const lines: Line[] = [];
    for (let cursor: string | null = ''; cursor !== null; ) {
      const page: { items: Line[]; nextCursor: string | null } = (await get(`todo?limit=100${kind && `&kind=${kind}`}${cursor && `&cursor=${cursor}`}`).expect(200)).body;
      lines.push(...page.items);
      cursor = page.nextCursor;
    }
    return lines;
  };

  beforeAll(async () => {
    config = testConfig({ RATE_LIMIT_PER_ACCOUNT: '100000', RATE_LIMIT_PER_IP: '100000' });
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, config.hashSecret, { role: 'SUPER_ADMIN', name: 'Owner One' });
    staff = await memberWithSessions(db, config.hashSecret, { role: 'STAFF', name: 'Meena Staff' });
    const make = (role: string, status: string, name: string) => memberWithSessions(db, config.hashSecret, { role, status, name });
    people.waiting = await make('BROKER', 'PENDING', 'Bhavesh Waiting');
    people.refused = await make('BROKER', 'PENDING', 'Refused Person');
    people.rera = await make('BUILDER', 'ACTIVE', 'Somnath Builders');
    people.phone = await make('VENDOR', 'SUSPENDED', 'Shiv Electric');
    people.closed = await make('BROKER', 'CLOSED', 'Closed Person');
    people.soon = await make('BROKER', 'DEMO', 'Demo Soon');
    people.later = await make('BROKER', 'DEMO', 'Demo Later');
    people.over = await make('BROKER', 'DEMO', 'Demo Over');
    for (const [i, who] of Object.values(people).entries()) await db.query('UPDATE users SET city = $2 WHERE id = $1', [who.id, i === 0 ? city.toLowerCase() : city]);
    await set(people.waiting, `created_at = now() - interval '9 days'`);
    await set(people.refused, `rejected_at = now()`);
    await set(people.soon, `demo_ends_at = now() + interval '1 day'`);
    await set(people.later, `demo_ends_at = now() + interval '4 days'`);
    await set(people.over, `demo_ends_at = now() - interval '1 hour'`);
    await db.query(`INSERT INTO rera_numbers (id, user_id, number, created_at) VALUES ($1, $2, $3, now() - interval '8 days')`, [items.rera, people.rera.id, `PR/GJ/${letters(12).toUpperCase()}`]);
    const sealed = encryptText(config.hashSecret, 'phone', '+919800000001');
    for (const [id, who] of [[items.phone, people.phone], [items.closed, people.closed]] as const) {
      await db.query(`INSERT INTO phone_changes (id, user_id, old_phone_encrypted, new_phone_hash, new_phone_encrypted, created_at) VALUES ($1, $2, $3, $4, $3, now() - interval '7 days')`, [id, who.id, sealed, letters(20)]);
    }
  });
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('the numbers: demo that is over counts as ended, a city in other capitals is one city, 30 days for the chart', async () => {
    const d = (await get('dashboard').expect(200)).body;
    expect(d.cities.length).toBeGreaterThan(0);
    const members = (await get('members/summary').expect(200)).body;
    expect(d.roles.BROKER).toBeGreaterThanOrEqual(6);
    expect(Object.values<number>(d.roles).reduce((a, b) => a + b, 0)).toBe(d.total);
    expect(d.cities.reduce((n: number, c: { members: number }) => n + c.members, 0) + d.otherCities).toBe(d.total);
    expect(Math.abs(members.total - d.total)).toBeLessThan(100);
    expect(d.demo.running).toBeGreaterThanOrEqual(2);
    expect(d.demo.ended).toBeGreaterThanOrEqual(1);
    expect(d.demo.ending).toBeLessThan(d.demo.running);
    expect(d.held).toBeGreaterThanOrEqual(1);
    expect(d.joined).toHaveLength(30);
    expect(d.joined.at(-1).day).toBe(new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10));
    // "New this week" and the last 7 days of the chart are the same days (India time).
    expect(d.joined.slice(-7).reduce((n: number, j: { members: number }) => n + j.members, 0)).toBe(d.newThisWeek);
    expect(d.newest).toHaveLength(5);
    expect(d.newest[0].email).toMatch(/^[^•]+@/);
  });

  it('members of one city, also typed in other capitals; not a city = refused', async () => {
    expect((await get(`members?city=${city.toUpperCase()}`).expect(200)).body.total).toBe(8);
    expect((await get(`members?city=${city}&status=DEMO`).expect(200)).body.total).toBe(2);
    await get('members?city=1').expect(400);
  });

  it('to do: what waits (the longest first), then the demos that end; refused, closed, later and over are not there', async () => {
    const lines = await allTodo();
    const ids = lines.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    const at = (id: string) => ids.indexOf(id);
    expect(at(people.waiting.id)).toBeGreaterThanOrEqual(0);
    expect(at(people.waiting.id)).toBeLessThan(at(items.rera));
    expect(at(items.rera)).toBeLessThan(at(items.phone));
    expect(at(items.phone)).toBeLessThan(at(people.soon.id));
    for (const gone of [people.refused.id, items.closed, people.later.id, people.over.id]) expect(at(gone)).toBe(-1);
    const demos = lines.filter((l) => l.kind === 'demo').map((l) => l.at);
    expect(lines.slice(-demos.length).every((l) => l.kind === 'demo')).toBe(true);
    expect(demos).toEqual([...demos].sort());
    expect(lines[at(items.rera)]).toMatchObject({ kind: 'rera', memberId: people.rera.id, fullName: 'Somnath Builders', role: 'BUILDER', city, email: expect.stringMatching(/@/) });
  });

  // Tickets and complaints: test/staff-today.e2e.spec.ts.
  it('the counts are those of the pages where the work is done, and one kind alone', async () => {
    const pages = { account: 'approvals', listing: 'listings?status=WAITING', project: 'projects?status=WAITING', rera: 'rera', shop: 'shops', locker: 'locker', payment: 'payments/check', ad: 'ads?tab=asked', phone: 'phone-changes', demo: 'demo/members?list=ending' };
    for (const [kind, page] of Object.entries(pages)) {
      const lines = await allTodo(kind);
      expect(lines.every((l) => l.kind === kind)).toBe(true);
      const total = (await get(page).expect(200)).body.total;
      expect(Math.abs(total - lines.length), kind).toBeLessThan(20);
    }
    const { todo } = (await get('dashboard').expect(200)).body;
    expect(Object.keys((await get('todo/counts').expect(200)).body)).toEqual(['account', 'listing', 'project', 'ticket', 'complaint', 'rera', 'shop', 'review', 'locker', 'payment', 'ad', 'phone', 'demo']);
    for (const kind of Object.keys(pages)) {
      const first = todo.first.filter((l: Line) => l.kind === kind);
      expect(first).toHaveLength(Math.min(6, todo.counts[kind]));
    }
  });

  it('pages forward, back and to the end give the same lines; a line decided meanwhile does not break the next page', async () => {
    for (let i = 0; i < 12; i++) await memberWithSessions(db, config.hashSecret, { role: 'BROKER', status: 'PENDING', name: `More ${city}` });
    const first = (await get('todo?limit=10').expect(200)).body;
    const second = (await get(`todo?limit=10&cursor=${first.nextCursor}`).expect(200)).body;
    const back = (await get(`todo?limit=10&back=1&cursor=${second.items[0].id}`).expect(200)).body;
    expect(back.items).toEqual(first.items);
    expect((await get('todo?limit=10&end=1').expect(200)).body.nextCursor).toBeNull();
    await db.query(`UPDATE rera_numbers SET status = 'CANCELLED' WHERE id = $1`, [items.rera]);
    const after = (await get(`todo?limit=10&cursor=${items.rera}`).expect(200)).body;
    expect(after.items.length).toBeGreaterThan(0);
    expect(after.items.map((l: Line) => l.id)).not.toContain(people.waiting.id);
  });

  it('late = waiting a day or longer: counted per kind with the oldest, a demo never; the pages show only those', async () => {
    // Came a moment ago: waits, but is not late.
    const fresh = await memberWithSessions(db, config.hashSecret, { role: 'BROKER', status: 'PENDING', name: `Fresh ${city}` });
    await set(fresh, 'created_at = now()');
    const { todo } = (await get('dashboard').expect(200)).body;
    expect(todo.late.phone).toBeGreaterThanOrEqual(1);
    expect(todo.late.account).toBeGreaterThanOrEqual(1);
    expect(todo.late.demo).toBe(0);
    for (const kind of ['account', 'rera', 'phone', 'demo']) {
      expect(todo.late[kind]).toBeLessThanOrEqual(todo.counts[kind]);
      expect(todo.oldest[kind], kind).toBe(todo.first.find((l: Line) => l.kind === kind)?.at ?? null);
    }
    const ids = async (path: string) => (await get(path).expect(200)).body.items.map((r: { id: string }) => r.id);
    await set(people.waiting, `full_name = 'Old ${city}'`);
    expect(await ids(`approvals?q=${city}&check=ready`)).toEqual(expect.arrayContaining([people.waiting.id, fresh.id]));
    const late = await ids(`approvals?q=${city}&late=1`);
    expect(late).toContain(people.waiting.id);
    expect(late).not.toContain(fresh.id);
    expect(await ids(`phone-changes?only=${items.phone}&late=1`)).toEqual([items.phone]);
    await db.query('UPDATE phone_changes SET created_at = now() WHERE id = $1', [items.phone]);
    expect(await ids(`phone-changes?only=${items.phone}&late=1`)).toEqual([]);
    for (const page of ['approvals', 'approvals/summary', 'phone-changes', 'rera']) await get(`${page}?late=2`).expect(400);
    await get('rera?late=1').expect(200);
    const roles = (await get('approvals/summary?late=1').expect(200)).body;
    expect(roles.total).toBeLessThan((await get('approvals/summary').expect(200)).body.total);
  });

  it('one item alone, for the button of its line', async () => {
    expect((await get(`phone-changes?only=${items.phone}`).expect(200)).body).toMatchObject({ total: 1, items: [{ id: items.phone, fullName: 'Shiv Electric' }] });
    expect((await get(`rera?only=${items.rera}`).expect(200)).body.items).toEqual([]);
    expect((await get(`demo/members?list=ending&only=${people.soon.id}`).expect(200)).body.items).toMatchObject([{ id: people.soon.id }]);
    await get('phone-changes?only=1').expect(400);
  });

  const indiaDay = (days: number) => new Date(Date.now() + 5.5 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);

  it('a day of the calendar: what came in on that day and still waits, and the demos that end on it (Phase 2.8)', async () => {
    const came = await memberWithSessions(db, config.hashSecret, { role: 'BROKER', status: 'PENDING', name: `Came ${city}` });
    // One minute after midnight in India: still the day before in UTC.
    await set(came, `created_at = '${indiaDay(-40)}T00:01:00+05:30'`);
    await set(people.later, `demo_ends_at = '${indiaDay(6)}T23:59:00+05:30'`);
    const ids = async (day: string, kind = '') => (await get(`todo?limit=100&day=${day}${kind}`).expect(200)).body.items.map((l: Line) => l.id);
    expect(await ids(indiaDay(-40))).toContain(came.id);
    expect(await ids(indiaDay(-41))).not.toContain(came.id);
    expect(await ids(indiaDay(-40), '&kind=rera')).toEqual([]);
    expect(await ids(indiaDay(6), '&kind=demo')).toContain(people.later.id);
    expect(await ids(indiaDay(5))).not.toContain(people.later.id);
    const card = (await get(`todo/day?day=${indiaDay(-40)}`).expect(200)).body;
    expect(card.counts.account).toBeGreaterThanOrEqual(1);
    expect(card.first.map((l: Line) => l.id)).toContain(came.id);
    expect((await get(`todo/counts?day=${indiaDay(-40)}`).expect(200)).body).toEqual(card.counts);
    for (const bad of ['todo/day', 'todo/day?day=2026-02-30', 'todo?day=yesterday', 'todo/counts?day=1999-01-01']) await get(bad).expect(400);
  });

  it('new members from one day to another: every day, a long range per month (Phase 2.8)', async () => {
    const range = async (from: string, to: string) => (await get(`dashboard/joined?from=${from}&to=${to}`).expect(200)).body;
    const sum = (days: { members: number }[]) => days.reduce((n, d) => n + d.members, 0);
    const one = await range(indiaDay(0), indiaDay(0));
    expect(one).toMatchObject({ by: 'day', days: [{ day: indiaDay(0) }] });
    const days = await range(indiaDay(-91), indiaDay(0));
    expect(days.by).toBe('day');
    expect(days.days).toHaveLength(92);
    // The same members, once per day and once per month: the longer range has at least those.
    const months = await range(indiaDay(-92), indiaDay(0));
    expect(months.by).toBe('month');
    expect(months.days.every((d: { day: string }) => d.day.endsWith('-01'))).toBe(true);
    expect(months.days.length).toBeLessThanOrEqual(5);
    expect(sum(months.days)).toBeGreaterThanOrEqual(sum(days.days));
    for (const bad of ['', `?from=${indiaDay(0)}`, `?from=${indiaDay(0)}&to=${indiaDay(-1)}`, '?from=2026-13-01&to=2026-12-01']) await get(`dashboard/joined${bad}`).expect(400);
  });

  it('leads per day, and what stands on the website now or soon (Phase 10.14)', async () => {
    const before = (await get('dashboard').expect(200)).body;
    expect(before.leads).toHaveLength(30);
    expect(before.leads.at(-1).day).toBe(indiaDay(0));
    const flat = randomUUID();
    const town = randomUUID();
    await db.query(`INSERT INTO list_entries (id, kind, name_en, updated_at) VALUES ($1, 'CITY', $2, now())`, [town, `Leadton ${town.slice(0, 6)}`]);
    await db.query(
      `INSERT INTO listings (id, owner_id, purpose, status, type_id, city_id, area_text, address_encrypted, size, unit, price, bhk, floor, floors, possession, sent_at, approved_at, live_until, confirmed_at, updated_at)
       VALUES ($1, $2, 'SELL', 'LIVE', '01992000-0000-7000-8000-000000000101', $3, 'Mu Road', $4, 1000, 'SQFT', 4500000, 3, 4, 7, 'READY', now(), now(), now() + interval '50 days', now(), now())`,
      [flat, people.rera.id, town, encryptText(config.hashSecret, 'listing-address', 'B-402, Shanti Flats')],
    );
    const buyers = [await memberWithSessions(db, config.hashSecret, { role: 'CUSTOMER' }), await memberWithSessions(db, config.hashSecret, { role: 'CUSTOMER' })];
    // One minute after midnight in India, three days ago.
    for (const who of buyers) await db.query('INSERT INTO enquiries (id, listing_id, from_id, to_id, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, now())', [randomUUID(), flat, who.id, people.rera.id, `${indiaDay(-3)}T00:01:00+05:30`]);
    const [banner, off, soon, over] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const ad = (id: string, title: string, shown: boolean) => db.query(`INSERT INTO site_banners (id, kind, title, link, photo_id, shown, position, updated_at) VALUES ($1, 'AANGAN', $2, '/properties', $3, $4, -5, now())`, [id, title, randomUUID(), shown]);
    await ad(banner, `Ad ${city}`, true);
    await ad(off, `Off ${city}`, false);
    const event = (id: string, days: number) => db.query(`INSERT INTO site_events (id, kind, title_en, title_hi, title_gu, about_en, about_hi, about_gu, starts_at, ends_at, shown, updated_at) VALUES ($1, 'EXPO', $2, 'x', 'x', 'x', 'x', 'x', now() + $3 * interval '1 day' - interval '2 hours', now() + $3 * interval '1 day', true, now())`, [id, `Expo ${city}`, days]);
    await event(soon, 0.5);
    await event(over, -1);
    const { leads, site } = (await get('dashboard').expect(200)).body;
    const old = before.leads.find((l: { day: string }) => l.day === indiaDay(-3)).leads;
    expect(leads.find((l: { day: string }) => l.day === indiaDay(-3)).leads).toBeGreaterThanOrEqual(old + 2);
    expect(site.banners).toBeGreaterThanOrEqual(before.site.banners + 1);
    expect(site.events).toBeGreaterThanOrEqual(before.site.events + 1);
    expect(site.featured).toEqual(expect.any(Number));
    expect(site.first.length).toBeLessThanOrEqual(5);
    const ids = site.first.map((s: { id: string }) => s.id);
    expect(site.first[0]).toEqual({ id: banner, kind: 'banner', title: { en: `Ad ${city}`, hi: null, gu: null }, startsAt: null, endsAt: null });
    for (const gone of [off, over]) expect(ids).not.toContain(gone);
    await db.query('DELETE FROM site_banners WHERE id = ANY($1)', [[banner, off]]);
    await db.query('DELETE FROM site_events WHERE id = ANY($1)', [[soon, over]]);
  });

  it('my notes: add, tick, undo; stored encrypted, only for the one who wrote it (Phase 2.8)', async () => {
    const second = await memberWithSessions(db, config.hashSecret, { role: 'SUPER_ADMIN', name: 'Owner Two' });
    const post = (path: string, body: object = {}, who = admin) => request(app.getHttpServer()).post(`/api/v1/admin/notes${path}`).set('Cookie', who.cookies[0] ?? '').set('Idempotency-Key', randomUUID()).send(body);
    await post('', { text: '  Call   the bank ' }).expect(204);
    await post('', { text: 'कल मीटिंग है' }).expect(204);
    const notes = async (who = admin) => (await get('notes', who).expect(200)).body as { id: string; text: string }[];
    expect((await notes()).map((n) => n.text)).toEqual(['कल मीटिंग है', 'Call the bank']);
    expect(await notes(second)).toEqual([]);
    const id = (await notes())[1]?.id ?? '';
    const saved = await db.query('SELECT text_encrypted FROM admin_notes WHERE id = $1', [id]);
    expect(saved.rows[0].text_encrypted).not.toContain('bank');
    await post(`/${id}/done`, {}, second).expect(404);
    await post(`/${id}/done`).expect(204);
    expect((await notes()).map((n) => n.text)).toEqual(['कल मीटिंग है']);
    await post(`/${id}/back`).expect(204);
    expect(await notes()).toHaveLength(2);
    for (const text of ['', '   ', 'x'.repeat(201)]) await post('', { text }).expect(400);
    await db.query(`INSERT INTO admin_notes (id, user_id, text_encrypted) SELECT gen_random_uuid(), $1, 'v1' FROM generate_series(1, 98)`, [admin.id]);
    expect((await post('', { text: 'One too many' }).expect(409)).body.code).toBe('NOTES_FULL');
    await get('notes', staff).expect(403);
    await get('notes', people.rera).expect(403);
  });

  it('only Super Admin; no N+1: the same number of questions with 12 members more', async () => {
    for (const path of ['dashboard', 'dashboard/joined?from=2026-12-01&to=2026-12-02', 'todo', 'todo/counts', 'todo/day?day=2026-12-01']) {
      await get(path, people.rera).expect(403);
      await get(path, staff).expect(403);
      await request(app.getHttpServer()).get(`/api/v1/admin/${path}`).expect(401);
    }
    await get('todo?kind=lead').expect(400);
    await get('todo?limit=15').expect(400);
    const asked = async (path: string) => {
      // Once in a while a look also writes down that the member was here: that belongs to the first one.
      await get(path).expect(200);
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      await get(path).expect(200);
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    const before = await asked('dashboard');
    // One question more at most, however many lines: the names of people without an account (tickets), when such a line is among them.
    expect(await asked('todo?limit=100')).toBeLessThanOrEqual((await asked('todo?limit=10')) + 1);
    for (let i = 0; i < 12; i++) await memberWithSessions(db, config.hashSecret, { role: 'BROKER', status: 'PENDING', name: `Again ${city}` });
    expect(await asked('dashboard')).toBe(before);
  });
});
