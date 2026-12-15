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

  return { environment, port, corsOrigins, apiDocs, version };
}
