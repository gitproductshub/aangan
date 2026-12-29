import { createCipheriv, createHmac, hkdfSync, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';
import pg from 'pg';

/** Log out from the panel: Profile menu -> Log out (works on phone and desktop). */
export async function logOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Profile' }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
}

/** The phone number as the API stores it (common/crypto.ts encryptText). */
function sealPhone(phone: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(hkdfSync('sha256', 'development-only-hash-secret-0123456789', 'aangan-encryption', 'phone', 32)), iv);
  const data = Buffer.concat([cipher.update(`+91${phone}`, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
}

/** A member in the given role / state, made straight in the database (as the registration would). */
export async function seedMember(role: string, status: string, demoDaysLeft?: number, phone?: string, more: { name?: string; first?: boolean } = {}): Promise<string> {
  const email = `e2e-${randomUUID()}@example.com`;
  // `first`: an id that sorts before every other one, so the member is at the top of the approval queue (oldest first).
  const id = more.first ? randomUUID().replace(/^.{8}/, '00000000') : randomUUID();
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const ends = demoDaysLeft === undefined ? null : new Date(Date.now() + demoDaysLeft * 86_400_000 - 3_600_000);
  await db.query(
    `INSERT INTO users (id, role, status, full_name, email, email_normalized, demo_ends_at, city, phone_hash, phone_encrypted, updated_at)
     VALUES ($1, $2::account_role, $3::account_status, $7, $4, $4, $5, 'Junagadh', $6, $8, now())`,
    [id, role, status, email, ends, phone ? createHmac('sha256', 'development-only-hash-secret-0123456789').update(`phone\u0000+91${phone}`).digest('base64url') : null, more.name ?? 'Ramesh Patel', phone ? sealPhone(phone) : null],
  );
  // The member agreed to the live Terms / Privacy (V3-2); without it the panel asks again.
  await db.query(
    `INSERT INTO consents (id, user_id, document, version)
     SELECT gen_random_uuid(), $1, d::consent_document, (SELECT version FROM policy_versions ORDER BY number DESC LIMIT 1)
     FROM unnest(ARRAY['TERMS', 'PRIVACY']) d`,
    [id],
  );
  await db.end();
  return email;
}

/** This builder works for the company of the other one (as after the invite; the way itself is tested in builder-team.spec.ts). */
export async function seedTeam(ownerEmail: string, email: string, role: 'MANAGER' | 'SALES'): Promise<void> {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(
    `INSERT INTO company_members (id, company_id, user_id, role, name, email_hash, email_encrypted, joined_at)
     SELECT gen_random_uuid(), c.id, m.id, $3, m.full_name, m.email_normalized, 'v1', now()
     FROM users m, companies c JOIN users o ON o.id = c.owner_id WHERE m.email = $2 AND o.email = $1`,
    [ownerEmail, email, role],
  );
  await db.end();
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
  return `9${String(randomInt(1e9)).padStart(9, '0')}`;
}

/** The 6-digit authenticator code of the current 30-second step, as the member's phone app would show it. */
export function authenticatorCode(secret: string, stepOffset = 0): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of secret.replace(/\s/g, '')) {
    value = (value << 5) | alphabet.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + stepOffset));
  const hmac = createHmac('sha1', Buffer.from(bytes)).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 15;
  return String((hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** Lets a second code be asked at once: this address's earlier codes are made 2 minutes older (the 30-second wait). */
export async function skipResendWait(email: string): Promise<void> {
  const target = createHmac('sha256', 'development-only-hash-secret-0123456789').update(`otp-target-email\u0000${email}`).digest('base64url');
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(`UPDATE otp_challenges SET created_at = created_at - interval '2 minutes' WHERE target_hash = $1`, [target]);
  await db.end();
}

/** The panel Home is open: a computer shows the "Dashboard" title; a phone shows the greeting card (locked UI) with the name as the title; Super Admin has the real dashboard (Phase 2.7) with its title on both. */
export async function expectHome(page: Page, who: 'member' | 'superAdmin' = 'member'): Promise<void> {
  const phone = (page.viewportSize()?.width ?? 1280) < 900;
  const title = page.getByRole('heading', { level: 1 });
  if (phone) {
    await expect(title.filter({ visible: true })).toBeVisible();
    await expect(page.locator('p:visible', { hasText: /^(Good (morning|afternoon|evening|night)|Late night),$/ })).toBeVisible();
  } else {
    await expect(title.filter({ visible: true })).toHaveText('Dashboard');
  }
  // Nothing waits: a phone shows "All done for today" in its place.
  if (who === 'superAdmin') await expect(page.getByRole('heading', { name: /^(To do today|All done for today)$/ }).first()).toBeVisible();
}

/** Super Admin logs in: email code, then sets up the authenticator (first login). Returns the authenticator key. */
export async function loginAsAdmin(page: Page): Promise<{ email: string; key: string }> {
  const email = await seedMember('SUPER_ADMIN', 'ACTIVE');
  return { email, key: await firstTeamLogin(page, email) };
}

/** The first login of a Super Admin or staff member: email code, authenticator set up, backup codes. Returns the key. */
export async function firstTeamLogin(page: Page, email: string): Promise<string> {
  // Away from the panel first: a page whose login just ended goes to /login by itself, and two at once stop each other.
  await page.goto('about:blank');
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await page.getByLabel('Enter the 6-digit code').fill(await codeFor(email));
  const key = (await page.getByText(/^[A-Z2-7]{4}( [A-Z2-7]{4}){7}$/).textContent()) as string;
  await page.getByLabel('6-digit code').fill(authenticatorCode(key));
  // The backup codes are shown once, before the panel opens.
  await page.getByRole('button', { name: 'I have saved them' }).click();
  await expect(page).toHaveURL(/\/app$/);
  return key;
}

/** Phone: a tap on the line opens the card with its buttons; a computer has them in the row. Returns where the buttons are. */
export async function openLine(page: Page, row: Locator): Promise<Locator> {
  if ((page.viewportSize()?.width ?? 1280) >= 1200) return row;
  await row.getByRole('button', { name: /^View: / }).click();
  return page.getByRole('dialog');
}

/** One line of a list of "Aangan control": a line of the card on a phone, a table row on a computer (owner's design, 24/12/2026). */
export const lineOf = (page: Page, text: string): Locator => page.getByRole('listitem').or(page.getByRole('row')).filter({ hasText: text });

/** A property of this member, straight in the database; `daysLive` = how long ago it was approved. */
export async function seedListing(email: string, more: { status?: 'DRAFT' | 'WAITING' | 'LIVE' | 'REJECTED' | 'SOLD'; daysLive?: number; typeId?: string; bhk?: number | null; area?: string; price?: number; reason?: string; rent?: boolean; offWebsite?: boolean; at?: [lat: number, lng: number] } = {}): Promise<string> {
  const id = randomUUID();
  const status = more.status ?? 'WAITING';
  const live = status === 'LIVE' || status === 'SOLD';
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(
    `INSERT INTO listings (id, owner_id, purpose, type_id, city_id, area_text, size, unit, price, bhk, step, status, sent_at, approved_at, live_until, confirmed_at, sold_at, reject_reason, updated_at, deposit, tenants, furnishing, floor, floors, possession)
     SELECT $1, u.id, CASE WHEN $11 THEN 'RENT' ELSE 'SELL' END, $3::uuid, '01992000-0000-7000-8000-000000000301', $4, 1250, 'SQFT', $5, $6, 'words', $7, now() - make_interval(days => $8),
       CASE WHEN $9 THEN now() - make_interval(days => $8) END, CASE WHEN $9 THEN now() + make_interval(days => 60 - $8) END, CASE WHEN $9 THEN now() - make_interval(days => $8) END,
       CASE WHEN $7 = 'SOLD' THEN now() END, $10, now(), CASE WHEN $11 THEN 30000 END, CASE WHEN $11 THEN ARRAY['FAMILY'] ELSE ARRAY[]::text[] END, CASE WHEN $11 THEN 'SEMI' END, 2, 4, CASE WHEN $11 THEN NULL ELSE 'READY' END
     FROM users u WHERE u.email = $2`,
    [id, email, more.typeId ?? '01992000-0000-7000-8000-000000000101', more.area ?? 'Zanzarda Road', more.price ?? (more.rent ? 12_000 : 4_500_000), more.bhk === undefined ? 3 : more.bhk, status, more.daysLive ?? 0, live, more.reason ?? null, more.rent ?? false],
  );
  if (more.at) await db.query('UPDATE listings SET lat = $2, lng = $3 WHERE id = $1', [id, ...more.at]);
  if (more.offWebsite) await db.query('UPDATE listings SET off_website = true WHERE id = $1', [id]);
  // As the approval would leave it: what is Live is known exactly.
  if (live) await db.query('UPDATE listings l SET approved_look = listing_look(l) WHERE id = $1', [id]);
  await db.end();
  return id;
}

/** The newest entry is on the last page. */
export async function findLast(page: Page, text: string) {
  const row = lineOf(page, text);
  const last = page.getByRole('navigation').getByRole('button', { name: /^Page \d+$/ }).last();
  await expect(async () => {
    if (!(await row.isVisible())) await last.click({ timeout: 1_000 });
    await expect(row).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 10_000 });
  return row;
}
