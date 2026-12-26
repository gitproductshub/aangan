import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { loginAs, randomPhone, seedListing, seedMember } from './panel-helpers';

// Part 5: the broker's panel.
const JUNAGADH = '01992000-0000-7000-8000-000000000301';
const main = (page: Page) => page.getByRole('main');
const sql = async (text: string, values: unknown[] = []) => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const { rows } = await db.query(text, values);
  await db.end();
  return rows;
};
const addArea = async (name: string): Promise<string> => {
  const id = randomUUID();
  await sql(`INSERT INTO list_entries (id, kind, parent_id, name_en, updated_at) VALUES ($1, 'AREA', $2, $3, now())`, [id, JUNAGADH, name]);
  return id;
};

// Phase 5.1 (P4 Profile, V3-6, V4-8)
test('a broker writes his profile; everybody finds him in the Directory; an owner chooses by area', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  const tail = randomPhone().slice(-6);
  const [name, area] = [`Mehta ${tail}`, `Street ${tail}`];
  const areaId = await addArea(area);
  const phone = randomPhone();
  await loginAs(page, await seedMember('BROKER', 'ACTIVE', undefined, phone, { name }));
  await main(page).getByRole('link', { name: /My profile/ }).click();
  await expect(main(page).getByText('Not on the website yet')).toBeVisible();
  await page.getByLabel('Name of your office').fill('Mehta Estate');
  await page.getByLabel('Years of experience').fill('12');
  await page.getByRole('button', { name: area }).click();
  // Not saved: Back asks first.
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: /^No/ }).click();
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Profile saved')).toBeVisible();

  // His picture: up, away, and back with "Undo".
  const picture = main(page).locator('img[src^="/api/v1/files/"]');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await page.locator('input[type=file]').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: png });
  await expect(picture).toBeVisible();
  await page.getByRole('button', { name: 'Remove' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(picture).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(picture).toBeVisible();

  // Somebody without a login.
  const visitor = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  const address = (await page.getByRole('link', { name: 'See my page' }).getAttribute('href')) as string;
  await visitor.goto('/directory');
  await visitor.getByRole('button', { name: 'Brokers' }).click();
  await expect(visitor.getByRole('button', { name: 'Brokers' })).toHaveAttribute('aria-pressed', 'true');
  await expect(visitor.getByRole('link', { name: /^View profile: / }).first()).toBeVisible();
  await visitor.goto(address);
  await expect(visitor.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(visitor.getByText('12 years')).toBeVisible();
  await expect(visitor.getByText(area)).toBeVisible();
  const html = await (await visitor.request.get(address)).text();
  for (const secret of [phone, 'example.com']) expect(html).not.toContain(secret);
  await visitor.goto(`/brokers/${randomUUID()}`);
  await expect(visitor.getByText('This broker is not here now').filter({ visible: true }).first()).toBeVisible();

  // An owner with a property in this area.
  const owner = await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone());
  const listing = await seedListing(owner, { status: 'LIVE', daysLive: 0 });
  await sql('UPDATE listings SET area_id = $2, area_text = NULL WHERE id = $1', [listing, areaId]);
  await loginAs(visitor, owner);
  await visitor.goto(`/app/with-broker/${listing}`);
  await visitor.getByRole('button', { name: 'This area' }).click();
  await expect(main(visitor).getByText(`Brokers who work in ${area}.`)).toBeVisible();
  await expect(main(visitor).getByRole('listitem')).toHaveCount(1);
  await expect(main(visitor).getByRole('listitem')).toContainText('Mehta Estate');
  await expect(main(visitor).getByRole('listitem')).toContainText('12 years');
  await visitor.context().close();
});
