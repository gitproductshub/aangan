import { expect, test } from '@playwright/test';
import { loginAsAdmin } from './panel-helpers';

// Phase 10.3 (V5-20, V5-25 to V5-27). Settings of the whole platform: only one of the two browsers saves, and puts it back.
test('login settings: what is in force, a test email, another security check solved first, days saved and back to default', { tag: '@pr' }, async ({ page }, info) => {
  test.setTimeout(90_000);
  const { email } = await loginAsAdmin(page);
  // The security check stands on "Off" on this screen only: choosing Cloudflare then asks to solve the real box.
  await page.route('**/api/v1/admin/login', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const res = await route.fetch();
    const view = await res.json();
    await route.fulfill({ response: res, json: { ...view, now: { ...view.now, captcha: 'off' } } });
  });
  await page.goto('/app/settings');
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'Login and OTP', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/settings\/login$/);
  const card = page.getByRole('dialog');
  const open = (name: string) => main.getByRole('button', { name: new RegExp(`: ${name}$`) }).click();

  await open('Login method');
  await expect(card.getByRole('radio', { name: /^Email and Google/ })).toHaveAttribute('aria-checked', 'true');
  await expect(card.getByRole('radio', { name: /^Phone/ })).toBeDisabled();
  await card.getByRole('button', { name: 'Cancel' }).click();

  await open('Email service');
  await card.getByRole('button', { name: 'Send me a test email' }).click();
  await expect(card.getByText(`Sent to ${email}. Look there before you save.`)).toBeVisible();
  await card.getByRole('button', { name: 'Cancel' }).click();

  await open('Security check');
  await card.getByRole('radio', { name: /^Cloudflare/ }).click();
  await card.getByRole('textbox', { name: 'Reason' }).fill('Cloudflare works again');
  const save = card.getByRole('button', { name: 'Save', exact: true });
  await expect(card.getByText('It works.')).toBeVisible({ timeout: 20_000 });
  await expect(save).toBeEnabled();
  // Back in the middle of it asks first.
  await page.goBack();
  const ask = page.getByRole('alertdialog', { name: 'Cancel this work?' });
  await ask.getByRole('button', { name: 'Yes' }).click();
  await expect(card).toHaveCount(0);
  if (info.project.name !== 'phone') return;

  await open('Remember me');
  await card.getByRole('button', { name: '15 days', exact: true }).click();
  await card.getByRole('textbox', { name: 'Reason' }).fill('Members asked for it');
  await save.click();
  await expect(card).toHaveCount(0);
  await expect(main.getByText('15 days')).toBeVisible();
  await main.getByRole('button', { name: 'Reset to default' }).click();
  await expect(card.getByText('15 days')).toBeVisible();
  await card.getByRole('textbox', { name: 'Reason' }).fill('As it was before');
  await card.getByRole('button', { name: 'Reset to default' }).click();
  await expect(card).toHaveCount(0);
  await expect(main.getByText('7 days')).toBeVisible();
});
