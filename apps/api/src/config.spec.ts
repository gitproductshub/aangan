import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const DB = { DATABASE_URL: 'postgresql://u:p@db.example.com:5432/aangan' };

describe('loadConfig', () => {
  it('uses safe defaults for development', () => {
    expect(loadConfig(DB)).toEqual({
      environment: 'development',
      port: 4000,
      corsOrigins: [],
      apiDocs: true,
      version: 'dev',
      trustProxyHops: 1,
      database: { url: DB.DATABASE_URL, ssl: 'verify', poolMax: 5 },
      hashSecret: 'development-only-hash-secret-0123456789',
      email: { smtp: null, brevo: null },
      captcha: { turnstile: null, recaptcha: null },
    });
  });

  it('needs a real HASH_SECRET outside development', () => {
    expect(() => loadConfig({ ...DB, APP_ENV: 'staging' })).toThrow('HASH_SECRET');
    expect(() => loadConfig({ ...DB, APP_ENV: 'staging', HASH_SECRET: 'short' })).toThrow('HASH_SECRET');
    expect(loadConfig({ ...DB, APP_ENV: 'staging', HASH_SECRET: 'x'.repeat(40) }).hashSecret).toBe('x'.repeat(40));
  });

  it('reads the SMTP server (TLS from the port) and refuses half a setup', () => {
    const smtp = { SMTP_HOST: 'mail.example.com', SMTP_PORT: '465', SMTP_USER: 'otp', SMTP_PASSWORD: 'pw', SMTP_FROM: 'Aangan <no-reply@example.com>' };
    expect(loadConfig({ ...DB, ...smtp }).email.smtp).toEqual({
      host: 'mail.example.com', port: 465, user: 'otp', password: 'pw', from: 'Aangan <no-reply@example.com>', tls: 'implicit',
    });
    expect(loadConfig({ ...DB, ...smtp, SMTP_PORT: '587' }).email.smtp?.tls).toBe('starttls');
    // Render free blocks 25 / 465 / 587: the owner's server can use 2525, with TLS chosen if needed.
    expect(loadConfig({ ...DB, ...smtp, SMTP_PORT: '2525' }).email.smtp?.tls).toBe('starttls');
    expect(loadConfig({ ...DB, ...smtp, SMTP_PORT: '2525', SMTP_TLS: 'implicit' }).email.smtp?.tls).toBe('implicit');
    expect(() => loadConfig({ ...DB, ...smtp, SMTP_TLS: 'maybe' })).toThrow('SMTP_TLS');
    expect(() => loadConfig({ ...DB, SMTP_HOST: 'mail.example.com' })).toThrow('SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM');
    expect(() => loadConfig({ ...DB, ...smtp, SMTP_FROM: 'Aangan' })).toThrow('SMTP_FROM');
    expect(() => loadConfig({ ...DB, ...smtp, SMTP_TLS: 'off', APP_ENV: 'staging', HASH_SECRET: 'x'.repeat(40) })).toThrow('SMTP_TLS');
  });

  it('reads Brevo (login + SMTP key + sender; port 2525 because Render free blocks 587 / 465)', () => {
    const brevo = { BREVO_SMTP_LOGIN: '9a1b2c001@smtp-brevo.com', BREVO_SMTP_KEY: 'test-smtp-key', BREVO_FROM: 'Aangan <no-reply@example.com>' };
    expect(loadConfig({ ...DB, ...brevo }).email).toEqual({
      smtp: null,
      brevo: {
        host: 'smtp-relay.brevo.com', port: 2525, user: brevo.BREVO_SMTP_LOGIN, password: 'test-smtp-key',
        from: 'Aangan <no-reply@example.com>', tls: 'starttls',
      },
    });
    expect(loadConfig({ ...DB, ...brevo, BREVO_SMTP_PORT: '465' }).email.brevo?.tls).toBe('implicit');
    expect(() => loadConfig({ ...DB, ...brevo, BREVO_SMTP_PORT: '25' })).toThrow('BREVO_SMTP_PORT');
    expect(() => loadConfig({ ...DB, BREVO_SMTP_KEY: 'k' })).toThrow('BREVO_SMTP_LOGIN, BREVO_FROM');
    expect(() => loadConfig({ ...DB, ...brevo, BREVO_FROM: 'someone' })).toThrow('BREVO_FROM');
  });

  it('reads captcha keys in pairs', () => {
    const c = loadConfig({ ...DB, TURNSTILE_SITE_KEY: 'site', TURNSTILE_SECRET_KEY: 'secret' }).captcha;
    expect(c).toEqual({ turnstile: { siteKey: 'site', secretKey: 'secret' }, recaptcha: null });
    expect(() => loadConfig({ ...DB, RECAPTCHA_SITE_KEY: 'site' })).toThrow('RECAPTCHA_SECRET_KEY');
  });

  it('turns API docs off in production unless switched on', () => {
    expect(loadConfig({ ...DB, APP_ENV: 'production', HASH_SECRET: 'x'.repeat(40) }).apiDocs).toBe(false);
    expect(loadConfig({ ...DB, APP_ENV: 'production', API_DOCS: 'true', HASH_SECRET: 'x'.repeat(40) }).apiDocs).toBe(true);
  });

  it('reads the version from the hosting commit', () => {
    expect(loadConfig({ ...DB, RENDER_GIT_COMMIT: 'abcdef1234567' }).version).toBe('abcdef1');
    expect(loadConfig({ ...DB, APP_VERSION: '1.2.3', RENDER_GIT_COMMIT: 'abcdef1' }).version).toBe(
      '1.2.3',
    );
  });

  it('splits CORS origins', () => {
    expect(
      loadConfig({ ...DB, CORS_ORIGINS: 'http://localhost:3000, http://127.0.0.1:3000' }).corsOrigins,
    ).toEqual(['http://localhost:3000', 'http://127.0.0.1:3000']);
  });

  it('rejects bad values', () => {
    expect(() => loadConfig({ ...DB, APP_ENV: 'live' })).toThrow('APP_ENV');
    expect(() => loadConfig({ ...DB, PORT: 'abc' })).toThrow('PORT');
    expect(() => loadConfig({ ...DB, CORS_ORIGINS: 'not a url' })).toThrow();
    expect(() =>
      loadConfig({ ...DB, APP_ENV: 'staging', CORS_ORIGINS: 'http://example.com' }),
    ).toThrow('https');
    expect(() => loadConfig({ ...DB, TRUST_PROXY_HOPS: '9' })).toThrow('TRUST_PROXY_HOPS');
  });

  it('requires a postgres database URL', () => {
    expect(() => loadConfig({})).toThrow('DATABASE_URL is required');
    expect(() => loadConfig({ DATABASE_URL: 'mysql://x@y/z' })).toThrow('postgresql://');
    expect(() => loadConfig({ ...DB, DATABASE_POOL_MAX: '0' })).toThrow('DATABASE_POOL_MAX');
  });

  it('allows an unencrypted database connection only in development', () => {
    expect(loadConfig({ ...DB, DATABASE_SSL: 'off' }).database.ssl).toBe('off');
    expect(() => loadConfig({ ...DB, DATABASE_SSL: 'off', APP_ENV: 'staging' })).toThrow(
      'only allowed in development',
    );
    expect(() => loadConfig({ ...DB, DATABASE_SSL: 'maybe' })).toThrow('verify or off');
  });
});
