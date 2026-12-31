import { expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, randomPhone, seedMember } from './panel-helpers';

// The arrow beside the title on every page of every panel except Home (owner rule 25/12/2026).

const arrow = (page: Page) => page.getByRole('button', { name: 'Go back', exact: true });
const profile = async (page: Page, item: string) => {
  await page.getByRole('button', { name: 'Profile' }).click();
  await page.getByRole('menuitem', { name: item }).click();
};

test('page by page back to Home, which has none; work that is not saved asks first', { tag: '@pr' }, async ({ page }) => {
  await loginAs(page, await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name: 'Kiran Vyas' }));
  await expect(page).toHaveURL(/\/app$/);
  await expect(arrow(page)).toHaveCount(0);
  await profile(page, 'Settings');
  await expect(page).toHaveURL(/\/app\/settings$/);
  await profile(page, 'Manage account');
  await expect(page).toHaveURL(/\/app\/account$/);
  await arrow(page).click();
  await expect(page).toHaveURL(/\/app\/settings$/);
  await profile(page, 'Manage account');
  await page.getByLabel('Full name').fill('Kiran R Vyas');
  await arrow(page).click();
  const ask = page.getByRole('alertdialog', { name: 'Cancel this work?' });
  await ask.getByRole('button', { name: /^No/ }).click();
  await expect(page.getByLabel('Full name')).toHaveValue('Kiran R Vyas');
  await arrow(page).click();
  await ask.getByRole('button', { name: /^Yes/ }).click();
  await expect(page).toHaveURL(/\/app\/settings$/);
  await arrow(page).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(arrow(page)).toHaveCount(0);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
});

test('a page opened from a link: the arrow goes to the page it belongs to, never out of the panel', async ({ page, context }) => {
  await loginAsAdmin(page);
  const fresh = await context.newPage();
  await fresh.goto('/app/settings/policy/preview');
  await arrow(fresh).click();
  await expect(fresh).toHaveURL(/\/app\/settings\/policy$/);
  await arrow(fresh).click();
  await expect(fresh).toHaveURL(/\/app\/settings$/);
  await arrow(fresh).click();
  await expect(fresh).toHaveURL(/\/app$/);
  await expect(arrow(fresh)).toHaveCount(0);
});

test('a tab whose lines open a page: the arrow brings the same tab again', async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto('/app/settings');
  await page.getByRole('link', { name: 'Staff' }).filter({ visible: true }).last().click();
  await page.getByRole('button', { name: 'Roles', exact: true }).click();
  await page.locator('main a[href^="/app/settings/staff/"]').first().click();
  await expect(page).toHaveURL(/\/app\/settings\/staff\/.+/);
  await arrow(page).click();
  await expect(page.getByRole('button', { name: 'Roles', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await arrow(page).click();
  await expect(page).toHaveURL(/\/app\/settings$/);
});

test('every page of Super Admin has exactly one, on one line with its title', async ({ page }) => {
  await loginAsAdmin(page);
  for (const path of ['members', 'approvals', 'agreements', 'listings', 'search', 'todo', 'settings', 'account', 'switch-panel', 'events', 'featured', 'settings/demo', 'settings/lists', 'settings/listings', 'settings/map', 'settings/login', 'settings/watch', 'settings/features', 'settings/emergency', 'settings/broker-data', 'settings/agreements', 'settings/file', 'settings/download', 'settings/deletions', 'settings/news', 'settings/branding', 'settings/website', 'settings/texts', 'settings/messages', 'settings/security', 'settings/staff', 'settings/staff/new', 'settings/team', 'settings/activity', 'settings/phones', 'settings/rera', 'settings/shops', 'settings/policy']) {
    await page.goto(`/app/${path}`);
    await expect(arrow(page), path).toHaveCount(1);
    const title = page.getByRole('heading', { level: 1 }).filter({ visible: true });
    const [a, b] = [await arrow(page).boundingBox(), await title.boundingBox()];
    expect(a!.x + a!.width, path).toBeLessThanOrEqual(b!.x);
    expect(a!.y + a!.height, path).toBeGreaterThan(b!.y);
  }
});
