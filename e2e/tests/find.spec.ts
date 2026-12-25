import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { loginAs, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 3.6 (P5 Kharidna, Rent): search with filters, the property page, saved ones, looked at, sold ones.

const main = (page: Page) => page.getByRole('main');
const word = () => [...randomUUID().replace(/[^a-f]/g, 'x')].slice(0, 9).join('');
const buyer = async (page: Page) => {
  const email = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Kiran Vyas' });
  await loginAs(page, email);
  await page.request.post('/api/v1/customer/answers', { data: { kinds: ['BUYER'], city: 'Junagadh', mode: 'BUY' }, headers: { 'Idempotency-Key': randomUUID() } });
};

test('search a property: words, budget, order, open it, save it, find it again; sold ones say so', { tag: '@pr' }, async ({ page }) => {
  test.setTimeout(60_000);
  const owner = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Ramesh Patel' });
  const road = `Road ${word()}`;
  const cheap = await seedListing(owner, { status: 'LIVE', area: road, price: 2_500_000, bhk: 2 });
  await seedListing(owner, { status: 'LIVE', area: road, price: 6_000_000, bhk: 4, daysLive: 2 });
  await seedListing(owner, { status: 'WAITING', area: road, price: 3_000_000 });
  await buyer(page);
  await page.goto('/app');
  await main(page).getByRole('link', { name: /Search property/ }).click();
  await page.waitForURL('**/app/find');
  await expect(page.getByLabel('City')).toHaveValue(/301$/);
  await page.getByRole('searchbox').fill(road);
  await expect(main(page).getByText('Found: 2')).toBeVisible();
  const cards = main(page).getByRole('listitem');
  await expect(cards.first()).toContainText('₹25 lakh');
  await page.getByLabel('Order').selectOption('DEAR');
  await expect(cards.first()).toContainText('₹60 lakh');
  await page.getByLabel('Price up to').selectOption('3000000');
  await expect(main(page).getByText('Found: 1', { exact: true })).toBeVisible();
  await main(page).getByRole('button', { name: 'More filters' }).click();
  await main(page).getByRole('button', { name: '4 BHK or more' }).click();
  await expect(main(page).getByText('Nothing found')).toBeVisible();
  await main(page).getByRole('button', { name: '2 BHK' }).click();
  await expect(cards).toHaveCount(1);

  await cards.first().getByRole('link').click();
  await page.waitForURL(`**/app/find/${cheap}`);
  await expect(page.getByRole('heading', { name: '2 BHK Flat' })).toBeVisible();
  await expect(main(page)).not.toContainText('Ramesh');
  await main(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(main(page).getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
  // Back: the same search, as it was left.
  await page.goBack();
  await expect(page.getByRole('searchbox')).toHaveValue(road);
  await expect(main(page).getByRole('button', { name: 'More filters (1)' })).toBeVisible();
  await expect(cards.first().getByRole('button', { name: /^Save: / })).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/app/saved');
  await expect(cards).toHaveCount(1);
  await main(page).getByRole('button', { name: 'Recently viewed' }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('₹25 lakh');

  const sold = await seedListing(owner, { status: 'SOLD', area: road });
  await page.goto(`/app/find/${sold}`);
  await expect(page.getByRole('heading', { name: 'This one is sold' })).toBeVisible();
  await expect(main(page).getByRole('region', { name: 'Others like it' })).toBeVisible();
  // Not open: neither found nor opened.
  await page.goto(`/app/find/${await seedListing(owner, { status: 'REJECTED', area: road, reason: 'No photos' })}`);
  await expect(main(page).getByText('This property is not open any more')).toBeVisible();
});

test('take on rent: the rent words, for whom, furniture; the own property says so', async ({ page }) => {
  const road = `Road ${word()}`;
  const email = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Kiran Vyas' });
  const own = await seedListing(email, { status: 'LIVE', rent: true, area: road });
  await loginAs(page, email);
  await page.goto('/app/find?for=RENT');
  await page.getByRole('searchbox').fill(road);
  await expect(main(page).getByText('Found: 1', { exact: true })).toBeVisible();
  await expect(main(page).getByRole('listitem')).toContainText('₹12,000 a month');
  await expect(main(page).getByRole('listitem')).toContainText('Your own property');
  await main(page).getByRole('button', { name: 'More filters' }).click();
  await main(page).getByRole('button', { name: 'Bachelor' }).click();
  await expect(main(page).getByText('Nothing found')).toBeVisible();
  await main(page).getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await page.goto(`/app/find/${own}`);
  await main(page).getByRole('link', { name: 'Open in My property' }).click();
  await page.waitForURL(`**/app/listings/${own}`);
});
