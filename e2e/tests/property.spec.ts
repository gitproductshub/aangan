import { expect, type Page, test } from '@playwright/test';
import { makeVideo } from '../../apps/api/test/make-video';
import { loginAs, randomPhone, seedMember } from './panel-helpers';

// Phase 3.2: a property step by step, saved by itself; "My property"; edit, copy, delete.

const customer = async (page: Page) => loginAs(page, await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Kiran Vyas' }));
const heading = (page: Page, name: string) => expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true }).click();
const saved = (page: Page) => expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
const pick = (page: Page, group: string, name: string) => page.getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true }).click();

test('property: added step by step, comes back where it stopped, sent, changed, copied, deleted', { tag: '@pr' }, async ({ page }) => {
  await customer(page);
  await page.goto('/app/listings');
  await expect(page.getByText('No property yet')).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Add property' }).click();
  await heading(page, 'What do you want to sell?');
  await page.getByRole('button', { name: 'Flat', exact: true }).click();
  await heading(page, 'Where is it?');
  // The city of the registration stands there.
  await expect(page.getByRole('group', { name: 'City', exact: true }).getByRole('button', { name: 'Junagadh' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Area or road').fill('Zanzarda Road');
  await page.getByRole('textbox', { name: 'Full address' }).fill('B-402, Shanti Flats');
  await next(page);
  await heading(page, 'Size and price');
  await page.getByLabel('Size', { exact: true }).fill('1250');
  await page.getByLabel('Your price').fill('4500000');
  await expect(page.getByText(/₹45 lakh/).first()).toBeVisible();

  // The browser's Back goes step by step and loses nothing; it does not ask.
  await page.goBack();
  await heading(page, 'Where is it?');
  await expect(page.getByLabel('Area or road')).toHaveValue('Zanzarda Road');
  // "?" explains this step only; Back closes the card, nothing else.
  await page.getByRole('button', { name: 'Help for this step' }).click();
  const help = page.getByRole('dialog');
  await expect(help.getByText('Area or road')).toBeVisible();
  await help.getByRole('button', { name: 'हिंदी' }).click();
  await expect(help.getByText('इलाका या रोड')).toBeVisible();
  await page.goBack();
  await expect(help).toHaveCount(0);
  await next(page);
  await expect(page.getByLabel('Your price')).toHaveValue('4500000');
  await next(page);
  await heading(page, 'About the property');
  await saved(page);

  // The app is closed in the middle: it opens again at the same step.
  await page.reload();
  await heading(page, 'About the property');
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  await expect(page.getByText('Missing: Bedrooms (BHK), 3 more')).toBeVisible();
  await pick(page, 'How many bedrooms?', '3');
  await pick(page, 'On which floor is the flat?', 'Ground');
  await pick(page, 'How many floors has the building?', '2');
  // Higher than the building: how many floors it has is asked again.
  await pick(page, 'On which floor is the flat?', '4');
  await pick(page, 'Is it ready, or being built?', 'Ready to move in');
  await expect(page.getByText('Missing: Floors in all')).toBeVisible();
  await pick(page, 'How many floors has the building?', 'Higher');
  await page.getByLabel('Number of floors').fill('3');
  await expect(page.getByText('Higher than the building.').or(page.getByText('Not right yet: Floors in all')).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  await page.getByLabel('Number of floors').fill('22');
  await pick(page, 'Facing', 'East');
  await pick(page, 'What is there', 'Gym');
  await next(page);
  // Photos can wait.
  await heading(page, 'Photos and video');
  await next(page);
  await heading(page, 'Check and send');
  await page.getByRole('textbox', { name: 'Description' }).fill('Call 98250 12345');
  await expect(page.getByText('Remove the phone number, email or link.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send to Aangan' })).toBeDisabled();
  await page.getByRole('textbox', { name: 'Description' }).fill('Morning sun, well kept.');
  await page.getByRole('button', { name: 'Send to Aangan' }).click();
  await heading(page, 'Aangan is checking it');
  await expect(page).toHaveURL(/\/app\/listings\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('main')).toContainText('B-402, Shanti Flats');

  // Edit asks first, then it is a draft again.
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit', exact: true }).click();
  await heading(page, 'What do you want to sell?');
  await page.getByRole('button', { name: 'Save and close' }).click();
  const card = page.getByRole('main').getByRole('link', { name: /^3 BHK Flat/ });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Not sent yet');

  await card.click();
  await page.getByRole('button', { name: 'Make a copy' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Make a copy' }).click();
  await heading(page, 'What do you want to sell?');
  await page.getByRole('button', { name: 'Save and close' }).click();
  await expect(card).toHaveCount(2);
  await card.first().click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(card).toHaveCount(1);
});

// Owner, 25/12/2026: his test on the phone. The buttons lay over the questions, the arrow on a card, and a draft could not be deleted.
test('the form: every question open, buttons and arrow at the end and on nothing; a draft is deleted from Home and from the list', { tag: '@pr' }, async ({ page }) => {
  await customer(page);
  const draft = async () => {
    await page.goto('/app/listings/add');
    await page.getByRole('button', { name: 'Flat', exact: true }).click();
    await heading(page, 'Where is it?');
  };
  await draft();
  for (const name of ['Full address', 'What is nearby']) await heading(page, name);
  const foot = page.locator('main [class*=_foot]').first();
  const arrow = page.getByRole('button', { name: 'Back to top' });
  await expect(foot).toContainText('Missing: Area');
  await expect(foot).not.toBeInViewport();
  await page.evaluate(() => scrollTo(0, 99999));
  await expect(foot).toBeInViewport({ ratio: 1 });
  await expect(arrow).toBeInViewport({ ratio: 1 });
  const [end, top] = [(await foot.boundingBox())!, (await arrow.boundingBox())!];
  expect(top.y).toBeGreaterThanOrEqual(end.y + end.height);

  await page.goto('/app/listings');
  await page.getByRole('button', { name: /^Delete: / }).click();
  await page.getByRole('dialog', { name: 'Delete this draft?' }).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('No property yet')).toBeVisible();

  await draft();
  await page.request.post('/api/v1/customer/answers', { headers: { 'Idempotency-Key': crypto.randomUUID() }, data: { kinds: ['SELLER'], city: 'Junagadh', mode: 'SELL' } });
  await page.goto('/app');
  const list = page.getByRole('list', { name: 'Not sent yet' });
  await list.getByRole('button', { name: /^Delete: / }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(list).toBeVisible();
  await list.getByRole('button', { name: /^Delete: / }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(list).toHaveCount(0);
});

test('photos, video, PDF and the map: added, put in order, seen, deleted', { tag: '@pr' }, async ({ page }) => {
  test.setTimeout(60_000);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await page.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ contentType: 'image/png', body: png }));
  // A real photo: what the browser draws, as a file.
  const photo = async (name: string, colour: string) => {
    const data = await page.evaluate((c) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 900, height: 600 });
      const pen = canvas.getContext('2d')!;
      pen.fillStyle = c;
      pen.fillRect(0, 0, 900, 600);
      return canvas.toDataURL('image/jpeg').split(',')[1]!;
    }, colour);
    return { name, mimeType: 'image/jpeg', buffer: Buffer.from(data, 'base64') };
  };
  await customer(page);
  await page.goto('/app/listings/add');
  await page.getByRole('button', { name: 'Plot', exact: true }).click();
  await heading(page, 'Where is it?');
  await page.getByLabel('Area or road').fill('Zanzarda Road');

  // The pin: only near enough to see the roads.
  await page.getByRole('button', { name: 'Show it on the map' }).click();
  const card = page.getByRole('dialog');
  await expect(card.locator('.leaflet-tile').first()).toBeVisible();
  await expect(card.getByRole('button', { name: 'Save this place' })).toBeDisabled();
  for (const zoom of [14, 15]) {
    await card.getByRole('button', { name: 'Closer' }).click();
    await expect(card.locator(`.leaflet-tile[src*="/${zoom}/"]`).first()).toBeVisible();
  }
  await card.getByRole('button', { name: 'Save this place' }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Remove', exact: true })).toBeVisible();
  await next(page);
  await page.getByLabel('Size', { exact: true }).fill('1250');
  await page.getByLabel('Measured in').selectOption({ label: 'sq yard' });
  await page.getByLabel('Your price').fill('4500000');
  await next(page);

  await heading(page, 'Photos and video');
  const photos = page.getByRole('region', { name: 'Photos', exact: true });
  const chooser = photos.locator('input[type=file]').last();
  await chooser.setInputFiles([await photo('a.jpg', '#c33'), await photo('b.jpg', '#3a3'), await photo('c.jpg', '#33c')]);
  const tiles = photos.getByRole('button', { name: /^Photo \d$/ });
  await expect(tiles).toHaveCount(3, { timeout: 20_000 });
  await expect(photos).toContainText('3 / 15');
  // Not a photo: said at that file; the others stay.
  await chooser.setInputFiles({ name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no photo') });
  await expect(photos.getByText('This is not a photo.')).toBeVisible();
  await photos.getByRole('button', { name: 'Leave it out' }).click();
  await expect(photos.getByText('This is not a photo.')).toHaveCount(0);

  // The last one becomes the cover; Back closes only the big photo.
  const third = await tiles.nth(2).locator('img').getAttribute('src');
  await tiles.nth(2).click();
  await expect(card.getByText('3 / 3')).toBeVisible();
  await card.getByRole('button', { name: 'Make it the cover' }).click();
  await page.goBack();
  await expect(card).toHaveCount(0);
  await heading(page, 'Photos and video');
  await expect(tiles.first().locator('img')).toHaveAttribute('src', third!);
  await tiles.nth(2).click();
  await card.getByRole('button', { name: 'Delete' }).click();
  await card.getByRole('button', { name: 'Delete' }).click();
  await expect(tiles).toHaveCount(2);

  await page.getByRole('region', { name: 'Video', exact: true }).locator('input[type=file]').setInputFiles({ name: 'v.mp4', mimeType: 'video/mp4', buffer: makeVideo(20) });
  await expect(page.getByRole('region', { name: 'Video', exact: true }).locator('video')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('region', { name: 'Papers (PDF)', exact: true }).locator('input[type=file]').setInputFiles({ name: 'Dastavej.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\ntrailer\n%%EOF\n') });
  await expect(page.getByRole('link', { name: 'Open: Dastavej.pdf' })).toBeVisible();
  await next(page);
  await expect(page.getByText('Photos: 2 · Video · PDF: 1')).toBeVisible();
  await page.getByRole('button', { name: 'Send to Aangan' }).click();

  await heading(page, 'Aangan is checking it');
  await page.getByRole('button', { name: 'Photo 1', exact: true }).click();
  await expect.poll(() => card.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(900);
  await card.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('link', { name: 'Open in Google Maps' })).toHaveAttribute('href', /query=21\.\d+,70\.\d+$/);
  const pdf = await page.request.get((await page.getByRole('link', { name: 'Open: Dastavej.pdf' }).getAttribute('href'))!);
  expect([pdf.status(), pdf.headers()['content-type']]).toEqual([200, 'application/pdf']);
  await page.goto('/app/listings');
  await expect(page.getByRole('main').getByRole('listitem').locator('img')).toBeVisible();
});

test('property: from Home and from the Plus sheet; land has one step less; other roles have no such page', async ({ page, browser }) => {
  await customer(page);
  await page.request.post('/api/v1/customer/answers', { headers: { 'Idempotency-Key': crypto.randomUUID() }, data: { kinds: ['SELLER'], city: 'Junagadh', mode: 'BUY' } });
  await page.goto('/app');
  await page.getByRole('group', { name: 'Buy, sell or rent' }).getByRole('button', { name: 'Sell' }).click();
  await page.getByRole('link', { name: /^Add my property/ }).click();
  await heading(page, 'What do you want to sell?');
  if ((page.viewportSize()?.width ?? 1280) < 900) {
    await page.goto('/app');
    await page.getByRole('button', { name: 'Add new' }).click();
    await page.getByRole('dialog').getByRole('link', { name: /Listing/ }).click();
    await heading(page, 'What do you want to sell?');
  }
  // Land has no rooms: one step less.
  await page.getByRole('button', { name: 'Plot', exact: true }).click();
  await expect(page.getByText('Step 2 / 5')).toBeVisible();

  const context = await browser.newContext({ viewport: page.viewportSize() });
  const broker = await context.newPage();
  await loginAs(broker, await seedMember('BROKER', 'ACTIVE'));
  await broker.goto('/app/listings/add');
  await expect(broker).toHaveURL(/\/app\/listings$/);
  await expect(broker.getByText('Coming soon').first()).toBeVisible();
  await context.close();
});
