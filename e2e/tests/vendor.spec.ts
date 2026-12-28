import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { loginAs, randomPhone, seedMember } from './panel-helpers';

// Part 8: the panel of a vendor.
const main = (page: Page) => page.getByRole('main');

// Phase 8.1 (P6 Business profile, category and service area; Web Profiles)
test('a vendor writes about the shop; everybody finds it by its work in the Directory', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  const name = `Kala Interiors ${randomPhone().slice(-6)}`;
  const phone = randomPhone();
  await loginAs(page, await seedMember('VENDOR', 'ACTIVE', undefined, phone, { name: 'Kalaben Rathod' }));
  await main(page).getByRole('link', { name: 'Fill in' }).click();
  await expect(main(page).getByText('Not on the website yet')).toBeVisible();
  await page.getByLabel('Name of your shop').fill(name);
  await page.getByRole('button', { name: 'Interior designer' }).click();
  await page.getByRole('button', { name: 'Furniture' }).click();
  await page.getByLabel('Opens at').selectOption({ label: '9:30\u00a0AM' });
  await page.getByLabel('Closes at').selectOption({ label: '8:00\u00a0PM' });
  await page.getByRole('button', { name: 'Sunday' }).click();
  // Not saved: Back asks first.
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: /^No/ }).click();
  await page.getByRole('button', { name: 'Save shop' }).click();
  await expect(page.getByText('Shop saved')).toBeVisible();
  const address = (await page.getByRole('link', { name: 'See my shop' }).getAttribute('href')) as string;

  const visitor = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await visitor.goto('/directory');
  await visitor.getByRole('button', { name: 'Vendors' }).click();
  const link = visitor.getByRole('link', { name: `View shop: ${name}` });
  const findIt = async () => {
    // Other tests make shops too: it can stand on a later page.
    while (!(await link.isVisible()) && (await visitor.getByRole('link', { name: 'Next' }).count())) await visitor.getByRole('link', { name: 'Next' }).click();
  };
  await visitor.getByLabel('Kind of work').selectOption({ label: 'Furniture' });
  await expect(visitor).toHaveURL(/kind=/);
  await expect(visitor.getByRole('link', { name: /^View shop: / }).first()).toBeVisible();
  await findIt();
  await expect(link).toBeVisible();
  await visitor.getByLabel('Kind of work').selectOption({ label: 'Land surveyor' });
  await expect(link).toHaveCount(0);
  await visitor.goto(address);
  await expect(visitor.getByRole('heading', { level: 1, name })).toBeVisible();
  const hours = visitor.getByRole('region', { name: 'Opening hours' });
  await expect(hours.getByText('9:30\u00a0AM to 8:00\u00a0PM')).toHaveCount(6);
  await expect(hours.getByText('Closed', { exact: true })).toHaveCount(1);
  await expect(visitor.getByText('Whole of Junagadh')).toBeVisible();
  const html = await (await visitor.request.get(address)).text();
  for (const secret of [phone, 'example.com', 'Kalaben Rathod']) expect(html).not.toContain(secret);
  await visitor.goto(`/vendors/${randomUUID()}`);
  await expect(visitor.getByText('This shop is not here now').filter({ visible: true }).first()).toBeVisible();
  await visitor.context().close();
});

// Phase 8.2 (P6 "Product / service photo and rate list", Portfolio)
test('a vendor adds a service with photo and rate and old work; everybody sees them on the page of the shop', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  await loginAs(page, await seedMember('VENDOR', 'ACTIVE', undefined, randomPhone(), { name: 'Kalaben Rathod' }));
  const key = () => ({ 'Idempotency-Key': randomUUID() });
  const { categories } = (await (await page.request.get('/api/v1/vendor/shop')).json()) as { categories: { id: string }[] };
  const shop = { name: `Kala Works ${randomPhone().slice(-6)}`, address: null, opensAt: null, closesAt: null, closedDays: [], categoryIds: [categories[0]?.id], areaIds: [] };
  expect((await page.request.post('/api/v1/vendor/shop', { data: shop, headers: key() })).ok()).toBe(true);
  const picture = { name: 'kitchen.webp', mimeType: 'image/webp', buffer: readFileSync(new URL('../../apps/api/data/test-photos/kitchen.webp', import.meta.url)) };

  await page.goto('/app/services');
  await main(page).getByRole('button', { name: 'Add the first one' }).click();
  const card = page.getByRole('dialog', { name: 'Add service' });
  await card.locator('input[type=file]').setInputFiles(picture);
  await card.getByLabel('Name', { exact: true }).fill('Modular kitchen');
  await card.getByLabel('Rate').fill('1250');
  // Back in the middle of it asks first.
  await page.evaluate(() => history.back());
  await page.getByRole('alertdialog').getByRole('button', { name: /^No/ }).click();
  await card.getByRole('button', { name: 'Sq ft' }).click();
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(main(page).getByText('₹1,250 per sq ft')).toBeVisible();
  await expect(main(page).getByRole('listitem').or(main(page).getByRole('row')).locator('img').first()).toBeVisible();

  await page.goto('/app/old-work');
  await main(page).locator('input[type=file][accept="image/*"][multiple]').first().setInputFiles([picture, { ...picture, name: 'two.webp' }]);
  await expect(main(page).getByText('2 / 30')).toBeVisible();
  await main(page).getByRole('button', { name: 'Photo 2' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).last().click();
  await expect(main(page).getByText('1 / 30')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(main(page).getByText('2 / 30')).toBeVisible();

  const visitor = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  const address = (await main(page).getByRole('link', { name: 'See my shop' }).getAttribute('href')) as string;
  await visitor.goto(address);
  const offers = visitor.getByRole('region', { name: 'Services and rates' });
  await expect(offers.getByRole('heading', { name: 'Modular kitchen' })).toBeVisible();
  await expect(offers.getByText('₹1,250 per sq ft')).toBeVisible();
  await offers.getByRole('button', { name: 'Photo: Modular kitchen' }).click();
  await visitor.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(visitor.getByRole('region', { name: 'Old work' }).getByRole('listitem')).toHaveCount(2);
  await visitor.context().close();
});

// Phase 8.3 (P6 "Customer inquiry", Call and WhatsApp, map; V4-7)
test('a visitor asks a shop, logs in on the way, writes what he needs and gets the number; the vendor sees it at once', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  const vendorPhone = randomPhone();
  await loginAs(page, await seedMember('VENDOR', 'ACTIVE', undefined, vendorPhone, { name: 'Kalaben Rathod' }));
  const { categories } = (await (await page.request.get('/api/v1/vendor/shop')).json()) as { categories: { id: string }[] };
  const name = `Kala Paints ${randomPhone().slice(-6)}`;
  const shop = { name, address: null, opensAt: null, closesAt: null, closedDays: [], categoryIds: [categories[0]?.id], areaIds: [], pin: { lat: 21.5205, lng: 70.4622 } };
  expect((await page.request.post('/api/v1/vendor/shop', { data: shop, headers: { 'Idempotency-Key': randomUUID() } })).ok()).toBe(true);
  const { publicId } = (await (await page.request.get('/api/v1/vendor/shop')).json()) as { publicId: string };

  const customer = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  const customerPhone = randomPhone();
  const email = await seedMember('CUSTOMER', 'ACTIVE', undefined, customerPhone, { name: 'Kiran Joshi' });
  await customer.goto(`/vendors/${publicId}`);
  expect(await customer.content()).not.toContain(vendorPhone.slice(-10));
  await expect(customer.getByRole('region', { name: 'On the map' }).getByRole('link')).toHaveAttribute('href', /21\.5205,70\.4622/);
  await customer.getByRole('region', { name: 'Contact the shop' }).getByRole('link', { name: 'Call' }).click();
  await expect(customer).toHaveURL(/login/);
  await loginAs(customer, email);
  await customer.waitForURL(`**/app/find/vendors/${publicId}`);
  const ask = customer.getByRole('dialog');
  await ask.getByLabel('What do you need?').fill('Paint for two rooms');
  await expect(ask.getByRole('button', { name: 'Show the number' })).toBeEnabled({ timeout: 20_000 });
  await ask.getByRole('button', { name: 'Show the number' }).click();
  await expect(main(customer).locator(`a[href="tel:+91${vendorPhone.slice(-10)}"]`).first()).toBeVisible();
  await expect(main(customer).getByText('Price and payment are only between you and the shop. Aangan is not responsible.')).toBeVisible();

  await page.goto('/app/enquiries');
  await main(page).getByRole('link', { name: /Kiran Joshi/ }).first().click();
  await expect(main(page).getByText('Paint for two rooms')).toBeVisible();
  await expect(main(page).locator(`a[href="tel:+91${customerPhone.slice(-10)}"]`).first()).toBeVisible();
  await main(page).getByRole('group', { name: 'How far are you?' }).getByRole('button', { name: 'Closed' }).click();
  await expect(page.getByText('Saved').filter({ visible: true }).first()).toBeVisible();
  await page.goto('/app/enquiries');
  await expect(main(page).getByText('Closed', { exact: true }).last()).toBeVisible();
  await customer.goto('/app/enquiries?side=out');
  await expect(main(customer).getByRole('link', { name: new RegExp(name) }).first()).toBeVisible();
  await customer.context().close();
});
