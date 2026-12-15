import { rootCertificates } from 'node:tls';
import type { PoolConfig } from 'pg';
import { SUPABASE_ROOT_CA } from './supabase-ca.js';

export type DatabaseSsl = 'verify' | 'off';

// Connection-string parameters that would override the TLS settings below.
const OVERRIDING_PARAMS = ['sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'ssl', 'uselibpqcompat'];

/**
 * Pool settings for PostgreSQL. With `verify`, TLS is required and the server certificate is checked
 * (normal public CAs + the Supabase root CA), so the connection cannot be silently intercepted.
 */
export function buildPoolConfig(databaseUrl: string, ssl: DatabaseSsl, max: number): PoolConfig {
  const url = new URL(databaseUrl);
  for (const param of OVERRIDING_PARAMS) url.searchParams.delete(param);

  return {
    connectionString: url.toString(),
    ssl: ssl === 'off' ? false : { ca: [...rootCertificates, SUPABASE_ROOT_CA], rejectUnauthorized: true },
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  };
}
