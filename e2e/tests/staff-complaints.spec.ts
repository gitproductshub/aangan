import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { firstTeamLogin, loginAs, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 9.9 (P7 "Complaint aur report", "Member se baat"): a member complains about somebody, staff warn him, and call who has to be called.

const main = (page: Page) => page.getByRole('main');

test('a member complains about a vendor; staff warn the vendor, both get their message, and a member to call is called', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(120_000);
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const idOf = async (email: string) => (await db.query('SELECT id FROM users WHERE email = $1', [email])).rows[0].id as string;
  const tag = randomPhone().slice(-6);
  const email = await seedMember('STAFF', 'ACTIVE', undefined, undefined, { name: 'Meena Joshi' });
  const role = `Complaints ${email}`.slice(0, 40);
  await db.query(`INSERT INTO staff_roles (id, name, rights, scope, updated_at) VALUES (gen_random_uuid(), $1, '{complaints.work,outreach.work}', 'ALL', now())`, [role]);
  await db.query('UPDATE users SET staff_role_id = (SELECT id FROM staff_roles WHERE name = $2) WHERE email = $1', [email, role]);
  const [who, vendor] = [await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: `Kiran ${tag}` }), await seedMember('VENDOR', 'ACTIVE', undefined, randomPhone(), { name: `Hitesh ${tag}` })];
  // They know each other: the vendor wrote about his property.
  await db.query('INSERT INTO enquiries (id, listing_id, from_id, to_id, updated_at) VALUES (gen_random_uuid(), $3, $2, $1, now())', [await idOf(who), await idOf(vendor), await seedListing(who, { status: 'LIVE' })]);
  const caller = await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name: `Nita ${tag}` });
  const card = page.getByRole('dialog');

  // The member: "Report a problem", a person, whom.
  await loginAs(page, who);
  await page.goto('/app/help');
  await main(page).getByRole('button', { name: 'Report a problem' }).click();
  await card.getByRole('button', { name: 'A person' }).click();
  await card.getByRole('button', { name: 'Behaves badly' }).click();
  await card.getByRole('combobox', { name: 'Who is it?' }).selectOption(`Hitesh ${tag}, Vendor`);
  await card.getByRole('textbox').fill('He shouts at me on the phone.');
  await card.getByRole('button', { name: 'Send' }).click();
  await expect(card.getByText(/^Ticket \d+/)).toBeVisible();
  const { rows } = await db.query('SELECT id, ticket_id FROM complaints WHERE from_id = $1 AND about_id = $2', [await idOf(who), await idOf(vendor)]);
  expect(rows).toHaveLength(1);

  // Staff: the queue, the complaint, a warning.
  const team = await (await browser.newContext({ viewport: page.viewportSize(), baseURL: 'http://localhost:3000' })).newPage();
  await firstTeamLogin(team, email);
  const step = team.getByRole('dialog');
  await team.goto('/app/complaints');
  await expect(main(team).getByRole('link').first()).toBeVisible();
  await team.goto(`/app/complaints/${rows[0].id}`);
  await expect(main(team).getByText('He shouts at me on the phone.')).toBeVisible();
  await expect(main(team).getByRole('button', { name: /^Suspend/ })).toHaveCount(0);
  await main(team).getByRole('button', { name: /^Warn/ }).click();
  const warn = step.getByRole('button', { name: 'Warn', exact: true });
  await step.getByRole('textbox', { name: 'Reason' }).fill('He said it himself');
  await expect(warn).toBeDisabled();
  await step.getByRole('combobox').selectOption({ index: 2 });
  await warn.click();
  await expect(main(team).getByText('Who complained got the answer.')).toBeVisible();
  const told = await db.query('SELECT t.user_id, m.event FROM tickets t JOIN ticket_messages m ON m.ticket_id = t.id WHERE t.user_id = ANY ($1) AND m.event IS NOT NULL ORDER BY m.id', [[await idOf(who), await idOf(vendor)]]);
  expect(told.rows.map((r) => r.event).sort()).toEqual(['COMPLAINT_DONE', 'WARNING']);

  // The member reads the answer in his ticket.
  await page.goto(`/app/my-tickets/${rows[0].ticket_id}`);
  await expect(main(page).getByText('He shouts at me on the phone.')).toBeVisible();
  await expect(main(page).getByText(/Meena/)).toHaveCount(0);

  // A new broker without his first steps: call, write down, and he leaves the list.
  await team.goto('/app/follow-up');
  await main(team).getByRole('button', { name: /^New/ }).click();
  // Other tests make new members too: she can stand on a later page.
  const nita = team.getByRole('button', { name: new RegExp(`Nita ${tag}`) });
  await expect(async () => {
    const next = main(team).getByRole('button', { name: 'Next', exact: true });
    const here = await nita.waitFor({ timeout: 1500 }).then(() => true, () => false);
    // Slow pages can let her slip by: at the end the search starts again from the first page.
    if (!here && (await next.isDisabled())) await team.reload();
    else if (!here) await next.click({ timeout: 1000 });
    await expect(nita).toBeVisible({ timeout: 1500 });
    // Another new member in this moment moves her down, maybe to the next page: looked for again.
    await nita.click({ timeout: 1500 });
  }).toPass({ timeout: 60_000 });
  await step.getByRole('button', { name: 'Show number' }).click();
  await expect(step.getByText(/^\+91 \d{5} \d{5}$/)).toBeVisible();
  await step.getByRole('button', { name: 'Add call' }).click();
  await step.getByRole('button', { name: 'We talked' }).click();
  await step.getByRole('button', { name: 'Save' }).click();
  await expect(team.getByRole('button', { name: new RegExp(`Nita ${tag}`) })).toHaveCount(0);
  const id = await idOf(caller);
  // The change log is written a moment after the answer.
  await expect.poll(async () => (await db.query('SELECT action FROM audit_logs WHERE entity_id = $1 ORDER BY created_at', [id])).rows.map((r) => r.action)).toEqual(['member.phone_show', 'member.call']);
  await db.end();
});
