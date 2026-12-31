import { expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, seedMember } from './panel-helpers';

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const NAMED = { en: 'Normal', hi: 'Normal', gu: 'Normal' };
const ID = '01992900-0000-7000-8000-0000000000aa';
/** Stands for the page of the company: no test ever leaves the machine. */
const PAGE = 'https://company.example/pay';

// Phase 11.6 (V5-17). The answers of the server are put in here: a company can only be reached with an account there. What the server does with it: company-pay.e2e.spec.ts.
test('through Razorpay: the Rs 1 test of Super Admin, and a member who pays on its page and comes back', { tag: '@pr' }, async ({ page, baseURL }) => {
  test.setTimeout(90_000);
  await loginAsAdmin(page);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await page.route('https://company.example/**', (r) => r.fulfill({ contentType: 'text/html', body: '<h1>Razorpay</h1>' }));
  const upi = { id: 'aangan.junagadh@okaxis', name: 'Aangan' };
  const settings = (tested: boolean) => ({ method: { provider: 'UPI', mode: 'LIVE' }, upi, sample: true, keys: [{ provider: 'RAZORPAY', mode: 'LIVE', hint: 'rzp_live_8••••Qa', savedAt: '2026-12-30T10:00:00.000Z', tested }], defaults: { method: { provider: 'UPI', mode: 'LIVE' }, upi }, example: { name: NAMED, price: 499, days: 30 } });
  await give('/admin/payment', settings(false));
  await give('/admin/payment/test', { url: PAGE });
  await give('/admin/payment/tested', { tested: true });
  await page.goto('/app/settings/payment');
  const main = page.getByRole('main');
  await main.getByRole('radio', { name: /^Payment company/ }).click();
  await main.getByRole('button', { name: 'Live', exact: true }).click();
  await expect(main.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await expect(main.getByText(`${baseURL}/api/v1/payment-messages/razorpay`)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await main.getByRole('button', { name: '₹1 test payment' }).click();
  await page.getByRole('dialog', { name: 'Pay ₹1 as a test?' }).getByRole('button', { name: 'Go to the payment' }).click();
  await expect(page).toHaveURL(PAGE);
  await give('/admin/payment', settings(true));
  await page.goto('/app/settings/payment?tested=RAZORPAY.LIVE');
  await expect(page.getByText('₹1 test went through')).toBeVisible();
  await expect(main.getByRole('button', { name: 'Live', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();

  await page.context().clearCookies();
  await loginAs(page, await seedMember('BROKER', 'ACTIVE', undefined, undefined, { name: 'Kiran Mehta' }));
  const bill = { id: ID, number: 'INV-1024', state: 'NEW', provider: 'RAZORPAY', tier: 'NORMAL', name: NAMED, days: 30, paise: 59_900, at: '2026-12-31T04:00:00.000Z', transactionId: null, sentAt: null, until: null, photo: false, reason: null, starts: null, runs: false, trusted: true, pay: { company: 'RAZORPAY', started: false } };
  await give(`/my-bills/${ID}`, bill);
  await give(`/my-bills/${ID}/page`, { url: PAGE });
  await page.route(`**/api/v1/my-bills/${ID}/look`, (r) => r.fulfill({ status: 204 }));
  await page.goto(`/app/plan/${ID}`);
  await expect(main.getByText('Aangan never sees your card or UPI details.')).toBeVisible();
  await expect(main.locator('input')).toHaveCount(0);
  await main.getByRole('button', { name: 'Pay ₹599' }).click();
  await expect(page).toHaveURL(PAGE);
  await give(`/my-bills/${ID}`, { ...bill, pay: { company: 'RAZORPAY', started: true } });
  await page.goto(`/app/plan/${ID}?back=1`);
  await expect(main.getByRole('status')).toContainText('We ask Razorpay about your payment.');
  await expect(main.getByRole('button', { name: 'Go on with the payment' })).toBeEnabled();
  expect(await fits(page)).toBe(true);
  await give(`/my-bills/${ID}`, { ...bill, state: 'PAID', transactionId: 'pay_example1', runs: true, pay: null });
  await expect(main.getByRole('heading', { name: 'Payment received' })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('pay_example1')).toBeVisible();
  expect(await fits(page)).toBe(true);
});
