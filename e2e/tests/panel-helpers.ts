import { createHmac, randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, type Page } from '@playwright/test';
import pg from 'pg';
import { POLICY_VERSION } from '../../packages/validation/index.js';

/** Log out from the panel: Profile menu -> Log out (works on phone and desktop). */
export async function logOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Profile' }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
}

/** A member in the given role / state, made straight in the database (as the registration would). */
export async function seedMember(role: string, status: string, demoDaysLeft?: number, phone?: string): Promise<string> {
  const email = `e2e-${randomUUID()}@example.com`;
  const id = randomUUID();
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const ends = demoDaysLeft === undefined ? null : new Date(Date.now() + demoDaysLeft * 86_400_000 - 3_600_000);
  await db.query(
    `INSERT INTO users (id, role, status, full_name, email, email_normalized, demo_ends_at, city, phone_hash, updated_at)
     VALUES ($1, $2::account_role, $3::account_status, 'Ramesh Patel', $4, $4, $5, 'Junagadh', $6, now())`,
    [id, role, status, email, ends, phone ? createHmac('sha256', 'development-only-hash-secret-0123456789').update(`phone\u0000+91${phone}`).digest('base64url') : null],
  );
  // The member agreed to the live Terms / Privacy (V3-2); without it the panel asks again.
  await db.query(
    `INSERT INTO consents (id, user_id, document, version) VALUES ($1, $3, 'TERMS', $2), ($4, $3, 'PRIVACY', $2)`,
    [randomUUID(), POLICY_VERSION, id, randomUUID()],
  );
  await db.end();
  return email;
}

/** The newest 6-digit code mailed to this address; `mails` = how many mails to this address must exist already. */
export async function codeFor(email: string, mails = 1): Promise<string> {
  const dir = process.env.E2E_MAIL_DIR as string;
  let code: string | undefined;
  await expect
    .poll(() => {
      const files = readdirSync(dir).filter((f) => f.endsWith(`-${email}.eml`)).sort();
      const file = files.length >= mails ? files.pop() : undefined;
      code = file ? /code is: (\d{6})/.exec(readFileSync(path.join(dir, file), 'utf8'))?.[1] : undefined;
      return code;
    })
    .toBeTruthy();
  return code as string;
}

/** Real login with the email code (the API sends it to the test mail catcher). Lands on /app (or the state screen). */
export async function loginAs(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await page.getByLabel('Enter the 6-digit code').fill(await codeFor(email));
  await expect(page).toHaveURL(/\/app/);
}

/** A random +91 number (10 digits, first digit 9) so tests running at the same time never clash (one number = one account). */
export function randomPhone(): string {
  return `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
}
