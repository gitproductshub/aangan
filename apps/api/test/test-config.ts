import { type AppConfig, loadConfig } from '../src/config.js';

/** Config for tests that need the real database (local Docker Postgres or the CI service). */
export function testConfig(extra: NodeJS.ProcessEnv = {}): AppConfig {
  if (!process.env.DATABASE_URL) {
    throw new Error(
      'DATABASE_URL is not set. Start the local database (docker compose up -d postgres) and run migrations.',
    );
  }
  return loadConfig({
    DATABASE_URL: process.env.DATABASE_URL,
    DATABASE_SSL: process.env.DATABASE_SSL ?? 'off',
    ...extra,
  });
}
