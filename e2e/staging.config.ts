import { defineConfig, devices } from '@playwright/test';

/**
 * Staging check (owner "Done ki checklist", 16 Dec, CLAUDE.md section 18): a real browser on the staging URL, after
 * the new API and website are Live. Run: pnpm e2e:staging (STAGING_URL to check another address).
 * It never runs against localhost and never logs in (no accounts on staging yet); the real captcha cannot be solved by
 * a robot, so the full login with a code is covered by the local E2E with Cloudflare's testing keys.
 */
export default defineConfig({
  testDir: './staging',
  timeout: 90_000,
  retries: 0,
  // One file holds all of it: its tests run side by side, or it takes a quarter of an hour.
  fullyParallel: true,
  workers: 4,
  reporter: 'list',
  use: {
    baseURL: process.env.STAGING_URL ?? 'https://aangans.duckdns.org:8443',
    trace: 'off',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined },
  },
  projects: [
    { name: 'phone-360', use: { ...devices['Pixel 7'], viewport: { width: 360, height: 800 } } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
  ],
});
