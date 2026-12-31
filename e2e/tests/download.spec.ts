import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { loginAsAdmin, seedListing, seedMember } from './panel-helpers';

const main = (page: Page) => page.getByRole('main');
const card = (page: Page) => page.getByRole('dialog');
const today = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10).split('-').reverse().join('/');

// Phase 10.14: "Data export (Excel / PDF)" (P1 Master data).
test('@pr download data: a list as an Excel file, only with a reason; it stands in "Who changed what"', async ({ page }) => {
  await seedMember('VENDOR', 'ACTIVE');
  await loginAsAdmin(page);
  await page.goto('/app/settings');
  await main(page).getByRole('link', { name: 'Download data' }).click();
  await main(page).getByRole('combobox', { name: 'Which members?' }).or(main(page).getByLabel('Which members?')).first().selectOption('VENDOR');
  await expect(main(page).getByRole('status')).toContainText(/^[\d,]+ lines?/);
  await main(page).getByRole('button', { name: 'Download', exact: true }).click();
  const go = card(page).getByRole('button', { name: 'Download', exact: true });
  await expect(go).toBeDisabled();
  const why = `For the tax adviser ${Date.now() % 1_000_000}`;
  await card(page).getByRole('textbox', { name: 'Reason' }).fill(why);
  const [file] = await Promise.all([page.waitForEvent('download'), go.click()]);
  expect(file.suggestedFilename()).toMatch(/^aangan-members-\d{4}-\d{2}-01-\d{4}-\d{2}-\d{2}\.xlsx$/);
  // An Excel file is a zip.
  expect((await readFile(await file.path())).subarray(0, 2).toString()).toBe('PK');
  await expect(page.getByText('The file is saved')).toBeVisible();
  await main(page).getByRole('link', { name: 'Who changed what' }).click();
  await expect(main(page).getByText('Data downloaded').first()).toBeVisible();
});

test('download data as a PDF: what the printer gets is the list, and nothing of the page', async ({ page }) => {
  await seedMember('VENDOR', 'ACTIVE', undefined, undefined, { name: 'Shiv Electric Junagadh' });
  await page.addInitScript(() => {
    window.print = () => undefined;
  });
  await loginAsAdmin(page);
  await page.goto('/app/settings/download');
  await main(page).getByRole('button', { name: 'PDF', exact: true }).click();
  await main(page).getByRole('button', { name: 'Download', exact: true }).click();
  await card(page).getByRole('textbox', { name: 'Reason' }).fill('For the file in the office');
  await card(page).getByRole('button', { name: 'Download', exact: true }).click();
  const paper = page.locator('body > div', { has: page.locator('table') }).last();
  await expect(paper.locator('h1')).toContainText('Aangan: Members');
  await expect(paper.locator('h1')).toContainText(today());
  await expect(paper).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(paper).toBeVisible();
  await expect(main(page)).toBeHidden();
});

test('Home of Super Admin: enquiries per day, and what the website shows now', async ({ page }) => {
  await loginAsAdmin(page);
  const box = (title: string) => main(page).locator('section', { has: page.getByRole('heading', { name: title, exact: true }) });
  await box('Enquiries').getByRole('button', { name: '30 days' }).click();
  await expect(box('Enquiries').getByRole('button', { name: '30 days' })).toHaveAttribute('aria-pressed', 'true');
  await expect(box('On the website now').getByRole('link').first()).toBeVisible();
});

test('one property: Super Admin puts it right, hides it and shows it again himself (P1 Master Control)', async ({ page }) => {
  const owner = await seedMember('CUSTOMER', 'ACTIVE');
  const id = await seedListing(owner, { status: 'LIVE' });
  await loginAsAdmin(page);
  await page.goto(`/app/listings/${id}`);
  const steps = main(page).getByRole('region', { name: 'What you can do' });
  await expect(steps.getByRole('link', { name: 'Put it right' })).toBeVisible();
  await steps.getByRole('button', { name: 'Hide', exact: true }).click();
  await card(page).getByRole('textbox').fill('Somebody else says it is his');
  await card(page).getByRole('button', { name: 'Hide', exact: true }).click();
  await expect(steps.getByRole('button', { name: 'Show again' })).toBeVisible();
  expect((await page.request.get(`/api/v1/site/properties/${id}`)).status()).toBe(404);
  await steps.getByRole('button', { name: 'Show again' }).click();
  await card(page).getByRole('textbox').fill('It is his own');
  await card(page).getByRole('button', { name: 'Show again', exact: true }).click();
  await expect(steps.getByRole('button', { name: 'Hide', exact: true })).toBeVisible();
  expect((await page.request.get(`/api/v1/site/properties/${id}`)).status()).toBe(200);
});
