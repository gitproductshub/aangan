import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { firstTeamLogin, loginAs, randomPhone, seedMember } from './panel-helpers';

// Phase 9.3 (P7 "Support tickets"): the inbox of the team: take, note, ready reply, solved; the member gets only the answer.

const main = (page: Page) => page.getByRole('main');
const sql = async (text: string, values: unknown[]) => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const { rows } = await db.query<Record<string, string | null>>(text, values);
  await db.end();
  return rows;
};
/** Somebody of the team with this role of the PDF. */
const seedStaff = async (role: string, name: string) => {
  const email = await seedMember('STAFF', 'ACTIVE', undefined, undefined, { name });
  await sql('UPDATE users SET staff_role_id = (SELECT id FROM staff_roles WHERE key = $2) WHERE email = $1', [email, role]);
  return email;
};

test('a ticket from the member to the team and back: taken, note, ready reply, solved; a call written down', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(90_000);
  const phone = randomPhone();
  const email = await seedMember('CUSTOMER', 'ACTIVE', undefined, phone, { name: 'Kiran Vyas' });
  await loginAs(page, email);
  await page.goto('/app/my-tickets');
  const { id } = await page.evaluate(async () => {
    const res = await fetch('/api/v1/my-tickets', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify({ category: 'LISTING', words: 'The photos do not come up', page: '/app/listings' }) });
    return (await res.json()) as { id: string };
  });

  const staff = await (await browser.newContext({ viewport: page.viewportSize() })).newPage();
  await firstTeamLogin(staff, await seedStaff('support', 'Meena Joshi'));
  await main(staff).getByRole('link', { name: /^Tickets/ }).click();
  await expect(main(staff).getByRole('button', { name: /^To take/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(main(staff).getByRole('link', { name: 'View: Kiran Vyas' }).or(main(staff).getByRole('link', { name: /^View: / }).first()).first()).toBeVisible();
  await staff.goto(`/app/tickets/${id}`);
  const talk = main(staff);
  await expect(talk.getByText('The photos do not come up')).toBeVisible();
  await talk.getByRole('button', { name: 'Take it' }).click();
  await expect(talk.getByRole('button', { name: 'Give back' })).toBeVisible();
  // The number is short until it is asked for, and that is written down.
  await expect(talk.getByText(`+91 ${phone.slice(0, 2)}••••${phone.slice(6)}`)).toBeVisible();
  await talk.getByRole('button', { name: 'Show number' }).click();
  await expect(talk.getByText(`+91 ${phone.slice(0, 5)} ${phone.slice(5)}`)).toBeVisible();
  expect(await sql(`SELECT 1 AS n FROM audit_logs a JOIN users u ON u.id::text = a.entity_id::text WHERE u.email = $1 AND a.action = 'member.phone_show'`, [email])).toHaveLength(1);
  // A note: only for the team. Back in the middle of it asks first.
  await talk.getByRole('button', { name: 'Note for the team' }).click();
  await talk.getByRole('textbox', { name: 'Note for the team' }).fill('He called twice');
  await staff.goBack();
  await staff.getByRole('alertdialog').getByRole('button', { name: 'No' }).click();
  await talk.getByRole('button', { name: 'Save note' }).click();
  await expect(talk.getByText('Only the team', { exact: true })).toBeVisible();
  // A ready reply in Hindi, and solved.
  await talk.getByRole('button', { name: 'Answer', exact: true }).click();
  await talk.getByRole('button', { name: 'हिं' }).click();
  await talk.getByLabel('Ready replies').selectOption({ index: 1 });
  await expect(talk.getByRole('textbox', { name: 'Answer' })).not.toHaveValue('');
  await talk.getByRole('button', { name: 'It is solved' }).click();
  await talk.getByRole('button', { name: 'Send answer' }).click();
  await expect(talk.getByText('Solved', { exact: true }).filter({ visible: true }).first()).toBeVisible();

  await page.goto(`/app/my-tickets/${id}`);
  await expect(main(page).getByRole('button', { name: /star/i })).toHaveCount(5);
  await expect(main(page).getByText('He called twice')).toHaveCount(0);
  await expect(main(page).getByText('Meena Joshi')).toHaveCount(0);

  // The same member calls: found by his number, and he sees it in his tickets.
  await staff.goto('/app/tickets');
  await main(staff).getByRole('button', { name: 'Add ticket' }).click();
  const card = staff.getByRole('dialog');
  await card.getByLabel('Phone of the member').fill(phone);
  await expect(card.getByText('Kiran Vyas')).toBeVisible();
  await card.getByRole('button', { name: 'Plan, payment' }).click();
  await card.getByLabel('What does the member want?').fill('Asked how to pay');
  await card.getByRole('button', { name: 'Save ticket' }).click();
  await expect(staff).toHaveURL(/\/app\/tickets\/[0-9a-f-]{36}$/);
  await page.goto(`/app/my-tickets/${staff.url().split('/').pop()}`);
  await expect(main(page).getByText('You called us')).toBeVisible();
  // Phase 9.4: the first one is the same problem again: both go on as one ticket, and Super Admin has to look at it.
  await main(staff).getByRole('button', { name: 'Duplicate' }).click();
  await staff.getByRole('radio').first().click();
  await staff.getByRole('button', { name: 'Put together' }).click();
  await expect(staff).toHaveURL(new RegExp(`/app/tickets/${id}$`));
  await expect(talk.getByText('Asked how to pay')).toBeVisible();
  await talk.getByRole('button', { name: 'Send on', exact: true }).click();
  await staff.getByRole('dialog').getByLabel('What do you need?').fill('Only you decide about money');
  await staff.getByRole('dialog').getByRole('button', { name: 'Send on', exact: true }).click();
  await expect(talk.getByText('Sent on to: Super Admin')).toBeVisible();
  await expect(talk.getByText('Only you decide about money')).toBeVisible();
  await staff.goto('/app/tickets');
  await main(staff).getByRole('searchbox').fill(phone);
  await expect(main(staff).getByRole('link', { name: 'View: Kiran Vyas' })).toHaveCount(1);
  await staff.context().close();
  await page.goto('/app/my-tickets');
  expect(await page.evaluate(async () => ((await (await fetch('/api/v1/my-tickets?limit=20')).json()) as { total: number }).total)).toBe(1);
  await page.goto(`/app/my-tickets/${id}`);
  await expect(main(page).getByText('Asked how to pay')).toBeVisible();
  await expect(main(page).getByText('Only you decide about money')).toHaveCount(0);
});

test('staff without the right have no tickets: not in the menu, not by the address', async ({ page }) => {
  await firstTeamLogin(page, await seedStaff('verification', 'Ravi Vyas'));
  await expect(main(page).getByRole('link', { name: /^Shop badges/ })).toBeVisible();
  await expect(main(page).getByRole('link', { name: /^Tickets/ })).toHaveCount(0);
  await page.goto('/app/tickets');
  await expect(page).toHaveURL(/\/app$/);
});
