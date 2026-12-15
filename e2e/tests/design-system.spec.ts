import { expect, test } from '@playwright/test';

// Phase 1.3: design system page. Language, theme and text size switch the whole page and are remembered.
test('language, theme and text size switch and are remembered', { tag: '@pr' }, async ({ page }) => {
  await page.goto('/design');
  const html = page.locator('html');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Design system');
  await expect(html).toHaveAttribute('data-theme', 'light');

  // Language: English -> Hindi, whole page redrawn.
  await page.getByRole('button', { name: 'Language' }).click();
  await page.getByRole('menuitemradio', { name: 'हिंदी' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('डिज़ाइन सिस्टम');
  await expect(html).toHaveAttribute('lang', 'hi');

  // Theme: header button Light -> Dark.
  await page.getByRole('banner').getByRole('button', { name: 'डार्क' }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe('rgb(14, 17, 20)');

  // Text size: bigger text everywhere.
  await page.getByRole('button', { name: 'बहुत बड़ा' }).click();
  await expect(html).toHaveAttribute('data-text', 'xlarge');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('20px');

  // After reload everything is still the same (no flash: the server draws it right away).
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('डिज़ाइन सिस्टम');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(html).toHaveAttribute('data-text', 'xlarge');
});

test('design page fits the screen without sideways scrolling', { tag: '@pr' }, async ({ page }) => {
  await page.goto('/design');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
