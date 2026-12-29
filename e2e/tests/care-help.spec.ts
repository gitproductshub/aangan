import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { firstTeamLogin, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 9.6 (P7 "Member help"): what support does for an account, and "View as user", which only looks.

const main = (page: Page) => page.getByRole('main');

test('support opens a waiting account, gives free days once, suspends for a day; then looks at a screen and can change nothing', { tag: '@pr' }, async ({ page }) => {
  test.setTimeout(90_000);
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const email = await seedMember('STAFF', 'ACTIVE', undefined, undefined, { name: 'Meena Joshi' });
  const role = `Help ${email}`.slice(0, 40);
  await db.query(`INSERT INTO staff_roles (id, name, rights, scope, updated_at) VALUES (gen_random_uuid(), $1, '{members.view,members.login,members.activate,members.demo,members.suspend,members.view_as}', 'ALL', now())`, [role]);
  await db.query('UPDATE users SET staff_role_id = (SELECT id FROM staff_roles WHERE name = $2) WHERE email = $1', [email, role]);
  const waiting = await seedMember('VENDOR', 'PENDING', undefined, randomPhone(), { name: 'Kiran Vyas' });
  const broker = await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name: 'Hansa Patel' });
  const listing = await seedListing(broker, { status: 'LIVE' });
  const idOf = async (mail: string) => (await db.query('SELECT id FROM users WHERE email = $1', [mail])).rows[0].id as string;
  const [first, second] = [await idOf(waiting), await idOf(broker)];
  await firstTeamLogin(page, email);

  const card = page.getByRole('dialog');
  const step = async (name: string, days?: string, button = name) => {
    await main(page).getByRole('button', { name, exact: true }).click();
    await expect(card.getByRole('button', { name: button, exact: true })).toBeDisabled();
    if (days) await card.getByRole('button', { name: days, exact: true }).click();
    await card.getByRole('textbox').fill('He asked for it on the phone');
    await card.getByRole('button', { name: button, exact: true }).click();
    await expect(card).toHaveCount(0);
  };
  await page.goto(`/app/members/${first}`);
  await step('Make Active');
  await expect(main(page).getByRole('button', { name: 'Make Active' })).toHaveCount(0);
  await step('Give free days', '7');
  await expect(main(page).getByText('Free days were given once. More only by Super Admin.')).toBeVisible();
  await step('Suspend', '1');
  await step('Open again');
  await expect(main(page).getByRole('button', { name: 'Suspend', exact: true })).toBeVisible();

  await page.goto(`/app/members/${second}`);
  await step('See the screen');
  const bar = page.getByRole('region', { name: 'Only looking: Hansa Patel' });
  await expect(bar).toBeVisible();
  await expect(main(page).getByRole('list', { name: 'Pages you can open' }).getByRole('link')).toHaveText(['Listings', 'Profile', 'Plan', 'Settings']);
  await page.goto(`/app/listings/${listing}`);
  await expect(bar).toBeVisible();
  await main(page).getByRole('button', { name: 'Mark as sold' }).click();
  await card.getByRole('button').last().click();
  await expect(page.getByText('Only looking. Nothing was changed.')).toBeVisible();
  // The private book of a broker, also by its address.
  for (const path of ['/app/customers', '/app/diary', '/app/enquiries', '/app/account']) {
    await page.goto(path);
    await expect(main(page).getByText('This page stays private')).toBeVisible();
  }
  await bar.getByRole('button', { name: 'Stop looking' }).click();
  await page.waitForURL(`**/app/members/${second}`);
  await expect(bar).toHaveCount(0);
  expect((await db.query('SELECT status FROM listings WHERE id = $1', [listing])).rows[0].status).toBe('LIVE');
  const { rows } = await db.query('SELECT action FROM audit_logs WHERE entity_id IN ($1, $2) ORDER BY created_at', [first, second]);
  expect(rows.map((r: { action: string }) => r.action)).toEqual(['member.approve', 'member.free_days', 'member.suspend', 'member.restore', 'member.look', 'member.look_end']);
  await db.end();
});
