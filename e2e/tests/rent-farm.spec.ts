import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 3.5: give on rent (rent, deposit, to whom, "rented"), Kisan Mode (farm land, few questions), industry (load, zone, truck).

const heading = (page: Page, name: string) => expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true }).click();
const tap = (page: Page, name: string) => page.getByRole('main').getByRole('button', { name, exact: true }).click();
const pick = (page: Page, group: string, name: string) => page.getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true }).click();
const more = (page: Page) => page.getByRole('button', { name: /^More information/ }).click();
const main = (page: Page) => page.getByRole('main');
// The first-time questions, already answered.
const iAm = (page: Page, kinds: string[]) => page.request.post('/api/v1/customer/answers', { data: { kinds, city: 'Junagadh', mode: 'SELL' }, headers: { 'Idempotency-Key': randomUUID() } });
const send = async (page: Page) => {
  await heading(page, 'Check and send');
  await tap(page, 'Send to Aangan');
  await heading(page, 'Aangan is checking it');
};

test('give on rent: from Home to sent, then Live: new rent and deposit, rented', { tag: '@pr' }, async ({ page }) => {
  test.setTimeout(60_000);
  const email = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Kiran Vyas' });
  await loginAs(page, email);
  await iAm(page, ['RENT']);
  await page.goto('/app');
  await main(page).getByRole('group', { name: 'Buy, sell or rent' }).getByRole('button', { name: 'Rent' }).click();
  await main(page).getByRole('link', { name: /Give on rent/ }).click();
  await heading(page, 'What do you give on rent?');
  // A plot and farm land are only sold.
  await expect(main(page).getByRole('button', { name: 'Flat', exact: true })).toBeVisible();
  await expect(main(page).getByRole('button', { name: 'Farm', exact: true })).toHaveCount(0);
  await tap(page, 'Flat');
  await page.getByLabel('Area or road').fill('Zanzarda Road');
  await next(page);
  await heading(page, 'Size, rent and deposit');
  await page.getByLabel('Size', { exact: true }).fill('950');
  await page.getByLabel('Rent a month').fill('12000');
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  await page.getByLabel('Deposit', { exact: true }).fill('30000');
  await next(page);
  await pick(page, 'How many bedrooms?', '2');
  await pick(page, 'On which floor is the flat?', '1');
  await pick(page, 'How many floors has the building?', '4');
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  await pick(page, 'To whom do you give it?', 'Family');
  await pick(page, 'To whom do you give it?', 'Company');
  await pick(page, 'Is there furniture in it?', 'Some furniture');
  await more(page);
  await expect(main(page).getByRole('group', { name: 'Ownership' })).toHaveCount(0);
  await next(page);
  await next(page);
  await send(page);
  await expect(main(page)).toContainText('₹12,000 a month');
  await expect(main(page)).toContainText('Family, Company');

  const live = await seedListing(email, { status: 'LIVE', rent: true, area: 'Joshipura' });
  await page.goto(`/app/listings/${live}`);
  await heading(page, 'It is Live');
  await tap(page, 'Change rent');
  const card = page.getByRole('dialog');
  await card.getByLabel('Rent a month').fill('13000');
  await card.getByLabel('Deposit').fill('0');
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(card).toHaveCount(0);
  await expect(main(page)).toContainText('₹13,000 a month');
  await tap(page, 'Rented out');
  await card.getByRole('button', { name: 'Rented out' }).click();
  await heading(page, 'Rented');
  // Free again, only the rent is new: Live at once, without a new check (owner, 25/12/2026).
  await tap(page, 'Put it up again');
  await card.getByLabel('Rent a month').fill('14000');
  await card.getByRole('button', { name: 'Put it up again' }).click();
  await heading(page, 'It is Live');
  await expect(main(page)).toContainText('₹14,000 a month');
  await tap(page, 'Rented out');
  await card.getByRole('button', { name: 'Rented out' }).click();
  await heading(page, 'Rented');
  await page.goto('/app/listings');
  await main(page).getByRole('button', { name: /^Sold \/ rented/ }).click();
  await expect(main(page).getByRole('link', { name: /Rented$/ })).toHaveCount(1);
});

test('farm land: a farmer sees it first, five short steps with big buttons; Super Admin sees the survey number', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(60_000);
  const owner = `Kisan ${randomUUID().slice(0, 6)}`;
  const email = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: owner });
  await loginAs(page, email);
  await iAm(page, ['FARMER']);
  await page.goto('/app');
  await main(page).getByRole('link', { name: /Sell farm land/ }).click();
  await heading(page, 'What do you want to sell?');
  const kinds = main(page).getByRole('group', { name: 'What do you want to sell?' }).getByRole('button');
  await expect(kinds.first()).toHaveText('Farm');
  await kinds.first().click();
  await page.getByLabel('Area or road').fill('Vanthali road');
  await next(page);
  await heading(page, 'Size and price');
  await expect(page.getByLabel('Measured in').getByRole('option')).toHaveText(['vigha', 'guntha', 'acre']);
  await page.getByLabel('Size', { exact: true }).fill('5.5');
  await page.getByLabel('Your price').fill('6000000');
  await next(page);
  await heading(page, 'Water and road');
  await pick(page, 'Where does the water come from?', 'Borewell');
  await pick(page, 'Where does the water come from?', 'Canal');
  await pick(page, 'Is there a road up to the farm?', 'Yes');
  await more(page);
  await page.getByRole('textbox', { name: 'Survey number' }).fill('142/2');
  await next(page);
  await heading(page, 'Photos and 7/12');
  await expect(main(page)).toContainText('Add the 7/12 (PDF)');
  await next(page);
  await send(page);
  const url = page.url();

  const admin = await (await browser.newContext()).newPage();
  await loginAsAdmin(admin);
  await admin.goto(url);
  await expect(main(admin)).toContainText('142/2');
  await expect(main(admin)).toContainText('Borewell, Canal');
  await admin.context().close();
});

test('godown on rent, industrial land sold: load, water, zone, truck; sell turned to rent asks the price again', async ({ page }) => {
  test.setTimeout(60_000);
  await loginAs(page, await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Kiran Vyas' }));
  await page.goto('/app/listings/add');
  await tap(page, 'Godown');
  await page.getByLabel('Area or road').fill('GIDC 2');
  await next(page);
  await page.getByLabel('Size', { exact: true }).fill('5000');
  await page.getByLabel('Your price').fill('9000000');
  await more(page);
  await page.getByRole('textbox', { name: 'Built-up area' }).fill('4200');
  await next(page);
  await pick(page, 'What kind of zone is it?', 'GIDC');
  await more(page);
  await pick(page, 'Water', 'Pipeline');
  await pick(page, 'Truck comes to the gate', 'Yes');
  await page.getByLabel('Electricity load (HP)').fill('100');
  await next(page);
  await next(page);
  await heading(page, 'Check and send');
  // "Type" of the last step leads back to the switch.
  await main(page).getByRole('button', { name: /^Type/ }).click();
  await pick(page, 'Sell or give on rent', 'Give on rent');
  await heading(page, 'What do you give on rent?');
  await next(page);
  await next(page);
  await expect(page.getByLabel('Rent a month')).toHaveValue('');
  await page.getByLabel('Rent a month').fill('60000');
  await page.getByLabel('Deposit', { exact: true }).fill('200000');
  for (let i = 0; i < 3; i++) await next(page);
  await send(page);
  for (const text of ['Godown', '₹60,000 a month', 'Deposit ₹2,00,000', '100 HP', 'GIDC', 'Pipeline', '4,200 sq ft']) await expect(main(page)).toContainText(text);

  await page.goto('/app/listings/add');
  await tap(page, 'Industrial land');
  await page.getByLabel('Area or road').fill('Dolatpara');
  await next(page);
  await page.getByLabel('Size', { exact: true }).fill('2');
  await page.getByLabel('Measured in').selectOption({ label: 'acre' });
  await page.getByLabel('Your price').fill('21000000');
  await more(page);
  await pick(page, 'Kind of zone', 'Industrial zone');
  await expect(page.getByText('Sizes in the papers')).toHaveCount(0);
});
