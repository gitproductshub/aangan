import { randomUUID } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, randomPhone, seedMember } from './panel-helpers';

const main = (page: Page) => page.getByRole('main');
const another = async (browser: Browser, page: Page) => (await browser.newContext({ viewport: page.viewportSize(), locale: 'en-IN', timezoneId: 'Asia/Kolkata' })).newPage();
const tickBoth = async (page: Page) => {
  const card = page.getByRole('dialog');
  await expect(card.getByText('From Aangan')).toBeVisible();
  for (const box of await card.getByRole('checkbox').all()) await box.click();
};

// Phase 6.6 (P2 "Broker ko Project Share", V4-2): some units of a project to a broker, for a commission on each.
test('some units to a broker: nothing open before the yes, then the units as they stand; deleted = over at once', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(150_000);
  page.setDefaultTimeout(12_000);
  const tail = randomPhone().slice(-6);
  const post = async (who: Page, path: string, data: object) => {
    const res = await who.request.post(`/api/v1/${path}`, { data, headers: { 'Idempotency-Key': randomUUID() } });
    expect(res.ok(), `${path} ${await res.text()}`).toBe(true);
    return res.text().then((text) => (text ? JSON.parse(text) : null));
  };
  await loginAs(page, await seedMember('BUILDER', 'ACTIVE', undefined, randomPhone(), { name: 'Hitesh Shah' }));
  const company = `Shanti Homes ${tail}`;
  await post(page, 'builder/company', { name: company, since: 2008, about: null, address: null });
  const name = `Heights ${tail}`;
  const { id } = await post(page, 'builder/projects', { name, kinds: ['FLAT'], stage: 'READY', readyBy: null });
  await post(page, `builder/projects/${id}/save`, { areaText: 'Zanzarda Road', address: 'Near the ring road circle', step: 'check' });
  await post(page, `builder/projects/${id}/units`, { names: ['A-101', 'A-102', 'A-103'], kind: 'FLAT', bhk: 2, area: 950, price: 3850000 });
  await post(page, `builder/projects/${id}/send`, {});
  const admin = await another(browser, page);
  await loginAsAdmin(admin);
  await post(admin, `admin/projects/${id}/approve`, {});
  await admin.context().close();
  const broker = await another(browser, page);
  await loginAs(broker, await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name: `Taker ${tail}` }));

  await page.goto(`/app/projects/${id}`);
  await main(page).getByRole('link', { name: 'Give to a broker' }).click();
  await page.waitForURL(`**/app/projects/${id}/brokers`);
  await main(page).getByRole('radio', { name: /Some units/ }).click();
  await main(page).getByRole('button', { name: 'A-101' }).click();
  await main(page).getByRole('button', { name: 'A-102' }).click();
  await main(page).getByRole('button', { name: 'Choose a broker' }).click();
  await main(page).getByLabel('Search by name').fill(`Taker ${tail}`);
  await main(page).getByRole('button', { name: `Choose: Taker ${tail}` }).click();
  await main(page).getByRole('button', { name: '2%', exact: true }).click();
  await main(page).getByRole('button', { name: 'See it once more' }).click();
  await tickBoth(page);
  await page.getByRole('button', { name: 'Send agreement' }).click();
  await page.waitForURL('**/app/agreements/*');
  const url = page.url();
  const link = decodeURIComponent((await main(page).getByRole('link', { name: 'Send on WhatsApp' }).getAttribute('href')) ?? '');
  expect(link).not.toMatch(/Heights|Shanti|A-10/);

  await broker.goto(url);
  await expect(main(broker).getByRole('heading', { name: `${company} gives you this project to sell` })).toBeVisible();
  await expect(main(broker).getByText('2 units: A-101, A-102').first()).toBeVisible();
  expect(await broker.content()).not.toContain('Near the ring road circle');
  await main(broker).getByRole('button', { name: 'Accept' }).click();
  await tickBoth(broker);
  await broker.getByRole('button', { name: 'Yes, I accept' }).click();
  const units = main(broker).getByRole('region', { name: 'Units', exact: true });
  await expect(units.getByText('A-101')).toBeVisible();
  await expect(units.getByText('A-103')).toHaveCount(0);
  await expect(main(broker).getByText('Near the ring road circle')).toBeVisible();

  // Booked by the builder: the broker reads it.
  const list = (await (await page.request.get(`/api/v1/builder/projects/${id}/units?limit=50`)).json()).items as { id: string; name: string }[];
  await post(page, `builder/projects/${id}/units/${list.find((u) => u.name === 'A-101')?.id}/status`, { from: 'AVAILABLE', to: 'BOOKED' });
  await broker.reload();
  await expect(units.getByText('A-102')).toBeVisible();
  await expect(units.getByText('A-101')).toHaveCount(0);
  await units.getByRole('button', { name: 'All' }).click();
  await expect(units.getByText('Booked')).toBeVisible();
  await broker.goto('/app/given');
  await main(broker).getByRole('button', { name: 'Projects' }).click();
  await expect(main(broker).getByRole('link', { name: new RegExp(name) })).toBeVisible();

  await page.goto(`/app/projects/${id}`);
  await expect(main(page).getByRole('link', { name: new RegExp(`Taker ${tail}`) })).toBeVisible();
  await main(page).getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await page.waitForURL('**/app/projects');
  await broker.goto(url);
  await expect(main(broker).getByRole('heading', { name: 'This agreement is over' })).toBeVisible();
  await expect(main(broker).getByText('The project was deleted.')).toBeVisible();
  await expect(units).toHaveCount(0);
  await broker.context().close();
});
