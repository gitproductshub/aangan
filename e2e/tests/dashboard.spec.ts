import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { expectHome, loginAs, loginAsAdmin, randomPhone, seedMember } from './panel-helpers';

const letters = () => randomPhone().replace(/\d/g, (d) => 'abcdefghij'[Number(d)] ?? 'a');
const wide = (page: Page) => (page.viewportSize()?.width ?? 1280) >= 1200;
/** Changes the seeded member straight in the test database. */
async function change(email: string, sql: string, values: unknown[] = []): Promise<void> {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(sql.replace('$who', `(SELECT id FROM users WHERE email = $1)`), [email, ...values]);
  await db.end();
}
const card = (page: Page, title: string) => page.locator('section', { has: page.getByRole('heading', { name: title, exact: true }) });

// Phase 2.7: Super Admin's Home (P1 Dashboard; design-reference/superadmin-dashboard).
test('@pr dashboard: number cards and lines open the right page with the right filter', async ({ page }) => {
  const word = `Dash ${letters()}`;
  // Waiting for a year: the oldest of all, so it stands first on the to-do list.
  const waiting = await seedMember('BROKER', 'PENDING', undefined, undefined, { name: word });
  await change(waiting, `UPDATE users SET created_at = now() - interval '400 days' WHERE id = $who`);
  await loginAsAdmin(page);

  await expectHome(page, 'superAdmin');
  await expect(page.getByText('Your dashboard is ready')).toHaveCount(0);
  // Nothing of later Parts, not even an empty card.
  await expect(page.locator('main').getByText(/listing|lead|income|payment|complaint|ticket|banner|event|coming soon/i)).toHaveCount(0);

  for (const [name, status] of [['Active members', 'Active'], ['Demo running', 'Demo'], ['Suspended / blocked', 'Suspended / blocked'], ['Total members', 'All']] as const) {
    await page.getByRole('link', { name: new RegExp(`^${name}`) }).click();
    await expect(page).toHaveURL(/\/app\/members\?/);
    await expect(page.locator('main select option:checked', { hasText: new RegExp(`^${status}$`) }).first()).toBeAttached();
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'To do today' })).toBeVisible();
  }

  if (wide(page)) {
    // The line of the to-do list opens this member's own card on Approvals.
    await page.getByRole('link', { name: `Review: ${word}` }).first().click();
    await expect(page).toHaveURL(/\/app\/approvals\?open=/);
    await expect(page.getByRole('dialog')).toContainText(word);
    return;
  }
  // Phone: one line per kind of work, never one per person; "late" shows only what waits a day or longer.
  const todo = card(page, 'To do today');
  await expect(todo.getByText(word)).toHaveCount(0);
  await expect(todo.getByRole('link', { name: /^View all/ })).toHaveCount(0);
  await expect(todo.getByRole('link', { name: /^New accounts/ })).toHaveAttribute('href', '/app/approvals');
  await todo.getByRole('button', { name: /^\d+ late$/ }).click();
  await expect(todo.getByText(/things? (is|are) late/)).toBeVisible();
  await todo.getByRole('link', { name: /^New accounts/ }).click();
  await expect(page).toHaveURL(/\/app\/approvals\?late=1$/);
  // By name: the nightly run has the many waiting members of the API tests in the same database, more than one page.
  await page.getByRole('searchbox', { name: 'Search members' }).fill(word);
  await expect(page.getByRole('main').getByText(word)).toBeVisible();
  // The chip takes the filter away.
  await page.getByRole('button', { name: 'Clear filters: Late only' }).click();
  await expect(page.getByRole('button', { name: 'Clear filters: Late only' })).toHaveCount(0);
});

test('dashboard: tabs, chart, members by role / city / demo, latest', async ({ page }) => {
  const word = `Dash ${letters()}`;
  await seedMember('VENDOR', 'ACTIVE', undefined, undefined, { name: word });
  await seedMember('BROKER', 'DEMO', 2, undefined, { name: `Soon ${word}` });
  await loginAsAdmin(page);

  const todo = card(page, 'To do today');
  if (wide(page)) {
    await todo.getByRole('button', { name: /^Demos/ }).click();
    await expect(todo.getByRole('link', { name: /^View all/ })).toHaveAttribute('href', '/app/settings/demo?show=ending');
    await todo.getByRole('button', { name: /^All/ }).click();
    await expect(todo.getByRole('link', { name: /^View all/ })).toHaveAttribute('href', '/app/todo');
  } else {
    await expect(todo.getByRole('link', { name: /^Demos ending/ })).toHaveAttribute('href', '/app/settings/demo?show=ending');
  }

  const chart = card(page, 'New members');
  await expect(chart.locator('table tr')).toHaveCount(7);
  await chart.getByRole('button', { name: '30 days' }).click();
  await expect(chart.locator('table tr')).toHaveCount(30);

  const members = card(page, 'Members');
  await members.getByRole('link', { name: /^Vendor/ }).click();
  await expect(page).toHaveURL(/members\?role=VENDOR$/);
  await page.goBack();
  await members.getByRole('button', { name: 'Demo' }).click();
  await expect(members.getByRole('link', { name: /^Ends in 3 days/ })).toHaveAttribute('href', '/app/settings/demo?show=ending');
  await members.getByRole('button', { name: 'City' }).click();
  await members.getByRole('link', { name: /^Junagadh/ }).click();
  await expect(page).toHaveURL(/members\?city=Junagadh$/);
  // The city filter goes away with a tap.
  await page.getByRole('button', { name: 'Clear filters: Junagadh' }).click();
  await expect(page.getByRole('button', { name: 'Clear filters: Junagadh' })).toHaveCount(0);

  await page.goto('/app/todo');
  await page.getByRole('button', { name: /^Demos/ }).click();
  await expect(page.getByRole('navigation', { name: 'Pages' }).or(page.getByText(/per page/i)).first()).toBeVisible();
  await expect(page.locator('main a[href*="demo?show=ending&open="]').first()).toBeVisible();
});

test('dashboard: RERA, phone change and demo lines open that one item; staff and members never see it', async ({ page }) => {
  const word = `Dash ${letters()}`;
  const email = await seedMember('BUILDER', 'DEMO', 2, undefined, { name: word });
  const requests = { rera: randomUUID(), phones: randomUUID() };
  await change(email, `INSERT INTO rera_numbers (id, user_id, number) VALUES ($2, $who, $3)`, [requests.rera, `PR/GJ/${letters().toUpperCase()}`]);
  await change(email, `INSERT INTO phone_changes (id, user_id, old_phone_encrypted, new_phone_hash, new_phone_encrypted) VALUES ($2, $who, 'v1', $3, 'v1')`, [requests.phones, letters()]);
  await loginAsAdmin(page);
  const found = await (await page.request.get(`/api/v1/admin/members?q=${encodeURIComponent(word)}`)).json();
  await page.goto(`/app/settings/demo?show=ending&open=${found.items[0].id}`);
  await expect(page.getByRole('dialog')).toContainText(word);
  for (const [path, id] of Object.entries(requests)) {
    await page.goto(`/app/settings/${path}?open=${id}`);
    await expect(page.getByRole('dialog')).toContainText(word);
    await expect(page.getByRole('dialog').getByRole('button', { name: /^(Approve|Verify)/ })).toBeVisible();
  }
  await page.goto('/app/approvals?open=00000000-0000-4000-8000-000000000000');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Leave the panel first: without its cookies it goes to /login by itself, in the middle of the next login.
  await page.goto('about:blank');
  await page.context().clearCookies();
  await loginAs(page, await seedMember('BROKER', 'ACTIVE'));
  expect((await page.request.get('/api/v1/admin/dashboard')).status()).toBe(403);
  await page.goto('/app/todo');
  await expect(page).toHaveURL(/\/app$/);
});
