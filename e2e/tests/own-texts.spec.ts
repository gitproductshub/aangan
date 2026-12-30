import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { loginAsAdmin } from './panel-helpers';

// Phase 10.11 (P1 "Website content control", "Translations edit", "Notification, email, WhatsApp templates").
const main = (page: Page) => page.getByRole('main');
/** The phone and the computer run at the same time on one database: each changes a text of its own, which no other test reads. */
const TEXT = {
  phone: { key: 'site.why.0.1', heading: 'Free listing', was: 'Post your property at no cost.', news: 'REMINDER.NOTE' },
  desktop: { key: 'site.why.2.1', heading: 'Direct contact', was: 'Call or WhatsApp in one tap.', news: 'REMINDER.VISIT' },
};

test('Super Admin writes a line of the website another way: every visitor reads it; then back to our own words', { tag: '@pr' }, async ({ page, browser, baseURL }, info) => {
  test.setTimeout(150_000);
  const { key, heading, was, news } = TEXT[info.project.name === 'phone' ? 'phone' : 'desktop'];
  const wide = (page.viewportSize()?.width ?? 0) >= 1200;
  const next = `Ours ${randomUUID().slice(0, 6)}`;
  await loginAsAdmin(page);
  await page.goto('/app/settings');
  await main(page).getByRole('link', { name: 'Website', exact: true }).click();
  await main(page).getByRole('button', { name: /^Explore/ }).click();
  const line = main(page).getByRole('listitem').filter({ hasText: heading }).getByRole('button');
  const card = page.getByRole('dialog', { name: 'Explore' });
  const under = card.getByRole('textbox', { name: 'Text under it (English)' });
  const visitor = await (await browser.newContext({ baseURL, viewport: page.viewportSize(), locale: 'en-IN' })).newPage();
  const reads = (text: string) =>
    expect(async () => {
      await visitor.goto('/explore');
      await expect(main(visitor).getByText(text, { exact: true })).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 45_000 });
  try {
    await line.click();
    await expect(under).toHaveValue(was);
    await under.fill('x'.repeat(200));
    await expect(card.getByText(/At most \d+ letters fit here/)).toBeVisible();
    await expect(card.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
    await under.fill(next);
    await card.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(line).toContainText(next);
    await expect(line).toContainText('Changed');
    await reads(next);
    // The page of all words finds it and shows what is changed.
    await page.goto('/app/settings/texts');
    await main(page).getByRole('searchbox').fill(next);
    await expect(main(page).getByText(next).first()).toBeVisible();
    await expect(main(page).getByText('Changed', { exact: true }).first()).toBeVisible();
    await page.goto('/app/settings/website');
    await main(page).getByRole('button', { name: /^Explore/ }).click();
    await line.click();
    await card.getByRole('button', { name: "Aangan's own words" }).click();
    await expect(under).toHaveValue(was);
    await card.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(line).toContainText(was);
    await reads(was);
  } finally {
    await page.request.post('/api/v1/admin/texts', { data: { area: 'APP', texts: [{ keys: [key], en: null, hi: null, gu: null }] }, headers: { 'Idempotency-Key': randomUUID() } });
    await visitor.context().close();
  }

  // Notifications, emails, WhatsApp: the same way.
  await page.goto('/app/settings/messages');
  await main(page).getByRole('button', { name: /^Reminders/ }).click();
  await expect(main(page).getByRole('listitem').first()).toBeVisible();
  const changed = await page.request.post('/api/v1/admin/texts', { data: { area: 'NEWS', texts: [{ keys: [`${news}.0`], en: 'A title of ours', hi: null, gu: null }] }, headers: { 'Idempotency-Key': randomUUID() } });
  expect(changed.status()).toBe(204);
  await page.reload();
  await main(page).getByRole('button', { name: /^Reminders/ }).click();
  await expect(main(page).getByText('A title of ours').first()).toBeVisible();
  await page.request.post('/api/v1/admin/texts', { data: { area: 'NEWS', texts: [{ keys: [`${news}.0`], en: null, hi: null, gu: null }] }, headers: { 'Idempotency-Key': randomUUID() } });
  for (const [tab, group, says] of [['Emails', /^Login code/, 'Aangan login code: {code}'], ['WhatsApp', /^Sharing/, 'See this property on Aangan: {w}']] as const) {
    await main(page).getByRole('button', { name: tab, exact: true }).or(main(page).getByRole('radio', { name: tab, exact: true })).click();
    await main(page).getByRole('button', { name: group }).click();
    await expect(main(page).getByText(says)).toBeVisible();
  }
  if (!wide) return;
  // How many of the newest properties stand on Home: only on the computer, it counts for everybody.
  await page.goto('/app/settings/website');
  const newest = main(page).getByRole('region', { name: 'New properties on Home' });
  await expect(newest.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await newest.getByRole('button', { name: '9', exact: true }).or(newest.getByRole('radio', { name: '9', exact: true })).click();
  await expect(newest.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
});
