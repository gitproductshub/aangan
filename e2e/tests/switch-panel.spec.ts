import { expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, logOut, randomPhone, seedMember } from './panel-helpers';

// "Switch panel" (owner, 25/12/2026; Phase 2.9): Super Admin opens every panel as its marked test account.

const session = (page: Page) => page.evaluate(async () => (await (await fetch('/api/v1/auth/session')).json()) as { member: { role: string; test?: boolean } | null });
const open = async (page: Page, role: string) => {
  await page.getByRole('region', { name: 'Choose a panel' }).getByRole('button', { name: new RegExp(`^${role}`) }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Open panel' }).click();
  await expect(page.getByRole('region', { name: 'Switch panel', exact: true })).toContainText(`Testing: ${role}`);
};

test('Super Admin: from Manage account to the customer panel as a test account, and back', { tag: '@pr' }, async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto('/app/account');
  await page.getByRole('link', { name: 'Open a panel as a test account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Switch panel' }).filter({ visible: true })).toBeVisible();
  await open(page, 'Customer');
  await expect(page).toHaveURL(/\/app$/);
  expect((await session(page)).member).toMatchObject({ role: 'CUSTOMER', test: true });

  // Only the rights of a customer: the pages of Super Admin are closed.
  await page.goto('/app/members');
  await expect(page).toHaveURL(/\/app$/);
  expect(await page.evaluate(async () => (await fetch('/api/v1/admin/members')).status)).toBe(403);
  // Nothing of a login of its own can be changed.
  await page.goto('/app/account');
  await expect(page.getByText('This is a test account.')).toBeVisible();
  for (const name of ['Change email', 'Log out from all devices', 'Delete account', 'Request my data']) await expect(page.getByRole('button', { name })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Open a panel as a test account' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Back to Super Admin' }).click();
  await expect(page).toHaveURL(/\/app\/switch-panel$/);
  await expect(page.getByRole('region', { name: 'Choose a panel' })).toBeVisible();
  expect((await session(page)).member).toMatchObject({ role: 'SUPER_ADMIN' });
  await expect(page.getByRole('region', { name: 'Switch panel', exact: true })).toHaveCount(0);
});

test('Switch panel: the other five panels open too; off = closed, and back to default; logging out while testing ends everything', async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto('/app/switch-panel');
  for (const role of ['Broker', 'Builder', 'Developer', 'Vendor', 'Staff']) {
    await open(page, role);
    await expect(page.getByText('Your dashboard is ready').first()).toBeVisible();
    await page.getByRole('button', { name: 'Back to Super Admin' }).click();
    await expect(page.getByRole('region', { name: 'Choose a panel' })).toBeVisible();
  }
  await open(page, 'Vendor');
  await logOut(page);
  await page.goto('/app');
  await expect(page).toHaveURL(/\/login$/);
});

test('a member finds no Switch panel, also not by its address', async ({ page }) => {
  await loginAs(page, await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone()));
  await page.goto('/app/account');
  await expect(page.getByRole('button', { name: 'Request my data' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open a panel as a test account' })).toHaveCount(0);
  await page.goto('/app/switch-panel');
  await expect(page).toHaveURL(/\/app$/);
});
