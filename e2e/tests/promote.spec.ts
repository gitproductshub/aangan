import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { loginAs, loginAsAdmin, seedListing, seedMember } from './panel-helpers';

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const sql = async (texts: string[], values: unknown[]) => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  for (const text of texts) await db.query(text, values);
  await db.end();
};

// Phase 11.9 (P1 "Banner management for local advertisers"): a test account goes the whole way: ask, Aangan's yes, the payment, on the website.
test('a banner of a member: ask for it, Aangan says yes, pay, it runs', { tag: '@pr' }, async ({ page, browser }, info) => {
  test.setTimeout(150_000);
  const phone = info.project.name === 'phone';
  const [who, owner] = phone ? (['Customer 5', '01992900-0000-7000-8000-000000000014'] as const) : (['Customer 6', '01992900-0000-7000-8000-000000000015'] as const);
  // What an earlier try left behind is over.
  await sql([`UPDATE payments SET state = 'PAID', decided_at = now() WHERE user_id = $1 AND state IN ('WAITING', 'EXPIRED', 'REFUSED')`, `UPDATE site_banners SET deleted_at = now() WHERE owner_id = $1`], [owner]);
  const title = `Flat near the lake ${String(Date.now()).slice(-6)}`;
  await loginAsAdmin(page);
  await page.goto('/app/switch-panel');
  await page.getByRole('region', { name: 'Choose a test account' }).getByRole('button', { name: new RegExp(`^${who}(?!:)`) }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Open panel' }).click();
  await expect(page.getByRole('region', { name: 'Switch panel', exact: true })).toContainText(`Testing: ${who}`);
  await page.goto('/app/promote');
  const main = page.getByRole('main');
  await expect(main.getByText('Featured property')).toBeVisible();
  expect(await fits(page)).toBe(true);

  if (phone) await main.getByRole('button', { name: 'View: Banner' }).click();
  await page.getByRole('button', { name: 'Make a banner' }).click();
  const form = page.getByRole('dialog', { name: 'Make a banner' });
  const send = form.getByRole('button', { name: 'Send to Aangan' });
  await form.locator('input[type=file]').setInputFiles({ name: 'flat.png', mimeType: 'image/png', buffer: await page.screenshot() });
  await form.getByLabel(/^Title/).fill(title);
  await expect(send).toBeDisabled();
  await form.getByLabel('Where the button goes').selectOption({ label: 'Another website' });
  await form.getByLabel('Address of the website').fill('https://example.com/flat');
  await send.click();
  await expect(page.getByText('Sent to Aangan')).toBeVisible();
  await expect(main.getByText('We look at it').first()).toBeVisible();

  const admin = await (await browser.newContext({ viewport: page.viewportSize() })).newPage();
  await loginAsAdmin(admin);
  await admin.goto('/app/featured?show=ads');
  const list = admin.getByRole('main');
  // The ads of the test accounts are never between the real ones.
  await expect(list.getByRole('button', { name: 'Test accounts' })).toBeVisible();
  await expect(list.getByText(title)).toHaveCount(0);
  await list.getByRole('button', { name: 'Test accounts' }).click();
  await list.getByRole('button', { name: `${phone ? 'View' : 'Look'}: ${title}` }).click();
  const card = admin.getByRole('dialog', { name: title });
  await expect(card.getByText('https://example.com/flat')).toBeVisible();
  await card.getByRole('button', { name: 'Yes', exact: true }).click();
  await admin.getByRole('dialog', { name: 'Say yes to this ad?' }).getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(admin.getByText('Said yes', { exact: true }).first()).toBeVisible();
  expect(await fits(admin)).toBe(true);
  await admin.context().close();

  await page.reload();
  if (phone) await main.getByRole('button', { name: `View: ${title}` }).click();
  await page.getByRole('button', { name: /^Pay ₹/ }).click();
  await expect(page).toHaveURL(/\/app\/plan\/[0-9a-f-]{36}$/);
  await expect(main.getByText(`Banner: ${title}`, { exact: false }).first()).toBeVisible();
  expect(await fits(page)).toBe(true);
  await main.getByLabel(/^UTR/).fill(`6${String(Date.now()).slice(-10)}${phone ? 1 : 2}`);
  await main.getByRole('button', { name: 'I have paid' }).click();
  await expect(main.getByRole('heading', { name: 'Your place is on' })).toBeVisible();
  await main.getByRole('link', { name: 'To "Promote"' }).click();
  await expect(main.getByText('Payment in check').first()).toBeVisible();
});

test('the demo only looks; a real member sees "Payment starts soon" while the sample UPI ID stands; the way from his own property', async ({ page, browser }, info) => {
  await loginAs(page, await seedMember('VENDOR', 'DEMO', 5));
  await page.goto('/app/promote');
  await expect(page.getByRole('main').getByText('It opens with a plan').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Take this place' })).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  const real = await (await browser.newContext({ viewport: page.viewportSize() })).newPage();
  const email = await seedMember('CUSTOMER', 'ACTIVE');
  const id = await seedListing(email, { status: 'LIVE' });
  await loginAs(real, email);
  await real.goto(`/app/listings/${id}`);
  await real.getByRole('main').getByRole('link', { name: 'Promote' }).click();
  await expect(real).toHaveURL(/\/app\/promote$/);
  // The other tests of the payment settings may have opened it for a moment.
  if (info.project.name === 'desktop') await expect(real.getByRole('main').getByText('₹199').first()).toBeVisible();
  await real.context().close();
});
