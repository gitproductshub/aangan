import { randomUUID } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { expectHome, loginAs, loginAsAdmin, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 3.8 (P5, Common p3): requirements, report, stars, invite friends, loan, rent papers, plan and help.

const main = (page: Page) => page.getByRole('main');
const customer = async (page: Page, name: string, mode = 'BUY') => {
  const email = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name });
  await loginAs(page, email);
  await page.request.post('/api/v1/customer/answers', { data: { kinds: ['BUYER'], city: 'Junagadh', mode }, headers: { 'Idempotency-Key': randomUUID() } });
  return email;
};
const other = async (browser: Browser, page: Page, name: string) => {
  const theirs = await (await browser.newContext({ viewport: page.viewportSize(), locale: 'en-IN', timezoneId: 'Asia/Kolkata' })).newPage();
  return { page: theirs, email: await customer(theirs, name) };
};

test('a requirement: said once, what fits opens in the search; changed, closed, opened again', { tag: '@pr' }, async ({ page }) => {
  test.setTimeout(60_000);
  const owner = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Ramesh Patel' });
  // A price that no other test uses, so that exactly this one fits.
  const price = 700_000_000 + Math.floor(Math.random() * 90_000) * 1000;
  await seedListing(owner, { status: 'LIVE', price, bhk: 4 });
  await customer(page, 'Kiran Vyas');
  await page.goto('/app');
  await main(page).getByRole('link', { name: /What I need/ }).click();
  await page.waitForURL('**/app/requirements');
  await main(page).getByRole('link', { name: 'New requirement' }).click();
  await page.waitForURL('**/app/requirements/add');
  const save = main(page).getByRole('button', { name: 'Save requirement' });
  await expect(save).toBeDisabled();
  await main(page).getByRole('button', { name: 'Flat' }).click();
  await expect(main(page).getByLabel('City')).toHaveValue(/301$/);
  await main(page).getByLabel('From').fill(String(price));
  await main(page).getByLabel('Up to').fill(String(price));
  await main(page).getByRole('button', { name: '4 BHK or more' }).click();
  await main(page).getByLabel('In your own words').fill('Near a school');
  await save.click();
  await page.waitForURL('**/app/requirements');
  const line = main(page).getByRole('listitem').first();
  await expect(line).toContainText('4 BHK Flat to buy');
  await line.getByRole('link', { name: /Fits now: 1/ }).click();
  await page.waitForURL('**/app/find');
  await expect(main(page).getByText('Found: 1', { exact: true })).toBeVisible();

  await page.goto('/app/requirements');
  await line.getByRole('link', { name: 'Change' }).click();
  await main(page).getByLabel('From').fill('');
  await main(page).getByLabel('Up to').fill('500');
  await save.click();
  await page.waitForURL('**/app/requirements');
  await expect(line).toContainText('Nothing fits yet');
  await line.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).last().click();
  await expect(main(page).getByText('Say once what you look for')).toBeVisible();
  await main(page).getByRole('button', { name: 'Closed' }).click();
  await line.getByRole('button', { name: 'Open again' }).click();
  await expect(main(page).getByText('Nothing is closed')).toBeVisible();
});

test('report: a buyer says it is sold, Super Admin sees who and why and keeps it; stars after an enquiry', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const owner = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Ramesh Patel' });
  const id = await seedListing(owner, { status: 'LIVE' });
  const name = `Meera ${randomUUID().slice(0, 6)}`;
  const buyer = (await other(browser, page, name)).page;
  await buyer.goto(`/app/find/${id}`);
  await main(buyer).getByRole('button', { name: 'Something wrong here?' }).click();
  const card = buyer.getByRole('dialog');
  await card.getByRole('button', { name: 'It is already sold or rented' }).click();
  await card.getByRole('textbox').fill('He said so on the phone');
  await card.getByRole('button', { name: 'Send to Aangan' }).click();
  await expect(main(buyer).getByText('You reported this property.')).toBeVisible();

  await loginAsAdmin(page);
  await page.goto('/app');
  await main(page).getByRole('link', { name: /Reported/ }).first().click();
  await page.waitForURL('**/app/listings?show=REPORTED');
  await expect(main(page).getByText(/^Reported: \d/).first()).toBeVisible();
  await page.goto(`/app/listings/${id}`);
  await expect(main(page).getByText('He said so on the phone')).toBeVisible();
  await expect(main(page).getByRole('link', { name: new RegExp(name) })).toBeVisible();
  await main(page).getByRole('button', { name: 'All fine, it stays' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'All fine, it stays' }).click();
  await expect(main(page).getByText('Reported by members')).toHaveCount(0);

  // Stars need an enquiry first.
  await main(buyer).getByRole('button', { name: 'Call' }).click();
  await expect(buyer.getByRole('button', { name: 'Show the number' })).toBeEnabled({ timeout: 20_000 });
  await buyer.getByRole('button', { name: 'Show the number' }).click();
  await expect(main(buyer).getByText('Ramesh Patel')).toBeVisible();
  await buyer.goto('/app/enquiries');
  await main(buyer).getByRole('button', { name: 'I asked' }).click();
  await main(buyer).getByRole('link', { name: /3 BHK Flat/ }).first().click();
  await main(buyer).getByRole('button', { name: '5 of 5 stars' }).click();
  await main(buyer).getByRole('button', { name: 'Polite' }).click();
  await main(buyer).getByRole('button', { name: 'Save stars' }).click();
  await expect(main(buyer).getByRole('button', { name: 'Save stars' })).toHaveCount(0);
  await buyer.reload();
  await expect(main(buyer).getByRole('button', { name: '5 of 5 stars' })).toHaveAttribute('aria-pressed', 'true');
  await buyer.context().close();
});

test('invite friends: the link sends the code with the registration', async ({ page, browser }) => {
  test.setTimeout(60_000);
  await customer(page, 'Kiran Vyas');
  await page.goto('/app/friends');
  const link = await main(page).getByText(/\/register\?ref=/).innerText();
  const fresh = await (await browser.newContext()).newPage();
  await fresh.goto(new URL(link).pathname + new URL(link).search);
  await expect.poll(() => fresh.evaluate(() => sessionStorage.getItem('aangan-friend'))).toBe(new URL(link).searchParams.get('ref'));
  await fresh.context().close();
});

test('loan, rent papers, plan and help open from Home; the paper is the only thing that is printed', async ({ page }) => {
  test.setTimeout(60_000);
  await customer(page, 'Kiran Vyas', 'RENT');
  await page.goto('/app');
  await expectHome(page);
  for (const [link, says] of [[/Rent papers/, 'This is how it looks'], [/^Plan/, 'Properties up: 0 of'], [/Help/, 'Still a question?']] as const) {
    await main(page).getByRole('link', { name: link }).click();
    await expect(main(page).getByText(says)).toBeVisible();
    await page.goto('/app');
  }
  await page.goto('/app/loan');
  await expect(main(page).getByText(/Aangan is not responsible/)).toBeVisible();
  await page.goto('/app/papers');
  await main(page).getByLabel('Full name').first().fill('Ramesh Patel');
  await expect(main(page).getByRole('article')).toContainText('Owner: Ramesh Patel');
  await page.emulateMedia({ media: 'print' });
  await expect(main(page)).toBeHidden();
  await expect(page.locator('body > div > article')).toBeVisible();
  await expect(page.locator('body > div > article')).toContainText('Ramesh Patel');
});
