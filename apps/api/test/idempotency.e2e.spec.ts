import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import type { INestApplication } from '@nestjs/common';
import { ModulesContainer } from '@nestjs/core';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SessionGuard } from '../src/auth/session.guard.js';
import { createApp } from '../src/bootstrap.js';
import { isIdempotent } from '../src/idempotency/idempotency.interceptor.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

// Changing routes of a logged-in member that do NOT take an Idempotency-Key, each with its reason (CLAUDE.md section 21
// point 6). A new changing route fails here until it is @Idempotent() or listed.
const NOT_IDEMPOTENT: Record<string, string> = {
  'POST auth/logout': 'ends the session: a repeat gets 401 (nothing done twice)',
  'POST auth/test/end': 'ends the test session: a repeat finds none',
  'POST admin/test-panel/open': 'the answer sets a new cookie; a repeat only takes the place of the one before',
  'POST admin/own/open': 'the answer sets a new cookie; a repeat only takes the place of the one before',
  'POST admin/phone-changes/:id/number': '"Show number": the answer holds full phone numbers (never stored); a repeat is written down again',
  'POST admin/shops/:id/number': 'the same for a shop',
  'POST care/members/:id/number': 'the same for the page of a member',
  'POST admin/members/:id/look': 'as for staff: a second one only takes the place of the first',
  'POST care/members/:id/look': 'opens a look at his screens: a second one only takes the place of the first',
  'POST admin/papers/files/:id/look': 'the answer is a link that ends after minutes; each look is written down',
  'POST admin/download': 'only reads: the answer holds names and numbers (never stored); each file is written down',
  'POST auth/look/end': 'ends the look; twice changes nothing',
  'POST tickets/:id/agreements/:ask/open': 'reads an agreement in a dispute, each look is written down',
  'POST tickets/:id/number': 'the same for the member of a ticket',
  'POST account/logout-all': 'ends every session: a repeat gets 401',
  'POST account/delete': 'closes the account and ends every session: a repeat gets 401',
  'POST account/2fa/start': 'answer holds a new authenticator key (never stored in plain); a repeat only makes a new key',
  'POST account/2fa/replace': 'answer holds a new authenticator key (never stored in plain); a code works once anyway',
  'POST account/2fa/enable': 'answer holds the backup codes (never stored in plain); the pending key works once',
  'POST account/2fa/backup-codes': 'answer holds the backup codes (never stored in plain); a code works once anyway',
  'POST account/email/verify-old': 'answer holds a 10-minute proof (never stored); the code works once anyway',
};
const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'];

describe('Idempotency keys (e2e)', () => {
  let app: INestApplication;
  let admin: pg.Client;
  let config: ReturnType<typeof testConfig>;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    config = testConfig();
    app = await createApp(config);
    await app.init();
    admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
  });
  afterAll(async () => {
    await admin.end();
    await app.close();
  });

  it('every changing route of a logged-in member takes a key, or is on the reviewed list', () => {
    const missing: string[] = [];
    const listed: string[] = [];
    for (const module of app.get(ModulesContainer).values()) {
      for (const { metatype } of module.controllers.values()) {
        if (!metatype) continue;
        const base = String(Reflect.getMetadata(PATH_METADATA, metatype) ?? '');
        const classGuards: unknown[] = Reflect.getMetadata(GUARDS_METADATA, metatype) ?? [];
        for (const name of Object.getOwnPropertyNames(metatype.prototype)) {
          const handler = metatype.prototype[name] as object;
          const method = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined;
          if (method === undefined || METHODS[method] === 'GET') continue;
          const guards: unknown[] = [...classGuards, ...(Reflect.getMetadata(GUARDS_METADATA, handler) ?? [])];
          if (!guards.includes(SessionGuard)) continue; // before login: see security.e2e.spec.ts (public list)
          const route = `${METHODS[method]} ${[base, String(Reflect.getMetadata(PATH_METADATA, handler) ?? '')].filter((x) => x && x !== '/').join('/')}`;
          if (route in NOT_IDEMPOTENT) listed.push(route);
          else if (!isIdempotent(handler)) missing.push(route);
        }
      }
    }
    expect(missing).toEqual([]);
    expect(Object.keys(NOT_IDEMPOTENT).filter((r) => !listed.includes(r))).toEqual([]);
  });

  it('same key again = same answer, work done once; another key = done again', async () => {
    const m = await memberWithSessions(admin, config.hashSecret);
    const key = randomUUID();
    const send = (k: string) =>
      http().post('/api/v1/account/data-request').set('Cookie', m.cookies[0] ?? '').set('Idempotency-Key', k);
    const first = await send(key).expect(204);
    expect(first.headers['idempotent-replayed']).toBeUndefined();
    const again = await send(key).expect(204);
    expect(again.headers['idempotent-replayed']).toBe('true');
    const rows = await admin.query(`SELECT 1 FROM audit_logs WHERE actor_user_id = $1 AND action = 'account.data_export_request'`, [m.id]);
    expect(rows.rowCount).toBe(1);
  });

  it('a stored answer comes back as it was (status + body)', async () => {
    const m = await memberWithSessions(admin, config.hashSecret);
    const key = randomUUID();
    const body = { fullName: 'Suresh Shah', city: 'Rajkot' };
    await http().post('/api/v1/account/profile').set('Cookie', m.cookies[0] ?? '').set('Idempotency-Key', key).send(body).expect(204);
    // The same key with the same request does nothing new even if the data changed meanwhile.
    await admin.query(`UPDATE users SET full_name = 'Changed By Another' WHERE id = $1`, [m.id]);
    await http().post('/api/v1/account/profile').set('Cookie', m.cookies[0] ?? '').set('Idempotency-Key', key).send(body).expect(204);
    const user = await admin.query(`SELECT full_name FROM users WHERE id = $1`, [m.id]);
    expect(user.rows[0].full_name).toBe('Changed By Another');
  });

  it('a failed first try frees the key; a wrong key is refused; another route with the same key is refused', async () => {
    const m = await memberWithSessions(admin, config.hashSecret);
    const key = randomUUID();
    await http().post('/api/v1/account/profile').set('Cookie', m.cookies[0] ?? '').set('Idempotency-Key', key).send({ fullName: '', city: 'x' }).expect(400);
    await http().post('/api/v1/account/profile').set('Cookie', m.cookies[0] ?? '').set('Idempotency-Key', key).send({ fullName: 'Suresh Shah', city: 'Rajkot' }).expect(204);
    await http().post('/api/v1/account/data-request').set('Cookie', m.cookies[0] ?? '').set('Idempotency-Key', key).expect(422);
    await http().post('/api/v1/account/data-request').set('Cookie', m.cookies[0] ?? '').set('Idempotency-Key', 'not-a-uuid').expect(400);
  });

  it('keys are per member: another member cannot see or reuse them', async () => {
    const a = await memberWithSessions(admin, config.hashSecret);
    const b = await memberWithSessions(admin, config.hashSecret);
    const key = randomUUID();
    await http().post('/api/v1/account/data-request').set('Cookie', a.cookies[0] ?? '').set('Idempotency-Key', key).expect(204);
    const other = await http().post('/api/v1/account/data-request').set('Cookie', b.cookies[0] ?? '').set('Idempotency-Key', key).expect(204);
    expect(other.headers['idempotent-replayed']).toBeUndefined();
  });
});
