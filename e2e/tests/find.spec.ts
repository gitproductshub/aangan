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
  await expect(cards.first()).toContainText('₹25 L');
  await page.getByLabel('Order').selectOption('DEAR');
  await expect(cards.first()).toContainText('₹60 L');
  await page.getByLabel('Price up to').selectOption('3000000');
  await expect(main(page).getByText('Found: 1', { exact: true })).toBeVisible();
  await main(page).getByRole('button', { name: 'More filters' }).click();
  await main(page).getByRole('button', { name: '4 BHK or more' }).click();
  await expect(main(page).getByText('Nothing found')).toBeVisible();
  await main(page).getByRole('button', { name: '2 BHK' }).click();
  await expect(cards).toHaveCount(1);

  await cards.first().getByRole('link').click();
  await page.waitForURL(`**/app/find/${cheap}`);
  await expect(page.getByRole('heading', { name: `2 BHK Flat, ${road}` })).toBeVisible();
  await expect(main(page)).not.toContainText('Ramesh');
  // A slow line: the save is still on its way when he goes back.
  await page.route('**/api/v1/properties/*/save', async (route) => {
    await new Promise((done) => setTimeout(done, 1_500));
    await route.continue();
  });
  const saving = page.waitForResponse('**/api/v1/properties/*/save');
  await main(page).getByRole('button', { name: '♡ Save' }).click();
  await expect(main(page).getByRole('button', { name: '♥ Saved' })).toBeVisible();
  // Back: the same search, as it was left.
  await page.goBack();
  await expect(page.getByRole('searchbox')).toHaveValue(road);
  await expect(main(page).getByRole('button', { name: 'More filters (1)' })).toBeVisible();
  await expect(cards.first().getByRole('button', { name: /^Save: / })).toHaveAttribute('aria-pressed', 'true');

  await saving;
  await page.goto('/app/saved');
  await expect(cards).toHaveCount(1);
  await main(page).getByRole('button', { name: 'Recently viewed' }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('₹25 L');

  const sold = await seedListing(owner, { status: 'SOLD', area: road });
  await page.goto(`/app/find/${sold}`);
  await expect(page.getByRole('heading', { name: 'This one is sold' })).toBeVisible();
  await expect(main(page).getByRole('region', { name: 'Similar properties' })).toBeVisible();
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
  await expect(main(page).getByRole('listitem')).toContainText('₹12,000 / mo');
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

test('one look: the card and the page of a property in the panel are those of the website', async ({ page }) => {
  const owner = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Ramesh Patel' });
  const road = `Road ${word()}`;
  const id = await seedListing(owner, { status: 'LIVE', area: road, price: 2_500_000, bhk: 2 });
  // Every part by its class: the panel shows the same component, so the same names, and each of them looks the same.
  const parts = (within: string) =>
    page.getByRole('main').locator(within).first().evaluate((box) =>
      Object.fromEntries([...box.querySelectorAll('[class]')].filter((e) => !e.closest('svg, .leaflet-container')).map((e) => {
        const c = getComputedStyle(e);
        return [e.className, [c.display, c.fontSize, c.fontWeight, c.lineHeight, c.color, c.backgroundColor, c.borderRadius, c.padding].join(' ')];
      })),
    );
  const same = (site: Record<string, string>, panel: Record<string, string>, least: number) => {
    const both = Object.keys(site).filter((k) => k in panel);
    expect(both.length).toBeGreaterThanOrEqual(least);
    for (const k of both) expect(panel[k], k).toBe(site[k]);
  };
  await page.goto(`/properties?q=${encodeURIComponent(road)}`);
  await expect(main(page).getByRole('heading', { name: 'properties for Buy' }).or(main(page).getByRole('link', { name: new RegExp(road) })).first()).toBeVisible();
  const card = await parts(`li:has(a[href*="${id}"])`);
  await page.goto(`/property/${id}`);
  await expect(page.getByRole('heading', { name: `2 BHK Flat, ${road}` })).toBeVisible();
  const whole = await parts('div:has(> aside)');
  await buyer(page);
  await page.goto('/app/find');
  await page.getByRole('searchbox').fill(road);
  await expect(main(page).getByText('Found: 1', { exact: true })).toBeVisible();
  same(card, await parts(`li:has(a[href*="${id}"])`), 10);
  await page.goto(`/app/find/${id}`);
  await expect(page.getByRole('heading', { name: `2 BHK Flat, ${road}` })).toBeVisible();
  same(whole, await parts('div:has(> aside)'), 15);
});
