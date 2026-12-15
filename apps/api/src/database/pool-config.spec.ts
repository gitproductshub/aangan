import { describe, expect, it } from 'vitest';
import { buildPoolConfig } from './pool-config.js';
import { SUPABASE_ROOT_CA } from './supabase-ca.js';

describe('buildPoolConfig', () => {
  it('requires a verified TLS connection, trusting the Supabase root CA', () => {
    const cfg = buildPoolConfig('postgresql://u:p@pooler.supabase.com:5432/postgres', 'verify', 5);
    expect(cfg.ssl).toMatchObject({ rejectUnauthorized: true });
    expect((cfg.ssl as { ca: string[] }).ca).toContain(SUPABASE_ROOT_CA);
    expect(cfg.max).toBe(5);
  });

  it('removes URL parameters that would weaken TLS', () => {
    const cfg = buildPoolConfig(
      'postgresql://u:p@h:5432/db?sslmode=disable&application_name=aangan',
      'verify',
      5,
    );
    expect(cfg.connectionString).toBe('postgresql://u:p@h:5432/db?application_name=aangan');
  });

  it('can turn TLS off for a local database', () => {
    expect(buildPoolConfig('postgresql://u:p@localhost:5432/db', 'off', 2).ssl).toBe(false);
  });
});
