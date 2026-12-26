import { expect, type Page, test } from '@playwright/test';
import { loginAs, randomPhone, seedMember } from './panel-helpers';

// Phase 5.2 (P4 "Property upload", V3-9): a broker puts in his own property and that of an owner.
const heading = (page: Page, name: string) => expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true }).click();
const pick = (page: Page, group: string, name: string) => page.getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true }).click();

test('a broker adds the property of an owner; only he sees name and number; another broker does not', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  const phone = randomPhone();
  const owner = `Zaver ${phone.slice(-6)}`;
  await loginAs(page, await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name: 'Hiren Joshi' }));
  await page.getByRole('main').getByRole('link', { name: /^My property/ }).click();
  await expect(page.getByText('No property yet')).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Add property' }).click();
  await page.getByRole('button', { name: 'Flat', exact: true }).click();
  await heading(page, 'Whose property is it?');
  await page.getByRole('button', { name: /^An owner's/ }).click();
  await page.getByLabel('Name of the owner').fill(owner);
  await page.getByLabel('Number of the owner').fill(phone.slice(-10));
  await next(page);
  await heading(page, 'Where is it?');
  await page.getByLabel('Area or road').fill('Zanzarda Road');
  await page.getByRole('textbox', { name: 'Full address' }).fill('B-402, Shanti Flats, Junagadh 362001');
  await expect(page.getByRole('textbox', { name: 'Pincode' })).toHaveValue('362001');
  await next(page);
  await page.getByLabel('Size', { exact: true }).fill('1250');
  await page.getByLabel('Your price').fill('4500000');
  await next(page);
  await pick(page, 'How many bedrooms?', '3');
  await pick(page, 'On which floor is the flat?', 'Ground');
  await pick(page, 'How many floors has the building?', '2');
  await pick(page, 'Is it ready, or being built?', 'Ready to move in');
  await next(page);
  await heading(page, 'Photos and video');
  await next(page);
  await heading(page, 'Check and send');
  await page.getByRole('button', { name: 'Send to Aangan' }).click();
  await heading(page, 'Aangan is checking it');
  const card = page.getByRole('region', { name: 'Owner of this property' });
  await expect(card).toContainText(owner);
  await expect(card.getByRole('link', { name: /WhatsApp/ })).toHaveAttribute('href', new RegExp(phone.slice(-10)));

  await page.goto('/app/listings');
  const tile = page.getByRole('main').getByRole('link', { name: /3 BHK Flat/ });
  await expect(tile).toContainText(`Owner: ${owner}`);
  const id = (await tile.getAttribute('href'))?.split('/').pop() as string;

  const other = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await loginAs(other, await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name: 'Meena Shah' }));
  expect((await other.request.get(`/api/v1/my-listings/${id}`)).status()).toBe(404);
  await other.goto(`/app/listings/${id}`);
  await expect(other.getByText('No property yet')).toBeVisible();
  await expect(other.getByText(owner)).toHaveCount(0);
});
