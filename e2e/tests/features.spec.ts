import { expect, test } from '@playwright/test';
import pg from 'pg';
import { loginAs, loginAsAdmin, seedMember } from './panel-helpers';

// Phase 10.5 (P1 Master Control 1, 2, 3, 6). Only one broker of this test gets it another way: nobody else in the other tests notices.
test('features on and off: one member, coming soon, hidden, back to default', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(120_000);
  const name = `Kiran ${Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 6)}`;
  const email = await seedMember('BROKER', 'ACTIVE', undefined, undefined, { name });
  const his = await browser.newPage();
  await loginAs(his, email);
  const diary = async () => {
    await his.goto('/app/diary');
    await his.waitForLoadState('networkidle');
    return his.getByRole('main').innerText();
  };
  expect(await diary()).not.toContain('Coming soon');

  await loginAsAdmin(page);
  await page.goto('/app/settings');
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'Features on and off', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/settings\/features$/);
  await main.getByRole('group', { name: 'Which panel' }).getByRole('button', { name: /^Broker/ }).click();
  const card = page.getByRole('dialog');
  const open = () => main.getByRole('button', { name: /^(View|Change): Diary$/ }).click();
  const save = async (way: string, reason: string) => {
    await card.getByRole('radio', { name: new RegExp(`^${way}`) }).check({ force: true });
    await card.getByRole('textbox', { name: 'Reason' }).fill(reason);
    await card.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(card).toHaveCount(0);
  };
  await open();
  await card.getByLabel('For whom').selectOption({ label: 'One member ...' });
  await card.getByRole('searchbox').fill(name);
  await card.getByRole('button', { name: new RegExp(name) }).click();
  await expect(card.getByLabel('For whom')).toContainText(name);
  await expect(card.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await save('Coming soon', 'We are still working on it');
  await expect(main.getByText(/\d+ members?$/).first()).toBeVisible();

  // At once: the line stays in his menu, the page says it in plain words, no red error.
  expect(await diary()).toContain('Coming soon');
  await expect(his.locator('a[href="/app/diary"]').first()).toBeAttached();
  expect((await his.request.get('/api/v1/broker/diary/contacts')).status()).toBe(403);

  await open();
  await card.getByLabel('For whom').selectOption({ label: `${name} (Coming soon)` });
  await save('Hidden', 'Not for him now');
  expect(await diary()).toContain('Not open now');
  await his.goto('/app');
  await expect(his.getByRole('button', { name: 'Profile' })).toBeVisible();
  for (const link of await his.locator('a[href^="/app/diary"]').all()) await expect(link).toBeHidden();

  // As for the others again: his diary is there.
  await open();
  await card.getByLabel('For whom').selectOption({ label: `${name} (Hidden)` });
  await save('Like the others', 'He may have it again');
  expect(await diary()).not.toContain('Not open now');
  await his.close();

  await page.goto('/app/settings/activity');
  await expect(main.getByText('Feature on or off').first()).toBeVisible();
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  // Every step is kept (history, 10.6).
  expect((await db.query('SELECT count(*)::int AS n FROM feature_rules r JOIN users u ON u.id = r.user_id WHERE u.email = $1 AND r.ended_at IS NOT NULL', [email])).rows[0].n).toBe(2);
  await db.end();
});
