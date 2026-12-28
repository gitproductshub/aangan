import { defineConfig, devices } from '@playwright/test';
import { FAKE_OLA_KEY, fakeMapsEnv } from '../apps/api/test/fake-maps';
import { FAKE_STORAGE_KEY } from '../apps/api/test/fake-storage';
import { E2E_GOOGLE_CLIENT, E2E_GOOGLE_PORT, E2E_GOOGLE_SECRET } from './fake-google';
import { E2E_MAPS_PORT, E2E_STORAGE_PORT } from './global-setup';

const CI = Boolean(process.env.CI);
// Optional local browser path (CI installs its own Chromium).
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;

const PUBLISH = '**/policy-publish.spec.ts';
const SPEED = '**/speed.spec.ts';
const phone = { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } };
const desktop = { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } };

/**
 * E2E rules (CLAUDE.md section 13):
 * - PR runs only tests tagged @pr (the 10-15 most important flows), phone size + desktop.
 * - Nightly / before release runs everything, including @quarantine.
 * - Android = phone-size browser, never an emulator.
 * - 1 retry on CI; a test that still fails is tagged @quarantine and logged in DECISIONS.md.
 */
export default defineConfig({
  testDir: './tests',
  globalSetup: './global-setup.ts',
  timeout: 30_000,
  retries: CI ? 1 : 0,
  forbidOnly: CI,
  workers: CI ? 2 : undefined,
  reporter: CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'off',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath },
  },
  projects: [
    { name: 'phone', testIgnore: [PUBLISH, SPEED], use: phone },
    { name: 'desktop', testIgnore: [PUBLISH, SPEED], use: desktop },
    // Publishing the Terms / Privacy makes EVERY member agree again, also the ones other tests use: these run alone, at the end.
    { name: 'publish-phone', testMatch: PUBLISH, dependencies: ['phone', 'desktop'], use: phone },
    { name: 'publish-desktop', testMatch: PUBLISH, dependencies: ['publish-phone'], use: desktop },
    // Speed is measured with nothing else running: a test beside it takes the processor and the page looks slower than it is.
    { name: 'speed', testMatch: SPEED, dependencies: ['publish-desktop'], use: phone },
  ],
  webServer: [
    {
      command: 'pnpm --filter @aangan/api start',
      cwd: '..',
      url: 'http://localhost:4000/api/v1/health',
      env: {
        PORT: '4000',
        DATABASE_URL: process.env.DATABASE_URL ?? '',
        DATABASE_SSL: process.env.DATABASE_SSL ?? 'off',
        // Emails go to the local test mail catcher (global-setup.ts), never to a real inbox.
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: '2526',
        SMTP_USER: 'e2e',
        SMTP_PASSWORD: 'e2e-only',
        SMTP_FROM: 'Aangan <no-reply@example.com>',
        SMTP_TLS: 'off',
        // Cloudflare Turnstile TESTING keys (public, documented by Cloudflare: always pass, visible widget).
        // https://developers.cloudflare.com/turnstile/troubleshooting/testing/ . Real keys only on staging / live.
        TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
        TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
        // Google login against the local test stand-in (fake-google.ts); only development allows other addresses.
        GOOGLE_CLIENT_ID: E2E_GOOGLE_CLIENT,
        GOOGLE_CLIENT_SECRET: E2E_GOOGLE_SECRET,
        GOOGLE_REDIRECT_URI: 'http://localhost:3000/api/v1/auth/google/callback',
        GOOGLE_AUTH_URL: `http://127.0.0.1:${E2E_GOOGLE_PORT}/auth`,
        GOOGLE_TOKEN_URL: `http://127.0.0.1:${E2E_GOOGLE_PORT}/token`,
        S3_ENDPOINT: `http://127.0.0.1:${E2E_STORAGE_PORT}`,
        S3_REGION: 'ap-south-1',
        S3_ACCESS_KEY_ID: FAKE_STORAGE_KEY,
        S3_SECRET_ACCESS_KEY: 'e2e-only',
        // Ola's key is set, Google's is not: both states are seen in Aangan control > Map.
        OLA_MAPS_API_KEY: FAKE_OLA_KEY,
        ...fakeMapsEnv(`http://127.0.0.1:${E2E_MAPS_PORT}`),
        GEMINI_API_KEY: 'e2e-only-key',
        GEMINI_API_URL: `http://127.0.0.1:${E2E_GOOGLE_PORT}/gemini`,
      },
      reuseExistingServer: !CI,
      timeout: 60_000,
    },
    {
      command: 'pnpm --filter @aangan/web start',
      cwd: '..',
      url: 'http://localhost:3000',
      env: { PORT: '3000' },
      reuseExistingServer: !CI,
      timeout: 60_000,
    },
  ],
});
