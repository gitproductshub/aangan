import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { SMTPServer } from 'smtp-server';

/** Port of the test mail catcher; the API in playwright.config.ts sends its emails here. */
export const E2E_SMTP_PORT = 2526;

/**
 * Before the E2E tests: a local mail catcher (so the login tests can read the real email code), and the captcha
 * switched off in the TEST database (the browser cannot solve a real captcha). Nothing here touches staging / live.
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  const dir = mkdtempSync(path.join(tmpdir(), 'aangan-e2e-mails-'));
  process.env.E2E_MAIL_DIR = dir;
  const smtp = new SMTPServer({
    authOptional: true,
    disabledCommands: ['STARTTLS'],
    onAuth: (_auth, _session, cb) => cb(null, { user: 'e2e' }),
    onData(stream, session, cb) {
      let raw = '';
      stream.on('data', (c: Buffer) => (raw += c.toString()));
      stream.on('end', () => {
        const to = session.envelope.rcptTo[0]?.address ?? 'unknown';
        writeFileSync(path.join(dir, `${Date.now()}-${to}.eml`), raw);
        cb();
      });
    },
  });
  await new Promise<void>((resolve) => smtp.listen(E2E_SMTP_PORT, '127.0.0.1', resolve));

  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(
    `INSERT INTO platform_settings (key, value, updated_at) VALUES ('security.captcha_provider', '"off"', now())
     ON CONFLICT (key) DO UPDATE SET value = '"off"'`,
  );
  await db.end();

  return () => new Promise<void>((resolve) => smtp.close(() => resolve()));
}
