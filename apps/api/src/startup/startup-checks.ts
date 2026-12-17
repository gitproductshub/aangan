import type { INestApplicationContext } from '@nestjs/common';
import { CaptchaService } from '../captcha/captcha.service.js';
import type { CaptchaAdapter } from '../captcha/captcha.types.js';
import type { KeyCheck } from '../common/key-check.js';
import { GOOGLE_OAUTH } from '../auth/auth.controller.js';
import type { GoogleOAuth } from '../auth/google-oauth.js';
import { DatabaseService } from '../database/database.service.js';
import { MessagingService } from '../messaging/messaging.service.js';
import type { EmailAdapter } from '../messaging/messaging.types.js';

export interface StartupReport {
  /** Wrong settings: the server must not start, so the deploy fails and the old version stays live. */
  failures: string[];
  /** Could not be checked (provider down / network): the server starts, the log says so. */
  warnings: string[];
}

const STARTUP_DB_TRIES = 4;

interface Checked {
  readonly id: string;
  checkKeys(): Promise<KeyCheck>;
}

/** Which settings to fix, by name only (a value is never logged). */
const NAMES: Record<string, { keys: string; who: string }> = {
  brevo: { keys: 'BREVO_SMTP_LOGIN / BREVO_SMTP_KEY', who: 'Brevo' },
  smtp: { keys: 'SMTP_HOST / SMTP_USER / SMTP_PASSWORD', who: 'the own mail server' },
  turnstile: { keys: 'TURNSTILE_SECRET_KEY', who: 'Cloudflare Turnstile' },
  recaptcha: { keys: 'RECAPTCHA_SECRET_KEY', who: 'Google reCAPTCHA' },
  google: { keys: 'GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET', who: 'Google login' },
};

/**
 * Owner rule (15 Dec): on start, check that the settings really work. Missing settings are already stopped by
 * loadConfig; here: the database role and every provider key that is set.
 */
export async function checkStartup(deps: {
  database: Pick<DatabaseService, 'ping'>;
  email: readonly EmailAdapter[];
  captcha: readonly CaptchaAdapter[];
  google?: Checked | null;
}): Promise<StartupReport> {
  const report: StartupReport = { failures: [], warnings: [] };
  const providers: Checked[] = [...deps.email, ...deps.captcha, ...(deps.google ? [deps.google] : [])];
  const [databaseOk, ...results] = await Promise.all([
    // Several tries: the old server may still hold the pooler's connections for a moment after a deploy.
    deps.database.ping(STARTUP_DB_TRIES),
    ...providers.map((p) => p.checkKeys().catch((): KeyCheck => 'unreachable')),
  ]);
  if (!databaseOk) {
    report.failures.push('DATABASE_URL (cannot connect, or the database role aangan_app cannot be used)');
  }
  providers.forEach((p, i) => {
    const name = NAMES[p.id] ?? { keys: p.id, who: p.id };
    if (results[i] === 'wrong-keys') report.failures.push(`${name.keys} (${name.who} refused the key)`);
    if (results[i] === 'unreachable') report.warnings.push(`${name.keys}: ${name.who} could not be reached to check the key`);
  });
  return report;
}

export function checkStartupOf(app: INestApplicationContext): Promise<StartupReport> {
  return checkStartup({
    database: app.get(DatabaseService),
    email: app.get(MessagingService).emailAdapters(),
    captcha: app.get(CaptchaService).configuredAdapters(),
    google: app.get<GoogleOAuth | null>(GOOGLE_OAUTH),
  });
}
