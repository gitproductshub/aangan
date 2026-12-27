import { randomUUID } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, randomPhone, seedMember } from './panel-helpers';

const main = (page: Page) => page.getByRole('main');
const another = async (browser: Browser, page: Page) => (await browser.newContext({ viewport: page.viewportSize(), locale: 'en-IN', timezoneId: 'Asia/Kolkata' })).newPage();
const post = async (who: Page, path: string, data: object) => {
  const res = await who.request.post(`/api/v1/${path}`, { data, headers: { 'Idempotency-Key': randomUUID() } });
  expect(res.ok(), `${path} ${await res.text()}`).toBe(true);
  return res.text().then((text) => (text ? JSON.parse(text) : null));
};
const tickBoth = async (page: Page) => {
  const card = page.getByRole('dialog');
  await expect(card.getByText('From Aangan')).toBeVisible();
  for (const box of await card.getByRole('checkbox').all()) await box.click();
};
const yes = async (page: Page, name: string) => page.getByRole('dialog').getByRole('button', { name, exact: true }).click();

// Phase 6.7 (V4-2, V3-8, V3-9, P2 "kis broker ne kitni lead / deal"): from "all brokers" to the commission.
test('a project for all brokers: interested, the builder says yes, a customer registered, given, sold, commission written down by both', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(170_000);
  page.setDefaultTimeout(12_000);
  const tail = randomPhone().slice(-6);
  const company = `Shanti Homes ${tail}`;
  const name = `Heights ${tail}`;
  await loginAs(page, await seedMember('BUILDER', 'ACTIVE', undefined, randomPhone(), { name: 'Hitesh Shah' }));
  await post(page, 'builder/company', { name: company, since: 2008, about: null, address: null });
  const { id } = await post(page, 'builder/projects', { name, kinds: ['FLAT'], stage: 'READY', readyBy: null });
  await post(page, `builder/projects/${id}/save`, { areaText: 'Zanzarda Road', address: 'Near the ring road circle', step: 'check' });
  await post(page, `builder/projects/${id}/units`, { names: ['A-101', 'A-102'], kind: 'FLAT', bhk: 2, area: 950, price: 4_000_000 });
  await post(page, `builder/projects/${id}/send`, {});
  const admin = await another(browser, page);
  await loginAsAdmin(admin);
  await post(admin, `admin/projects/${id}/approve`, {});
  await admin.context().close();

  // To all brokers, terms once.
  await page.goto(`/app/projects/${id}`);
  await main(page).getByRole('link', { name: 'Offer to all brokers' }).click();
  await page.waitForURL(`**/app/projects/${id}/open`);
  await main(page).getByRole('radio', { name: /Whole project/ }).click();
  await main(page).getByRole('button', { name: 'Set the terms' }).click();
  await main(page).getByRole('button', { name: '2%', exact: true }).click();
  await main(page).getByRole('button', { name: 'See it once more' }).click();
  await tickBoth(page);
  await yes(page, 'Offer to all brokers');
  await page.waitForURL(`**/app/projects/${id}`);
  await expect(main(page).getByText(/In the Broker Network since/)).toBeVisible();

  // A broker finds it and is interested; nothing opens yet.
  const broker = await another(browser, page);
  broker.setDefaultTimeout(12_000);
  await loginAs(broker, await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name: `Taker ${tail}` }));
  await broker.goto('/app/network');
  await main(broker).getByRole('button', { name: 'Projects', exact: true }).click();
  await main(broker).getByRole('link', { name: new RegExp(name) }).click();
  await broker.waitForURL(`**/app/network/projects/${id}`);
  await expect(main(broker).getByText(`Builder: ${company}`)).toBeVisible();
  await main(broker).getByRole('button', { name: 'I am interested' }).click();
  await tickBoth(broker);
  await yes(broker, 'Yes, I am interested');
  await broker.waitForURL('**/app/agreements/*');
  const url = broker.url();
  await expect(main(broker).getByRole('region', { name: 'My customers for this project' })).toHaveCount(0);

  await page.goto(url);
  await expect(main(page).getByRole('heading', { name: `Taker ${tail} would like to sell your project` })).toBeVisible();
  await expect(main(page).getByRole('button', { name: 'Ask for a change' })).toHaveCount(0);
  await main(page).getByRole('button', { name: 'Accept' }).click();
  await tickBoth(page);
  await yes(page, 'Yes, I accept');
  await expect(main(page).getByRole('heading', { name: 'The agreement is active' })).toBeVisible();

  // Registered by the broker, then given: only now the builder reads the name.
  const customer = 'Zaver Malaviya';
  await post(broker, 'broker/customers', { name: customer, phone: randomPhone(), purpose: 'SELL', typeId: null, areaText: null, bhk: null, max: null });
  await broker.goto(url);
  const mine = main(broker).getByRole('region', { name: 'My customers for this project' });
  await mine.getByRole('button', { name: 'Register a customer' }).click();
  await broker.getByRole('radio', { name: new RegExp(customer) }).click();
  await yes(broker, 'Register');
  await expect(mine.getByText('Only you see them')).toBeVisible();
  await page.goto('/app/enquiries');
  await expect(main(page).getByText('No customer yet')).toBeVisible();
  await mine.getByRole('button', { name: `Give to builder: ${customer}` }).click();
  await yes(broker, 'Give to builder');
  await expect(mine.getByText(/Given on/)).toBeVisible();
  await page.reload();
  await expect(main(page).getByText(customer).first()).toBeVisible();
  await expect(main(page).getByText(new RegExp(`From broker Taker ${tail}`)).first()).toBeVisible();

  // Booked for them and sold: the commission stands there by itself.
  const [lead] = (await (await page.request.get('/api/v1/builder/leads?limit=10')).json()).items as { id: string }[];
  const [unit] = ((await (await page.request.get(`/api/v1/builder/projects/${id}/units?limit=50`)).json()).items as { id: string; name: string }[]).filter((u) => u.name === 'A-101');
  await post(page, `builder/leads/${lead?.id}/unit`, { unitId: unit?.id });
  await post(page, `builder/projects/${id}/units/${unit?.id}/status`, { from: 'BOOKED', to: 'SOLD' });
  await page.goto('/app/brokers');
  await expect(main(page).getByText(`Taker ${tail}`)).toBeVisible();
  await main(page).getByRole('button', { name: /Still to pay/ }).click();
  await main(page).getByRole('button', { name: `View: ${name} A-101` }).click();
  await expect(page.getByRole('dialog').getByText('₹80,000')).toBeVisible();
  await yes(page, 'I have paid');
  await yes(page, 'I have paid');
  await expect(main(page).getByText('Nothing here')).toBeVisible();

  await broker.goto(url);
  const deals = main(broker).getByRole('region', { name: 'Units sold and commission' });
  await expect(deals.getByText('Unit A-101')).toBeVisible();
  await deals.getByRole('button', { name: 'Commission came' }).click();
  await yes(broker, 'Commission came');
  await expect(deals.getByText('Settled')).toBeVisible();

  // Out of the network: nobody new finds it, who has it keeps it.
  await page.goto(`/app/projects/${id}`);
  await main(page).getByRole('button', { name: 'Take it out' }).click();
  await yes(page, 'Take it out');
  await expect(main(page).getByRole('link', { name: 'Offer to all brokers' })).toBeVisible();
  await broker.goto(`/app/network/projects/${id}`);
  await broker.waitForURL('**/app/network');
  await broker.goto(url);
  await expect(main(broker).getByRole('heading', { name: 'The agreement is active' })).toBeVisible();
  await broker.context().close();
});
