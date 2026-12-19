import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/**
 * Screenshots for the owner's functionality guide (docs/Aangan-Kaise-Chalta-Hai.md, CLAUDE.md section 22).
 * Not a test suite: run by hand at the end of a phase (`pnpm --filter @aangan/e2e guide:shots`), on the local stack with
 * the Turnstile test keys (logged-in screens need a real login). Never runs in CI.
 */
export default defineConfig({
  ...base,
  testDir: './guide',
  retries: 0,
  workers: 1,
  timeout: 90_000,
  projects: [
    { name: 'phone', use: { viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 } },
  ],
});
