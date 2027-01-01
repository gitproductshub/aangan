import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { expectHome, loginAs, loginAsAdmin, logOut, openLine, seedMember, seedTeam } from './panel-helpers';

// Phase 7.11: the owner's own changes of 28/12/2026 (banner, menu, bar and keyboard, arrow).
const phoneSize = (page: Page) => (page.viewportSize()?.width ?? 0) < 900;

test('@pr banner: Super Admin puts one on the website with photo, link and order; it is there, changes, goes off and away', async ({ page, browser }) => {
  await loginAsAdmin(page);
  await page.goto('/app/banner');
  await expect(page.getByText('stand on top of the website')).toBeVisible();
  const title = `Flats by the lake ${Date.now() % 100_000}`;
  await page.getByRole('button', { name: 'Add banner' }).click();
  const form = page.getByRole('dialog');
  await form.locator('input[type=file]').setInputFiles({ name: 'ad.png', mimeType: 'image/png', buffer: await page.screenshot() });
  await form.getByLabel('Title', { exact: true }).fill(title);
  await form.getByLabel('Line below the title').fill('Two and three rooms');
  await form.getByLabel('Link of the button').fill('/no-such-page');
  await form.getByLabel('Price').fill('from ₹32 lakh');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByText('This page is not on the website.')).toBeVisible();
  await form.getByLabel('Link of the button').fill('/projects');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();
  const line = page.getByRole('listitem').or(page.getByRole('row')).filter({ hasText: title });
  await expect(line).toContainText('On');

  const visitor = await browser.newPage();
  await visitor.goto('/');
  const ad = visitor.getByRole('region', { name: 'Ad' });
  const search = visitor.getByRole('button', { name: 'Search', exact: true });
  await expect(ad).toBeVisible();
  expect((await ad.boundingBox())!.y).toBeLessThan((await search.boundingBox())!.y);
  // Other tests may have ads there too: ours is chosen by its bar.
  const slide = ad.locator('[data-active]').filter({ hasText: title });
  const at = await ad.locator('[data-active]').evaluateAll((all, t) => all.findIndex((s) => s.textContent?.includes(t)), title);
  await ad.getByRole('button', { name: `Ad ${at + 1}`, exact: true }).click();
  await expect(slide).toHaveAttribute('data-active', 'true');
  await expect.poll(() => slide.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(300);
  await visitor.mouse.move(0, 0);
  await visitor.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(slide).toHaveAttribute('data-active', 'false', { timeout: 8000 });
  await ad.getByRole('button', { name: `Ad ${at + 1}`, exact: true }).click();
  await slide.getByRole('link', { name: 'See listings' }).click();
  await expect(visitor).toHaveURL(/\/projects$/);

  const act = async (name: string) => (await openLine(page, line)).getByRole('button', { name }).first().click();
  const off = page.waitForResponse((r) => r.url().endsWith('/off') && r.ok());
  await act('Turn off');
  await off;
  await expect(line).toContainText('Off');
  await visitor.goto('/');
  await expect(visitor.getByRole('link', { name: 'Book this spot', includeHidden: true })).toHaveAttribute('href', '/about#contact');
  await expect(visitor.getByText(title)).toHaveCount(0);
  await visitor.close();
  if (phoneSize(page)) await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  else await act('Remove');
  await page.getByRole('dialog', { name: 'Remove this banner?' }).getByRole('button', { name: 'Remove' }).click();
  await expect(line).toHaveCount(0);
});

test('@pr menu: every page of the role in the order of the owner; long menus scroll inside, "Log out" and the website stay; Sales sees only his', async ({ page }) => {
  const owner = await seedMember('BUILDER', 'ACTIVE');
  await loginAs(page, owner);
  await expectHome(page);
  if (phoneSize(page)) {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
  } else await page.setViewportSize({ width: 1280, height: 640 });
  const menu = page.getByRole('navigation', { name: 'Menu', exact: true });
  await expect(menu.getByRole('link')).toHaveText(['Home', 'Projects', 'Enquiries', 'Visits', 'Brokers', 'Agreements', 'Company', 'Team', 'Reports', 'Promote', 'Plan', 'Settings']);
  for (const always of [page.getByRole('link', { name: 'Back to Aangan website' }), page.getByRole('button', { name: 'Log out' })]) await expect(always.last()).toBeInViewport({ ratio: 1 });
  await menu.getByRole('link', { name: 'Plan' }).scrollIntoViewIfNeeded();
  await menu.getByRole('link', { name: 'Plan' }).click();
  await expect(page).toHaveURL(/\/app\/plan$/);
  if (phoneSize(page)) await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(menu.locator('[aria-current]')).toHaveText('Plan');
  await expect(menu.locator('[aria-current]')).toBeInViewport();
});

test('menu of somebody in Sales: no plan, no agreements, no company', async ({ page }) => {
  const owner = await seedMember('BUILDER', 'ACTIVE');
  const sales = await seedMember('BUILDER', 'ACTIVE');
  await loginAs(page, owner);
  await expectHome(page);
  await page.request.post('/api/v1/builder/company', { headers: { 'Idempotency-Key': randomUUID() }, data: { name: 'Kesari Homes', since: 2008, about: null, address: null } });
  await logOut(page);
  await seedTeam(owner, sales, 'SALES');
  await loginAs(page, sales);
  await expectHome(page);
  if (phoneSize(page)) await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Menu', exact: true }).getByRole('link')).toHaveText(['Home', 'Projects', 'Enquiries', 'Visits', 'Settings']);
});

test('@pr the bar is gone while the keyboard is open and back when it closes, in the panel and on the website', async ({ page }) => {
  test.skip(!phoneSize(page), 'a phone has the bar');
  const high = page.viewportSize()!;
  // What Android does: the page gets lower while somebody types.
  const keyboard = async (open: boolean) => {
    const height = open ? high.height - 300 : high.height;
    await page.setViewportSize({ width: high.width, height });
    // The page has seen it before the next step: on a slow computer two of them fell into one picture.
    await page.waitForFunction((h) => window.innerHeight === h, height);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  };
  await loginAs(page, await seedMember('CUSTOMER', 'ACTIVE'));
  await expectHome(page);
  await page.goto('/app/find');
  const bar = page.getByRole('navigation', { name: 'Bottom menu' });
  await expect(bar).toBeVisible();
  // Lower without a field: turned, or a bar of the browser. It stays.
  await keyboard(true);
  await expect(bar).toBeVisible();
  await keyboard(false);
  await page.getByRole('searchbox').or(page.getByRole('textbox')).first().focus();
  await keyboard(true);
  await expect(bar).toBeHidden();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--barRoom').trim())).toMatch(/^(0px|0)$/);
  await keyboard(false);
  await expect(bar).toBeVisible();
  await page.goto('/');
  const site = page.locator('[data-site-bar]');
  await expect(site).toBeVisible();
  await page.getByLabel('City or area').focus();
  await keyboard(true);
  await expect(site).toBeHidden();
  await keyboard(false);
  await expect(site).toBeVisible();
});

test('the arrow beside the title: 36px to see, at least 44px to tap', async ({ page }) => {
  await loginAs(page, await seedMember('BROKER', 'ACTIVE'));
  await expectHome(page);
  await page.goto('/app/deals');
  const arrow = page.getByRole('button', { name: 'Go back', exact: true }).first();
  const { width, height, x, y } = (await arrow.boundingBox())!;
  expect([width, height]).toEqual([36, 36]);
  for (const [dx, dy] of [[-3, 18], [39, 18], [18, -3], [18, 39]] as const) {
    expect(await page.evaluate(([a, b]) => document.elementFromPoint(a!, b!)?.closest('button')?.getAttribute('aria-label'), [x + dx, y + dy])).toBe('Go back');
  }
});
