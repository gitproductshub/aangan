import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { codeFor, loginAs, loginAsAdmin, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 10.7 (P1 Master Control 7, V3-2): Super Admin adds, corrects, looks, closes, opens again; what is deleted can come back for 30 days.

const main = (page: Page) => page.getByRole('main');
const card = (page: Page) => page.getByRole('dialog');
async function sql<T>(text: string, values: unknown[]): Promise<T[]> {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const { rows } = await db.query(text, values);
  await db.end();
  return rows as T[];
}
const idOf = async (email: string) => (await sql<{ id: string }>('SELECT id FROM users WHERE email = $1', [email]))[0]!.id;
async function withReason(page: Page, button: string): Promise<void> {
  const send = card(page).getByRole('button', { name: button, exact: true });
  await expect(send).toBeDisabled();
  await card(page).getByRole('textbox', { name: 'Reason' }).fill('He asked for it on the phone');
  await send.click();
  await expect(card(page)).toHaveCount(0);
}

test('a member added by Super Admin gets an email, logs in with the code, agrees to the Terms himself', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(90_000);
  const email = `e2e-add-${Date.now()}-${test.info().project.name}@example.com`;
  await loginAsAdmin(page);
  await page.goto('/app/members');
  await main(page).getByRole('button', { name: 'Add member', exact: true }).click();
  await card(page).getByLabel('Role').selectOption('VENDOR');
  await card(page).getByLabel('Full name').fill('Kiran Vyas');
  await card(page).getByLabel('Mobile number').fill(randomPhone());
  await card(page).getByLabel(/^Email/).fill(email);
  await card(page).getByLabel('City').fill('Junagadh');
  await card(page).getByRole('radio', { name: /^Demo/ }).click();
  await card(page).getByRole('button', { name: 'Add member', exact: true }).click();
  await expect(page.getByText(/Added, email sent/)).toBeVisible();
  expect(await sql('SELECT status, email_verified_at AS proven FROM users WHERE email = $1', [email])).toEqual([{ status: 'DEMO', proven: null }]);

  const theirs = await browser.newPage();
  await theirs.goto('/login');
  await theirs.getByLabel('Email').fill(email);
  await theirs.getByRole('button', { name: 'Send OTP' }).click();
  await theirs.getByLabel('Enter the 6-digit code').fill(await codeFor(email));
  await expect(theirs.getByRole('heading', { name: 'Welcome to Aangan' })).toBeVisible();
  for (const box of await theirs.getByRole('checkbox').all()) await box.click();
  await theirs.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(theirs.getByRole('navigation').first()).toBeVisible();
  await theirs.close();
});

test('put right, looked at, closed, opened again; a deleted property comes back; the copy of the data', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const email = await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name: 'Hansa Patel' });
  const listing = await seedListing(email, { status: 'LIVE' });
  const id = await idOf(email);
  const theirs = await browser.newPage();
  await loginAs(theirs, email);
  await theirs.goto('/app/account');
  await theirs.getByRole('region', { name: 'Your data' }).getByRole('button').click();
  await expect(theirs.getByText('Your request is with the Aangan team.')).toBeVisible();

  await loginAsAdmin(page);
  await page.goto(`/app/members/${id}`);
  await main(page).getByRole('button', { name: 'Edit details' }).click();
  await card(page).getByLabel('Full name').fill('Hansaben Patel');
  await withReason(page, 'Save');
  await expect(main(page).getByRole('heading', { name: 'Hansaben Patel' })).toBeVisible();

  await main(page).getByRole('button', { name: 'View as user' }).click();
  await card(page).getByRole('textbox', { name: 'Reason' }).fill('He asked for it on the phone');
  await card(page).getByRole('button', { name: 'Open the screens' }).click();
  const bar = page.getByRole('region', { name: 'Only looking: Hansaben Patel' });
  await expect(bar).toBeVisible();
  await page.goto('/app/diary');
  await expect(main(page).getByText('This page stays private')).toBeVisible();
  await bar.getByRole('button', { name: 'Stop looking' }).click();
  await page.waitForURL(`**/app/members/${id}`);

  // The property: away, and back again.
  await page.goto(`/app/listings/${listing}`);
  await main(page).getByRole('button', { name: 'Delete property' }).click();
  await withReason(page, 'Delete property');
  await page.goto('/app/settings/deletions?tab=listings');
  const open = async (name: string, button: string) => {
    if ((page.viewportSize()?.width ?? 0) >= 1200) return main(page).getByRole('row').filter({ hasText: name }).getByRole('button', { name: new RegExp(`^${button}: `) }).first().click();
    await main(page).getByRole('listitem').filter({ hasText: name }).getByRole('button').first().click();
    await card(page).getByRole('button', { name: button, exact: true }).click();
  };
  await open('Hansaben Patel', 'Bring back');
  await withReason(page, 'Bring back');
  expect(await sql('SELECT deleted_at AS gone FROM listings WHERE id = $1', [listing])).toEqual([{ gone: null }]);

  // The copy: ready for him alone.
  await main(page).getByRole('button', { name: /^Data copies/ }).click();
  // Her property stood in the list before: this is the one of the copies.
  await expect(main(page).getByText(/^3 BHK/)).toHaveCount(0);
  await open('Hansaben Patel', 'Make ready');
  await card(page).getByRole('button', { name: 'Make ready', exact: true }).click();
  await expect(page.getByText(/Ready, email sent/)).toBeVisible();
  await theirs.goto('/app/account');
  const wait = theirs.waitForEvent('download');
  await theirs.getByRole('button', { name: 'Download my data' }).click();
  const file = await wait;
  expect(file.suggestedFilename()).toBe('aangan-my-data.html');
  expect(readFileSync(await file.path(), 'utf8')).toContain('Hansaben Patel');

  await page.goto(`/app/members/${id}`);
  await main(page).getByRole('button', { name: 'Close account' }).click();
  await withReason(page, 'Close account');
  await expect(theirs).toHaveURL(/\/login/);
  await expect(main(page).getByRole('region', { name: 'Closed account' }).getByText('By Aangan')).toBeVisible();
  await main(page).getByRole('button', { name: 'Open again' }).click();
  await withReason(page, 'Open again');
  await expect(main(page).getByRole('button', { name: 'Close account' })).toBeVisible();
  await theirs.close();
});
