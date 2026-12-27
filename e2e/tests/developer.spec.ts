import { expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, randomPhone, seedMember } from './panel-helpers';

// Part 7: the developer's panel.
const main = (page: Page) => page.getByRole('main');

// Phase 7.1 (P3 Company)
test('a developer fills in the company; Home and the Directory show it, everybody reads that it is a developer', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  const phone = randomPhone();
  const name = `Sorath Township ${phone.slice(-6)}`;
  await loginAs(page, await seedMember('DEVELOPER', 'ACTIVE', undefined, phone, { name: 'Jayesh Vora' }));
  await expect(page.getByText('Your dashboard is ready')).toHaveCount(0);
  await expect(main(page).getByText('Your company on Aangan')).toBeVisible();
  await main(page).getByRole('link', { name: 'Fill in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'My company' }).filter({ visible: true })).toBeVisible();
  await page.getByLabel('Name of the company').fill(name);
  await page.getByLabel('Working since which year?').fill('1998');
  await page.getByLabel('About the company').fill('Townships and plotting around Junagadh.');
  await page.getByRole('button', { name: 'Save company' }).click();
  await expect(page.getByText('Company saved')).toBeVisible();
  const address = (await page.getByRole('link', { name: 'See the page' }).getAttribute('href')) as string;
  await page.goto('/app');
  await expect(main(page).getByRole('heading', { name })).toBeVisible();
  await expect(main(page).getByRole('link', { name: 'See the page' })).toHaveAttribute('href', address);

  const visitor = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await visitor.goto(address);
  await expect(visitor).toHaveTitle(new RegExp(`^${name}, developer in `));
  await expect(visitor.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(visitor.getByRole('article').getByText('Developer', { exact: true })).toBeVisible();
  const html = await (await visitor.request.get(address)).text();
  for (const secret of [phone, 'example.com', 'Jayesh']) expect(html).not.toContain(secret);
  await visitor.context().close();
  // The team is only for builders.
  await page.goto('/app/team');
  await expect(page).toHaveURL(/\/app$/);
});

// Phase 7.2 (P3 Company: land bank)
test('a developer writes a land down, finds it by its survey number, says how far a paper is, deletes it and takes it back', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  await loginAs(page, await seedMember('DEVELOPER', 'ACTIVE', undefined, randomPhone(), { name: 'Jayesh Vora' }));
  await main(page).getByRole('link', { name: 'Land bank' }).click();
  await expect(main(page).getByText('No land yet')).toBeVisible();
  await expect(main(page).getByText('Only for you', { exact: true })).toBeVisible();
  await main(page).getByRole('link', { name: 'Add land' }).click();
  const save = page.getByRole('button', { name: 'Save land' });
  await expect(save).toBeDisabled();
  await page.getByLabel('Name', { exact: true }).fill('Khamdhrol big land');
  await expect(page.getByText('Write the village or area')).toBeVisible();
  await page.getByLabel('Village or area').fill('Khamdhrol');
  await page.getByLabel('Survey number').fill('123/1, 123/2');
  await page.getByLabel('Size', { exact: true }).fill('12.5');
  const na = page.getByRole('group', { name: 'NA: land may be built on' });
  await na.getByRole('button', { name: 'Received' }).click();
  await page.getByLabel('NA order number').fill('NA/JND/778/26');
  // A day that never was, then the right one: the lines come by themselves.
  await page.getByLabel('Date on the paper').fill('30022026');
  await expect(page.getByLabel('Date on the paper')).toHaveValue('30/02/2026');
  await expect(page.getByText('Write a real day, not after today')).toBeVisible();
  await expect(save).toBeDisabled();
  await page.getByLabel('Date on the paper').fill('15042026');
  await save.click();
  await expect(page.getByText('Land saved')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Khamdhrol big land' })).toBeVisible();
  await expect(main(page).getByText('NA/JND/778/26 · 15/04/2026')).toBeVisible();

  await page.getByRole('button', { name: 'Permit: change' }).click();
  const dialog = page.getByRole('dialog', { name: 'Development permission' });
  await dialog.getByRole('button', { name: 'Applied' }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(main(page).getByRole('listitem').filter({ hasText: 'Development permission' }).getByText('Applied', { exact: true })).toBeVisible();

  // Another developer has the address and gets nothing.
  const address = page.url();
  const other = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await loginAs(other, await seedMember('DEVELOPER', 'ACTIVE', undefined, randomPhone(), { name: 'Other Developer' }));
  await other.goto(address);
  await expect(other.getByText('This land is not here any more')).toBeVisible();
  await expect(other.getByText('Khamdhrol')).toHaveCount(0);
  await other.context().close();

  await page.goto('/app/land');
  await page.getByRole('searchbox', { name: 'Name, place or survey number' }).fill('123/2');
  await expect(main(page).getByText('Khamdhrol big land')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Name, place or survey number' }).fill('999');
  await expect(main(page).getByText('Nothing found')).toBeVisible();
  await page.getByRole('button', { name: 'Show all' }).click();
  await main(page).getByRole('link', { name: 'View: Khamdhrol big land' }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(main(page).getByText('No land yet')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(main(page).getByText('Khamdhrol big land')).toBeVisible();
});

test('Super Admin sees the land bank of a developer on his page; it is not a page of anybody else', async ({ page }) => {
  const email = await seedMember('DEVELOPER', 'ACTIVE', undefined, randomPhone(), { name: 'Land Owner' });
  await loginAs(page, email);
  const land = { name: 'Dolatpara field', place: 'Dolatpara', address: null, surveys: '214', size: 18, unit: 'VIGHA', pin: null, note: null, papers: Object.fromEntries(['NA', 'TP', 'PERMIT', 'RERA'].map((p) => [p, { state: null, no: null, on: null }])) };
  expect((await page.request.post('/api/v1/developer/lands', { data: land, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status()).toBe(200);
  await page.context().clearCookies();
  await loginAsAdmin(page);
  const { items } = (await (await page.request.get(`/api/v1/admin/members?q=${encodeURIComponent(email)}`)).json()) as { items: { id: string }[] };
  await page.goto(`/app/members/${items[0]?.id}`);
  const card = page.getByRole('region', { name: 'Land bank' });
  await card.getByRole('button', { name: 'View: Dolatpara field' }).click();
  await expect(page.getByRole('dialog', { name: 'Dolatpara field' }).getByText('214', { exact: true })).toBeVisible();
  await page.context().clearCookies();
  await loginAs(page, await seedMember('BUILDER', 'ACTIVE'));
  await page.goto('/app/land');
  await expect(page).toHaveURL(/\/app$/);
});
