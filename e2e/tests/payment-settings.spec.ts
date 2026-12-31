import { expect, type Page, test } from '@playwright/test';
import { loginAsAdmin } from './panel-helpers';

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

// Phase 11.3 (V5-17, locked screen SuperAdmin-Payment-Settings.html): his UPI ID with its QR code, and the companies that wait for their keys.
test('payment settings: his own UPI ID instead of the sample, the QR code beside it, the record, and back', { tag: '@pr' }, async ({ page }, info) => {
  test.setTimeout(90_000);
  await loginAsAdmin(page);
  await page.goto('/app/settings');
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'Payment', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/settings\/payment$/);
  const preview = main.getByRole('complementary', { name: 'This is what a member sees' });
  await expect(preview.getByRole('img', { name: 'QR code for the payment' })).toBeVisible();
  await expect(preview.getByText('₹499')).toBeVisible();
  expect(await fits(page)).toBe(true);

  // A company: nothing can be chosen before its keys and the test payment.
  await main.getByRole('radio', { name: /^Payment company/ }).click();
  await expect(main.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await main.getByLabel('Key ID').fill('rzp_live_exampleexample');
  await main.getByLabel('Key Secret').click();
  await expect(main.getByText('This is not a Test key of Razorpay.')).toBeVisible();
  await expect(preview.getByText('Payment by Razorpay, confirms itself')).toBeVisible();
  await main.getByLabel('Key ID').fill('');
  await main.getByRole('radio', { name: /^UPI \(QR\)/ }).click();
  // One setting for the whole of Aangan: only one of the two sizes changes it.
  if (info.project.name !== 'phone') return;
  await expect(main.getByText('Put in your own UPI ID.')).toBeVisible();
  await main.getByLabel('UPI ID').fill('aangan.e2e@okhdfcbank');
  await expect(preview.getByText('Pay to aangan.e2e@okhdfcbank')).toBeVisible();
  await main.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Yes, change it' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(main.getByText('Put in your own UPI ID.')).toHaveCount(0);
  await main.getByRole('button', { name: 'Record of changes' }).click();
  await expect(main.getByText('UPI ID: aangan.junagadh@okaxis → aangan.e2e@okhdfcbank').first()).toBeVisible();
  expect(await fits(page)).toBe(true);
  await main.getByRole('button', { name: 'How to pay' }).click();
  await main.getByRole('button', { name: 'Reset to default' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reset to default' }).click();
  await expect(main.getByText('Put in your own UPI ID.')).toBeVisible();
});
