import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, randomPhone, seedMember } from './panel-helpers';

// Part 6: the builder's panel.
const main = (page: Page) => page.getByRole('main');

// Phase 6.1 (P2 Company, Web Profiles)
test('a builder fills in the company with logo and RERA number; everybody finds it in the Directory', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  const phone = randomPhone();
  const name = `Shanti Homes ${phone.slice(-6)}`;
  await loginAs(page, await seedMember('BUILDER', 'ACTIVE', undefined, phone, { name: 'Hitesh Shah' }));
  await main(page).getByRole('link', { name: /My company/ }).click();
  await expect(main(page).getByText('Not on the website yet. Fill in the name and the year.')).toBeVisible();
  const save = page.getByRole('button', { name: 'Save company' });
  await expect(save).toBeDisabled();
  await page.getByLabel('Name of the company').fill(name);
  await page.getByLabel('Working since which year?').fill('2008');
  await page.getByLabel('About the company').fill('Flats and shops in Junagadh.');
  // Not saved: Back asks first.
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: /^No/ }).click();
  await save.click();
  await expect(page.getByText('Company saved')).toBeVisible();

  // The logo: up, away, and back with "Undo".
  const look = page.getByRole('region', { name: 'This is how people see your company' });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await look.locator('input[type=file]').last().setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByText('Logo saved')).toBeVisible();
  await look.getByRole('button', { name: 'Remove the logo' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(look.locator('img')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(look.locator('img')).toHaveCount(1);
  await look.locator('input[type=file]').first().setInputFiles({ name: 'banner.png', mimeType: 'image/png', buffer: png });
  await expect(look.locator('img')).toHaveCount(2);

  // The number goes to Aangan; without the badge nobody else reads it.
  await main(page).getByRole('button', { name: 'RERA number' }).click();
  const rera = `PR/GJ/JUNAGADH/${phone}`;
  await page.getByRole('dialog').getByLabel('RERA number').fill(rera);
  await page.getByRole('dialog').getByRole('button', { name: /^Send/ }).click();
  await expect(main(page).getByText('Being checked')).toBeVisible();

  const visitor = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  const address = (await page.getByRole('link', { name: 'See the page' }).getAttribute('href')) as string;
  await visitor.goto('/directory');
  await expect(visitor.getByRole('button', { name: 'Builders' })).toHaveAttribute('aria-pressed', 'true');
  await expect(visitor.getByRole('link', { name: /^View profile: / }).first()).toBeVisible();
  await visitor.goto(address);
  await expect(visitor.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(visitor.getByText('Flats and shops in Junagadh.')).toBeVisible();
  const html = await (await visitor.request.get(address)).text();
  for (const secret of [phone, 'example.com', 'Hitesh']) expect(html).not.toContain(secret);
  await visitor.goto(`/builders/${randomUUID()}`);
  await expect(visitor.getByText('This builder is not here now').filter({ visible: true }).first()).toBeVisible();
  await visitor.context().close();
});

test('the company page is only for a builder', async ({ page }) => {
  await loginAs(page, await seedMember('BROKER', 'ACTIVE'));
  await page.goto('/app/company');
  await expect(page).toHaveURL(/\/app$/);
});

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');

// Phase 6.2 (P2 Project)
test('a builder adds a project step by step; Super Admin approves it; a change is checked again', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  test.setTimeout(60_000);
  page.setDefaultTimeout(8000);
  const phone = randomPhone();
  const name = `Shanti Heights ${phone.slice(-6)}`;
  const builder = await seedMember('BUILDER', 'ACTIVE', undefined, phone, { name: 'Hitesh Shah' });
  await loginAs(page, builder);
  await main(page).getByRole('link', { name: /My projects/ }).click();
  await main(page).getByRole('link', { name: 'Add project' }).click();
  // Step 1: nothing is made before its needed answers are there.
  const next = page.getByRole('button', { name: 'Next', exact: true });
  await expect(next).toBeDisabled();
  await page.getByLabel('Name of the project').fill(name);
  await main(page).getByRole('button', { name: 'Flats' }).click();
  await main(page).getByRole('button', { name: 'Shops' }).click();
  await main(page).getByRole('button', { name: 'Ready', exact: true }).click();
  await next.click();
  await expect(page).toHaveURL(/\/app\/projects\/[0-9a-f-]+\/edit/);
  await main(page).getByRole('button', { name: 'Junagadh', exact: true }).click();
  await page.getByLabel(/^Area/).first().fill('Zanzarda Road');
  await page.getByLabel('Address').fill('Near the ring road circle');
  await next.click();
  await main(page).getByRole('button', { name: 'Garden' }).click();
  await next.click();
  const files = page.locator('input[type=file]');
  await files.first().setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PNG });
  await expect(main(page).getByRole('button', { name: 'Photo 1' })).toBeVisible();
  await page.locator('input[type=file][accept*=pdf]').setInputFiles({ name: 'Shanti brochure.pdf', mimeType: 'application/pdf', buffer: PDF });
  await expect(main(page).getByText('Shanti brochure.pdf')).toBeVisible();
  await next.click();
  // The company comes first: Aangan asks for it here, not with an error later.
  const back = page.url();
  await main(page).getByRole('link', { name: /Name of your company first/ }).click();
  await page.getByLabel('Name of the company').fill(`Shanti Homes ${phone.slice(-6)}`);
  await page.getByLabel('Working since which year?').fill('2008');
  await page.getByRole('button', { name: 'Save company' }).click();
  await expect(page.getByText('Company saved')).toBeVisible();
  await page.goto(back);
  await main(page).getByRole('button', { name: 'Send to Aangan', exact: true }).click();
  await expect(main(page).getByText('Aangan is checking it')).toBeVisible();

  const admin = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await loginAsAdmin(admin);
  await admin.goto('/app/projects?show=WAITING');
  await admin.getByRole('link', { name: new RegExp(name) }).click();
  await expect(main(admin).getByText('No checked number')).toBeVisible();
  await expect(main(admin).getByText('Near the ring road circle')).toBeVisible();
  await main(admin).getByRole('button', { name: 'Approve' }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await expect(admin.getByText('Project is Live')).toBeVisible();
  await admin.context().close();

  await page.reload();
  await expect(main(page).getByText('Your project is Live')).toBeVisible();
  await main(page).getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit' }).click();
  await expect(page).toHaveURL(/\/edit/);
  await page.goto('/app/projects');
  await expect(main(page).getByRole('link', { name: new RegExp(name) })).toBeVisible();
  await main(page).getByRole('link', { name: new RegExp(name) }).click();
  await main(page).getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(main(page).getByText('No project yet')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(main(page).getByRole('link', { name: new RegExp(name) })).toBeVisible();
});

test('units: a whole tower at once, booked, sold, free again, payment plan; everybody sees the project with its prices, never which one is free @pr', async ({ page, browser, baseURL }) => {
  test.slow();
  const tail = String(Date.now()).slice(-6);
  await loginAs(page, await seedMember('BUILDER', 'ACTIVE'));
  const post = (path: string, data: object) => page.request.post(`/api/v1/${path}`, { data, headers: { 'Idempotency-Key': randomUUID() } });
  const company = `Shanti Homes ${tail}`;
  expect((await post('builder/company', { name: company, since: 2008, about: null, address: null })).ok()).toBe(true);
  const name = `Heights ${tail}`;
  const { id } = (await (await post('builder/projects', { name, kinds: ['FLAT'], stage: 'READY', readyBy: null })).json()) as { id: string };

  // The Plus: units, for which project.
  await page.goto('/app/projects?for=units');
  await expect(main(page).getByRole('heading', { name: 'For which project?' })).toBeVisible();
  await main(page).getByRole('link', { name: new RegExp(name) }).click();
  await expect(main(page).getByText('No units yet').first()).toBeVisible();
  await main(page).getByRole('link', { name: 'Add units' }).click();
  await main(page).getByRole('button', { name: '2 BHK' }).click();
  await page.getByLabel('Block or tower').fill('A');
  await page.getByLabel('On each floor').fill('2');
  await page.getByLabel('Last floor no.').fill('3');
  await expect(main(page).getByText('A-101 to A-302: 6 units')).toBeVisible();
  await page.getByLabel('Size (sq ft)').fill('950');
  await page.getByLabel('Price of each one').fill('3850000');
  await main(page).getByRole('button', { name: 'Add 6 units' }).click();
  await expect(page.getByText('6 units added')).toBeVisible();

  const open = (unit: string) => main(page).getByRole('button', { name: `View: ${unit}` }).click();
  const card = page.getByRole('dialog');
  await open('A-101');
  await card.getByRole('button', { name: 'Book', exact: true }).click();
  await card.getByRole('button', { name: 'Yes, booked' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'A-101' })).toContainText('booked');
  await main(page).getByRole('button', { name: /^Booked/ }).first().click();
  await expect(main(page).getByText('A-102')).toHaveCount(0);
  await open('A-101');
  await card.getByRole('button', { name: 'Free again' }).click();
  await card.getByRole('button', { name: 'Yes, free' }).click();
  await expect(main(page).getByText('Nothing here')).toBeVisible();
  await main(page).getByRole('button', { name: /^All/ }).click();

  // One price for all of the kind; one deleted and back again.
  await open('A-102');
  await card.getByRole('button', { name: 'Change' }).click();
  await card.getByLabel('Price', { exact: true }).fill('4000000');
  await card.getByRole('checkbox').click();
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(main(page).getByText('₹40 L')).toHaveCount(7); // the project and its six units
  await open('A-302');
  await card.getByRole('button', { name: 'Delete' }).click();
  await card.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(main(page).getByText('A-302')).toBeVisible();

  await main(page).getByRole('button', { name: 'Write payment plan' }).click();
  await card.getByLabel('When').fill('Booking');
  await card.getByLabel('Percent').fill('30');
  await expect(card.getByRole('button', { name: 'Save' })).toBeDisabled();
  await card.getByRole('button', { name: 'One more step' }).click();
  await card.getByLabel('When').last().fill('Keys');
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved')).toBeVisible();

  // Not up yet: nobody finds it. Then everybody does.
  const visitor = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await visitor.goto(`/projects/${id}`);
  await expect(visitor.getByText('This project is not here any more').last()).toBeVisible();
  expect((await post(`builder/projects/${id}/save`, { areaText: 'Zanzarda Road', address: 'Near the ring road circle', step: 'check' })).ok()).toBe(true);
  expect((await post(`builder/projects/${id}/send`, {})).ok()).toBe(true);
  const admin = await (await browser.newContext({ baseURL })).newPage();
  await loginAsAdmin(admin);
  expect((await admin.request.post(`/api/v1/admin/projects/${id}/approve`, { data: {}, headers: { 'Idempotency-Key': randomUUID() } })).ok()).toBe(true);
  await admin.context().close();
  await visitor.reload();
  await expect(visitor.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(visitor.getByText('6 of 6 free')).toBeVisible();
  await expect(visitor.getByText('Keys')).toBeVisible();
  await expect(visitor.getByText('Aangan is not responsible').first()).toBeVisible();
  expect(await visitor.content()).not.toContain('A-101');
  await visitor.getByRole('link', { name: 'See the company' }).click();
  await expect(visitor.getByRole('heading', { level: 1, name: company })).toBeVisible();
  await expect(visitor.getByRole('link', { name: new RegExp(name) })).toContainText('From ₹40 L');
  await visitor.context().close();
});

test('projects are only for a builder and Super Admin', async ({ page }) => {
  await loginAs(page, await seedMember('BROKER', 'ACTIVE'));
  await page.goto(`/app/projects/${randomUUID()}/edit`);
  await expect(page).toHaveURL(/\/app$/);
});
