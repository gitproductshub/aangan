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

// Phase 6.8 (V4-2 "Builder -> Vendor", P6): the work on a project, its price, both say yes; a vendor never sees units.
test('work on a project to a vendor: words and price first, the page of the project after the yes, over at once when it ends', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(150_000);
  page.setDefaultTimeout(12_000);
  const tail = randomPhone().slice(-6);
  const post = async (who: Page, path: string, data: object) => {
    const res = await who.request.post(`/api/v1/${path}`, { data, headers: { 'Idempotency-Key': randomUUID() } });
    expect(res.ok(), `${path} ${await res.text()}`).toBe(true);
    return res.text().then((text) => (text ? JSON.parse(text) : null));
  };
  await loginAs(page, await seedMember('BUILDER', 'ACTIVE', undefined, randomPhone(), { name: 'Hitesh Shah' }));
  const company = `Kesari Homes ${tail}`;
  await post(page, 'builder/company', { name: company, since: 2008, about: null, address: null });
  const name = `Kesari Heights ${tail}`;
  const { id } = await post(page, 'builder/projects', { name, kinds: ['FLAT'], stage: 'READY', readyBy: null });
  await post(page, `builder/projects/${id}/save`, { areaText: 'Zanzarda Road', address: 'Near the ring road circle', step: 'check' });
  await post(page, `builder/projects/${id}/units`, { names: ['Zed-77'], kind: 'FLAT', bhk: 2, area: 950, price: 3850000 });
  await post(page, `builder/projects/${id}/send`, {});
  const admin = await another(browser, page);
  await loginAsAdmin(admin);
  await post(admin, `admin/projects/${id}/approve`, {});
  await admin.context().close();
  const vendor = await another(browser, page);
  await loginAs(vendor, await seedMember('VENDOR', 'ACTIVE', undefined, randomPhone(), { name: `Kalaben ${tail}` }));

  await page.goto(`/app/projects/${id}`);
  // The page for everybody can be sent (P2 "Project advertisement / promotion").
  const link = decodeURIComponent((await main(page).getByRole('region', { name: 'Show it to more people' }).getByRole('link', { name: 'Send on WhatsApp' }).getAttribute('href')) ?? '');
  expect(link).toContain(`/projects/${id}`);
  await main(page).getByRole('link', { name: 'Give work to a vendor' }).click();
  await page.waitForURL(`**/app/projects/${id}/vendors`);
  await main(page).getByLabel('Search a shop or vendor by name').fill(`Kalaben ${tail}`);
  await main(page).getByRole('button', { name: `Choose: Kalaben ${tail}` }).click();
  await main(page).getByLabel('The work').fill('Kitchen and wardrobes for 12 flats.');
  await expect(main(page).getByRole('button', { name: 'See it once more' })).toBeDisabled();
  await main(page).getByLabel('Amount in rupees').fill('450000');
  await main(page).getByRole('button', { name: 'See it once more' }).click();
  await tickBoth(page);
  await page.getByRole('button', { name: 'Send agreement' }).click();
  await page.waitForURL('**/app/agreements/*');
  const url = page.url();

  await vendor.goto('/app');
  await main(vendor).getByRole('link', { name: /^My agreements/ }).click();
  await main(vendor).getByText(name).first().click();
  if (await vendor.getByRole('dialog').isVisible()) await vendor.getByRole('dialog').getByRole('link').first().click();
  await vendor.waitForURL(url);
  await expect(main(vendor).getByRole('heading', { name: `${company} asks you for this work` })).toBeVisible();
  await expect(main(vendor).getByText('4,50,000').first()).toBeVisible();
  expect(await vendor.content()).not.toContain('Near the ring road circle');
  await main(vendor).getByRole('button', { name: 'Accept' }).click();
  await tickBoth(vendor);
  await vendor.getByRole('button', { name: 'Yes, I accept' }).click();
  await expect(main(vendor).getByText('Near the ring road circle')).toBeVisible();
  expect(await vendor.content()).not.toContain('Zed-77');
  expect(await (await vendor.request.get(`/api/v1/agreements/${url.split('/').pop()}`)).text()).not.toContain('Zed-77');

  await page.goto(`/app/projects/${id}`);
  await expect(main(page).getByRole('region', { name: 'With vendors' }).getByRole('link', { name: new RegExp(`Kalaben ${tail}`) })).toBeVisible();
  await page.goto(url);
  await main(page).getByRole('button', { name: 'End it' }).click();
  await page.getByRole('dialog').getByLabel('Reason').fill('The work is done');
  await page.getByRole('dialog').getByRole('button', { name: 'End it' }).click();
  await expect(main(page).getByRole('heading', { name: 'This agreement is over' })).toBeVisible();
  await vendor.reload();
  await expect(main(vendor).getByRole('heading', { name: 'This agreement is over' })).toBeVisible();
  await expect(main(vendor).getByText('Near the ring road circle')).toHaveCount(0);
  await vendor.context().close();
});
