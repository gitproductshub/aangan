import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, type Locator, type Page, test } from '@playwright/test';
import pg from 'pg';
import { en } from '../../apps/web/src/i18n/en';
import { gu } from '../../apps/web/src/i18n/gu';
import { hi } from '../../apps/web/src/i18n/hi';

import { expectHome, logOut } from './panel-helpers';

const MESSAGES = { en, hi, gu };

// Registration in 2 steps (Phase 1.7: V3-2, Common p3, V5-20, V5-21), on phone and desktop.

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

async function account(email: string) {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const row = (await db.query('SELECT * FROM users WHERE email = $1', [email])).rows[0];
  const consents = row ? (await db.query('SELECT document FROM consents WHERE user_id = $1', [row.id])).rows : [];
  await db.end();
  return { row, consents };
}

/** Opens Registration and waits until the page is live (it asks the server for an email proven at login). */
async function openRegister(page: Page) {
  const ready = page.waitForResponse(/\/api\/v1\/auth\/register\/prefill/);
  await page.goto('/register');
  await ready;
}

const phone = () => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;

async function stepOne(page: Page, role: string) {
  await page.getByRole('radio', { name: new RegExp(role) }).click();
  await page.getByRole('checkbox', { name: 'Terms & Conditions' }).click();
  await page.getByRole('checkbox', { name: 'Privacy Policy' }).click();
  // Goes on by itself once the role and both boxes are done (owner, 16 Dec).
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your details');
}

async function details(page: Page, number: string) {
  await page.getByLabel('Full name').fill('Ramesh Patel');
  await page.getByLabel('Phone number').fill(number);
  await page.getByLabel('City').fill('Junagadh');
}

test('register as broker with the email code: 2 steps -> dashboard, consent recorded, demo started', { tag: '@pr' }, async ({ page }) => {
  const email = `e2e-reg-${randomUUID()}@example.com`;
  await page.goto('/login');
  const ready = page.waitForResponse(/\/api\/v1\/auth\/register\/prefill/);
  await page.getByRole('link', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/register$/);
  await ready;
  await expect(page.getByText('Step 1 of 2')).toBeVisible();

  // Nothing is pre-ticked; Continue explains what is missing.
  // aria-disabled (locked look): still pressable, so it can tell what is missing.
  await page.getByRole('button', { name: 'Continue', exact: true }).click({ force: true });
  await expect(page.getByRole('alert').filter({ hasText: en.register.whoSub })).toBeVisible();
  await stepOne(page, 'Broker');
  await expect(page.getByText('Step 2 of 2')).toBeVisible();

  await details(page, phone());
  const finish = page.getByRole('button', { name: 'Continue to dashboard' });
  await expect(finish).toHaveAttribute('aria-disabled', 'true');
  await page.getByLabel('Email').fill(email);
  // Security check (Cloudflare testing keys) then the code, which verifies by itself on the 6th digit.
  await page.getByRole('button', { name: 'Send code' }).click();
  // The email is locked from here on (owner rule 22/12/2026).
  await expect(page.getByLabel('Enter the 6-digit code')).toBeVisible();
  await expect(page.getByLabel('Email')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Change email' })).toBeVisible();
  await page.getByLabel('Enter the 6-digit code').fill(await codeFor(email));
  // Everything filled and the email verified: the account is made by itself (owner, 16 Dec).
  await expect(page).toHaveURL(/\/app$/);
  await expectHome(page);
  const { row, consents } = await account(email);
  expect(row).toMatchObject({ role: 'BROKER', status: 'DEMO', city: 'Junagadh' });
  expect(consents.map((c) => c.document).sort()).toEqual(['PRIVACY', 'TERMS']);
});

test('Google without an account -> Create account: email comes verified, account linked to Google', { tag: '@pr' }, async ({ page }) => {
  const email = `e2e-greg-${randomUUID()}@gmail.com`;
  await page.goto('/login');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.getByLabel('Google email').fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'No account' })).toBeVisible();
  const ready = page.waitForResponse(/\/api\/v1\/auth\/register\/prefill/);
  await page.getByRole('link', { name: 'Create account' }).first().click();
  await ready;

  await stepOne(page, 'Customer');
  await expect(page.getByLabel('Email')).toHaveValue(email);
  await expect(page.getByText('Email verified')).toBeVisible();
  await details(page, phone());
  await page.getByRole('button', { name: 'Continue to dashboard' }).click();
  await expect(page).toHaveURL(/\/app$/);
  const { row } = await account(email);
  expect(row).toMatchObject({ role: 'CUSTOMER', status: 'ACTIVE' });
  expect(row.google_subject_hash).not.toBeNull();

  // Next time Google logs straight in.
  await logOut(page);
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.getByLabel('Google email').fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/app$/);
});

test('one number = one account: a used number is told after the email is verified, and can be fixed', async ({ page }) => {
  const used = phone();
  const first = `e2e-p1-${randomUUID()}@example.com`;
  const second = `e2e-p2-${randomUUID()}@example.com`;
  for (const [email, number, ok] of [
    [first, used, true],
    [second, used, false],
  ] as const) {
    await page.context().clearCookies();
    await openRegister(page);
    await stepOne(page, 'Vendor');
    await details(page, number);
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Send code' }).click();
    await page.getByLabel('Enter the 6-digit code').fill(await codeFor(email));
    // Told right after the email is verified (owner, 16 Dec), with a way to Log in.
    if (ok) {
      await expect(page).toHaveURL(/\/app$/);
      // The panel is really open before its cookies go: else its own way to /login crosses the next page.
      await expectHome(page);
    } else await expect(page.getByRole('alert').filter({ hasText: 'Number' })).toHaveText(en.register.phoneTaken);
  }
  await expect(page.getByRole('link', { name: en.register.goLogin })).toHaveAttribute('href', '/login');
  await page.getByLabel('Phone number').fill(phone());
  await expect(page).toHaveURL(/\/app$/);
});

test('policy dialog: "I agree" ticks the box; back arrow keeps step 1; Cancel goes to the website', async ({ page }) => {
  await openRegister(page);
  await page.getByRole('button', { name: 'Terms & Conditions' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'I agree' }).click();
  await expect(page.getByRole('checkbox', { name: 'Terms & Conditions' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('checkbox', { name: 'Privacy Policy' }).click();
  await page.getByRole('radio', { name: /Builder/ }).click();
  await expect(page.getByText('Step 2 of 2')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('radio', { name: /Builder/ })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Cancel registration' })).toHaveAttribute('href', '/');
  // 44px tap areas on the boxes and the back arrow (V5-28).
  await page.getByRole('button', { name: 'Back' }).click();
  const box = await page.getByRole('checkbox', { name: 'Privacy Policy' }).boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
});

// Owner rule (16 Dec): every message in a red box is ONE line on a 360px phone and on the web, in all 3 languages.
test('every registration red-box message fits on one line at 360px and desktop (en / hi / gu)', { tag: '@pr' }, async ({ page, context, baseURL }, info) => {
  if (info.project.name === 'phone') await page.setViewportSize({ width: 360, height: 800 });
  // Each text is measured in the box where it shows: step 1 texts in the consent card, the rest in the details card.
  const tooWideIn = (box: Locator, all: string[]) =>
    box.evaluate((el, list) => {
      const out: string[] = [];
      const cs = getComputedStyle(el);
      const room = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      for (const text of list) {
        (el as HTMLElement).style.fontSize = '';
        el.textContent = text;
        const range = document.createRange();
        range.selectNodeContents(el);
        const used = range.getBoundingClientRect().width / room;
        if (used > 0.92) out.push(`${used.toFixed(2)} ${text}`);
      }
      return out;
    }, all);
  for (const [locale, m] of Object.entries(MESSAGES)) {
    await context.addCookies([{ name: 'aangan_lang', value: locale, url: baseURL as string }]);
    await openRegister(page);
    await page.getByRole('button', { name: m.register.next, exact: true }).click({ force: true });
    const box1 = page.getByRole('alert').filter({ hasText: m.register.whoSub });
    await expect(box1).toHaveText(m.register.whoSub);
    await page.evaluate(() => document.fonts.ready);
    const step1 = await tooWideIn(box1, [m.register.whoSub, m.register.cNeed]);
    await page.getByRole('radio').first().click();
    for (const box of await page.getByRole('checkbox').all()) await box.click();
    const box2 = page.getByRole('alert').filter({ hasText: m.register.detNeed });
    // Step 2 comes by itself; a tap in the very moment the card changes is lost, so tap until the line is there.
    await expect(async () => {
      await page.getByRole('button', { name: m.register.finish }).click({ force: true });
      await expect(box2).toHaveText(m.register.detNeed, { timeout: 1000 });
    }).toPass({ timeout: 10_000 });
    const keys = ['detNeed', 'emailTaken', 'emailReserved', 'phoneTaken', 'notVerified', 'policyChanged'] as const;
    const texts = [m.invite.gone, ...keys.map((k) => m.register[k]), ...(['wrong', 'expired', 'tooSoon', 'disposable', 'unavailable'] as const).map((k) => m.otp[k])].map(
      (t) => t.replace('{n}', '4').replace('{s}', '59').replace('{m}', '15'),
    );
    const tooWide = [...step1, ...(await tooWideIn(box2, texts))];
    expect(tooWide, `${locale}: these do not fit on one line`).toEqual([]);
  }
});
