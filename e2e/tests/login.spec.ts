import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { en } from '../../apps/web/src/i18n/en';
import { gu } from '../../apps/web/src/i18n/gu';
import { hi } from '../../apps/web/src/i18n/hi';

import { expectHome, logOut } from './panel-helpers';

const MESSAGES = { en, hi, gu };

// Login with Email OTP (V3-2, V4-10) + login session (owner rule 15 Dec, V5 point 26), on phone and desktop.

async function newMember(): Promise<string> {
  const email = `e2e-${randomUUID()}@example.com`;
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const id = randomUUID();
  await db.query(
    `INSERT INTO users (id, role, status, full_name, email, email_normalized, updated_at)
     VALUES ($1, 'BROKER', 'ACTIVE', 'Ramesh Patel', $2, $2, now())`,
    [id, email],
  );
  // Agreed to the live Terms / Privacy (V3-2), as every registered member has.
  await db.query(
    `INSERT INTO consents (id, user_id, document, version)
     SELECT gen_random_uuid(), $1, d::consent_document, (SELECT version FROM policy_versions ORDER BY number DESC LIMIT 1)
     FROM unnest(ARRAY['TERMS', 'PRIVACY']) d`,
    [id],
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
  await expectHome(page);
}

test('Email OTP login with Remember me (7 days), then Log out', { tag: '@pr' }, async ({ page, context }) => {
  const email = await newMember();
  await login(page, email, true);
  const sid = (await context.cookies()).find((c) => c.name === 'aangan_sid');
  expect(sid?.httpOnly).toBe(true);
  const days = ((sid?.expires ?? 0) - Date.now() / 1000) / 86400;
  expect(days).toBeGreaterThan(6.9);
  expect(days).toBeLessThanOrEqual(7);

  await logOut(page);
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/app');
  await expect(page).toHaveURL(/\/login$/);
});

// Owner rule 16 Dec: no account is told only after a correct code (V5-24), with "Create account", which opens
// Registration with this email already verified (Phase 1.7); "Resend" waits 30 s with a countdown.
test('wrong code resets the box; no account: told only after the code, Create account opens Registration with the email verified; Resend counts down', { tag: '@pr' }, async ({ page }) => {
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
  await page.getByRole('link', { name: 'Create account' }).first().click();
  await expect(page).toHaveURL(/\/register$/);
  await page.getByRole('radio', { name: /Customer/ }).click();
  await page.getByRole('checkbox', { name: 'Terms & Conditions' }).click();
  await page.getByRole('checkbox', { name: 'Privacy Policy' }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByLabel('Email')).toHaveValue(email);
  await expect(page.getByText('Email verified')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send code' })).toHaveCount(0);
});

// Owner rule 22/12/2026: from "Send OTP" on the email is locked; only "Change email" opens it.
test('Send OTP locks the email; "Change email" opens it, a corrected email logs in', { tag: '@pr' }, async ({ page }) => {
  const email = await newMember();
  const wrong = `x${email}`;
  await page.goto('/login');
  const input = page.getByLabel('Email');
  await input.fill(wrong);
  // Both in one moment: the card moves while the code box opens.
  const gap = () =>
    input.evaluate((el) => el.closest('[data-field]')!.getBoundingClientRect().y - document.querySelector('label[for=email]')!.getBoundingClientRect().y);
  const before = await gap();
  await page.getByRole('button', { name: 'Send OTP' }).click();
  const code = page.getByLabel('Enter the 6-digit code');
  await expect(code).toBeFocused();
  await expect(input).toBeDisabled();
  // The link stands in the label's line: label and field keep their distance.
  expect(Math.abs((await gap()) - before)).toBeLessThanOrEqual(1);
  const change = page.getByRole('button', { name: 'Change email' });
  await change.click();
  await expect(change).toHaveCount(0);
  await expect(input).toBeFocused();
  await expect(input).toHaveValue(wrong);
  // The same email gets no second code; leaving the field locks it again (owner, 23/12/2026).
  await expect(page.getByRole('button', { name: 'Send OTP' })).toBeDisabled();
  await code.click();
  await expect(input).toBeDisabled();
  await change.click();
  await input.fill(email);
  await expect(code).toHaveCount(0);
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await code.fill(await codeFor(email));
  await expect(page).toHaveURL(/\/app$/);
});

// A tap that starts on "Send OTP" (off, same email) must not end as a "Resend" when the field locks under the finger.
test('Change email, same email, tap on Send OTP: no second code goes out', async ({ page }) => {
  let sent = 0;
  await page.route('**/otp/email/send', (route) => {
    sent += 1;
    return route.fulfill({ json: { resendAfterSeconds: 0, expiresInSeconds: 300 } });
  });
  await page.goto('/login');
  await page.getByLabel('Email').fill('same@example.com');
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await expect(page.getByRole('button', { name: 'Resend', exact: true })).toBeEnabled({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Change email' }).click();
  await expect(page.getByLabel('Email')).toBeFocused();
  const box = (await page.getByRole('button', { name: 'Send OTP' }).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { delay: 80 });
  await page.waitForTimeout(300);
  expect(sent).toBe(1);
  // Resend itself still works.
  await page.getByLabel('Enter the 6-digit code').click();
  await page.getByRole('button', { name: 'Resend', exact: true }).click();
  await expect.poll(() => sent).toBe(2);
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
  // Google is switched on only after the captcha says Success (owner rule 17 Dec), so wait for it first.
  const google = page.getByRole('button', { name: 'Continue with Google' });
  await expect(google).toBeEnabled({ timeout: 20_000 });
  await google.focus();
  await page.keyboard.press('Tab');
  await expect(input).toBeFocused();
  expect(await look()).toEqual(['rgb(0, 188, 212)', 'none']);
});

test('Without Remember me the login ends with the browser', { tag: '@pr' }, async ({ page, context }) => {
  const email = await newMember();
  await login(page, email, false);
  const sid = (await context.cookies()).find((c) => c.name === 'aangan_sid');
  expect(sid?.expires).toBe(-1);
});

// Owner rules 15 Dec: one card for the whole login; "Remember me" ticks only from its box, with a 44px tap area.
test('login is one card; Remember me ticks only from its 44px box', { tag: '@pr' }, async ({ page }) => {
  await page.goto('/login');
  const card = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Welcome back' }) });
  for (const name of ['Continue with Google', 'Send OTP']) await expect(card.getByRole('button', { name })).toBeVisible();
  await expect(card.getByRole('link', { name: 'Create account' })).toHaveAttribute('href', '/register');

  const box = page.getByRole('checkbox', { name: 'Remember me' });
  const size = await box.boundingBox();
  expect(size?.width).toBeGreaterThanOrEqual(44);
  expect(size?.height).toBeGreaterThanOrEqual(44);
  await page.getByText('Remember me', { exact: true }).click();
  await expect(box).toHaveAttribute('aria-checked', 'false');
  await box.click();
  await expect(box).toHaveAttribute('aria-checked', 'true');
});

// Phase 1.6: "Continue with Google" (V3-2, V4-10). Real app flow (security check, start, Google, callback, session);
// Google's own screen is the test stand-in (fake-google.ts), the real Turnstile widget runs with testing keys.
test('Continue with Google: account chooser -> logged in with Remember me; Cancel and no account come back with a message', { tag: '@pr' }, async ({ page, context }) => {
  const email = await newMember();
  await page.goto('/login');
  await page.getByRole('checkbox', { name: 'Remember me' }).click();
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page.getByRole('heading', { name: 'Choose an account' })).toBeVisible();
  await page.getByLabel('Google email').fill(email.toUpperCase());
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expectHome(page);
  const cookies = await context.cookies();
  expect(cookies.find((c) => c.name === 'aangan_sid')?.httpOnly).toBe(true);
  expect(cookies.find((c) => c.name === 'aangan_gflow')).toBeUndefined();
  await logOut(page);
  await expect(page).toHaveURL(/\/login$/);

  // Cancel on Google's screen.
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('alert').filter({ hasText: 'Google' })).toHaveText(en.login.googleCancelled);

  // A Google account with no Aangan account: told after Google proved the email, with "Create account".
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.getByLabel('Google email').fill(`e2e-new-${randomUUID()}@gmail.com`);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('alert').filter({ hasText: 'No account' })).toHaveText('No account uses this email.');
});

// V5-28 small fix (owner 16 Dec): switching language or theme after the security check does not ask for it again.
test('captcha: after the check, language and theme switches keep it (no second tick)', { tag: '@pr' }, async ({ page }) => {
  await page.goto('/login');
  // Cloudflare's testing widget passes by itself; wait for its token in the widget's hidden field.
  const token = page.locator('input[name="cf-turnstile-response"]');
  await expect.poll(() => token.inputValue().catch(() => ''), { timeout: 20_000 }).not.toBe('');
  const first = await token.inputValue();
  // Mark this widget: a box drawn again would be a new element.
  await token.evaluate((el) => ((window as unknown as { solvedBox: Element }).solvedBox = el));
  await page.getByRole('button', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Language' }).click();
  await page.getByRole('menuitemradio', { name: /हिंदी/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Welcome back');
  // The same box and the same token: nothing to tick again.
  await expect(token).toHaveCount(1);
  expect(await token.evaluate((el) => el === (window as unknown as { solvedBox: Element }).solvedBox)).toBe(true);
  expect(await token.inputValue()).toBe(first);
});

// Owner rule (17 Dec): the security check box is "flexible" and as wide as the card on every phone (never a half-width
// compact box), and Send OTP + Continue with Google stay off until Cloudflare says Success.
for (const width of [320, 360, 375, 390, 412]) {
  test(`captcha box fills the card at ${width}px; buttons turn on only after Success`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/login');
    await page.getByLabel('Email').fill('ramesh@gmail.com');
    const token = page.locator('input[name="cf-turnstile-response"]');
    await expect.poll(() => token.inputValue().catch(() => ''), { timeout: 20_000 }).not.toBe('');
    await expect(page.getByRole('button', { name: 'Send OTP' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeEnabled();
    const [box, field] = await Promise.all([
      token.evaluate((el) => el.parentElement!.getBoundingClientRect().toJSON() as DOMRect),
      page.locator('[data-field]').filter({ has: page.getByLabel('Email') }).evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect),
    ]);
    expect(Math.abs(box.left - field.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.right - field.right)).toBeLessThanOrEqual(1);
  });
}

test('captcha does not load: clear message + Check again, and both buttons stay off', { tag: '@pr' }, async ({ page }) => {
  await page.route('https://challenges.cloudflare.com/**', (route) => route.abort());
  await page.goto('/login');
  await page.getByLabel('Email').fill('ramesh@gmail.com');
  await expect(page.getByText('Security check did not load. Try again.')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Check again' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send OTP' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeDisabled();
});

// Owner rule (16 Dec): every message in the red box is ONE line, on a 360px phone and on the web, in all 3 languages.
// Each text must fit at its normal size with at least 8% room to spare (fonts render a little wider on some machines);
// the OneLine component only shrinks a text as a last safety net.
test('every red-box message fits on one line at 360px and desktop (en / hi / gu)', { tag: '@pr' }, async ({ page, context, baseURL }, info) => {
  if (info.project.name === 'phone') await page.setViewportSize({ width: 360, height: 800 });
  const keys = {
    login: ['noAccount', 'closed', 'methodOff', 'googleCancelled', 'googleFailed', 'googleNotVerified', 'googleMismatch'],
    twoFactor: ['wrong', 'locked', 'expired'],
    lock: ['invalid'],
    settings: ['emailSame', 'emailTaken', 'emailRestart', 'wrongDetails', 'delNotAllowed', 'failed'],
    admin: ['changed', 'notFound', 'failed', 'mergeNot', 'mergeOther'],
    policyEdit: ['errDraft', 'errReady', 'errSame', 'errFull', 'errMissing', 'errOff', 'errLimit', 'errTranslate'],
    demo: ['errShort', 'errLong', 'errCount'],
    team: ['errEmail'],
    staff: ['errName'],
    phones: ['errTaken', 'errSame'],
    rera: ['errTaken', 'errBadge', 'errSame'],
    shopBadge: ['errTaken'],
    lists: ['errName'],
    invite: ['wrong'],
    property: ['draftsFull', 'placesFull', 'dayFull', 'changedMeanwhile', 'notComplete', 'notOnRent', 'entryGone', 'pickKind'],
    maps: ['errKey'],
    otp: ['wrong', 'expired', 'tooSoon', 'hourly', 'locked', 'tooMany', 'captcha', 'unavailable', 'network', 'checkEmail', 'disposable'],
  } as const;
  for (const [locale, m] of Object.entries(MESSAGES)) {
    await context.addCookies([{ name: 'aangan_lang', value: locale, url: baseURL as string }]);
    // A real red box: Google sent the browser back without a login.
    await page.goto('/login?google=GOOGLE_FAILED');
    const box = page.getByRole('alert').filter({ hasText: 'Google' });
    await expect(box).toHaveText(m.login.googleFailed);
    expect(await box.evaluate((el) => getComputedStyle(el).whiteSpace)).toBe('nowrap');
    const texts = [
      ...keys.login.map((k) => m.login[k]),
      ...keys.twoFactor.map((k) => m.twoFactor[k]),
      ...keys.lock.map((k) => m.lock[k]),
      ...keys.settings.map((k) => m.settings[k]),
      ...keys.admin.map((k) => m.admin[k]),
      ...keys.policyEdit.map((k) => m.policyEdit[k]),
      ...keys.demo.map((k) => m.demo[k]),
      ...keys.team.map((k) => m.team[k]),
      ...keys.staff.map((k) => m.staff[k]),
      ...keys.phones.map((k) => m.phones[k]),
      ...keys.rera.map((k) => m.rera[k]),
      ...keys.shopBadge.map((k) => m.shopBadge[k]),
      ...keys.lists.map((k) => m.lists[k]),
      ...keys.invite.map((k) => m.invite[k]),
      ...keys.otp.map((k) => m.otp[k]),
      m.customer.saveFail,
      ...Object.values(m.enquiry.wrong),
      ...Object.values(m.help.wrong),
      ...[m.site.dayFull, m.site.notSent],
      ...Object.values(m.agreement.wrong),
      ...[m.agreement.form.needPercent, m.agreement.form.needAmount, m.agreement.form.wordsWrong, m.agreement.form.missing],
      ...[m.help.need.kindMissing, m.help.need.cityMissing, m.help.need.maxMissing, m.help.need.minWrong, m.help.need.wordsWrong],
      ...keys.property.map((k) => m.property[k]),
      ...Object.values(m.property.files.wrong),
      // Why "Next" is off (Phase 3.5a): with the name of the question.
      ...(['cityId', 'areaText', 'size', 'price', 'deposit', 'tenants', 'bhk', 'floor', 'floors', 'possession', 'furnishing', 'water', 'road', 'zone'] as const).map((f) => m.property.missingMore.replace('{w}', m.property.fields[f])),
      ...(['size', 'price', 'deposit', 'floor', 'floors', 'parking', 'maintenance', 'carpet', 'builtUp', 'superBuiltUp', 'power', 'survey', 'address', 'school', 'hospital', 'description'] as const).map((f) => m.property.notRight.replace('{w}', m.property.fields[f])),
    ].map((t) => t.replace('{n}', '4').replace('{s}', '59').replace('{m}', '15'));
    const tooWide = await box.evaluate((el, all) => {
      const out: string[] = [];
      const cs = getComputedStyle(el);
      const room = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      for (const text of all) {
        (el as HTMLElement).style.fontSize = '';
        el.textContent = text;
        const range = document.createRange();
        range.selectNodeContents(el);
        const used = range.getBoundingClientRect().width / room;
        if (used > 0.92) out.push(`${used.toFixed(2)} ${text}`);
      }
      return out;
    }, texts);
    expect(tooWide, `${locale}: these do not fit on one line`).toEqual([]);
  }
});
