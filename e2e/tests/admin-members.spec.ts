import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { encryptText, keyedHash } from '../../apps/api/src/common/crypto';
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
/** The member in the list: a whole line on a phone, a table line on a computer. */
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
  // The full email in the table (nothing is hidden from Super Admin, owner rule 24/12/2026); a phone has it in the card.
  await expect(row.getByText(email, { exact: true })).toHaveCount(isPhone(page) ? 0 : 1);

  const card = await openCard(page, name);
  // The page behind an open card does not scroll; it does again when the card is closed (owner rule 24/12/2026).
  const pageScrolls = () => page.evaluate(() => getComputedStyle(document.documentElement).overflowY !== 'hidden');
  expect(await pageScrolls()).toBe(false);
  await expect(card.getByText(email)).toBeVisible();
  await expect(card.getByRole('button', { name: /Approve|Reject/ })).toHaveCount(0);
  await card.getByRole('button', { name: 'Close' }).click();
  await expect(card).toHaveCount(0);
  expect(await pageScrolls()).toBe(true);

  // The account actions are on the full page: on a phone behind "Full details", on a computer behind the round arrow.
  if (isPhone(page)) await (await openCard(page, name)).getByRole('link', { name: 'Full details' }).click();
  else {
    // "Action" stands in the middle over its buttons (owner, 22 Dec).
    const head = (await page.getByRole('columnheader', { name: 'Action' }).boundingBox())!;
    const view = (await page.getByRole('button', { name: `View: ${name}` }).boundingBox())!;
    const arrow = page.getByRole('link', { name: `Full details: ${name}` });
    const end = (await arrow.boundingBox())!;
    // 4px: the cell has 8px more room on the right (the edge of the card).
    expect(Math.abs(head.x + head.width / 2 - (view.x + end.x + end.width) / 2)).toBeLessThanOrEqual(5);
    await arrow.click();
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
  await expect(member.getByRole('heading', { level: 1 })).toHaveText('Account is blocked');

  await page.getByRole('button', { name: 'Open again' }).click();
  const again = page.getByRole('dialog', { name: `Open ${name} again?` });
  await again.getByLabel('Reason').fill('Sorted on the phone');
  await again.getByRole('button', { name: 'Open again' }).click();
  await expect(again).toHaveCount(0);
  await expect(page.getByRole('region', { name }).getByText('Active')).toBeVisible();
  await expect(member.getByRole('button', { name: 'Profile' })).toBeVisible();
  await theirs.close();

  // Back to the list: the search and the filter are still there.
  await page.getByRole('button', { name: 'Go back' }).click();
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
  const search = page.getByRole('searchbox', { name: 'Search members' });
  if (isPhone(page)) {
    // By search: members with a warning come first, so a ready one can be on a later page.
    await search.fill(no);
    await expect(page.getByRole('button', { name: no })).toContainText('This phone already had a demo');
    await search.fill(yes);
    await page.getByRole('button', { name: yes }).click();
    await page.getByRole('dialog', { name: yes }).getByRole('button', { name: 'Approve' }).click();
  } else {
    const card = page.getByRole('region', { name: 'Check these first' }).getByRole('listitem').filter({ hasText: no });
    await expect(card).toContainText('This phone already had a demo');
    await page.getByRole('button', { name: `Approve: ${yes}` }).click();
  }
  await noSideways(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Start 7-day demo' }).click();
  await expect(page.getByText(yes, { exact: true })).toHaveCount(0);
  // Live sync: the waiting screen turns into the panel by itself.
  await expect(member.getByRole('button', { name: 'Profile' })).toBeVisible();
  await expect(member.getByText('7 days left').locator('visible=true').first()).toBeVisible();
  await theirs.close();

  if (isPhone(page)) {
    await search.fill(no);
    await page.getByRole('button', { name: no }).click();
    await page.getByRole('dialog', { name: no }).getByRole('button', { name: 'Reject' }).click();
  } else await page.getByRole('button', { name: `Reject: ${no}` }).click();
  const dialog = page.getByRole('dialog', { name: `Reject ${no}?` });
  await dialog.getByLabel('Reason').fill('ab');
  await dialog.getByLabel('Reason').blur();
  await expect(dialog.getByText('Write the reason in 3 letters or more.')).toBeVisible();
  await dialog.getByLabel('Reason').fill('Second demo');
  await dialog.getByRole('button', { name: 'Reject' }).click();
  await expect(page.getByText(no, { exact: true })).toHaveCount(0);
});

test('approvals: search, tick two, "Approve selected" approves only these two', { tag: '@pr' }, async ({ page }) => {
  const name = newName('Saathi');
  const [a, b, c, flagged] = ['Ek', 'Do', 'Teen', 'Chaar'].map((n) => `${name} ${n}`) as [string, string, string, string];
  for (const n of [a, b, c, flagged]) await seedMember(n === b ? 'BUILDER' : 'BROKER', 'PENDING', undefined, undefined, { name: n });
  await sql(`UPDATE users SET review_flags = '{EMAIL_USED_DEMO}' WHERE full_name = $1`, [flagged]);
  await loginAsAdmin(page);
  await page.goto('/app/approvals');
  await page.getByRole('searchbox', { name: 'Search members' }).fill(name);
  const box = (n: string) => page.getByRole('checkbox', { name: n });
  if (isPhone(page)) {
    await expect(page.getByText('Showing 1–4 of 4').locator('visible=true')).toBeVisible();
    // The one with a warning is on top.
    await expect(page.getByRole('main').getByRole('listitem').first()).toContainText(flagged);
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await expect(box(flagged)).toHaveCount(0);
  } else await expect(page.getByText('Showing 1–3 of 3').locator('visible=true')).toBeVisible();
  const send = page.getByRole('button', { name: 'Approve selected' });
  await expect(send).toBeDisabled();
  await page.getByRole('checkbox', { name: isPhone(page) ? 'Select all ready' : 'Select all' }).click();
  await expect(page.getByText('3 selected')).toBeVisible();
  await box(c).click();
  await expect(page.getByText('2 selected')).toBeVisible();
  await noSideways(page);
  await send.click();
  await page.getByRole('dialog', { name: 'Approve 2 members?' }).getByRole('button', { name: 'Start demo' }).click();
  await expect(page.getByText('2 approved')).toBeVisible();
  await expect(page.getByText(a, { exact: true })).toHaveCount(0);
  await expect(page.getByText(c, { exact: true })).toBeVisible();
  await page.goto('/app/members');
  await page.getByRole('searchbox', { name: 'Search members' }).fill(name);
  await expect(rowOf(page, a)).toContainText('Demo');
  await expect(rowOf(page, b)).toContainText('Demo');
  await expect(rowOf(page, c)).toContainText('Waiting');
});

test('members: a tap on a card shows its members; the email in the menu stays on one line', async ({ page }) => {
  await seedMember('BROKER', 'BLOCKED');
  await seedMember('VENDOR', 'SUSPENDED');
  const { email } = await loginAsAdmin(page);
  await page.goto('/app/members');
  const card = page.getByRole('button', { name: /^Suspended \/ blocked/ });
  await card.click();
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  const rows = isPhone(page) ? page.getByRole('main').getByRole('listitem') : page.locator('tbody tr');
  await expect(rows.first()).toContainText(/Suspended|Blocked/);
  for (const text of await rows.allTextContents()) expect(text).toMatch(/Suspended|Blocked/);
  if (isPhone(page)) await page.getByRole('button', { name: 'Menu' }).click();
  const mail = page.getByText(email, { exact: true }).locator('visible=true').first();
  // 45 letters, one line: not higher than one line of small text.
  expect((await mail.boundingBox())!.height).toBeLessThan(22);
  if (isPhone(page)) await page.keyboard.press('Escape');
  await page.getByRole('link', { name: /^Waiting approval/ }).click();
  await expect(page).toHaveURL(/\/app\/approvals$/);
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

test('member tools: log out, reset two-step login, old email given back, duplicate account closed', { tag: '@pr' }, async ({ page, browser }) => {
  const name = newName('Jayesh');
  const twin = newName('Jayeshbhai');
  const email = await seedMember('BROKER', 'ACTIVE', undefined, undefined, { name });
  await seedMember('BROKER', 'DEMO', 5, undefined, { name: twin });
  const theirs = await browser.newContext();
  const member = await theirs.newPage();
  await loginAs(member, email);
  // The member's email was changed from `old` to `email` (the real change has its own tests).
  const old = `old-${email}`;
  const secret = 'development-only-hash-secret-0123456789';
  const id = `(SELECT id FROM users WHERE email = $1)`;
  await sql(`INSERT INTO retired_emails (email_hash, user_id) VALUES ($2, ${id})`, [email, keyedHash(secret, 'retired-email', old)]);
  await sql(
    `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, entity_type, entity_id, details)
     VALUES ($2, ${id}, 'BROKER', 'account.email_change', 'user', ${id}::text, $3)`,
    [email, randomUUID(), { oldEmailEncrypted: encryptText(secret, 'audit-email', old) }],
  );

  await loginAsAdmin(page);
  await page.goto('/app/members');
  await page.getByRole('searchbox', { name: 'Search members' }).fill(name);
  if (isPhone(page)) await (await openCard(page, name)).getByRole('link', { name: 'Full details' }).click();
  else await page.getByRole('link', { name: `Full details: ${name}` }).click();
  await noSideways(page);

  // Log out: the member's open screen goes to login at once.
  const login = page.getByRole('region', { name: 'Logged in on' });
  await login.getByRole('button', { name: /^Log out: / }).click();
  await page.getByRole('dialog', { name: `Log out ${name}?` }).getByRole('button', { name: 'Log out' }).click();
  await expect(member).toHaveURL(/\/login/);
  await expect(login).toHaveCount(0);
  await theirs.close();

  const emails = page.getByRole('region', { name: 'Old emails' });
  await emails.getByRole('button', { name: `Give back: ${old}` }).click();
  const back = page.getByRole('dialog');
  await expect(back.getByRole('button', { name: 'Give back' })).toBeDisabled();
  await back.getByLabel('Reason').fill('Someone changed it');
  await back.getByRole('button', { name: 'Give back' }).click();
  await expect(back).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Contact' }).getByText(old)).toBeVisible();
  // The email that went is the reserved one now; freed, the card has nothing left.
  await emails.getByRole('button', { name: `Free: ${email}` }).click();
  await page.getByRole('dialog').getByLabel('Reason').fill('Asked on the phone');
  await page.getByRole('dialog').getByRole('button', { name: 'Free', exact: true }).click();
  await expect(emails).toHaveCount(0);

  await page.getByRole('button', { name: 'Find the other account' }).click();
  const merge = page.getByRole('dialog');
  await merge.getByRole('searchbox').fill(twin);
  await merge.getByRole('button', { name: new RegExp(twin) }).click();
  await expect(merge.getByText(/What moves over stays here/)).toBeVisible();
  await noSideways(page);
  await merge.getByLabel('Reason').fill('Same person');
  await merge.getByRole('button', { name: 'Close account' }).click();
  await expect(merge).toHaveCount(0);
  const history = page.getByRole('region', { name: 'History' });
  for (const done of ['Logged out', 'Old email given back', 'Old email freed', 'Duplicate account closed']) await expect(history.getByText(done)).toBeVisible();

  // The closed one says where it went.
  await page.goto('/app/members');
  await page.getByRole('searchbox', { name: 'Search members' }).fill(twin);
  if (isPhone(page)) await (await openCard(page, twin)).getByRole('link', { name: 'Full details' }).click();
  else await page.getByRole('link', { name: `Full details: ${twin}` }).click();
  await page.getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
});

test('members > Select: several suspended for some days with one reason, then opened again; a closed one has no tick box', { tag: '@pr' }, async ({ page }) => {
  const tag = newName('Bulk');
  for (const [i, state] of ['ACTIVE', 'DEMO', 'CLOSED'].entries()) await seedMember('VENDOR', state, state === 'DEMO' ? 5 : undefined, undefined, { name: `${tag} ${'abc'[i]}` });
  await loginAsAdmin(page);
  await page.goto('/app/members');
  await page.getByRole('searchbox', { name: 'Search members' }).fill(tag);
  await expect(page.getByText('Showing 1–3 of 3').locator('visible=true')).toBeVisible();
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: new RegExp(tag) })).toHaveCount(2);
  await page.getByRole('checkbox', { name: 'Select all' }).click();
  await expect(page.getByText('2 selected')).toBeVisible();
  await noSideways(page);
  await page.getByRole('button', { name: 'Choose action' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Suspend (2)' }).click();
  const dialog = page.getByRole('dialog', { name: 'Suspend 2 members?' });
  await dialog.getByLabel('Reason').fill('Checking papers');
  await expect(dialog.getByRole('button', { name: 'Suspend' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Other days' }).click();
  await dialog.getByLabel('Number of days').fill('12');
  const until = new Date(Date.now() + 12 * 86_400_000).toISOString().slice(0, 10).split('-').reverse().join('/');
  await expect(dialog.getByText(`Until ${until}, then it opens by itself.`)).toBeVisible();
  await noSideways(page);
  await dialog.getByRole('button', { name: 'Suspend' }).click();
  await expect(page.getByText('Suspended: 2')).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await page.getByLabel('Status', { exact: true }).selectOption('Suspended / blocked');
  await expect(page.getByText('Showing 1–2 of 2').locator('visible=true')).toBeVisible();
  await expect(rowOf(page, `${tag} a`)).toContainText(`Suspended till ${until}`);
  await noSideways(page);

  // All of them suspended: no "Suspend"; "Open again" gives each one its earlier state back.
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Select all' }).click();
  await page.getByRole('button', { name: 'Choose action' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: /Suspend/ })).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: 'Open again (2)' }).click();
  const again = page.getByRole('dialog', { name: 'Open 2 members again?' });
  await again.getByLabel('Reason').fill('Papers are fine');
  await again.getByRole('button', { name: 'Open again' }).click();
  await expect(page.getByText('Opened again: 2')).toBeVisible();
  await page.getByLabel('Status', { exact: true }).selectOption('Demo');
  await expect(rowOf(page, `${tag} b`)).toBeVisible();
});

test('suspended for days: the member sees until when; when the days are over the panel opens by itself', async ({ page }) => {
  const email = await seedMember('BROKER', 'ACTIVE');
  await sql(`UPDATE users SET status = 'SUSPENDED', status_before_hold = 'ACTIVE', suspended_until = now() + interval '3 days' WHERE email = $1`, [email]);
  await loginAs(page, email);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Account is on hold until \d{2}\/\d{2}\/\d{4}$/);
  await noSideways(page);
  await sql(`UPDATE users SET suspended_until = now() - interval '1 second' WHERE email = $1`, [email]);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Profile' })).toBeVisible();
});
