import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import { SMTPServer } from 'smtp-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { keyedHash } from '../src/common/crypto.js';
import { normalizeEmail } from '../src/common/email.js';
import { DatabaseService } from '../src/database/database.service.js';
import { OtpService } from '../src/otp/otp.service.js';
import { testConfig } from './test-config.js';

// Email OTP end to end (V5-20, V5-25): real SMTP conversation with a mail server started inside the test.
describe('Email OTP (e2e)', () => {
  const mails: { to: string; raw: string }[] = [];
  let smtp: SMTPServer;
  let app: INestApplication;
  let admin: pg.Client;
  let config: ReturnType<typeof testConfig>;
  const superAdmin = randomUUID();

  const email = () => `otp-${randomUUID()}@example.com`;
  const codeFor = (to: string) => {
    const mail = [...mails].reverse().find((m) => m.to === to.toLowerCase());
    return /code is: (\d{6})/.exec(mail?.raw ?? '')?.[1];
  };
  const send = (to: string, extra: object = {}) =>
    request(app.getHttpServer()).post('/api/v1/otp/email/send').send({ email: to, purpose: 'login', locale: 'en', ...extra });
  const verify = (to: string, code: string) =>
    request(app.getHttpServer()).post('/api/v1/otp/email/verify').send({ email: to, purpose: 'login', code });
  const target = (to: string) => keyedHash(config.hashSecret, 'otp-target-email', normalizeEmail(to));
  /** Moves this address's codes back in time (instead of waiting in the test). */
  const age = (to: string, seconds: number) =>
    admin.query(`UPDATE otp_challenges SET created_at = created_at - make_interval(secs => $2) WHERE target_hash = $1`, [
      target(to),
      seconds,
    ]);

  beforeAll(async () => {
    smtp = new SMTPServer({
      authOptional: true,
      disabledCommands: ['STARTTLS'],
      onAuth: (_auth, _session, cb) => cb(null, { user: 'otp' }),
      onData(stream, session, cb) {
        let raw = '';
        stream.on('data', (c: Buffer) => (raw += c.toString()));
        stream.on('end', () => {
          mails.push({ to: session.envelope.rcptTo[0]?.address ?? '', raw });
          cb();
        });
      },
    });
    await new Promise<void>((resolve) => smtp.listen(0, '127.0.0.1', resolve));
    const port = (smtp.server.address() as AddressInfo).port;
    config = testConfig({
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: String(port),
      SMTP_USER: 'otp',
      SMTP_PASSWORD: 'test-only',
      SMTP_FROM: 'Aangan <no-reply@example.com>',
      SMTP_TLS: 'off',
    });
    app = await createApp(config);
    await app.init();
    // Captcha is tested on its own below; here Super Admin has switched it off.
    await app.get(CaptchaService).changeProvider({ userId: superAdmin, twoFactorVerifiedAt: new Date() }, 'off');
    admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
  });

  afterAll(async () => {
    await admin.end();
    await app.close();
    await new Promise<void>((resolve) => smtp.close(resolve));
  });

  it('shared rules (V5-21, V5-28): spaces trimmed, wrong format 400, temporary email EMAIL_DISPOSABLE, no mail sent', async () => {
    const to = email();
    expect((await send(`  ${to}  `)).status).toBe(200);
    expect(codeFor(to)).toMatch(/^\d{6}$/);
    expect((await send('ramesh@gmail')).status).toBe(400);
    const temp = await send(`x-${randomUUID()}@mailinator.com`);
    expect(temp.status).toBe(400);
    expect(temp.body.code).toBe('EMAIL_DISPOSABLE');
    expect(mails.some((m) => m.to.endsWith('@mailinator.com'))).toBe(false);
  });

  it('each job has its own email: registration and delete account are not the login email', async () => {
    const reg = email();
    await send(reg, { purpose: 'register' }).expect(200);
    expect(mails.find((m) => m.to === reg)?.raw ?? '').toContain('Subject: Aangan new account code:');
    const del = email();
    await send(del, { purpose: 'account_delete' }).expect(200);
    const raw = mails.find((m) => m.to === del)?.raw ?? '';
    expect(raw).toContain('Subject: ACCOUNT DELETE code:');
    expect(raw).toMatch(/account delete code is: \d{6}/);
  });

  it('sends a 6-digit code by email and stores only hashes', async () => {
    const to = email();
    const res = await send(to).expect(200);
    expect(res.body).toEqual({ resendAfterSeconds: 30, expiresInSeconds: 300 });
    const code = codeFor(to);
    expect(code).toMatch(/^\d{6}$/);
    const mail = mails.find((m) => m.to === to)?.raw ?? '';
    expect(mail).toContain('Subject: Aangan login code:');
    expect(mail).toContain('Aangan will never ask you for it');

    const { rows } = await admin.query('SELECT * FROM otp_challenges WHERE target_hash = $1', [target(to)]);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(to);
    expect(JSON.stringify(rows)).not.toContain(code);
    expect(rows[0].expires_at.getTime() - rows[0].created_at.getTime()).toBe(5 * 60_000);
  });

  it('a new code only after 30 seconds', async () => {
    const to = email();
    await send(to).expect(200);
    const res = await send(to).expect(429);
    expect(res.body.code).toBe('OTP_TOO_SOON');
    expect(res.body.retryAfterSeconds).toBeGreaterThan(25);
    expect(res.body.retryAfterSeconds).toBeLessThanOrEqual(30);
  });

  it('wrong code counts down, right code gives a one-time proof, the code works only once', async () => {
    const to = email();
    await send(to).expect(200);
    const code = codeFor(to) as string;
    const wrong = code === '000000' ? '111111' : '000000';
    expect((await verify(to, wrong).expect(400)).body).toMatchObject({ code: 'OTP_WRONG', attemptsLeft: 4 });

    const ok = await verify(to, code).expect(200);
    expect(ok.body.proof).toMatch(/^[\w-]{43}$/);
    expect((await verify(to, code).expect(400)).body.code).toBe('OTP_EXPIRED');

    const otp = app.get(OtpService);
    expect(await otp.useProof({ proof: ok.body.proof, email: email(), purpose: 'LOGIN' })).toBe(false);
    expect(await otp.useProof({ proof: ok.body.proof, email: to, purpose: 'REGISTER' })).toBe(false);
    expect(await otp.useProof({ proof: ok.body.proof, email: to.toUpperCase(), purpose: 'LOGIN' })).toBe(true);
    expect(await otp.useProof({ proof: ok.body.proof, email: to, purpose: 'LOGIN' })).toBe(false);
  });

  it('5 wrong codes lock the address for 15 minutes (no new code, no check)', async () => {
    const to = email();
    await send(to).expect(200);
    const code = codeFor(to) as string;
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 4; i >= 1; i--) expect((await verify(to, wrong)).body.attemptsLeft).toBe(i);
    const locked = await verify(to, wrong).expect(429);
    expect(locked.body.code).toBe('OTP_LOCKED');
    expect(locked.body.retryAfterSeconds).toBe(15 * 60);
    expect((await verify(to, code).expect(429)).body.code).toBe('OTP_LOCKED');
    await age(to, 60);
    expect((await send(to).expect(429)).body.code).toBe('OTP_LOCKED');
  });

  it('at most 10 unused email codes per hour; codes typed in correctly do not count (owner rule 17 Dec)', async () => {
    const to = email();
    const insert = (minsAgo: number, verified: boolean) =>
      admin.query(
        `INSERT INTO otp_challenges (id, purpose, channel, target_hash, code_hash, expires_at, created_at, verified_at)
         VALUES ($1, 'LOGIN', 'EMAIL', $2, 'x', now(), now() - make_interval(mins => $3), CASE WHEN $4 THEN now() END)`,
        [randomUUID(), target(to), minsAgo, verified],
      );
    // 9 unused + 5 used (logins that worked): still allowed
    for (let i = 0; i < 9; i++) await insert(55 - i * 5, false);
    for (let i = 0; i < 5; i++) await insert(52 - i * 5, true);
    await send(to).expect(200);
    // the 10th unused one (just sent): the next is refused until the oldest unused one is an hour old
    await age(to, 31);
    const res = await send(to).expect(429);
    expect(res.body.code).toBe('OTP_HOURLY_LIMIT');
    expect(res.body.retryAfterSeconds).toBeGreaterThan(0);
    expect(res.body.retryAfterSeconds).toBeLessThanOrEqual(5 * 60);
  });

  it('a new code replaces the old one; Gmail dot / plus variants count as the same person', async () => {
    const name = randomUUID().replaceAll('-', '').slice(0, 10);
    const to = `r.${name}+aangan@gmail.com`;
    await send(to).expect(200);
    const first = codeFor(to) as string;
    await age(to, 31);
    const variant = `R${name}@GoogleMail.com`;
    await send(variant).expect(200);
    const second = codeFor(variant) as string;
    if (first !== second) expect((await verify(to, first).expect(400)).body.code).toBe('OTP_WRONG');
    await verify(to, second).expect(200);
  });

  it('tells the website which captcha to show', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/captcha/config').expect(200);
    expect(res.body).toEqual({ provider: 'off', siteKey: null });
  });

  it('OTP rows are reachable only by the server OTP flow (row-level security)', async () => {
    const database = app.get(DatabaseService);
    const seen = await database.run({ kind: 'member', userId: randomUUID(), role: 'SUPER_ADMIN' }, (db) =>
      db.otpChallenge.count(),
    );
    expect(seen).toBe(0);
  });
});

describe('Email OTP input checks and rate limit', () => {
  let app: INestApplication;
  beforeAll(async () => {
    // A small Send OTP limit (env RATE_LIMIT_OTP_SEND) so the test reaches it quickly; live default is 300 per IP.
    app = await createApp(testConfig({ RATE_LIMIT_OTP_SEND: '10' }));
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });
  const send = (body: object) => request(app.getHttpServer()).post('/api/v1/otp/email/send').send(body);
  const ok = () => ({ email: `v-${randomUUID()}@example.com`, purpose: 'login' });

  it('checks every input on the server, and limits requests per IP', async () => {
    await send({ ...ok(), email: 'not-an-email' }).expect(400);
    await send({ ...ok(), purpose: 'anything' }).expect(400);
    await send({ ...ok(), locale: 'fr' }).expect(400);
    await send({ ...ok(), admin: true }).expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/otp/email/verify')
      .send({ ...ok(), code: '12345' })
      .expect(400);
    for (let i = 0; i < 6; i++) await send({ ...ok(), email: 'x' });
    await send(ok()).expect(429);
  });
});

describe('Email OTP when the mail server is down', () => {
  it('answers "service unavailable" and the code never works', async () => {
    const config = testConfig({
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: '1',
      SMTP_USER: 'otp',
      SMTP_PASSWORD: 'test-only',
      SMTP_FROM: 'Aangan <no-reply@example.com>',
      SMTP_TLS: 'off',
    });
    const app = await createApp(config);
    await app.init();
    try {
      await app.get(CaptchaService).changeProvider({ userId: randomUUID(), twoFactorVerifiedAt: new Date() }, 'off');
      const to = `down-${randomUUID()}@example.com`;
      const res = await request(app.getHttpServer())
        .post('/api/v1/otp/email/send')
        .send({ email: to, purpose: 'login' })
        .expect(503);
      expect(res.body.code).toBe('SERVICE_UNAVAILABLE');
      const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
      await db.connect();
      const { rows } = await db.query('SELECT expires_at <= now() AS dead FROM otp_challenges WHERE target_hash = $1', [
        keyedHash(config.hashSecret, 'otp-target-email', to),
      ]);
      await db.end();
      expect(rows).toEqual([{ dead: true }]);
    } finally {
      await app.close();
    }
  });
});
