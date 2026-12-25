import { expect, type Page, test } from '@playwright/test';
import { lineOf, loginAs, loginAsAdmin, randomPhone, seedMember } from './panel-helpers';

// Phase 3.1: the first-time questions, Home with BUY / SELL / RENT, and what Super Admin sees of it.

const own = () => `Zcust${randomPhone().replace(/\d/g, (d) => 'abcdefghij'[Number(d)] ?? 'a')}`;
const guide = (page: Page) => page.getByRole('main').getByRole('region');
const step = (page: Page, n: number) => expect(page.getByText(`Step ${n} / 4`)).toBeVisible();

test('customer, first time: four questions, Back keeps the answers; Home in the chosen mode; Super Admin finds the kind', { tag: '@pr' }, async ({ page, browser }) => {
  const name = own();
  await loginAs(page, await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name }));
  await step(page, 1);
  await guide(page).getByRole('button', { name: /^Farming/ }).click();
  await guide(page).getByRole('button', { name: /^Sell/ }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await step(page, 2);
  await expect(page.getByLabel('City, town or village')).toHaveValue('Junagadh');
  await page.getByLabel('City, town or village').fill('Keshod');
  await expect(page.getByText('Aangan is coming to your city soon.')).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await step(page, 3);

  // The browser's Back goes question by question and loses nothing; it never asks and never leaves the page.
  await page.goBack();
  await step(page, 2);
  await expect(page.getByLabel('City, town or village')).toHaveValue('Keshod');
  await page.goBack();
  await step(page, 1);
  await expect(guide(page).getByRole('button', { name: /^Farming/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await step(page, 3);

  // "Change number" is on Manage account; coming back the questions stand where they were.
  await page.getByRole('link', { name: 'Change number' }).click();
  await expect(page).toHaveURL(/\/app\/account$/);
  await page.goBack();
  await step(page, 3);
  await page.getByRole('link', { name: 'Change number' }).click();
  await expect(page).toHaveURL(/\/app\/account$/);
  await page.getByRole('link', { name: 'Home', exact: true }).first().click();
  await step(page, 3);
  await page.getByRole('button', { name: 'Yes, this is right' }).click();
  await step(page, 4);
  await guide(page).getByRole('button', { name: /^Sell/ }).click();

  const modes = page.getByRole('group', { name: 'Buy, sell or rent' });
  await expect(modes.getByRole('button', { name: 'Sell' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Sell your property' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'About me' })).toContainText('Keshod');

  // The switch is remembered, also after a fresh start; the questions do not come back.
  const kept = page.waitForResponse((r) => r.url().endsWith('/customer/mode') && r.ok());
  await modes.getByRole('button', { name: 'Rent' }).click();
  await kept;
  await page.reload();
  await expect(modes.getByRole('button', { name: 'Rent' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/^Step \d/)).toHaveCount(0);

  const context = await browser.newContext({ viewport: page.viewportSize() });
  const admin = await context.newPage();
  await loginAsAdmin(admin);
  await admin.goto('/app/members?role=CUSTOMER');
  await admin.getByRole('searchbox').first().fill(name);
  await expect(lineOf(admin, name)).toBeVisible();
  const kind = (label: string) => admin.getByRole('combobox', { name: 'Customer type' }).selectOption({ label });
  await kind('Industry');
  await expect(lineOf(admin, name)).toHaveCount(0);
  await kind('Farmer');
  await expect(lineOf(admin, name)).toBeVisible();
  // A computer has the link in the row, a phone in the card that a tap opens.
  if ((admin.viewportSize()?.width ?? 1280) >= 1200) await admin.getByRole('link', { name: `Full details: ${name}` }).click();
  else {
    await lineOf(admin, name).getByRole('button').first().click();
    await admin.getByRole('dialog').getByRole('link', { name: /^Full details/ }).click();
  }
  await expect(admin.getByText('Seller, Farmer')).toBeVisible();
  await context.close();
});

test('customer: no Skip, Log out stays possible; "Change" opens the questions again, Back asks only when something was changed', async ({ page }) => {
  await loginAs(page, await seedMember('CUSTOMER', 'ACTIVE', undefined, undefined, { name: own() }));
  await step(page, 1);
  await expect(page.getByRole('button', { name: 'Skip' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Profile' }).click();
  await expect(page.getByRole('menuitem', { name: 'Log out' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.request.post('/api/v1/customer/answers', { headers: { 'Idempotency-Key': crypto.randomUUID() }, data: { kinds: ['SELLER'], city: 'Junagadh', mode: 'BUY' } });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Find your property' })).toBeVisible();
  const about = page.getByRole('region', { name: 'About me' });
  await about.getByRole('button', { name: 'Change' }).click();
  await step(page, 1);
  await page.goBack();
  await expect(about).toBeVisible();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  await about.getByRole('button', { name: 'Change' }).click();
  await guide(page).getByRole('button', { name: /^Buy/ }).click();
  await page.goBack();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.getByRole('button', { name: 'No, continue' }).click();
  await expect(guide(page).getByRole('button', { name: /^Buy/ })).toHaveAttribute('aria-pressed', 'true');
  await page.goBack();
  await page.getByRole('button', { name: 'Yes, cancel' }).click();
  await expect(about).toBeVisible();
  await expect(about).not.toContainText('Buy');

  // "Change number" and then Back: the same question of "Change", with the answers (his test, 25/12/2026).
  await about.getByRole('button', { name: 'Change' }).click();
  await guide(page).getByRole('button', { name: /^Farming/ }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('link', { name: 'Change number' }).click();
  await expect(page).toHaveURL(/\/app\/account$/);
  await page.goBack();
  await step(page, 3);
  await page.goBack();
  await step(page, 2);
  // Not in the same blink: a second Back within some milliseconds changes nothing (quick Backs, owner rule 23/12/2026).
  await page.waitForTimeout(200);
  await page.goBack();
  await expect(guide(page).getByRole('button', { name: /^Farming/ })).toHaveAttribute('aria-pressed', 'true');
});
