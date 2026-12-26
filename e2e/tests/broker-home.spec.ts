import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { loginAs, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 5.9 (locked Home of a broker, P4 "Reports", "Plan aur billing"): his dashboard with real numbers, his year, his plan.
const main = (page: Page) => page.getByRole('main');
const part = (page: Page, name: string | RegExp) => page.getByRole('region', { name });
const write = async (page: Page, path: string, data: object) => {
  const res = await page.request.post(`/api/v1/${path}`, { data, headers: { 'Idempotency-Key': randomUUID() } });
  expect(res.ok(), path).toBe(true);
  return res.status() === 204 ? {} : await res.json();
};
const indiaDay = (days = 0) => new Date(Date.now() + 5.5 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);

test('dashboard: the commission that came, the four times, call and share, his top property; then his year', { tag: '@pr' }, async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  const phone = info.project.name === 'phone';
  const mail = await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name: 'Kiran Vyas' });
  const flat = await seedListing(mail, { status: 'LIVE' });
  await loginAs(page, mail);

  // A new broker: nothing earned, nothing invented.
  await expect(part(page, /earnings$/)).toContainText('No earnings yet');
  await expect(page.getByText('Your dashboard is ready')).toHaveCount(0);
  const number = randomPhone();
  await write(page, 'broker/customers', { name: 'Savita Vaghasiya', phone: number, purpose: 'SELL', typeId: null, areaText: null, bhk: null, max: null });
  const { id } = await write(page, 'broker/deals', { kind: 'BUY', name: 'Zaver Malaviya', listingId: flat, place: null, amount: 4_500_000, customerId: null, feeKind: 'PERCENT', fee: 1, note: null });
  await write(page, `broker/deals/${id}/stage`, { stage: 'DONE', amount: 4_500_000, feeKind: 'PERCENT', fee: 1 });
  await write(page, `broker/deals/${id}/payments`, { amount: 20_000, day: indiaDay() });

  // Somebody asks about his flat.
  const buyer = await (await browser.newContext({ viewport: page.viewportSize(), locale: 'en-IN', timezoneId: 'Asia/Kolkata' })).newPage();
  await loginAs(buyer, await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Meena Shah' }));
  await write(buyer, 'enquiries', { listingId: flat, captchaToken: 'XXXX.DUMMY.TOKEN.XXXX' });
  await buyer.context().close();

  await page.reload();
  await part(page, /earnings$/).getByRole('button', { name: 'Today' }).click();
  const today = part(page, 'Today’s earnings');
  await expect(today).toContainText('₹20,000');
  if (!phone) {
    await expect(today).toContainText('Closed deals ₹45,000');
    await expect(today).toContainText('44%');
  }
  await today.getByRole('button', { name: phone ? 'Year' : 'This year', exact: true }).click();
  const year = part(page, /^Earnings in /);
  await expect(year.getByRole('button', { name: 'Next year' })).toBeDisabled();
  await year.getByRole('button', { name: /^Choose year/ }).click();
  await expect(year.getByRole('option')).toHaveCount(1);
  await year.getByRole('button', { name: 'Back to this year and this month' }).click();

  await expect(part(page, 'Recent enquiries').getByRole('link', { name: /Meena Shah/ })).toContainText('New');
  await expect(part(page, 'My top listing')).toContainText('1 enquiries');
  await main(page).getByRole('button', { name: 'Call', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('link', { name: /Savita/ })).toHaveAttribute('href', `tel:+91${number}`);
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await main(page).getByRole('button', { name: 'Share', exact: true }).click();
  // What goes to WhatsApp is only what the website shows.
  const share = page.getByRole('dialog').getByRole('link', { name: /Zanzarda/ });
  await expect(share).toHaveAttribute('href', /wa\.me\/\?text=.*property%2F/);
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

  await main(page).getByRole('link', { name: /^Reports/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Reports' })).toBeVisible();
  await expect(main(page).getByText('₹20,000').first()).toBeVisible();
  await expect(main(page)).toContainText('₹45,000');
  await expect(main(page).getByRole('button', { name: 'Year after' })).toBeDisabled();
  await expect(part(page, 'Most asked properties').getByRole('link')).toHaveAttribute('href', `/app/enquiries?property=${flat}`);

  // Only his: another broker starts with nothing.
  const other = await (await browser.newContext({ viewport: page.viewportSize() })).newPage();
  await loginAs(other, await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name: 'Hiren Joshi' }));
  await other.goto('/app/reports');
  await expect(other.getByText('Nothing in this year yet')).toBeVisible();
  await other.context().close();
});

test('plan: the free days that are left, what is open, no bill yet; reports are only for a broker', async ({ page, browser }) => {
  await loginAs(page, await seedMember('BROKER', 'DEMO', 4, randomPhone()));
  await main(page).getByRole('link', { name: /^Plan and bills/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Plan and bills' })).toBeVisible();
  await expect(main(page)).toContainText('4 days left');
  await expect(main(page)).toContainText('Broker Network: only a glimpse');
  await expect(main(page)).toContainText('No bill yet');
  const buyer = await (await browser.newContext({ viewport: page.viewportSize() })).newPage();
  await loginAs(buyer, await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone()));
  await buyer.goto('/app/reports');
  await expect(buyer).toHaveURL(/\/app$/);
  await buyer.context().close();
});
