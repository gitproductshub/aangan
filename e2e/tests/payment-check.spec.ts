import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { loginAsAdmin } from './panel-helpers';

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
/** A payment of a test account that waits, as if the member had just typed the number. */
async function waiting(owner: string, utr: string): Promise<void> {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  // What an earlier try left behind is over.
  await db.query(`UPDATE payments SET state = 'PAID', decided_at = now() WHERE user_id = $1 AND state IN ('WAITING', 'EXPIRED', 'REFUSED')`, [owner]);
  await db.query(`UPDATE payments SET state = 'CANCELLED' WHERE user_id = $1 AND state = 'NEW'`, [owner]);
  await db.query(`UPDATE subscriptions SET state = 'OFF' WHERE user_id = $1 AND state <> 'OFF'`, [owner]);
  const { rows } = await db.query(
    `INSERT INTO payments (user_id, kind, role, tier, item, amount_paise, provider, mode) SELECT id, 'PLAN', role, 'NORMAL', '{"name":{"en":"Normal","hi":"Normal","gu":"Normal"},"price":599,"days":30,"limits":{},"features":[]}', 59900, 'UPI', 'LIVE' FROM users WHERE id = $1 RETURNING id`,
    [owner],
  );
  await db.query(`UPDATE payments SET state = 'WAITING', transaction_id = $2, sent_at = now() WHERE id = $1`, [rows[0].id, utr]);
  await db.query(`INSERT INTO subscriptions (user_id, role, tier, terms, state, starts_at, ends_at, payment_id) SELECT user_id, role, tier, item, 'PROVISIONAL', now(), now() + interval '24 hours', id FROM payments WHERE id = $1`, [rows[0].id]);
  await db.end();
}

// Phase 11.5 (V5-18): Super Admin looks into the bank app; not received with a reason, then found after all.
test('UPI check: a payment waits, "Not received" with a reason, "Found after all", the record', { tag: '@pr' }, async ({ page }, info) => {
  const phone = info.project.name === 'phone';
  const owner = phone ? '01992900-0000-7000-8000-000000000043' : '01992900-0000-7000-8000-000000000054'; // Test Developer 3, Test Vendor 4
  const utr = `5${String(Date.now()).slice(-10)}${phone ? 1 : 2}`;
  await waiting(owner, utr);
  await loginAsAdmin(page);
  await page.goto('/app/settings/payment');
  const main = page.getByRole('main');
  await main.getByRole('button', { name: /^UPI check/ }).click();
  // The payments of the test accounts are never between the real ones.
  await expect(main.getByRole('button', { name: 'Test accounts' })).toBeVisible();
  await expect(main.getByText(utr)).toHaveCount(0);
  await main.getByRole('button', { name: 'Test accounts' }).click();
  const line = main.getByRole('row').filter({ hasText: utr });
  await expect(line).toContainText('Runs, 24 hours left');
  expect(await fits(page)).toBe(true);

  await line.getByRole('button', { name: 'Not received' }).click();
  const card = page.getByRole('dialog', { name: 'Payment not received?' });
  await expect(card).toContainText(utr);
  await card.getByLabel('Reason', { exact: true }).fill('This UTR is not in our bank.');
  await card.getByRole('button', { name: 'Not received', exact: true }).click();
  await expect(line).toContainText('Not received, plan is off');

  await line.getByRole('button', { name: 'Found after all' }).click();
  await page.getByRole('dialog', { name: 'Is the money in your bank?' }).getByRole('button', { name: 'Payment received' }).click();
  await expect(line).toContainText('Received, plan is on');
  await expect(line.getByRole('button')).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  await main.getByRole('button', { name: 'Record of changes' }).click();
  await expect(main.getByText('Payment not received').first()).toBeVisible();
});
