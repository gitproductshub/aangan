import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { loginAsAdmin } from './panel-helpers';

// Phase 10.12 (P1 Master Control "Branding: naam, tagline, logo ... Preview aur Publish button, rollback").
const main = (page: Page) => page.getByRole('main');

/** The other tests read "Aangan" in our colour at the same time on the same database: only the computer publishes, and only an email address. */
test('Super Admin sees a new look in the preview first; published, everybody has it, and one tap brings the old one back', { tag: '@pr' }, async ({ page, browser, baseURL }, info) => {
  test.setTimeout(150_000);
  await loginAsAdmin(page);
  await page.goto('/app/settings');
  await main(page).getByRole('link', { name: 'Branding', exact: true }).click();
  const preview = main(page).getByRole('region', { name: 'Preview' });
  const publish = main(page).getByRole('region', { name: 'Publish' });
  const line = (name: string) => main(page).getByRole('listitem').getByRole('button', { name: new RegExp(`^${name}`) });
  await expect(publish.getByRole('button', { name: 'Publish' })).toBeDisabled();

  // The name in three languages.
  await line('Name').click();
  const card = page.getByRole('dialog');
  const phone = info.project.name === 'phone';
  for (const [label, name] of [['English', 'Griha'], ['हिंदी', 'गृह'], ['ગુજરાતી', 'ગૃહ']] as const) {
    if (phone) await card.getByRole('button', { name: label, exact: true }).click();
    await card.getByRole('textbox', { name: `Name (${label})` }).fill(name);
  }
  await card.getByRole('button', { name: 'Show in the preview' }).click();
  await expect(preview.getByText('Griha').first()).toBeVisible();
  await expect(preview.getByText(/^Griha: homes/)).toBeVisible();
  // A colour nobody can see is not taken.
  await line('Colour').click();
  await card.getByRole('textbox', { name: 'Another colour' }).fill('#ffffcc');
  await expect(card.getByText('Too light, nobody can see it')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Show in the preview' })).toBeDisabled();
  await card.getByRole('button', { name: 'Violet' }).click();
  await card.getByRole('button', { name: 'Show in the preview' }).click();
  await expect(publish.getByText('Only in the preview: 2')).toBeVisible();
  // Nobody else sees any of it, and leaving asks first.
  expect(await (await page.request.get('/api/v1/site/brand')).json()).toMatchObject({ name: null, color: null });
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await expect(page.getByRole('alertdialog').or(page.getByRole('dialog'))).toBeVisible();
  await page.getByRole('button', { name: /^No/ }).click();
  await expect(publish.getByText('Only in the preview: 2')).toBeVisible();
  await publish.getByRole('button', { name: 'Throw away' }).click();
  await card.getByRole('button', { name: 'Throw away' }).click();
  await expect(publish.getByText('Everything is published')).toBeVisible();
  await expect(preview.getByText('Griha')).toHaveCount(0);
  if (phone) return;

  const email = `help-${randomUUID().slice(0, 6)}@example.com`;
  const reason = `Our help address ${email.slice(5, 11)}`;
  const visitor = await (await browser.newContext({ baseURL, viewport: page.viewportSize(), locale: 'en-IN' })).newPage();
  const seen = (there: boolean) =>
    expect(async () => {
      await visitor.goto('/');
      await expect(visitor.getByRole('contentinfo').getByRole('link', { name: email })).toHaveCount(there ? 1 : 0, { timeout: 2000 });
    }).toPass({ timeout: 45_000 });
  try {
    await line('Support email').click();
    await card.getByRole('textbox', { name: 'Support email' }).fill(email);
    await card.getByRole('button', { name: 'Show in the preview' }).click();
    await publish.getByRole('button', { name: 'Publish' }).click();
    await card.getByRole('textbox', { name: /Reason|Why/ }).fill(reason);
    await card.getByRole('button', { name: 'Publish' }).click();
    await expect(page.getByText('Published', { exact: true })).toBeVisible();
    await expect(main(page).getByRole('row').filter({ hasText: reason })).toContainText('Now');
    await seen(true);
    // Back to how Aangan came.
    await publish.getByRole('button', { name: 'Reset to default' }).click();
    await card.getByRole('textbox', { name: /Reason|Why/ }).fill('Back again for the test');
    await card.getByRole('button', { name: 'Reset to default' }).click();
    const old = main(page).getByRole('row').filter({ hasText: reason });
    await expect(old).toContainText('Earlier');
    await expect(old.getByRole('button', { name: /^Use this again/ })).toBeVisible();
    await seen(false);
  } finally {
    const { brand } = await (await page.request.get('/api/v1/admin/brand')).json();
    if (brand.email) await page.request.post('/api/v1/admin/brand', { data: { brand: { ...brand, email: null }, reason: 'Cleaned by the test' }, headers: { 'Idempotency-Key': randomUUID() } });
    await visitor.context().close();
  }
});
