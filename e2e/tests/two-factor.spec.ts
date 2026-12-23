import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { authenticatorCode, codeFor, loginAs, logOut, seedMember, skipResendWait } from './panel-helpers';

// Authenticator (2FA) login + Settings + "Aap nahi the?" page (Phase 1.10), on phone and desktop.

async function emailLogin(page: import('@playwright/test').Page, email: string, mails = 1): Promise<void> {
  await skipResendWait(email);
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await page.getByLabel('Enter the 6-digit code').fill(await codeFor(email, mails));
}

test('staff: first login makes the authenticator (QR + key), later logins ask a code; a used code is refused', { tag: '@pr' }, async ({ page }) => {
  const email = await seedMember('STAFF', 'ACTIVE');
  await emailLogin(page, email);
  await expect(page.getByRole('heading', { name: 'Set up two-step login' })).toBeVisible();
  await expect(page.getByAltText('QR code for your authenticator app')).toBeVisible();
  // No "Back to website" link on this screen (owner 17 Dec).
  await expect(page.getByRole('link', { name: 'Back to website' })).toHaveCount(0);
  // No panel before the code: /app sends back to login.
  const key = (await page.getByText(/^[A-Z2-7]{4}( [A-Z2-7]{4}){7}$/).textContent()) as string;
  const code = authenticatorCode(key);
  await page.getByLabel('6-digit code').fill(code);
  // The backup codes, once; browser Back does not take them away.
  await expect(page.getByRole('heading', { name: 'Save your backup codes' })).toBeVisible();
  const codes = await page.getByRole('listitem').filter({ hasText: /^\d{5} \d{5}$/ }).allTextContents();
  expect(codes).toHaveLength(10);
  await page.goBack();
  await expect(page.getByText(codes[0]!)).toBeVisible();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  // As a file: PDF, TXT, or both; made in the browser, with every code in it.
  const files: import('@playwright/test').Download[] = [];
  page.on('download', (d) => files.push(d));
  for (const [i, button] of ['Save as PDF', 'Save as TXT', 'Download both'].entries()) {
    await page.getByRole('button', { name: button }).click();
    await expect.poll(() => files.length).toBe([1, 2, 4][i]);
  }
  expect(files.map((f) => f.suggestedFilename().replace(/\d{4}-\d{2}-\d{2}/, 'DAY'))).toEqual(['pdf', 'txt', 'pdf', 'txt'].map((end) => `Aangan-backup-codes-DAY.${end}`));
  for (const f of files) {
    const text = readFileSync(await f.path(), 'latin1');
    for (const c of codes) expect(text).toContain(c);
  }
  await page.getByRole('button', { name: 'I have saved them' }).click();
  await expect(page).toHaveURL(/\/app/);
  await logOut(page);

  await emailLogin(page, email, 2);
  await expect(page.getByRole('heading', { name: 'Two-step check' })).toBeVisible();
  await expect(page.getByAltText('QR code for your authenticator app')).toHaveCount(0);
  // The code that just worked cannot be used again: one short line, the box empties.
  await page.getByLabel('6-digit code').fill(code);
  await expect(page.getByText('Wrong code. Use the new code.')).toBeVisible();
  await expect(page.getByLabel('6-digit code')).toHaveValue('');

  // Phone lost: a backup code logs in, and gives the new phone its QR; the backup codes are new too.
  await page.getByRole('button', { name: 'Use a backup code' }).click();
  await page.getByLabel('10-digit backup code').fill(codes[0]!);
  await expect(page).toHaveURL(/\/app/);
  await page.goto('/app/account');
  const card = page.getByRole('region', { name: 'Two-step login' });
  await expect(card.getByText('Backup codes left: 9')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Turn off' })).toHaveCount(0);
  await card.getByRole('button', { name: 'Change phone' }).click();
  await card.getByRole('button', { name: 'Use a backup code' }).click();
  await card.getByLabel('10-digit backup code').fill(codes[1]!);
  const newKey = (await card.getByText(/^[A-Z2-7]{4}( [A-Z2-7]{4}){7}$/).textContent()) as string;
  expect(newKey).not.toBe(key);
  await card.getByLabel('6-digit code').fill(authenticatorCode(newKey));
  await expect(card.getByText('Save your backup codes')).toBeVisible();
  await card.getByRole('button', { name: 'I have saved them' }).click();
  await expect(card.getByText('Backup codes left: 10')).toBeVisible();
});

test('Google login with two-step login: the login card never shows for a moment, before the code or after it (owner, 23/12/2026)', { tag: '@pr' }, async ({ page }) => {
  const email = await seedMember('STAFF', 'ACTIVE');
  await emailLogin(page, email);
  await page.getByLabel('6-digit code').fill(authenticatorCode((await page.getByText(/^[A-Z2-7]{4}( [A-Z2-7]{4}){7}$/).textContent()) as string));
  const code = (await page.getByRole('listitem').filter({ hasText: /^\d{5} \d{5}$/ }).first().textContent()) as string;
  await page.getByRole('button', { name: 'I have saved them' }).click();
  await expect(page).toHaveURL(/\/app$/);
  await logOut(page);

  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.getByLabel('Google email').fill(email);
  // From here on: every title that is on the screen, picture by picture.
  const seen: string[] = [];
  await page.exposeFunction('sawTitle', (title: string) => seen.push(title));
  await page.addInitScript(() => {
    let last = '';
    const look = () => {
      const title = document.querySelector('h1')?.textContent ?? '';
      if (title && title !== last) void (window as unknown as { sawTitle(t: string): void }).sawTitle((last = title));
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Two-step check' })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole('button', { name: 'Use a backup code' }).click();
  await page.getByLabel('10-digit backup code').fill(code);
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole('button', { name: 'Profile' })).toBeVisible();
  expect(seen).toContain('Two-step check');
  expect(seen).not.toContain('Welcome back');
});

test('Cancel on the authenticator card goes back to login; no session was made', { tag: '@pr' }, async ({ page }) => {
  const email = await seedMember('SUPER_ADMIN', 'ACTIVE');
  await emailLogin(page, email);
  await expect(page.getByRole('heading', { name: 'Set up two-step login' })).toBeVisible();
  // Owner rule 17 Dec: Back first asks; "No, stay" keeps the card, nothing to do again.
  await page.goBack();
  await expect(page.getByRole('alertdialog', { name: 'Stop logging in?' })).toBeVisible();
  await page.getByRole('button', { name: 'No, stay' }).click();
  await expect(page.getByRole('heading', { name: 'Set up two-step login' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Yes, stop' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await page.goto('/app');
  await expect(page).toHaveURL(/\/login/);
});

test('Manage account: turn two-step login on with a QR and a code', { tag: '@pr' }, async ({ page }) => {
  const email = await seedMember('BROKER', 'ACTIVE');
  await loginAs(page, email);
  await page.goto('/app/account');
  const card = page.getByRole('region', { name: 'Two-step login' });
  await expect(card.getByText('Off')).toBeVisible();
  await card.getByRole('button', { name: 'Turn on' }).click();
  const key = (await card.getByText(/^[A-Z2-7]{4}( [A-Z2-7]{4}){7}$/).textContent()) as string;
  await card.getByLabel('6-digit code').fill(authenticatorCode(key));
  await card.getByRole('button', { name: 'I have saved them' }).click();
  await expect(card.getByText('On', { exact: true })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Turn off' })).toBeVisible();
});

test('"Aap nahi the?" page: a wrong link says so in one line; without a link the button is off', { tag: '@pr' }, async ({ page }) => {
  await page.goto('/lock');
  await expect(page.getByRole('button', { name: 'Yes, lock my account' })).toBeDisabled();
  await page.goto('/lock?t=' + 'a'.repeat(60));
  await page.getByRole('button', { name: 'Yes, lock my account' }).click();
  await expect(page.getByText('This link is not valid any more.')).toBeVisible();
});

test('device lock: logging in on a second device of the same kind logs the first one out (it notices at once)', { tag: '@pr' }, async ({ browser, baseURL }) => {
  const email = await seedMember('BROKER', 'ACTIVE');
  const first = await (await browser.newContext({ baseURL })).newPage();
  await loginAs(first, email);
  await expect(first).toHaveURL(/\/app/);

  const second = await (await browser.newContext({ baseURL })).newPage();
  await skipResendWait(email);
  await second.goto('/login');
  await second.getByLabel('Email').fill(email);
  await second.getByRole('button', { name: 'Send OTP' }).click();
  await second.getByLabel('Enter the 6-digit code').fill(await codeFor(email, 2));
  await expect(second).toHaveURL(/\/app/);

  // The first device is logged out by the server; the open screen finds out when the tab is looked at again.
  await first.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(first).toHaveURL(/\/login/);
  await first.context().close();
  await second.context().close();
});
