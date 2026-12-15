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
    });
  });

  it('turns API docs off in production unless switched on', () => {
    expect(loadConfig({ ...DB, APP_ENV: 'production' }).apiDocs).toBe(false);
    expect(loadConfig({ ...DB, APP_ENV: 'production', API_DOCS: 'true' }).apiDocs).toBe(true);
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
