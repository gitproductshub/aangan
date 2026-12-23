import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { loginAsAdmin } from './panel-helpers';

// Super Admin / staff: 30 minutes without use = logged out (V5-24). What the open screen asks by itself is not use.

async function sql<T>(text: string, email: string): Promise<T> {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const res = await db.query(text, [email]);
  await db.end();
  return res.rows[0] as T;
}
const OF = `user_id = (SELECT id FROM users WHERE email = $1) AND revoked_at IS NULL`;
const used10MinutesAgo = (email: string) => sql(`UPDATE sessions SET last_seen_at = now() - interval '10 minutes' WHERE ${OF}`, email);
const minutesSinceUse = async (email: string) =>
  (await sql<{ m: number }>(`SELECT (extract(epoch FROM now() - last_seen_at) / 60)::float AS m FROM sessions WHERE ${OF}`, email)).m;
const askedAgain = (page: Page) => page.waitForResponse((r) => r.url().includes('/api/v1/admin/members?'));

test('Super Admin away from an open list: its own refreshes do not keep the login; a tap does; time over = login page', { tag: '@pr' }, async ({ page }) => {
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
