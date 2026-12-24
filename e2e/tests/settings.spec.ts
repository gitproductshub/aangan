import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { codeFor, expectHome, loginAs, randomPhone, seedMember } from './panel-helpers';

// Phase 1.9: Settings (Common p3-4, V5-27/28) and the public Terms / Privacy pages (V3-2), phone + desktop.

test('Manage account and Settings are two pages: profile, data request / theme, text size, language', { tag: '@pr' }, async ({ page }) => {
  const phone = randomPhone();
  await loginAs(page, await seedMember('BROKER', 'ACTIVE', undefined, phone));
  // From the profile menu, each to its own page (owner, 23/12/2026).
  await page.getByRole('button', { name: 'Profile' }).click();
  await page.getByRole('menuitem', { name: 'Manage account' }).click();
  await expect(page).toHaveURL(/\/app\/account$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Manage account');
  await expect(page.getByLabel('Full name')).toHaveValue('Ramesh Patel');
  await expect(page.getByRole('region', { name: 'Theme' })).toHaveCount(0);

  // Edit the name: Save is off until a right change, then the header shows the new name.
  const save = page.getByRole('button', { name: 'Save changes' });
  await expect(save).toBeDisabled();
  await page.getByLabel('Full name').fill('Suresh Shah');
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByText('Saved')).toBeVisible();
  // The browser is back on the entry of the page (lib/unfinished.ts); a robot reloads within the same few milliseconds.
  await expect.poll(() => page.evaluate(() => (window.history.state as { aanganWork?: number }).aanganWork)).toBe(10);
  await page.reload();
  await expect(page.getByLabel('Full name')).toHaveValue('Suresh Shah');

  await page.getByRole('button', { name: 'Profile' }).click();
  await page.getByRole('menuitem', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/\/app\/settings$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
  await expect(page.getByLabel('Full name')).toHaveCount(0);
  const look = page.getByRole('region', { name: 'Theme' });
  // Theme: Dark, then Auto; text size Large; language Hindi (whole page redraws).
  await look.getByRole('button', { name: 'Dark', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await look.getByRole('button', { name: 'Auto' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'auto');
  await look.getByRole('button', { name: 'Large', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-text', 'large');
  await look.getByRole('button', { name: 'हिंदी' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('सेटिंग्स');

  // Devices: this one is listed. Data request: one tap, then it waits with the Aangan team.
  await page.goto('/app/account');
  await expect(page.getByText('यह डिवाइस')).toBeVisible();
  await page.getByRole('button', { name: 'मेरा डेटा माँगें' }).click();
  await expect(page.getByText('आपका अनुरोध आंगन टीम के पास है।')).toBeVisible();
});

test('Manage account: log out from all devices', { tag: '@pr' }, async ({ page }) => {
  await loginAs(page, await seedMember('CUSTOMER', 'ACTIVE'));
  await page.goto('/app/account');
  await page.getByRole('button', { name: 'Log out from all devices' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/app');
  await expect(page).toHaveURL(/\/login$/);
});

test('Delete account: phone + email + email code, then the account is closed', { tag: '@pr' }, async ({ page }) => {
  const phone = randomPhone();
  const email = await seedMember('BROKER', 'ACTIVE', undefined, phone);
  await loginAs(page, email);
  await page.goto('/app/account');
  await page.getByRole('button', { name: 'Delete account' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Delete account' });
  const del = dialog.getByRole('button', { name: 'Delete my account' });
  await expect(del).toBeDisabled();
  await dialog.getByLabel('Phone number').fill(phone);
  await dialog.getByLabel('Email').fill(email);
  await expect(dialog.getByRole('button', { name: 'Send code' })).toBeEnabled({ timeout: 20_000 });
  await dialog.getByRole('button', { name: 'Send code' }).click();
  await dialog.getByLabel('Enter the 6-digit code').fill(await codeFor(email, 2));
  await expect(del).toBeEnabled();
  await del.click();
  await expect(dialog.getByText('Delete request sent')).toBeVisible();
  await dialog.getByRole('button', { name: 'OK' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/app');
  await expect(page).toHaveURL(/\/login$/);
});

// Phase 1.11e (V5-24, owner 18 Dec): code to the old email, then the new email + its code; the old email gets the alert.
test('Change email: old email code, new email code, alert to the old email, login with the new email', { tag: '@pr' }, async ({ page }) => {
  const old = await seedMember('BROKER', 'ACTIVE', undefined, randomPhone());
  const next = `new-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  await loginAs(page, old);
  await page.goto('/app/account');
  await page.getByRole('button', { name: 'Change email' }).click();
  const dialog = page.getByRole('dialog', { name: 'Change email' });
  await expect(dialog.getByText(old)).toBeVisible();
  await dialog.getByRole('button', { name: 'Send code' }).click();
  // The code box fills: the step goes on by itself.
  await dialog.getByLabel('Enter the 6-digit code').fill(await codeFor(old, 2));
  await expect(dialog.getByText('Current email checked')).toBeVisible();
  const field = dialog.getByLabel('New email');
  await field.fill(`x${next}`);
  await dialog.getByRole('button', { name: 'Send code' }).click();
  // Locked while its code is on the way; only "Edit email" opens it (owner, 22/12/2026).
  await expect(dialog.getByLabel('Enter the 6-digit code')).toBeVisible();
  await expect(field).toBeDisabled();
  await dialog.getByRole('button', { name: 'Edit email' }).click();
  await expect(field).toBeFocused();
  // The same email gets no second code (owner, 23/12/2026).
  await expect(dialog.getByRole('button', { name: 'Send code' })).toBeDisabled();
  await field.fill(next);
  await dialog.getByRole('button', { name: 'Send code' }).click();
  await dialog.getByLabel('Enter the 6-digit code').fill(await codeFor(next));
  await expect(dialog.getByText('Email changed')).toBeVisible();
  await dialog.getByRole('button', { name: 'OK' }).click();
  await expect(page.getByRole('region', { name: 'Profile' }).getByText(next, { exact: true })).toBeVisible();

  // The old email got "Your Aangan email was changed" with the lock button.
  const dir = process.env.E2E_MAIL_DIR as string;
  await expect
    .poll(() =>
      readdirSync(dir)
        .filter((f) => f.endsWith(`-${old}.eml`))
        .some((f) => readFileSync(path.join(dir, f), 'utf8').includes('Subject: Your Aangan email was changed')),
    )
    .toBe(true);

  // Log out, then log in with the new email.
  await page.request.post('/api/v1/auth/logout');
  await page.goto('/login');
  await page.getByLabel('Email').fill(next);
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await page.getByLabel('Enter the 6-digit code').fill(await codeFor(next, 2));
  await expect(page).toHaveURL(/\/app/);
});

test('Terms and Privacy pages open without login, in the chosen language', { tag: '@pr' }, async ({ page }) => {
  await page.goto('/terms');
  await expect(page.getByRole('heading', { level: 1, name: 'Terms & Conditions' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
  // The city placeholder is filled with the owner's city; details the owner has not given yet stay as [PLACEHOLDER].
  await expect(page.getByText('Courts in Junagadh, Gujarat')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to website' })).toHaveAttribute('href', '/');
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeVisible();

  // Logged in: back to the own dashboard (owner, 23/12/2026).
  await loginAs(page, await seedMember('CUSTOMER', 'ACTIVE'));
  for (const path of ['/terms', '/privacy']) {
    await page.goto(path);
    await page.getByRole('link', { name: 'Back to dashboard' }).click();
    await expect(page).toHaveURL(/\/app$/);
  }
});

test('Terms changed: the member must agree again before the panel', { tag: '@pr' }, async ({ page }) => {
  const email = await seedMember('BROKER', 'ACTIVE');
  const pg = await import('pg');
  const db = new pg.default.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query('ALTER TABLE consents DISABLE TRIGGER USER');
  await db.query(`UPDATE consents SET version = '2020-01-01' WHERE user_id = (SELECT id FROM users WHERE email = $1)`, [email]);
  await db.query('ALTER TABLE consents ENABLE TRIGGER USER');
  await db.end();
  await loginAs(page, email);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Our terms have changed');
  const go = page.getByRole('button', { name: 'Continue' });
  await expect(go).toBeDisabled();
  await page.getByRole('checkbox', { name: 'I agree to the Terms & Conditions' }).click();
  await page.getByRole('checkbox', { name: 'I agree to the Privacy Policy' }).click();
  await go.click();
  await expectHome(page);
});

test('Live sync: logged out on another device, this open screen goes to login at once (no tap, no refresh)', { tag: '@pr' }, async ({ page }) => {
  const lineOpen = page.waitForResponse((r) => r.url().endsWith('/api/v1/live'));
  await loginAs(page, await seedMember('BROKER', 'ACTIVE'));
  await expectHome(page);
  // The live line is open and working before the other device acts.
  expect((await lineOpen).status()).toBe(200);
  await page.waitForTimeout(500);
  // Another device's "Log out from all devices" ends this session on the server; the live line tells this screen.
  expect((await page.request.post('/api/v1/account/logout-all')).status()).toBe(204);
  await expect(page).toHaveURL(/\/login$/, { timeout: 5_000 });
});

test('Without the live line (blocked network): the screen still goes to login when the person comes back', { tag: '@pr' }, async ({ page }) => {
  await page.route('**/api/v1/live', (route) => route.abort());
  await loginAs(page, await seedMember('BROKER', 'ACTIVE'));
  await expectHome(page);
  expect((await page.request.post('/api/v1/account/logout-all')).status()).toBe(204);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page).toHaveURL(/\/login$/);
});

// Owner OK 17 Dec: Aangan's own "Install app" button in Settings, only when the browser offers the install.
test('Settings: Install app button shows only when the browser offers the install, and asks the browser', { tag: '@pr' }, async ({ page }) => {
  await loginAs(page, await seedMember('BROKER', 'ACTIVE', undefined, randomPhone()));
  await page.goto('/app/settings');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
  await expect(page.getByRole('button', { name: 'Install app' })).toHaveCount(0);
  await page.evaluate(() => {
    const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => {
        (window as unknown as { __installAsked: boolean }).__installAsked = true;
      },
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    window.dispatchEvent(offer);
  });
  await page.getByRole('button', { name: 'Install app' }).click();
  await expect(page.getByRole('button', { name: 'Install app' })).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __installAsked?: boolean }).__installAsked)).toBe(true);
});
