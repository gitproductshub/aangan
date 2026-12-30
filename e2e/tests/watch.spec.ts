import { expect, test } from '@playwright/test';
import { loginAsAdmin } from './panel-helpers';

// Phase 10.4 (P1 Security, V5-24 "Nigrani"). Settings of the whole platform: only one of the two browsers changes them, and puts them back.
test('watch and limits: alerts, a limit changed and back to default, a connection blocked and opened again, who uses what', { tag: '@pr' }, async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  await loginAsAdmin(page);
  await page.goto('/app/settings');
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'Watch and limits', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/settings\/watch$/);
  const tab = (name: string | RegExp) => main.getByRole('group', { name: 'Watch and limits', exact: true }).getByRole('button', { name });
  const card = page.getByRole('dialog');
  const button = (name: string) => card.getByRole('button', { name, exact: true });
  await expect(tab(/^Alerts/)).toHaveAttribute('aria-pressed', 'true');

  // Who and what, with the requests of just now in it.
  await tab('Use').click();
  await main.getByRole('group', { name: 'Time' }).getByRole('button', { name: '7 days' }).click();
  await expect(async () => {
    await page.reload();
    await tab('Use').click();
    await main.getByRole('button', { name: /^View: / }).first().click({ timeout: 2000 });
  }).toPass({ timeout: 60_000 });
  await expect(card.getByText('Used most')).toBeVisible();
  // It only shows something: Back closes it and the page stays.
  await page.goBack();
  await expect(card).toHaveCount(0);
  await expect(page).toHaveURL(/\/watch$/);

  await tab('Blocked').click();
  await main.getByRole('button', { name: 'Block a connection' }).click();
  await card.getByRole('textbox', { name: 'Internet address (IP)' }).fill('300.1.1');
  await card.getByRole('textbox', { name: 'Reason' }).fill('It copies every page');
  await expect(card.getByText('This is not an internet address.')).toBeVisible();
  await expect(button('Block')).toBeDisabled();
  if (info.project.name !== 'phone') {
    await page.goBack();
    await page.getByRole('alertdialog', { name: 'Cancel this work?' }).getByRole('button', { name: 'Yes' }).click();
    await expect(card).toHaveCount(0);
    return;
  }
  const address = `10.77.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  await card.getByRole('textbox', { name: 'Internet address (IP)' }).fill(address);
  await button('Block').click();
  await expect(card).toHaveCount(0);
  // Somebody on it: one plain page on the website, never a red error; the login stays open.
  const other = await browser.newPage({ extraHTTPHeaders: { 'X-Forwarded-For': address } });
  await other.goto('/properties');
  await expect(other).toHaveURL(/\/stopped$/);
  await expect(other.getByRole('heading', { name: 'Aangan is closed for this connection' })).toBeVisible();
  await other.goto('/login');
  await expect(other.locator('input[type=email]')).toBeVisible();
  await expect(other).toHaveURL(/\/login$/);
  await other.close();

  await main.getByRole('button', { name: `View: ${address}` }).click();
  await button('Open again').click();
  await card.getByRole('textbox', { name: 'Reason' }).fill('It was a mistake');
  await button('Open again').click();
  await expect(card).toHaveCount(0);
  await expect(main.getByText('Opened', { exact: true }).first()).toBeVisible();

  await tab('Limits').click();
  await main.getByRole('button', { name: 'View: Searches' }).click();
  await card.getByRole('textbox', { name: 'New number' }).fill('700');
  await card.getByRole('textbox', { name: 'Reason' }).fill('Many people search now');
  await button('Save').click();
  await expect(card).toHaveCount(0);
  await expect(main.getByText('700', { exact: true })).toBeVisible();
  await main.getByRole('button', { name: 'Reset to default' }).click();
  await card.getByRole('textbox', { name: 'Reason' }).fill('As it was before');
  await button('Reset to default').click();
  await expect(card).toHaveCount(0);
  await expect(main.getByText('700', { exact: true })).toHaveCount(0);
});
