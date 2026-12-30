import { randomBytes, randomUUID } from 'node:crypto';
import type { StaffRight } from '@aangan/validation';
import type pg from 'pg';
import { newTotpSecret, totpCode, totpStep } from '../src/auth/totp.js';
import { encryptText, keyedHash } from '../src/common/crypto.js';

/**
 * A member with N logged-in sessions written straight into the database (tests of what happens AFTER a login: live
 * line, audit). The real login flow has its own tests (auth / two-factor).
 */
export async function memberWithSessions(
  admin: pg.Client,
  hashSecret: string,
  options: { role?: string; sessions?: number; lastSeenMinutesAgo?: number; status?: string; name?: string } = {},
): Promise<{ id: string; cookies: string[]; sessionIds: string[] }> {
  const id = randomUUID();
  const role = options.role ?? 'BROKER';
  const email = `t-${id}@example.com`;
  await admin.query(
    `INSERT INTO users (id, role, status, full_name, email, email_normalized, created_at, updated_at)
     VALUES ($1, $2, $4, $5, $3, $3, now() - interval '3 days', now())`,
    [id, role, email, options.status ?? 'ACTIVE', options.name ?? 'Ramesh Patel'],
  );
  const cookies: string[] = [];
  const sessionIds: string[] = [];
  const ago = options.lastSeenMinutesAgo ?? 0;
  for (let i = 0; i < (options.sessions ?? 1); i++) {
    const deviceId = randomUUID();
    const sessionId = randomUUID();
    const token = randomBytes(32).toString('base64url');
    await admin.query(
      `INSERT INTO devices (id, user_id, kind, fingerprint_hash, label) VALUES ($1, $2, $3, $4, 'Test')`,
      [deviceId, id, i === 0 ? 'COMPUTER' : 'PHONE', `fp-${deviceId}`],
    );
    await admin.query(
      `INSERT INTO sessions (id, user_id, device_id, token_hash, remember_me, created_at, last_seen_at, expires_at, two_factor_verified_at)
       VALUES ($1, $2, $3, $4, true, now() - make_interval(mins => $5), now() - make_interval(mins => $5), now() + interval '1 day', now())`,
      [sessionId, id, deviceId, keyedHash(hashSecret, 'session', token), ago],
    );
    cookies.push(`aangan_sid=${token}`);
    sessionIds.push(sessionId);
  }
  return { id, cookies, sessionIds };
}

/** The Terms / Privacy version that is live in the test database (policy-editor.e2e.spec.ts publishes new ones). */
export async function livePolicyVersion(admin: pg.Client): Promise<string> {
  return (await admin.query('SELECT version FROM policy_versions ORDER BY number DESC LIMIT 1')).rows[0].version as string;
}

/** An authenticator for this account; the answer gives a code that was not used yet. */
export async function putAuthenticator(admin: pg.Client, hashSecret: string, userId: string): Promise<() => string> {
  const secret = newTotpSecret();
  await admin.query('UPDATE users SET two_factor_secret_encrypted = $2, two_factor_enabled_at = now() WHERE id = $1', [userId, encryptText(hashSecret, 'two-factor-secret', secret)]);
  let last = 0;
  return () => {
    const now = totpStep(Date.now());
    last = Math.max(now - 1, last + 1);
    return totpCode(secret, last);
  };
}

/** Somebody of the team with exactly these rights (a staff role of its own). */
export async function staffWith(admin: pg.Client, hashSecret: string, rights: StaffRight[], name = 'Meena Staff', scope = 'ALL') {
  const person = await memberWithSessions(admin, hashSecret, { role: 'STAFF', name });
  const role = randomUUID();
  await admin.query('INSERT INTO staff_roles (id, name, rights, scope, updated_at) VALUES ($1, $2, $3, $4, now())', [role, `Role ${role}`, rights, scope]);
  await admin.query('UPDATE users SET staff_role_id = $2 WHERE id = $1', [person.id, role]);
  return person;
}

/** Every change of a setting says why (Phase 10.6). */
const SETTING = /(^|admin\/)(security\/(two-factor|devices)|demo\/setting|listings\/settings(\/(video|per-day))?|map|test-panel\/switch)$/;
export const withWhy = (path: string, body: object): object => (SETTING.test(path) ? { reason: 'For the test of it', ...body } : body);
