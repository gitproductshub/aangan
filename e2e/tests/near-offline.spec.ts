import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { codeFor, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 3.10 (Common p4, P5): near me, share, Undo, Lite mode, what the phone keeps for "no internet", the dashboard.

const main = (page: Page) => page.getByRole('main');
const word = () => [...randomUUID().replace(/[^a-f]/g, 'x')].slice(0, 9).join('');
const post = (page: Page, path: string, data: object) => page.request.post(`/api/v1/${path}`, { data, headers: { 'Idempotency-Key': randomUUID() } });
const seller = () => seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Ramesh Patel' });
/** Logged in with "Remember me": only then something stays on the phone. */
const buyer = async (page: Page, mode = 'BUY') => {
  const email = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Kiran Vyas' });
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('checkbox', { name: 'Remember me' }).click();
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await page.getByLabel('Enter the 6-digit code').fill(await codeFor(email));
  await expect(page).toHaveURL(/\/app/);
  await post(page, 'customer/answers', { kinds: ['BUYER', 'SELLER'], city: 'Junagadh', mode });
  return email;
};
const pin = async (id: string, lat: number, lng: number) => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query('UPDATE listings SET lat = $2, lng = $3 WHERE id = $1', [id, lat, lng]);
  await db.end();
};

test('near me: nearest first, about how far, never the exact place; off again = the own city', { tag: '@pr' }, async ({ page, context }) => {
  const owner = await seller();
  const road = `Road ${word()}`;
  // Far away from every other test: the middle of the Gir forest.
  const far = await seedListing(owner, { status: 'LIVE', area: road, price: 2_000_000 });
  await pin(far, 21.16, 70.6);
  const close = await seedListing(owner, { status: 'LIVE', area: road, price: 3_000_000 });
  await pin(close, 21.131, 70.6);
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 21.12, longitude: 70.6, accuracy: 20 });
  await buyer(page);
  await page.goto('/app/find');
  await page.getByRole('searchbox').fill(road);
  await expect(main(page).getByText('Found: 2')).toBeVisible();
  await main(page).getByRole('button', { name: 'Near me' }).click();
  const cards = main(page).getByRole('listitem');
  await expect(cards.first()).toContainText('₹30 L');
  await expect(cards.first()).toContainText(/1\.\d km away/);
  await expect(page.getByLabel('Order')).toHaveValue('NEAR');
  await page.getByLabel('How far').selectOption('2');
  await expect(cards).toHaveCount(1);
  await main(page).getByRole('button', { name: 'Near me' }).click();
  await expect(cards).toHaveCount(2);
  await expect(page.getByLabel('Order')).toHaveValue('NEW');
  await expect(page.getByLabel('City')).toHaveValue(/301$/);
});

test('no internet: what was opened and saved can still be read; back online the real page opens; Log out takes it away', { tag: '@pr' }, async ({ page, context }) => {
  test.setTimeout(90_000);
  const owner = await seller();
  const id = await seedListing(owner, { status: 'LIVE', area: `Road ${word()}`, price: 2_500_000, bhk: 2 });
  const other = await seedListing(owner, { status: 'LIVE', area: `Road ${word()}`, price: 7_100_000, bhk: 4 });
  await buyer(page);
  await page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state);
  for (const one of [other, id]) {
    await page.goto(`/app/find/${one}`);
    await expect(main(page).getByRole('link', { name: 'Share', exact: true })).toBeVisible();
  }
  await main(page).getByRole('button', { name: '♡ Save' }).click();
  const list = () => page.evaluate(async () => (await (await (await caches.open('aangan-kept')).match('/kept/list'))?.json())?.items.map((i: { id: string; saved: boolean }) => [i.id, i.saved]));
  await expect.poll(list).toEqual([[id, true], [other, false]]);
  // Nothing of the owner or of the account is kept.
  expect(await page.evaluate(async () => JSON.stringify(await (await (await caches.open('aangan-kept')).match('/kept/list'))?.json()))).not.toMatch(/Ramesh|Kiran|\+91|@/);

  await context.setOffline(true);
  await page.goto('/app/saved').catch(() => undefined);
  await expect(page.getByRole('heading', { name: 'No internet' })).toBeVisible();
  await expect(page.getByRole('link', { name: /₹71 lakh/ })).toBeVisible();
  await page.getByRole('link', { name: /₹25 lakh/ }).click();
  await expect(page.getByRole('heading', { name: '2 BHK Flat' })).toBeVisible();
  await expect(page.getByText(/^No internet\. As it was on \d\d\/\d\d\/\d{4}\./)).toBeVisible();
  await page.getByRole('button', { name: /Back/ }).click();
  await expect(page.getByRole('link', { name: /₹71 lakh/ })).toBeVisible();
  // The address of a property opens its copy at once; the internet comes back: the real page, by itself.
  await page.goto(`/app/find/${other}`).catch(() => undefined);
  await expect(page.getByRole('heading', { name: '4 BHK Flat' })).toBeVisible();
  await context.setOffline(false);
  await expect(main(page).getByRole('link', { name: 'Share', exact: true })).toBeVisible({ timeout: 15_000 });

  await page.goto('/app/settings');
  await main(page).getByRole('button', { name: 'Log out', exact: true }).click();
  await page.waitForURL('**/login');
  await expect.poll(() => page.evaluate(() => caches.has('aangan-kept'))).toBe(false);
});

test('delete, then Undo: the property is back as it was; Lite mode: the map waits for a tap', { tag: '@pr' }, async ({ page }) => {
  const email = await buyer(page, 'SELL');
  const id = await seedListing(email, { status: 'LIVE', area: `Road ${word()}`, price: 2_700_000 });
  await page.goto(`/app/listings/${id}`);
  await expect(main(page).getByRole('link', { name: 'Share on WhatsApp' })).toBeVisible();
  await main(page).getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await page.waitForURL('**/app/listings');
  await expect(main(page).getByText('₹27 L')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('It is back')).toBeVisible();
  await expect(main(page).getByText('₹27 L')).toBeVisible();

  await page.goto('/app/settings');
  await main(page).getByRole('switch', { name: 'Use less data' }).click();
  const there = await seedListing(await seller(), { status: 'LIVE', area: `Road ${word()}` });
  await pin(there, 21.52, 70.46);
  await page.goto(`/app/find/${there}`);
  await main(page).getByRole('button', { name: 'Show the map' }).click();
  await expect(main(page).locator('.leaflet-container')).toBeVisible();
});

test('the dashboard: real numbers of each mode, and a tap opens what is behind them', { tag: '@pr' }, async ({ page }) => {
  const email = await buyer(page);
  const id = await seedListing(await seller(), { status: 'LIVE', area: `Road ${word()}` });
  await seedListing(email, { status: 'LIVE' });
  await seedListing(email, { status: 'WAITING' });
  await post(page, `properties/${id}/save`, { on: true });
  await page.goto('/app');
  const numbers = page.getByRole('region', { name: 'My numbers' });
  await expect(numbers.getByRole('link', { name: /^Saved/ })).toContainText('1');
  // One full row, as on the website (Phase 4.7).
  await expect(page.getByRole('region', { name: 'New in Junagadh' }).getByRole('listitem')).toHaveCount(3);
  await main(page).getByRole('button', { name: 'Sell', exact: true }).click();
  await expect(numbers.getByRole('link', { name: /^My property up/ })).toContainText('1');
  await expect(numbers.getByRole('link', { name: /^Being checked/ })).toContainText('1');
  await numbers.getByRole('link', { name: /^My property up/ }).click();
  await page.waitForURL('**/app/listings');
  await expect(main(page).getByRole('listitem').first()).toBeVisible();
});
