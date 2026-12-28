import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const DB = { DATABASE_URL: 'postgresql://u:p@db.example.com:5432/aangan' };
/** Everything staging / live must have (owner rule 15 Dec: checked at start). Test-only values. */
const DEPLOY = {
  ...DB,
  HASH_SECRET: 'x'.repeat(40),
  TURNSTILE_SITE_KEY: 'site',
  TURNSTILE_SECRET_KEY: 'secret',
  BREVO_SMTP_LOGIN: 'login@smtp-brevo.com',
  BREVO_SMTP_KEY: 'test-smtp-key',
  BREVO_FROM: 'Aangan <no-reply@example.com>',
  GOOGLE_CLIENT_ID: '123-abc.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'test-google-secret',
  GOOGLE_REDIRECT_URI: 'https://aangan.example/api/v1/auth/google/callback',
};

describe('loadConfig', () => {
  it('uses safe defaults for development', () => {
    expect(loadConfig(DB)).toEqual({
      environment: 'development',
      port: 4000,
      corsOrigins: [],
      apiDocs: true,
      version: 'dev',
      trustProxyHops: 1,
      trustCloudflareIp: false,
      database: { url: DB.DATABASE_URL, ssl: 'verify', poolMax: 5 },
      hashSecret: 'development-only-hash-secret-0123456789',
      email: { smtp: null, brevo: null },
      rateLimits: { perIpPerMinute: 3000, perAccountPerMinute: 240, login: 600, otpSend: 300, otpVerify: 600 },
      captcha: { turnstile: null, recaptcha: null },
      google: null,
      support: { phone: null, whatsapp: null },
      versionPolicy: { minBuild: 0, blocked: [] },
      superAdminEmail: null,
      sentryDsn: null,
      translation: null,
      storage: null,
      maps: { ola: null, google: null, free: { tilesUrl: 'https://tile.openstreetmap.org', searchUrl: 'https://nominatim.openstreetmap.org', clientName: 'property-website-map/1.0' } },
    });
  });

  it('map keys: each company alone, Google only with both, other addresses only in development (Phase 3.5b)', () => {
    const keys = { OLA_MAPS_API_KEY: ' o ', GOOGLE_MAPS_BROWSER_KEY: 'b', GOOGLE_MAPS_SERVER_KEY: 's', OLA_MAPS_URL: 'http://127.0.0.1:1' };
    expect(loadConfig({ ...DB, ...keys }).maps).toMatchObject({ ola: { apiKey: 'o', url: 'http://127.0.0.1:1' }, google: { browserKey: 'b', serverKey: 's', tilesUrl: 'https://tile.googleapis.com' } });
    expect(loadConfig({ ...DB, GOOGLE_MAPS_BROWSER_KEY: 'b' }).maps).toMatchObject({ ola: null, google: null });
  });

  it('photo storage: all four settings or none is used, and it never stops the start', () => {
    const keys = { S3_ENDPOINT: 'https://x.example.com/storage/v1/s3/', S3_REGION: 'ap-south-1', S3_ACCESS_KEY_ID: 'id', S3_SECRET_ACCESS_KEY: 'secret' };
    expect(loadConfig({ ...DB, ...keys }).storage).toEqual({ endpoint: 'https://x.example.com/storage/v1/s3', region: 'ap-south-1', accessKeyId: 'id', secretAccessKey: 'secret', bucket: 'aangan-files' });
    expect(loadConfig({ ...DB, ...keys, S3_REGION: '' }).storage).toBeNull();
    expect(loadConfig({ ...DB, ...keys, S3_ENDPOINT: 'not an address' }).storage).toBeNull();
  });

  it('version policy: optional minimum build + switched-off versions, a wrong value stops the start', () => {
    expect(loadConfig({ ...DB, APP_MIN_BUILD: '202612171530', APP_BLOCKED_VERSIONS: 'abc1234, def5678' }).versionPolicy).toEqual({
      minBuild: 202612171530,
      blocked: ['abc1234', 'def5678'],
    });
    expect(() => loadConfig({ ...DB, APP_MIN_BUILD: 'old' })).toThrow('APP_MIN_BUILD');
    expect(() => loadConfig({ ...DB, APP_BLOCKED_VERSIONS: 'a b' })).toThrow('APP_BLOCKED_VERSIONS');
  });

  it('support number: +91 and 10 digits, WhatsApp defaults to the same, a wrong one stops the start', () => {
    expect(loadConfig({ ...DB, SUPPORT_PHONE: '+91 98765-43210' }).support).toEqual({
      phone: '+919876543210',
      whatsapp: '+919876543210',
    });
    expect(loadConfig({ ...DB, SUPPORT_PHONE: '+919876543210', SUPPORT_WHATSAPP: '+919000000001' }).support.whatsapp).toBe(
      '+919000000001',
    );
    expect(() => loadConfig({ ...DB, SUPPORT_PHONE: '12345' })).toThrow('SUPPORT_PHONE');
  });

  it('rate limits come from the env (owner rule 16 Dec), never below 1', () => {
    expect(loadConfig({ ...DB, RATE_LIMIT_LOGIN: '7', RATE_LIMIT_PER_IP: '300' }).rateLimits).toMatchObject({
      login: 7,
      perIpPerMinute: 300,
    });
    expect(() => loadConfig({ ...DB, RATE_LIMIT_OTP_SEND: '0' })).toThrow('RATE_LIMIT_OTP_SEND must be a number');
    expect(() => loadConfig({ ...DB, RATE_LIMIT_PER_ACCOUNT: 'many' })).toThrow('RATE_LIMIT_PER_ACCOUNT');
  });

  it('needs a real HASH_SECRET outside development', () => {
    expect(() => loadConfig({ ...DEPLOY, APP_ENV: 'staging', HASH_SECRET: '' })).toThrow('HASH_SECRET');
    expect(() => loadConfig({ ...DEPLOY, APP_ENV: 'staging', HASH_SECRET: 'short' })).toThrow('HASH_SECRET');
    expect(loadConfig({ ...DEPLOY, APP_ENV: 'staging' }).hashSecret).toBe('x'.repeat(40));
  });

  it('staging / live: lists every missing setting by name, never a value', () => {
    const run = (env: NodeJS.ProcessEnv) => {
      try {
        loadConfig(env);
        return 'started';
      } catch (e) {
        return (e as Error).message;
      }
    };
    expect(run({ DATABASE_URL: DB.DATABASE_URL, APP_ENV: 'staging' })).toBe(
      'Missing settings: HASH_SECRET, TURNSTILE_SITE_KEY, TURNSTILE_SECRET_KEY, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, BREVO_SMTP_LOGIN, BREVO_SMTP_KEY, BREVO_FROM',
    );
    expect(run({ ...DEPLOY, APP_ENV: 'production', BREVO_SMTP_KEY: '' })).toBe('Missing settings: BREVO_SMTP_KEY');
    // The own domain server instead of Brevo (live) is enough; a half own-server set names its missing parts.
    const own = { SMTP_HOST: 'mail.example.com', SMTP_PORT: '587', SMTP_USER: 'u', SMTP_PASSWORD: 'p', SMTP_FROM: 'a@example.com' };
    const noBrevo = { ...DEPLOY, BREVO_SMTP_LOGIN: '', BREVO_SMTP_KEY: '', BREVO_FROM: '' };
    expect(run({ ...noBrevo, ...own, APP_ENV: 'production' })).toBe('started');
    expect(run({ ...noBrevo, SMTP_HOST: 'mail.example.com', APP_ENV: 'production' })).toBe(
      'Missing settings: SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM',
    );
    // A broken database URL is named, but its password never appears.
    const bad = run({ ...DEPLOY, APP_ENV: 'staging', DATABASE_URL: 'postgresql://u:SECRET-PW@[bad' });
    expect(bad).toBe('DATABASE_URL is not a valid URL');
    expect(bad).not.toContain('SECRET-PW');
    expect(run({ ...DEPLOY, APP_ENV: 'staging', BREVO_SMTP_KEY: 'SECRET-KEY', BREVO_FROM: 'x' })).not.toContain('SECRET-KEY');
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
    expect(() => loadConfig({ ...DEPLOY, ...smtp, SMTP_TLS: 'off', APP_ENV: 'staging' })).toThrow('SMTP_TLS');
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
    expect(loadConfig({ ...DEPLOY, APP_ENV: 'production' }).apiDocs).toBe(false);
    expect(loadConfig({ ...DEPLOY, APP_ENV: 'production', API_DOCS: 'true' }).apiDocs).toBe(true);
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
      loadConfig({ ...DEPLOY, APP_ENV: 'staging', CORS_ORIGINS: 'http://example.com' }),
    ).toThrow('https');
    expect(() => loadConfig({ ...DB, TRUST_PROXY_HOPS: '9' })).toThrow('TRUST_PROXY_HOPS');
  });

  it('requires a postgres database URL', () => {
    expect(() => loadConfig({})).toThrow('DATABASE_URL is required');
    expect(() => loadConfig({ DATABASE_URL: 'mysql://x@y/z' })).toThrow('postgresql://');
    expect(() => loadConfig({ ...DB, DATABASE_POOL_MAX: '0' })).toThrow('DATABASE_POOL_MAX');
  });

  it('own server: database and storage without TLS only under a plain name inside the private Docker network', () => {
    const inside = { ...DEPLOY, APP_ENV: 'staging', DATABASE_SSL: 'off', DATABASE_URL: 'postgresql://postgres:x@aangan-db:5432/aangan' };
    expect(loadConfig(inside).database.ssl).toBe('off');
    for (const host of ['localhost', '127.0.0.1', 'db.example.com', '[::1]']) {
      expect(() => loadConfig({ ...inside, DATABASE_URL: `postgresql://postgres:x@${host}:5432/aangan` })).toThrow('DATABASE_SSL=off');
    }
    const keys = { S3_REGION: 'local', S3_ACCESS_KEY_ID: 'id', S3_SECRET_ACCESS_KEY: 'secret' };
    expect(loadConfig({ ...inside, ...keys, S3_ENDPOINT: 'http://aangan-files:7070' }).storage?.endpoint).toBe('http://aangan-files:7070');
    expect(loadConfig({ ...inside, ...keys, S3_ENDPOINT: 'http://files.example.com' }).storage).toBeNull();
  });

  it('allows an unencrypted database connection only in development', () => {
    expect(loadConfig({ ...DB, DATABASE_SSL: 'off' }).database.ssl).toBe('off');
    expect(() => loadConfig({ ...DEPLOY, DATABASE_SSL: 'off', APP_ENV: 'staging' })).toThrow(
      'only allowed in development',
    );
    expect(() => loadConfig({ ...DB, DATABASE_SSL: 'maybe' })).toThrow('verify or off');
  });
});

describe('SUPER_ADMIN_EMAIL', () => {
  it('is read lower-case, and a wrong value stops the start', () => {
    expect(loadConfig({ DATABASE_URL: 'postgresql://a:b@localhost/c', SUPER_ADMIN_EMAIL: ' Owner@Example.com ' }).superAdminEmail).toBe('owner@example.com');
    expect(() => loadConfig({ DATABASE_URL: 'postgresql://a:b@localhost/c', SUPER_ADMIN_EMAIL: 'not-an-email' })).toThrow('SUPER_ADMIN_EMAIL');
  });
});
