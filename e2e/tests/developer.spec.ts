import { expect, type Page, test } from '@playwright/test';
import { loginAs, randomPhone, seedMember } from './panel-helpers';

// Part 7: the developer's panel.
const main = (page: Page) => page.getByRole('main');

// Phase 7.1 (P3 Company)
test('a developer fills in the company; Home and the Directory show it, everybody reads that it is a developer', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  const phone = randomPhone();
  const name = `Sorath Township ${phone.slice(-6)}`;
  await loginAs(page, await seedMember('DEVELOPER', 'ACTIVE', undefined, phone, { name: 'Jayesh Vora' }));
  await expect(page.getByText('Your dashboard is ready')).toHaveCount(0);
  await expect(main(page).getByText('Your company on Aangan')).toBeVisible();
  await main(page).getByRole('link', { name: 'Fill in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'My company' }).filter({ visible: true })).toBeVisible();
  await page.getByLabel('Name of the company').fill(name);
  await page.getByLabel('Working since which year?').fill('1998');
  await page.getByLabel('About the company').fill('Townships and plotting around Junagadh.');
  await page.getByRole('button', { name: 'Save company' }).click();
  await expect(page.getByText('Company saved')).toBeVisible();
  const address = (await page.getByRole('link', { name: 'See the page' }).getAttribute('href')) as string;
  await page.goto('/app');
  await expect(main(page).getByRole('heading', { name })).toBeVisible();
  await expect(main(page).getByRole('link', { name: 'See the page' })).toHaveAttribute('href', address);

  const visitor = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await visitor.goto(address);
  await expect(visitor).toHaveTitle(new RegExp(`^${name}, developer in `));
  await expect(visitor.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(visitor.getByRole('article').getByText('Developer', { exact: true })).toBeVisible();
  const html = await (await visitor.request.get(address)).text();
  for (const secret of [phone, 'example.com', 'Jayesh']) expect(html).not.toContain(secret);
  await visitor.context().close();
  // The team is only for builders.
  await page.goto('/app/team');
  await expect(page).toHaveURL(/\/app$/);
});
