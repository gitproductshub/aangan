import { Buffer } from 'node:buffer';
import { expect, type Page, test } from '@playwright/test';
import { loginAs, randomPhone, seedMember } from './panel-helpers';

// Phase 5.5 (P4 "Mera Private Data", V3-10): the private diary: contacts, property, notes and reminders, files; nobody but the broker.
const part = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const broker = (name = 'Hiren Joshi') => seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name });
const tab = (page: Page, name: string) => page.getByRole('group', { name: 'Part of the diary' }).getByRole('button', { name, exact: true });
const SECRET = /Zaver|Malaviya|Kalwa|Shanti|quiet/;
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << >>\n%%EOF');

test('a contact with a reminder and a private property; another broker opens the same addresses and sees nothing', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  await loginAs(page, await broker());
  await page.getByRole('main').getByRole('link', { name: /^My diary/ }).click();
  await expect(page.getByText('No note yet')).toBeVisible();
  await expect(part(page, 'Locked for you')).toContainText('No other broker, no customer and no Aangan support can open your diary.');
  await tab(page, 'Contacts').click();
  await expect(page.getByText('No contact yet')).toBeVisible();
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Add contact' }).click();
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dialog.getByLabel('Name', { exact: true }).fill('Zaver Malaviya');
  await dialog.getByLabel('Mobile number').fill('9825011111');
  await dialog.getByRole('button', { name: 'Owner', exact: true }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('main').getByRole('link', { name: /Zaver Malaviya/ }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Contact' })).toBeVisible();
  const contact = page.url();
  await expect(part(page, 'Contact').getByRole('link', { name: 'Call', exact: true })).toHaveAttribute('href', 'tel:+919825011111');

  // A note for tomorrow, then changed.
  await part(page, 'Notes').getByRole('button', { name: 'New note' }).click();
  await dialog.getByRole('textbox', { name: 'Note' }).fill('Sell it quietly');
  await dialog.getByRole('button', { name: 'Yes', exact: true }).click();
  await dialog.getByRole('group', { name: 'Day' }).getByRole('button').nth(1).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(part(page, 'Notes')).toContainText('11:00 AM');

  // His property: whose it is stands there already.
  await part(page, 'Property').getByRole('link', { name: 'Add property' }).click();
  await expect(page.getByText('Zaver Malaviya')).toBeVisible();
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeDisabled();
  await page.getByRole('button', { name: 'Flat', exact: true }).click();
  await page.getByRole('button', { name: '3 BHK' }).click();
  await page.getByLabel('Area', { exact: true }).fill('Kalwa Chowk');
  await page.getByLabel('Full address').fill('B-402, Shanti Flats');
  await page.getByLabel('Price', { exact: true }).fill('4500000');
  await page.getByLabel('Size', { exact: true }).fill('1200');
  await save.click();
  await expect(page.getByRole('heading', { name: '3 BHK Flat, Kalwa Chowk' })).toBeVisible();
  const property = page.url();
  await expect(page.getByText('₹45,00,000').first()).toBeVisible();
  await expect(page.getByText('B-402, Shanti Flats')).toBeVisible();
  const photos = page.locator('input[type=file]');
  await photos.setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: await page.screenshot() }]);
  await expect(page.getByRole('button', { name: 'Delete: Photo 1' })).toBeVisible();
  const photo = (await page.getByRole('main').locator('img').first().getAttribute('src')) ?? '';
  expect(photo).toMatch(/^\/api\/v1\/broker\/diary\/files\//);

  // On its list it is the card that every property has.
  await page.goto('/app/diary/property');
  await expect(page.getByRole('main').getByRole('link', { name: /Kalwa Chowk/ })).toContainText('Only you');

  const other = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await loginAs(other, await broker('Meena Shah'));
  for (const url of [contact, property]) {
    await other.goto(url);
    await expect(other.getByText('This is not in your diary any more')).toBeVisible();
    expect(await other.getByRole('main').innerText()).not.toMatch(SECRET);
  }
  await other.goto('/app/diary');
  await expect(other.getByText('No reminder is open.')).toBeVisible();
  expect((await other.request.get(photo)).status()).toBe(404);
  await other.context().close();
  const visitor = await (await browser.newContext({ baseURL })).newPage();
  expect((await visitor.request.get(photo)).status()).toBe(401);
  await visitor.context().close();

  // Deleted with one question; "Undo" brings it back with its photo.
  await page.goto(property);
  await page.getByRole('button', { name: 'Delete property' }).click();
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('main').getByRole('link', { name: /Kalwa Chowk/ })).toBeVisible();
});

test('contacts from an Excel file: he sees every name first, takes one away, and nobody comes twice; all of it goes out as Excel again', async ({ page }) => {
  await loginAs(page, await broker());
  await page.goto('/app/diary/contacts');
  await page.getByRole('main').getByRole('link', { name: 'Bring from phone or Excel' }).click();
  const csv = 'Name,Mobile\nMeena Joshi,+91 98250 11111\nRaju Patel,9825022222\nWithout Number,\n';
  const choose = page.locator('input[type=file]').last();
  await choose.setInputFiles({ name: 'photo.csv', mimeType: 'text/csv', buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0]) });
  await expect(page.getByRole('alert').filter({ hasText: 'This file cannot be read' })).toBeVisible();
  await choose.setInputFiles({ name: 'people.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.getByText('3 found.')).toBeVisible();
  await page.getByRole('checkbox', { name: /Without Number/ }).click();
  await page.getByRole('button', { name: 'Save 2 contacts' }).click();
  await expect(page.getByText('2 contacts saved')).toBeVisible();
  await page.getByRole('button', { name: 'To my contacts' }).click();
  await expect(page.getByRole('main').getByRole('link', { name: /Raju Patel/ }).first()).toBeVisible();

  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download in Excel' }).click()]);
  expect(file.suggestedFilename()).toMatch(/^aangan-.*\.xlsx$/);
  // His own Excel file is read again: both are there already.
  await page.goto('/app/diary/contacts/import');
  await page.locator('input[type=file]').last().setInputFiles((await file.path()) ?? '');
  await expect(page.getByText('2 found.')).toBeVisible();
  await page.getByRole('button', { name: 'Save 2 contacts' }).click();
  await expect(page.getByText('2 were there already and stay as they are.')).toBeVisible();
});

test('notes: written, done, opened again, deleted; files with their name', async ({ page }) => {
  await loginAs(page, await broker());
  await page.goto('/app/diary');
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'New note' }).click();
  await dialog.getByRole('textbox', { name: 'Note' }).fill('Ask about the stamp duty');
  await dialog.getByRole('button', { name: 'Save' }).click();
  const notes = part(page, 'Notes');
  await notes.getByRole('button', { name: 'Done: Ask about the stamp duty' }).click();
  await expect(page.getByText('No note yet')).toBeVisible();
  await notes.getByRole('button', { name: 'Done', exact: true }).click();
  await notes.getByRole('button', { name: 'Open again: Ask about the stamp duty' }).click();
  await notes.getByRole('button', { name: 'To keep' }).click();
  await notes.getByRole('button', { name: 'Change note: Ask about the stamp duty' }).click();
  await dialog.getByRole('button', { name: 'Delete note' }).click();
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('No note yet')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(notes.getByText('Ask about the stamp duty')).toBeVisible();

  await tab(page, 'Files').click();
  await expect(page.getByText('No file yet')).toBeVisible();
  await page.locator('input[accept="application/pdf"]').setInputFiles({ name: 'Token receipt.pdf', mimeType: 'application/pdf', buffer: PDF });
  const line = page.getByRole('main').getByRole('link', { name: /Token receipt/ });
  await expect(line).toBeVisible();
  expect((await page.request.get((await line.getAttribute('href')) ?? '')).headers()['cache-control']).toBe('private, no-store');
  await page.getByRole('button', { name: 'Change name: Token receipt' }).click();
  await dialog.getByLabel('Name of the file').fill('Token of Zaver');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('main').getByRole('link', { name: /Token of Zaver/ })).toBeVisible();
});
