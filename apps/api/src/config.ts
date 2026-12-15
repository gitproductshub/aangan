import type { DatabaseSsl } from './database/pool-config.js';

/**
 * App configuration, read once from environment variables.
 * Secrets never live in code or git: they are set in the hosting "Environment Variables" page.
 */
type AppEnvironment = 'development' | 'staging' | 'production';

export interface AppConfig {
  environment: AppEnvironment;
  port: number;
  corsOrigins: string[];
  apiDocs: boolean;
  version: string;
  /** How many proxies sit in front of the API (Render = 1, Vercel rewrite + Render = 2). Used to find the real IP. */
  trustProxyHops: number;
  database: {
    url: string;
    ssl: DatabaseSsl;
    poolMax: number;
  };
}

export const APP_CONFIG = Symbol('APP_CONFIG');

const ENVIRONMENTS: readonly AppEnvironment[] = ['development', 'staging', 'production'];

export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  const environment = (env.APP_ENV ?? 'development') as AppEnvironment;
  if (!ENVIRONMENTS.includes(environment)) {
    throw new Error(`APP_ENV must be one of ${ENVIRONMENTS.join(', ')}`);
  }

  const port = Number(env.PORT ?? 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be a valid port number');
  }

  const corsOrigins = (env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  for (const origin of corsOrigins) {
    const url = new URL(origin);
    if (environment !== 'development' && url.protocol !== 'https:') {
      throw new Error('CORS_ORIGINS must use https outside development');
    }
  }

  // API docs are on by default in development and staging, off in production unless switched on.
  const apiDocs = env.API_DOCS ? env.API_DOCS === 'true' : environment !== 'production';

  const version = env.APP_VERSION ?? env.RENDER_GIT_COMMIT?.slice(0, 7) ?? 'dev';

  const trustProxyHops = Number(env.TRUST_PROXY_HOPS ?? 1);
  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 5) {
    throw new Error('TRUST_PROXY_HOPS must be a number from 0 to 5');
  }

  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const protocol = new URL(databaseUrl).protocol;
  if (protocol !== 'postgresql:' && protocol !== 'postgres:') {
    throw new Error('DATABASE_URL must be a postgresql:// URL');
  }
  const ssl = (env.DATABASE_SSL ?? 'verify') as DatabaseSsl;
  if (ssl !== 'verify' && ssl !== 'off') throw new Error('DATABASE_SSL must be verify or off');
  // An unencrypted database connection is only allowed on a developer machine / CI.
  if (ssl === 'off' && environment !== 'development') {
    throw new Error('DATABASE_SSL=off is only allowed in development');
  }
  const poolMax = Number(env.DATABASE_POOL_MAX ?? 5);
  if (!Number.isInteger(poolMax) || poolMax < 1 || poolMax > 50) {
    throw new Error('DATABASE_POOL_MAX must be a number from 1 to 50');
  }

  return {
    environment,
    port,
    corsOrigins,
    apiDocs,
    version,
    trustProxyHops,
    database: { url: databaseUrl, ssl, poolMax },
  };
}
