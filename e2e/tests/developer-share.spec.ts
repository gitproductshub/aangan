import { randomUUID } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, randomPhone, seedListing, seedMember } from './panel-helpers';

const main = (page: Page) => page.getByRole('main');
const another = async (browser: Browser, page: Page) => (await browser.newContext({ viewport: page.viewportSize(), locale: 'en-IN', timezoneId: 'Asia/Kolkata' })).newPage();
const tickBoth = async (page: Page) => {
  const card = page.getByRole('dialog');
  await expect(card.getByText('From Aangan')).toBeVisible();
  for (const box of await card.getByRole('checkbox').all()) await box.click();
};
/** Broker, commission, once more, the two ticks, send. */
const giveTo = async (page: Page, broker: string) => {
  await main(page).getByLabel('Search by name').fill(broker);
  await main(page).getByRole('button', { name: `Choose: ${broker}` }).click();
  await main(page).getByRole('button', { name: '2%', exact: true }).click();
  await main(page).getByRole('button', { name: 'See it once more' }).click();
  await tickBoth(page);
  await page.getByRole('button', { name: 'Send agreement' }).click();
  await page.waitForURL('**/app/agreements/*');
  return page.url();
};
const accept = async (page: Page, url: string) => {
  await page.goto(url);
  await main(page).getByRole('button', { name: 'Accept' }).click();
  await tickBoth(page);
  await page.getByRole('button', { name: 'Yes, I accept' }).click();
};

// Phase 7.10: a developer gives some plots of his project, and his land for sale, to a broker by agreement.
test('a developer gives some plots and his land to a broker; the broker says yes; what he brings stands under "Brokers"', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(150_000);
  page.setDefaultTimeout(12_000);
  const tail = randomPhone().slice(-6);
  const post = async (who: Page, path: string, data: object) => {
    const res = await who.request.post(`/api/v1/${path}`, { data, headers: { 'Idempotency-Key': randomUUID() } });
    expect(res.ok(), `${path} ${await res.text()}`).toBe(true);
    return res.text().then((text) => (text ? JSON.parse(text) : null));
  };
  const email = await seedMember('DEVELOPER', 'ACTIVE', undefined, randomPhone(), { name: 'Jayesh Vora' });
  await loginAs(page, email);
  const company = `Kesar Land ${tail}`;
  await post(page, 'builder/company', { name: company, since: 1998, about: null, address: null });
  const { id } = await post(page, 'builder/projects', { name: `Kesar Plots ${tail}`, type: 'PLOTTING', kinds: ['PLOT'], stage: 'READY', readyBy: null });
  await post(page, `builder/projects/${id}/save`, { areaText: 'Khamdhrol Road', address: 'Beside the water tank', step: 'check' });
  await post(page, `builder/projects/${id}/units`, { names: ['A-1', 'A-2', 'A-3'], kind: 'PLOT', bhk: null, area: 1800, price: 1600000 });
  await post(page, `builder/projects/${id}/send`, {});
  const admin = await another(browser, page);
  await loginAsAdmin(admin);
  await post(admin, `admin/projects/${id}/approve`, {});
  await admin.context().close();
  const land = await seedListing(email, { status: 'LIVE', typeId: '01992000-0000-7000-8000-000000000104', bhk: null, area: `Vadal Road ${tail}`, price: 8_200_000 });
  const broker = await another(browser, page);
  const name = `Taker ${tail}`;
  await loginAs(broker, await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name }));

  // Two plots of the project. "For all brokers" and work for a vendor stand there too (Phase 8.5, test below).
  await page.goto(`/app/projects/${id}`);
  await expect(main(page).getByRole('link', { name: 'Give to a broker' })).toBeVisible();
  await expect(main(page).getByRole('link', { name: 'Give work to a vendor' })).toBeVisible();
  await main(page).getByRole('link', { name: 'Give to a broker' }).click();
  await main(page).getByRole('radio', { name: /Some plots/ }).click();
  for (const plot of ['A-1', 'A-2']) await main(page).getByRole('button', { name: plot, exact: true }).click();
  await main(page).getByRole('button', { name: 'Choose a broker' }).click();
  const given = await giveTo(page, name);
  await broker.goto(given);
  await expect(main(broker).getByRole('heading', { name: `${company} gives you this project to sell` })).toBeVisible();
  await expect(main(broker).getByText('2 plots: A-1, A-2').first()).toBeVisible();
  await expect(main(broker).getByText('Beside the water tank')).toHaveCount(0);
  await accept(broker, given);
  const plots = main(broker).getByRole('region', { name: 'Units', exact: true });
  await expect(plots.getByText('A-1')).toBeVisible();
  await expect(plots.getByText('A-3')).toHaveCount(0);
  await expect(main(broker).getByText(/The developer sees name and number only when you give them/)).toBeVisible();

  // His land for sale, from its own page.
  await page.goto(`/app/listings/${land}`);
  await main(page).getByRole('link', { name: 'Choose a broker' }).click();
  await page.waitForURL(`**/app/with-broker/${land}`);
  await accept(broker, await giveTo(page, name));
  await page.goto(`/app/listings/${land}`);
  await expect(main(page).getByText(name).first()).toBeVisible();

  // From Home: whom his brokers brought.
  await page.goto('/app');
  await main(page).getByRole('link', { name: /Whom they brought/ }).click();
  await page.waitForURL('**/app/brokers');
  await expect(main(page).getByText(name).first()).toBeVisible();
  await broker.context().close();
});

// Phase 8.5: his project for all brokers at once, and the work on it to a vendor who is found by his shop.
test('a developer offers a project to all brokers and gives work to a shop; both say yes', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(150_000);
  page.setDefaultTimeout(12_000);
  const tail = randomPhone().slice(-6);
  const post = async (who: Page, path: string, data: object) => {
    const res = await who.request.post(`/api/v1/${path}`, { data, headers: { 'Idempotency-Key': randomUUID() } });
    expect(res.ok(), `${path} ${await res.text()}`).toBe(true);
    return res.text().then((text) => (text ? JSON.parse(text) : null));
  };
  await loginAs(page, await seedMember('DEVELOPER', 'ACTIVE', undefined, randomPhone(), { name: 'Jayesh Vora' }));
  const [company, name] = [`Sorath Land ${tail}`, `Sorath Plots ${tail}`];
  await post(page, 'builder/company', { name: company, since: 1998, about: null, address: null });
  const { id } = await post(page, 'builder/projects', { name, type: 'PLOTTING', kinds: ['PLOT'], stage: 'READY', readyBy: null });
  await post(page, `builder/projects/${id}/save`, { areaText: 'Khamdhrol Road', address: 'Beside the water tank', step: 'check' });
  await post(page, `builder/projects/${id}/units`, { names: ['A-1', 'A-2'], kind: 'PLOT', bhk: null, area: 1800, price: 1600000 });
  await post(page, `builder/projects/${id}/send`, {});
  const admin = await another(browser, page);
  await loginAsAdmin(admin);
  await post(admin, `admin/projects/${id}/approve`, {});
  await admin.context().close();

  await page.goto(`/app/projects/${id}`);
  await main(page).getByRole('link', { name: 'Offer to all brokers' }).click();
  await page.waitForURL(`**/app/projects/${id}/open`);
  await main(page).getByRole('radio', { name: /Whole project/ }).click();
  await main(page).getByRole('button', { name: 'Set the terms' }).click();
  await main(page).getByRole('button', { name: '2%', exact: true }).click();
  await main(page).getByRole('button', { name: 'See it once more' }).click();
  await tickBoth(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Offer to all brokers', exact: true }).click();
  await page.waitForURL(`**/app/projects/${id}`);
  await expect(main(page).getByText(/In the Broker Network since/)).toBeVisible();

  const broker = await another(browser, page);
  await loginAs(broker, await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name: `Taker ${tail}` }));
  await broker.goto(`/app/network/projects/${id}`);
  await expect(main(broker).getByText(`Developer: ${company}`)).toBeVisible();
  await main(broker).getByRole('button', { name: 'I am interested' }).click();
  await tickBoth(broker);
  await broker.getByRole('dialog').getByRole('button', { name: 'Yes, I am interested', exact: true }).click();
  await broker.waitForURL('**/app/agreements/*');
  await accept(page, broker.url());
  await expect(main(page).getByRole('heading', { name: 'The agreement is active' })).toBeVisible();
  await broker.context().close();

  // A shop of the kind of work he needs.
  const vendor = await another(browser, page);
  await loginAs(vendor, await seedMember('VENDOR', 'ACTIVE', undefined, randomPhone(), { name: `Kalaben ${tail}` }));
  const shop = `Rangoli ${tail}`;
  await post(vendor, 'vendor/shop', { name: shop, address: 'Zanzarda Road', opensAt: null, closesAt: null, closedDays: [], categoryIds: ['01992000-0000-7000-8000-000000000203'], areaIds: [] });
  await page.goto(`/app/projects/${id}`);
  await main(page).getByRole('link', { name: 'Give work to a vendor' }).click();
  await page.waitForURL(`**/app/projects/${id}/vendors`);
  await main(page).getByRole('combobox').selectOption('01992000-0000-7000-8000-000000000203');
  await main(page).getByLabel('Search a shop or vendor by name').fill(shop);
  await expect(main(page).getByRole('link', { name: `See the shop: ${shop}` })).toBeVisible();
  await main(page).getByRole('button', { name: `Choose: ${shop}` }).click();
  await main(page).getByLabel('The work').fill('The entrance gate, wood and iron.');
  await main(page).getByLabel('Amount in rupees').fill('180000');
  await main(page).getByRole('button', { name: 'See it once more' }).click();
  await tickBoth(page);
  await page.getByRole('button', { name: 'Send agreement' }).click();
  await page.waitForURL('**/app/agreements/*');
  await expect(main(page).getByRole('link', { name: 'See the shop' })).toBeVisible();
  await vendor.goto(page.url());
  await expect(main(vendor).getByRole('heading', { name: `${company} asks you for this work` })).toBeVisible();
  await accept(vendor, page.url());
  await expect(main(vendor).getByText('Beside the water tank')).toBeVisible();
  await vendor.context().close();
});
