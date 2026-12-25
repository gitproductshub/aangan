import 'reflect-metadata';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { MAX_LINES_PER_MEMBER } from '../src/live/live.controller.js';
import { memberWithSessions } from './session-helpers.js';
import { testConfig } from './test-config.js';

interface Line {
  status: number;
  headers: http.IncomingHttpHeaders;
  /** Resolves with everything received once the text contains `wanted` (or rejects after `ms`, default 3 s). */
  waitFor(wanted: string, ms?: number): Promise<string>;
  ended: Promise<void>;
  close(): void;
}

/** Opens the live line like a browser's EventSource. */
function openLine(port: number, cookie: string, path = cookie ? '/api/v1/live' : '/api/v1/live/probe'): Promise<Line> {
  return new Promise((resolve, reject) => {
    const req = http.get({ port, path, headers: { cookie, accept: 'text/event-stream' } }, (res) => {
      let text = '';
      const waiters: { wanted: string; done: (t: string) => void }[] = [];
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        text += chunk;
        for (const w of waiters.filter((x) => text.includes(x.wanted))) w.done(text);
      });
      const ended = new Promise<void>((done) => res.on('end', done));
      resolve({
        status: res.statusCode ?? 0,
        headers: res.headers,
        ended,
        close: () => req.destroy(),
        waitFor: (wanted, ms = 3000) =>
          new Promise((done, fail) => {
            if (text.includes(wanted)) return done(text);
            waiters.push({ wanted, done });
            setTimeout(() => fail(new Error(`no "${wanted}" in: ${text}`)), ms);
          }),
      });
    });
    req.on('error', reject);
  });
}

// Live sync base (owner rule 17 Dec, CLAUDE.md section 20, Phase 1.12).
describe('Live line (e2e)', () => {
  let app: INestApplication;
  let admin: pg.Client;
  let config: ReturnType<typeof testConfig>;
  let port: number;

  beforeAll(async () => {
    config = testConfig();
    app = await createApp(config);
    await app.listen(0, '127.0.0.1');
    port = (app.getHttpServer().address() as AddressInfo).port;
    admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
  });
  afterAll(async () => {
    await admin.end();
    await app.close();
  });

  it('probe (no login): "ready" at once, "done" 3 s later, nothing else', async () => {
    const started = Date.now();
    const line = await openLine(port, '');
    expect(line.status).toBe(200);
    await line.waitFor('event: ready', 1000);
    expect(Date.now() - started).toBeLessThan(1000);
    const text = await line.waitFor('event: done', 5000);
    expect(Date.now() - started).toBeGreaterThanOrEqual(2900);
    expect(text).toBe('event: ready\ndata: {}\n\nevent: done\ndata: {}\n\n');
    await line.ended;
  });

  it('needs a login', async () => {
    await request(app.getHttpServer()).get('/api/v1/live').expect(401);
  });

  it('"log out from all devices" reaches the other open device at once, and its line ends', async () => {
    const m = await memberWithSessions(admin, config.hashSecret, { sessions: 2 });
    const line = await openLine(port, m.cookies[1] ?? '');
    expect(line.status).toBe(200);
    expect(line.headers['content-type']).toContain('text/event-stream');
    expect(line.headers['cache-control']).toContain('no-transform');
    await line.waitFor('event: ready');

    await request(app.getHttpServer()).post('/api/v1/account/logout-all').set('Cookie', m.cookies[0] ?? '').expect(204);
    const text = await line.waitFor('event: session');
    // No data travels on the line: the screen asks the normal API again.
    expect(text).toContain('data: {}');
    await line.ended;
    // The ended login cannot open a new line.
    await request(app.getHttpServer()).get('/api/v1/live').set('Cookie', m.cookies[1] ?? '').expect(401);
  });

  it('only the member\'s own events: another member hears nothing', async () => {
    const a = await memberWithSessions(admin, config.hashSecret);
    const b = await memberWithSessions(admin, config.hashSecret);
    const line = await openLine(port, b.cookies[0] ?? '');
    await line.waitFor('event: ready');
    await request(app.getHttpServer()).post('/api/v1/account/logout-all').set('Cookie', a.cookies[0] ?? '').expect(204);
    await expect(line.waitFor('event: session', 1500)).rejects.toThrow();
    line.close();
  });

  it('opening the line is not "use": an admin session is not renewed by it (the lock after 30 minutes stays)', async () => {
    const m = await memberWithSessions(admin, config.hashSecret, { role: 'STAFF', lastSeenMinutesAgo: 10 });
    const before = await admin.query(`SELECT last_seen_at FROM sessions WHERE id = $1`, [m.sessionIds[0]]);
    const line = await openLine(port, m.cookies[0] ?? '');
    await line.waitFor('event: ready');
    line.close();
    const after = await admin.query(`SELECT last_seen_at FROM sessions WHERE id = $1`, [m.sessionIds[0]]);
    expect(after.rows[0].last_seen_at).toEqual(before.rows[0].last_seen_at);
    // A normal request is use, and renews it.
    await request(app.getHttpServer()).get('/api/v1/auth/session').set('Cookie', m.cookies[0] ?? '').expect(200);
    const used = await admin.query(`SELECT last_seen_at FROM sessions WHERE id = $1`, [m.sessionIds[0]]);
    expect(used.rows[0].last_seen_at.getTime()).toBeGreaterThan(before.rows[0].last_seen_at.getTime());
  });

  it('what the screen asks by itself is not "use" (check, lists): an idle admin is locked, work keeps the login open', async () => {
    const http = () => request(app.getHttpServer());
    const m = await memberWithSessions(admin, config.hashSecret, { role: 'SUPER_ADMIN', lastSeenMinutesAgo: 10 });
    const cookie = m.cookies[0] ?? '';
    const row = async () => (await admin.query(`SELECT last_seen_at, expires_at FROM sessions WHERE id = $1`, [m.sessionIds[0]])).rows[0];
    const before = await row();
    for (const path of ['/auth/session', '/auth/me', '/account/consent', '/admin/members?limit=20']) {
      const res = await http().get(`/api/v1${path}`).set('Cookie', cookie).set('X-Aangan-Background', '1').expect(200);
      expect(res.headers['set-cookie']).toBeUndefined();
    }
    expect(await row()).toEqual(before);
    // The same request from a person renews it.
    await http().get('/api/v1/admin/members?limit=20').set('Cookie', cookie).expect(200);
    expect((await row()).last_seen_at.getTime()).toBeGreaterThan(before.last_seen_at.getTime());
    // 30 minutes over: the screen's own check says "locked" and shows the lock screen (lock-screen.e2e.spec.ts).
    await admin.query(`UPDATE sessions SET last_seen_at = now() - interval '30 minutes' WHERE id = $1`, [m.sessionIds[0]]);
    const over = await http().get('/api/v1/auth/session').set('Cookie', cookie).set('X-Aangan-Background', '1').expect(200);
    expect(over.body).toMatchObject({ member: null, locked: {} });
  });

  it(`at most ${MAX_LINES_PER_MEMBER} open lines per member`, async () => {
    const m = await memberWithSessions(admin, config.hashSecret);
    const lines = await Promise.all(Array.from({ length: MAX_LINES_PER_MEMBER }, () => openLine(port, m.cookies[0] ?? '')));
    await Promise.all(lines.map((l) => l.waitFor('event: ready')));
    const extra = await openLine(port, m.cookies[0] ?? '');
    expect(extra.status).toBe(429);
    for (const l of lines) l.close();
    extra.close();
  });
});
