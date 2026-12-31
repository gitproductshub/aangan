import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 3.4: sent -> Super Admin approves or not -> Live 60 days -> "still available?", price, offer in talks, sold.

const heading = (page: Page, name: string) => expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
const card = (page: Page) => page.getByRole('dialog');
const why = (page: Page) => card(page).getByRole('textbox', { name: 'Reason' }).fill('Only a try');
const main = (page: Page) => page.getByRole('main');

test('listing: Super Admin does not approve, then approves; the owner sees it without a refresh', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(60_000);
  const owner = `Kiran ${randomUUID().slice(0, 6)}`;
  const email = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: owner });
  const id = await seedListing(email, { area: `Road ${owner}` });
  const mine = await (await browser.newContext()).newPage();
  await loginAs(mine, email);
  await mine.goto(`/app/listings/${id}`);
  await heading(mine, 'Aangan is checking it');

  await loginAsAdmin(page);
  // The Approvals page says that a listing waits too.
  await page.goto('/app/approvals');
  await expect(main(page).getByText(/new listings? (is|are) waiting/)).toBeVisible();
  await page.goto('/app/listings?show=WAITING');
  await page.getByRole('searchbox').fill(owner);
  // The answer of the search, not the list from before it.
  await expect(main(page).getByText('Showing 1–1 of 1').first()).toBeVisible();
  const found = main(page).getByRole('link', { name: /3 BHK Flat/ });
  await expect(found).toHaveCount(1);
  await found.click();
  await expect(main(page)).toContainText(email);
  await main(page).getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(card(page).getByRole('button', { name: 'Reject' })).toBeDisabled();
  await card(page).getByRole('textbox').fill('Price is not right');
  await card(page).getByRole('button', { name: 'Reject' }).click();
  await expect(page).toHaveURL(/show=WAITING$/);

  await heading(mine, 'Not approved');
  await expect(main(mine)).toContainText('Price is not right');
  await mine.getByRole('button', { name: 'Put it right' }).click();
  await card(mine).getByRole('button', { name: 'Put it right' }).click();
  await expect(mine).toHaveURL(/\/edit$/);
  for (let i = 0; i < 5; i++) await mine.getByRole('button', { name: 'Next', exact: true }).click();
  await mine.getByRole('button', { name: 'Send to Aangan' }).click();
  await heading(mine, 'Aangan is checking it');

  await page.goto(`/app/listings/${id}`);
  await main(page).getByRole('button', { name: 'Approve', exact: true }).click();
  await card(page).getByRole('button', { name: 'Approve' }).click();
  await expect(page).toHaveURL(/show=WAITING$/);
  await heading(mine, 'It is Live');
  await expect(main(mine)).toContainText('Confirmed today');
  await mine.context().close();
});

test('my property: "still available?", new price, offer in talks, sold; three free places', { tag: '@pr' }, async ({ page }) => {
  const email = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Kiran Vyas' });
  const asked = await seedListing(email, { status: 'LIVE', daysLive: 16 });
  await seedListing(email, { status: 'LIVE', daysLive: 19, bhk: 2 });
  await seedListing(email, { status: 'WAITING', bhk: 1 });
  const draft = await seedListing(email, { status: 'DRAFT', bhk: 4 });
  await loginAs(page, email);
  await page.goto('/app/listings');
  await expect(main(page).getByText('3 of 3 places in use')).toBeVisible();
  await expect(main(page).getByRole('heading', { name: 'Still available?' })).toHaveCount(2);
  // The one that got no answer for three days is hidden; one tap and it is back.
  await main(page).getByRole('button', { name: /^Hidden/ }).click();
  await expect(main(page).getByRole('list').getByRole('link')).toHaveCount(1);
  await main(page).getByRole('region').or(main(page).locator('section')).filter({ hasText: '2 BHK Flat' }).getByRole('button', { name: 'Yes, available' }).click();
  await expect(main(page).getByRole('heading', { name: 'Still available?' })).toHaveCount(1);

  // A fourth one has no free place: it stays complete, with the reason; Home has a card for it (owner, 25/12/2026).
  await page.goto(`/app/listings/${draft}/edit`);
  await expect(page.getByText(/^All 3 places of your plan are full\./)).toBeVisible();
  await page.getByRole('button', { name: 'Send to Aangan' }).click();
  await heading(page, 'Complete, but not sent');
  await expect(main(page)).toContainText('the free limit is used up. Plans are coming soon.');
  await page.request.post('/api/v1/customer/answers', { headers: { 'Idempotency-Key': randomUUID() }, data: { kinds: ['SELLER'], city: 'Junagadh', mode: 'SELL' } });
  await page.goto('/app');
  const waiting = main(page).getByRole('list', { name: 'Not sent yet' });
  await expect(waiting).toContainText('Complete, but not sent');
  await expect(waiting.getByRole('button', { name: 'Send to Aangan' })).toHaveCount(0);

  await page.goto(`/app/listings/${asked}`);
  await page.getByRole('button', { name: 'Yes, available' }).click();
  await expect(main(page)).toContainText('Confirmed today');
  await page.getByRole('button', { name: 'Offer in talks' }).click();
  await expect(page.getByRole('button', { name: 'Offer in talks' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Change price' }).click();
  await card(page).getByLabel('Your price').fill('4200000');
  await card(page).getByRole('button', { name: 'Save' }).click();
  await expect(main(page)).toContainText('₹42 L');
  await page.getByRole('button', { name: 'Mark as sold' }).click();
  await card(page).getByRole('button', { name: 'Mark as sold' }).click();
  await heading(page, 'Sold');
  // Its place is free again.
  await page.goto('/app');
  await expect(waiting).toContainText('You can send it now');
  await waiting.getByRole('button', { name: 'Send to Aangan' }).click();
  await expect(waiting).toHaveCount(0);
  await page.goto(`/app/listings/${draft}`);
  await heading(page, 'Aangan is checking it');
});

test('Super Admin: several at once, the Listings card of Home, how many are free', async ({ page }) => {
  const owner = `Mina ${randomUUID().slice(0, 6)}`;
  const email = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: owner });
  await seedListing(email);
  await seedListing(email, { bhk: 2 });
  await loginAsAdmin(page);
  await page.goto('/app/listings?show=WAITING');
  await page.getByRole('searchbox').fill(owner);
  await expect(main(page).getByRole('link', { name: /BHK Flat/ })).toHaveCount(2);
  await main(page).getByRole('button', { name: 'Select', exact: true }).click();
  await main(page).getByRole('checkbox', { name: 'Select all' }).click();
  await main(page).getByRole('button', { name: 'Approve', exact: true }).click();
  await card(page).getByRole('button', { name: 'Approve' }).click();
  await expect(main(page).getByText('No listing found')).toBeVisible();

  await page.goto('/app');
  const listings = main(page).locator('section').filter({ has: page.getByRole('heading', { name: 'Listings', exact: true }) }).last();
  await listings.getByRole('link', { name: /Live/ }).first().click();
  await expect(page).toHaveURL(/show=LIVE/);

  await page.goto('/app/settings/listings');
  await page.getByLabel('Per customer').selectOption('5');
  const free = main(page).getByRole('region', { name: 'Free listings' });
  await free.getByRole('button', { name: 'Save', exact: true }).click();
  await why(page);
  await card(page).getByRole('button', { name: 'Save' }).click();
  await free.getByRole('button', { name: 'Reset to default' }).click();
  await expect(card(page)).toContainText('3 listings');
  await why(page);
  await card(page).getByRole('button', { name: 'Reset to default' }).click();
  await expect(free.getByText('These are the default settings.')).toBeVisible();

  // How long the video of a property may be: any whole number of 1 to 60 (owner, 25/12/2026).
  const video = main(page).getByRole('region', { name: 'Video of a property' });
  await video.getByLabel('Longest video').selectOption('10');
  await expect(video.getByRole('note')).toContainText('50 MB at most');
  await video.getByRole('button', { name: 'Save', exact: true }).click();
  await why(page);
  await card(page).getByRole('button', { name: 'Save' }).click();
  await video.getByRole('button', { name: 'Reset to default' }).click();
  await expect(card(page)).toContainText('4 minutes');
  await why(page);
  await card(page).getByRole('button', { name: 'Reset to default' }).click();
  await expect(video.getByText('These are the default settings.')).toBeVisible();

  // Numbers of one day (V5-24, Phase 3.7): properties sent and owners contacted.
  const day = main(page).getByRole('region', { name: 'Enquiries in one day' });
  await day.getByLabel('Per member and day').selectOption('20');
  await day.getByRole('button', { name: 'Save', exact: true }).click();
  await why(page);
  await card(page).getByRole('button', { name: 'Save' }).click();
  await day.getByRole('button', { name: 'Reset to default' }).click();
  await expect(card(page)).toContainText('10 enquiries');
  await why(page);
  await card(page).getByRole('button', { name: 'Reset to default' }).click();
  await expect(day.getByText('These are the default settings.')).toBeVisible();
});
