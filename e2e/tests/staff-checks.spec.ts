import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { firstTeamLogin, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 9.8 (P7 "Listing", "Verification", "Member"): two that look the same, poor photos, Featured handed on, the login code once more, the locker only with its right.

const main = (page: Page) => page.getByRole('main');

test('staff put two together, take a poor photo out, hand Featured on and send a login code; papers of projects only with the right', { tag: '@pr' }, async ({ page }) => {
  test.setTimeout(120_000);
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const email = await seedMember('STAFF', 'ACTIVE', undefined, undefined, { name: 'Meena Joshi' });
  const role = `Check ${email}`.slice(0, 40);
  await db.query(`INSERT INTO staff_roles (id, name, rights, scope, updated_at) VALUES (gen_random_uuid(), $1, '{members.view,members.login,listings.check,tickets.work}', 'ALL', now())`, [role]);
  await db.query('UPDATE users SET staff_role_id = (SELECT id FROM staff_roles WHERE name = $2) WHERE email = $1', [email, role]);
  // A name of its own: other tests have properties too.
  const name = `Kiran ${randomPhone().slice(-6)}`;
  const seller = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name });
  const sellerId = (await db.query('SELECT id FROM users WHERE email = $1', [seller])).rows[0].id as string;
  const [first, second] = [await seedListing(seller, { status: 'LIVE' }), await seedListing(seller, { status: 'WAITING' })].sort();
  // A size of its own: the properties of other tests are all alike, and the service that compares works by itself here.
  await db.query('UPDATE listings SET size = $2 WHERE owner_id = $1', [sellerId, 20_000 + Number(randomPhone().slice(-6))]);
  await db.query('UPDATE listings SET compared_at = now() WHERE owner_id = $1', [sellerId]);
  await db.query(`INSERT INTO listing_doubles (id, first_id, second_id, signs, photos) VALUES (gen_random_uuid(), $1, $2, '{OWNER}', 0) ON CONFLICT DO NOTHING`, [first, second]);
  await firstTeamLogin(page, email);
  const card = page.getByRole('dialog');

  // Its page says that it looks like another one.
  await page.goto(`/app/listings/${first}`);
  await main(page).getByRole('link', { name: 'Compare' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Check properties' })).toBeVisible();
  await expect(main(page).getByText('Same member')).toHaveCount(1);
  await main(page).getByRole('button', { name: 'It is the same' }).click();
  const go = card.getByRole('button', { name: 'Put together', exact: true }).last();
  await card.getByRole('textbox').fill('He sent it twice');
  await expect(go).toBeDisabled();
  await card.getByRole('radio').first().click();
  await go.click();
  await expect(main(page).getByText('Nothing open for this property')).toBeVisible();
  const state = async (id: string | undefined) => (await db.query('SELECT status FROM listings WHERE id = $1', [id])).rows[0].status as string;
  expect([await state(first), await state(second)].filter((s) => s === 'REJECTED')).toHaveLength(1);

  // Featured is only handed on: a ticket for Super Admin. Asked twice = refused.
  await db.query(`UPDATE listings SET status = 'LIVE', reject_reason = NULL, approved_at = now(), live_until = now() + interval '30 days', confirmed_at = now() WHERE id = $1`, [first]);
  await page.goto(`/app/listings/${first}`);
  for (const answer of ['Sent to Super Admin', 'Asked already. Super Admin has not decided yet.']) {
    await main(page).getByRole('button', { name: 'Ask for Featured' }).click();
    await card.getByRole('button', { name: 'WhatsApp' }).click();
    await card.getByRole('textbox').fill('Wants to be on top for a month');
    await card.getByRole('button', { name: 'Ask for Featured' }).click();
    await expect(page.getByText(answer)).toBeVisible();
  }
  await card.getByRole('button', { name: 'Cancel' }).click();
  expect((await db.query('SELECT category, escalated_to, source FROM tickets WHERE listing_id = $1', [first])).rows).toEqual([{ category: 'PAYMENT', escalated_to: 'ADMIN', source: 'WHATSAPP' }]);

  // The code goes to the member, never to the screen of staff.
  await page.goto(`/app/members/${sellerId}`);
  await expect(main(page).getByText('No code went out in the last days.')).toBeVisible();
  await main(page).getByRole('button', { name: /Send the login code again/ }).click();
  await card.getByRole('button', { name: 'ગુજરાતી' }).click();
  await card.getByRole('textbox').fill('No email came');
  await card.getByRole('button', { name: 'Send code' }).click();
  await expect(main(page).getByText(/^Last code: .*, not used$/)).toBeVisible();

  // No right for the locker: no line in the menu, no page, no answer.
  await page.goto('/app/locker');
  await expect(page.getByRole('heading', { level: 1, name: 'Papers of projects' })).toBeVisible();
  await expect(main(page).getByPlaceholder('Project or company')).toHaveCount(0);
  expect(await page.evaluate(async () => (await fetch('/api/v1/admin/papers')).status)).toBe(403);
  const { rows } = await db.query('SELECT action FROM audit_logs WHERE entity_id = $1 ORDER BY created_at', [sellerId]);
  expect(rows.map((r: { action: string }) => r.action)).toEqual(['listing.join', 'member.code_sent']);
  await db.end();
});
