import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { SMTPServer } from 'smtp-server';
import { FakeMaps } from '../apps/api/test/fake-maps';
import { FakeStorage } from '../apps/api/test/fake-storage';
import { startFakeGoogle } from './fake-google';

/** Port of the test mail catcher; the API in playwright.config.ts sends its emails here. */
export const E2E_SMTP_PORT = 2526;
/** Port of the stand-in for the S3 storage (photos, video, PDFs). */
export const E2E_STORAGE_PORT = 2529;
/** Port of the stand-in for Ola Maps, Google Maps and the free place search. */
export const E2E_MAPS_PORT = 2530;

/**
 * Before the E2E tests: a local mail catcher (so the login tests can read the real email code), and Cloudflare
 * Turnstile switched on in the TEST database. The API runs with Cloudflare's official TESTING keys (playwright.config.ts),
 * so the real widget and the real server check run, and always pass (owner rule 16 Dec). Nothing here touches staging / live.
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

  // Test-only stand-in for Google's account chooser (fake-google.ts): the real Google login flow of our app runs.
  const google = await startFakeGoogle();
  const storage = new FakeStorage();
  await storage.start(E2E_STORAGE_PORT);
  const maps = new FakeMaps();
  await maps.start(E2E_MAPS_PORT);

  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(
    `INSERT INTO platform_settings (key, value, updated_at) VALUES ('security.captcha_provider', '"turnstile"', now())
     ON CONFLICT (key) DO UPDATE SET value = '"turnstile"'`,
  );
  await db.end();

  return async () => {
    await new Promise<void>((resolve) => smtp.close(() => resolve()));
    await storage.stop();
    await maps.stop();
    await new Promise<void>((resolve) => google.close(() => resolve()));
  };
}
