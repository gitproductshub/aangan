import { expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, seedMember } from './panel-helpers';

// Owner rule 26/12/2026: what the installed app opens with. "/start" is the first address of the app (manifest).

/** The app is opened anew: a new window with an empty history. */
async function openApp(page: Page, path = '/start'): Promise<Page> {
  const app = await page.context().newPage();
  await app.goto(path);
  return app;
}
const website = async (app: Page) => {
  await expect(app).toHaveURL('/');
  await expect(app.getByRole('heading', { level: 1, name: 'Find your home, plot, land or shop' })).toBeVisible();
};
const endSession = (page: Page) => page.evaluate(() => fetch('/api/v1/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then((r) => r.status));

test('the app opens the website without a login and for a customer; every menu leads back to the website', { tag: '@pr' }, async ({ page }, info) => {
  await website(await openApp(page));
  await loginAs(page, await seedMember('CUSTOMER', 'ACTIVE'));
  const app = await openApp(page);
  await website(app);
  await app.getByRole('banner').getByRole('link', { name: 'My panel' }).filter({ visible: true }).click();
  await expect(app).toHaveURL(/\/app$/);
  if (info.project.name === 'phone') await app.getByRole('button', { name: 'Menu' }).click();
  await app.getByRole('link', { name: 'Back to Aangan website' }).filter({ visible: true }).click();
  await website(app);
  await expect(app.getByRole('banner').getByRole('link', { name: 'My panel' }).filter({ visible: true })).toBeVisible();
  // Back: the panel again, not the login.
  await app.goBack();
  await expect(app).toHaveURL(/\/app$/);
});

test('the app opens the own panel for a role that works in it; login over = website; another customer on this phone = website', { tag: '@pr' }, async ({ page, context }) => {
  for (const role of ['BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR']) {
    await loginAs(page, await seedMember(role, 'ACTIVE'));
    const app = await openApp(page);
    await expect(app.getByRole('button', { name: 'Log out' }).or(app.getByRole('button', { name: 'Menu' })).first()).toBeVisible();
    await expect(app).toHaveURL(/\/app$/);
    // The login ends somewhere else, the cookie is still in this browser: the website, never the login card.
    const kept = (await context.cookies()).filter((c) => c.name.endsWith('aangan_sid'));
    expect(kept).toHaveLength(1);
    await endSession(app);
    await app.close();
    await context.addCookies(kept);
    const again = await openApp(page);
    await website(again);
    await again.close();
    await context.clearCookies({ name: kept[0]?.name });
    await page.goto('/login');
  }
  await loginAs(page, await seedMember('CUSTOMER', 'ACTIVE'));
  await website(await openApp(page));
});

test('Super Admin: the app opens the own panel', async ({ page }) => {
  await loginAsAdmin(page);
  const app = await openApp(page);
  await expect(app).toHaveURL(/\/app$/);
  await expect(app.getByRole('button', { name: 'Log out' }).or(app.getByRole('button', { name: 'Menu' })).first()).toBeVisible();
});

test('an app installed earlier still opens "/app" itself: it goes the same way; in a browser "/app" stays as it was', { tag: '@pr' }, async ({ page, context }) => {
  await page.goto('/app');
  await expect(page).toHaveURL(/\/login$/);
  await context.addInitScript(() => {
    // A robot's new window has "about:blank" before the first page; a phone opens the app without it.
    const length = Object.getOwnPropertyDescriptor(History.prototype, 'length')?.get;
    Object.defineProperty(History.prototype, 'length', { get(this: History) { return ((length?.call(this) as number) ?? 1) - 1; } });
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q) => (q.includes('display-mode: standalone') ? ({ ...real(q), matches: true, addEventListener: () => undefined, removeEventListener: () => undefined } as unknown as MediaQueryList) : real(q));
  });
  await website(await openApp(page, '/app'));
});
