import { randomUUID } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { loginAs, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 3.7 (V3-4, P5): Call / WhatsApp -> enquiry -> the owner sees who asked, the numbers open for both; a visit; status and note.

const main = (page: Page) => page.getByRole('main');
/** A second person on a device of their own. */
const other = async (browser: Browser, page: Page, name: string) => {
  const context = await browser.newContext({ viewport: page.viewportSize(), locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
  const theirs = await context.newPage();
  await loginAs(theirs, await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name }));
  await theirs.request.post('/api/v1/customer/answers', { data: { kinds: ['BUYER'], city: 'Junagadh', mode: 'BUY' }, headers: { 'Idempotency-Key': randomUUID() } });
  return theirs;
};

test('contact with an owner: the number opens after the enquiry, the owner sees who asked, a visit is fixed', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(90_000);
  const phone = randomPhone();
  const email = await seedMember('CUSTOMER', 'ACTIVE', undefined, phone, { name: 'Ramesh Patel' });
  const id = await seedListing(email, { status: 'LIVE', area: 'Zanzarda Road', price: 2_500_000, bhk: 2 });
  const buyer = await other(browser, page, 'Meera Joshi');
  await buyer.goto(`/app/find/${id}`);
  const card = main(buyer).getByRole('region', { name: 'Contact the owner' });
  await expect(card.getByRole('button', { name: 'Call' })).toBeVisible();
  await expect(main(buyer)).not.toContainText('Ramesh');
  await expect(main(buyer)).not.toContainText(phone.slice(5));
  await card.getByRole('button', { name: 'Book a visit' }).click();
  const show = buyer.getByRole('button', { name: 'Show the number' });
  await expect(show).toBeEnabled({ timeout: 20_000 });
  await show.click();
  // Straight on to the day and the hour.
  await buyer.getByRole('group', { name: 'Which day?' }).getByRole('button').nth(2).click();
  await buyer.getByRole('button', { name: '11:00 AM' }).click();
  await buyer.getByRole('button', { name: 'Send this time' }).click();
  await expect(card.getByText('Ramesh Patel')).toBeVisible();
  await expect(card.getByRole('link', { name: 'Call' })).toHaveAttribute('href', `tel:+91${phone}`);
  await expect(card.getByRole('link', { name: 'WhatsApp', exact: true })).toHaveAttribute('href', new RegExp(`^https://wa\\.me/91${phone}\\?text=.*Zanzarda`));
  await expect(main(buyer).getByText('Waiting for an answer from Ramesh Patel.')).toBeVisible();

  await loginAs(page, email);
  await page.goto('/app/enquiries');
  await main(page).getByRole('link', { name: /Meera Joshi/ }).first().click();
  await page.waitForURL('**/app/enquiries/*');
  await expect(main(page).getByText('Meera Joshi would like this time.')).toBeVisible();
  await main(page).getByRole('button', { name: 'Yes, this suits me' }).click();
  await expect(main(page).getByText('The visit is fixed.')).toBeVisible();
  await main(page).getByRole('button', { name: 'Contacted' }).click();
  await expect(main(page).getByRole('button', { name: 'Contacted' })).toHaveAttribute('aria-pressed', 'true');
  await main(page).getByLabel('My note').fill('Comes with family');
  await main(page).getByRole('button', { name: 'Save note' }).click();
  await expect(main(page).getByRole('button', { name: 'Save note' })).toBeDisabled();
  await page.reload();
  await expect(main(page).getByLabel('My note')).toHaveValue('Comes with family');

  // The buyer's screen hears of it by itself, and he never sees status or note.
  await expect(main(buyer).getByText('The visit is fixed.')).toBeVisible({ timeout: 35_000 });
  await buyer.goto('/app/enquiries');
  await main(buyer).getByRole('button', { name: 'I asked' }).click();
  await expect(main(buyer).getByText('Visit fixed').first()).toBeVisible();
  await expect(main(buyer)).not.toContainText('Contacted');
  await buyer.context().close();
});

test('words for everybody who asks; the enquiries of one property; the status filter', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const email = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Ramesh Patel' });
  const id = await seedListing(email, { status: 'LIVE', area: 'Moti Baug' });
  await loginAs(page, email);
  await page.goto('/app/enquiries');
  await expect(main(page).getByText('Nobody asked yet')).toBeVisible();
  await main(page).getByRole('button', { name: 'Write' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('Please call after 6.');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(main(page).getByText('Please call after 6.')).toBeVisible();

  const buyer = await other(browser, page, 'Meera Joshi');
  await buyer.goto(`/app/find/${id}`);
  await main(buyer).getByRole('button', { name: 'WhatsApp', exact: true }).click();
  await expect(buyer.getByRole('button', { name: 'Show the number' })).toBeEnabled({ timeout: 20_000 });
  await buyer.getByRole('button', { name: 'Show the number' }).click();
  await expect(main(buyer).getByText('Please call after 6.')).toBeVisible();
  await buyer.context().close();

  await page.goto(`/app/listings/${id}`);
  await main(page).getByRole('link', { name: 'Enquiries for this property' }).click();
  await expect(main(page).getByRole('link', { name: /Meera Joshi/ }).first()).toBeVisible();
  await main(page).getByRole('button', { name: 'Closed', exact: true }).click();
  await expect(main(page).getByText('Nothing here')).toBeVisible();
});
