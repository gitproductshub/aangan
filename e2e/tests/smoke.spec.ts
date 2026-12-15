import { expect, test } from '@playwright/test';

test('website opens', { tag: '@pr' }, async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Aangan');
});

test('API health answers on /api/v1', { tag: '@pr' }, async ({ request }) => {
  const res = await request.get('http://localhost:4000/api/v1/health');
  expect(res.ok()).toBe(true);
  expect(await res.json()).toMatchObject({ status: 'ok' });
});
