import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { loginAs, loginAsAdmin, seedMember } from './panel-helpers';

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const sql = async (text: string, values: unknown[]) => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(text, values);
  await db.end();
};

// Phase 11.4 (V5-17/18): a test account goes the whole way with the sample UPI ID; a real member cannot pay before Super Admin put in his own.
test('a plan: choose it, the bill with its QR code, the number of the payment, 24 hours on at once', { tag: '@pr' }, async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  // Each size its own test account: both run at the same time. What an earlier try left behind is over.
  const [who, owner, name] = info.project.name === 'phone' ? (['Broker 4', '01992900-0000-7000-8000-000000000023', 'Normal'] as const) : (['Builder 3', '01992900-0000-7000-8000-000000000033', 'Normal'] as const);
  await sql(`UPDATE payments SET state = 'PAID', decided_at = now() WHERE user_id = $1 AND state IN ('WAITING', 'EXPIRED', 'REFUSED')`, [owner]);
  await sql(`UPDATE subscriptions SET state = 'OFF' WHERE user_id = $1 AND state <> 'OFF'`, [owner]);
  await loginAsAdmin(page);
  await page.goto('/app/switch-panel');
  await page.getByRole('region', { name: 'Choose a test account' }).getByRole('button', { name: new RegExp(`^${who}(?!:)`) }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Open panel' }).click();
  await expect(page.getByRole('region', { name: 'Switch panel', exact: true })).toContainText(`Testing: ${who}`);
  await page.goto('/app/plan');
  const main = page.getByRole('main');
  if (info.project.name === 'phone') await main.getByRole('button', { name, exact: true }).click();
  await main.getByRole('button', { name: `Choose plan: ${name}` }).click();
  await expect(page).toHaveURL(/\/app\/plan\/[0-9a-f-]{36}$/);
  await expect(main.getByText('₹599')).toBeVisible();
  await expect(main.getByText(/^TEST-\d+$/)).toBeVisible();
  await expect(main.getByRole('img', { name: 'QR code for the payment' })).toBeVisible();
  expect(await fits(page)).toBe(true);
  // The button that opens a UPI app is only on a phone.
  await expect(main.getByRole('link', { name: 'Pay with a UPI app' })).toHaveCount(info.project.name === 'phone' ? 1 : 0);

  const number = main.getByLabel(/^UTR/);
  const send = main.getByRole('button', { name: 'I have paid' });
  await number.fill('4123');
  await number.blur();
  await expect(main.getByText('It has 12 digits. Look once more.')).toBeVisible();
  await expect(send).toBeDisabled();
  // Half typed: Back asks first.
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  const ask = page.getByRole('alertdialog', { name: 'Cancel this work?' });
  await ask.getByRole('button', { name: /^No/ }).click();
  await expect(ask).toHaveCount(0);
  await expect(number).toHaveValue('4123');
  const utr = `4${String(Date.now()).slice(-10)}${info.project.name === 'phone' ? 1 : 2}`;
  await number.fill(utr);
  await send.click();
  await expect(main.getByRole('heading', { name: `${name} is on` })).toBeVisible();
  await expect(main.getByText(utr)).toBeVisible();
  await main.getByRole('link', { name: 'To my plan' }).click();
  await expect(main.getByText('We are checking your payment')).toBeVisible();
  await expect(main.getByRole('button', { name: /^(Choose|Renew) plan/ })).toHaveCount(0);
  expect(await fits(page)).toBe(true);

  const real = await browser.newPage();
  await loginAs(real, await seedMember('CUSTOMER', 'ACTIVE', undefined, undefined, { name: 'Asha Vyas' }));
  await real.goto('/app/plan');
  await expect(real.getByRole('main').getByText('Choose a plan')).toBeVisible();
  // The other test of the payment settings may have opened it for a moment.
  if (info.project.name === 'desktop') await expect(real.getByRole('main').getByText('₹499')).toBeVisible();
  expect(await fits(real)).toBe(true);
  await real.close();
});
