import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { authenticatorCode, loginAs, loginAsAdmin, seedMember } from './panel-helpers';

// Super Admin > Members + Approvals (Phase 2.1), on phone and desktop.

async function sql(text: string, values: unknown[]): Promise<void> {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(text, values);
  await db.end();
}
/** A name nobody else in the test database has (letters only, like a real name). */
const newName = (first: string) => `${first} ${randomUUID().replace(/[^a-f]/g, '').slice(0, 6)}${randomUUID().replace(/[^a-f]/g, '').slice(0, 6)}`;

/** Nothing on the screen is wider than the phone. */
async function noSideways(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

test('members: search, filter, open, block with a reason and a fresh code; the member sees it at once; open again', { tag: '@pr' }, async ({ page, browser }) => {
  const name = newName('Kiran');
  const email = await seedMember('BROKER', 'ACTIVE', undefined, undefined, { name });
  const theirs = await browser.newContext();
  const member = await theirs.newPage();
  await loginAs(member, email);

  const admin = await loginAsAdmin(page);
  await page.goto('/app/members');
  await page.getByRole('searchbox', { name: 'Search members' }).fill(name);
  const row = page.getByRole('link', { name });
  await expect(row).toBeVisible();
  await expect(page.getByText('Members: 1')).toBeVisible();
  await page.getByRole('group', { name: 'Role' }).getByRole('button', { name: 'Vendor' }).click();
  await expect(page.getByText('No member found')).toBeVisible();
  await page.getByRole('group', { name: 'Role' }).getByRole('button', { name: 'Broker' }).click();
  await noSideways(page);
  await row.click();

  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  await noSideways(page);
  // The authenticator check of the login is made old, so the server asks for the code again.
  await sql(`UPDATE sessions SET two_factor_verified_at = now() - interval '10 minutes' WHERE user_id = (SELECT id FROM users WHERE email = $1)`, [admin.email]);
  await page.getByRole('button', { name: 'Block', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: `Block ${name}?` });
  await expect(dialog.getByRole('button', { name: 'Block', exact: true })).toBeDisabled();
  await dialog.getByLabel('Reason').fill('Fake listings');
  await dialog.getByRole('button', { name: 'Block', exact: true }).click();
  await dialog.getByLabel('6-digit code').fill('000000');
  await expect(dialog.getByText('Wrong code. Use the new code.')).toBeVisible();
  await dialog.getByLabel('6-digit code').fill(authenticatorCode(admin.key, 1));
  await expect(dialog).toHaveCount(0);
  const history = page.getByRole('region', { name: 'History' });
  await expect(history.getByText('Fake listings')).toBeVisible();
  // Live sync: no refresh on the member's side.
  await expect(member.getByRole('heading', { level: 1 })).toHaveText('Account is closed');

  await page.getByRole('button', { name: 'Open again' }).click();
  const again = page.getByRole('dialog', { name: `Open ${name} again?` });
  await again.getByLabel('Reason').fill('Sorted on the phone');
  await again.getByRole('button', { name: 'Open again' }).click();
  await expect(again).toHaveCount(0);
  await expect(page.getByRole('region', { name }).getByText('Active')).toBeVisible();
  await expect(member.getByRole('button', { name: 'Profile' })).toBeVisible();
  await theirs.close();

  // Back to the list: the search and the filter are still there.
  await page.getByRole('link', { name: 'All members' }).click();
  await expect(page.getByRole('searchbox', { name: 'Search members' })).toHaveValue(name);
  await expect(page.getByRole('link', { name })).toBeVisible();
});

test('approvals: the reason is shown; approve starts the demo at once for the waiting member; reject leaves the queue', { tag: '@pr' }, async ({ page, browser }) => {
  const yes = newName('Asha');
  const no = newName('Mahesh');
  const email = await seedMember('BROKER', 'PENDING', undefined, undefined, { name: yes, first: true });
  await seedMember('BUILDER', 'PENDING', undefined, undefined, { name: no, first: true });
  await sql(`UPDATE users SET review_flags = '{PHONE_USED_DEMO}' WHERE full_name = $1`, [no]);
  const theirs = await browser.newContext();
  const member = await theirs.newPage();
  await loginAs(member, email);
  await expect(member.getByRole('heading', { level: 1 })).toHaveText('Your registration is done');

  await loginAsAdmin(page);
  await page.goto('/app/approvals');
  await expect(page.getByRole('link', { name: no })).toContainText('This phone already had a demo');
  await noSideways(page);
  await page.getByRole('button', { name: `Approve: ${yes}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Start 7-day demo' }).click();
  await expect(page.getByRole('link', { name: yes })).toHaveCount(0);
  // Live sync: the waiting screen turns into the panel by itself.
  await expect(member.getByRole('button', { name: 'Profile' })).toBeVisible();
  await expect(member.getByText('7 days left').locator('visible=true').first()).toBeVisible();
  await theirs.close();

  await page.getByRole('button', { name: `Reject: ${no}` }).click();
  const dialog = page.getByRole('dialog', { name: `Reject ${no}?` });
  await dialog.getByLabel('Reason').fill('ab');
  await dialog.getByLabel('Reason').blur();
  await expect(dialog.getByText('Write the reason in 3 letters or more.')).toBeVisible();
  await dialog.getByLabel('Reason').fill('Second demo');
  await dialog.getByRole('button', { name: 'Reject' }).click();
  await expect(page.getByRole('link', { name: no })).toHaveCount(0);
});

test('members: Previous / Next; other roles never see these screens', async ({ page, browser }) => {
  const name = newName('Page');
  for (let i = 0; i < 21; i++) await seedMember('VENDOR', 'ACTIVE', undefined, undefined, { name });
  await loginAsAdmin(page);
  await page.goto('/app/members');
  await page.getByRole('searchbox', { name: 'Search members' }).fill(name);
  await expect(page.getByRole('link', { name })).toHaveCount(20);
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('link', { name })).toHaveCount(1);
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  await page.getByRole('button', { name: 'Previous' }).click();
  await expect(page.getByRole('link', { name })).toHaveCount(20);

  const other = await browser.newContext();
  const broker = await other.newPage();
  await loginAs(broker, await seedMember('BROKER', 'ACTIVE'));
  await broker.goto('/app/approvals');
  await expect(broker).toHaveURL(/\/app$/);
  expect((await broker.request.get('/api/v1/admin/members')).status()).toBe(403);
  await other.close();
});
