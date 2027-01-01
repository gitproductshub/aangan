import { expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, logOut, randomPhone, seedMember } from './panel-helpers';

// "Switch panel" (owner, 25/12/2026; Phase 2.9): Super Admin opens every panel as its marked test account.

const session = (page: Page) => page.evaluate(async () => (await (await fetch('/api/v1/auth/session')).json()) as { member: { role: string; test?: boolean } | null });
/** "Customer 1", "Vendor": the name on its card. */
const open = async (page: Page, role: string) => {
  await page.getByRole('region', { name: 'Choose a test account' }).getByRole('button', { name: new RegExp(`^${role}(?!:)`) }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Open panel' }).click();
  await expect(page.getByRole('region', { name: 'Switch panel', exact: true })).toContainText(`Testing: ${role}`);
};

test('Super Admin: from Manage account to the customer panel as a test account, and back', { tag: '@pr' }, async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto('/app/account');
  await page.getByRole('link', { name: 'Open a panel as a test account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Switch panel' }).filter({ visible: true })).toBeVisible();
  await open(page, 'Customer 1');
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
  await expect(page.getByRole('region', { name: 'Choose a test account' })).toBeVisible();
  expect((await session(page)).member).toMatchObject({ role: 'SUPER_ADMIN' });
  await expect(page.getByRole('region', { name: 'Switch panel', exact: true })).toHaveCount(0);
});

test('Switch panel: the other panels open too; off = closed, and back to default; logging out while testing ends everything', async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto('/app/switch-panel');
  for (const [role, seen] of [['Broker 1', 'My top listing'], ['Builder 1', 'My company'], ['Builder 1: Manager', 'Team'], ['Builder 1: Sales 1', 'My projects'], ['Developer 1', 'My company'], ['Vendor 1', 'My shop'], ['Vendor 4', 'Your shop on Aangan'], ['Staff: Support Agent 1', 'My tickets'], ['Staff: Verification Officer', 'Your pages'], ['Staff: Analyst', '30 days'], ['Staff: Content / Marketing Manager', 'Help and notices']] as const) {
    await open(page, role);
    await expect(page.getByRole('main').getByText(seen).first()).toBeVisible();
    await page.getByRole('button', { name: 'Back to Super Admin' }).click();
    await expect(page.getByRole('region', { name: 'Choose a test account' })).toBeVisible();
  }
  await open(page, 'Vendor 1');
  await logOut(page);
  await page.goto('/app');
  await expect(page).toHaveURL(/\/login$/);
});

test('"Add test properties": there at once, a second test customer finds them, and call shows a number that calls nobody', async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto('/app/switch-panel');
  const props = page.getByRole('region', { name: 'Test properties' });
  await props.getByRole('button', { name: 'Add test properties' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Add test properties' }).click();
  await expect(page.getByText(/test properties added|All of them are there already/)).toBeVisible({ timeout: 20_000 });
  await expect(props.getByRole('listitem').filter({ hasText: /Test (Customer|Broker) \d/ }).first()).toBeVisible();
  await open(page, 'Customer 2');
  await page.goto('/app/find?for=SELL&q=Khamdhrol');
  const plot = page.getByRole('main').getByRole('link', { name: /Khamdhrol Road/ }).first();
  await expect(plot).toBeVisible();
  await plot.click();
  await expect(page.getByRole('main').getByText('Test property 5.', { exact: false }).first()).toBeVisible();
  await page.goto('/app/account');
  await expect(page.getByText(/its number calls nobody/)).toBeVisible();
});

test('a member finds no Switch panel, also not by its address', async ({ page }) => {
  await loginAs(page, await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone()));
  await page.goto('/app/account');
  await expect(page.getByRole('button', { name: 'Request my data' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open a panel as a test account' })).toHaveCount(0);
  await page.goto('/app/switch-panel');
  await expect(page).toHaveURL(/\/app$/);
});
