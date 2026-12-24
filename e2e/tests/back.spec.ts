import { expect, type Page, test } from '@playwright/test';
import { expectHome, loginAs, loginAsAdmin, seedMember } from './panel-helpers';

// Back button (owner rule 23/12/2026): screen by screen, and on the last one "Log out?" instead of the login card.

const ask = (page: Page) => page.getByRole('alertdialog', { name: 'Log out?' });
async function openFromMenu(page: Page, item: 'Settings' | 'Manage account', address: RegExp): Promise<void> {
  await page.getByRole('button', { name: 'Profile' }).click();
  await page.getByRole('menuitem', { name: item }).click();
  await expect(page).toHaveURL(address);
}

test('back goes screen by screen; the last one asks; No stays logged in, Yes logs out', { tag: '@pr' }, async ({ page }) => {
  await loginAs(page, await seedMember('BROKER', 'ACTIVE'));
  await expectHome(page);
  await openFromMenu(page, 'Settings', /\/app\/settings$/);
  await page.getByRole('link', { name: 'Terms & Conditions' }).click();
  await expect(page).toHaveURL(/\/terms$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/app\/settings$/);
  await openFromMenu(page, 'Manage account', /\/app\/account$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/app\/settings$/);
  await page.goBack();
  await expectHome(page);
  await expect(ask(page)).toHaveCount(0);

  await page.goBack();
  await expect(ask(page)).toBeVisible();
  await expect(page).toHaveURL(/\/app$/);
  // One short line under the question, also on a phone.
  const line = ask(page).getByText('Are you sure you want to log out?');
  expect(await line.evaluate((el) => el.getClientRects().length === 1 && el.scrollHeight < 1.9 * parseFloat(getComputedStyle(el).fontSize))).toBe(true);
  // Back again, or a reload, does not slip past the question.
  await page.goBack();
  await expect(ask(page)).toBeVisible();
  await page.getByRole('button', { name: 'No, stay' }).click();
  await expect(ask(page)).toHaveCount(0);
  await expectHome(page);
  await page.reload();
  await expectHome(page);
  await page.goBack();
  await expect(ask(page)).toBeVisible();

  await page.getByRole('button', { name: 'Yes, log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/app');
  await expect(page).toHaveURL(/\/login$/);
});

test('Super Admin (two-step login): back on the dashboard asks; the login address opens the panel while logged in', { tag: '@pr' }, async ({ page }) => {
  await loginAsAdmin(page);
  await expectHome(page, 'superAdmin');
  await page.goBack();
  await expect(ask(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(ask(page)).toHaveCount(0);
  await page.goto('/login');
  await expect(page).toHaveURL(/\/app$/);
  await expectHome(page, 'superAdmin');
  await page.goBack();
  await expect(ask(page)).toBeVisible();
});

// Several Backs before the page can answer the first one (owner's bug on a phone, 23/12/2026: he landed on Google).
test('quick Backs: the question stays open, the panel is never left', { tag: '@pr' }, async ({ page }) => {
  await loginAs(page, await seedMember('BROKER', 'ACTIVE'));
  await expectHome(page);
  await openFromMenu(page, 'Settings', /\/app\/settings$/);
  const seen: string[] = [];
  page.on('framenavigated', (f) => f === page.mainFrame() && seen.push(new URL(f.url()).pathname));
  const quick = (n: number) => page.evaluate((times) => { for (let i = 0; i < times; i++) window.history.back(); }, n);
  for (const n of [2, 5, 8]) {
    await quick(n);
    await expect(ask(page)).toBeVisible();
    await expect(page).toHaveURL(/\/app$/);
  }
  await page.getByRole('button', { name: 'No, stay' }).click();
  await expect(ask(page)).toHaveCount(0);
  await expectHome(page);
  expect(seen.filter((path) => !path.startsWith('/app'))).toEqual([]);

  // After "Yes" nothing holds Back any more: one Back leaves the login card.
  await quick(1);
  await page.getByRole('button', { name: 'Yes, log out' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { navigation: { currentEntry: { index: number } } }).navigation.currentEntry.index)).toBeLessThanOrEqual(1);
});

test('every role and account state: back never shows the login card', async ({ browser }) => {
  test.setTimeout(120_000);
  for (const [role, status] of [['CUSTOMER', 'ACTIVE'], ['BUILDER', 'ACTIVE'], ['DEVELOPER', 'ACTIVE'], ['VENDOR', 'ACTIVE'], ['BROKER', 'PENDING'], ['BROKER', 'DEMO_EXPIRED']] as const) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await loginAs(page, await seedMember(role, status));
    await expect(page.getByRole('heading', { level: 1 }).locator('visible=true')).toBeVisible();
    await page.goBack();
    await expect(ask(page), `${role} ${status}`).toBeVisible();
    await context.close();
  }
});
