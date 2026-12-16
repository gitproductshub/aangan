import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';

// Login with Email OTP (V3-2, V4-10) + login session (owner rule 15 Dec, V5 point 26), on phone and desktop.

async function newMember(): Promise<string> {
  const email = `e2e-${randomUUID()}@example.com`;
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(
    `INSERT INTO users (id, role, status, full_name, email, email_normalized, updated_at)
     VALUES ($1, 'BROKER', 'ACTIVE', 'Ramesh Patel', $2, $2, now())`,
    [randomUUID(), email],
  );
  await db.end();
  return email;
}

/** The code from the email the API really sent (to the test mail catcher). */
async function codeFor(email: string): Promise<string> {
  const dir = process.env.E2E_MAIL_DIR as string;
  let code: string | undefined;
  await expect
    .poll(() => {
      const file = readdirSync(dir).filter((f) => f.endsWith(`-${email}.eml`)).sort().pop();
      code = file ? /code is: (\d{6})/.exec(readFileSync(path.join(dir, file), 'utf8'))?.[1] : undefined;
      return code;
    })
    .toBeTruthy();
  return code as string;
}

async function login(page: Page, email: string, remember: boolean): Promise<void> {
  await page.goto('/login');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Welcome back');
  await page.getByLabel('Email').fill(email);
  if (remember) await page.getByRole('checkbox', { name: 'Remember me' }).click();
  await page.getByRole('button', { name: 'Send OTP' }).click();
  // The 6th digit verifies by itself (V5-28).
  await page.getByLabel('Enter the 6-digit code').fill(await codeFor(email));
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hello, Ramesh Patel');
}

test('Email OTP login with Remember me (7 days), then Log out', { tag: '@pr' }, async ({ page, context }) => {
  const email = await newMember();
  await login(page, email, true);
  await expect(page.getByText('Remember me is on: you stay logged in on this device.')).toBeVisible();
  const sid = (await context.cookies()).find((c) => c.name === 'aangan_sid');
  expect(sid?.httpOnly).toBe(true);
  const days = ((sid?.expires ?? 0) - Date.now() / 1000) / 86400;
  expect(days).toBeGreaterThan(6.9);
  expect(days).toBeLessThanOrEqual(7);

  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/app');
  await expect(page).toHaveURL(/\/login$/);
});

// Owner rule 16 Dec: no account is told only after a correct code (V5-24), with "Create account" (Coming soon until
// Registration); "Resend" waits 30 s with a countdown.
test('wrong code resets the box; no account: told only after the code, Create account = Coming soon; Resend counts down', { tag: '@pr' }, async ({ page }) => {
  const email = `e2e-new-${randomUUID()}@example.com`;
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await expect(page.getByRole('button', { name: /^Resend in \d+s$/ })).toBeDisabled();
  const code = await codeFor(email);
  const box = page.getByLabel('Enter the 6-digit code');
  // Wrong code (V5-28): message, box emptied, cursor back in it, Verify off.
  await box.fill(code === '000000' ? '111111' : '000000');
  await expect(page.getByRole('alert').filter({ hasText: 'Wrong code' })).toHaveText('Wrong code. 4 tries left.');
  await expect(box).toHaveValue('');
  await expect(box).toBeFocused();
  await expect(page.getByRole('button', { name: 'Verify' })).toBeDisabled();
  await box.fill(code);
  await expect(page.getByRole('alert').filter({ hasText: 'No account' })).toHaveText('No account uses this email.');
  await page.getByRole('button', { name: 'Create account' }).first().click();
  await expect(page.getByText('Coming soon')).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

// Owner rule 15 Dec (CHANGES.md): on focus the whole rounded field gets the brand border; no square inside.
test('input focus: brand border on the rounded field, no inner square (tap and Tab)', { tag: '@pr' }, async ({ page }) => {
  await page.goto('/login');
  const input = page.getByLabel('Email');
  const shape = page.locator('[data-field]').filter({ has: input });
  const look = () =>
    Promise.all([
      shape.evaluate((el) => getComputedStyle(el).borderTopColor),
      input.evaluate((el) => getComputedStyle(el).outlineStyle),
    ]);
  expect((await look())[0]).not.toBe('rgb(0, 188, 212)');
  await input.click();
  expect(await look()).toEqual(['rgb(0, 188, 212)', 'none']);
  await page.getByRole('button', { name: 'Continue with Google' }).focus();
  await page.keyboard.press('Tab');
  await expect(input).toBeFocused();
  expect(await look()).toEqual(['rgb(0, 188, 212)', 'none']);
});

test('Without Remember me the login ends with the browser', { tag: '@pr' }, async ({ page, context }) => {
  const email = await newMember();
  await login(page, email, false);
  await expect(page.getByText('You will be logged out when you close the browser (at most 1 day).')).toBeVisible();
  const sid = (await context.cookies()).find((c) => c.name === 'aangan_sid');
  expect(sid?.expires).toBe(-1);
});

// Owner rules 15 Dec: one card for the whole login; "Remember me" ticks only from its box, with a 44px tap area.
test('login is one card; Remember me ticks only from its 44px box', { tag: '@pr' }, async ({ page }) => {
  await page.goto('/login');
  const card = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Welcome back' }) });
  for (const name of ['Continue with Google', 'Send OTP']) await expect(card.getByRole('button', { name })).toBeVisible();
  // Registration comes in Phase 1.7: no dead link, "Coming soon" (owner rule 16 Dec).
  await card.getByRole('button', { name: 'Create account' }).click();
  await expect(card.getByRole('status').filter({ hasText: 'Coming soon' })).toBeVisible();

  const box = page.getByRole('checkbox', { name: 'Remember me' });
  const size = await box.boundingBox();
  expect(size?.width).toBeGreaterThanOrEqual(44);
  expect(size?.height).toBeGreaterThanOrEqual(44);
  await page.getByText('Remember me', { exact: true }).click();
  await expect(box).toHaveAttribute('aria-checked', 'false');
  await box.click();
  await expect(box).toHaveAttribute('aria-checked', 'true');
});
