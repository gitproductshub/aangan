import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import { SMTPServer } from 'smtp-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { maskEmail } from '../src/account/account.service.js';
import { createApp } from '../src/bootstrap.js';
import { CaptchaService } from '../src/captcha/captcha.service.js';
import { keyedHash } from '../src/common/crypto.js';
import { normalizeEmail } from '../src/common/email.js';
import { MessagingService } from '../src/messaging/messaging.service.js';
import { livePolicyVersion } from './session-helpers.js';
import { testConfig } from './test-config.js';

const UA = 'Mozilla/5.0 (Linux; Android 14) Chrome/140 Mobile Safari/537.36';

// Email change (V5-24 "email badalne se pehle purane email par OTP", owner 18 Dec, Phase 1.11e): code to the old email,
// then a code to the new email, then the change + "Not you? Lock" alert to the old email + audit entry.
describe('Email change (e2e)', () => {
  const mails: { to: string; raw: string }[] = [];
  let smtp: SMTPServer;
  let app: INestApplication;
  let admin: pg.Client;
  let policyVersion: string;
  let config: ReturnType<typeof testConfig>;
  const http = () => request(app.getHttpServer());
  const superAdmin = '00000000-0000-7000-8000-000000000001';

  /** The latest code mailed to this address. */
  const codeFor = (to: string): string => {
    const mail = [...mails].reverse().find((m) => m.to === to.toLowerCase());
    const code = /code is: (\d{6})/.exec(mail?.raw ?? '')?.[1];
    if (!code) throw new Error(`no code mailed to ${to}`);
    return code;
  };
  const mailsTo = (to: string) => mails.filter((m) => m.to === to.toLowerCase());

  const registerProof = async (address: string): Promise<string> => {
    const code = String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0');
    const target = keyedHash(config.hashSecret, 'otp-target-email', normalizeEmail(address));
    await admin.query(
      `INSERT INTO otp_challenges (id, purpose, channel, target_hash, code_hash, expires_at, created_at)
       VALUES ($1, 'REGISTER', 'EMAIL', $2, $3, now() + interval '5 minutes', now())`,
      [randomUUID(), target, keyedHash(config.hashSecret, 'otp-code', `${target}:REGISTER:${code}`)],
    );
    const res = await http().post('/api/v1/otp/email/verify').send({ email: address, purpose: 'register', code }).expect(200);
    return res.body.proof as string;
  };

  const register = async (address: string) => {
    const phone = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    return http()
      .post('/api/v1/auth/register')
      .set('User-Agent', UA)
      .send({
        role: 'broker',
        acceptTerms: true,
        acceptPrivacy: true,
        policyVersion,
        fullName: 'Ramesh Patel',
        phone,
        city: 'Junagadh',
        email: address,
        emailProof: await registerProof(address),
      });
  };

  const signUp = async () => {
    const address = `old-${randomUUID()}@example.com`;
    const res = await register(address);
    expect(res.status).toBe(201);
    const raw = res.headers['set-cookie'] as unknown as string[];
    return { address, cookie: raw.map((c) => c.split(';')[0]).join('; '), id: res.body.id as string };
  };

  const post = (cookie: string, path: string, body: object = {}) =>
    http().post(`/api/v1/account/email/${path}`).set('Cookie', cookie).send(body);

  /** Step 1 done: returns the old-email proof. */
  const oldProof = async (m: { cookie: string; address: string }): Promise<string> => {
    await post(m.cookie, 'send-old', { locale: 'en' }).expect(200);
    const res = await post(m.cookie, 'verify-old', { code: codeFor(m.address) }).expect(200);
    return res.body.oldProof as string;
  };

  /** Both steps for this member: the email becomes `next` (or the 409 answer comes back). */
  const changeTo = async (m: { cookie: string; address: string }, next: string, status = 200) => {
    const proof = await oldProof(m);
    await post(m.cookie, 'send-new', { email: next, oldProof: proof, locale: 'en' }).expect(200);
    return post(m.cookie, 'confirm', { email: next, oldProof: proof, code: codeFor(next) }).expect(status);
  };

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
      GOOGLE_CLIENT_ID: 'test.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'test-google-secret',
      GOOGLE_REDIRECT_URI: 'https://aangan.example/api/v1/auth/google/callback',
    });
    app = await createApp(config);
    await app.init();
    await app.get(CaptchaService).changeProvider({ userId: superAdmin, twoFactorVerifiedAt: new Date() }, 'off');
    admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
    policyVersion = await livePolicyVersion(admin);
  });
  afterAll(async () => {
    await admin.end();
    await app.close();
    await new Promise<void>((resolve) => smtp.close(resolve));
  });

  it('every step needs a login', async () => {
    for (const path of ['send-old', 'verify-old', 'send-new', 'confirm']) {
      await http().post(`/api/v1/account/email/${path}`).send({}).expect(401);
    }
  });

  it('old code, then new code: email changes, Google link cleared, audit entry, old email gets the lock alert', async () => {
    const m = await signUp();
    await admin.query(`UPDATE users SET google_subject_hash = $2 WHERE id = $1`, [m.id, `g-${m.id}`]);
    await post(m.cookie, 'send-old', { locale: 'en' }).expect(200);
    const oldMail = mailsTo(m.address).at(-1)?.raw ?? '';
    expect(oldMail).toContain('Subject: Aangan email change code:');
    // A wrong code counts like login (5 wrong = 15 minutes locked).
    const wrong = codeFor(m.address) === '000000' ? '111111' : '000000';
    const bad = await post(m.cookie, 'verify-old', { code: wrong }).expect(400);
    expect(bad.body).toMatchObject({ code: 'OTP_WRONG', attemptsLeft: 4 });
    const proof = (await post(m.cookie, 'verify-old', { code: codeFor(m.address) }).expect(200)).body.oldProof as string;

    const next = `New.${randomUUID()}@Example.com`;
    await post(m.cookie, 'send-new', { email: ` ${next} `, oldProof: proof, locale: 'en' }).expect(200);
    expect(mailsTo(next).at(-1)?.raw ?? '').toContain('Subject: Aangan new email code:');
    const notice = vi.spyOn(app.get(MessagingService), 'sendEmailChangedNotice');
    try {
      const done = await post(m.cookie, 'confirm', { email: next, oldProof: proof, code: codeFor(next) }).expect(200);
      expect(done.body).toEqual({ email: next.toLowerCase() });
      expect(notice).toHaveBeenCalledTimes(1);
      const [to, masked, url] = notice.mock.calls[0]!;
      expect(to).toBe(m.address);
      expect(masked).toBe(maskEmail(next.toLowerCase()));
      expect(masked).not.toContain(next.toLowerCase().split('@')[0]);
      expect(url).toMatch(/^https:\/\/aangan\.example\/lock\?t=[A-Za-z0-9_.-]+$/);
      expect(mailsTo(m.address).at(-1)?.raw ?? '').toContain('Subject: Your Aangan email was changed');

      const profile = await http().get('/api/v1/account/profile').set('Cookie', m.cookie).expect(200);
      expect(profile.body.email).toBe(next.toLowerCase());
      const row = await admin.query(`SELECT email_normalized, google_subject_hash, email_verified_at FROM users WHERE id = $1`, [m.id]);
      expect(row.rows[0]).toMatchObject({ email_normalized: normalizeEmail(next), google_subject_hash: null });
      expect(row.rows[0].email_verified_at).not.toBeNull();
      const audit = await admin.query(`SELECT details FROM audit_logs WHERE actor_user_id = $1 AND action = 'account.email_change'`, [m.id]);
      expect(audit.rowCount).toBe(1);
      expect(JSON.stringify(audit.rows[0].details)).not.toContain(m.address);
      expect(audit.rows[0].details.oldEmailEncrypted).toEqual(expect.any(String));

      // The same step-1 proof works once only.
      const again = await post(m.cookie, 'send-new', { email: `x-${randomUUID()}@example.com`, oldProof: proof }).expect(400);
      expect(again.body.code).toBe('EMAIL_CHANGE_RESTART');

      // "Not you? Lock" from the alert locks the account and tells Super Admin where it came from.
      const token = new URL(url).searchParams.get('t')!;
      await http().post('/api/v1/auth/lock').send({ token }).expect(204);
      await http().get('/api/v1/auth/me').set('Cookie', m.cookie).expect(401);
      const lock = await admin.query(`SELECT details FROM audit_logs WHERE entity_id = $1 AND action = 'security.account_locked'`, [m.id]);
      expect(lock.rows[0].details).toMatchObject({ via: 'email_change_link', alert: 'super_admin' });
    } finally {
      notice.mockRestore();
    }
  });

  it('step 2 needs step 1; same email (Gmail dots / plus too) and temporary addresses refused, no mail sent', async () => {
    const m = await signUp();
    const target = `t-${randomUUID()}@example.com`;
    expect((await post(m.cookie, 'send-new', { email: target, oldProof: 'made-up' }).expect(400)).body.code).toBe('EMAIL_CHANGE_RESTART');
    expect((await post(m.cookie, 'confirm', { email: target, oldProof: 'made-up', code: '123456' }).expect(400)).body.code).toBe(
      'EMAIL_CHANGE_RESTART',
    );
    expect(mailsTo(target)).toHaveLength(0);

    const proof = await oldProof(m);
    const same = await post(m.cookie, 'send-new', { email: m.address.toUpperCase(), oldProof: proof }).expect(400);
    expect(same.body.code).toBe('EMAIL_SAME');
    const temp = `x-${randomUUID()}@mailinator.com`;
    expect((await post(m.cookie, 'send-new', { email: temp, oldProof: proof }).expect(400)).body.code).toBe('EMAIL_DISPOSABLE');
    expect(mailsTo(temp)).toHaveLength(0);
    await post(m.cookie, 'send-new', { email: 'not-an-email', oldProof: proof }).expect(400);
    await post(m.cookie, 'send-new', { email: target, oldProof: proof, role: 'SUPER_ADMIN' }).expect(400);
  });

  it('an email used by another account is told only after its code was right; nothing changes', async () => {
    const a = await signUp();
    const b = await signUp();
    const proof = await oldProof(a);
    // Sending works like for any free address (no "already used" before the code: no enumeration).
    await post(a.cookie, 'send-new', { email: b.address, oldProof: proof }).expect(200);
    const wrong = codeFor(b.address) === '000000' ? '111111' : '000000';
    expect((await post(a.cookie, 'confirm', { email: b.address, oldProof: proof, code: wrong }).expect(400)).body.code).toBe('OTP_WRONG');
    const taken = await post(a.cookie, 'confirm', { email: b.address, oldProof: proof, code: codeFor(b.address) }).expect(409);
    expect(taken.body.code).toBe('EMAIL_TAKEN');
    const row = await admin.query(`SELECT email FROM users WHERE id = $1`, [a.id]);
    expect(row.rows[0].email).toBe(a.address);
    // Step 1 is still good: the member can try another email.
    await post(a.cookie, 'send-new', { email: `n-${randomUUID()}@example.com`, oldProof: proof }).expect(200);
  });

  it('one member cannot use another member\u2019s step-1 proof (no IDOR)', async () => {
    const a = await signUp();
    const b = await signUp();
    const proofA = await oldProof(a);
    const res = await post(b.cookie, 'send-new', { email: `n-${randomUUID()}@example.com`, oldProof: proofA }).expect(400);
    expect(res.body.code).toBe('EMAIL_CHANGE_RESTART');
  });

  it('the old email stays reserved for the account: no new account, no other member; the account may take it back (owner rule 19 Dec)', async () => {
    const m = await signUp();
    const first = m.address;
    const next = `next-${randomUUID()}@example.com`;
    await changeTo(m, next);

    // A new account with the old email: refused, told only after the email's code was right (no enumeration).
    const again = await register(first.toUpperCase());
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('EMAIL_RESERVED');
    // The early check (while the form is filled) says so too, after the email is proven.
    const early = await http().post('/api/v1/auth/register/check').send({ email: first, emailProof: await registerProof(first) }).expect(200);
    expect(early.body).toEqual({ emailTaken: false, emailReserved: true, phoneTaken: false });
    // Another member cannot change to it either.
    const b = await signUp();
    expect((await changeTo(b, first, 409)).body.code).toBe('EMAIL_TAKEN');
    // Only a keyed hash is stored, never the plain email.
    const rows = await admin.query(`SELECT email_hash FROM retired_emails WHERE user_id = $1`, [m.id]);
    expect(rows.rowCount).toBe(1);
    expect(JSON.stringify(rows.rows)).not.toContain(first.split('@')[0]);

    // The same account takes its old email back: allowed; now the other one is reserved for it.
    // (The other member's try sent a code to it moments ago: move that back past the 30-second gap between codes.)
    await admin.query(`UPDATE otp_challenges SET created_at = now() - interval '1 minute' WHERE target_hash = $1`, [
      keyedHash(config.hashSecret, 'otp-target-email', normalizeEmail(first)),
    ]);
    await changeTo({ cookie: m.cookie, address: next }, first);
    const profile = await http().get('/api/v1/account/profile').set('Cookie', m.cookie).expect(200);
    expect(profile.body.email).toBe(first);
    expect((await register(next)).body.code).toBe('EMAIL_RESERVED');
    expect((await admin.query(`SELECT 1 FROM retired_emails WHERE user_id = $1`, [m.id])).rowCount).toBe(1);
  });
});
