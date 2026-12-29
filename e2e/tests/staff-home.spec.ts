import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { firstTeamLogin, loginAsAdmin, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 9.11 (P7 Dashboard): what waits today, my tickets with the timer, the work of the team; what is sent on reaches Super Admin's Home.

const main = (page: Page) => page.getByRole('main');

test('a new ticket: on Home of the team, in the timer of who takes it, in the work of the team, and on Super Admin\'s Home once it is sent on', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(120_000);
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const staff = async (role: string, name: string) => {
    const email = await seedMember('STAFF', 'ACTIVE', undefined, undefined, { name });
    await db.query('UPDATE users SET staff_role_id = (SELECT id FROM staff_roles WHERE key = $2) WHERE email = $1', [email, role]);
    const team = await (await browser.newContext({ viewport: page.viewportSize(), baseURL: 'http://localhost:3000' })).newPage();
    await firstTeamLogin(team, email);
    return team;
  };
  const tag = randomPhone().slice(-6);
  const [who, agentName] = [`Kiran ${tag}`, `Meena ${tag}`];
  const email = await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name: who });
  const { rows } = await db.query(
    `INSERT INTO tickets (id, user_id, category, priority, status, asked_at, due_at, updated_at)
     SELECT gen_random_uuid(), id, 'LOGIN', 'URGENT', 'NEW', now(), now() + interval '30 days', now() FROM users WHERE email = $1 RETURNING id, number`,
    [email],
  );
  const { id, number } = rows[0] as { id: string; number: number };

  const agent = await staff('support', agentName);
  const lead = await staff('lead', `Asha ${tag}`);
  await expect(main(agent).getByText('No ticket of yours is open')).toBeVisible();
  await expect(main(agent).getByText('Work of the team')).toHaveCount(0);
  await main(agent).getByRole('link', { name: /^New tickets/ }).click();
  await expect(main(agent).getByRole('button', { name: /^To take/ })).toHaveAttribute('aria-pressed', 'true');
  await agent.goto(`/app/tickets/${id}`);
  await main(agent).getByRole('button', { name: 'Take it' }).click();
  await expect(main(agent).getByRole('button', { name: 'Give back' })).toBeVisible();

  // Home: his ticket with the time that is left.
  await agent.goto('/app');
  const mine = main(agent).getByRole('link', { name: new RegExp(who) });
  await expect(mine).toContainText(`Ticket ${number}`);
  await expect(mine).toContainText('Urgent');
  await expect(mine).toContainText(/ left/);
  // The lead sees how much each one has.
  await lead.goto('/app');
  await expect(main(lead).getByRole('listitem').filter({ hasText: agentName })).toContainText('1 open');

  await mine.click();
  await main(agent).getByRole('button', { name: 'Send on', exact: true }).click();
  await agent.getByRole('dialog').getByLabel('What do you need?').fill('Only you decide this');
  await agent.getByRole('dialog').getByRole('button', { name: 'Send on', exact: true }).click();
  await expect(main(agent).getByText('Sent on to: Super Admin')).toBeVisible();

  await loginAsAdmin(page);
  await page.goto('/app/todo?kind=ticket');
  // The newest stand at the end of the list.
  await db.query(`UPDATE tickets SET asked_at = now() - interval '900 days' WHERE id = $1`, [id]);
  await page.reload();
  const line = page.getByRole('link', { name: new RegExp(who) });
  await expect(line).toHaveAttribute('href', `/app/tickets/${id}`);
  await line.click();
  await expect(main(page).getByText('Only you decide this')).toBeVisible();
  await db.end();
});

// V4-6: the record of an agreement in a dispute: staff ask in the ticket, Super Admin says yes for that one, and staff read it.
test('an agreement in a dispute: asked, allowed by Super Admin, read by staff without what a broker keeps for himself', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const tag = randomPhone().slice(-6);
  const [giver, taker] = [await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name: `Kiran ${tag}` }), await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name: `Hitesh ${tag}` })];
  const listing = await seedListing(giver, { status: 'LIVE' });
  const { rows } = await db.query(
    `INSERT INTO agreements (id, kind, listing_id, from_id, to_id, status, turn_id, answer_by, updated_at)
     SELECT gen_random_uuid(), 'BROKER_BROKER', $1, a.id, b.id, 'PENDING', b.id, now() + interval '3 days', now() FROM users a, users b WHERE a.email = $2 AND b.email = $3 RETURNING id, number, from_id`,
    [listing, giver, taker],
  );
  const { id: agreement, number, from_id: from } = rows[0] as { id: string; number: number; from_id: string };
  await db.query(
    `INSERT INTO agreement_versions (id, agreement_id, no, by_id, fee_kind, fee, days, exclusive, words, property)
     VALUES (gen_random_uuid(), $1, 1, $2, 'PERCENT', 50, 90, false, 'I come along to every visit.', '{"purpose":"SELL","form":"HOME","type":null,"city":null,"area":{"en":"Secret Road","hi":null,"gu":null},"bhk":3,"size":null,"unit":null,"price":4500000}')`,
    [agreement, from],
  );
  await db.query(`UPDATE listings SET off_website = true WHERE id = $1`, [listing]);
  const { rows: made } = await db.query(
    `INSERT INTO tickets (id, user_id, category, status, asked_at, due_at, updated_at) SELECT gen_random_uuid(), id, 'OTHER', 'NEW', now(), now() + interval '30 days', now() FROM users WHERE email = $1 RETURNING id`,
    [taker],
  );
  const ticket = `/app/tickets/${made[0].id}`;
  const email = await seedMember('STAFF', 'ACTIVE', undefined, undefined, { name: `Meena ${tag}` });
  await db.query(`UPDATE users SET staff_role_id = (SELECT id FROM staff_roles WHERE key = 'support') WHERE email = $1`, [email]);
  await db.end();
  const team = await (await browser.newContext({ viewport: page.viewportSize(), baseURL: 'http://localhost:3000' })).newPage();
  await firstTeamLogin(team, email);
  await team.goto(ticket);
  await main(team).getByRole('button', { name: 'Read an agreement' }).click();
  const card = team.getByRole('dialog');
  await card.getByLabel('Number of the agreement').fill('999999998');
  await card.getByLabel('Why do you need it?').fill('He says his part was not paid');
  await card.getByRole('button', { name: 'Ask Super Admin' }).click();
  await expect(card.getByText('No such agreement of this member.')).toBeVisible();
  await card.getByLabel('Number of the agreement').fill(`AG-${number}`);
  await card.getByRole('button', { name: 'Ask Super Admin' }).click();
  await expect(main(team).getByText('Waits for Super Admin')).toBeVisible();
  await expect(main(team).getByRole('link', { name: 'Read the agreement' })).toHaveCount(0);

  await loginAsAdmin(page);
  await page.goto(ticket);
  await expect(main(page).getByRole('link', { name: 'See the agreement' })).toHaveAttribute('href', `/app/agreements/${agreement}`);
  await main(page).getByRole('button', { name: 'Allow', exact: true }).click();
  await expect(main(page).getByText('Allowed', { exact: true })).toBeVisible();

  await team.reload();
  await main(team).getByRole('link', { name: 'Read the agreement' }).click();
  await expect(main(team).getByText('I come along to every visit.')).toBeVisible();
  await expect(main(team).getByText('What it is about stays private.')).toBeVisible();
  await expect(main(team).getByText(/Secret Road/)).toHaveCount(0);
  await team.getByRole('button', { name: 'Go back' }).click();
  await expect(team).toHaveURL(new RegExp(`${ticket}$`));
});
