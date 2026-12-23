import { expect, test } from '@playwright/test';
import { loginAsAdmin, randomPhone } from './panel-helpers';

const tagOf = (word: string) => `${word}${randomPhone().replace(/\d/g, (d) => 'abcdefghij'[Number(d)] ?? 'a')}`;

// Super Admin > Settings > Security, Super Admins, "Who changed what" (V5-23, P1 Security, Phase 2.4).
test('@pr security: nothing changes before Save; a new number of devices is saved and stands in the change log', async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto('/app/settings');
  await page.getByRole('link', { name: 'Security' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Security' }).filter({ visible: true })).toBeVisible();
  const two = page.getByRole('region', { name: 'Two-step login' });
  const vendor = two.getByRole('switch', { name: 'Vendor' });
  const saveTwo = two.getByRole('button', { name: 'Save' });
  // Starts as before this page existed: every role off. Not saved here: other tests log in as these roles.
  for (const s of await two.getByRole('switch').all()) await expect(s).toHaveAttribute('aria-checked', 'false');
  await expect(saveTwo).toBeDisabled();
  await vendor.click();
  await expect(vendor).toHaveAttribute('aria-checked', 'true');
  await saveTwo.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await vendor.click();
  await expect(saveTwo).toBeDisabled();

  const devices = page.getByRole('region', { name: 'Devices at the same time' });
  const box = devices.getByLabel('Developer: Devices at the same time');
  const next = (await box.inputValue()) === '3' ? '4' : '3';
  await box.selectOption(next);
  await devices.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved')).toBeVisible();
  await page.reload();
  await expect(box).toHaveValue(next);

  await page.goto('/app/settings/activity');
  await page.getByLabel('Show').selectOption('settings');
  const entry = page.getByRole('button', { name: /Number of devices changed/ }).first();
  // Phone: a tap opens the details. Computer: they stand in the table.
  await expect(entry.or(page.getByRole('cell', { name: 'Number of devices changed' }).first()).first()).toBeVisible();
  if (await entry.isVisible()) await entry.click();
  await expect(page.getByText(new RegExp(`^Developer · Devices: \\d → ${next}$`)).first()).toBeVisible();
});

test('@pr second Super Admin: added with an email only, access closed and opened again, all of it in "Who changed what"', async ({ page }) => {
  const name = tagOf('Zadmin');
  await loginAsAdmin(page);
  await page.goto('/app/settings/team');
  await page.getByRole('button', { name: 'Add Super Admin' }).click();
  const dialog = page.getByRole('dialog');
  const add = dialog.getByRole('button', { name: 'Add Super Admin' });
  await expect(add).toBeDisabled();
  await dialog.getByLabel('Full name').fill(name);
  await dialog.getByLabel('Email').fill(`${name.toLowerCase()}@mailinator.com`);
  await add.click();
  await expect(dialog.getByRole('alert')).toHaveText('Use another email.');
  await dialog.getByLabel('Email').fill(`${name.toLowerCase()}@example.com`);
  await add.click();
  await expect(page.getByText('Added. They can log in now.')).toBeVisible();
  await expect(dialog).toBeHidden();

  // The newest one is on the last page.
  const last = page.getByRole('navigation').getByRole('button', { name: /^\d+$/ }).last();
  const card = page.getByRole('listitem').filter({ hasText: name });
  await expect(async () => {
    if (!(await card.isVisible())) await last.click({ timeout: 1_000 });
    await expect(card).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 10_000 });
  await expect(card.getByText(/Not logged in yet/)).toBeVisible();
  await card.getByRole('button', { name: 'Close access' }).click();
  await dialog.getByLabel('Reason').fill('Added by mistake');
  await dialog.getByRole('button', { name: 'Close access' }).click();
  await expect(card.getByText('Access closed')).toBeVisible();
  await card.getByRole('button', { name: 'Open access' }).click();
  await dialog.getByLabel('Reason').fill('Works with us again');
  await dialog.getByRole('button', { name: 'Open access' }).click();
  await expect(card.getByText('Access open', { exact: true })).toBeVisible();

  await page.goto('/app/settings/activity');
  await page.getByRole('searchbox').fill(name);
  // The search starts a moment after the last letter: then only this person's three changes are left.
  await expect(page.getByText('Super Admin added')).toHaveCount(1);
  await expect(page.getByText('Access opened')).toHaveCount(1);
  const closed = page.getByRole('button', { name: /Access closed/ });
  if (await closed.isVisible()) await closed.click();
  await expect(page.getByText('Reason: Added by mistake')).toBeVisible();
});
