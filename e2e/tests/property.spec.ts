import { expect, type Page, test } from '@playwright/test';
import { loginAs, randomPhone, seedMember } from './panel-helpers';

// Phase 3.2: a property step by step, saved by itself; "My property"; edit, copy, delete.

const customer = async (page: Page) => loginAs(page, await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Kiran Vyas' }));
const heading = (page: Page, name: string) => expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true }).click();
const saved = (page: Page) => expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
const pick = (page: Page, group: string, name: string) => page.getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true }).click();

test('property: added step by step, comes back where it stopped, sent, changed, copied, deleted', { tag: '@pr' }, async ({ page }) => {
  await customer(page);
  await page.goto('/app/listings');
  await expect(page.getByText('No property yet')).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Add property' }).click();
  await heading(page, 'What do you want to sell?');
  await page.getByRole('button', { name: 'Flat', exact: true }).click();
  await heading(page, 'Where is it?');
  // The city of the registration stands there.
  await expect(page.getByRole('group', { name: 'City', exact: true }).getByRole('button', { name: 'Junagadh' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Area or road').fill('Zanzarda Road');
  await page.getByLabel('Full address (optional)').fill('B-402, Shanti Flats');
  await next(page);
  await heading(page, 'Size and price');
  await page.getByLabel('Size', { exact: true }).fill('1250');
  await page.getByLabel('Your price').fill('4500000');
  await expect(page.getByText(/₹45 lakh/).first()).toBeVisible();

  // The browser's Back goes step by step and loses nothing; it does not ask.
  await page.goBack();
  await heading(page, 'Where is it?');
  await expect(page.getByLabel('Area or road')).toHaveValue('Zanzarda Road');
  await next(page);
  await expect(page.getByLabel('Your price')).toHaveValue('4500000');
  await next(page);
  await heading(page, 'More about it');
  await saved(page);

  // The app is closed in the middle: it opens again at the same step.
  await page.reload();
  await heading(page, 'More about it');
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  await pick(page, 'Bedrooms (BHK)', '3');
  await page.getByLabel('Floor', { exact: true }).fill('9');
  await page.getByLabel('Floors in the building').fill('7');
  await expect(page.getByText('Higher than the building.')).toBeVisible();
  await page.getByLabel('Floor', { exact: true }).fill('4');
  await next(page);
  await heading(page, 'Good to know');
  await pick(page, 'Facing', 'East');
  await pick(page, 'What is there', 'Gym');
  await next(page);
  await heading(page, 'Describe and check');
  await page.getByLabel('Description (optional)').fill('Call 98250 12345');
  await expect(page.getByText('Remove the phone number, email or link.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send to Aangan' })).toBeDisabled();
  await page.getByLabel('Description (optional)').fill('Morning sun, well kept.');
  await page.getByRole('button', { name: 'Send to Aangan' }).click();
  await heading(page, 'Aangan is checking it');
  await expect(page).toHaveURL(/\/app\/listings\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('main')).toContainText('B-402, Shanti Flats');

  // Edit asks first, then it is a draft again.
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit', exact: true }).click();
  await heading(page, 'What do you want to sell?');
  await page.getByRole('button', { name: 'Save and close' }).click();
  const card = page.getByRole('main').getByRole('link', { name: /^3 BHK Flat/ });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Not finished');

  await card.click();
  await page.getByRole('button', { name: 'Make a copy' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Make a copy' }).click();
  await heading(page, 'What do you want to sell?');
  await page.getByRole('button', { name: 'Save and close' }).click();
  await expect(card).toHaveCount(2);
  await card.first().click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(card).toHaveCount(1);
});

test('property: from Home and from the Plus sheet; land has one step less; other roles have no such page', async ({ page, browser }) => {
  await customer(page);
  await page.request.post('/api/v1/customer/skip', { headers: { 'Idempotency-Key': crypto.randomUUID() }, data: {} });
  await page.goto('/app');
  await page.getByRole('group', { name: 'Buy, sell or rent' }).getByRole('button', { name: 'Sell' }).click();
  await page.getByRole('link', { name: /^Add my property/ }).click();
  await heading(page, 'What do you want to sell?');
  if ((page.viewportSize()?.width ?? 1280) < 900) {
    await page.goto('/app');
    await page.getByRole('button', { name: 'Add new' }).click();
    await page.getByRole('dialog').getByRole('link', { name: /Listing/ }).click();
    await heading(page, 'What do you want to sell?');
  }
  // Land has no rooms: one step less.
  await page.getByRole('button', { name: 'Plot', exact: true }).click();
  await expect(page.getByText('Step 2 / 5')).toBeVisible();

  const context = await browser.newContext({ viewport: page.viewportSize() });
  const broker = await context.newPage();
  await loginAs(broker, await seedMember('BROKER', 'ACTIVE'));
  await broker.goto('/app/listings/add');
  await expect(broker).toHaveURL(/\/app\/listings$/);
  await expect(broker.getByText('Coming soon').first()).toBeVisible();
  await context.close();
});
