import { randomUUID } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, randomPhone, seedMember, seedTeam } from './panel-helpers';

const main = (page: Page) => page.getByRole('main');
const another = async (browser: Browser, page: Page) => (await browser.newContext({ viewport: page.viewportSize(), locale: 'en-IN', timezoneId: 'Asia/Kolkata' })).newPage();

// Phase 6.5 (P2 "Lead aur sales"): who asks about a project, given to Sales, a visit in the calendar, a unit for the customer.
test('a customer asks about a project; the owner gives them to Sales, who fixes the visit; the unit is booked for them', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(150_000);
  page.setDefaultTimeout(12_000);
  const tail = randomPhone().slice(-6);
  const post = async (who: Page, path: string, data: object) => {
    const res = await who.request.post(`/api/v1/${path}`, { data, headers: { 'Idempotency-Key': randomUUID() } });
    expect(res.ok(), `${path} ${await res.text()}`).toBe(true);
    return res.text().then((text) => (text ? JSON.parse(text) : null));
  };
  const ownerEmail = await seedMember('BUILDER', 'ACTIVE', undefined, randomPhone(), { name: 'Hitesh Shah' });
  await loginAs(page, ownerEmail);
  const company = `Shanti Homes ${tail}`;
  await post(page, 'builder/company', { name: company, since: 2008, about: null, address: null });
  const name = `Heights ${tail}`;
  const { id } = await post(page, 'builder/projects', { name, kinds: ['FLAT'], stage: 'READY', readyBy: null });
  await post(page, `builder/projects/${id}/save`, { areaText: 'Zanzarda Road', address: 'Near the ring road circle', step: 'check' });
  await post(page, `builder/projects/${id}/units`, { names: ['A-101', 'A-102'], kind: 'FLAT', bhk: 2, area: 950, price: 3850000 });
  await post(page, `builder/projects/${id}/send`, {});
  const admin = await another(browser, page);
  await loginAsAdmin(admin);
  await post(admin, `admin/projects/${id}/approve`, {});
  await admin.context().close();

  const salesEmail = await seedMember('BUILDER', 'ACTIVE', undefined, randomPhone(), { name: 'Kiran Vyas' });
  await seedTeam(ownerEmail, salesEmail, 'SALES');
  const sales = await another(browser, page);
  await loginAs(sales, salesEmail);
  await sales.goto('/app/enquiries');
  await expect(main(sales).getByText('No customer yet')).toBeVisible();

  // A customer finds it on the website and asks.
  const buyer = await another(browser, page);
  await loginAs(buyer, await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Meera Joshi' }));
  await post(buyer, 'customer/answers', { kinds: ['BUYER'], city: 'Junagadh', mode: 'BUY' });
  await buyer.goto(`/projects/${id}`);
  await main(buyer).getByRole('link', { name: 'Call', exact: true }).first().click();
  await buyer.waitForURL('**/app/find/projects/*');
  await expect(main(buyer).getByText(company).first()).toBeVisible();
  const show = buyer.getByRole('button', { name: 'Show the number' });
  await expect(show).toBeEnabled({ timeout: 20_000 });
  await show.click();
  await expect(main(buyer).getByText('You talk to Hitesh Shah')).toBeVisible();
  await expect(main(buyer).getByRole('link', { name: 'Call', exact: true })).toHaveAttribute('href', /^tel:\+91/);

  // The owner reads it and gives them to Sales.
  await page.goto('/app/enquiries');
  await main(page).getByRole('link', { name: /Meera Joshi/ }).first().click();
  await expect(main(page).getByText('Nobody yet')).toBeVisible();
  await main(page).getByRole('button', { name: 'Give', exact: true }).click();
  const card = page.getByRole('dialog');
  await card.getByRole('radio', { name: /Kiran Vyas/ }).click();
  await card.getByRole('button', { name: 'Give', exact: true }).click();
  await expect(page.getByRole('status').getByText('Customer given')).toBeVisible();

  // Sales: "Site visit" of the Plus, for this customer.
  await sales.goto('/app/enquiries?for=visit');
  await main(sales).getByRole('link', { name: /Meera Joshi/ }).first().click();
  const plan = sales.getByRole('dialog');
  await plan.getByRole('group', { name: 'Which day?' }).getByRole('button').nth(1).click();
  await plan.getByRole('button', { name: '11:00 AM' }).click();
  await plan.getByRole('button', { name: 'Send this time' }).click();
  await expect(main(sales).getByText('Waiting for an answer from Meera Joshi.')).toBeVisible();
  await expect(main(sales).getByRole('button', { name: 'Book a unit' })).toHaveCount(0);

  await main(page).getByRole('button', { name: 'Book a unit' }).click();
  await card.getByRole('radio', { name: /A-101/ }).click();
  await card.getByRole('button', { name: 'Yes, book it' }).click();
  await expect(page.getByRole('status').getByText('Unit booked')).toBeVisible();
  await expect(main(page).getByText('A-101')).toBeVisible();

  // The customer says yes and hears nothing of the unit or of who looks after them.
  await buyer.goto('/app/enquiries');
  await main(buyer).getByRole('button', { name: 'I asked' }).click();
  await main(buyer).getByRole('link', { name: new RegExp(name) }).first().click();
  await main(buyer).getByRole('button', { name: 'Yes, this suits me' }).click();
  await expect(main(buyer).getByText('The visit is fixed.')).toBeVisible();
  await expect(main(buyer)).not.toContainText('A-101');
  await buyer.context().close();

  // Somebody who came to the office: Sales writes them down and has them.
  await sales.goto('/app/enquiries/add');
  await sales.getByLabel('Name', { exact: true }).fill('Dinesh Raval');
  const save = main(sales).getByRole('button', { name: 'Save customer' });
  await expect(save).toBeDisabled();
  await sales.getByLabel('Mobile number').fill(randomPhone());
  await save.click();
  await expect(main(sales).getByRole('heading', { name: 'Dinesh Raval' })).toBeVisible();

  // The calendar: the visit stands on its day, with who goes along; a tap opens the customer.
  await page.goto('/app/visits');
  await main(page).getByRole('button', { name: /Visits: 1$/ }).click();
  await expect(main(page).getByText('With Kiran Vyas')).toBeVisible();
  await main(page).getByRole('link', { name: /Meera Joshi/ }).click();
  await expect(main(page).getByRole('heading', { name: 'Meera Joshi' })).toBeVisible();
  await sales.context().close();
});
