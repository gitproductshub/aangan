import { loadConfig } from './config.js';
import { describe, expect, it } from 'vitest';

describe('loadConfig', () => {
  it('uses safe defaults for development', () => {
    expect(loadConfig({})).toEqual({
      environment: 'development',
      port: 4000,
      corsOrigins: [],
      apiDocs: true,
      version: 'dev',
    });
  });

  it('turns API docs off in production unless switched on', () => {
    expect(loadConfig({ APP_ENV: 'production' }).apiDocs).toBe(false);
    expect(loadConfig({ APP_ENV: 'production', API_DOCS: 'true' }).apiDocs).toBe(true);
  });

  it('reads the version from the hosting commit', () => {
    expect(loadConfig({ RENDER_GIT_COMMIT: 'abcdef1234567' }).version).toBe('abcdef1');
    expect(loadConfig({ APP_VERSION: '1.2.3', RENDER_GIT_COMMIT: 'abcdef1' }).version).toBe('1.2.3');
  });

  it('splits CORS origins', () => {
    expect(
      loadConfig({ CORS_ORIGINS: 'http://localhost:3000, http://127.0.0.1:3000' }).corsOrigins,
    ).toEqual(['http://localhost:3000', 'http://127.0.0.1:3000']);
  });

  it('rejects bad values', () => {
    expect(() => loadConfig({ APP_ENV: 'live' })).toThrow('APP_ENV');
    expect(() => loadConfig({ PORT: 'abc' })).toThrow('PORT');
    expect(() => loadConfig({ CORS_ORIGINS: 'not a url' })).toThrow();
    expect(() => loadConfig({ APP_ENV: 'staging', CORS_ORIGINS: 'http://example.com' })).toThrow(
      'https',
    );
  });
});
