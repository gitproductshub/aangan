import { expect, type Page, test } from '@playwright/test';
import { lineOf, openLine, loginAs, loginAsAdmin, randomPhone, seedMember } from './panel-helpers';

const letters = () => randomPhone().replace(/\d/g, (d) => 'abcdefghij'[Number(d)] ?? 'a');

/** The newest entry is on the last page. */
async function findLast(page: Page, text: string) {
  const row = lineOf(page, text);
  const last = page.getByRole('navigation').getByRole('button', { name: /^Page \d+$/ }).last();
  await expect(async () => {
    if (!(await row.isVisible())) await last.click({ timeout: 1_000 });
    await expect(row).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 10_000 });
  return row;
}

// Phase 2.6: Super Admin's lists (P1 Master data) and the RERA badge (P1 Members).
test('@pr categories and cities: a new city with an area, taken out and brought back; the start list is there', async ({ page }) => {
  const city = `Zz${letters()}`;
  await loginAsAdmin(page);
  await page.goto('/app/settings');
  await page.getByRole('link', { name: 'Categories and cities' }).click();
  await expect(page.getByText('Bungalow')).toBeVisible();
  await page.getByRole('button', { name: 'Vendor types' }).click();
  await expect(page.getByText('Architect', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Cities' }).click();
  await expect(page.getByRole('link', { name: /^Junagadh/ })).toBeVisible();
  await page.getByRole('button', { name: 'Add city' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dialog.getByLabel('English').fill('junagadh');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('This name is in the list already.');
  await dialog.getByLabel('English').fill(city);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  const row = await findLast(page, city);
  await (await openLine(page, row)).getByRole('button', { name: /^Take out/ }).click();
  await dialog.getByRole('button', { name: 'Take out' }).click();
  await expect(row.getByText('Taken out')).toBeVisible();
  await (await openLine(page, row)).getByRole('button', { name: /^Bring back/ }).click();
  await dialog.getByRole('button', { name: 'Bring back' }).click();
  await expect(row.getByText('Taken out')).toBeHidden();
  await row.getByRole('link').click();
  await expect(page.getByRole('heading', { name: `Areas of ${city}` })).toBeVisible();
  await page.getByRole('button', { name: 'Add area' }).click();
  await dialog.getByLabel('English').fill('Station Road');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(lineOf(page, 'Station Road')).toBeVisible();
  await page.getByRole('button', { name: 'Go back' }).click();
  await expect((await findLast(page, city)).getByText('Areas: 1')).toBeVisible();
});

test('@pr RERA: a builder sends the number, Super Admin gives the badge, the builder sees it at once; then it is taken away', async ({ page, browser }) => {
  const name = `Kiran ${letters()}`;
  const number = `PR/GJ/JUNAGADH/RAA${randomPhone()}`;
  const builder = await (await browser.newContext()).newPage();
  await loginAs(builder, await seedMember('BUILDER', 'ACTIVE', undefined, randomPhone(), { name }));
  await builder.goto('/app/account');
  await builder.getByRole('button', { name: 'RERA number' }).click();
  await builder.getByLabel('RERA number').and(builder.locator('input')).fill(number.toLowerCase());
  await builder.getByRole('button', { name: 'Send' }).click();
  await expect(builder.getByText('Being checked')).toBeVisible();

  await loginAsAdmin(page);
  await page.goto('/app/settings');
  await page.getByRole('link', { name: /^RERA numbers/ }).click();
  const card = await findLast(page, name);
  await expect(card.getByText(number)).toBeVisible();
  await (await openLine(page, card)).getByRole('button', { name: /^Approve/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await expect(card).toBeHidden();
  await expect(builder.getByText('Verified', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Decided' }).click();
  await (await openLine(page, card)).getByRole('button', { name: /^Take badge away/ }).click();
  await page.getByRole('dialog').getByLabel('Reason').fill('Registration ended');
  await page.getByRole('dialog').getByRole('button', { name: 'Take badge away' }).click();
  await expect(card.getByText('Taken away')).toBeVisible();
  await expect(builder.getByText('Not approved: Registration ended')).toBeVisible();

  // Taken away by mistake: given again without the builder (owner, 24/12/2026). The old line keeps its reason.
  await (await openLine(page, card)).getByRole('button', { name: /^Give again/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Give again' }).click();
  await expect(builder.getByText('Verified', { exact: true })).toBeVisible();
  const cards = lineOf(page, name);
  await expect(cards).toHaveCount(2);
  await expect(cards.first().getByText('Verified')).toBeVisible();
  await expect(cards.last().getByText('Taken away')).toBeVisible();
  await expect((await openLine(page, cards.last())).getByRole('button', { name: /^(Give again|Take badge away)/ })).toHaveCount(0);
});
