import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, openLine, randomPhone, seedMember } from './panel-helpers';

// Phase 10.10 (P1 "Reviews moderation", "Badword filter", "Support settings").
const main = (page: Page) => page.getByRole('main');
const key = () => ({ 'Idempotency-Key': randomUUID() });
/** One of the words Aangan came with. */
const BAD = 'casino';

test('a customer writes about a shop; a word that is not allowed is refused; Super Admin reads it, shows it, and takes it back', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const other = async () => (await browser.newContext({ baseURL, viewport: page.viewportSize(), locale: 'en-IN', timezoneId: 'Asia/Kolkata' })).newPage();
  const vendor = await other();
  const owner = await seedMember('VENDOR', 'ACTIVE', undefined, randomPhone(), { name: 'Kalaben Rathod' });
  await loginAs(vendor, owner);
  const { categories } = (await (await vendor.request.get('/api/v1/vendor/shop')).json()) as { categories: { id: string }[] };
  const name = `Read First ${randomPhone().slice(-6)}`;
  const shop = { name, address: null, opensAt: null, closesAt: null, closedDays: [], categoryIds: [categories[0]?.id], areaIds: [] };
  expect((await vendor.request.post('/api/v1/vendor/shop', { data: shop, headers: key() })).ok()).toBe(true);
  const { publicId: shopId } = (await (await vendor.request.get('/api/v1/vendor/shop')).json()) as { publicId: string };
  // The same word in his own shop: refused, and the word stands in the message.
  await vendor.goto('/app/shop');
  await vendor.getByLabel('Name of your shop').fill(`${name} ${BAD}`);
  await vendor.getByRole('button', { name: 'Save shop' }).click();
  await expect(vendor.getByRole('status').filter({ hasText: 'this word is not allowed' })).toContainText(BAD);
  await vendor.context().close();
  await loginAs(page, await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Meera Joshi' }));
  const asked = await page.request.post('/api/v1/enquiries', { data: { shopId, captchaToken: 'XXXX.DUMMY.TOKEN.XXXX' }, headers: key() });
  expect(asked.ok(), await asked.text()).toBe(true);
  const { id } = (await asked.json()) as { id: string };
  await page.goto(`/app/enquiries/${id}`);
  await page.getByRole('button', { name: '5 of 5 stars' }).click();
  const words = page.getByLabel('In your own words');
  await words.fill('Call me on 98250 12345');
  await expect(page.getByText('3 to 300 letters, no number, no email')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save stars' })).toBeDisabled();
  await words.fill(`He is a ${BAD}`);
  await page.getByRole('button', { name: 'Save stars' }).click();
  await expect(page.getByText('this word is not allowed')).toBeVisible();
  await words.fill(`Clean work, ready before Diwali ${shopId.slice(-6)}`);
  await page.getByRole('button', { name: 'Save stars' }).click();
  await expect(page.getByText('Aangan reads your words now.')).toBeVisible();

  const admin = await other();
  await loginAsAdmin(admin);
  await admin.goto('/app/reviews');
  const wide = (admin.viewportSize()?.width ?? 0) >= 1200;
  const decide = async (button: string) => {
    await admin.getByRole('group', { name: 'Records per page' }).or(admin.getByLabel('Records per page')).first().waitFor();
    if (wide) await admin.getByRole('button', { name: `${button}: ${name}` }).click();
    else {
      await openLine(admin, admin.getByRole('listitem').filter({ hasText: name }));
      await admin.getByRole('dialog', { name }).getByRole('button', { name: button, exact: true }).click();
    }
  };
  // Who waits longest comes first: this one stands at the end.
  await admin.goto('/app/reviews');
  const next = main(admin).getByRole('button', { name: 'Next' });
  const there = main(admin).getByText(shopId.slice(-6)).filter({ visible: true }).first();
  for (let i = 0; i < 10 && !(await there.isVisible()) && (await next.isEnabled()); i++) {
    await next.click();
    await admin.waitForTimeout(500);
  }
  await decide('Show it');
  await admin.getByRole('dialog').last().getByRole('button', { name: 'Show it' }).click();
  await expect(admin.getByText('Everybody can read it now')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Your words are shown.')).toBeVisible();

  await main(admin).getByRole('button', { name: /^Shown/ }).click();
  await decide('Do not show');
  await admin.getByRole('dialog').last().getByRole('textbox').fill('It is about another shop');
  await admin.getByRole('dialog').last().getByRole('button', { name: 'Do not show' }).click();
  await expect(admin.getByText('It is not shown')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Your words are not shown: It is about another shop')).toBeVisible();
  await admin.context().close();
});

/** They count for everybody, also for the tests beside this one: the saving is only looked at here (its work is in support-rules.e2e.spec.ts and words-reviews.e2e.spec.ts). */
test('Aangan control: words not allowed and support, each saved with a reason', { tag: '@pr' }, async ({ page }) => {
  await loginAsAdmin(page);
  const sent: unknown[] = [];
  await page.route(/\/admin\/(words|support-rules)$/, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    sent.push(route.request().postDataJSON());
    return route.fulfill({ status: 204 });
  });
  await page.goto('/app/settings');
  await main(page).getByRole('link', { name: 'Words not allowed' }).click();
  await page.getByLabel('New word').fill('Black Money');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: BAD, exact: true }).click();
  const where = page.getByRole('region', { name: 'Where it stands now' });
  await expect(where.getByText(new RegExp(`"${BAD}"`))).toBeVisible();
  await page.getByRole('button', { name: 'Save the list' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('Our lawyer said so');
  await page.getByRole('dialog').getByRole('button', { name: 'Save the list' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(sent[0]).toMatchObject({ words: expect.arrayContaining(['black money', BAD]), reason: 'Our lawyer said so' });

  await page.goto('/app/settings');
  await main(page).getByRole('link', { name: 'Support', exact: true }).click();
  const hours = page.getByRole('region', { name: 'When support is open' });
  await hours.getByLabel('Opens').selectOption('9');
  await hours.getByRole('button', { name: 'Sun' }).click();
  // Not saved: leaving asks first.
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: /^No/ }).click();
  await hours.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Every day');
  await page.getByRole('dialog').getByRole('textbox').fill('We work on Sunday too');
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(sent[1]).toMatchObject({ time: { opens: 9, closes: 19, days: [1, 2, 3, 4, 5, 6, 0] } });
});
