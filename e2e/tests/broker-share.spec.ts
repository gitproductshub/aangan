import { randomUUID } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { codeFor, loginAs, logOut, randomPhone, seedListing, seedMember, skipResendWait } from './panel-helpers';

// Phase 5.6 (P4 Network, V3-8 to V3-10, V4-2 to V4-6): a broker gives a property to another broker, for a part of the commission.
const main = (page: Page) => page.getByRole('main');
const part = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const broker = async (browser: Browser, like: Page, name: string) => {
  const page = await (await browser.newContext({ viewport: like.viewportSize(), locale: 'en-IN', timezoneId: 'Asia/Kolkata' })).newPage();
  const phone = randomPhone();
  const email = await seedMember('BROKER', 'ACTIVE', undefined, phone, { name });
  await loginAs(page, email);
  return { page, email, phone };
};
const tickBoth = async (page: Page) => {
  const card = page.getByRole('dialog');
  await expect(card.getByText('From Aangan')).toBeVisible();
  for (const box of await card.getByRole('checkbox').all()) await box.click();
};

test('to another broker by his ID: terms, link, yes; the property without its owner; deal and commission; ended', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(150_000);
  const tail = randomUUID().slice(0, 6);
  const giver = await broker(browser, page, `Giver ${tail}`);
  const taker = await broker(browser, page, `Taker ${tail}`);
  const id = await seedListing(giver.email, { status: 'LIVE' });

  // His ID stands on "My profile" once he saved it.
  const saved = await taker.page.request.post('/api/v1/broker/profile', { headers: { 'Idempotency-Key': randomUUID() }, data: { office: 'Taker Homes', years: 4, address: null, areaIds: [] } });
  expect(saved.ok()).toBe(true);
  await taker.page.goto('/app/profile');
  const code = (await main(taker.page).getByText(/^\d{3} \d{3}$/).textContent()) ?? '';
  await expect(main(taker.page).getByRole('button', { name: 'Copy ID' })).toBeVisible();

  await giver.page.goto(`/app/listings/${id}`);
  await main(giver.page).getByRole('link', { name: 'Give to a broker' }).click();
  await giver.page.waitForURL(`**/app/with-broker/${id}`);
  await main(giver.page).getByLabel('Name or broker ID').fill(code);
  await expect(main(giver.page).getByText(`ID ${code}`)).toBeVisible();
  await main(giver.page).getByRole('button', { name: `Choose: Taker ${tail}` }).click();
  await expect(main(giver.page).getByText('Who may sell it?')).toHaveCount(0);
  await main(giver.page).getByRole('button', { name: '40%' }).click();
  await main(giver.page).getByRole('button', { name: 'See it once more' }).click();
  await tickBoth(giver.page);
  await giver.page.getByRole('button', { name: 'Send agreement' }).click();
  await giver.page.waitForURL('**/app/agreements/*');
  const link = decodeURIComponent((await main(giver.page).getByRole('link', { name: 'Send on WhatsApp' }).getAttribute('href')) ?? '');
  expect(link).toContain('I sent you agreement AG-');
  expect(link).not.toMatch(/Zanzarda|Flat|Giver/);
  const url = giver.page.url();
  expect(link.endsWith(new URL(url).pathname)).toBe(true);

  // The link from WhatsApp, not logged in: the login first, then the agreement.
  await taker.page.goto('/app');
  await logOut(taker.page);
  await taker.page.goto(url);
  await taker.page.waitForURL('**/login*');
  await skipResendWait(taker.email);
  await taker.page.getByLabel('Email').fill(taker.email);
  await taker.page.getByRole('button', { name: 'Send OTP' }).click();
  await taker.page.getByLabel('Enter the 6-digit code').fill(await codeFor(taker.email, 2));
  await taker.page.waitForURL(url);
  await expect(main(taker.page).getByRole('heading', { name: `Giver ${tail} gives you this property to sell` })).toBeVisible();
  await expect(main(taker.page).getByText('40% of the commission').first()).toBeVisible();
  expect(await taker.page.content()).not.toContain(giver.phone);
  await main(taker.page).getByRole('button', { name: 'Accept' }).click();
  await tickBoth(taker.page);
  await taker.page.getByRole('button', { name: 'Yes, I accept' }).click();
  await expect(main(taker.page).getByRole('heading', { name: 'The agreement is active' })).toBeVisible();
  await expect(main(taker.page).locator(`a[href="tel:+91${giver.phone}"]`).first()).toBeVisible();
  // The property as every buyer sees it: no full address.
  await expect(main(taker.page).getByRole('heading', { name: 'Details', exact: true })).toBeVisible();
  await expect(main(taker.page).getByText('Full address')).toHaveCount(0);

  // It stands under "Given to me", and beside the name at the property of the other one.
  await taker.page.goto('/app');
  await main(taker.page).getByRole('link', { name: /^Given to me/ }).click();
  await expect(main(taker.page).getByText(`Giver ${tail}`)).toBeVisible();
  await expect(main(taker.page).getByRole('link', { name: /Zanzarda Road/ })).toHaveAttribute('href', new URL(url).pathname);
  await giver.page.goto(`/app/listings/${id}`);
  await expect(main(giver.page).getByRole('link', { name: new RegExp(`Taker ${tail}.*Active`) })).toBeVisible();
  await main(giver.page).getByRole('link', { name: 'Give to one more broker' }).click();
  await main(giver.page).getByLabel('Name or broker ID').fill(`Taker ${tail}`);
  await expect(main(giver.page).getByRole('button', { name: `Asked: Taker ${tail}` })).toBeDisabled();

  // Each side writes it down once.
  await taker.page.goto(url);
  const deal = part(taker.page, 'Deal and commission');
  for (const what of ['Deal is done', 'Commission is settled']) {
    await deal.getByRole('button', { name: what }).click();
    await taker.page.getByRole('dialog').getByRole('button', { name: what }).click();
    await expect(taker.page.getByRole('dialog')).toHaveCount(0);
  }
  await expect(deal.getByRole('button')).toHaveCount(0);
  await expect(deal.getByText('Not yet')).toHaveCount(2);

  // Ended: the property is closed at once, the record stays.
  await giver.page.goto(url);
  await main(giver.page).getByRole('button', { name: 'End it' }).click();
  await giver.page.getByLabel('Reason').fill('It is sold to somebody else');
  await giver.page.getByRole('dialog').getByRole('button', { name: 'End it' }).click();
  await expect(main(giver.page).getByRole('heading', { name: 'This agreement is over' })).toBeVisible();
  await taker.page.reload();
  await expect(main(taker.page).getByText('It is sold to somebody else')).toBeVisible();
  await expect(main(taker.page).locator(`a[href="tel:+91${giver.phone}"]`)).toHaveCount(0);
  await taker.page.goto('/app/given');
  await expect(main(taker.page).getByText('Nothing given to you yet')).toBeVisible();
});

test('a broker of no side finds nothing at the link', async ({ page, browser }) => {
  const other = await broker(browser, page, 'Third Realty');
  await other.page.goto(`/app/agreements/${randomUUID()}`);
  await expect(main(other.page).getByText('This agreement is not there')).toBeVisible();
});
