import { expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, randomPhone, seedMember } from './panel-helpers';

// The map (owner, 25/12/2026; Phase 3.5b): search a road or apartment, "Where I am now", and Super Admin's "Map provider".
// The companies are the stand-in apps/api/test/fake-maps.ts; the pictures of the free map are drawn here.

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const card = (page: Page) => page.getByRole('dialog');
const drawFree = (page: Page) => page.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ contentType: 'image/png', body: png }));
const openMap = async (page: Page) => {
  await drawFree(page);
  await loginAs(page, await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Kiran Vyas' }));
  await page.goto('/app/listings/add');
  await page.getByRole('button', { name: 'Flat', exact: true }).click();
  await page.getByRole('button', { name: 'Show it on the map' }).click();
  await expect(card(page).locator('.leaflet-tile').first()).toBeVisible();
};
const tile = (page: Page, zoom: number) => expect(card(page).locator(`.leaflet-tile[src*="/${zoom}/"]`).first()).toBeVisible();

test('map: found by its road or apartment, by where the phone is, and by hand', { tag: '@pr' }, async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 21.53, longitude: 70.45, accuracy: 12 });
  await openMap(page);
  const field = card(page).getByRole('searchbox', { name: 'Search a place' });
  await field.fill('Shantivan');
  await field.press('Enter');
  await card(page).getByRole('button', { name: /^Shantivan Apartment/ }).click();
  await tile(page, 17);
  await expect(card(page).getByText('Move the map until the pin is on your property.')).toBeVisible();
  // Nothing found is said, and Escape closes only that, not the card.
  await field.fill('Nowhere at all');
  await field.press('Enter');
  await expect(card(page).getByText('Not found. Try the road or the area name.')).toBeVisible();
  await field.press('Escape');
  await expect(card(page).getByText('Not found. Try the road or the area name.')).toHaveCount(0);

  await card(page).getByRole('button', { name: 'Where I am now' }).click();
  await expect(card(page).getByText('You are here, within about 12 metres.')).toBeVisible();
  await tile(page, 18);
  await card(page).getByRole('button', { name: 'Save this place' }).click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Remove', exact: true })).toBeVisible();

  // A rough answer of the phone is only a hint.
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  await context.setGeolocation({ latitude: 21.54, longitude: 70.46, accuracy: 640 });
  await card(page).getByRole('button', { name: 'Where I am now' }).click();
  // It waits some seconds for a better one first.
  await expect(card(page).getByText('Your phone only knows it within about 650 metres.')).toBeVisible({ timeout: 12_000 });
});

test('Super Admin: tries a company, chooses it, every map changes; back to default', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'one switch for everybody: only one of the two may turn it');
  test.setTimeout(60_000);
  await drawFree(page);
  await loginAsAdmin(page);
  await page.goto('/app/settings');
  await page.getByRole('main').getByRole('link', { name: 'Map', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Map' }).filter({ visible: true })).toBeVisible();
  const box = page.getByRole('main').getByRole('region', { name: 'Map provider' });
  await expect(box.getByRole('radio', { name: /Google Maps/ })).toBeDisabled();
  await box.getByRole('radio', { name: /Ola Maps/ }).click();
  const tryIt = page.getByRole('main').getByRole('region', { name: 'Try it here' });
  await expect(tryIt.locator('.leaflet-tile[src*="/api/v1/map/pictures/"]').first()).toBeVisible();
  await expect(tryIt.getByText('Ola Maps').last()).toBeVisible();
  // While typing, no button.
  await tryIt.getByRole('searchbox').fill('Zanzarda');
  await tryIt.getByRole('button', { name: /^Zanzarda Road/ }).click();
  await expect(tryIt.locator('.leaflet-tile[src*="/17/"]').first()).toBeVisible();
  await box.getByRole('button', { name: 'Save' }).click();
  await card(page).getByRole('textbox', { name: 'Reason' }).fill('Only a try');
  await card(page).getByRole('button', { name: 'Save' }).click();
  await expect(box.getByRole('radio', { name: /Ola Maps/ })).toContainText('Used now');

  const other = await browser.newContext();
  const member = await other.newPage();
  await openMap(member);
  await expect(card(member).locator('.leaflet-tile[src*="/api/v1/map/pictures/"]').first()).toBeVisible();
  // Its pictures do not come any more: the free map takes over on this phone, the pin stays where it is.
  await member.route('**/api/v1/map/pictures/**', (route) => route.abort());
  for (let i = 0; i < 3; i++) await card(member).getByRole('button', { name: 'Closer' }).click();
  await expect(card(member).locator('.leaflet-tile[src*="tile.openstreetmap.org/16/"]').first()).toBeVisible();
  await other.close();

  await box.getByRole('button', { name: 'Reset to default' }).click();
  await expect(card(page)).toContainText('Free map');
  await card(page).getByRole('textbox', { name: 'Reason' }).fill('Only a try');
  await card(page).getByRole('button', { name: 'Reset to default' }).click();
  await expect(box.getByText('These are the default settings.')).toBeVisible();
  await page.goto('/app/settings/activity');
  await expect(page.getByRole('main').getByText('Map provider changed').first()).toBeVisible();
});
