import { execSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { expectHome, loginAsAdmin, seedMember } from './panel-helpers';

// The browser's OWN Back button (owner's bug, 23/12/2026), typed into a real window. A robot's Back does not follow
// Chrome's rule of jumping over history entries, so only this shows what a person gets. Nightly, or by hand:
//   REAL_BACK=1 xvfb-run -a pnpm --filter @aangan/e2e exec playwright test back-button.ui --project desktop --workers 1
// Between login and the last key the test asks the page nothing: a robot's question counts as a touch for Chrome.
test.skip(({ viewport }) => !process.env.REAL_BACK || (viewport?.width ?? 0) < 900, 'needs a real window and xdotool');
test.use({ headless: false });

const focus = () => execSync('xdotool windowfocus --sync $(xdotool search --onlyvisible --class chrom | tail -1)');
const keys = (key: string, times: number, gap: number) => execSync(`xdotool key --clearmodifiers --delay ${gap} ${`${key} `.repeat(times)}`);

/** Google login (local stand-in) up to the panel; returns every address the window shows from then on. */
async function loginWithGoogle(page: Page): Promise<string[]> {
  const email = await seedMember('BROKER', 'ACTIVE');
  await page.goto('/login');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.getByLabel('Google email').fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForURL('**/app');
  await sleep(2500);
  const seen: string[] = [];
  page.on('framenavigated', (f) => f === page.mainFrame() && seen.push(f.url()));
  focus();
  return seen;
}
async function stillAsking(page: Page, seen: string[]): Promise<void> {
  await sleep(1200);
  expect(seen.filter((url) => !/:3000\/app(\/|$)/.test(url))).toEqual([]);
  await expect(page.getByRole('alertdialog', { name: 'Log out?' })).toBeVisible();
}

for (const [times, gap] of [[1, 0], [4, 900], [12, 250], [9, 100], [9, 40]] as const) {
  test(`after one touch, Back ${times} times, ${gap} ms apart`, async ({ page }) => {
    const seen = await loginWithGoogle(page);
    await touch(page, page.getByRole('heading', { level: 1 }));
    keys('alt+Left', times, gap);
    await stillAsking(page, seen);
  });
}

test('after "No", Back again asks again, also quickly', async ({ page }) => {
  const seen = await loginWithGoogle(page);
  await touch(page, page.getByRole('heading', { level: 1 }));
  keys('alt+Left', 3, 150);
  await stillAsking(page, seen);
  await page.getByRole('button', { name: 'No, stay' }).click();
  keys('alt+Left', 6, 200);
  await stillAsking(page, seen);
});

// Back in the middle of work (owner rule 24/12/2026): the card stays under its question, however often and fast.
for (const [times, gap] of [[1, 0], [4, 900], [9, 100], [9, 40]] as const) {
  test(`open card with work in it, Back ${times} times, ${gap} ms apart`, async ({ page }) => {
    const seen = await loginWithGoogle(page);
    await page.getByRole('button', { name: 'Profile' }).click();
    await page.getByRole('menuitem', { name: 'Manage account' }).click();
    await page.getByRole('button', { name: 'Delete account' }).click();
    const card = page.getByRole('dialog', { name: 'Delete account' });
    await expect(card).toBeVisible();
    // One touch of a person in the card.
    const box = (await card.getByLabel('Email').boundingBox())!;
    const chrome = await page.evaluate(() => ({ x: window.screenX, y: window.screenY + window.outerHeight - window.innerHeight }));
    execSync(`xdotool mousemove ${Math.round(chrome.x + box.x + 40)} ${Math.round(chrome.y + box.y + 10)} click 1`);
    await sleep(200);
    keys('alt+Left', times, gap);
    await sleep(1200);
    expect(seen.filter((url) => !/\/app\/account$/.test(url) && !/\/app$/.test(url))).toEqual([]);
    await expect(page.getByRole('alertdialog', { name: 'Cancel this work?' })).toBeVisible();
    await expect(page).toHaveURL(/\/app\/account$/);
    await page.getByRole('button', { name: 'Yes, cancel' }).click();
    await expect(card).toHaveCount(0);
    await sleep(500);
    // Nothing of the hold is left: one Back = the page before.
    keys('alt+Left', 1, 0);
    await expect(page).toHaveURL(/\/app$/);
  });
}

/** One touch of a person on this field, or on a text that opens nothing. */
async function touch(page: Page, on: Locator): Promise<void> {
  const box = (await on.boundingBox())!;
  const chrome = await page.evaluate(() => ({ x: window.screenX, y: window.screenY + window.outerHeight - window.innerHeight }));
  execSync(`xdotool mousemove ${Math.round(chrome.x + box.x + 40)} ${Math.round(chrome.y + box.y + 10)} click 1`);
  await sleep(200);
}

// A card that only shows something (owner, 24/12/2026): the first Back closes it, the next ones go screen by screen as ever.
for (const [times, gap] of [[1, 0], [2, 900], [2, 40], [5, 40], [12, 100]] as const) {
  test(`open member card, Back ${times} times, ${gap} ms apart`, async ({ page }) => {
    const name = 'Zview Card';
    await seedMember('BROKER', 'PENDING', undefined, undefined, { name });
    await loginAsAdmin(page);
    await expectHome(page, 'superAdmin');
    await page.getByRole('link', { name: 'Members' }).first().click();
    await page.getByRole('searchbox', { name: 'Search members' }).fill(name);
    await page.getByRole('row').filter({ hasText: name }).first().getByRole('button').first().click();
    const card = page.getByRole('dialog', { name });
    await expect(card).toBeVisible();
    await sleep(500);
    const seen: string[] = [];
    page.on('framenavigated', (f) => f === page.mainFrame() && seen.push(f.url()));
    focus();
    keys('alt+Left', times, gap);
    await sleep(1500);
    await expect(card).toHaveCount(0);
    expect(seen.filter((url) => !/:3000\/app(\/|$)/.test(url))).toEqual([]);
    const cancel = page.getByRole('alertdialog', { name: 'Cancel this work?' });
    await expect(cancel).toHaveCount(0);
    if (times === 1) {
      await expect(page).toHaveURL(/\/app\/members$/);
      await expect(page.getByRole('searchbox', { name: 'Search members' })).toHaveValue(name);
    }
    // What stands on the screen is the page of the address: the router missed no step.
    if (page.url().endsWith('/members')) await expect(page.getByRole('searchbox', { name: 'Search members' })).toBeVisible();
    else await expectHome(page, 'superAdmin');
    if (times > 2) await expect(page.getByRole('alertdialog', { name: 'Log out?' })).toBeVisible();
  });
}

// Half-filled registration (owner, 24/12/2026).
for (const [times, gap] of [[1, 0], [4, 900], [9, 40]] as const) {
  test(`half-filled registration, Back ${times} times, ${gap} ms apart`, async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('link', { name: 'Create account' }).click();
    await page.getByRole('radio', { name: /Broker/ }).click();
    await page.getByRole('checkbox', { name: 'Terms & Conditions' }).click();
    await page.getByRole('checkbox', { name: 'Privacy Policy' }).click();
    await page.getByLabel('Full name').fill('Ramesh Patel');
    focus();
    await touch(page, page.getByLabel('City'));
    keys('alt+Left', times, gap);
    await sleep(1200);
    await expect(page).toHaveURL(/\/register$/);
    await page.getByRole('button', { name: 'No, continue' }).click();
    await expect(page.getByLabel('Full name')).toHaveValue('Ramesh Patel');
    keys('alt+Left', times, gap);
    await sleep(1200);
    await page.getByRole('button', { name: 'Yes, cancel' }).click();
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });
}

// Android gives its Back button to a CloseWatcher. A computer has no such button: Escape is the same signal for the first
// Back, and `requestClose()` for the next ones (Escape would also close the question).
test.describe('Android', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
  test('Back five times without a single touch', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { CloseWatcher: new () => { requestClose(): void }; backs: number };
      const Real = w.CloseWatcher;
      const made: { requestClose(): void }[] = [];
      w.backs = 0;
      w.CloseWatcher = class extends Real {
        constructor() {
          super();
          made.push(this);
        }
      };
      document.addEventListener('keyup', (e) => {
        if (e.key !== 'Escape') return;
        for (let i = 1; i <= 4; i++) setTimeout(() => (made.at(-1)?.requestClose(), w.backs++), i * 250);
      });
    });
    const seen = await loginWithGoogle(page);
    keys('Escape', 1, 0);
    await stillAsking(page, seen);
    expect(await page.evaluate(() => (window as unknown as { backs: number }).backs)).toBe(4);
    await page.getByRole('button', { name: 'No, stay' }).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
  });

  test('Back three times in an open card with work in it', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { CloseWatcher: new () => { requestClose(): void }; back: () => void };
      const Real = w.CloseWatcher;
      const made: { requestClose(): void }[] = [];
      w.back = () => made.at(-1)?.requestClose();
      w.CloseWatcher = class extends Real {
        constructor() {
          super();
          made.push(this);
        }
      };
    });
    await loginWithGoogle(page);
    await page.getByRole('button', { name: 'Profile' }).click();
    await page.getByRole('menuitem', { name: 'Manage account' }).click();
    await page.getByRole('button', { name: 'Delete account' }).click();
    const card = page.getByRole('dialog', { name: 'Delete account' });
    await expect(card).toBeVisible();
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => (window as unknown as { back: () => void }).back());
      await sleep(250);
    }
    await expect(page.getByRole('alertdialog', { name: 'Cancel this work?' })).toBeVisible();
    await page.getByRole('button', { name: 'Yes, cancel' }).click();
    await expect(card).toHaveCount(0);
    await expect(page).toHaveURL(/\/app\/account$/);
  });

  test('Back in a card that only shows something closes it; the next one goes on', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { CloseWatcher: new () => { requestClose(): void; destroy(): void }; back: () => void };
      const Real = w.CloseWatcher;
      const made: { requestClose(): void }[] = [];
      // As on a phone: with nobody listening, Back is the history's.
      w.back = () => (made.length > 0 ? made.at(-1)!.requestClose() : window.history.back());
      w.CloseWatcher = class extends Real {
        constructor() {
          super();
          made.push(this);
        }
        override destroy() {
          made.splice(made.indexOf(this), 1);
          super.destroy();
        }
      };
    });
    const back = () => page.evaluate(() => (window as unknown as { back: () => void }).back());
    await page.goto('/login');
    await page.getByRole('link', { name: 'Create account' }).click();
    await page.getByRole('radio', { name: /Broker/ }).click();
    await page.getByRole('button', { name: 'Terms & Conditions' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await back();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await back();
    await page.getByRole('button', { name: 'Yes, cancel' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
});
