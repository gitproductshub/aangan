import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

// Audit log base + request ID (V5-24, CLAUDE.md section 20 point 3, Phase 1.12).
describe('Audit log base (e2e)', () => {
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

  it('every answer has a request ID; a proxy\'s own ID is kept only if it looks like one', async () => {
    const res = await http().get('/api/v1/health').expect(200);
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    const kept = await http().get('/api/v1/health').set('X-Request-Id', 'abc12345-from-proxy').expect(200);
    expect(kept.headers['x-request-id']).toBe('abc12345-from-proxy');
    const bad = await http().get('/api/v1/health').set('X-Request-Id', '<script>').expect(200);
    expect(bad.headers['x-request-id']).not.toBe('<script>');
  });

  it('an audit row carries the request ID of the request that wrote it', async () => {
    const m = await memberWithSessions(admin, config.hashSecret);
    const res = await http().post('/api/v1/account/logout-all').set('Cookie', m.cookies[0] ?? '').expect(204);
    const row = await admin.query(`SELECT request_id FROM audit_logs WHERE actor_user_id = $1 AND action = 'auth.logout_all'`, [m.id]);
    expect(row.rows[0]?.request_id).toBe(res.headers['x-request-id']);
  });

  it('every changing request of Super Admin / staff is in the audit log (route + answer, no body)', async () => {
    const staff = await memberWithSessions(admin, config.hashSecret, { role: 'STAFF' });
    await http().post('/api/v1/account/profile').set('Cookie', staff.cookies[0] ?? '').send({ fullName: 'Staff One', city: 'Junagadh' }).expect(204);
    await http().get('/api/v1/account/profile').set('Cookie', staff.cookies[0] ?? '').expect(200);
    await new Promise((r) => setTimeout(r, 300)); // written after the answer
    const rows = await admin.query(
      `SELECT entity_id, details, request_id FROM audit_logs WHERE actor_user_id = $1 AND action = 'admin.request'`,
      [staff.id],
    );
    expect(rows.rows).toHaveLength(1); // the GET is not a change
    expect(rows.rows[0]).toMatchObject({ entity_id: 'POST /api/v1/account/profile', details: { status: 204 } });
    expect(JSON.stringify(rows.rows[0])).not.toContain('Staff One');
    expect(rows.rows[0]?.request_id).toBeTruthy();
  });

  it('a member\'s requests are not admin rows (their own actions have their own audit names)', async () => {
    const m = await memberWithSessions(admin, config.hashSecret);
    await http().post('/api/v1/account/profile').set('Cookie', m.cookies[0] ?? '').send({ fullName: 'Ramesh Patel', city: 'Junagadh' }).expect(204);
    await new Promise((r) => setTimeout(r, 300));
    const rows = await admin.query(`SELECT 1 FROM audit_logs WHERE actor_user_id = $1 AND action = 'admin.request'`, [m.id]);
    expect(rows.rowCount).toBe(0);
  });

  it('the audit log stays append-only', async () => {
    const m = await memberWithSessions(admin, config.hashSecret);
    await http().post('/api/v1/account/logout-all').set('Cookie', m.cookies[0] ?? '').expect(204);
    await expect(admin.query(`UPDATE audit_logs SET request_id = 'x' WHERE actor_user_id = $1`, [m.id])).rejects.toThrow();
  });
});
