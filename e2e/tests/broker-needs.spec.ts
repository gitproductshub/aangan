import { randomUUID } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { loginAs, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 5.8 (P4 Network and Commission, V3-9, V4-2, V4-8): a customer's wish to another broker, who registers a customer first has him, invite brokers.
const main = (page: Page) => page.getByRole('main');
const part = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const broker = async (browser: Browser, like: Page, name: string) => {
  const page = await (await browser.newContext({ viewport: like.viewportSize(), locale: 'en-IN', timezoneId: 'Asia/Kolkata' })).newPage();
  const phone = randomPhone();
  const email = await seedMember('BROKER', 'ACTIVE', undefined, phone, { name });
  await loginAs(page, email);
  const write = async (path: string, data: object) => {
    const res = await page.request.post(`/api/v1/${path}`, { data, headers: { 'Idempotency-Key': randomUUID() } });
    expect(res.ok(), path).toBe(true);
    return res.status() === 204 ? {} : await res.json();
  };
  return { page, email, phone, write };
};
type Broker = Awaited<ReturnType<typeof broker>>;
const tickBoth = async (page: Page) => {
  const card = page.getByRole('dialog');
  await expect(card.getByText('From Aangan')).toBeVisible();
  for (const box of await card.getByRole('checkbox').all()) await box.click();
};
const wish = { purpose: 'SELL', typeId: '01992000-0000-7000-8000-000000000101', areaText: 'Zanzarda Road', bhk: 3, max: 5_000_000 };
const register = async ({ page }: Broker, name: string) => {
  await part(page, 'Customers registered').getByRole('button', { name: 'Register a customer' }).click();
  const card = page.getByRole('dialog', { name: 'Which customer?' });
  await card.getByLabel('Name or number').fill(name);
  await card.getByRole('radio', { name: new RegExp(name) }).click();
  await card.getByRole('button', { name: 'Register', exact: true }).click();
};

test('what a customer looks for goes to another broker: the wish, never who it is; a yes opens the numbers', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(150_000);
  const tail = randomUUID().slice(0, 6);
  const giver = await broker(browser, page, `Giver ${tail}`);
  const taker = await broker(browser, page, `Taker ${tail}`);
  const phone = randomPhone();
  const { id } = await giver.write('broker/customers', { name: 'Savita Vaghasiya', phone, ...wish });

  await giver.page.goto(`/app/customers/${id}`);
  await part(giver.page, 'With other brokers').getByRole('link', { name: 'Send to a broker' }).click();
  await giver.page.waitForURL(`**/app/customers/${id}/send`);
  await expect(giver.page.getByRole('heading', { name: 'Send to a broker' })).toBeVisible();
  await main(giver.page).getByLabel('Name or broker ID').fill(`Taker ${tail}`);
  await main(giver.page).getByRole('button', { name: `Choose: Taker ${tail}` }).click();
  await expect(main(giver.page).getByText("Your customer's name and number are never shown to the other broker.")).toBeVisible();
  await main(giver.page).getByRole('button', { name: '40%' }).click();
  await main(giver.page).getByRole('button', { name: 'See it once more' }).click();
  await tickBoth(giver.page);
  await giver.page.getByRole('button', { name: 'Send agreement' }).click();
  await giver.page.waitForURL('**/app/agreements/*');
  const url = giver.page.url();
  await expect(main(giver.page).getByRole('link', { name: 'Customer: Savita Vaghasiya' })).toBeVisible();

  const nothing = async () => {
    const page = await taker.page.content();
    for (const secret of ['Savita', 'Vaghasiya', phone, id]) expect(page).not.toContain(secret);
  };
  await taker.page.goto('/app/agreements');
  await expect(main(taker.page).getByText('Wants to buy: 3 BHK Flat, Zanzarda Road')).toBeVisible();
  await taker.page.goto(url);
  await expect(main(taker.page).getByRole('heading', { name: `Giver ${tail} has a customer and asks you for a property` })).toBeVisible();
  await expect(main(taker.page).getByText('Up to ₹50 lakh').first()).toBeVisible();
  await nothing();
  await main(taker.page).getByRole('button', { name: 'Accept' }).click();
  await tickBoth(taker.page);
  await taker.page.getByRole('button', { name: 'Yes, I accept' }).click();
  await expect(main(taker.page).locator(`a[href="tel:+91${giver.phone}"]`).first()).toBeVisible();
  await nothing();

  await main(giver.page).getByRole('link', { name: 'Customer: Savita Vaghasiya' }).click();
  await expect(part(giver.page, 'With other brokers').getByRole('link', { name: new RegExp(`Taker ${tail}`) })).toContainText('Active');
  await expect(part(giver.page, 'With other brokers').getByRole('link', { name: 'Send to one more broker' })).toBeVisible();
});

test('who registers a customer first has him: the other broker is told by whom and when; a card that is open asks at Back', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(150_000);
  const tail = randomUUID().slice(0, 6);
  const giver = await broker(browser, page, `Giver ${tail}`);
  const taker = await broker(browser, page, `Taker ${tail}`);
  const listing = await seedListing(giver.email, { status: 'LIVE' });
  const phone = randomPhone();
  await taker.write('broker/customers', { name: 'Dhaval Kotadia', phone, ...wish });
  await giver.write('broker/customers', { name: 'Dhavalbhai K', phone, ...wish });
  await giver.write('broker/customers', { name: 'Without Number', phone: null, ...wish });
  // Shared by agreement: only then he can register somebody for it.
  const { items } = await (await giver.page.request.get(`/api/v1/brokers?listingId=${listing}&q=${encodeURIComponent(`Taker ${tail}`)}`)).json();
  const ticks = { terms: 5, money: 3, lang: 'en' };
  const { id } = await giver.write('agreements', { listingId: listing, pick: items[0].pick, terms: { feeKind: 'PERCENT', fee: 40, days: 90, exclusive: false, words: null }, ticks });
  await taker.page.goto(`/app/agreements/${id}`);
  await expect(main(taker.page).getByRole('button', { name: 'Accept' })).toBeVisible();
  await expect(part(taker.page, 'Customers registered')).toHaveCount(0);
  await taker.write(`agreements/${id}/accept`, { no: 1, ticks });

  await taker.page.reload();
  await register(taker, 'Dhaval');
  await expect(taker.page.getByText('Registered. The customer is yours here.')).toBeVisible();
  await expect(part(taker.page, 'Customers registered (1)').or(part(taker.page, 'Customers registered')).getByRole('link', { name: 'Dhaval Kotadia' })).toBeVisible();

  await giver.page.goto(`/app/listings/${listing}`);
  const card = part(giver.page, 'Customers registered');
  await expect(card.getByText(`A customer of Taker ${tail}`)).toBeVisible();
  expect(await giver.page.content()).not.toContain('Dhaval Kotadia');
  await card.getByRole('button', { name: 'Register a customer' }).click();
  await expect(giver.page.getByRole('radio', { name: /Without Number/ })).toBeDisabled();
  await giver.page.goBack();
  await expect(giver.page.getByRole('alertdialog')).toBeVisible();
  await giver.page.getByRole('button', { name: /^Yes/ }).click();
  await expect(giver.page.getByRole('dialog')).toHaveCount(0);
  await register(giver, 'Dhavalbhai');
  const first = giver.page.getByRole('dialog', { name: 'Somebody was first' });
  await expect(first.getByText(`Taker ${tail} has registered this customer already.`, { exact: false })).toBeVisible();
  // It only tells something: Back closes it, the page stays.
  await giver.page.goBack();
  await expect(first).toHaveCount(0);
  await expect(giver.page).toHaveURL(new RegExp(`/app/listings/${listing}$`));
});

test('a broker invites other brokers: his own link, from Home', async ({ page, browser }) => {
  const { page: own } = await broker(browser, page, `Host ${randomUUID().slice(0, 6)}`);
  await main(own).getByRole('link', { name: 'Invite brokers' }).click();
  await own.waitForURL('**/app/friends');
  await expect(main(own).getByRole('heading', { name: 'Invite other brokers' })).toBeVisible();
  expect(decodeURIComponent((await main(own).getByRole('link', { name: 'Send on WhatsApp' }).getAttribute('href')) ?? '')).toMatch(/work as a broker.*\/register\?ref=/s);
});
