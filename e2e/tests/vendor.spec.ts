import { randomUUID } from 'node:crypto';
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
  const hours = visitor.getByRole('complementary', { name: 'Opening hours' });
  await expect(hours.getByText('9:30\u00a0AM to 8:00\u00a0PM')).toHaveCount(6);
  await expect(hours.getByText('Closed', { exact: true })).toHaveCount(1);
  await expect(visitor.getByText('Whole of Junagadh')).toBeVisible();
  const html = await (await visitor.request.get(address)).text();
  for (const secret of [phone, 'example.com', 'Kalaben Rathod']) expect(html).not.toContain(secret);
  await visitor.goto(`/vendors/${randomUUID()}`);
  await expect(visitor.getByText('This shop is not here now').filter({ visible: true }).first()).toBeVisible();
  await visitor.context().close();
});
