import { expect, test } from '@playwright/test';

test('website opens', { tag: '@pr' }, async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Find your home, plot, land or shop');
});

test('API health answers on /api/v1', { tag: '@pr' }, async ({ request }) => {
  const res = await request.get('http://localhost:4000/api/v1/health');
  expect(res.ok()).toBe(true);
  expect(await res.json()).toMatchObject({ status: 'ok' });
});

test('website forwards /api/v1 to the API, and the database is reachable', { tag: '@pr' }, async ({ page }) => {
  const res = await page.request.get('/api/v1/health/ready');
  expect(res.status()).toBe(200);
  expect(await res.json()).toMatchObject({ status: 'ok', database: 'ok' });
});
