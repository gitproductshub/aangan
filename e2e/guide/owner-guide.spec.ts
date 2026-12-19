import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Page, test } from '@playwright/test';
import { codeFor, loginAs, randomPhone, seedMember, skipResendWait } from '../tests/panel-helpers';

// Screenshots for docs/Aangan-Kaise-Chalta-Hai.md (owner rule 19 Dec, CLAUDE.md section 22). Each phase adds its new
// screens here and runs `pnpm --filter @aangan/e2e guide:shots`, then rebuilds the PDF with tools/md_pdf.py.

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'owner-guide', 'img');
async function shot(page: Page, name: string, fullPage = false): Promise<void> {
  // A long page photo would show the fixed bottom menu in the middle: hide it for that photo only.
  const hide = fullPage ? await page.addStyleTag({ content: 'nav[aria-label="Bottom menu"]{display:none!important}' }) : null;
  await page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 72, fullPage });
  await hide?.evaluate((el) => el.remove());
}
// Playwright reads the fixtures from an object pattern, so the empty `{}` is needed here.
// eslint-disable-next-line no-empty-pattern
const onlyOn = (want: 'phone' | 'desktop') => test.beforeEach(({}, info) => test.skip(info.project.name !== want));

/** The HTML part of the newest mail to this address (quoted-printable or base64), for a picture of the email. */
function newestMailHtml(email: string): string {
  const dir = process.env.E2E_MAIL_DIR as string;
  const file = readdirSync(dir).filter((f) => f.endsWith(`-${email}.eml`)).sort().pop();
  const raw = readFileSync(path.join(dir, file as string), 'utf8');
  const part = /Content-Type: text\/html[^\n]*\r?\n(?:[^\r\n]+\r?\n)*?Content-Transfer-Encoding: (\S+)\r?\n(?:[^\r\n]+\r?\n)*\r?\n([\s\S]*?)\r?\n--/i.exec(raw);
  if (!part) throw new Error('no html part');
  const [, encoding, body] = part as unknown as [string, string, string];
  if (encoding.toLowerCase() === 'base64') return Buffer.from(body.replace(/\s/g, ''), 'base64').toString('utf8');
  const bytes = body.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_m, h: string) => String.fromCharCode(parseInt(h, 16)));
  return Buffer.from(bytes, 'latin1').toString('utf8');
}

test.describe('phone screens', () => {
  onlyOn('phone');

  test('login, code, email', async ({ page }) => {
    const email = await seedMember('BROKER', 'ACTIVE', undefined, randomPhone());
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await expect(page.getByRole('button', { name: 'Send OTP' })).toBeEnabled({ timeout: 20_000 });
    await shot(page, '01-login');
    await page.getByRole('button', { name: 'Send OTP' }).click();
    await expect(page.getByLabel('Enter the 6-digit code')).toBeVisible();
    await shot(page, '02-login-code');
    await codeFor(email);
    const mail = await page.context().newPage();
    // As a phone mail app shows it: phone width, only the email card.
    await mail.setContent(newestMailHtml(email).replace('<body', '<meta name="viewport" content="width=device-width"><body'));
    await mail.locator('body > div').screenshot({ path: path.join(OUT, '03-email-code.jpg'), type: 'jpeg', quality: 72 });
    await mail.close();
  });

  test('registration', async ({ page }) => {
    await page.goto('/register');
    await page.getByRole('radio', { name: /Broker/ }).click();
    await shot(page, '04-register-step1', true);
    await page.getByRole('checkbox', { name: 'Terms & Conditions' }).click();
    await page.getByRole('checkbox', { name: 'Privacy Policy' }).click();
    await page.waitForTimeout(2500);
    await shot(page, '05-register-step2', true);
  });

  test('panel home, demo, states, coming soon', async ({ page }) => {
    await loginAs(page, await seedMember('BROKER', 'DEMO', 5));
    await page.waitForTimeout(800);
    await shot(page, '06-home-phone');
    await page.getByRole('navigation', { name: 'Bottom menu' }).getByRole('link', { name: 'Customers' }).click();
    await expect(page.getByText('Coming soon').first()).toBeVisible();
    await shot(page, '08-coming-soon');
    await page.request.post('/api/v1/auth/logout');
    for (const [status, days, name] of [['PENDING', undefined, '09-pending'], ['DEMO', -1, '10-demo-ended'], ['BLOCKED', undefined, '11-blocked']] as const) {
      await page.context().clearCookies();
      await loginAs(page, await seedMember('VENDOR', status, days));
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await shot(page, name);
      await page.request.post('/api/v1/auth/logout');
    }
  });

  test('settings, change email, delete account, dark', async ({ page }) => {
    const phone = randomPhone();
    const email = await seedMember('BROKER', 'ACTIVE', undefined, phone);
    await loginAs(page, email);
    await page.goto('/app/settings');
    await expect(page.getByLabel('Full name')).toHaveValue('Ramesh Patel');
    await shot(page, '12-settings', true);
    await page.getByRole('button', { name: 'Change email' }).click();
    await expect(page.getByRole('dialog', { name: 'Change email' })).toBeVisible();
    await shot(page, '13-change-email');
    await page.keyboard.press('Escape');
    await page.goto('/app/settings');
    await page.getByRole('button', { name: 'Delete account' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Delete account' });
    await dialog.getByLabel('Phone number').fill(phone);
    await dialog.getByLabel('Email').fill(email);
    await shot(page, '14-delete-account');
    await page.goto('/app/settings');
    await page.getByRole('region', { name: 'Theme' }).getByRole('button', { name: 'Dark', exact: true }).click();
    await page.goto('/app');
    await page.waitForTimeout(800);
    await shot(page, '15-home-dark');
  });

  test('offline page, 404, install strip, terms', async ({ page, context, baseURL }) => {
    await page.goto('/login');
    expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state)).toMatch(/^activat/);
    await page.reload();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await context.setOffline(true);
    await page.goto('/login').catch(() => undefined);
    await expect(page.getByRole('heading', { name: 'No internet' })).toBeVisible();
    await shot(page, '16-offline');
    await context.setOffline(false);
    await page.goto('/no-such-page');
    await shot(page, '17-not-found');
    await page.addInitScript(() => localStorage.setItem('aangan_visits', '1'));
    await page.goto(`${baseURL}/login`);
    await page.waitForTimeout(4000);
    await page.evaluate(() =>
      window.dispatchEvent(
        Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => undefined, userChoice: Promise.resolve({ outcome: 'dismissed' }) }),
      ),
    );
    await expect(page.getByRole('region', { name: 'Install Aangan app' })).toBeVisible();
    await shot(page, '18-install-strip');
    await page.goto('/terms');
    await shot(page, '19-terms');
  });
});

test.describe('computer screens', () => {
  onlyOn('desktop');

  test('login and panel home on a computer', async ({ page }) => {
    await page.goto('/login');
    await page.waitForTimeout(2500);
    await shot(page, '20-login-desktop');
    await loginAs(page, await seedMember('BUILDER', 'DEMO', 5));
    await page.waitForTimeout(800);
    await shot(page, '07-home-desktop');
  });
});

// Owner rule 19 Dec: after an email change the old email is reserved; registering with it is refused (real flow).
test('old email reserved after an email change', async ({ page, baseURL }, info) => {
  const old = await seedMember('BROKER', 'ACTIVE', undefined, randomPhone());
  const next = `guide-new-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  await loginAs(page, old);
  await page.goto('/app/settings');
  await page.getByRole('button', { name: 'Change email' }).click();
  const dialog = page.getByRole('dialog', { name: 'Change email' });
  await dialog.getByRole('button', { name: 'Send code' }).click();
  await dialog.getByLabel('Enter the 6-digit code').fill(await codeFor(old, 2));
  await dialog.getByLabel('New email').fill(next);
  await dialog.getByRole('button', { name: 'Send code' }).click();
  await dialog.getByLabel('Enter the 6-digit code').fill(await codeFor(next));
  await expect(dialog.getByText('Email changed')).toBeVisible();
  await page.request.post('/api/v1/auth/logout');
  await page.context().clearCookies();
  const host = new URL(baseURL as string).hostname;
  for (const theme of ['light', 'dark'] as const) {
    await page.context().addCookies([{ name: 'aangan_theme', value: theme, domain: host, path: '/' }]);
    await page.goto('/register');
    await page.getByRole('radio', { name: /Vendor/ }).click();
    await page.getByRole('checkbox', { name: 'Terms & Conditions' }).click();
    await page.getByRole('checkbox', { name: 'Privacy Policy' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your details');
    await page.getByLabel('Full name').fill('Ramesh Patel');
    await page.getByLabel('Phone number').fill(randomPhone());
    await page.getByLabel('City').fill('Junagadh');
    await page.getByLabel('Email').fill(old);
    await skipResendWait(old);
    await page.getByRole('button', { name: 'Send code' }).click();
    // Mails to the old email: login code, change code, "email changed" alert, then one register code per theme.
    await page.getByLabel('Enter the 6-digit code').fill(await codeFor(old, theme === 'light' ? 4 : 5));
    await expect(page.getByRole('alert').filter({ hasText: 'Email used before. Use another.' })).toBeVisible();
    await page.getByRole('alert').filter({ hasText: 'Email used before' }).scrollIntoViewIfNeeded();
    const name = `21-email-reserved${info.project.name === 'desktop' ? '-desktop' : ''}${theme === 'dark' ? '-dark' : ''}`;
    await shot(page, name);
    await page.context().clearCookies();
  }
});
