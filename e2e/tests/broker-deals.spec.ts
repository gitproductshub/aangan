import { expect, type Page, test } from '@playwright/test';
import { loginAs, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 5.4 (P4 "Lead aur deal", V4-7): deals, their stages, and the commission; only his own record.
const part = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const broker = (name = 'Hiren Joshi') => seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name });
const RECORD = 'Aangan is not responsible for any payment';

test('a broker starts a deal, takes it to the end and writes down his commission; another broker sees nothing', { tag: '@pr' }, async ({ page, browser, baseURL }, info) => {
  const mail = await broker();
  await seedListing(mail, { status: 'LIVE' });
  await loginAs(page, mail);
  if (info.project.name === 'phone') {
    await page.getByRole('button', { name: 'Add new' }).click();
    await page.getByRole('dialog').getByRole('link', { name: /^Deal/ }).click();
  } else await page.getByRole('main').getByRole('link', { name: /^My deals/ }).click();
  await expect(page.getByText('No deal yet')).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Start a deal' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Start a deal' })).toBeVisible();
  const save = page.getByRole('button', { name: 'Save deal' });
  await expect(save).toBeDisabled();
  await page.getByLabel('Name', { exact: true }).fill('Zaver Malaviya');
  await page.getByLabel('Which property?').selectOption({ index: 0 });
  await page.getByLabel('Price of the property').fill('4500000');
  await page.getByRole('button', { name: '1%', exact: true }).click();
  await expect(page.getByText('That is ₹45,000.')).toBeVisible();
  await expect(page.getByText(RECORD)).toBeVisible();
  await save.click();

  await expect(page.getByRole('heading', { name: 'Zaver Malaviya' })).toBeVisible();
  const url = page.url();
  await expect(part(page, 'About the deal')).toContainText('₹45 lakh');
  await expect(part(page, 'About the deal').getByRole('link', { name: /Zanzarda|Flat|House/ })).toHaveAttribute('href', /\/app\/listings\//);
  const steps = part(page, 'How far it is');
  await steps.getByRole('button', { name: 'Next: Shown' }).click();
  await expect(steps.getByRole('button', { name: /Property shown/ })).toHaveAttribute('aria-current', 'step');
  await steps.getByRole('button', { name: /Token given/ }).click();
  await expect(steps.getByRole('button', { name: 'Next: Papers' })).toBeVisible();

  // Done, for a little less.
  await steps.getByRole('button', { name: 'Deal is done' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Price of the property').fill('4400000');
  await dialog.getByRole('button', { name: 'Deal is done' }).click();
  await expect(steps).toContainText('Deal done');
  await expect(steps.getByRole('link', { name: 'To my property' })).toBeVisible();
  const money = part(page, 'My commission');
  await expect(money).toContainText('₹44,000');
  await money.getByRole('button', { name: 'Commission came' }).click();
  await dialog.getByLabel('How much came?').fill('20000');
  await dialog.getByRole('button', { name: 'Yesterday' }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(money).toContainText('₹24,000');
  await expect(money).toContainText(RECORD);

  // The commission page counts it.
  await page.goto('/app/deals/commission');
  await expect(page.getByRole('main')).toContainText('from 1 deal');
  await expect(page.getByRole('main').getByRole('link', { name: /Zaver Malaviya/ }).first()).toBeVisible();
  await expect(page.getByText('₹24,000').first()).toBeVisible();

  const other = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await loginAs(other, await broker('Meena Shah'));
  await other.goto(url);
  await expect(other.getByText('This deal is not there any more')).toBeVisible();
  await expect(other.getByText('Malaviya')).toHaveCount(0);
  await other.goto('/app/deals');
  await expect(other.getByText('No deal yet')).toBeVisible();
  await other.context().close();

  // Deleted with one question; "Undo" brings it back with its commission.
  await page.goto(url);
  await page.getByRole('button', { name: 'Delete deal' }).click();
  await dialog.getByRole('button', { name: 'Delete deal' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(part(page, 'My commission')).toContainText('₹24,000');
});

test('a rent deal from the page of a customer: one month of rent; stages filter; it did not happen', async ({ page }) => {
  await loginAs(page, await broker());
  await page.goto('/app/customers/add');
  await page.getByLabel('Name', { exact: true }).fill('Geeta Ben');
  await page.getByRole('button', { name: 'Wants on rent' }).click();
  await page.getByRole('button', { name: 'Save customer' }).click();
  await part(page, 'Deals').getByRole('link', { name: 'Start a deal' }).click();
  await expect(page.getByText('From your customers')).toBeVisible();
  await expect(page.getByRole('button', { name: 'On rent' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Property, in your words').fill('Flat at Moti Baug');
  await page.getByLabel('Rent a month').fill('14000');
  await expect(page.getByText('That is ₹14,000.')).toBeVisible();
  // Not saved: Back asks first, nothing gets lost.
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await page.getByRole('alertdialog', { name: 'Cancel this work?' }).getByRole('button', { name: 'No' }).click();
  await page.getByRole('button', { name: 'Save deal' }).click();
  await expect(part(page, 'About the deal')).toContainText('₹14,000 a month');
  await page.getByRole('link', { name: 'Open in my customers' }).click();
  await part(page, 'Deals').getByRole('link', { name: /Flat at Moti Baug/ }).click();

  await part(page, 'How far it is').getByRole('button', { name: 'Next: Shown' }).click();
  await expect(part(page, 'How far it is').getByRole('button', { name: 'Next: Price' })).toBeVisible();
  await page.goto('/app/deals');
  const strip = page.getByRole('group', { name: 'How far is it?' });
  await strip.getByRole('button', { name: 'Property shown: 1' }).click();
  await expect(page.getByRole('main').getByRole('link', { name: /Geeta Ben/ }).first()).toBeVisible();
  await strip.getByRole('button', { name: 'Token given: 0' }).click();
  await expect(page.getByText('Nothing here')).toBeVisible();
  await strip.getByRole('button', { name: 'Property shown: 1' }).click();
  await page.getByRole('main').getByRole('link', { name: /Geeta Ben/ }).first().click();
  await page.getByRole('button', { name: 'It did not happen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'It did not happen' }).click();
  await part(page, 'How far it is').getByRole('button', { name: 'Open again' }).click();
  await expect(part(page, 'How far it is').getByRole('button', { name: 'Next: Shown' })).toBeVisible();
});

test('the calculator: sale, another broker, rent', async ({ page }) => {
  await loginAs(page, await broker());
  await page.goto('/app/deals/calculator');
  const mine = part(page, 'For me');
  await page.getByLabel('Price of the property').fill('5000000');
  await expect(mine).toContainText('₹1,00,000');
  await page.getByRole('button', { name: 'Half and half' }).click();
  await expect(mine).toContainText('₹50,000');
  await expect(page.getByText(RECORD)).toBeVisible();
});
