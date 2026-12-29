import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { firstTeamLogin, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 9.7 (P7 "Listing"): staff decide, put right, hide, and put a property in for a member.

const main = (page: Page) => page.getByRole('main');

test('staff approve, refuse with a ready reason, put a Live one right, hide and show it; and put one in for a member', { tag: '@pr' }, async ({ page }) => {
  test.setTimeout(120_000);
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const email = await seedMember('STAFF', 'ACTIVE', undefined, undefined, { name: 'Meena Joshi' });
  const role = `Desk ${email}`.slice(0, 40);
  await db.query(`INSERT INTO staff_roles (id, name, rights, scope, updated_at) VALUES (gen_random_uuid(), $1, '{members.view,listings.approve,listings.edit,listings.status}', 'ALL', now())`, [role]);
  await db.query('UPDATE users SET staff_role_id = (SELECT id FROM staff_roles WHERE name = $2) WHERE email = $1', [email, role]);
  const seller = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Kiran Vyas' });
  const [fresh, bad, live] = [await seedListing(seller, { status: 'WAITING' }), await seedListing(seller, { status: 'WAITING' }), await seedListing(seller, { status: 'LIVE' })];
  const sellerId = (await db.query('SELECT id FROM users WHERE email = $1', [seller])).rows[0].id as string;
  const row = async (id: string) => (await db.query('SELECT status, price::int AS price, held_at, reject_reason FROM listings WHERE id = $1', [id])).rows[0];
  await firstTeamLogin(page, email);
  const card = page.getByRole('dialog');

  await main(page).getByRole('link', { name: /^Listings/ }).click();
  await expect(page).toHaveURL(/\/app\/listings$/);
  await page.goto(`/app/listings/${fresh}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Listings' })).toBeVisible();
  // Only Super Admin gives it to another owner.
  await expect(main(page).getByRole('button', { name: 'Change owner' })).toHaveCount(0);
  await main(page).getByRole('button', { name: 'Approve', exact: true }).click();
  await card.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page).toHaveURL(/show=WAITING/);
  await page.goto(`/app/listings/${bad}`);
  await main(page).getByRole('button', { name: 'Reject', exact: true }).click();
  await card.getByLabel('Ready reasons').selectOption('This property is on Aangan already.');
  await expect(card.getByRole('textbox')).toHaveValue('This property is on Aangan already.');
  await card.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(page).toHaveURL(/show=WAITING/);
  expect([(await row(fresh)).status, await row(bad)]).toEqual(['LIVE', expect.objectContaining({ status: 'REJECTED', reject_reason: 'This property is on Aangan already.' })]);

  // Put right: nothing goes before "Save"; Back asks once something is changed.
  await page.goto(`/app/listings/${live}`);
  await main(page).getByRole('link', { name: 'Put it right' }).click();
  await expect(main(page).getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await main(page).getByRole('button', { name: /^Price/ }).click();
  await main(page).getByLabel('Your price', { exact: true }).fill('3900000');
  await main(page).getByRole('button', { name: 'Done', exact: true }).click();
  await expect(main(page).getByText('Changed', { exact: true })).toHaveCount(1);
  await page.goBack();
  await page.getByRole('button', { name: 'No, continue', exact: true }).click();
  await main(page).getByRole('button', { name: 'Save', exact: true }).click();
  await card.getByRole('textbox').fill('He said the price on the phone');
  await card.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/app/listings/${live}$`));
  await expect(main(page).getByText('Put right', { exact: true })).toBeVisible();
  expect(await row(live)).toMatchObject({ status: 'LIVE', price: 3_900_000 });

  const step = async (name: string) => {
    await main(page).getByRole('button', { name, exact: true }).click();
    await card.getByRole('textbox').fill('Somebody else says it is his');
    await card.getByRole('button', { name, exact: true }).click();
    await expect(card).toHaveCount(0);
  };
  await step('Hide');
  await expect(main(page).getByText('Hidden by us').first()).toBeVisible();
  expect((await row(live)).held_at).not.toBeNull();
  await step('Show again');
  await expect(main(page).getByRole('button', { name: 'Hide', exact: true })).toBeVisible();

  // One for a member who is on the phone.
  await page.goto(`/app/members/${sellerId}`);
  await main(page).getByRole('link', { name: 'Put in a property' }).click();
  await expect(main(page).getByText('For Kiran Vyas')).toBeVisible();
  await main(page).getByRole('button', { name: 'Shop', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/listings\/[0-9a-f-]+\/edit$/);
  await expect(main(page).getByText('For Kiran Vyas')).toBeVisible();
  const made = (await db.query('SELECT id, by_staff, status FROM listings WHERE owner_id = $1 ORDER BY created_at DESC LIMIT 1', [sellerId])).rows[0];
  expect(made).toMatchObject({ by_staff: true, status: 'DRAFT' });
  await main(page).getByRole('button', { name: 'Delete', exact: true }).click();
  await card.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/app/members/${sellerId}$`));
  const { rows } = await db.query('SELECT action FROM audit_logs WHERE entity_id = $1 ORDER BY created_at', [sellerId]);
  expect(rows.map((r: { action: string }) => r.action)).toEqual(['listing.approve', 'listing.reject', 'listing.correct', 'listing.hide', 'listing.show', 'listing.help_add', 'listing.help_remove']);
  await db.end();
});
