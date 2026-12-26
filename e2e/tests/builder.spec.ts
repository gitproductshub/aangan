import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { loginAs, randomPhone, seedMember } from './panel-helpers';

// Part 6: the builder's panel.
const main = (page: Page) => page.getByRole('main');

// Phase 6.1 (P2 Company, Web Profiles)
test('a builder fills in the company with logo and RERA number; everybody finds it in the Directory', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  const phone = randomPhone();
  const name = `Shanti Homes ${phone.slice(-6)}`;
  await loginAs(page, await seedMember('BUILDER', 'ACTIVE', undefined, phone, { name: 'Hitesh Shah' }));
  await main(page).getByRole('link', { name: /My company/ }).click();
  await expect(main(page).getByText('Not on the website yet. Fill in the name and the year.')).toBeVisible();
  const save = page.getByRole('button', { name: 'Save company' });
  await expect(save).toBeDisabled();
  await page.getByLabel('Name of the company').fill(name);
  await page.getByLabel('Working since which year?').fill('2008');
  await page.getByLabel('About the company').fill('Flats and shops in Junagadh.');
  // Not saved: Back asks first.
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: /^No/ }).click();
  await save.click();
  await expect(page.getByText('Company saved')).toBeVisible();

  // The logo: up, away, and back with "Undo".
  const look = page.getByRole('region', { name: 'This is how people see your company' });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await look.locator('input[type=file]').last().setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByText('Logo saved')).toBeVisible();
  await look.getByRole('button', { name: 'Remove the logo' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(look.locator('img')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(look.locator('img')).toHaveCount(1);
  await look.locator('input[type=file]').first().setInputFiles({ name: 'banner.png', mimeType: 'image/png', buffer: png });
  await expect(look.locator('img')).toHaveCount(2);

  // The number goes to Aangan; without the badge nobody else reads it.
  await main(page).getByRole('button', { name: 'RERA number' }).click();
  const rera = `PR/GJ/JUNAGADH/${phone}`;
  await page.getByRole('dialog').getByLabel('RERA number').fill(rera);
  await page.getByRole('dialog').getByRole('button', { name: /^Send/ }).click();
  await expect(main(page).getByText('Being checked')).toBeVisible();

  const visitor = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  const address = (await page.getByRole('link', { name: 'See the page' }).getAttribute('href')) as string;
  await visitor.goto('/directory');
  await expect(visitor.getByRole('button', { name: 'Builders' })).toHaveAttribute('aria-pressed', 'true');
  await expect(visitor.getByRole('link', { name: /^View profile: / }).first()).toBeVisible();
  await visitor.goto(address);
  await expect(visitor.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(visitor.getByText('Flats and shops in Junagadh.')).toBeVisible();
  const html = await (await visitor.request.get(address)).text();
  for (const secret of [phone, 'example.com', 'Hitesh']) expect(html).not.toContain(secret);
  await visitor.goto(`/builders/${randomUUID()}`);
  await expect(visitor.getByText('This builder is not here now').filter({ visible: true }).first()).toBeVisible();
  await visitor.context().close();
});

test('the company page is only for a builder', async ({ page }) => {
  await loginAs(page, await seedMember('BROKER', 'ACTIVE'));
  await page.goto('/app/company');
  await expect(page).toHaveURL(/\/app$/);
});
