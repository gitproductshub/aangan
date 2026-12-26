import { expect, test } from '@playwright/test';

// Phase 1.11: installable app files, the 404 page and the offline page (Common p4, V5-19).
test('404 page: plain words, one button back home, in the chosen language', { tag: '@pr' }, async ({ page }) => {
  const res = await page.goto('/this-page-does-not-exist');
  expect(res?.status()).toBe(404);
  await expect(page.getByText('Page not found')).toBeVisible();
  await page.getByRole('link', { name: 'Go to home' }).click();
  await expect(page).toHaveURL('/');
});

test('installable app: manifest, icons and offline page are served', { tag: '@pr' }, async ({ request }) => {
  const manifest = await request.get('/manifest.webmanifest');
  expect(manifest.status()).toBe(200);
  const body = (await manifest.json()) as { name: string; display: string; start_url: string; icons: { src: string }[] };
  expect(body).toMatchObject({ name: 'Aangan', display: 'standalone', start_url: '/start' });
  for (const icon of body.icons) expect((await request.get(icon.src)).status()).toBe(200);
  const offline = await request.get('/offline.html');
  expect(offline.status()).toBe(200);
  expect(await offline.text()).toContain('No internet');
});

test('offline page: shows the saved language and a Try again button', { tag: '@pr' }, async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'aangan_lang', value: 'hi', url: baseURL ?? 'http://localhost:3000' }]);
  await page.goto('/offline.html');
  await expect(page.getByRole('heading', { name: 'इंटरनेट नहीं है' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'फिर कोशिश करें' })).toBeVisible();
});

// 18 Dec: the worker must really start (its own CSP once blocked it) and keep the offline page with its script.
test('service worker starts; with no internet the offline page shows in the saved language', { tag: '@pr' }, async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'aangan_lang', value: 'hi', url: baseURL ?? 'http://localhost:3000' }]);
  await page.goto('/login');
  expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state)).toMatch(/^activat/);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.goto('/login').catch(() => undefined);
  const offline = page.getByRole('heading', { name: 'इंटरनेट नहीं है' });
  await expect(offline).toBeVisible();
  // 22 Dec: the phone says "online" a moment before the connection really works. The page must not get stuck then: it
  // opens the wanted page by itself as soon as our site answers, without "Try again".
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(offline).toBeVisible();
  await context.setOffline(false);
  await expect(page.locator('input[type=email]')).toBeVisible({ timeout: 15_000 });
});

test('service worker + version answers', { tag: '@pr' }, async ({ request }) => {
  const sw = await request.get('/sw.js');
  expect(sw.status()).toBe(200);
  expect(sw.headers()['cache-control']).toContain('no-store');
  expect(sw.headers()['content-type']).toContain('javascript');
  const version = await request.get('/app-version');
  expect(version.headers()['cache-control']).toContain('no-store');
  const policy = await request.get('/api/v1/app/version-policy');
  expect(policy.status()).toBe(200);
  expect(await policy.json()).toMatchObject({ minBuild: 0, blocked: [] });
});

// Owner OK 17-18 Dec: install strip on the public pages (Android Chrome); "Later" hides it for exactly 4 minutes, then it
// comes back; never inside the panel.
test('install strip: shows when the browser offers the install; Later hides it for 4 minutes, then it comes back', { tag: '@pr' }, async ({ page }) => {
  // Only the strip is tested here: Cloudflare's captcha frame is kept out, because the fake clock also runs inside it and
  // Cloudflare's own script breaks under it (18 Dec).
  await page.route('https://challenges.cloudflare.com/**', (route) => route.abort());
  await page.clock.install();
  // A returning visitor sees it after 3 seconds instead of 15.
  await page.addInitScript(() => localStorage.setItem('aangan_visits', '1'));
  await page.goto('/login');
  await page.clock.fastForward(4_000);
  const offer = () =>
    page.evaluate(() => {
      window.dispatchEvent(
        Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
          prompt: async () => undefined,
          userChoice: Promise.resolve({ outcome: 'dismissed' }),
        }),
      );
    });
  const strip = page.getByRole('region', { name: 'Install Aangan app' });
  await expect(strip).toHaveCount(0); // the browser has not offered the install yet
  await offer();
  await expect(strip).toBeVisible();
  await expect(strip.getByRole('button', { name: 'Install app' })).toBeVisible();
  await strip.getByRole('button', { name: 'Later' }).click();
  await expect(strip).toHaveCount(0);
  await page.clock.fastForward(3 * 60_000 + 50_000); // 3 min 50 s: still away
  await expect(strip).toHaveCount(0);
  await page.clock.fastForward(15_000); // past 4 minutes: back
  await expect(strip).toBeVisible();
});
