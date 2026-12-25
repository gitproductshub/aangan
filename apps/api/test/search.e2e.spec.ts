import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { keyedHash } from '../src/common/crypto.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

type Person = Awaited<ReturnType<typeof memberWithSessions>>;

// Super Admin's global search (P1 Dashboard; Phase 2.7).
describe('Global search (e2e)', () => {
  let app: INestApplication;
  let db: pg.Client;
  let config: ReturnType<typeof testConfig>;
  let admin: Person;
  /** One rare word of this run: in a member, a staff person, an invite note and an area. */
  const word = `zq${randomUUID().replace(/[^a-z]/g, '').slice(0, 7).padEnd(7, 'x')}`;
  const phone = `9${String(randomInt(0, 1e9)).padStart(9, '0')}`;
  const rera = `PR/GJ/JUNAGADH/RAA${String(randomInt(0, 1e9)).padStart(9, '0')}`;
  const code = `ZQ${Array.from({ length: 8 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[randomInt(31)]).join('')}`;
  let member: Person;
  let staff: Person;
  const get = (path: string, who: Person = admin) => request(app.getHttpServer()).get(`/api/v1/admin/search${path}`).set('Cookie', who.cookies[0] ?? '');
  const q = (text: string) => `q=${encodeURIComponent(text)}`;
  const counts = async (text: string) => (await get(`?${q(text)}`).expect(200)).body;
  const find = async (kind: string, text: string) => (await get(`/${kind}?${q(text)}`).expect(200)).body as { total: number; items: Record<string, unknown>[] };

  beforeAll(async () => {
    config = testConfig();
    app = await createApp(config);
    await app.init();
    db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    admin = await memberWithSessions(db, config.hashSecret, { role: 'SUPER_ADMIN', name: 'Owner One' });
    member = await memberWithSessions(db, config.hashSecret, { role: 'BUILDER', name: `Kiran ${word}` });
    staff = await memberWithSessions(db, config.hashSecret, { role: 'STAFF', name: `Meena ${word}` });
    await db.query('UPDATE users SET phone_hash = $2 WHERE id = $1', [member.id, keyedHash(config.hashSecret, 'phone', `+91${phone}`)]);
    await db.query(`INSERT INTO rera_numbers (id, user_id, number) VALUES ($1, $2, $3)`, [randomUUID(), member.id, rera]);
    await db.query(`INSERT INTO demo_invites (id, code, role, days, max_uses, note, expires_at, created_by) VALUES ($1, $2, 'BROKER', 15, 1, $3, now() + interval '7 days', $4)`, [randomUUID(), code, `For ${word}`, admin.id]);
    await db.query(`INSERT INTO list_entries (id, kind, parent_id, name_en, name_gu) SELECT $1, 'AREA', id, $2, $3 FROM list_entries WHERE kind = 'CITY' AND name_en = 'Junagadh'`, [randomUUID(), `${word} Road`, `${word} રોડ`]);
  });
  afterAll(async () => {
    await db.end();
    await app.close();
  });

  it('one word: how many of every kind, and what they are; capitals and spaces do not matter', async () => {
    expect(await counts(`  ${word.toUpperCase()} `)).toEqual({ members: 1, listings: 0, team: 1, invites: 1, lists: 1 });
    expect((await find('members', word)).items[0]).toMatchObject({ id: member.id, fullName: `Kiran ${word}`, role: 'BUILDER', status: 'ACTIVE' });
    expect((await find('team', word)).items).toEqual([{ id: staff.id, fullName: `Meena ${word}`, role: 'STAFF', email: expect.any(String), open: true }]);
    expect((await find('invites', word)).items[0]).toMatchObject({ code, note: `For ${word}`, state: 'OPEN' });
    expect((await find('lists', `${word} રોડ`)).items[0]).toMatchObject({ kind: 'AREA', en: `${word} Road`, shown: true, city: { en: 'Junagadh' } });
    expect(await counts(`nothing ${word}`)).toEqual({ members: 0, listings: 0, team: 0, invites: 0, lists: 0 });
  });

  it('phone (all 10 digits), part of a RERA number, start of an invite code; never the full phone or email in the answer', async () => {
    for (const text of [phone, `+91 ${phone.slice(0, 5)} ${phone.slice(5)}`, rera.toLowerCase(), rera.slice(-12)]) {
      const found = await find('members', text);
      expect(found, text).toMatchObject({ total: 1, items: [{ id: member.id }] });
      expect(JSON.stringify(found)).not.toContain(phone);
      expect(found.items[0]?.email).toMatch(/^[^•]+@/);
    }
    // Part of a phone number finds nothing instead of the wrong person.
    expect((await counts(phone.slice(0, 6))).members).toBe(0);
    expect((await find('invites', `${code.slice(0, 5)}-${code.slice(5, 8)}`)).items[0]).toMatchObject({ code });
    // A cancelled RERA number does not count any more.
    await db.query(`UPDATE rera_numbers SET status = 'CANCELLED' WHERE user_id = $1`, [member.id]);
    expect((await counts(rera)).members).toBe(0);
  });

  it('refuses too short, too long, unknown; members and staff find nothing here', async () => {
    for (const path of ['', '?q=a', `?${q('x'.repeat(200))}`, '/members?q=ab&limit=15', '/members?q=ab&role=BROKER', '?q=ab&cursor=1']) await get(path).expect(400);
    await get('/leads?q=ab').expect(404);
    await get(`?${q(word)}`, member).expect(403);
    await get(`/members?${q(word)}`, staff).expect(403);
  });

  it('pages like every list, and no N+1: the same number of questions for 10 and 20 rows', async () => {
    for (let i = 0; i < 12; i++) await memberWithSessions(db, config.hashSecret, { role: 'CUSTOMER', name: `Many ${word}` });
    const first = (await get(`/members?${q(`many ${word}`)}&limit=10`).expect(200)).body;
    expect(first).toMatchObject({ total: 12 });
    expect((await get(`/members?${q(`many ${word}`)}&limit=10&cursor=${first.nextCursor}`).expect(200)).body.items).toHaveLength(2);
    const asked = async (limit: number) => {
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      await get(`/members?${q(word)}&limit=${limit}`).expect(200);
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    expect(await asked(20)).toBe(await asked(10));
  });
});
