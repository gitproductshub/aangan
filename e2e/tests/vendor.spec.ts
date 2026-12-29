import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { findLast, loginAs, loginAsAdmin, openLine, randomPhone, seedMember } from './panel-helpers';

// Part 8: the panel of a vendor.
const main = (page: Page) => page.getByRole('main');

// Phase 8.1 (P6 Business profile, category and service area; Web Profiles)
test('a vendor writes about the shop; everybody finds it by its work in the Directory', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  const name = `Kala Interiors ${randomPhone().slice(-6)}`;
  const phone = randomPhone();
  await loginAs(page, await seedMember('VENDOR', 'ACTIVE', undefined, phone, { name: 'Kalaben Rathod' }));
  await main(page).getByRole('link', { name: 'Fill in' }).click();
  await expect(main(page).getByText('Not on the website yet')).toBeVisible();
  await page.getByLabel('Name of your shop').fill(name);
  await page.getByRole('button', { name: 'Interior designer' }).click();
  await page.getByRole('button', { name: 'Furniture' }).click();
  await page.getByLabel('Opens at').selectOption({ label: '9:30\u00a0AM' });
  await page.getByLabel('Closes at').selectOption({ label: '8:00\u00a0PM' });
  await page.getByRole('button', { name: 'Sunday' }).click();
  // Not saved: Back asks first.
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: /^No/ }).click();
  await page.getByRole('button', { name: 'Save shop' }).click();
  await expect(page.getByText('Shop saved')).toBeVisible();
  const address = (await page.getByRole('link', { name: 'See my shop' }).getAttribute('href')) as string;

  const visitor = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await visitor.goto('/directory');
  await visitor.getByRole('button', { name: 'Vendors' }).click();
  const link = visitor.getByRole('link', { name: `View shop: ${name}` });
  const findIt = async () => {
    // Other tests make shops too: it can stand on a later page.
    while (!(await link.isVisible()) && (await visitor.getByRole('link', { name: 'Next' }).count())) await visitor.getByRole('link', { name: 'Next' }).click();
  };
  await visitor.getByLabel('Kind of work').selectOption({ label: 'Furniture' });
  await expect(visitor).toHaveURL(/kind=/);
  await expect(visitor.getByRole('link', { name: /^View shop: / }).first()).toBeVisible();
  await findIt();
  await expect(link).toBeVisible();
  await visitor.getByLabel('Kind of work').selectOption({ label: 'Land surveyor' });
  await expect(link).toHaveCount(0);
  await visitor.goto(address);
  await expect(visitor.getByRole('heading', { level: 1, name })).toBeVisible();
  const hours = visitor.getByRole('region', { name: 'Opening hours' });
  await expect(hours.getByText('9:30\u00a0AM to 8:00\u00a0PM')).toHaveCount(6);
  await expect(hours.getByText('Closed', { exact: true })).toHaveCount(1);
  await expect(visitor.getByText('Whole of Junagadh')).toBeVisible();
  const html = await (await visitor.request.get(address)).text();
  for (const secret of [phone, 'example.com', 'Kalaben Rathod']) expect(html).not.toContain(secret);
  await visitor.goto(`/vendors/${randomUUID()}`);
  await expect(visitor.getByText('This shop is not here now').filter({ visible: true }).first()).toBeVisible();
  await visitor.context().close();
});

// Phase 8.2 (P6 "Product / service photo and rate list", Portfolio)
test('a vendor adds a service with photo and rate and old work; everybody sees them on the page of the shop', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  await loginAs(page, await seedMember('VENDOR', 'ACTIVE', undefined, randomPhone(), { name: 'Kalaben Rathod' }));
  const key = () => ({ 'Idempotency-Key': randomUUID() });
  const { categories } = (await (await page.request.get('/api/v1/vendor/shop')).json()) as { categories: { id: string }[] };
  const shop = { name: `Kala Works ${randomPhone().slice(-6)}`, address: null, opensAt: null, closesAt: null, closedDays: [], categoryIds: [categories[0]?.id], areaIds: [] };
  expect((await page.request.post('/api/v1/vendor/shop', { data: shop, headers: key() })).ok()).toBe(true);
  const picture = { name: 'kitchen.webp', mimeType: 'image/webp', buffer: readFileSync(new URL('../../apps/api/data/test-photos/kitchen.webp', import.meta.url)) };

  await page.goto('/app/services');
  await main(page).getByRole('button', { name: 'Add the first one' }).click();
  const card = page.getByRole('dialog', { name: 'Add service' });
  await card.locator('input[type=file]').setInputFiles(picture);
  await card.getByLabel('Name', { exact: true }).fill('Modular kitchen');
  await card.getByLabel('Rate').fill('1250');
  // Back in the middle of it asks first.
  await page.evaluate(() => history.back());
  await page.getByRole('alertdialog').getByRole('button', { name: /^No/ }).click();
  await card.getByRole('button', { name: 'Sq ft' }).click();
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(main(page).getByText('₹1,250 per sq ft')).toBeVisible();
  await expect(main(page).getByRole('listitem').or(main(page).getByRole('row')).locator('img').first()).toBeVisible();

  await page.goto('/app/old-work');
  await main(page).locator('input[type=file][accept="image/*"][multiple]').first().setInputFiles([picture, { ...picture, name: 'two.webp' }]);
  await expect(main(page).getByText('2 / 30')).toBeVisible();
  await main(page).getByRole('button', { name: 'Photo 2' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).last().click();
  await expect(main(page).getByText('1 / 30')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(main(page).getByText('2 / 30')).toBeVisible();

  const visitor = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  const address = (await main(page).getByRole('link', { name: 'See my shop' }).getAttribute('href')) as string;
  await visitor.goto(address);
  const offers = visitor.getByRole('region', { name: 'Services and rates' });
  await expect(offers.getByRole('heading', { name: 'Modular kitchen' })).toBeVisible();
  await expect(offers.getByText('₹1,250 per sq ft')).toBeVisible();
  await offers.getByRole('button', { name: 'Photo: Modular kitchen' }).click();
  await visitor.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(visitor.getByRole('region', { name: 'Old work' }).getByRole('listitem')).toHaveCount(2);
  await visitor.context().close();
});

// Phase 8.3 (P6 "Customer inquiry", Call and WhatsApp, map; V4-7)
test('a visitor asks a shop, logs in on the way, writes what he needs and gets the number; the vendor sees it at once', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  const vendorPhone = randomPhone();
  await loginAs(page, await seedMember('VENDOR', 'ACTIVE', undefined, vendorPhone, { name: 'Kalaben Rathod' }));
  const { categories } = (await (await page.request.get('/api/v1/vendor/shop')).json()) as { categories: { id: string }[] };
  const name = `Kala Paints ${randomPhone().slice(-6)}`;
  const shop = { name, address: null, opensAt: null, closesAt: null, closedDays: [], categoryIds: [categories[0]?.id], areaIds: [], pin: { lat: 21.5205, lng: 70.4622 } };
  expect((await page.request.post('/api/v1/vendor/shop', { data: shop, headers: { 'Idempotency-Key': randomUUID() } })).ok()).toBe(true);
  const { publicId } = (await (await page.request.get('/api/v1/vendor/shop')).json()) as { publicId: string };

  const customer = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  const customerPhone = randomPhone();
  const email = await seedMember('CUSTOMER', 'ACTIVE', undefined, customerPhone, { name: 'Kiran Joshi' });
  await customer.goto(`/vendors/${publicId}`);
  expect(await customer.content()).not.toContain(vendorPhone.slice(-10));
  await expect(customer.getByRole('region', { name: 'On the map' }).getByRole('link')).toHaveAttribute('href', /21\.5205,70\.4622/);
  await customer.getByRole('region', { name: 'Contact the shop' }).getByRole('link', { name: 'Call' }).click();
  await expect(customer).toHaveURL(/login/);
  await loginAs(customer, email);
  await customer.waitForURL(`**/app/find/vendors/${publicId}`);
  const ask = customer.getByRole('dialog');
  await ask.getByLabel('What do you need?').fill('Paint for two rooms');
  await expect(ask.getByRole('button', { name: 'Show the number' })).toBeEnabled({ timeout: 20_000 });
  await ask.getByRole('button', { name: 'Show the number' }).click();
  await expect(main(customer).locator(`a[href="tel:+91${vendorPhone.slice(-10)}"]`).first()).toBeVisible();
  await expect(main(customer).getByText('Price and payment are only between you and the shop. Aangan is not responsible.')).toBeVisible();

  // His dashboard (Phase 8.8): who waits, who asked last, this month.
  await page.goto('/app');
  await expect(main(page).getByRole('link', { name: /^New enquiries/ })).toContainText('1');
  await expect(main(page).getByRole('link', { name: /^This month/ })).toContainText('last month 0');
  await expect(main(page).getByRole('region', { name: 'Your shop' }).getByRole('link', { name: /^Verified badge/ })).toContainText('Not yet');
  await main(page).getByRole('region', { name: 'Who asked last' }).getByRole('link', { name: /Kiran Joshi/ }).click();
  await expect(main(page).getByText('Paint for two rooms')).toBeVisible();
  await expect(main(page).locator(`a[href="tel:+91${customerPhone.slice(-10)}"]`).first()).toBeVisible();
  await main(page).getByRole('group', { name: 'How far are you?' }).getByRole('button', { name: 'Closed' }).click();
  await expect(page.getByText('Saved').filter({ visible: true }).first()).toBeVisible();
  await page.goto('/app/enquiries');
  await expect(main(page).getByText('Closed', { exact: true }).last()).toBeVisible();
  await customer.goto('/app/enquiries?side=out');
  await expect(main(customer).getByRole('link', { name: new RegExp(name) }).first()).toBeVisible();
  await customer.context().close();
});

// Phase 8.9: they need a painter or an interior too.
test('a broker, a builder and a developer ask a shop themselves; the vendor has all three, each finds his shop again and gives stars', async ({ page, browser, baseURL }) => {
  const [vendorPhone, tail] = [randomPhone(), randomPhone().slice(-6)];
  await loginAs(page, await seedMember('VENDOR', 'ACTIVE', undefined, vendorPhone, { name: 'Kalaben Rathod' }));
  const own = async () => (await (await page.request.get('/api/v1/vendor/shop')).json()) as { publicId: string; categories: { id: string }[] };
  const name = `Kala Lights ${tail}`;
  expect((await page.request.post('/api/v1/vendor/shop', { data: { name, address: null, opensAt: null, closesAt: null, closedDays: [], categoryIds: [(await own()).categories[0]?.id], areaIds: [] }, headers: { 'Idempotency-Key': randomUUID() } })).ok()).toBe(true);
  const { publicId } = await own();
  for (const role of ['BROKER', 'BUILDER', 'DEVELOPER'] as const) {
    const who = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
    await loginAs(who, await seedMember(role, 'ACTIVE', undefined, randomPhone(), { name: `Asks ${role} ${tail}` }));
    await who.goto(`/vendors/${publicId}`);
    await who.getByRole('region', { name: 'Contact the shop' }).getByRole('link', { name: 'Call' }).click();
    await who.waitForURL(`**/app/find/vendors/${publicId}`);
    const ask = who.getByRole('dialog');
    await ask.getByLabel('What do you need?').fill(`Lights for my ${role} office`);
    await expect(ask.getByRole('button', { name: 'Show the number' })).toBeEnabled({ timeout: 20_000 });
    await ask.getByRole('button', { name: 'Show the number' }).click();
    await expect(main(who).locator(`a[href="tel:+91${vendorPhone.slice(-10)}"]`).first()).toBeVisible();
    await who.goto(role === 'DEVELOPER' ? '/app/enquiries?of=asked' : '/app/enquiries');
    if (role !== 'DEVELOPER') await main(who).getByRole('link', { name: /^Shops you asked \(1\)/ }).click();
    await main(who).getByRole('link', { name }).first().click();
    await expect(main(who).getByText(`Lights for my ${role} office`)).toBeVisible();
    await main(who).getByRole('group', { name: 'How was the shop?' }).getByRole('button', { name: '5 of 5 stars' }).click();
    await main(who).getByRole('button', { name: 'Save stars' }).click();
    await expect(who.getByText('Thank you for your stars')).toBeVisible();
    await who.context().close();
  }
  await page.goto('/app/enquiries');
  for (const role of ['BROKER', 'BUILDER', 'DEVELOPER']) await expect(main(page).getByText(`Asks ${role} ${tail}`).first()).toBeVisible();
});

// Phase 8.4 (P6 "Rating and review", "Verified badge")
test('a customer gives stars to a shop; the vendor asks for the badge, Super Admin gives it, everybody sees both', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  const ask = async (who: Page, path: string, data: object) => {
    const res = await who.request.post(`/api/v1/${path}`, { data, headers: { 'Idempotency-Key': randomUUID() } });
    expect(res.ok(), `${path} ${await res.text()}`).toBe(true);
    return res;
  };
  const vendor = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  const [tail, person] = [randomPhone().slice(-6), `Kalaben ${randomPhone().slice(-6)}`];
  await loginAs(vendor, await seedMember('VENDOR', 'ACTIVE', undefined, randomPhone(), { name: person }));
  const own = async () => (await (await vendor.request.get('/api/v1/vendor/shop')).json()) as { publicId: string; categories: { id: string }[] };
  await ask(vendor, 'vendor/shop', { name: `Kala Homes ${tail}`, address: '12, Station Road', opensAt: null, closesAt: null, closedDays: [], categoryIds: [(await own()).categories[0]?.id], areaIds: [] });
  const { publicId } = await own();

  // Three customers asked and say how it was; the third one here with his own taps.
  let customer = page;
  for (const [i, stars] of [5, 4, 5].entries()) {
    customer = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
    await loginAs(customer, await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: `Kiran ${i}` }));
    const { id } = (await (await ask(customer, 'enquiries', { shopId: publicId, captchaToken: 'XXXX.DUMMY.TOKEN.XXXX' })).json()) as { id: string };
    if (i < 2) {
      await ask(customer, `enquiries/${id}/rating`, { stars, points: ['GOOD_WORK'] });
      await customer.context().close();
    } else await customer.goto(`/app/enquiries/${id}`);
  }
  const rate = main(customer).getByRole('group', { name: 'How was the shop?' });
  await rate.getByRole('button', { name: '5 of 5 stars' }).click();
  await main(customer).getByRole('button', { name: 'On time' }).click();
  await main(customer).getByRole('button', { name: 'Save stars' }).click();
  await expect(customer.getByText('Thank you for your stars')).toBeVisible();
  await customer.context().close();

  await vendor.goto('/app/ratings');
  await expect(main(vendor).getByRole('img', { name: '4.7 of 5 stars' })).toBeVisible();
  await vendor.goto('/app/shop');
  await main(vendor).getByRole('button', { name: 'Ask for the badge' }).click();
  await expect(main(vendor).getByText('Being checked')).toBeVisible();

  await loginAsAdmin(page);
  await page.goto('/app/settings');
  await page.getByRole('link', { name: /^Shops to check/ }).click();
  const line = await findLast(page, person);
  await expect(line.getByText(`Kala Homes ${tail}, 12, Station Road`)).toBeVisible();
  await (await openLine(page, line)).getByRole('button', { name: /^Approve/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await expect(line).toBeHidden();
  await expect(main(vendor).getByText('Verified', { exact: true })).toBeVisible();

  const visitor = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await visitor.goto(`/vendors/${publicId}`);
  await expect(visitor.getByRole('article').getByText('Verified', { exact: true })).toBeVisible();
  const said = visitor.getByRole('region', { name: 'What customers say' });
  await expect(said.getByRole('img', { name: '4.7 of 5 stars' })).toBeVisible();
  await expect(said.getByText('Good work')).toBeVisible();
  expect(await visitor.content()).not.toContain('Kiran');
  for (const one of [visitor, vendor]) await one.context().close();
});

// Phase 8.6 (P6 "aapki najdiki service", "Home Setup Package"; V4-7)
test('the page of a property shows the shops near it; a visitor puts a package together, logs in and asks all shops at once', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  const tail = randomPhone().slice(-6);
  const headers = () => ({ 'Idempotency-Key': randomUUID() });
  const vendors: { name: string; phone: string }[] = [];
  for (const [work, name] of [['Interior designer', `Asha Interiors ${tail}`], ['Electric shop', `Vijli House ${tail}`]] as const) {
    const vendor = await (await browser.newContext({ baseURL })).newPage();
    const phone = randomPhone();
    await loginAs(vendor, await seedMember('VENDOR', 'ACTIVE', undefined, phone, { name: 'Kalaben Rathod' }));
    const { categories } = (await (await vendor.request.get('/api/v1/vendor/shop')).json()) as { categories: { id: string; en: string }[] };
    const categoryId = categories.find((c) => c.en === work)?.id;
    expect(categoryId, work).toBeTruthy();
    expect((await vendor.request.post('/api/v1/vendor/shop', { data: { name, address: null, opensAt: null, closesAt: null, closedDays: [], categoryIds: [categoryId], areaIds: [] }, headers: headers() })).ok()).toBe(true);
    vendors.push({ name, phone });
    await vendor.context().close();
  }

  // From the page of a property, when one is open here (other tests make them).
  const { items } = (await (await page.request.get('/api/v1/site/properties?purpose=SELL')).json()) as { items: { id: string; form: string | null; city: { en: string } | null }[] };
  const home = items.find((l) => l.city?.en === 'Junagadh' && l.form !== 'LAND' && l.form !== 'FARM' && l.form !== 'ESTATE');
  if (home) {
    await page.goto(`/property/${home.id}`);
    const near = page.getByRole('region', { name: 'Services near this property' });
    await expect(near.getByRole('listitem').first()).toBeVisible();
    await near.getByRole('link', { name: /Home Setup Package/ }).click();
  } else await page.goto('/home-setup');
  await expect(page.getByRole('heading', { level: 1, name: 'Home Setup Package' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Choose a shop first' })).toBeDisabled();
  for (const [work, { name }] of [['Interior', vendors[0]], ['Electric', vendors[1]]] as [string, { name: string }][]) {
    const step = page.getByRole('region', { name: work, exact: true });
    const all = step.getByRole('button', { name: /^Show all/ });
    if (await all.count()) await all.click();
    const mine = step.getByRole('button', { name: new RegExp(name) });
    // At most 20 of one kind, in turn: with very many shops of other tests it can be left out today.
    await (await mine.count() ? mine : step.getByRole('button').first()).click();
  }
  await page.getByRole('link', { name: 'Ask these 2 shops' }).click();
  await expect(page).toHaveURL(/login/);
  await loginAs(page, await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Kiran Joshi' }));
  await page.waitForURL('**/app/home-setup');
  const ask = page.getByRole('dialog', { name: 'Home Setup Package' });
  await ask.getByLabel('What do you need?').fill('New 2 BHK flat, ready in March');
  await expect(ask.getByRole('button', { name: 'Show the numbers' })).toBeEnabled({ timeout: 20_000 });
  await ask.getByRole('button', { name: 'Show the numbers' }).click();
  await expect(main(page).getByRole('heading', { name: 'Your shops are asked' })).toBeVisible();
  await expect(main(page).locator('a[href^="tel:+91"]').first()).toBeVisible();
  await main(page).getByRole('link', { name: 'All my enquiries' }).click();
  // On a computer a line has two links: the name and the arrow.
  await expect(page).toHaveURL(/\/app\/enquiries/);
  const asked = async () => new Set(await main(page).locator('a[href^="/app/enquiries/"]').evaluateAll((all) => all.map((a) => a.getAttribute('href')))).size;
  await expect.poll(asked).toBe(2);
  await main(page).locator('a[href^="/app/enquiries/"]').first().click();
  await expect(main(page).getByText('New 2 BHK flat, ready in March')).toBeVisible();
});

// Phase 8.7 (P6 Plan aur billing; V3-11, V5-22)
test('free days of a vendor: the plan page says what is open; when they are over only the plan screen, and the shop is gone from the website', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  const seeded = await seedMember('VENDOR', 'DEMO', 5, randomPhone(), { name: 'Kalaben Rathod' });
  await loginAs(page, seeded);
  const shop = (await (await page.request.get('/api/v1/vendor/shop')).json()) as { categories: { id: string; en: string }[] };
  await page.request.post('/api/v1/vendor/shop', { headers: { 'Idempotency-Key': randomUUID(), origin: baseURL ?? '' }, data: { name: 'Kala Trial', address: null, opensAt: null, closesAt: null, closedDays: [], pin: null, categoryIds: [shop.categories.find((c) => c.en === 'Furniture')?.id], areaIds: [] } });
  await page.goto('/app');
  await main(page).getByRole('link', { name: /^Plan and bills/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Plan and bills' })).toBeVisible();
  await expect(main(page)).toContainText('5 days left');
  await expect(main(page).getByText('Featured, and higher up near a property: with a plan')).toBeVisible();
  await expect(main(page).getByText('No bill yet')).toBeVisible();
  const { publicId } = (await (await page.request.get('/api/v1/vendor/shop')).json()) as { publicId: string };
  const visitor = await (await browser.newContext({ baseURL })).newPage();
  expect((await visitor.goto(`/vendors/${publicId}`))?.status()).toBe(200);
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(`UPDATE users SET demo_ends_at = now() - interval '1 minute' WHERE id = (SELECT user_id FROM vendor_shops WHERE id = $1)`, [publicId]);
  await db.end();
  await page.goto('/app/enquiries');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your demo has ended');
  await expect(page.getByRole('navigation')).toHaveCount(0);
  expect((await visitor.request.get(`/api/v1/site/vendors/${publicId}`)).status()).toBe(404);
});
