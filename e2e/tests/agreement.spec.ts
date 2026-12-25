import { randomUUID } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 3.9 (V4 1-6, V3-5, V4-8, P5 Extra): agreements, "Sell with a broker", "Add a property for me".

const main = (page: Page) => page.getByRole('main');
const person = async (browser: Browser, like: Page, role: string, name: string) => {
  const page = await (await browser.newContext({ viewport: like.viewportSize(), locale: 'en-IN', timezoneId: 'Asia/Kolkata' })).newPage();
  const phone = randomPhone();
  const email = await seedMember(role, 'ACTIVE', undefined, phone, { name });
  await loginAs(page, email);
  if (role === 'CUSTOMER') await page.request.post('/api/v1/customer/answers', { data: { kinds: ['SELLER'], city: 'Junagadh', mode: 'SELL' }, headers: { 'Idempotency-Key': randomUUID() } });
  return { page, email, phone };
};
const tickBoth = async (page: Page) => {
  const card = page.getByRole('dialog');
  await expect(card.getByText('From Aangan')).toBeVisible();
  for (const box of await card.getByRole('checkbox').all()) await box.click();
};

test('sell with a broker: choose, terms, other terms back, yes; only then the number; a buyer asks the broker; ended', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(120_000);
  const firm = `Bharat ${randomUUID().slice(0, 6)}`;
  const broker = await person(browser, page, 'BROKER', firm);
  const owner = await person(browser, page, 'CUSTOMER', 'Meena Shah');
  const id = await seedListing(owner.email, { status: 'LIVE' });

  await owner.page.goto('/app');
  await main(owner.page).getByRole('link', { name: /broker/i }).first().click();
  await owner.page.waitForURL('**/app/with-broker');
  await main(owner.page).getByRole('link', { name: /3 BHK Flat/ }).click();
  await main(owner.page).getByLabel('Search by name').fill(firm);
  await main(owner.page).getByRole('button', { name: `Choose: ${firm}` }).click();
  await main(owner.page).getByRole('button', { name: '1.5%' }).click();
  await main(owner.page).getByRole('button', { name: 'See it once more' }).click();
  await expect(owner.page.getByRole('button', { name: 'Send agreement' })).toBeDisabled();
  await tickBoth(owner.page);
  await owner.page.getByRole('button', { name: 'Send agreement' }).click();
  await owner.page.waitForURL('**/app/agreements/*');
  await expect(main(owner.page).getByRole('heading', { name: `Waiting for ${firm}` })).toBeVisible();

  // The broker sees the property and the terms, never the number or the address.
  await broker.page.goto('/app');
  await main(broker.page).getByRole('link', { name: /My agreements/ }).click();
  await main(broker.page).getByRole('link', { name: /Zanzarda Road/ }).first().click();
  await expect(main(broker.page).getByRole('heading', { name: 'Meena Shah would like you to sell this property' })).toBeVisible();
  expect(await broker.page.content()).not.toContain(owner.phone);
  await main(broker.page).getByRole('button', { name: 'Ask for a change' }).click();
  await broker.page.getByRole('dialog').getByRole('button', { name: '2%' }).click();
  await broker.page.getByRole('button', { name: 'See it once more' }).click();
  await tickBoth(broker.page);
  await broker.page.getByRole('button', { name: 'Send agreement' }).click();
  await expect(main(broker.page).getByRole('heading', { name: 'Waiting for Meena Shah' })).toBeVisible();

  await owner.page.reload();
  await main(owner.page).getByRole('button', { name: 'Accept' }).click();
  await tickBoth(owner.page);
  await owner.page.getByRole('button', { name: 'Yes, I accept' }).click();
  await expect(main(owner.page).getByRole('heading', { name: 'The agreement is active' })).toBeVisible();
  await expect(main(owner.page).locator(`a[href="tel:+91${broker.phone}"]`).first()).toBeVisible();
  await broker.page.reload();
  await expect(main(broker.page).locator(`a[href="tel:+91${owner.phone}"]`).first()).toBeVisible();

  // A buyer asks: the broker is asked, not the owner.
  const buyer = await person(browser, page, 'CUSTOMER', 'Kiran Vyas');
  await buyer.page.goto(`/app/find/${id}`);
  await main(buyer.page).getByRole('button', { name: 'Call' }).click();
  await expect(buyer.page.getByRole('button', { name: 'Show the number' })).toBeEnabled({ timeout: 20_000 });
  await buyer.page.getByRole('button', { name: 'Show the number' }).click();
  await expect(main(buyer.page).getByText(firm)).toBeVisible();
  await broker.page.goto('/app');
  await main(broker.page).getByRole('link', { name: /Enquiries/ }).click();
  await main(broker.page).getByRole('link', { name: /Kiran Vyas/ }).first().click();
  await expect(main(broker.page).locator(`a[href="tel:+91${buyer.phone}"]`).first()).toBeVisible();

  // Super Admin has the record; the owner ends it and the number is gone.
  await loginAsAdmin(page);
  await page.goto(`/app/listings/${id}`);
  await expect(main(page).getByText(`Meena Shah and ${firm}`)).toBeVisible();
  // Everything in full, also the email of the owner.
  await expect(main(page).getByText(owner.email)).toBeVisible();
  await main(owner.page).getByRole('button', { name: 'End it' }).click();
  await owner.page.getByRole('dialog').getByLabel('Reason').fill('Sold it myself');
  await owner.page.getByRole('dialog').getByRole('button', { name: 'End it' }).click();
  await expect(main(owner.page).getByRole('heading', { name: 'This agreement is over' })).toBeVisible();
  await expect(main(owner.page).locator(`a[href="tel:+91${broker.phone}"]`)).toHaveCount(0);
  for (const who of [broker, owner, buyer]) await who.page.context().close();
});

test('add a property for me: the link, the helper writes it, the owner says yes and it is his', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const owner = await person(browser, page, 'CUSTOMER', 'Meena Shah');
  await owner.page.goto('/app');
  await main(owner.page).getByRole('link', { name: /Somebody adds it for me/ }).click();
  await main(owner.page).getByRole('button', { name: 'Make a link' }).click();
  const link = new URL(await main(owner.page).getByText(/\/app\/add-for\//).innerText());

  // Not logged in: login first, then the same link again.
  const email = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Kiran Vyas' });
  await page.goto(link.pathname);
  await expect(page).toHaveURL(/\/login/);
  await loginAs(page, email);
  await expect(main(page).getByRole('heading', { name: 'Add a property for Meena Shah' })).toBeVisible({ timeout: 15_000 });
  await main(page).getByRole('button', { name: /^Plot/ }).first().click();
  await page.waitForURL('**/app/listings/*/edit');
  const id = page.url().split('/').at(-2) as string;
  const saved = await page.request.post(`/api/v1/my-listings/${id}/save`, { data: { cityId: '01992000-0000-7000-8000-000000000301', areaText: 'Bilkha Road', size: 1500, unit: 'SQFT', price: 2_100_000 }, headers: { 'Idempotency-Key': randomUUID() } });
  expect(saved.ok()).toBe(true);
  await page.goto(`/app/listings/${id}`);
  await main(page).getByRole('button', { name: 'Send to Meena Shah' }).click();
  await tickBoth(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Send', exact: true }).click();
  await expect(main(page).getByRole('heading', { name: 'Waiting for Meena Shah' })).toBeVisible();

  await owner.page.reload();
  await main(owner.page).getByRole('link', { name: 'Read and answer' }).click();
  await expect(main(owner.page).getByRole('heading', { name: 'Kiran Vyas wrote this property for you' })).toBeVisible();
  await main(owner.page).getByRole('button', { name: 'Accept' }).click();
  await tickBoth(owner.page);
  await owner.page.getByRole('button', { name: 'Yes, it is right' }).click();
  await owner.page.waitForURL('**/app/listings/*');
  await expect(main(owner.page).getByText(/Bilkha Road/).first()).toBeVisible();
  await owner.page.context().close();
});

test('Super Admin keeps the record of a deleted property: found by its number, both people in full', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(90_000);
  const firm = `Record ${randomUUID().slice(0, 6)}`;
  const broker = await person(browser, page, 'BROKER', firm);
  const owner = await person(browser, page, 'CUSTOMER', 'Meena Shah');
  const listingId = await seedListing(owner.email, { status: 'LIVE' });
  const write = (path: string, data: object) => owner.page.request.post(`/api/v1/${path}`, { data, headers: { 'Idempotency-Key': randomUUID() } });
  const brokers = await (await owner.page.request.get(`/api/v1/brokers?listingId=${listingId}&q=${encodeURIComponent(firm)}`)).json();
  const sent = await write('agreements', { listingId, pick: brokers.items[0].pick, terms: { feeKind: 'PERCENT', fee: 2, days: 60, exclusive: false, words: null }, ticks: { terms: 3, money: 2, lang: 'en' } });
  expect(sent.ok(), await sent.text()).toBe(true);
  expect((await write(`my-listings/${listingId}/remove`, {})).ok()).toBe(true);

  await loginAsAdmin(page);
  await page.goto('/app/settings');
  await main(page).getByRole('link', { name: 'Agreements', exact: true }).click();
  await main(page).getByRole('searchbox').fill(firm);
  await main(page).getByRole('listitem').or(page.getByRole('row')).filter({ hasText: firm }).getByRole('link', { name: /AG-\d+/ }).click();
  await expect(main(page).getByRole('heading', { name: `Meena Shah sent it to ${firm}` })).toBeVisible();
  for (const text of [owner.email, broker.email, `+91${owner.phone.slice(-10)}`]) await expect(main(page).getByText(text)).toBeVisible();
  await expect(main(page).getByText(/^The property was deleted on \d\d\/\d\d\/\d{4}\. This record stays\.$/)).toBeVisible();
  await expect(main(page).getByRole('link', { name: 'Open the property' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await expect(main(page).getByRole('searchbox')).toHaveValue(firm);
});
