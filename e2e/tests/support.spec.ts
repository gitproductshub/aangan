import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { loginAs, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 9.2 (Common p4): Help on every screen, report a problem with a picture, my tickets, stars, error screen with one tap.

const main = (page: Page) => page.getByRole('main');
const help = (page: Page) => page.getByRole('button', { name: /^Help/ }).filter({ visible: true });
const PICTURE = new URL('../../apps/web/public/icons/icon-512.png', import.meta.url).pathname;
const sql = async (text: string, values: unknown[]) => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const { rows } = await db.query<{ number: number; error_code: string | null; screen: string | null }>(text, values);
  await db.end();
  return rows;
};

test('help from any screen: a report with a picture, the ticket, one more word, solved and stars', { tag: '@pr' }, async ({ page }) => {
  test.setTimeout(60_000);
  const email = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Kiran Vyas' });
  await loginAs(page, email);
  await page.goto('/app/plan');
  await help(page).click();
  const card = page.getByRole('dialog', { name: 'Help' });
  // Questions first; the ones about money on the page of the plan.
  await expect(card.getByRole('heading').nth(1)).toHaveText('Money');
  // Back closes only the card.
  await page.goBack();
  await expect(card).toHaveCount(0);
  await expect(page).toHaveURL(/\/app\/plan$/);
  await help(page).click();
  await card.getByRole('button', { name: /^Report a problem/ }).click();
  const form = page.getByRole('dialog', { name: 'Report a problem' });
  await expect(form.getByRole('button', { name: 'Plan, payment' })).toHaveAttribute('aria-pressed', 'true');
  await form.getByLabel('What happened?').fill('My places are not right');
  await form.locator('input[type=file]').setInputFiles(PICTURE);
  await expect(form.getByRole('img', { name: 'Picture 1' })).toBeVisible();
  // Back in the middle of it asks first, and nothing is lost.
  await page.goBack();
  await page.getByRole('alertdialog').getByRole('button', { name: 'No' }).click();
  await expect(form.getByLabel('What happened?')).toHaveValue('My places are not right');
  await form.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByRole('link', { name: 'See my ticket' }).click();
  await page.waitForURL(/\/app\/my-tickets\/[0-9a-f-]{36}$/);
  await expect(main(page).getByText('My places are not right')).toBeVisible();
  await expect(main(page).getByRole('button', { name: /Picture 1/ })).toBeVisible();
  const id = page.url().split('/').pop() ?? '';
  expect((await sql('SELECT number, error_code, screen FROM tickets WHERE id = $1', [id]))[0]?.screen).toBe('/app/plan');

  await main(page).getByLabel('Your answer').fill('One more word');
  await main(page).getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('Your answer is sent')).toBeVisible();
  await expect(main(page).getByLabel('Your answer')).toHaveValue('');
  await expect(main(page).getByText('One more word')).toBeVisible();
  // Aangan solves it: the dot at Help, the ticket in the list, the stars.
  await sql(`UPDATE tickets SET status = 'SOLVED', unread = true, waits_since = now(), answered_at = now() WHERE id = $1`, [id]);
  await page.goto('/app/plan');
  await expect(page.getByRole('button', { name: 'Help (1 new)' }).filter({ visible: true })).toBeVisible();
  await page.goto('/app/my-tickets');
  await expect(main(page).getByText('Answered').filter({ visible: true })).toBeVisible();
  await main(page).getByRole('link', { name: /Ticket \d+/ }).filter({ visible: true }).first().click();
  await main(page).getByRole('button', { name: /4/ }).click();
  await main(page).getByRole('button', { name: 'Send stars' }).click();
  await expect(page.getByText('Thank you')).toBeVisible();
  // Still not right: a word opens it again.
  await main(page).getByLabel('Your answer').fill('It came back');
  await main(page).getByRole('button', { name: 'Send', exact: true }).click();
  await expect(main(page).getByText(/You opened it again/)).toBeVisible();
  await page.goto('/app/help');
  await expect(help(page)).toHaveCount(0);
});

test('a blocked member reaches support; a ticket of somebody else is not there', async ({ page }) => {
  const other = await seedMember('BROKER', 'ACTIVE', undefined, randomPhone());
  await loginAs(page, other);
  const made = await page.request.post('/api/v1/my-tickets', { data: { category: 'OTHER', words: 'A word of the broker', page: '/app', appVersion: 'dev' }, headers: { 'Idempotency-Key': '6f0d3c1e-0000-4000-8000-00000000a001' } });
  const { id } = (await made.json()) as { id: string };
  await page.context().clearCookies();
  await loginAs(page, await seedMember('CUSTOMER', 'BLOCKED', undefined, randomPhone()));
  await page.getByRole('link', { name: 'Report a problem' }).click();
  await page.waitForURL('**/app/help');
  await main(page).getByRole('button', { name: /^Report a problem/ }).click();
  await page.getByRole('button', { name: 'Something else' }).click();
  await page.getByLabel('What happened?').fill('Why is my account blocked?');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByRole('link', { name: 'See my ticket' }).click();
  await expect(main(page).getByText('Why is my account blocked?')).toBeVisible();
  await page.goto(`/app/my-tickets/${id}`);
  await expect(main(page).getByText('This ticket is not here')).toBeVisible();
  // Nothing else of the panel opens.
  await page.goto('/app/listings');
  await expect(main(page).getByText('Account is blocked')).toBeVisible();
});

test('error screen: one tap makes a ticket with the error number; a visitor gets the contact form', async ({ page }) => {
  const email = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone());
  await seedListing(email);
  await loginAs(page, email);
  // An answer nobody expects, so that the page really breaks.
  await page.route(/\/api\/v1\/my-listings\?/, (r) => r.fulfill({ json: { items: [null], total: 1, nextCursor: null } }));
  await page.goto('/app/listings');
  await expect(page.getByText('Something went wrong')).toBeVisible();
  const error = ((await page.getByText(/^Error ID: /).textContent()) ?? '').replace('Error ID: ', '');
  await page.getByRole('button', { name: 'Send to support' }).click();
  const told = page.getByText(/ticket number is \d+/);
  await expect(told).toBeVisible();
  const number = Number(/\d+/.exec((await told.textContent()) ?? '')?.[0]);
  expect((await sql('SELECT number, error_code, screen FROM tickets WHERE number = $1', [number]))[0]).toMatchObject({ error_code: error, screen: '/app/listings' });
  await page.goto('/about?error=ab12cd34ef#contact');
  await expect(page.getByText(/ab12cd34ef/)).toBeVisible();
});
