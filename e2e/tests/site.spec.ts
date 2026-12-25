import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, randomPhone, seedListing, seedMember } from './panel-helpers';

// The public website (Part 4; design: Website-LOCKED.dc.html).
const wide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 900;
const menu = (page: Page) => page.getByRole('navigation', { name: 'Main menu' }).filter({ visible: true });
const seen = (page: Page) => page.getByRole('button', { name: 'OK' }).click();

test('the five pages of the website open from its menu; what is not ready says "Coming soon"', { tag: '@pr' }, async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Find your home, plot, land or shop');
  for (const [link, title] of [['Explore', 'Why Aangan'], ['Directory', 'Directory'], ['About', 'About Aangan'], ['Properties', 'Properties'], ['Home', 'Find your home, plot, land or shop']] as const) {
    await menu(page).getByRole('link', { name: link }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(menu(page).locator('[aria-current=page]')).toHaveText(link);
  }
  await page.goto('/directory');
  await page.getByRole('button', { name: 'Vendors' }).click();
  await expect(page.getByText('Vendors: Coming soon')).toBeVisible();
  // Not for Google before the launch.
  expect((await page.request.get('/')).headers()['x-robots-tag']).toBe('noindex, nofollow');
});

test('a new property is on the start page, without a word about its owner; the search takes what was chosen along', { tag: '@pr' }, async ({ page }) => {
  const phone = randomPhone();
  const owner = await seedMember('CUSTOMER', 'ACTIVE', undefined, phone, { name: 'Hansaben Vaghela' });
  await seedListing(owner, { status: 'LIVE', daysLive: 0, area: 'Zanzarda Road', price: 4_500_000 });
  await page.goto('/');
  const card = page.getByRole('link', { name: /Zanzarda Road.*For sale|For sale.*Zanzarda Road/ }).first();
  await expect(card).toContainText('₹45 L');
  await expect(card).toContainText('Listed by Customer');
  const html = await (await page.request.get('/')).text();
  for (const secret of ['Hansaben', phone, owner]) expect(html).not.toContain(secret);
  await page.getByRole('button', { name: 'Rent', exact: true }).click();
  await page.getByLabel('City or area').fill('Zanzarda');
  await page.getByLabel('Property type').selectOption({ label: 'Shop' });
  await page.getByLabel('Budget').selectOption({ label: 'Under ₹10,000' });
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page).toHaveURL(/\/properties\?for=RENT&q=Zanzarda&type=[0-9a-f-]+&max=10000$/);
});

test('language, theme, the arrow to the top and the line about cookies', async ({ page }) => {
  await page.goto('/explore');
  await expect(page.getByRole('region', { name: 'We only use the cookies the website needs to work.' })).toBeVisible();
  await seen(page);
  await page.reload();
  await expect(page.getByRole('button', { name: 'OK' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Theme' }).click();
  await page.getByRole('menuitemradio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Theme' }).click();
  await page.getByRole('menuitemradio', { name: 'System' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'auto');
  await page.setViewportSize({ width: page.viewportSize()?.width ?? 390, height: 500 });
  await page.mouse.wheel(0, 700);
  await page.getByRole('button', { name: 'Back to top' }).click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.getByRole('button', { name: 'Back to top' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Language' }).click();
  await page.getByRole('menuitemradio', { name: 'ગુજરાતી' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('આંગણ શા માટે');
});

test('"Contact us": wrong answers keep Send off; the message arrives; a half-written one asks at Back', { tag: '@pr' }, async ({ page }) => {
  await seedMember('SUPER_ADMIN', 'ACTIVE');
  const phone = randomPhone();
  await page.goto('/about');
  await seen(page);
  const send = page.getByRole('button', { name: 'Send', exact: true });
  await expect(send).toBeDisabled();
  await page.getByLabel('Your name').fill('Kiran Vyas');
  await page.getByLabel('Phone number').fill('12345');
  await page.getByLabel('Message').fill('I want to sell my shop.');
  await expect(page.getByText('Enter a 10-digit Indian mobile number')).toBeVisible();
  await expect(send).toBeDisabled();
  await page.getByLabel('Phone number').fill(phone);
  await expect(send).toBeEnabled({ timeout: 15_000 });
  await page.goBack();
  await expect(page.getByText('Cancel this work?')).toBeVisible();
  await page.getByRole('button', { name: 'No' }).click();
  await expect(page.getByLabel('Your name')).toHaveValue('Kiran Vyas');
  await send.click();
  await expect(page.getByText('Your message has reached us')).toBeVisible();
  const dir = process.env.E2E_MAIL_DIR as string;
  const mails = readdirSync(dir).map((f) => readFileSync(path.join(dir, f), 'utf8'));
  expect(mails.some((m) => m.includes(phone) && m.includes('Subject: Aangan: message from the website'))).toBe(true);
});

test('who is logged in finds "My panel" instead of Register and Log in', async ({ page }) => {
  await loginAs(page, await seedMember('CUSTOMER', 'ACTIVE'));
  await page.goto('/');
  const head = page.getByRole('banner');
  await expect(head.getByRole('link', { name: 'Register' })).toHaveCount(0);
  await expect(head.getByRole('link', { name: 'List property free' }).first()).toHaveAttribute('href', '/app/listings/add');
  await head.getByRole('link', { name: 'My panel' }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/app$/);
});

// Rule 8 of Part 4: test and real properties never meet.
test('Super Admin with an open test account sees the test properties on the website, nobody else does', async ({ page, browser }) => {
  test.skip(!wide(page), 'one size is enough');
  await loginAsAdmin(page);
  const owner = await seedMember('CUSTOMER', 'ACTIVE');
  await seedListing(owner, { status: 'LIVE', daysLive: 0, area: 'Real Road' });
  await page.goto('/app/switch-panel');
  await page.getByRole('region', { name: 'Test properties' }).getByRole('button', { name: 'Add test properties' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Add test properties' }).click();
  await expect(page.getByText(/test properties added|All of them are there already/)).toBeVisible();
  await page.getByRole('region', { name: 'Choose a test account' }).getByRole('button', { name: /^Customer 1/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Open panel' }).click();
  await expect(page.getByRole('region', { name: 'Switch panel', exact: true })).toContainText('Testing: Customer 1');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'New properties' })).toBeVisible();
  const tests = await page.locator('a[href^="/property/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(tests.length).toBeGreaterThan(0);
  await expect(page.getByText('Real Road')).toHaveCount(0);
  const other = await browser.newPage();
  await other.goto('/');
  await expect(other.getByText('Real Road').first()).toBeVisible();
  const real = await other.locator('a[href^="/property/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(real.filter((href) => tests.includes(href))).toEqual([]);
  await other.close();
});
