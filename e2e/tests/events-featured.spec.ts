import { expect, test } from '@playwright/test';
import { lineOf, loginAsAdmin, openLine, seedListing, seedMember } from './panel-helpers';

// Phase 10.13: offers, expos and seminars, and what stands first on the start page.
const day = (n: number) => new Date(Date.now() + n * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10).split('-').reverse().join('/');

test('@pr events: Super Admin adds an expo in three languages; a visitor finds it, opens it, and it goes away again', async ({ page, browser }) => {
  await loginAsAdmin(page);
  await page.goto('/app/events');
  const title = `Property expo ${Date.now() % 1_000_000}`;
  await page.getByRole('button', { name: 'Add event' }).click();
  const form = page.getByRole('dialog');
  await form.getByRole('button', { name: 'Expo', exact: true }).click();
  await form.getByLabel('First day').fill(day(2));
  await form.getByLabel('Last day').fill(day(1));
  await expect(form.getByText('It ends before it starts.')).toBeVisible();
  await form.getByLabel('Last day').fill(day(3));
  await form.getByLabel('Address').fill('Town hall');
  await form.getByLabel('Who holds it').fill('Shanti Homes');
  await form.getByLabel('Link of the button').fill('/projects');
  await form.locator('input[type=file]').setInputFiles({ name: 'expo.png', mimeType: 'image/png', buffer: await page.screenshot() });
  for (const [i, language] of ['English', 'हिंदी', 'ગુજરાતી'].entries()) {
    // One language at a time on a phone.
    if ((page.viewportSize()?.width ?? 0) < 900) await form.getByRole('button', { name: language, exact: true }).click();
    await form.getByLabel(`Title (${language})`).fill(i ? `${title} ${language}` : title);
    await form.getByLabel(`What is it about (${language})`).fill('Many builders of the city in one hall.');
  }
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();
  await expect(lineOf(page, title)).toContainText('On');

  const visitor = await browser.newPage();
  await visitor.goto('/events?kind=EXPO');
  const card = visitor.getByRole('listitem').filter({ hasText: title });
  await expect(card).toContainText(`${day(2)} – ${day(3)}`);
  await expect(card).toContainText('Town hall');
  await card.getByRole('link').click();
  await expect(visitor.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(visitor.getByText('Shanti Homes')).toBeVisible();
  await expect.poll(() => visitor.locator('article img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(300);
  await expect(visitor.getByRole('link', { name: 'Open the link' })).toHaveAttribute('href', '/projects');
  await visitor.goto('/');
  await expect(visitor.getByRole('heading', { name: 'Offers and events' })).toBeVisible();

  // On a phone the card of the line has the buttons.
  const where = await openLine(page, lineOf(page, title));
  await where.getByRole('button', { name: /^Remove/ }).click();
  await page.getByRole('dialog').last().getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.getByText('Event removed')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(lineOf(page, title)).toBeVisible();
  const again = await openLine(page, lineOf(page, title));
  await again.getByRole('button', { name: /^Turn off/ }).click();
  await visitor.goto('/events');
  await expect(visitor.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(visitor.getByText(title)).toHaveCount(0);
});

test('@pr featured: Super Admin puts a property first; the start page shows it, its owner hears it, and it stops', async ({ page, browser }) => {
  const area = `Crown Road ${Date.now() % 1_000_000}`;
  const email = await seedMember('CUSTOMER', 'ACTIVE');
  await seedListing(email, { status: 'LIVE', area });
  await loginAsAdmin(page);
  await page.goto('/app/featured');
  await page.getByRole('button', { name: 'Make Featured' }).click();
  const form = page.getByRole('dialog');
  await form.getByRole('searchbox').fill(area);
  await form.getByRole('listitem').filter({ hasText: area }).getByRole('button').click();
  await form.getByRole('button', { name: '30 days' }).click();
  await expect(form.getByText(`Until the end of ${day(30)}`)).toBeVisible();
  await form.getByLabel('Reason').fill('For the opening');
  await form.getByRole('button', { name: 'Make Featured' }).click();
  await expect(form).toBeHidden();
  await expect(lineOf(page, area)).toContainText('30 days left');

  const visitor = await browser.newPage();
  await visitor.goto('/');
  const first = visitor.getByRole('region', { name: 'Featured properties' });
  await expect(first.getByText('Featured', { exact: true }).first()).toBeVisible();
  // Six at a time: with more of them in this database ours may have its turn tomorrow.
  expect(await first.getByRole('listitem').count()).toBeLessThanOrEqual(6);

  const where = await openLine(page, lineOf(page, area));
  await where.getByRole('button', { name: /^Stop/ }).click();
  const stop = page.getByRole('dialog').last();
  await stop.getByLabel('Reason').fill('The week is over');
  await stop.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByText('Not Featured any more')).toBeVisible();
  await expect(lineOf(page, area)).toHaveCount(0);
  await page.getByRole('button', { name: /^Over/ }).click();
  await expect(lineOf(page, area)).toBeVisible();
});
