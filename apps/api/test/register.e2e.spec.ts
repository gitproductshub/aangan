import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DemoSettingService } from '../src/auth/demo-setting.service.js';
import { sealTicket } from '../src/auth/registration-ticket.js';
import { createApp } from '../src/bootstrap.js';
import { decryptText, keyedHash } from '../src/common/crypto.js';
import { normalizeEmail } from '../src/common/email.js';
import { livePolicyVersion } from './session-helpers.js';
import { testConfig } from './test-config.js';

const DAY = 24 * 60 * 60_000;
const PHONE_UA = 'Mozilla/5.0 (Linux; Android 14) Chrome/140 Mobile Safari/537.36';

// Registration (Phase 1.7: V3-2, Common p3, V5-20, V5-21).
describe('Registration (e2e)', () => {
  let app: INestApplication;
  let admin: pg.Client;
  let policyVersion: string;
  let config: ReturnType<typeof testConfig>;
  const http = () => request(app.getHttpServer());

  /** A random phone that no other test uses (first digit 6-9). */
  const phone = () => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  const email = (tag = 'reg') => `${tag}-${randomUUID()}@example.com`;

  /** A "register" code for this email, as if just emailed; verified through the real route -> proof. */
  const proofFor = async (address: string): Promise<string> => {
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
  const body = (extra: Record<string, unknown> = {}) => ({
    role: 'broker',
    acceptTerms: true,
    acceptPrivacy: true,
    policyVersion,
    fullName: '  Ramesh   Patel ',
    phone: phone(),
    city: ' Junagadh ',
    ...extra,
  });
  const register = (data: Record<string, unknown>, cookie?: string) => {
    const req = http().post('/api/v1/auth/register').set('User-Agent', PHONE_UA);
    if (cookie) req.set('Cookie', cookie);
    return req.send(data);
  };
  const setCookies = (res: request.Response): string[] => {
    const raw = res.headers['set-cookie'] as unknown;
    return Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  };
  const cookiePair = (res: request.Response, name: string) =>
    setCookies(res).find((c) => c.startsWith(`${name}=`))?.split(';')[0] ?? '';
  const userOf = async (address: string) =>
    (await admin.query('SELECT * FROM users WHERE email_normalized = $1', [normalizeEmail(address)])).rows[0];

  beforeAll(async () => {
    config = testConfig();
    app = await createApp(config);
    await app.init();
    admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
    policyVersion = await livePolicyVersion(admin);
  });

  afterAll(async () => {
    await admin.end();
    await app.close();
  });

  it('broker: account + consent record + demo + logged in (browser session, device cookie)', async () => {
    const address = email();
    const data = body({ email: address, emailProof: await proofFor(address) });
    const res = await register(data).expect(201);
    expect(res.body).toMatchObject({ fullName: 'Ramesh Patel', role: 'BROKER', status: 'DEMO', sessionKind: 'browser' });
    expect(cookiePair(res, 'aangan_sid')).not.toBe('');
    expect(cookiePair(res, 'aangan_did')).not.toBe('');

    const user = await userOf(address);
    expect(user.city).toBe('Junagadh');
    expect(user.email_verified_at).not.toBeNull();
    expect(user.review_flags).toEqual([]);
    expect(Math.abs(user.demo_ends_at.getTime() - (Date.now() + 7 * DAY))).toBeLessThan(60_000);
    // Phone: keyed hash (unique) + encrypted value, never plain (V5-20, V5-24).
    expect(user.phone_hash).toBe(keyedHash(config.hashSecret, 'phone', `+91${data.phone as string}`));
    expect(user.phone_encrypted).not.toContain(data.phone as string);
    expect(decryptText(config.hashSecret, 'phone', user.phone_encrypted)).toBe(`+91${data.phone as string}`);

    const consents = await admin.query('SELECT document, version FROM consents WHERE user_id = $1 ORDER BY document', [user.id]);
    expect(consents.rows).toEqual([
      { document: 'TERMS', version: policyVersion },
      { document: 'PRIVACY', version: policyVersion },
    ]);
    const grants = await admin.query('SELECT * FROM demo_grants WHERE user_id = $1', [user.id]);
    expect(grants.rows).toHaveLength(1);
    expect(grants.rows[0].device_hash).not.toBeNull();
    const audit = await admin.query(`SELECT details FROM audit_logs WHERE actor_user_id = $1 AND action = 'auth.register'`, [user.id]);
    expect(audit.rows[0].details).toMatchObject({ status: 'DEMO', emailVia: 'email_code' });
    expect(JSON.stringify(audit.rows[0].details)).not.toContain(address);

    const me = await http().get('/api/v1/auth/me').set('Cookie', cookiePair(res, 'aangan_sid')).expect(200);
    expect(me.body.id).toBe(user.id);
  });

  it('customer: Active, no demo (P1 Demo: customer has no demo)', async () => {
    const address = email();
    const res = await register(body({ role: 'customer', email: address, emailProof: await proofFor(address) })).expect(201);
    expect(res.body.status).toBe('ACTIVE');
    const user = await userOf(address);
    expect(user.demo_ends_at).toBeNull();
    expect((await admin.query('SELECT 1 FROM demo_grants WHERE user_id = $1', [user.id])).rowCount).toBe(0);
  });

  it('builder gets 10 demo days; Demo Mode OFF = Pending (approval queue)', async () => {
    const a = email();
    await register(body({ role: 'builder', email: a, emailProof: await proofFor(a) })).expect(201);
    const user = await userOf(a);
    expect(Math.abs(user.demo_ends_at.getTime() - (Date.now() + 10 * DAY))).toBeLessThan(60_000);

    const spy = vi
      .spyOn(app.get(DemoSettingService), 'current')
      .mockResolvedValueOnce({ enabled: false, start: 'REGISTRATION', platformDays: 7, days: { BROKER: 7, BUILDER: 10, DEVELOPER: 10, VENDOR: 7 } });
    const b = email();
    const res = await register(body({ role: 'vendor', email: b, emailProof: await proofFor(b) })).expect(201);
    spy.mockRestore();
    expect(res.body.status).toBe('PENDING');
    expect((await userOf(b)).demo_ends_at).toBeNull();
  });

  it('one demo per device (V5-21): a second business account from the same browser waits as Pending, with the reason', async () => {
    const a = email();
    const first = await register(body({ email: a, emailProof: await proofFor(a) })).expect(201);
    const device = cookiePair(first, 'aangan_did');
    const b = email();
    const second = await register(body({ role: 'developer', email: b, emailProof: await proofFor(b) }), device).expect(201);
    expect(second.body.status).toBe('PENDING');
    const user = await userOf(b);
    expect(user.review_flags).toEqual(['DEVICE_USED_DEMO']);
    expect(user.demo_ends_at).toBeNull();
  });

  it('one demo per phone for life (V5-21): a closed account\'s number gets no second demo', async () => {
    const a = email();
    const data = body({ email: a, emailProof: await proofFor(a) });
    await register(data).expect(201);
    // The first account is closed and its number freed (account delete flow later); the demo record stays.
    await admin.query(`UPDATE users SET status = 'CLOSED', phone_hash = NULL WHERE email_normalized = $1`, [normalizeEmail(a)]);
    const b = email();
    const res = await register(body({ phone: data.phone, email: b, emailProof: await proofFor(b) })).expect(201);
    expect(res.body.status).toBe('PENDING');
    expect((await userOf(b)).review_flags).toEqual(['PHONE_USED_DEMO']);
  });

  it('one number = one account (V5-20) and one email = one account (Gmail dots / plus)', async () => {
    const a = email();
    const data = body({ email: a, emailProof: await proofFor(a) });
    await register(data).expect(201);
    const b = email();
    const proofB = await proofFor(b);
    const samePhone = await register(body({ phone: data.phone, email: b, emailProof: proofB })).expect(409);
    expect(samePhone.body.code).toBe('PHONE_TAKEN');
    // The proof was not used up: another number works without a new code.
    await register(body({ email: b, emailProof: proofB })).expect(201);
    // Without a proof of the email nobody learns that a number is taken (no account enumeration, V5-24).
    expect((await register(body({ phone: data.phone, email: email() })).expect(400)).body.code).toBe('EMAIL_NOT_VERIFIED');

    const gmail = `ramesh.${randomUUID().slice(0, 8)}@gmail.com`;
    await register(body({ email: gmail, emailProof: await proofFor(gmail) })).expect(201);
    const variant = gmail.replace('.', '').replace('@', '+x@');
    const sameEmail = await register(body({ email: variant, emailProof: await proofFor(variant) })).expect(409);
    expect(sameEmail.body.code).toBe('EMAIL_TAKEN');
  });

  it('email must be verified: no proof, a used proof or a proof of another email = refused', async () => {
    const a = email();
    expect((await register(body({ email: a })).expect(400)).body.code).toBe('EMAIL_NOT_VERIFIED');
    const proof = await proofFor(a);
    expect((await register(body({ email: email(), emailProof: proof })).expect(400)).body.code).toBe('EMAIL_NOT_VERIFIED');
    await register(body({ email: a, emailProof: proof })).expect(201);
    const b = email();
    const used = await proofFor(b);
    await register(body({ email: b, emailProof: used, phone: '5123456789' })).expect(400); // wrong phone: proof not used
    await register(body({ email: b, emailProof: used })).expect(201);
  });

  it('ticket from login: the email proven at login (code or Google) registers without a new code, Google linked', async () => {
    const a = `tk-${randomUUID()}@gmail.com`;
    const googleSubjectHash = keyedHash(config.hashSecret, 'google-sub', `google-${randomUUID()}`);
    const ticket = `aangan_reg=${sealTicket(config.hashSecret, { email: a, via: 'google', googleSubjectHash })}`;
    const prefill = await http().get('/api/v1/auth/register/prefill').set('Cookie', ticket).expect(200);
    expect(prefill.body).toEqual({ email: a });
    expect((await http().get('/api/v1/auth/register/prefill').expect(200)).body).toEqual({ email: null });

    // A ticket proves only its own email.
    expect((await register(body({ email: email() }), ticket).expect(400)).body.code).toBe('EMAIL_NOT_VERIFIED');
    const res = await register(body({ email: a }), ticket).expect(201);
    expect(setCookies(res).find((c) => c.startsWith('aangan_reg='))).toContain('Max-Age=0');
    expect((await userOf(a)).google_subject_hash).toBe(googleSubjectHash);

    // An expired or changed ticket proves nothing.
    const old = `aangan_reg=${sealTicket(config.hashSecret, { email: a, via: 'email' }, Date.now() - 16 * 60_000)}`;
    expect((await http().get('/api/v1/auth/register/prefill').set('Cookie', old).expect(200)).body.email).toBeNull();
  });

  it('login with a right code but no account gives the ticket (Create account -> email already verified)', async () => {
    const a = email('noacc');
    const code = '246810';
    const target = keyedHash(config.hashSecret, 'otp-target-email', normalizeEmail(a));
    await admin.query(
      `INSERT INTO otp_challenges (id, purpose, channel, target_hash, code_hash, expires_at, created_at)
       VALUES ($1, 'LOGIN', 'EMAIL', $2, $3, now() + interval '5 minutes', now())`,
      [randomUUID(), target, keyedHash(config.hashSecret, 'otp-code', `${target}:LOGIN:${code}`)],
    );
    const res = await http().post('/api/v1/auth/login/email').send({ email: a, code, rememberMe: false }).expect(404);
    expect(res.body.code).toBe('ACCOUNT_NOT_FOUND');
    const ticket = cookiePair(res, 'aangan_reg');
    expect(ticket).not.toBe('');
    const prefill = await http().get('/api/v1/auth/register/prefill').set('Cookie', ticket).expect(200);
    expect(prefill.body.email).toBe(a);
  });

  it('request rules: both consents, a member role only, current policy version, clean name / phone / city', async () => {
    const a = email();
    const proof = await proofFor(a);
    for (const bad of [
      { acceptTerms: false },
      { acceptPrivacy: undefined },
      { role: 'super_admin' },
      { role: 'staff' },
      { fullName: 'R' },
      { fullName: 'Ramesh 123' },
      { phone: '98765' },
      { phone: '+919876543210' },
      { city: '' },
      { email: 'not-an-email' },
    ]) {
      await register(body({ email: a, emailProof: proof, ...bad })).expect(400);
    }
    expect((await register(body({ email: a, emailProof: proof, policyVersion: '2020-01-01' })).expect(409)).body.code).toBe(
      'POLICY_CHANGED',
    );
    // Hindi / Gujarati names and cities are fine.
    await register(body({ email: a, emailProof: proof, fullName: 'रमेश पटेल', city: 'જૂનાગઢ' })).expect(201);
  });

  it('a disposable email is refused even with a ticket (V5-21), with the neutral answer', async () => {
    const a = `x${Date.now()}@mailinator.com`;
    const ticket = `aangan_reg=${sealTicket(config.hashSecret, { email: a, via: 'email' })}`;
    expect((await register(body({ email: a }), ticket).expect(400)).body.code).toBe('EMAIL_DISPOSABLE');
  });

  it('early check (owner 16 Dec): taken email / number told right after the email is verified, proof not used up', async () => {
    const first = email();
    const firstPhone = phone();
    await register(body({ email: first, phone: firstPhone, emailProof: await proofFor(first) })).expect(201);
    // Not proven: refused, so nobody can test which emails / numbers have an account.
    await http().post('/api/v1/auth/register/check').send({ email: email(), phone: firstPhone }).expect(400);
    const fresh = email();
    const proof = await proofFor(fresh);
    const taken = await http().post('/api/v1/auth/register/check').send({ email: fresh, emailProof: proof, phone: firstPhone }).expect(200);
    expect(taken.body).toEqual({ emailTaken: false, emailReserved: false, phoneTaken: true });
    const free = await http().post('/api/v1/auth/register/check').send({ email: fresh, emailProof: proof }).expect(200);
    expect(free.body).toEqual({ emailTaken: false, emailReserved: false, phoneTaken: false });
    // The proof still works for the registration itself.
    await register(body({ email: fresh, emailProof: proof })).expect(201);
    const again = await proofFor(first);
    const emailTaken = await http().post('/api/v1/auth/register/check').send({ email: first, emailProof: again }).expect(200);
    expect(emailTaken.body).toEqual({ emailTaken: true, emailReserved: false, phoneTaken: false });
  });

  it('website answers (owner 16 Dec): a normal refusal comes as 200 + refused, so no red console line; others keep 4xx', async () => {
    const soft = await http()
      .post('/api/v1/auth/register/check')
      .set('X-Aangan-Answer', 'soft')
      .send({ email: email() })
      .expect(200);
    expect(soft.body).toEqual({ statusCode: 400, code: 'EMAIL_NOT_VERIFIED', refused: true });
    const invalid = await http().post('/api/v1/auth/register/check').set('X-Aangan-Answer', 'soft').send({ email: 'x' }).expect(200);
    expect(invalid.body).toMatchObject({ statusCode: 400, refused: true });
    await http().post('/api/v1/auth/register/check').send({ email: email() }).expect(400);
  });

  it('forget: Cancel / a cleared card removes the login ticket from this browser', async () => {
    const res = await http().post('/api/v1/auth/register/forget').expect(204);
    expect(setCookies(res).some((c) => /aangan_reg=;/.test(c) && /Max-Age=0/i.test(c))).toBe(true);
  });

  it('demo_grants: members and staff cannot read it, nobody can change it (database itself)', async () => {
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('role', 'aangan_app', true), set_config('app.user_id', $1, true), set_config('app.role', 'BROKER', true)`, [randomUUID()]);
      expect((await client.query('SELECT count(*)::int AS n FROM demo_grants')).rows[0].n).toBe(0);
      await expect(
        client.query(`INSERT INTO demo_grants (id, user_id, phone_hash, email_hash) VALUES ($1, $1, 'p', 'e')`, [randomUUID()]),
      ).rejects.toThrow();
      await client.query('ROLLBACK');
      await expect(client.query('UPDATE demo_grants SET phone_hash = phone_hash')).rejects.toThrow(/append-only/);
    } finally {
      await client.end();
    }
  });
});
