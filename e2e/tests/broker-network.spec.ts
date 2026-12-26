import { randomUUID } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 5.7 (P4 Network, V3-3, V3-9, V3-11, V4-2): the Broker Network.
const main = (page: Page) => page.getByRole('main');
const broker = async (browser: Browser, like: Page, name: string, status: 'ACTIVE' | 'DEMO' = 'ACTIVE') => {
  const page = await (await browser.newContext({ viewport: like.viewportSize(), locale: 'en-IN', timezoneId: 'Asia/Kolkata' })).newPage();
  const phone = randomPhone();
  const email = await seedMember('BROKER', status, undefined, phone, { name });
  await loginAs(page, email);
  return { page, email, phone };
};
const tickBoth = async (page: Page) => {
  const card = page.getByRole('dialog');
  await expect(card.getByText('From Aangan')).toBeVisible();
  for (const box of await card.getByRole('checkbox').all()) await box.click();
};
const search = async (page: Page, area: string) => {
  await page.goto('/app/network');
  await main(page).getByLabel('Area or kind').fill(area);
  await expect(main(page).getByRole('listitem')).toHaveCount(1);
};

test('put in with fixed terms and off the website; another broker asks; a yes opens it; taken out again', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(150_000);
  const tail = randomUUID().slice(0, 6);
  const area = `Girnar Darwaja ${tail}`;
  const giver = await broker(browser, page, `Giver ${tail}`);
  const taker = await broker(browser, page, `Taker ${tail}`);
  const id = await seedListing(giver.email, { status: 'LIVE', area });

  // On its own page: two doors. The network asks for the terms first.
  await giver.page.goto(`/app/listings/${id}`);
  await main(giver.page).getByRole('link', { name: 'Put it in: Broker Network' }).click();
  await giver.page.waitForURL(`**/app/network/put/${id}`);
  await expect(main(giver.page).getByText('Who may sell it?')).toHaveCount(0);
  await main(giver.page).getByRole('button', { name: 'Only the network' }).click();
  await main(giver.page).getByRole('button', { name: '40%' }).click();
  await main(giver.page).getByRole('button', { name: 'See it once more' }).click();
  await tickBoth(giver.page);
  await giver.page.getByRole('button', { name: 'Put it in', exact: true }).click();
  await giver.page.waitForURL(`**/app/listings/${id}`);
  await expect(main(giver.page).getByText('No customer finds it.')).toBeVisible();
  await expect(main(giver.page).getByRole('link', { name: /WhatsApp/ })).toHaveCount(0);

  // Not on the website, but a broker finds it: without number, photos or address.
  await page.goto(`/property/${id}`);
  await expect(page.getByText(area)).toHaveCount(0);
  await search(taker.page, area);
  await main(taker.page).getByRole('link', { name: new RegExp(area) }).click();
  await expect(main(taker.page).getByRole('heading', { name: `Giver ${tail}` })).toBeVisible();
  expect(await taker.page.content()).not.toContain(giver.phone);
  await main(taker.page).getByRole('button', { name: 'I am interested' }).click();
  await tickBoth(taker.page);
  await taker.page.getByRole('button', { name: 'Yes, I am interested' }).click();
  await taker.page.waitForURL('**/app/agreements/*');
  const url = taker.page.url();
  // Nobody bargains.
  await expect(main(taker.page).getByRole('button', { name: /change/i })).toHaveCount(0);

  await giver.page.goto('/app/network');
  await main(giver.page).getByRole('button', { name: 'My own' }).click();
  await expect(main(giver.page).getByText('1 asked you')).toBeVisible();
  await giver.page.goto(url);
  await expect(main(giver.page).getByRole('heading', { name: `Taker ${tail} is interested in your property` })).toBeVisible();
  await main(giver.page).getByRole('button', { name: 'Accept' }).click();
  await tickBoth(giver.page);
  await giver.page.getByRole('button', { name: 'Yes, I accept' }).click();
  await expect(main(giver.page).getByRole('heading', { name: 'The agreement is active' })).toBeVisible();
  await taker.page.reload();
  await expect(main(taker.page).locator(`a[href="tel:+91${giver.phone}"]`).first()).toBeVisible();

  // Out of the network, back on the website; who has it keeps it.
  await giver.page.goto(`/app/listings/${id}`);
  await main(giver.page).getByRole('button', { name: 'Take out: Broker Network' }).click();
  await giver.page.getByRole('dialog').getByRole('button', { name: 'Take out' }).click();
  await expect(main(giver.page).getByText('Other brokers do not find it.')).toBeVisible();
  await main(giver.page).getByRole('button', { name: 'Put on: Website' }).click();
  await expect(main(giver.page).getByText('Every customer finds it.')).toBeVisible();
  await page.goto(`/property/${id}`);
  await expect(page.getByText(area).first()).toBeVisible();
  await taker.page.reload();
  await expect(main(taker.page).getByRole('heading', { name: 'The agreement is active' })).toBeVisible();
});

test('open for all: he has it at once; a demo sees how many there are and a few, no broker and no terms', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const tail = randomUUID().slice(0, 6);
  const area = `Majevdi ${tail}`;
  const giver = await broker(browser, page, `Giver ${tail}`);
  const taker = await broker(browser, page, `Taker ${tail}`);
  const id = await seedListing(giver.email, { status: 'LIVE', area });
  await giver.page.goto('/app');
  await main(giver.page).getByRole('link', { name: /Broker Network/ }).click();
  await main(giver.page).getByRole('link', { name: 'Put property in' }).first().click();
  await main(giver.page).getByRole('link', { name: new RegExp(area) }).click();
  await main(giver.page).getByRole('button', { name: 'Open for all' }).click();
  await main(giver.page).getByRole('button', { name: '50%' }).click();
  // Back in the middle of the work asks first.
  await giver.page.getByRole('button', { name: 'Go back' }).click();
  await giver.page.getByRole('alertdialog').getByRole('button', { name: /^No/ }).click();
  await main(giver.page).getByRole('button', { name: 'See it once more' }).click();
  await tickBoth(giver.page);
  await giver.page.getByRole('button', { name: 'Put it in', exact: true }).click();
  await giver.page.waitForURL(`**/app/listings/${id}`);

  await search(taker.page, area);
  await main(taker.page).getByRole('link', { name: new RegExp(area) }).click();
  await main(taker.page).getByRole('button', { name: 'I am interested' }).click();
  await tickBoth(taker.page);
  await taker.page.getByRole('button', { name: 'Yes, I am interested' }).click();
  await expect(main(taker.page).getByRole('heading', { name: 'The agreement is active' })).toBeVisible();
  await expect(main(taker.page).getByText(/Said yes to all brokers on/)).toBeVisible();
  await giver.page.reload();
  await expect(main(giver.page).getByText('With 1 broker')).toBeVisible();

  const demo = await broker(browser, page, `Demo ${tail}`, 'DEMO');
  await demo.page.goto('/app/network');
  await expect(main(demo.page).getByText('properties in the Broker Network')).toBeVisible();
  await expect(main(demo.page).getByText('Opens with a plan').first()).toBeVisible();
  await expect(main(demo.page).getByRole('listitem').getByRole('link')).toHaveCount(0);
  await expect(main(demo.page).getByText(`Giver ${tail}`)).toHaveCount(0);
  await demo.page.goto(`/app/network/${id}`);
  await demo.page.waitForURL('**/app/network');
});

test('one tap out of the diary: a draft for the network, and the private page stays', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const { page: mine } = await broker(browser, page, `Diary ${randomUUID().slice(0, 6)}`);
  const made = await mine.request.post('/api/v1/broker/diary/property', { headers: { 'Idempotency-Key': randomUUID() }, data: { purpose: 'SELL', typeId: '01992000-0000-7000-8000-000000000101', place: 'Zanzarda Road', address: null, bhk: 3, size: null, unit: null, price: 4_500_000, contactId: null, owner: null, note: 'Only for me' } });
  const { id } = (await made.json()) as { id: string };
  await mine.goto(`/app/diary/property/${id}`);
  await main(mine).getByRole('button', { name: 'In the Broker Network' }).click();
  await mine.getByRole('dialog').getByRole('button', { name: 'Go on' }).click();
  await mine.waitForURL('**/app/listings/*/edit');
  await mine.goto(`/app/diary/property/${id}`);
  await expect(main(mine).getByText('It is on Aangan too')).toBeVisible();
  await expect(main(mine).getByText('Not finished', { exact: true })).toBeVisible();
  await main(mine).getByRole('link', { name: 'Open the property' }).click();
  await mine.waitForURL(/\/app\/listings\/[0-9a-f-]{36}/);
  await expect(main(mine).getByText('3 BHK Flat').first()).toBeVisible();
  expect(await mine.content()).not.toContain('Only for me');
});

test('sent to Aangan only for the network: its terms come next; Super Admin reads that customers do not see it', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const mine = await broker(browser, page, `Only ${randomUUID().slice(0, 6)}`);
  const id = await seedListing(mine.email, { status: 'DRAFT', offWebsite: true });
  await mine.page.goto(`/app/listings/${id}`);
  await main(mine.page).getByRole('button', { name: 'Send to Aangan' }).click();
  await mine.page.waitForURL(`**/app/network/put/${id}`);
  await expect(main(mine.page).getByRole('button', { name: 'Only the network' })).toHaveAttribute('aria-pressed', 'true');
  await main(mine.page).getByRole('button', { name: '50%' }).click();
  await main(mine.page).getByRole('button', { name: 'See it once more' }).click();
  await tickBoth(mine.page);
  await mine.page.getByRole('button', { name: 'Put it in', exact: true }).click();
  await mine.page.waitForURL(`**/app/listings/${id}`);
  await expect(main(mine.page).getByText('Both start when Aangan has checked it.')).toBeVisible();
  await loginAsAdmin(page);
  await page.goto(`/app/listings/${id}`);
  await expect(main(page).getByText('Only for brokers, not on the website')).toBeVisible();
});
