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

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 900;
/** The member in the list: a whole card on a phone, a table line on a computer. */
const rowOf = (page: Page, name: string) => (isPhone(page) ? page.getByRole('button', { name }) : page.getByRole('row').filter({ hasText: name }));
/** Opens the member card in the middle of the screen. */
async function openCard(page: Page, name: string, button = 'View') {
  await (isPhone(page) ? rowOf(page, name) : page.getByRole('button', { name: `${button}: ${name}` })).click();
  const card = page.getByRole('dialog', { name });
  await expect(card).toBeVisible();
  return card;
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
  const row = rowOf(page, name);
  await expect(row).toBeVisible();
  await expect(page.locator('p:visible, span:visible').getByText('Showing 1–1 of 1')).toBeVisible();
  // One page only: the page number is still there, exactly in the middle of the list (owner, 22 Dec).
  const pager = (await page.getByRole('navigation', { name: 'Pagination' }).boundingBox())!;
  const area = (await page.getByRole('navigation', { name: 'Pagination' }).locator('..').boundingBox())!;
  expect(Math.abs(pager.x + pager.width / 2 - (area.x + area.width / 2))).toBeLessThan(2);
  await expect(page.getByRole('button', { name: 'Page 1', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('group', { name: 'Role' }).getByRole('button', { name: 'Vendor' }).click();
  await expect(page.getByText('No member found')).toBeVisible();
  await page.getByRole('group', { name: 'Role' }).getByRole('button', { name: 'Broker' }).click();
  await page.getByLabel('Status', { exact: true }).selectOption('Suspended');
  await expect(page.getByText('No member found')).toBeVisible();
  await page.getByLabel('Status', { exact: true }).selectOption('Active');
  await expect(row).toBeVisible();
  await noSideways(page);
  // The list never shows the full email; a phone shows none of it.
  await expect(row).not.toContainText(email);
  await expect(row.getByText('•••@example.com')).toHaveCount(isPhone(page) ? 0 : 1);

  const card = await openCard(page, name);
  await expect(card.getByText(email)).toBeVisible();
  await expect(card.getByRole('button', { name: /Approve|Reject/ })).toHaveCount(0);
  await card.getByRole('button', { name: 'Close' }).click();
  await expect(card).toHaveCount(0);

  // The account actions: on a phone behind "Full details", on a computer in the ⋮ menu too.
  if (isPhone(page)) await (await openCard(page, name)).getByRole('link', { name: 'Full details' }).click();
  else {
    await page.getByRole('button', { name: `More: ${name}` }).click();
    await expect(page.getByRole('menuitem')).toHaveText(['Full details', 'Suspend', 'Block']);
    await page.getByRole('menuitem', { name: 'Block' }).click();
    await expect(page.getByRole('dialog', { name: `Block ${name}?` })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: `More: ${name}` }).click();
    await page.getByRole('menuitem', { name: 'Full details' }).click();
  }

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
  await expect(rowOf(page, name)).toBeVisible();
});

test('members: the orange strip opens Approvals; Review -> Approve from the card starts the demo', { tag: '@pr' }, async ({ page }) => {
  const name = newName('Rajesh');
  await seedMember('BUILDER', 'PENDING', undefined, undefined, { name });
  await sql(`UPDATE users SET review_flags = '{DEVICE_USED_DEMO}' WHERE full_name = $1`, [name]);
  await loginAsAdmin(page);
  await page.goto('/app/members');
  await page.getByRole('searchbox', { name: 'Search members' }).fill(name);
  const card = await openCard(page, name, 'Review');
  await expect(card.getByText('Waiting for approval')).toBeVisible();
  await expect(card.getByText('This device already had a demo')).toBeVisible();
  // The card floats: room on all four sides.
  const at = (await card.boundingBox())!;
  const size = page.viewportSize()!;
  expect(Math.min(at.x, at.y, size.width - at.x - at.width, size.height - at.y - at.height)).toBeGreaterThanOrEqual(16);
  await card.getByRole('button', { name: 'Reject' }).click();
  await page.getByRole('dialog', { name: `Reject ${name}?` }).getByRole('button', { name: 'Cancel' }).click();
  await card.getByRole('button', { name: 'Approve' }).click();
  await page.getByRole('dialog', { name: `Approve ${name}?` }).getByRole('button', { name: /^Start \d+-day demo$/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(rowOf(page, name)).toContainText('Demo');
  await seedMember('BUILDER', 'PENDING');
  await page.reload();
  await page.getByRole('link', { name: 'Review approvals' }).click();
  await expect(page).toHaveURL(/\/app\/approvals$/);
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

test('members: page numbers, records per page (remembered); other roles never see these screens', async ({ page, browser }) => {
  test.setTimeout(60_000);
  const name = newName('Page');
  for (let i = 0; i < 53; i++) await seedMember('VENDOR', 'ACTIVE', undefined, undefined, { name });
  await loginAsAdmin(page);
  await page.goto('/app/members');
  await page.getByRole('searchbox', { name: 'Search members' }).fill(name);
  const rows = rowOf(page, name);
  await expect(rows).toHaveCount(20);
  await page.getByRole('button', { name: 'Page 3' }).click();
  await expect(rows).toHaveCount(13);
  await expect(page.locator('p:visible, span:visible').getByText('Showing 41–53 of 53')).toBeVisible();
  const saved = page.waitForResponse((r) => r.url().endsWith('/account/rows-per-page'));
  await page.getByLabel('Records per page').selectOption('10');
  expect((await saved).status()).toBe(204);
  await expect(rows).toHaveCount(10);
  await expect(page.getByRole('button', { name: 'Page 1', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: 'Page 6' }).click();
  await expect(rows).toHaveCount(3);
  await page.getByRole('button', { name: 'Previous' }).click();
  await expect(rows).toHaveCount(10);
  await noSideways(page);
  await page.reload();
  await page.getByRole('searchbox', { name: 'Search members' }).fill(name);
  await expect(rows).toHaveCount(10);

  const other = await browser.newContext();
  const broker = await other.newPage();
  await loginAs(broker, await seedMember('BROKER', 'ACTIVE'));
  await broker.goto('/app/approvals');
  await expect(broker).toHaveURL(/\/app$/);
  expect((await broker.request.get('/api/v1/admin/members')).status()).toBe(403);
  await other.close();
});
