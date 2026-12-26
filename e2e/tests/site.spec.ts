import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { codeFor, loginAs, loginAsAdmin, randomPhone, seedListing, seedMember } from './panel-helpers';

// The public website (Part 4; design: Website-LOCKED.dc.html).
const wide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 900;
const menu = (page: Page) => page.getByRole('navigation', { name: 'Main menu' }).filter({ visible: true });
const seen = (page: Page) => page.getByRole('button', { name: 'OK' }).click();

test('the five pages of the website open from its menu; what is not ready says "Coming soon"', { tag: '@pr' }, async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Find your home, plot, land or shop');
  for (const [link, title] of [['Explore', 'Why Aangan'], ['Directory', 'Directory'], ['About', 'About Aangan'], ['Properties', 'properties for Buy'], ['Home', 'Find your home, plot, land or shop']] as const) {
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
  for (const word of ['Hansaben', phone, owner]) expect(html).not.toContain(word);
  await page.getByRole('button', { name: 'Rent', exact: true }).click();
  await page.getByLabel('City or area').fill('Zanzarda');
  await page.getByLabel('Property type').selectOption({ label: 'Shop' });
  await page.getByLabel('Budget').selectOption({ label: 'Under ₹10,000' });
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page).toHaveURL(/\/properties\?for=RENT&q=Zanzarda&type=[0-9a-f-]+&max=10000$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('properties for Rent');
  await expect(page.getByText('“Zanzarda” · Up to ₹10,000')).toBeVisible();
});

// Phase 4.2
test('search: words, kind, order, rent and "More filters"; the address keeps it, also after a reload', { tag: '@pr' }, async ({ page }) => {
  const owner = await seedMember('CUSTOMER', 'ACTIVE');
  const area = `Lane ${randomPhone().slice(-6)}`;
  await seedListing(owner, { status: 'LIVE', daysLive: 0, area, price: 4_500_000 });
  await seedListing(owner, { status: 'LIVE', daysLive: 1, area, price: 2_500_000 });
  await seedListing(owner, { status: 'WAITING', area, price: 2_600_000 });
  await page.goto(`/properties?for=SELL&q=${encodeURIComponent(area)}`);
  await seen(page);
  const cards = page.locator('a[href^="/property/"]');
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText('₹45 L');
  await page.getByLabel('Sort').selectOption({ label: 'Price: low to high' });
  await expect(cards.first()).toContainText('₹25 L');
  await page.getByRole('button', { name: 'More filters (1)' }).click();
  const card = page.getByRole('dialog', { name: 'More filters' });
  await card.getByLabel('Price from').selectOption({ label: '₹30 L' });
  // Back in the middle of it asks first (owner rule 24/12/2026).
  await page.goBack();
  await page.getByRole('button', { name: 'No' }).click();
  await card.getByRole('button', { name: 'Show', exact: true }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('₹45 L');
  await expect(page).toHaveURL(/min=3000000/);
  await page.reload();
  await expect(cards).toHaveCount(1);
  await page.getByRole('button', { name: 'Rent', exact: true }).click();
  await expect(page.getByText('Nothing found')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(/\/properties\?for=RENT$/);
});

test('20 on a page: Next, Previous and Back; the strip of kinds moves by itself and can still be tapped', async ({ page }) => {
  const owner = await seedMember('CUSTOMER', 'ACTIVE');
  const area = `Row ${randomPhone().slice(-6)}`;
  for (let i = 0; i < 21; i++) await seedListing(owner, { status: 'LIVE', daysLive: 0, area, price: 1_000_000 + i * 100_000 });
  await page.goto(`/properties?for=SELL&q=${encodeURIComponent(area)}&sort=CHEAP`);
  await seen(page);
  const cards = page.locator('a[href^="/property/"]');
  await expect(cards).toHaveCount(20);
  await expect(page.getByRole('button', { name: 'Previous' })).toBeDisabled();
  await page.getByRole('link', { name: 'Next' }).click();
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('₹30 L');
  await page.getByRole('link', { name: 'Previous' }).click();
  await expect(cards).toHaveCount(20);
  await page.goBack();
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  // The strip never stands still on a phone: a real finger, not Playwright's wait for "stable".
  const flat = page.getByRole('group', { name: 'Property type' }).getByRole('button', { name: 'Flat', exact: true });
  await flat.dispatchEvent('click');
  await expect(page).toHaveURL(/type=/);
  await expect(flat).toHaveAttribute('aria-pressed', 'true');
});

test('"Near me": the nearest first, and the place never stands in the address', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 21.52, longitude: 70.455 });
  await page.goto('/');
  await page.getByRole('link', { name: 'Find properties near my location' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('properties near you for Buy');
  await expect(page.getByLabel('Sort')).toHaveValue('NEAR');
  expect(page.url()).toMatch(/\/properties\?for=SELL&near=1$/);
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
  // The page of a test property opens here and nowhere else (Phase 4.4).
  await page.goto(tests[0] as string);
  await expect(page.getByRole('link', { name: 'Send enquiry' })).toBeVisible();
  expect((await other.goto(tests[0] as string))?.status()).toBe(404);
  await expect(other.getByRole('heading', { level: 1 })).toHaveText('This property is not open any more');
  await other.close();
});

// Phase 4.3
test('map view: prices on the map, several in one place as one pin; property and Back; the exact place is nowhere', { tag: '@pr' }, async ({ page }) => {
  const owner = await seedMember('CUSTOMER', 'ACTIVE');
  const area = `Map ${randomPhone().slice(-6)}`;
  const alone = await seedListing(owner, { status: 'LIVE', daysLive: 0, area, price: 3_300_000, at: [21.551234, 70.401234] });
  await seedListing(owner, { status: 'LIVE', daysLive: 0, area, price: 4_100_000, at: [21.501234, 70.481234] });
  await seedListing(owner, { status: 'LIVE', daysLive: 0, area, price: 4_200_000, at: [21.501987, 70.481987] });
  await seedListing(owner, { status: 'LIVE', daysLive: 0, area, price: 4_300_000 });
  await page.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') }));
  await page.goto(`/properties?for=SELL&q=${encodeURIComponent(area)}`);
  await seen(page);
  const answer = page.waitForResponse((r) => r.url().includes('/api/v1/site/map?'));
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  const text = await (await answer).text();
  for (const secret of ['21.5512', '70.4012', '21.501', '70.481', 'ownerId', 'address', 'phone']) expect(text).not.toContain(secret);
  const map = page.getByRole('group', { name: 'Map', exact: true });
  await expect(map.getByText('About 500 m around; not the exact place.')).toBeVisible();
  await expect(page.getByText('3 of 4 have a place on the map. The list shows all of them.')).toBeVisible();
  await expect(page).toHaveURL(/view=map$/);
  // Two in one place: a card with both; Back closes only the card.
  await map.getByRole('button', { name: '2 properties' }).click();
  const card = page.getByRole('dialog', { name: '2 properties' });
  await expect(card.getByRole('link')).toHaveCount(2);
  await page.goBack();
  await expect(card).toBeHidden();
  await expect(page).toHaveURL(/view=map$/);
  await map.getByRole('button', { name: /₹33 L$/ }).click();
  await expect(page).toHaveURL(new RegExp(`/property/${alone}$`));
  await page.goBack();
  await expect(map.getByRole('button', { name: /₹33 L$/ })).toBeVisible();
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await expect(page.locator('a[href^="/property/"]')).toHaveCount(4);
});

// Phase 4.4
test('page of a property: from the list and back to it; no word about the owner; Call asks for the login and then opens the same property', { tag: '@pr' }, async ({ page }) => {
  const phone = randomPhone();
  const owner = await seedMember('CUSTOMER', 'ACTIVE', undefined, phone, { name: 'Hansaben Vaghela' });
  const area = `Page ${randomPhone().slice(-6)}`;
  const id = await seedListing(owner, { status: 'LIVE', daysLive: 3, area, price: 4_500_000, at: [21.551234, 70.401234] });
  const results = `/properties?for=SELL&q=${encodeURIComponent(area)}`;
  await page.goto(results);
  await seen(page);
  await page.locator(`a[href="/property/${id}"]`).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`3 BHK Flat, ${area}`);
  await expect(page.getByText('Last confirmed 3 days ago')).toBeVisible();
  await expect(page.getByText('Somewhere in this circle. The exact place is not shown.')).toBeVisible();
  await expect(page).toHaveTitle(`3 BHK Flat, ${area} · ₹45 L | Aangan`);
  await page.getByRole('link', { name: 'Back to results' }).click();
  await expect(page).toHaveURL(results);
  // As WhatsApp reads a link that was sent around; and nothing hidden in the page.
  const html = await (await page.request.get(`/property/${id}`)).text();
  expect(html).toMatch(new RegExp(`property="og:title" content="3 BHK Flat, ${area} · ₹45 L"`));
  for (const word of ['Hansaben', phone, owner, '21.5512', '70.4012']) expect(html).not.toContain(word);

  await page.goto(`/property/${id}`);
  await page.getByRole('link', { name: 'Call', exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
  await loginAs(page, await seedMember('CUSTOMER', 'ACTIVE'));
  // Straight on: the card for the number, then the owner's number (Phase 4.5).
  await expect(page).toHaveURL(new RegExp(`/app/find/${id}$`));
  const show = page.getByRole('dialog', { name: 'Contact the owner' }).getByRole('button', { name: 'Show the number' });
  await expect(show).toBeEnabled({ timeout: 20_000 });
  await show.click();
  await expect(page.getByRole('main').getByRole('link', { name: 'Call' })).toHaveAttribute('href', `tel:+91${phone}`);

  // Logged in, the website says so, still without the number; Save works right there; both stand in "Saved" and "Recently viewed".
  await page.goto(`/property/${id}`);
  await expect(page.getByText('You have asked. The number is open for you.')).toBeVisible();
  await expect(page.locator('body')).not.toContainText(phone);
  await page.getByRole('button', { name: '♡ Save' }).click();
  await expect(page.getByRole('button', { name: '♥ Saved' })).toBeVisible();
  await page.goto('/app/saved');
  await expect(page.locator(`main a[href="/app/find/${id}"]`)).toBeVisible();
  await page.getByRole('button', { name: 'Recently viewed' }).click();
  await expect(page.locator(`main a[href="/app/find/${id}"]`)).toBeVisible();
});

test('for Google: each page has its own name and line; a property its facts; the test link stays out of the search', async ({ page, request }) => {
  const id = await seedListing(await seedMember('CUSTOMER', 'ACTIVE'), { status: 'LIVE', area: 'Google Road', price: 4_500_000 });
  const broken: string[] = [];
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('openstreetmap') && !m.text().includes('ERR_') && broken.push(m.text()));
  const names = new Set<string>();
  for (const path of ['/', '/properties', '/explore', '/about', `/property/${id}`]) {
    await page.goto(path);
    names.add(await page.title());
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.{20}/);
    const own = await page.locator('link[rel="canonical"]').getAttribute('href');
    expect(new URL(own ?? '').pathname).toBe(path);
  }
  expect(names.size).toBe(5);
  const facts = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? '') as Record<string, unknown>;
  expect(facts).toMatchObject({ '@type': 'RealEstateListing', name: '3 BHK Flat, Google Road', offers: { price: 4_500_000, priceCurrency: 'INR' } });
  expect(Object.keys(facts).sort()).toEqual(['@context', '@type', 'about', 'name', 'offers', 'url']);
  expect(broken).toEqual([]);
  expect((await request.get('/')).headers()['x-robots-tag']).toContain('noindex');
  expect((await request.get('/sitemap.xml')).status()).toBe(404);
  expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /app');
});

test('Call without an account: registration, and then the same property with the card for the number', { tag: '@pr' }, async ({ page }) => {
  const id = await seedListing(await seedMember('CUSTOMER', 'ACTIVE'), { status: 'LIVE', area: 'Register Road' });
  await page.goto(`/property/${id}`);
  await page.getByRole('link', { name: 'Call', exact: true }).click();
  const ready = page.waitForResponse(/\/api\/v1\/auth\/register\/prefill/);
  await page.getByRole('link', { name: 'Create account' }).click();
  await ready;
  await page.getByRole('radio', { name: /Customer/ }).click();
  await page.getByRole('checkbox', { name: 'Terms & Conditions' }).click();
  await page.getByRole('checkbox', { name: 'Privacy Policy' }).click();
  const email = `e2e-call-${randomUUID()}@example.com`;
  await page.getByLabel('Full name').fill('Nita Raval');
  await page.getByLabel('Phone number').fill(randomPhone());
  await page.getByLabel('City').fill('Junagadh');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByLabel('Enter the 6-digit code').fill(await codeFor(email));
  await expect(page).toHaveURL(new RegExp(`/app/find/${id}$`));
  await expect(page.getByRole('dialog', { name: 'Contact the owner' })).toBeVisible();
});

test('the own property on the website: no Call, only the way to "My property"', async ({ page }) => {
  const email = await seedMember('CUSTOMER', 'ACTIVE');
  const id = await seedListing(email, { status: 'LIVE', area: 'Own Road' });
  await loginAs(page, email);
  await page.goto(`/property/${id}`);
  await expect(page.getByRole('link', { name: 'Open in My property' })).toHaveAttribute('href', `/app/listings/${id}`);
  await expect(page.getByRole('link', { name: 'Call', exact: true })).toHaveCount(0);
});

test('sold: the page still opens and shows others like it; what is not open any more says so and leads to the list', async ({ page }) => {
  const owner = await seedMember('CUSTOMER', 'ACTIVE');
  const id = await seedListing(owner, { status: 'SOLD', daysLive: 5, area: 'Sold Road' });
  await seedListing(owner, { status: 'LIVE', daysLive: 0, area: 'Other Road', price: 4_600_000 });
  await page.goto(`/property/${id}`);
  await seen(page);
  await expect(page.getByRole('heading', { name: 'This one is sold' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Call', exact: true })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Similar properties' }).getByRole('link').first()).toBeVisible();
  const waiting = await seedListing(owner, { status: 'WAITING', area: 'Waiting Road' });
  expect((await page.goto(`/property/${waiting}`))?.status()).toBe(404);
  await page.getByRole('link', { name: 'See properties' }).click();
  await expect(page).toHaveURL(/\/properties$/);
});
