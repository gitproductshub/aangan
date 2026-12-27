import { randomUUID } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, randomPhone, seedMember, seedTeam } from './panel-helpers';

const main = (page: Page) => page.getByRole('main');
const part = (page: Page, name: string | RegExp) => page.getByRole('region', { name });
const another = async (browser: Browser, page: Page) => (await browser.newContext({ viewport: page.viewportSize(), locale: 'en-IN', timezoneId: 'Asia/Kolkata' })).newPage();
const post = async (page: Page, path: string, data: object) => {
  const res = await page.request.post(`/api/v1/${path}`, { data, headers: { 'Idempotency-Key': randomUUID() } });
  expect(res.ok(), `${path} ${await res.text()}`).toBe(true);
  return res.text().then((text) => (text ? JSON.parse(text) : null));
};

// Phase 6.9 (P2 "Sales report", "Plan aur billing", owner rule: dashboard at the end of the Part): real numbers, and Sales only his own.
test('dashboard and sales report of a builder: units, what was sold, who came; Sales sees only his own; plan and bills', { tag: '@pr' }, async ({ page, browser }, info) => {
  test.setTimeout(150_000);
  page.setDefaultTimeout(12_000);
  const tail = randomPhone().slice(-6);
  const owner = await seedMember('BUILDER', 'ACTIVE', undefined, randomPhone(), { name: 'Hitesh Shah' });
  await loginAs(page, owner);
  // Without a company there is nothing to count: only the first step.
  await expect(main(page).getByText('Your company on Aangan')).toBeVisible();
  await expect(page.getByText('Your dashboard is ready')).toHaveCount(0);
  await expect(part(page, 'Units')).toHaveCount(0);

  const company = `Kesari Homes ${tail}`;
  await post(page, 'builder/company', { name: company, since: 2008, about: null, address: null });
  const name = `Kesari Heights ${tail}`;
  const { id } = await post(page, 'builder/projects', { name, kinds: ['FLAT'], stage: 'READY', readyBy: null });
  await post(page, `builder/projects/${id}/save`, { areaText: 'Zanzarda Road', address: 'Near the ring road circle', step: 'check' });
  await post(page, `builder/projects/${id}/units`, { names: ['A-101', 'A-102', 'A-103', 'A-104'], kind: 'FLAT', bhk: 2, area: 950, price: 4_500_000 });
  await page.reload();
  await expect(part(page, 'Units')).toContainText('No project is Live yet');
  await post(page, `builder/projects/${id}/send`, {});
  const admin = await another(browser, page);
  await loginAsAdmin(admin);
  await post(admin, `admin/projects/${id}/approve`, {});
  await admin.context().close();

  const kiran = await seedMember('BUILDER', 'ACTIVE', undefined, randomPhone(), { name: 'Kiran Vyas' });
  await seedTeam(owner, kiran, 'SALES');
  const people = (await (await page.request.get('/api/v1/builder/leads/people')).json()) as { id: string; name: string }[];
  const to = people.find((p) => p.name === 'Kiran Vyas')?.id ?? null;
  const his = await post(page, 'builder/leads', { projectId: id, name: 'Meena Solanki', phone: randomPhone(), to });
  await post(page, 'builder/leads', { projectId: id, name: 'Zaver Malaviya', phone: randomPhone(), to: null });
  const { items } = (await (await page.request.get(`/api/v1/builder/projects/${id}/units?limit=50`)).json()) as { items: { id: string; name: string }[] };
  const unit = (n: string) => items.find((u) => u.name === n)?.id ?? '';
  await post(page, `builder/leads/${his.id}/unit`, { unitId: unit('A-101') });
  await post(page, `builder/projects/${id}/units/${unit('A-101')}/status`, { from: 'BOOKED', to: 'SOLD' });
  await post(page, `builder/projects/${id}/units/${unit('A-102')}/status`, { from: 'AVAILABLE', to: 'BOOKED' });

  await page.reload();
  await expect(part(page, 'Units')).toContainText('2 of 4 are free');
  await expect(part(page, 'Sold in 6 months')).toContainText('₹45 L');
  await expect(part(page, 'Newest customers').getByRole('link', { name: /Zaver Malaviya/ })).toBeVisible();
  await main(page).getByRole('link', { name: /^Not given yet/ }).click();
  await expect(main(page).getByText('Zaver Malaviya').first()).toBeVisible();
  await expect(main(page).getByText('Meena Solanki')).toHaveCount(0);
  await page.goBack();
  await part(page, 'Sold in 6 months').getByRole('link', { name: 'Sales report' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sales report' })).toBeVisible();
  await expect(part(page, 'By person').getByRole('listitem').filter({ hasText: 'Kiran Vyas' })).toContainText('1 sold');
  await expect(part(page, 'Where the customers came from')).toContainText('Written down by the team');
  if (info.project.name === 'desktop') await expect(main(page).getByRole('row').last()).toContainText('₹45 L');
  await page.goto('/app/plan');
  await expect(main(page)).toContainText('No bill yet');

  // The page of the company on the website counts it too (V3-6), without a name of anybody.
  const { publicId } = (await (await page.request.get('/api/v1/builder/company')).json()) as { publicId: string };
  await page.goto(`/builders/${publicId}`);
  await expect(main(page).locator('dl div').filter({ hasText: 'Units sold' })).toContainText('1');
  await expect(main(page).getByText('Kiran Vyas')).toHaveCount(0);

  // Sales: his customer, no sum of the company, no report.
  const sales = await another(browser, page);
  await loginAs(sales, kiran);
  await expect(part(sales, 'Newest customers').getByRole('link', { name: /Meena Solanki/ })).toBeVisible();
  await expect(sales.getByText('Zaver Malaviya')).toHaveCount(0);
  await expect(part(sales, 'Sold in 6 months')).toHaveCount(0);
  await sales.goto('/app/reports');
  await expect(sales).toHaveURL(/\/app$/);
  await sales.goto('/app/plan');
  await expect(main(sales)).toContainText('The plan is with the owner');
  await sales.context().close();
});
