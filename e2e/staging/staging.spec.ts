import { expect, type Page, test } from '@playwright/test';

// Pages that exist now. Every phase adds its new pages here.
const PAGES = ['/', '/login', '/design', '/app'];
// API answers that are right even though they are not 2xx. Empty now: the web asks "who is logged in" through the
// always-200 /auth/session, so a logged-out visit has no 401 (and no console error). Add an entry only with a reason.
const EXPECTED_NOT_2XX: RegExp[] = [];

interface Watch {
  api: string[];
  errors: string[];
}

/** Records every /api/v1 answer and every console error of OUR pages (Cloudflare's own iframe is not ours). */
function watch(page: Page, origin: string): Watch {
  const w: Watch = { api: [], errors: [] };
  page.on('response', (res) => {
    const url = res.url();
    if (!url.startsWith(`${origin}/api/v1/`)) return;
    const path = url.slice(origin.length).split('?')[0] ?? url;
    const ok = res.status() < 300 || EXPECTED_NOT_2XX.some((re) => re.test(path));
    if (!ok) w.api.push(`${res.request().method()} ${path} -> ${res.status()}`);
  });
  page.on('response', (res) => {
    if (res.url().startsWith(origin) && res.status() >= 400 && !res.url().includes('/api/v1/')) {
      w.errors.push(`${res.status()} ${res.url().slice(origin.length)}`);
    }
  });
  page.on('console', (msg) => {
    const where = msg.location().url;
    if (msg.type() === 'error' && (where === '' || where.startsWith(origin))) w.errors.push(msg.text().slice(0, 200));
  });
  page.on('pageerror', (err) => w.errors.push(`page error: ${err.message.slice(0, 200)}`));
  return w;
}

test('API and website are Live with the same version, health ok', async ({ request, baseURL }) => {
  const ready = await request.get(`${baseURL}/api/v1/health/ready`);
  expect(ready.status()).toBe(200);
  const body = (await ready.json()) as { status: string; database: string; version: string; captcha: string; email: string };
  // Hourly provider check (owner rule 16 Dec): the live Turnstile and Brevo keys work.
  expect(body).toMatchObject({ status: 'ok', database: 'ok', captcha: 'ok', email: 'ok' });
  if (process.env.EXPECT_VERSION) expect(process.env.EXPECT_VERSION.startsWith(body.version)).toBe(true);
  expect((await request.get(`${baseURL}/favicon.ico`)).status()).toBe(200);
});

// Rate limit (V5-24, owner rule 16 Dec): Send OTP more than the limit from one IP = 429 with a clear code and wait.
// An empty body is enough (the limit is counted first), so no email is sent. Both projects share the IP and route.
test('rate limit: too many Send OTP from one IP = 429 TOO_MANY_REQUESTS', async ({ request, baseURL }) => {
  let blocked: { status: number; body: { code?: string; retryAfterSeconds?: number } } | undefined;
  for (let i = 0; i < 25 && !blocked; i++) {
    const res = await request.post(`${baseURL}/api/v1/otp/email/send`, { data: {} });
    if (res.status() === 429) blocked = { status: 429, body: await res.json() };
    else expect(res.status()).toBe(400);
  }
  expect(blocked?.body.code).toBe('TOO_MANY_REQUESTS');
  expect(blocked?.body.retryAfterSeconds).toBeGreaterThan(0);
});

for (const path of PAGES) {
  test(`${path}: loads, no 404 links, no failed API call, no console error`, async ({ page, request, baseURL }) => {
    const origin = baseURL ?? '';
    const w = watch(page, origin);
    const res = await page.goto(path, { waitUntil: 'load' });
    expect(res?.status()).toBeLessThan(400);
    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
    const links = await page.locator('a[href^="/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
    for (const href of new Set(links)) expect((await request.get(`${origin}${href}`)).status(), href).toBeLessThan(400);
    expect(w.api).toEqual([]);
    expect(w.errors).toEqual([]);
  });
}

test('login: every button works; security check box shows', async ({ page, baseURL }) => {
  const w = watch(page, baseURL ?? '');
  await page.goto('/login');
  const card = page.locator('form').filter({ has: page.getByRole('heading', { level: 1 }) });
  // Security check: Cloudflare's box (or, if it cannot load, the "Check again" button) is on the page.
  await expect(card.locator('input[name="cf-turnstile-response"], button:has-text("Check again")').first()).toBeAttached({
    timeout: 20_000,
  });
  await card.getByRole('button', { name: 'Create account' }).click();
  await expect(card.getByText('Coming soon')).toBeVisible();
  const remember = page.getByRole('checkbox', { name: 'Remember me' });
  await page.getByText('Remember me', { exact: true }).click();
  await expect(remember).toHaveAttribute('aria-checked', 'false');
  await remember.click();
  await expect(remember).toHaveAttribute('aria-checked', 'true');
  for (const name of ['Terms & Conditions', 'Privacy Policy']) {
    await page.getByRole('button', { name }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
  }
  await page.getByRole('button', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Language' }).click();
  await page.getByRole('menuitemradio', { name: /हिंदी/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Welcome back');
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

test('screenshots for the Testing PDF (Light and Dark)', async ({ page, context, baseURL }, info) => {
  for (const theme of ['light', 'dark'] as const) {
    // Light is the default theme (Common p4); the chosen theme lives in the aangan_theme cookie.
    await context.addCookies([{ name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    await page.goto('/login');
    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
    await page.waitForTimeout(3000);
    await page.screenshot({ path: info.outputPath(`login-${info.project.name}-${theme}.png`), fullPage: true });
  }
});
