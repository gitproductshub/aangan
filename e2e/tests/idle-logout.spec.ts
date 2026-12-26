import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { authenticatorCode, loginAsAdmin } from './panel-helpers';

// Super Admin / staff: 30 minutes without use = lock screen, 12 hours after the login = logged out (Phase 2.9). What the open
// screen asks by itself is not use.

async function sql<T>(text: string, email: string): Promise<T> {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const res = await db.query(text, [email]);
  await db.end();
  return res.rows[0] as T;
}
const OF = `user_id = (SELECT id FROM users WHERE email = $1) AND revoked_at IS NULL`;
const usedMinutesAgo = (email: string, minutes: number) => sql(`UPDATE sessions SET last_seen_at = now() - interval '${minutes} minutes' WHERE ${OF}`, email);
const used10MinutesAgo = (email: string) => usedMinutesAgo(email, 10);
const minutesSinceUse = async (email: string) =>
  (await sql<{ m: number }>(`SELECT (extract(epoch FROM now() - last_seen_at) / 60)::float AS m FROM sessions WHERE ${OF}`, email)).m;
const askedAgain = (page: Page) => page.waitForResponse((r) => r.url().includes('/api/v1/admin/members?'));

test('Super Admin away from an open list: its own refreshes do not keep the login; a tap does; 12 hours over = login page', { tag: '@pr' }, async ({ page }) => {
  // The live line is down, so the screen checks by itself every 30 seconds.
  await page.route('**/api/v1/live', (route) => route.abort());
  const { email } = await loginAsAdmin(page);
  await page.clock.install();
  await Promise.all([askedAgain(page), page.goto('/app/members')]);
  await page.waitForLoadState('networkidle');

  await used10MinutesAgo(email);
  const [alone] = await Promise.all([askedAgain(page), page.clock.fastForward('02:00')]);
  expect(alone.status()).toBe(200);
  expect(alone.request().headers()['x-aangan-background']).toBe('1');
  expect(await minutesSinceUse(email)).toBeGreaterThan(9);

  const [byPerson] = await Promise.all([askedAgain(page), page.getByRole('group', { name: 'Role' }).getByRole('button', { name: 'Vendor' }).click()]);
  expect(byPerson.request().headers()['x-aangan-background']).toBeUndefined();
  await expect.poll(() => minutesSinceUse(email)).toBeLessThan(1);

  await sql(`UPDATE sessions SET expires_at = now() - interval '1 second' WHERE ${OF}`, email);
  await page.clock.fastForward('02:00');
  await expect(page).toHaveURL(/\/login$/);
});

test('Super Admin typing or reading (nothing is sent): with the live line open this counts as use too', { tag: '@pr' }, async ({ page }) => {
  const { email } = await loginAsAdmin(page);
  await page.clock.install();
  const line = page.waitForResponse((r) => r.url().endsWith('/api/v1/live'));
  await page.goto('/app/settings');
  await line;
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForTimeout(500);

  await used10MinutesAgo(email);
  await page.clock.fastForward('02:00');
  await page.waitForTimeout(500);
  expect(await minutesSinceUse(email)).toBeGreaterThan(9);

  await page.keyboard.press('ArrowDown');
  await page.clock.fastForward('00:31');
  await expect.poll(() => minutesSinceUse(email)).toBeLessThan(1);
});

test('30 minutes without use: lock screen, nothing of the page left; the authenticator code opens the same page', { tag: '@pr' }, async ({ page }) => {
  // The live line works, so only the check of the idle screen itself can find the lock.
  const { email, key } = await loginAsAdmin(page);
  await page.clock.install();
  const line = page.waitForResponse((r) => r.url().endsWith('/api/v1/live'));
  await page.goto('/app/members');
  await line;
  await expect(page.getByRole('group', { name: 'Role' })).toBeVisible();

  await usedMinutesAgo(email, 31);
  await page.clock.fastForward('30:31');
  await expect(page.getByRole('heading', { name: 'Aangan is locked' })).toBeVisible();
  await expect(page.getByText('Ramesh Patel')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Role' })).toHaveCount(0);
  await expect(page.getByText(email)).toHaveCount(0);
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page).toHaveURL(/\/app\/members$/);
  // No backup code here, and a reload or the login page does not go round it.
  await expect(page.getByRole('button', { name: 'Use a backup code' })).toHaveCount(0);
  await page.goto('/login');
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole('heading', { name: 'Aangan is locked' })).toBeVisible();
  await page.goto('/app/members');
  const code = page.getByLabel('6-digit code');
  // An old one: the code of this moment is a new, right one when the half minute of the login is just over.
  await code.fill(authenticatorCode(key, -5));
  await expect(page.getByText('Wrong code. 4 tries left.')).toBeVisible();
  await expect(code).toHaveValue('');
  await code.fill(authenticatorCode(key, 1));
  await expect(page.getByRole('group', { name: 'Role' })).toBeVisible();
  await expect(page).toHaveURL(/\/app\/members$/);
});

test('lock screen: 5 wrong codes = logged out; "Log out" too', { tag: '@pr' }, async ({ page }) => {
  const { email, key } = await loginAsAdmin(page);
  const lock = async () => {
    await usedMinutesAgo(email, 31);
    await page.goto('/app');
    await expect(page.getByRole('heading', { name: 'Aangan is locked' })).toBeVisible();
  };
  await lock();
  // The code of the login is used up, so it is a wrong one here.
  const used = authenticatorCode(key, -5);
  for (const text of ['4 tries left', '3 tries left', '2 tries left', '1 try left']) {
    await page.getByLabel('6-digit code').fill(used);
    await expect(page.getByText(`Wrong code. ${text}.`)).toBeVisible();
  }
  await page.getByLabel('6-digit code').fill(used);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText('Please log in again.')).toBeVisible();

  await loginAsAdmin(page).then(async (next) => {
    await usedMinutesAgo(next.email, 31);
    await page.goto('/app');
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/app');
    await expect(page).toHaveURL(/\/login$/);
  });
});
