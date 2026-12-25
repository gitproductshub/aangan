import { expect, type Page, test } from '@playwright/test';
import { expectHome, lineOf, loginAs, loginAsAdmin, openLine, randomPhone, seedMember } from './panel-helpers';

// Owner rule 24/12/2026, every role: Back in the middle of work asks "Cancel this work?"; the screen never goes away by mistake.

const ask = (page: Page, name = 'Cancel this work?') => page.getByRole('alertdialog', { name });
const wide = (page: Page) => (page.viewportSize()?.width ?? 1280) >= 1200;
async function oneLine(page: Page, text: string): Promise<void> {
  const line = ask(page).getByText(text);
  expect(await line.evaluate((el) => el.scrollHeight < 1.9 * parseFloat(getComputedStyle(el).fontSize))).toBe(true);
}

test('Super Admin: Back while the authenticator code of a demo change is asked', { tag: '@pr' }, async ({ page }) => {
  const name = `Zback${randomPhone().replace(/\d/g, (d) => 'abcdefghij'[Number(d)] ?? 'a')}`;
  await seedMember('BROKER', 'DEMO', 2, undefined, { name });
  await loginAsAdmin(page);
  // Home first: a panel opened anywhere else has that page as its last screen ("Log out?").
  await expectHome(page, 'superAdmin');
  await page.goto('/app/settings');
  await page.getByRole('link', { name: 'Demo (free trial)' }).click();
  await page.getByRole('searchbox', { name: 'Search members' }).fill(name);
  const row = lineOf(page, name);
  await expect(row).toHaveCount(1);
  // More than five minutes after the login: the server asks for the code again.
  await page.route('**/api/v1/admin/members/*/demo', (route) =>
    route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: 'TWO_FACTOR_REQUIRED' }) }),
  );
  await (await openLine(page, row)).getByRole('button', { name: /^Change/ }).click();
  const card = page.getByRole('dialog');
  await card.getByRole('radio', { name: /More days/ }).click();
  await card.getByRole('button', { name: '15 days' }).click();
  await card.getByLabel('Reason').fill('Asked on the phone');
  await card.getByRole('button', { name: 'Save' }).click();
  await card.getByLabel('6-digit code').fill('12');

  await page.goBack();
  await expect(ask(page)).toBeVisible();
  await oneLine(page, 'It is not finished. Nothing is saved yet.');
  // Again and again, also quickly: only the question.
  await page.evaluate(() => [0, 1, 2].forEach(() => window.history.back()));
  await page.waitForTimeout(400);
  await expect(ask(page)).toHaveCount(1);
  // Escape answers the question with No; the card under it stays.
  await page.keyboard.press('Escape');
  await expect(ask(page)).toHaveCount(0);
  await expect(card.getByLabel('6-digit code')).toHaveValue('12');
  await expect(page).toHaveURL(/\/app\/settings\/demo$/);

  await page.goBack();
  await page.getByRole('button', { name: 'Yes, cancel' }).click();
  await expect(card.getByLabel('6-digit code')).toHaveCount(0);
  await expect(page.getByRole('searchbox', { name: 'Search members' })).toHaveValue(name);
  // Phone: the card of the member, which only shows, is there again.
  if (!wide(page)) await card.getByRole('button', { name: 'Close' }).click();
  // Nothing of the hold is left: one Back = one page.
  await page.goBack();
  await expect(page).toHaveURL(/\/app\/settings$/);
  await page.goBack();
  await expectHome(page, 'superAdmin');
  await page.goBack();
  await expect(ask(page, 'Log out?')).toBeVisible();
});

test('a card closed with Cancel, a reload, and a link in the middle leave no dead Back behind', async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto('/app/settings');
  await page.getByRole('link', { name: 'Super Admins' }).click();
  const add = page.getByRole('button', { name: 'Add Super Admin' });
  const card = page.getByRole('dialog');
  for (let i = 0; i < 3; i++) {
    await add.click();
    await card.getByRole('button', { name: 'Cancel' }).click();
    await expect(card).toHaveCount(0);
  }
  await add.click();
  await page.reload();
  await expect(add).toBeVisible();
  await page.waitForTimeout(500);
  await page.goBack();
  await expect(page).toHaveURL(/\/app\/settings$/);

  // Changed, not saved, and away by a link: then Back twice = this page, then the page before it.
  await page.getByRole('link', { name: 'Security' }).click();
  await page.getByRole('switch', { name: 'Vendor' }).click();
  // Phone: the link stands in the side menu.
  if (page.viewportSize()!.width < 900) await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('link', { name: 'Settings' }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/app\/settings$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/app\/settings\/security$/);
  await expect(page.getByRole('switch', { name: 'Vendor' })).toHaveAttribute('aria-checked', 'false');
  await page.waitForTimeout(500);
  await expect(ask(page)).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/app\/settings$/);
});

test('page with changes that are not saved: No keeps the ticks, Yes goes back', { tag: '@pr' }, async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto('/app/settings');
  await page.getByRole('link', { name: 'Security' }).click();
  const vendor = page.getByRole('switch', { name: 'Vendor' });
  // Nothing changed: Back is a normal Back.
  await expect(vendor).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/app\/settings$/);
  await page.getByRole('link', { name: 'Security' }).click();
  await vendor.click();
  await page.goBack();
  await page.getByRole('button', { name: 'No, continue' }).click();
  await expect(vendor).toHaveAttribute('aria-checked', 'true');
  // A card on top of it: Yes closes only the card.
  await page.getByRole('region', { name: 'Two-step login' }).getByRole('button', { name: 'Save' }).click();
  await page.goBack();
  await page.getByRole('button', { name: 'Yes, cancel' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(vendor).toHaveAttribute('aria-checked', 'true');
  await page.goBack();
  await page.getByRole('button', { name: 'Yes, cancel' }).click();
  await expect(page).toHaveURL(/\/app\/settings$/);
});

test('member: own cards ask too, with their own words where they have them', async ({ page }) => {
  await loginAs(page, await seedMember('BROKER', 'ACTIVE', undefined, randomPhone()));
  await expectHome(page);
  await page.getByRole('button', { name: 'Profile' }).click();
  await page.getByRole('menuitem', { name: 'Manage account' }).click();
  const card = page.getByRole('dialog');
  for (const open of ['Change email', 'Change phone number', 'Delete account']) {
    await page.getByRole('button', { name: open }).first().click();
    await expect(card).toBeVisible();
    await page.goBack();
    await expect(ask(page)).toBeVisible();
    await page.getByRole('button', { name: 'No, continue' }).click();
    await expect(card).toBeVisible();
    await page.goBack();
    await page.getByRole('button', { name: 'Yes, cancel' }).click();
    await expect(card).toHaveCount(0);
    await expect(page).toHaveURL(/\/app\/account$/);
  }
  await page.goBack();
  await expectHome(page);
});

test('log out, here or from another device, with work open: the login page opens and stays', async ({ page }) => {
  await loginAs(page, await seedMember('BROKER', 'ACTIVE', undefined, randomPhone()));
  await page.goto('/app/account');
  await page.getByLabel('Full name').fill('Suresh Shah');
  await page.getByRole('button', { name: 'Profile' }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.waitForTimeout(1500);
  await expect(page).toHaveURL(/\/login/);

  await loginAs(page, await seedMember('BROKER', 'ACTIVE', undefined, randomPhone()));
  await page.goto('/app/account');
  await page.getByRole('button', { name: 'Delete account' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  // Every device of this member is logged out; this screen notices it by itself.
  await page.context().clearCookies();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page).toHaveURL(/\/login/, { timeout: 45_000 });
  await page.waitForTimeout(1500);
  await expect(page).toHaveURL(/\/login/);
});

// "Reset to default" (owner, 24/12/2026).
test('reset to default: shows what goes back to what, then it is saved', { tag: '@pr' }, async ({ page }, info) => {
  await loginAsAdmin(page);
  await page.goto('/app/settings/staff?tab=roles');
  // Phone and desktop run at the same time on one database: a role each.
  const role = info.project.name === 'phone' ? 'Finance Manager' : 'Analyst';
  const row = lineOf(page, role);
  if (wide(page)) await row.getByRole('link', { name: role }).click();
  else await row.getByRole('link').click();
  await expect(page.getByText('These are the default settings.')).toBeVisible();
  await page.getByRole('checkbox').first().click();
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/tab=roles$/);
  if (wide(page)) await row.getByRole('link', { name: role }).click();
  else await row.getByRole('link').click();
  await page.getByRole('button', { name: 'Reset to default' }).click();
  const card = page.getByRole('dialog', { name: 'Reset to default?' });
  await expect(card.locator('dl > div')).toHaveCount(1);
  await card.getByRole('button', { name: 'Reset to default' }).click();
  await expect(page.getByText('Default settings are back.')).toBeVisible();
  await expect(page.getByText('These are the default settings.')).toBeVisible();
});
