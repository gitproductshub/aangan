import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { codeFor, expectHome, lineOf, loginAs, loginAsAdmin, openLine, randomPhone, seedMember } from './panel-helpers';

// Owner, 24/12/2026 (his OK for two suggestions): Back on a card that only shows something closes only that card; Back in a
// half-filled registration or login asks first.

const phoneSize = (page: Page) => (page.viewportSize()?.width ?? 1280) < 900;
const asked = (page: Page) => page.getByRole('alertdialog');
const own = () => `Zcard${randomPhone().replace(/\d/g, (d) => 'abcdefghij'[Number(d)] ?? 'a')}`;
/** Nothing in the history but the pages themselves. */
const pagesDeep = (page: Page) =>
  page.evaluate(() => (window as unknown as { navigation: { currentEntry: { index: number } } }).navigation.currentEntry.index);

test('member card: Back closes only the card; its link opens the page, one Back brings the list again', { tag: '@pr' }, async ({ page }) => {
  const name = own();
  await seedMember('BROKER', 'PENDING', undefined, undefined, { name });
  await loginAsAdmin(page);
  await expectHome(page, 'superAdmin');
  await page.goto('/app/members');
  await page.getByRole('searchbox').first().fill(name);
  const row = lineOf(page, name).getByRole('button').first();
  const card = page.getByRole('dialog', { name });
  const deep = await pagesDeep(page);
  for (let i = 0; i < 3; i++) {
    await row.click();
    await expect(card).toBeVisible();
    await page.goBack();
    await expect(card).toHaveCount(0);
    await expect(asked(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/app\/members$/);
    await expect(page.getByRole('searchbox').first()).toHaveValue(name);
  }
  await expect.poll(() => pagesDeep(page)).toBe(deep);

  // A decision opened from the card asks; Yes brings the card again, and Back closes that one too.
  await row.click();
  await card.getByRole('button', { name: 'Reject' }).click();
  await page.goBack();
  await page.getByRole('button', { name: 'Yes, cancel' }).click();
  await expect(card.getByRole('button', { name: 'Reject' })).toBeVisible();
  // Escape of a keyboard closes one card, never two at once.
  await card.getByRole('button', { name: 'Reject' }).click();
  await page.getByRole('dialog').getByLabel('Reason').press('Escape');
  await page.waitForTimeout(300);
  await expect(card.getByRole('button', { name: 'Reject' })).toBeVisible();
  await page.goBack();
  await expect(card).toHaveCount(0);

  // A computer has the link in the row, not in the card.
  if (phoneSize(page)) await row.click();
  await page.getByRole('link', { name: /^Full details/ }).click();
  await expect(page).toHaveURL(/\/app\/members\/[0-9a-f-]{36}$/);
  expect(await pagesDeep(page)).toBe(deep + 1);
  await page.goBack();
  await expect(page).toHaveURL(/\/app\/members$/);
  await expect(card).toHaveCount(0);
  await page.goBack();
  await expectHome(page, 'superAdmin');
  await page.goBack();
  await expect(page.getByRole('alertdialog', { name: 'Log out?' })).toBeVisible();
});

test('"Aangan control" on a phone: Back closes the card of a line, not the page', async ({ page }) => {
  test.skip(!phoneSize(page), 'a computer has tables');
  const name = own();
  await seedMember('BROKER', 'DEMO', 2, undefined, { name });
  await loginAsAdmin(page);
  await expectHome(page, 'superAdmin');
  await page.goto('/app/settings');
  await page.getByRole('link', { name: 'Demo (free trial)' }).click();
  await page.getByRole('searchbox', { name: 'Search members' }).fill(name);
  const card = await openLine(page, lineOf(page, name));
  await page.goBack();
  await expect(card).toHaveCount(0);
  await expect(page).toHaveURL(/\/app\/settings\/demo$/);
  await expect(page.getByRole('searchbox', { name: 'Search members' })).toHaveValue(name);
  // Twice at once: the card, then the page.
  await openLine(page, lineOf(page, name));
  await page.goBack();
  await expect(card).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/app\/settings$/);
});

test('every role on a phone: Back closes the side menu and the Plus sheet; a line of the menu leaves nothing behind', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone', 'the side menu of a computer is always there');
  test.setTimeout(120_000);
  for (const role of ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'] as const) {
    const context = await browser.newContext({ ...info.project.use });
    const page = await context.newPage();
    await loginAs(page, await seedMember(role, 'ACTIVE'));
    await expectHome(page);
    const open = page.getByRole('dialog');
    const deep = await pagesDeep(page);
    await page.getByRole('button', { name: 'Menu' }).click();
    await expect(open).toBeVisible();
    await page.goBack();
    await expect(open, role).toHaveCount(0);
    await expect(asked(page)).toHaveCount(0);
    const plus = page.getByRole('button', { name: 'Add new' });
    if (await plus.count()) {
      await plus.click();
      await expect(open).toBeVisible();
      await page.goBack();
      await expect(open).toHaveCount(0);
      await expect(asked(page)).toHaveCount(0);
    }
    for (let i = 0; i < 3; i++) {
      await page.getByRole('button', { name: 'Menu' }).click();
      await open.getByRole('link', { name: 'Settings' }).click();
      await expect(page).toHaveURL(/\/app\/settings$/);
      await expect(open).toHaveCount(0);
      expect(await pagesDeep(page)).toBe(deep + 1);
      await page.goBack();
      await expectHome(page);
    }
    // The page that is open already: only the menu closes.
    await page.getByRole('button', { name: 'Menu' }).click();
    await open.getByRole('link').first().click();
    await expect(open).toHaveCount(0);
    await page.goBack();
    await expect(page.getByRole('alertdialog', { name: 'Log out?' })).toBeVisible();
    // Log out from the menu: the login card opens and stays.
    await page.getByRole('button', { name: 'No, stay' }).click();
    await page.getByRole('button', { name: 'Menu' }).click();
    await open.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.waitForTimeout(500);
    await expect(page).toHaveURL(/\/login$/);
    await context.close();
  }
});

test('registration: empty = a normal Back; half-filled asks, No keeps everything, Yes goes to the page before', { tag: '@pr' }, async ({ page }) => {
  await page.goto('/login');
  const toRegister = async () => {
    const ready = page.waitForResponse(/\/auth\/register\/prefill/);
    await page.getByRole('link', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/register$/);
    await ready;
  };
  await toRegister();
  await page.goBack();
  await expect(page).toHaveURL(/\/login$/);
  await toRegister();
  const question = page.getByRole('alertdialog', { name: 'Cancel registration?' });
  await page.getByRole('radio', { name: /Broker/ }).click();
  // Terms open to read: Back closes only them.
  await page.getByRole('button', { name: 'Terms & Conditions' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(question).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Terms & Conditions' }).click();
  await page.getByRole('checkbox', { name: 'Privacy Policy' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your details');
  await page.getByLabel('Full name').fill('Ramesh Patel');
  await page.getByLabel('City').fill('Junagadh');
  await page.goBack();
  await expect(question).toBeVisible();
  await page.evaluate(() => [0, 1, 2].forEach(() => window.history.back()));
  await page.waitForTimeout(300);
  await question.getByRole('button', { name: 'No, continue' }).click();
  await expect(question).toHaveCount(0);
  await expect(page.getByLabel('Full name')).toHaveValue('Ramesh Patel');
  await expect(page.getByLabel('City')).toHaveValue('Junagadh');
  await page.goBack();
  await question.getByRole('button', { name: 'Yes, cancel' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await toRegister();
  await expect(page.getByRole('radio', { name: /Broker/ })).not.toBeChecked();
});

test('registration opened first (nothing before it): Yes gives an empty form, never a dead screen', async ({ page }) => {
  const ready = page.waitForResponse(/\/auth\/register\/prefill/);
  await page.goto('/register');
  await ready;
  await page.evaluate(() => window.history.pushState(window.history.state, '', '/register'));
  await page.getByRole('radio', { name: /Vendor/ }).click();
  await page.goBack();
  await page.getByRole('button', { name: 'Yes, cancel' }).click();
  await expect(asked(page)).toHaveCount(0);
  await expect(page.getByRole('radio', { name: /Vendor/ })).not.toBeChecked();
  await page.getByRole('radio', { name: /Broker/ }).click();
  await expect(page.getByRole('radio', { name: /Broker/ })).toBeChecked();
});

test('login: only an email typed = a normal Back; code on its way asks; No keeps the code box, then the login works', { tag: '@pr' }, async ({ page }) => {
  const email = await seedMember('BROKER', 'ACTIVE');
  await page.goto('/register');
  await page.getByRole('link', { name: 'Have an account?' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Email').fill(email);
  await page.goBack();
  await expect(page).toHaveURL(/\/register$/);
  await page.getByRole('link', { name: 'Have an account?' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send OTP' }).click();
  const box = page.getByLabel('Enter the 6-digit code');
  await box.fill('12');
  const question = page.getByRole('alertdialog', { name: 'Stop logging in?' });
  await page.goBack();
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: 'No, stay' }).click();
  await expect(box).toHaveValue('12');
  await expect(page).toHaveURL(/\/login$/);
  await box.fill(await codeFor(email));
  await expect(page).toHaveURL(/\/app$/);
  await expectHome(page);
  await page.goBack();
  await expect(page.getByRole('alertdialog', { name: 'Log out?' })).toBeVisible();
});

test('login: Yes goes to the page before; the next visit starts empty', async ({ page }) => {
  await page.goto('/register');
  await page.getByRole('link', { name: 'Have an account?' }).click();
  await page.getByLabel('Email').fill(`e2e-${randomUUID()}@example.com`);
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await expect(page.getByLabel('Enter the 6-digit code')).toBeVisible();
  await page.goBack();
  await page.getByRole('button', { name: 'Yes, stop' }).click();
  await expect(page).toHaveURL(/\/register$/);
  await page.getByRole('link', { name: 'Have an account?' }).click();
  await expect(page.getByLabel('Email')).toHaveValue('');
  await expect(page.getByLabel('Enter the 6-digit code')).toHaveCount(0);
});

for (const locale of ['en', 'hi', 'gu'] as const) {
  test(`${locale}: the questions of login and registration are one line each at 360px`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await context.addCookies([{ name: 'aangan_lang', value: locale, url: baseURL ?? '' }]);
    const oneLine = async () => {
      await page.goBack();
      await expect(asked(page)).toBeVisible();
      for (const line of await asked(page).locator('h2, p').all()) {
        expect(await line.evaluate((el) => el.scrollHeight < 1.9 * parseFloat(getComputedStyle(el).fontSize) && el.scrollWidth <= el.clientWidth)).toBe(true);
      }
    };
    await page.goto('/register');
    await page.getByRole('radio').first().click();
    await oneLine();
    await page.goto('/login');
    await page.locator('#email').fill(`e2e-${randomUUID()}@example.com`);
    await page.locator('form button[type=submit]').last().click();
    await expect(page.locator('#code')).toBeVisible();
    await oneLine();
  });
}
