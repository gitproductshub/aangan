import type { ErrorEvent } from '@sentry/node';
import { describe, expect, it } from 'vitest';
import { checkAuditDetails } from '../audit/audit.js';
import { scrub } from '../common/scrub.js';
import { loadConfig } from '../config.js';
import { cleanEvent } from './error-reporting.js';

const DB = { DATABASE_URL: 'postgresql://u:p@localhost:5432/aangan', DATABASE_SSL: 'off' };

describe('scrub: no personal data in logs / error reports (V5-24)', () => {
  it('removes emails, phones, codes, tokens and addresses', () => {
    const text = scrub(
      'user ramesh.patel+x@gmail.com phone +91 98765 43210 / 9876543210 code 482913 token eyJhbGciOiJIUzI1NiJ9abc123def456 at postgresql://u:secret@db.host:5432/x',
    );
    expect(text).not.toMatch(/ramesh|gmail|98765|482913|eyJhbG|secret|db\.host/);
    expect(text).toContain('<email>');
    expect(text).toContain('<code>');
    expect(text).toContain('<url>');
  });
  it('keeps ordinary error text readable', () => {
    expect(scrub('TypeError: Cannot read properties of undefined (reading "id")')).toBe(
      'TypeError: Cannot read properties of undefined (reading "id")',
    );
  });
});

describe('Sentry report cleaning', () => {
  it('drops request, breadcrumbs, user details and source lines; scrubs texts', () => {
    const event = cleanEvent({
      type: undefined,
      message: 'failed for a@b.com',
      request: { headers: { cookie: 'aangan_sid=x' }, data: '{"email":"a@b.com"}' },
      breadcrumbs: [{ message: 'x' }],
      server_name: 'host-1',
      user: { id: 'u1', email: 'a@b.com', ip_address: '1.2.3.4' },
      exception: { values: [{ value: 'code 123456 wrong', stacktrace: { frames: [{ vars: { email: 'a@b.com' }, context_line: 'x' }] } }] },
    } as ErrorEvent);
    expect(event.request).toBeUndefined();
    expect(event.breadcrumbs).toBeUndefined();
    expect(event.server_name).toBeUndefined();
    expect(event.user).toEqual({ id: 'u1' });
    expect(JSON.stringify(event)).not.toMatch(/a@b\.com|123456|1\.2\.3\.4|cookie/);
  });

  it('SENTRY_DSN: optional; a wrong value stops the start', () => {
    expect(loadConfig(DB).sentryDsn).toBeNull();
    expect(loadConfig({ ...DB, SENTRY_DSN: 'https://abc123@o1.ingest.us.sentry.io/4501' }).sentryDsn).toBe(
      'https://abc123@o1.ingest.us.sentry.io/4501',
    );
    expect(() => loadConfig({ ...DB, SENTRY_DSN: 'http://abc@sentry.io/1' })).toThrow('SENTRY_DSN');
    expect(() => loadConfig({ ...DB, SENTRY_DSN: 'https://sentry.io/1' })).toThrow('SENTRY_DSN');
  });
});

describe('Audit details never hold personal data', () => {
  it('refuses keys that sound personal, allows encrypted ones and ordinary keys', () => {
    for (const key of ['email', 'oldEmail', 'phone', 'otp', 'code', 'token', 'clientIp', 'new_phone', 'password']) {
      expect(() => checkAuditDetails({ [key]: 'x' }), key).toThrow('personal data');
    }
    expect(() =>
      checkAuditDetails({ oldEmailEncrypted: 'x', emailVia: 'google', status: 200, membership: 'x', reviewFlags: [] }),
    ).not.toThrow();
  });
});

describe('Outside calls: one more try only when it is safe (CLAUDE.md section 21 point 6)', () => {
  it('retries a passing error once, never a clear refusal', async () => {
    const { withRetry, ProviderBusyError } = await import('../common/retry.js');
    let calls = 0;
    await expect(
      withRetry(async () => {
        calls++;
        if (calls === 1) throw new ProviderBusyError(503);
        return 'ok';
      }, { waitMs: 1, retryable: (e) => e instanceof ProviderBusyError }),
    ).resolves.toBe('ok');
    expect(calls).toBe(2);

    calls = 0;
    await expect(
      withRetry(async () => {
        calls++;
        throw new Error('wrong key');
      }, { waitMs: 1, retryable: (e) => e instanceof ProviderBusyError }),
    ).rejects.toThrow('wrong key');
    expect(calls).toBe(1);

    calls = 0;
    await expect(
      withRetry(async () => {
        calls++;
        throw new ProviderBusyError(503);
      }, { waitMs: 1, retryable: () => true }),
    ).rejects.toThrow('503');
    expect(calls).toBe(2);
  });

  it('email: network trouble and "try later" are temporary, a refusal is not', async () => {
    const { isTemporarySmtpError } = await import('../messaging/smtp.adapter.js');
    expect(isTemporarySmtpError({ code: 'ECONNECTION' })).toBe(true);
    expect(isTemporarySmtpError({ responseCode: 421 })).toBe(true);
    expect(isTemporarySmtpError({ code: 'EAUTH', responseCode: 535 })).toBe(false);
    expect(isTemporarySmtpError({ responseCode: 550 })).toBe(false);
  });
});
