import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { firstTeamLogin, randomPhone, seedMember } from './panel-helpers';

// Phase 9.5 (P7 "Member help"): support finds a member, sees his number only after a tap, and writes down how the call went.

const main = (page: Page) => page.getByRole('main');

test('support finds a member by name, shows his number, writes down the call and a note', { tag: '@pr' }, async ({ page }) => {
  test.setTimeout(60_000);
  const phone = randomPhone();
  const name = `Kiran ${['Vyas', 'Shah', 'Mehta'][Math.floor(Math.random() * 3)]} ${Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 6)}`;
  const member = await seedMember('BROKER', 'ACTIVE', undefined, phone, { name });
  const email = await seedMember('STAFF', 'ACTIVE', undefined, undefined, { name: 'Meena Joshi' });
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(`UPDATE users SET staff_role_id = (SELECT id FROM staff_roles WHERE key = 'support') WHERE email = $1`, [email]);
  await firstTeamLogin(page, email);
  await main(page).getByRole('link', { name: /^Members Search/ }).click();
  await main(page).getByRole('searchbox').fill(name);
  await main(page).getByRole('link', { name: `View: ${name}` }).click();
  const short = `+91 ${phone.slice(0, 2)}••••${phone.slice(6)}`;
  await expect(main(page).getByText(short)).toBeVisible();
  await main(page).getByRole('button', { name: 'Show number' }).click();
  await expect(main(page).getByText(`+91 ${phone.slice(0, 5)} ${phone.slice(5)}`)).toBeVisible();
  await main(page).getByRole('button', { name: 'Add call' }).click();
  const card = page.getByRole('dialog');
  await expect(card.getByRole('button', { name: 'Save' })).toBeDisabled();
  await card.getByRole('button', { name: 'Later', exact: true }).click();
  await card.getByRole('button', { name: 'Tomorrow' }).click();
  // Back in the middle of it asks first.
  await page.goBack();
  await page.getByRole('alertdialog').getByRole('button', { name: 'No' }).click();
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(main(page).getByText(/^Call again on /)).toBeVisible();
  await main(page).getByRole('button', { name: 'Add note' }).click();
  await card.getByRole('textbox').fill('Speaks Gujarati');
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(card).toHaveCount(0);
  await expect(main(page).getByText('Speaks Gujarati')).toBeVisible();
  // His address book, customers and diary are nowhere.
  await expect(main(page).getByText(/diary|customers/i)).toHaveCount(0);
  const { rows } = await db.query(`SELECT a.action FROM audit_logs a JOIN users u ON u.id::text = a.entity_id::text WHERE u.email = $1 ORDER BY a.created_at`, [member]);
  expect(rows.map((r: { action: string }) => r.action)).toEqual(['member.phone_show', 'member.call', 'member.note']);
  await db.end();
});
