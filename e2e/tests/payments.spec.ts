import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { firstTeamLogin, loginAs, seedMember } from './panel-helpers';

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const main = (page: Page) => page.getByRole('main');

// Phase 11.7 (P1, P7 "Finance Manager: payments aur invoices, alag menu"): he looks into the bank, says "received", and the same bill is there for him and for the member.
test('Finance Manager: a payment waits on Home, is received, and its bill is there for him and for the member', { tag: '@pr' }, async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const utr = `7${String(Date.now()).slice(-10)}${info.project.name === 'phone' ? 1 : 2}`;
  const who = `Kiran ${utr.slice(-6)}`;
  const email = await seedMember('BROKER', 'ACTIVE', undefined, undefined, { name: who });
  const { rows } = await db.query(
    `INSERT INTO payments (user_id, kind, role, tier, item, amount_paise, provider, mode) SELECT id, 'PLAN', role, 'NORMAL', '{"name":{"en":"Normal","hi":"Normal","gu":"Normal"},"price":599,"days":30,"limits":{"properties":100,"leads":300,"photos":25,"videoMinutes":6},"features":["customers"]}', 59900, 'UPI', 'LIVE' FROM users WHERE email = $1 RETURNING id, number`,
    [email],
  );
  const { id } = rows[0] as { id: string };
  await db.query(`UPDATE payments SET state = 'WAITING', transaction_id = $2, sent_at = now() WHERE id = $1`, [id, utr]);
  await db.query(`INSERT INTO subscriptions (user_id, role, tier, terms, state, starts_at, ends_at, payment_id) SELECT user_id, role, tier, item, 'PROVISIONAL', now(), now() + interval '24 hours', id FROM payments WHERE id = $1`, [id]);
  const staff = await seedMember('STAFF', 'ACTIVE', undefined, undefined, { name: 'Hetal Shah' });
  await db.query(`UPDATE users SET staff_role_id = (SELECT id FROM staff_roles WHERE key = 'finance') WHERE email = $1`, [staff]);
  await db.end();

  await firstTeamLogin(page, staff);
  await main(page).getByRole('link', { name: /^Payments to check/ }).click();
  await expect(page).toHaveURL(/\/app\/payments\?show=check$/);
  await expect(main(page).getByRole('button', { name: 'Test accounts' })).toHaveCount(0);
  await main(page).getByRole('button', { name: 'All', exact: true }).click();
  // The UTR is what he has in his hand.
  await main(page).getByRole('searchbox').fill(utr);
  await page.waitForResponse((r) => r.url().includes(`q=${utr}`));
  const link = main(page).getByRole('link', { name: new RegExp(`${who}|INV-`) });
  await expect(link).toHaveCount(1);
  await expect(main(page).getByText(who)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await link.click();
  await expect(main(page).getByText('No bill yet')).toBeVisible();
  await main(page).getByRole('button', { name: 'Payment received' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Payment received' }).click();
  const bill = main(page).getByRole('region', { name: 'Bill' });
  await expect(bill).toContainText('Broker plan: Normal');
  await expect(bill).toContainText(utr);
  await expect(main(page).getByRole('region', { name: 'What happened' })).toContainText('by Hetal Shah');
  expect(await fits(page)).toBe(true);
  // The method, the keys and the prices stay with Super Admin.
  await page.goto('/app/settings/payment');
  await expect(main(page).getByText('UPI ID')).toHaveCount(0);

  const member = await (await browser.newContext({ viewport: page.viewportSize(), baseURL: 'http://localhost:3000' })).newPage();
  await loginAs(member, email);
  await member.goto('/app/plan');
  await main(member).getByRole('region', { name: 'My bills' }).getByRole('link').click();
  await expect(main(member).getByRole('heading', { name: 'Payment received' })).toBeVisible();
  await expect(main(member).getByRole('region', { name: 'Bill' })).toContainText(who);
  expect(await fits(member)).toBe(true);
  // The paper has only the sheet, nothing of the app.
  await member.emulateMedia({ media: 'print' });
  await expect(member.locator('body > div > article')).toBeVisible();
  await expect(main(member)).toBeHidden();
  await member.context().close();
});
