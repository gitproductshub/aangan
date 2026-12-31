import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { loginAs, loginAsAdmin, seedListing, seedMember } from './panel-helpers';

const LIMITS = { properties: 25, leads: 1, photos: 15, videoMinutes: 4 };
/** The page is as wide as the screen: nothing hangs out at the side. */
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

// Phase 11.1 (P1 "Subscription aur Payment"): Super Admin changes a plan; the member sees his own and how much is used; a customer over the number waits.
test('plans: Super Admin changes one and puts it back; a broker sees his plan; one customer too many waits', { tag: '@pr' }, async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  // Each size its own plan: both run at the same time.
  const [role, tier, price] = info.project.name === 'phone' ? (['Vendor', 'Normal', 599] as const) : (['Developer', 'Premium', 699] as const);
  await loginAsAdmin(page);
  await page.goto('/app/settings');
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'Plans and prices', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/settings\/plans$/);
  await main.getByRole('group', { name: 'Whose plans' }).getByRole('button', { name: role }).click();
  if (info.project.name === 'phone') await main.getByRole('button', { name: tier, exact: true }).click();
  await expect(main.getByText(`₹${price}`)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await main.getByRole('link', { name: info.project.name === 'phone' ? 'Change plan' : `Change plan: ${tier}` }).click();
  await expect(page).toHaveURL(new RegExp(`/plans/${role.toLowerCase()}/${tier.toLowerCase()}$`));
  await expect(main.getByText('These are the default settings.')).toBeVisible();
  await main.getByLabel(/^Price/).fill(String(price + 50));
  // Phase 11.2: what the plan has.
  const [what, about] = role === 'Vendor' ? ['Old work', /^Old work/] : ['Reports', /^Reports/];
  await main.getByRole('checkbox', { name: about }).click();
  await main.getByRole('button', { name: 'Save plan' }).click();
  const card = page.getByRole('dialog');
  await expect(card.getByText(new RegExp(`₹${price} → ₹${price + 50}`))).toBeVisible();
  await expect(card.getByText(new RegExp(`${what}: In it → Not in it`))).toBeVisible();
  await card.getByRole('textbox', { name: 'Reason' }).fill('A better price');
  await card.getByRole('button', { name: 'Save plan' }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole('status').getByText(tier)).toBeVisible();
  await main.getByRole('button', { name: 'Reset to default' }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Reason' }).fill('As it was');
  await page.getByRole('dialog').getByRole('button', { name: 'Reset to default' }).click();
  await expect(main.getByText('These are the default settings.')).toBeVisible();
  await page.goto('/app/settings/activity');
  await expect(main.getByText('Plan changed').first()).toBeVisible();

  const email = await seedMember('BROKER', 'ACTIVE', undefined, undefined, { name: 'Kiran Mehta' });
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const { id } = (await db.query('SELECT id FROM users WHERE email = $1', [email])).rows[0] as { id: string };
  await db.query(`INSERT INTO subscriptions (user_id, role, tier, terms, starts_at, ends_at) VALUES ($1, 'BROKER', 'BASIC', $2, now(), now() + interval '30 days')`, [id, { name: { en: 'Basic', hi: 'Basic', gu: 'Basic' }, price: 499, days: 30, limits: LIMITS, features: ['customers', 'diary'] }]);
  const listing = await seedListing(email, { status: 'LIVE' });
  for (const name of ['Asha Vyas', 'Bharat Joshi']) {
    const from = (await db.query('SELECT id FROM users WHERE email = $1', [await seedMember('CUSTOMER', 'ACTIVE', undefined, undefined, { name })])).rows[0] as { id: string };
    await db.query(`INSERT INTO enquiries (id, listing_id, from_id, to_id, updated_at) VALUES (gen_random_uuid(), $1, $2, $3, now())`, [listing, from.id, id]);
  }
  await db.end();
  const his = await browser.newPage();
  await loginAs(his, email);
  await his.goto('/app/plan');
  await expect(his.getByRole('main').getByText('1 of 1')).toBeVisible();
  await expect(his.getByText('Customers who wait: 1')).toBeVisible();
  expect(await fits(his)).toBe(true);
  // What his plan does not have is locked, and the page says where it is.
  await expect(his.getByText('In Normal, Premium').first()).toBeVisible();
  await his.goto('/app/deals');
  await expect(his.getByText('This is in the plan: Normal, Premium.')).toBeVisible();
  await expect(his.getByRole('main').getByRole('link', { name: 'See plans' })).toHaveAttribute('href', '/app/plan');
  expect(await fits(his)).toBe(true);
  await his.goto('/app/enquiries');
  await expect(his.getByRole('main').getByText('Asha Vyas')).toBeVisible();
  await expect(his.getByRole('main').getByText('Bharat Joshi')).toHaveCount(0);
  await his.getByRole('main').getByRole('link').filter({ hasText: 'New customer' }).first().click();
  await expect(his.getByRole('link', { name: 'See my plan' })).toBeVisible();
  await his.close();
});
