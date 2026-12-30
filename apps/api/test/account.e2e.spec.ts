import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { keyedHash } from '../src/common/crypto.js';
import { normalizeEmail } from '../src/common/email.js';
import { livePolicyVersion } from './session-helpers.js';
import { testConfig } from './test-config.js';

const UA = 'Mozilla/5.0 (Linux; Android 14) Chrome/140 Mobile Safari/537.36';

// Settings (Phase 1.9: Common p3-4): profile, devices, logout everywhere, data request, consent, delete account.
describe('Account settings (e2e)', () => {
  let app: INestApplication;
  let admin: pg.Client;
  let policyVersion: string;
  let config: ReturnType<typeof testConfig>;
  const http = () => request(app.getHttpServer());

  const proofFor = async (address: string, purpose: 'REGISTER' | 'ACCOUNT_DELETE'): Promise<string> => {
    const code = String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0');
    const target = keyedHash(config.hashSecret, 'otp-target-email', normalizeEmail(address));
    await admin.query(
      `INSERT INTO otp_challenges (id, purpose, channel, target_hash, code_hash, expires_at, created_at)
       VALUES ($1, $2, 'EMAIL', $3, $4, now() + interval '5 minutes', now())`,
      [randomUUID(), purpose, target, keyedHash(config.hashSecret, 'otp-code', `${target}:${purpose}:${code}`)],
    );
    const res = await http().post('/api/v1/otp/email/verify').send({ email: address, purpose: purpose.toLowerCase(), code }).expect(200);
    return res.body.proof as string;
  };

  /** A registered member with a logged-in browser; returns the cookie and details. */
  const signUp = async (role = 'broker') => {
    const address = `acc-${randomUUID()}@example.com`;
    const phone = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    const res = await http()
      .post('/api/v1/auth/register')
      .set('User-Agent', UA)
      .send({
        role,
        acceptTerms: true,
        acceptPrivacy: true,
        policyVersion,
        fullName: 'Ramesh Patel',
        phone,
        city: 'Junagadh',
        email: address,
        emailProof: await proofFor(address, 'REGISTER'),
      })
      .expect(201);
    const raw = res.headers['set-cookie'] as unknown as string[];
    const cookie = raw.map((c) => c.split(';')[0]).join('; ');
    return { address, phone, cookie, id: res.body.id as string };
  };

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

  it('every route needs a login', async () => {
    for (const path of ['profile', 'devices', 'consent']) await http().get(`/api/v1/account/${path}`).expect(401);
    await http().post('/api/v1/account/logout-all').expect(401);
    await http().post('/api/v1/account/delete').send({}).expect(401);
  });

  it('profile: masked phone, edit name and city (trimmed), audit row', async () => {
    const m = await signUp();
    const p = await http().get('/api/v1/account/profile').set('Cookie', m.cookie).expect(200);
    expect(p.body).toMatchObject({ fullName: 'Ramesh Patel', email: m.address, city: 'Junagadh', dataRequestOpen: false });
    expect(p.body.phoneMasked).toBe(`+91 ${m.phone.slice(0, 2)}••••${m.phone.slice(6)}`);
    expect(JSON.stringify(p.body)).not.toContain(m.phone);

    await http().post('/api/v1/account/profile').set('Cookie', m.cookie).send({ fullName: ' Suresh   Shah ', city: ' Rajkot ' }).expect(204);
    const after = await http().get('/api/v1/account/profile').set('Cookie', m.cookie).expect(200);
    expect(after.body).toMatchObject({ fullName: 'Suresh Shah', city: 'Rajkot' });
    await http().post('/api/v1/account/profile').set('Cookie', m.cookie).send({ fullName: '', city: 'x' }).expect(400);
    const audit = await admin.query(`SELECT 1 FROM audit_logs WHERE actor_user_id = $1 AND action = 'account.profile_update'`, [m.id]);
    expect(audit.rowCount).toBe(1);
  });

  it('devices list shows this device as current; logout-all ends every login', async () => {
    const m = await signUp();
    const list = await http().get('/api/v1/account/devices').set('Cookie', m.cookie).expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({ current: true, kind: 'PHONE' });

    await http().post('/api/v1/account/logout-all').set('Cookie', m.cookie).expect(204);
    await http().get('/api/v1/auth/me').set('Cookie', m.cookie).expect(401);
    const rows = await admin.query('SELECT revoke_reason FROM sessions WHERE user_id = $1', [m.id]);
    expect(rows.rows).toEqual([{ revoke_reason: 'logout_all' }]);
  });

  it('one member cannot see another member\u2019s devices or requests (no IDOR)', async () => {
    const a = await signUp();
    const b = await signUp('customer');
    await http().post('/api/v1/account/data-request').set('Cookie', a.cookie).expect(204);
    const bProfile = await http().get('/api/v1/account/profile').set('Cookie', b.cookie).expect(200);
    expect(bProfile.body.dataRequestOpen).toBe(false);
    const list = await http().get('/api/v1/account/devices').set('Cookie', b.cookie).expect(200);
    expect(list.body).toHaveLength(1);
  });

  it('data request: one open request at a time', async () => {
    const m = await signUp();
    await http().post('/api/v1/account/data-request').set('Cookie', m.cookie).expect(204);
    await http().post('/api/v1/account/data-request').set('Cookie', m.cookie).expect(204);
    const rows = await admin.query(`SELECT kind, status FROM account_requests WHERE user_id = $1`, [m.id]);
    expect(rows.rows).toEqual([{ kind: 'DATA_EXPORT', status: 'OPEN' }]);
    const p = await http().get('/api/v1/account/profile').set('Cookie', m.cookie).expect(200);
    expect(p.body.dataRequestOpen).toBe(true);
  });

  it('consent: current after registration; an older version needs agreeing again (old rows stay)', async () => {
    const m = await signUp();
    const now = await http().get('/api/v1/account/consent').set('Cookie', m.cookie).expect(200);
    expect(now.body).toEqual({ current: true, policyVersion, first: false });

    // Consents are append-only (a trigger refuses changes): the trigger is paused to make a member with an old consent.
    const old = await signUp();
    await admin.query('ALTER TABLE consents DISABLE TRIGGER USER');
    await admin.query(`UPDATE consents SET version = '2020-01-01' WHERE user_id = $1`, [old.id]);
    await admin.query('ALTER TABLE consents ENABLE TRIGGER USER');
    const stale = await http().get('/api/v1/account/consent').set('Cookie', old.cookie).expect(200);
    expect(stale.body.current).toBe(false);

    await http().post('/api/v1/account/consent').set('Cookie', old.cookie).send({ acceptTerms: true, acceptPrivacy: false, policyVersion }).expect(400);
    await http().post('/api/v1/account/consent').set('Cookie', old.cookie).send({ acceptTerms: true, acceptPrivacy: true, policyVersion: '2020-01-01' }).expect(409);
    await http().post('/api/v1/account/consent').set('Cookie', old.cookie).send({ acceptTerms: true, acceptPrivacy: true, policyVersion }).expect(204);
    expect((await http().get('/api/v1/account/consent').set('Cookie', old.cookie)).body.current).toBe(true);
    const rows = await admin.query('SELECT 1 FROM consents WHERE user_id = $1', [old.id]);
    expect(rows.rowCount).toBe(4);
  });

  it('delete account: wrong phone / email / code refused; right ones close the account and log out', async () => {
    const m = await signUp();
    const proof = await proofFor(m.address, 'ACCOUNT_DELETE');
    const wrongPhone = m.phone.startsWith('9') ? `8${m.phone.slice(1)}` : `9${m.phone.slice(1)}`;
    const wrong = await http().post('/api/v1/account/delete').set('Cookie', m.cookie).send({ phone: wrongPhone, email: m.address, proof }).expect(400);
    expect(wrong.body.code).toBe('DELETE_DETAILS_WRONG');
    await http().post('/api/v1/account/delete').set('Cookie', m.cookie).send({ phone: m.phone, email: 'other@example.com', proof }).expect(400);
    // A bad proof (not from a code for this email) is refused and the account stays open.
    const bad = await http().post('/api/v1/account/delete').set('Cookie', m.cookie).send({ phone: m.phone, email: m.address, proof: 'nope' }).expect(400);
    expect(bad.body.code).toBe('OTP_EXPIRED');
    expect((await admin.query('SELECT status FROM users WHERE id = $1', [m.id])).rows[0].status).not.toBe('CLOSED');

    await http().post('/api/v1/account/delete').set('Cookie', m.cookie).send({ phone: m.phone, email: m.address, proof }).expect(204);
    expect((await admin.query('SELECT status FROM users WHERE id = $1', [m.id])).rows[0].status).toBe('CLOSED');
    await http().get('/api/v1/auth/me').set('Cookie', m.cookie).expect(401);
    const req = await admin.query(`SELECT kind, status FROM account_requests WHERE user_id = $1`, [m.id]);
    expect(req.rows).toEqual([{ kind: 'ACCOUNT_DELETE', status: 'OPEN' }]);
    // The proof is single use.
    await http().post('/api/v1/account/delete').set('Cookie', m.cookie).send({ phone: m.phone, email: m.address, proof }).expect(401);
  });

  it('Super Admin and staff cannot delete themselves from Settings', async () => {
    const id = randomUUID();
    const address = `adm-${id}@example.com`;
    const phone = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    await admin.query(
      `INSERT INTO users (id, role, status, full_name, email, email_normalized, phone_hash, created_at, updated_at)
       VALUES ($1, 'STAFF', 'ACTIVE', 'Staff One', $2, $2, $3, now(), now())`,
      [id, address, keyedHash(config.hashSecret, 'phone', `+91${phone}`)],
    );
    // No login route for staff in this phase (2FA, 1.10): the service rule is checked directly.
    const { AccountService } = await import('../src/account/account.service.js');
    const svc = app.get(AccountService);
    await expect(
      svc.deleteAccount({ sessionId: randomUUID(), userId: id, role: 'STAFF', status: 'ACTIVE', fullName: 'S', email: address, sessionKind: 'admin', demo: null, suspendedUntil: null, rowsPerPage: 20, rights: [], team: null, test: null }, { phone, email: address, proof: 'x' }),
    ).rejects.toMatchObject({ code: 'DELETE_NOT_ALLOWED' });
  });
});
