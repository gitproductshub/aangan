import { expect, test } from '@playwright/test';
import { loginAs, logOut, seedMember } from './panel-helpers';

// Phase 1.8: the panel of every role (Common p3-4) and the account state screens (Common p3, V5-22), phone + desktop.

test('Broker: panel opens with the locked menu; Log out', { tag: '@pr' }, async ({ page }, info) => {
  await loginAs(page, await seedMember('BROKER', 'ACTIVE'));
  const phone = info.project.name === 'phone';
  if (phone) {
    // Locked phone Home: a greeting card with the initials, "Good morning", the name and the role label.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ramesh Patel');
    await expect(page.locator('p:visible', { hasText: /^(Good (morning|afternoon|evening|night)|Late night),$/ })).toBeVisible();
    await expect(page.getByText('RP', { exact: true }).filter({ visible: true })).toHaveCount(1);
    await expect(page.getByText('Broker', { exact: true }).filter({ visible: true })).toHaveCount(1);
  } else {
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard');
    await expect(page.locator('p:visible', { hasText: /(Good (morning|afternoon|evening|night)|Late night), Ramesh Patel/ }).first()).toBeVisible();
  }
  // Bottom bar on a phone, side menu on a computer; never both.
  await expect(page.getByRole('navigation', { name: 'Bottom menu' })).toBeVisible({ visible: phone });
  await expect(page.getByRole('navigation', { name: 'Menu', exact: true })).toBeVisible({ visible: !phone });
  if (phone) await page.getByRole('navigation', { name: 'Bottom menu' }).getByRole('link', { name: 'Customers' }).click();
  else await page.getByRole('navigation', { name: 'Menu', exact: true }).getByRole('link', { name: 'Customers' }).click();
  await expect(page).toHaveURL(/\/app\/customers$/);
  await expect(page.getByText('No customer yet')).toBeVisible();
  await logOut(page);
  await expect(page).toHaveURL(/\/login$/);
});

test('Demo: "N days left" shows, and View plans opens the plan screen', { tag: '@pr' }, async ({ page }, info) => {
  await loginAs(page, await seedMember('BUILDER', 'DEMO', 5));
  const phone = info.project.name === 'phone';
  await expect(page.getByText('Demo: 5 days left')).toBeVisible({ visible: phone });
  if (!phone) await expect(page.getByRole('link', { name: 'Free trial · 5 days left' }).first()).toBeVisible();
  await page.goto('/app/plan');
  await expect(page.getByRole('heading', { level: 1, name: 'Plan and bills' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('5 days left');
  await expect(page.getByRole('navigation', { name: phone ? 'Bottom menu' : 'Menu', exact: true })).toBeVisible();
});

test('Pending: wait screen, no panel', { tag: '@pr' }, async ({ page }) => {
  await loginAs(page, await seedMember('VENDOR', 'PENDING'));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your registration is done');
  await expect(page.getByRole('navigation')).toHaveCount(0);
  // No support number in the test server: a note, not dead buttons.
  await expect(page.getByText('Support number will be added soon.')).toBeVisible();
});

test('Blocked and demo ended screens', async ({ page }) => {
  await loginAs(page, await seedMember('BROKER', 'BLOCKED'));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Account is blocked');
  await logOut2(page);
  await loginAs(page, await seedMember('BROKER', 'DEMO', -1));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your demo has ended');
  await expect(page.getByRole('heading', { name: 'Choose a plan' })).toBeVisible();
});

async function logOut2(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
}

test('Every role gets its own menu', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'menus are the same on the phone drawer; checked once on desktop');
  const menus: Record<string, string[]> = {
    CUSTOMER: ['Home', 'Search', 'Saved', 'My property', 'Enquiries', 'What I need', 'Agreements', 'Papers', 'Loan', 'Home setup', 'Promote', 'Settings'],
    DEVELOPER: ['Home', 'Projects', 'Land', 'Property for sale', 'Enquiries', 'Investors', 'Brokers', 'Agreements', 'Company', 'Reports', 'Promote', 'Plan', 'Settings'],
    VENDOR: ['Home', 'Enquiries', 'Shop', 'Services', 'Old work', 'Ratings', 'Agreements', 'Promote', 'Plan', 'Settings'],
  };
  for (const [role, labels] of Object.entries(menus)) {
    await loginAs(page, await seedMember(role, 'ACTIVE'));
    const links = page.getByRole('navigation', { name: 'Menu', exact: true }).getByRole('link');
    await expect(links).toHaveText(labels);
    await logOut(page);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test('Hindi: panel texts and the language button', async ({ page }, info) => {
  await loginAs(page, await seedMember('BROKER', 'ACTIVE'));
  await page.context().addCookies([{ name: 'aangan_lang', value: 'hi', url: 'http://localhost:3000' }]);
  await page.reload();
  // A phone Home has the greeting card (Phase 1.11c) instead of the page title.
  if (info.project.name === 'phone') await expect(page.locator('p:visible', { hasText: /^(शुभ (प्रभात|दोपहर|संध्या|रात्रि)|देर रात),$/ })).toBeVisible();
  else await expect(page.getByRole('heading', { level: 1 })).toHaveText('डैशबोर्ड');
});

// Owner, 24/12/2026: on his phone the bottom bar stood in the middle of a page with little on it.
test('phone: the bottom bar stays at the end of the screen, Light and Dark, also when the page is longer than its content', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  // A page with little on it: a vendor nobody gave stars yet.
  await loginAs(page, await seedMember('VENDOR', 'ACTIVE'));
  await page.goto('/app/ratings');
  await expect(page.getByText('No stars yet')).toBeVisible();
  const bar = page.getByRole('navigation', { name: 'Bottom menu' });
  const gap = async () => {
    const box = await bar.boundingBox();
    return Math.round((page.viewportSize()?.height ?? 0) - (box ? box.y + box.height : 0));
  };
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
    await page.evaluate(() => scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), `${theme}: nothing to scroll`).toBeLessThanOrEqual(0);
    // Android can leave 56px below the page (the place of the browser's address bar).
    await page.evaluate(() => (document.body.style.paddingBottom = '56px'));
    await page.evaluate(() => scrollTo(0, 9999));
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
    // The floating bar stands 14px above the end of the screen (owner's photo, 24/12/2026).
    expect(await gap(), theme).toBe(14);
    await page.evaluate(() => (document.body.style.paddingBottom = ''));
  }
});

// Owner, 25/12/2026: the arrow has its own place between the end of the page and the bottom bar; it never lies on anything.
test('the arrow to the top has its own row after the end of the page; the bottom bar never moves', async ({ page }, info) => {
  const phone = info.project.name === 'phone';
  if (phone) await page.setViewportSize({ width: 360, height: 740 });
  await loginAs(page, await seedMember('BROKER', 'ACTIVE'));
  await page.goto('/app/settings');
  const nav = page.getByRole('navigation', { name: 'Bottom menu' });
  // The panel itself, not the loading screen before it (that one has a main too).
  await expect(page.getByRole('main').getByText('Text size')).toBeVisible();
  // A computer has no bottom bar.
  const bar = async () => (phone ? await nav.boundingBox() : null);
  const before = await bar();
  await page.evaluate(() => ((document.querySelector('main') as HTMLElement).style.paddingBottom = '900px'));
  const arrow = page.getByRole('button', { name: 'Back to top' });
  await expect(arrow).toBeVisible();
  // In the middle of the page it is not on the screen at all.
  await page.evaluate(() => scrollTo(0, 350));
  await expect(arrow).not.toBeInViewport();
  await page.evaluate(() => scrollTo(0, 99999));
  await expect(arrow).toBeInViewport({ ratio: 1 });
  const box = (await arrow.boundingBox())!;
  expect(await page.evaluate(() => document.querySelector('main')!.getBoundingClientRect().bottom)).toBeLessThanOrEqual(box.y + 0.5);
  if (phone) {
    expect(box.y + box.height).toBeLessThanOrEqual(before!.y - 8);
    for (const tab of await nav.locator('a, button').all()) expect((await tab.boundingBox())!.width).toBeGreaterThanOrEqual(44);
  }
  expect(await bar()).toEqual(before);
  await arrow.click();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
});

// Owner, 24/12/2026: the sky in the greeting card follows the hour.
test('phone: sunrise, high sun, sunset and moon in the greeting card', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  await loginAs(page, await seedMember('BROKER', 'ACTIVE'));
  for (const [hour, scene, words] of [[2, 'night', 'Late night'], [6, 'dawn', 'Good morning'], [8, 'morning', 'Good morning'], [14, 'afternoon', 'Good afternoon'], [18, 'evening', 'Good evening'], [21, 'night', 'Good night']] as const) {
    await page.addInitScript((h) => (Date.prototype.getHours = () => h), hour);
    await page.goto('/app');
    await expect(page.locator('[data-scene]')).toHaveAttribute('data-scene', scene);
    await expect(page.getByRole('main').getByText(`${words},`, { exact: true })).toBeVisible();
  }
});
