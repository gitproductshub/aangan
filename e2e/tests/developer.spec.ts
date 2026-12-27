import { expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, randomPhone, seedListing, seedMember } from './panel-helpers';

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

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// Phase 7.3 (P3 Project)
test('a developer adds a township with its master plan; it goes up; the RERA number comes later without a new check; an enquiry reaches only him', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  test.slow();
  const phone = randomPhone();
  const name = `Gir Greens ${phone.slice(-6)}`;
  await loginAs(page, await seedMember('DEVELOPER', 'ACTIVE', undefined, phone, { name: 'Jayesh Vora' }));
  const ask = async (who: Page, path: string, data: object) => {
    const res = await who.request.post(`/api/v1/${path}`, { data, headers: { 'Idempotency-Key': crypto.randomUUID() } });
    expect(res.ok(), `${path} ${await res.text()}`).toBe(true);
  };
  await ask(page, 'builder/company', { name: `Sorath Township ${phone.slice(-6)}`, since: 1998, about: null, address: null });
  await page.reload();
  await main(page).getByRole('link', { name: 'My projects' }).click();
  await expect(main(page).getByText('No project yet')).toBeVisible();
  await main(page).getByRole('link', { name: 'Add project' }).click();
  const next = page.getByRole('button', { name: 'Next', exact: true });
  await page.getByLabel('Name of the project').fill(name);
  // Only plots: nothing more to ask. A township can hold everything.
  await main(page).getByRole('button', { name: /^Plotting/ }).click();
  await expect(main(page).getByRole('button', { name: 'Flats', exact: true })).toHaveCount(0);
  await main(page).getByRole('button', { name: /^Township/ }).click();
  await main(page).getByRole('button', { name: 'Bungalows', exact: true }).click();
  await main(page).getByRole('button', { name: 'Ready', exact: true }).click();
  await next.click();
  await expect(page).toHaveURL(/\/app\/projects\/[0-9a-f-]+\/edit/);
  await main(page).getByRole('button', { name: 'Junagadh', exact: true }).click();
  await page.getByLabel(/^Area/).first().fill('Khamdhrol Road');
  await next.click();
  await next.click();
  await page.getByRole('region', { name: 'Master plan' }).locator('input[type=file][multiple]').setInputFiles({ name: 'master.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByRole('region', { name: 'Master plan' }).getByRole('button', { name: 'Photo 1' })).toBeVisible();
  await next.click();
  await main(page).getByRole('button', { name: 'Send to Aangan', exact: true }).click();
  await expect(main(page).getByText('Aangan is checking it')).toBeVisible();

  const admin = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await loginAsAdmin(admin);
  await admin.goto('/app/projects?show=WAITING');
  await admin.getByRole('link', { name: new RegExp(name) }).click();
  await expect(main(admin).getByText('Developer', { exact: true }).first()).toBeVisible();
  await main(admin).getByRole('button', { name: 'Approve' }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await expect(admin.getByText('Project is Live')).toBeVisible();
  await admin.context().close();

  // The number came later: it goes in, and the project stays Live.
  await page.reload();
  await main(page).getByRole('button', { name: 'Write RERA number' }).click();
  const card = page.getByRole('dialog');
  await expect(card.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
  await card.getByLabel('RERA number').fill('PR/GJ/JUNAGADH/RAA00071');
  await card.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(main(page).getByText('PR/GJ/JUNAGADH/RAA00071')).toBeVisible();
  await expect(main(page).getByText('Your project is Live')).toBeVisible();

  const id = page.url().split('/').pop() as string;
  const buyer = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await buyer.goto(`/projects/${id}`);
  await expect(buyer.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(buyer.getByText('PR/GJ/JUNAGADH/RAA00071').filter({ visible: true }).first()).toBeVisible();
  await expect(buyer.getByText('Master plan').filter({ visible: true }).first()).toBeVisible();
  await loginAs(buyer, await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Bhavesh Solanki' }));
  await ask(buyer, 'customer/answers', { kinds: ['BUYER'], city: 'Junagadh', mode: 'BUY' });
  await buyer.goto(`/projects/${id}`);
  await main(buyer).getByRole('link', { name: 'Call', exact: true }).first().click();
  await buyer.waitForURL('**/app/find/projects/*');
  const show = buyer.getByRole('button', { name: 'Show the number' });
  await expect(show).toBeEnabled({ timeout: 20_000 });
  await show.click();
  await expect(main(buyer).getByText('You talk to Jayesh Vora')).toBeVisible();
  await buyer.context().close();
  await page.goto('/app/enquiries');
  await main(page).getByRole('link', { name: /Bhavesh Solanki/ }).first().click();
  await expect(main(page).getByRole('link', { name: 'Call', exact: true })).toHaveAttribute('href', /^tel:\+91/);
  await expect(main(page).getByRole('button', { name: 'Give', exact: true })).toHaveCount(0);
});

// Phase 7.4 (P3 "Plot-wise availability map").
test('plots: a row at once, the map, booked with a tap, the number, size and status of each for everybody; Township and plotting on the website', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  test.slow();
  const phone = randomPhone();
  const tail = phone.slice(-6);
  const name = `Kesar Plots ${tail}`;
  await loginAs(page, await seedMember('DEVELOPER', 'ACTIVE', undefined, phone, { name: 'Jayesh Vora' }));
  const ask = async (who: Page, path: string, data: object) => {
    const res = await who.request.post(`/api/v1/${path}`, { data, headers: { 'Idempotency-Key': crypto.randomUUID() } });
    expect(res.ok(), `${path} ${await res.text()}`).toBe(true);
    return res.status() === 204 ? null : await res.json();
  };
  await ask(page, 'builder/company', { name: `Kesar Land ${tail}`, since: 1998, about: null, address: null });
  const { id } = await ask(page, 'builder/projects', { name, type: 'PLOTTING', kinds: ['PLOT'], stage: 'READY', readyBy: null });
  await ask(page, `builder/projects/${id}/save`, { areaText: 'Khamdhrol Road', address: 'Beside the water tank', step: 'check' });
  await page.goto(`/app/projects/${id}/units`);
  await expect(main(page).getByText('No plots yet').first()).toBeVisible();
  await main(page).getByRole('link', { name: 'Add plots' }).first().click();
  await page.getByLabel('Row or block').fill('A');
  await page.getByLabel('Last number').fill('12');
  await expect(main(page).getByText('A-1 to A-12: 12 plots')).toBeVisible();
  // Typed in square yards, as land is said here.
  await page.getByLabel('Size (sq yard)').fill('200');
  await main(page).getByRole('button', { name: 'Add 12 plots' }).click();
  const map = page.getByRole('region', { name: 'Plot map' });
  await expect(map.getByRole('button', { name: 'Plot A-12, 200 sq yd, Free' })).toBeVisible();
  await map.getByRole('button', { name: 'Plot A-3, 200 sq yd, Free' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Book', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Yes/ }).click();
  await expect(map.getByRole('button', { name: 'Plot A-3, 200 sq yd, Booked' })).toBeVisible();
  await map.getByRole('button', { name: /^Booked/ }).click();
  await main(page).getByRole('button', { name: 'List', exact: true }).click();
  await expect(main(page).getByText('A-3', { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await ask(page, `builder/projects/${id}/send`, {});

  const admin = await (await browser.newContext({ baseURL })).newPage();
  await loginAsAdmin(admin);
  await ask(admin, `admin/projects/${id}/approve`, {});
  await admin.context().close();
  const guest = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await guest.goto(`/projects/${id}`);
  const open = guest.getByRole('region', { name: 'Row A' });
  await expect(open.getByRole('img', { name: 'Plot A-3, 200 sq yd, Booked' })).toBeVisible();
  await expect(open.getByRole('button')).toHaveCount(0);
  await guest.goto('/properties?for=SELL');
  // The strip moves on by itself on a phone: with the keyboard it waits.
  const more = guest.getByRole('button', { name: 'Township / plotting', exact: true }).first();
  await more.focus();
  await more.press('Enter');
  await expect(guest).toHaveURL(/\/projects$/);
  await expect(guest.getByRole('heading', { level: 1, name: 'Township and plotting' })).toBeVisible();
  await guest.getByRole('button', { name: 'Plotting', exact: true }).click();
  await expect(guest).toHaveURL(/type=PLOTTING/);
  await expect(main(guest).getByRole('link', { name: /./ }).first()).toBeVisible();
  await guest.context().close();
});

// Phase 7.5 (P3 "Project progress update", "Project financial overview").
test('how far the work is, for everybody; the money of the project: planned, paid, came in, changed, deleted with Undo, only for him', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  test.slow();
  const phone = randomPhone();
  const tail = phone.slice(-6);
  await loginAs(page, await seedMember('DEVELOPER', 'ACTIVE', undefined, phone, { name: 'Jayesh Vora' }));
  const ask = async (who: Page, path: string, data: object) => {
    const res = await who.request.post(`/api/v1/${path}`, { data, headers: { 'Idempotency-Key': crypto.randomUUID() } });
    expect(res.ok(), `${path} ${await res.text()}`).toBe(true);
    return res.status() === 204 ? null : await res.json();
  };
  await ask(page, 'builder/company', { name: `Gir Land ${tail}`, since: 1998, about: null, address: null });
  const { id } = await ask(page, 'builder/projects', { name: `Gir Greens ${tail}`, type: 'PLOTTING', kinds: ['PLOT'], stage: 'READY', readyBy: null });
  await ask(page, `builder/projects/${id}/save`, { areaText: 'Khamdhrol Road', step: 'check' });
  await page.goto(`/app/projects/${id}`);
  await main(page).getByRole('button', { name: 'Update the work' }).click();
  const card = page.getByRole('dialog');
  await card.getByLabel('How much is done, in %').fill('140');
  await expect(card.getByRole('button', { name: 'Save' })).toBeDisabled();
  await card.getByLabel('How much is done, in %').fill('45');
  await card.getByRole('group', { name: 'Roads' }).getByRole('button', { name: 'Done' }).click();
  await card.getByRole('group', { name: 'Water line' }).getByRole('button', { name: 'Going on' }).click();
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Work updated')).toBeVisible();
  await expect(main(page).getByText('45%').first()).toBeVisible();

  await main(page).getByRole('link', { name: /Money of the project/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Money of the project' })).toBeVisible();
  await expect(main(page).getByText('Only for you', { exact: true })).toBeVisible();
  await expect(main(page).getByText(/Aangan is not responsible/)).toBeVisible();
  await main(page).getByRole('button', { name: 'Write planned cost' }).click();
  await card.getByLabel('Planned cost').fill('20000000');
  await expect(card.getByText('₹2 Cr')).toBeVisible();
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Planned cost saved')).toBeVisible();
  await main(page).getByRole('button', { name: 'Add entry' }).click();
  await card.getByRole('button', { name: 'Land', exact: true }).click();
  await card.getByLabel('Amount').fill('5000000');
  await card.getByLabel('Note').fill('Sale deed');
  // Typed and not saved: Back asks first.
  await page.goBack();
  await page.getByRole('button', { name: 'No, continue' }).click();
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Entry saved')).toBeVisible();
  await expect(main(page).getByText('of ₹2 Cr planned')).toBeVisible();
  await expect(main(page).getByText('₹1.5 Cr left of the plan')).toBeVisible();
  await main(page).getByRole('button', { name: 'View: Land' }).click();
  await card.getByRole('button', { name: 'Delete' }).click();
  await card.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(main(page).getByRole('button', { name: 'View: Land' })).toBeVisible();
  await ask(page, `builder/projects/${id}/send`, {});

  const admin = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await loginAsAdmin(admin);
  await ask(admin, `admin/projects/${id}/approve`, {});
  await admin.goto(`/app/projects/${id}`);
  await main(admin).getByRole('link', { name: /Money of the project/ }).click();
  await expect(main(admin).getByText('of ₹2 Cr planned')).toBeVisible();
  await expect(main(admin).getByRole('button', { name: 'Add entry' })).toHaveCount(0);
  await admin.context().close();
  const guest = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await guest.goto(`/projects/${id}`);
  await expect(guest.getByRole('heading', { name: 'How far the work is' })).toBeVisible();
  await expect(guest.getByText('45%', { exact: true })).toBeVisible();
  await expect(guest.getByText('Roads', { exact: true })).toBeVisible();
  await expect(guest.getByText(/planned|Sale deed/)).toHaveCount(0);
  await guest.context().close();
});

// Phase 7.6 (P3 "Document locker 7/12, NA order, TP nakso only admin-verified").
test('papers of a project: into the locker, somebody asks, the developer says yes, Aangan opens; closed again at once', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  test.slow();
  const phone = randomPhone();
  const tail = phone.slice(-6);
  await loginAs(page, await seedMember('DEVELOPER', 'ACTIVE', undefined, phone, { name: 'Jayesh Vora' }));
  const ask = async (who: Page, path: string, data: object = {}) => {
    const res = await who.request.post(`/api/v1/${path}`, { data, headers: { 'Idempotency-Key': crypto.randomUUID() } });
    expect(res.ok(), `${path} ${await res.text()}`).toBe(true);
    return res.status() === 204 ? null : await res.json();
  };
  const other = async () => (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await ask(page, 'builder/company', { name: `Gir Land ${tail}`, since: 1998, about: null, address: null });
  const { id } = await ask(page, 'builder/projects', { name: `Gir Greens ${tail}`, type: 'PLOTTING', kinds: ['PLOT'], stage: 'READY', readyBy: null });
  await ask(page, `builder/projects/${id}/save`, { areaText: 'Khamdhrol Road', step: 'check' });
  await ask(page, `builder/projects/${id}/send`);
  const admin = await other();
  await loginAsAdmin(admin);
  await ask(admin, `admin/projects/${id}/approve`);

  await page.goto(`/app/projects/${id}`);
  await main(page).getByRole('link', { name: /Papers of the project/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Papers of the project' })).toBeVisible();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), main(page).getByRole('group', { name: '7/12' }).getByRole('button', { name: 'PDF' }).click()]);
  await chooser.setFiles({ name: 'survey.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << >>\n%%EOF') });
  await expect(page.getByText('Paper is in the locker')).toBeVisible();
  // Deleted by mistake: Undo.
  await main(page).getByRole('button', { name: 'Delete: 7/12' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(main(page).getByRole('button', { name: /^Open: 7\/12, PDF/ })).toBeVisible();

  // The website says only that it is there; the way to it goes through the login.
  const buyer = await other();
  await buyer.goto(`/projects/${id}`);
  await expect(buyer.getByRole('heading', { name: 'Land papers' })).toBeVisible();
  await expect(buyer.getByText('7/12', { exact: true })).toBeVisible();
  await loginAs(buyer, await seedMember('CUSTOMER', 'ACTIVE', undefined, undefined, { name: `Kiran ${tail}` }));
  await buyer.goto(`/projects/${id}`);
  await buyer.getByRole('link', { name: 'Ask to see the papers' }).click();
  await main(buyer).getByRole('button', { name: 'Ask to see the papers' }).click();
  await expect(main(buyer).getByText('Waits for the company')).toBeVisible();
  await expect(main(buyer).getByRole('button', { name: /^Open: / })).toHaveCount(0);

  await page.reload();
  const openDoor = (who: Page) => main(who).getByRole('button', { name: new RegExp(`Kiran ${tail}`) }).first().click();
  await openDoor(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Yes, may see' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Yes, may see' }).click();
  await expect(page.getByText('Aangan checks now')).toBeVisible();

  await admin.goto('/app/settings/locker');
  await openDoor(admin);
  await expect(admin.getByRole('dialog').getByText(`Gir Greens ${tail}`)).toBeVisible();
  await admin.getByRole('dialog').getByRole('button', { name: 'Checked, open' }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Checked, open' }).click();
  await expect(admin.getByText('Papers are open')).toBeVisible();

  await buyer.reload();
  await expect(main(buyer).getByText('Open for you')).toBeVisible();
  const [tab, sheet] = await Promise.all([buyer.waitForEvent('popup'), buyer.context().waitForEvent('response', (res) => res.url().includes('/locker/open/')), main(buyer).getByRole('button', { name: /^Open: 7\/12, PDF/ }).click()]);
  expect(sheet.status()).toBe(200);
  await tab.close();
  await buyer.goto('/app/enquiries');
  await main(buyer).getByRole('link', { name: /Papers I asked for \(1\)/ }).click();
  await expect(main(buyer).getByText(`Gir Greens ${tail}`).first()).toBeVisible();

  await page.reload();
  await main(page).getByRole('button', { name: 'Who looked' }).click();
  await expect(main(page).getByText(new RegExp(`Kiran ${tail}`)).first()).toBeVisible();
  await main(page).getByRole('button', { name: 'Who wants to see them' }).click();
  await openDoor(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Close again' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close again' }).click();
  await expect(page.getByText('Closed again')).toBeVisible();
  await buyer.goto(`/app/locker/${id}`);
  await expect(main(buyer).getByText('Closed', { exact: true })).toBeVisible();
  await expect(main(buyer).getByRole('button', { name: /^Open: / })).toHaveCount(0);
  await expect(main(buyer).getByRole('button', { name: 'Ask again' })).toBeVisible();
  await Promise.all([admin.context().close(), buyer.context().close()]);
});

// Phase 7.7 (P3 "Investor inquiry, project summary PDF for investor", "partnership inquiry with land owner"; V4-7).
test('an investor and an owner of land ask the developer; the summary of the project has only what is ticked', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  test.slow();
  const phone = randomPhone();
  const tail = phone.slice(-6);
  await loginAs(page, await seedMember('DEVELOPER', 'ACTIVE', undefined, phone, { name: 'Jayesh Vora' }));
  const ask = async (who: Page, path: string, data: object = {}) => {
    const res = await who.request.post(`/api/v1/${path}`, { data, headers: { 'Idempotency-Key': crypto.randomUUID() } });
    expect(res.ok(), `${path} ${await res.text()}`).toBe(true);
    return res.status() === 204 ? null : await res.json();
  };
  const other = async () => (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await ask(page, 'builder/company', { name: `Gir Land ${tail}`, since: 1998, about: null, address: null });
  const none = { state: null, no: null, on: null };
  await ask(page, 'developer/lands', { name: `Canal land ${tail}`, place: 'Khamdhrol', address: null, surveys: `77/${tail}`, size: 12, unit: 'VIGHA', pin: null, note: null, papers: { NA: none, TP: none, PERMIT: none, RERA: none } });
  const { id } = await ask(page, 'builder/projects', { name: `Gir Greens ${tail}`, type: 'PLOTTING', kinds: ['PLOT'], stage: 'READY', readyBy: null });
  // Not checked by Aangan yet: no summary.
  await page.goto(`/app/projects/${id}/summary`);
  await expect(main(page).getByText('First the project has to be Live')).toBeVisible();
  await ask(page, `builder/projects/${id}/save`, { areaText: 'Khamdhrol Road', step: 'check' });
  await ask(page, `builder/projects/${id}/send`);
  const admin = await other();
  await loginAsAdmin(admin);
  await ask(admin, `admin/projects/${id}/approve`);

  const buyer = await other();
  const buyerPhone = randomPhone();
  await loginAs(buyer, await seedMember('CUSTOMER', 'ACTIVE', undefined, buyerPhone, { name: `Kiran ${tail}` }));
  await buyer.goto(`/projects/${id}`);
  await expect(buyer.getByText('Aangan is not responsible for any money.', { exact: false }).first()).toBeVisible();
  await buyer.getByRole('link', { name: 'I want to invest' }).click();
  await expect(buyer.getByRole('heading', { level: 1, name: 'I want to invest' })).toBeVisible();
  await main(buyer).getByLabel(/About how much/).fill('2500000');
  await main(buyer).getByLabel(/Your words/).fill('How does it work?');
  await main(buyer).getByRole('button', { name: 'Send', exact: true }).click();
  await expect(main(buyer).getByText('The developer sees it now and calls you.')).toBeVisible();
  // Land: from the page of the company.
  await main(buyer).getByRole('link', { name: 'See the project' }).click();
  await buyer.getByRole('link', { name: 'See the company' }).first().click();
  await buyer.getByRole('link', { name: 'I have land' }).click();
  await expect(main(buyer).getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  await main(buyer).getByLabel('Where is your land?').fill('Dolatpara');
  await main(buyer).getByLabel('Size').fill('4');
  await main(buyer).getByRole('button', { name: 'Send', exact: true }).click();
  await expect(main(buyer).getByText('4 Vigha, Dolatpara')).toBeVisible();
  await buyer.goto('/app/enquiries');
  await main(buyer).getByRole('link', { name: /What I asked developers \(2\)/ }).click();
  await expect(main(buyer).getByText(`Gir Greens ${tail}`).filter({ visible: true }).first()).toBeVisible();

  // The developer: each kind of people in its own tab, name and number, how far it is.
  await page.goto('/app/enquiries');
  await main(page).getByRole('link', { name: 'Investors 1' }).click();
  await main(page).getByRole('link', { name: new RegExp(`Kiran ${tail}`) }).first().click();
  await expect(main(page).getByText('How does it work?')).toBeVisible();
  await expect(main(page).getByRole('link', { name: 'Call' })).toHaveAttribute('href', new RegExp(buyerPhone.slice(-10)));
  await main(page).getByRole('button', { name: 'Contacted' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.goBack();
  await main(page).getByRole('link', { name: 'Land owners 1' }).click();
  await expect(main(page).getByText(/4 vigha, Dolatpara/i).filter({ visible: true }).first()).toBeVisible();

  // The summary: the land and the number go in only when ticked.
  await page.goto(`/app/projects/${id}`);
  await main(page).getByRole('link', { name: /Project summary \(PDF\)/ }).click();
  const sheet = main(page).getByRole('article');
  await expect(sheet.getByRole('heading', { name: `Gir Greens ${tail}` })).toBeVisible();
  await expect(sheet.getByText(/Aangan is not responsible for any money, profit or loss/)).toBeVisible();
  await expect(sheet.getByText(`77/${tail}`)).toHaveCount(0);
  await main(page).getByRole('button', { name: 'Land', exact: true }).click();
  await expect(sheet.getByText(`77/${tail}`)).toBeVisible();
  await main(page).getByRole('button', { name: 'Your words' }).click();
  await main(page).getByLabel('To the investor').fill('The road is ready');
  await expect(sheet.getByText('The road is ready')).toBeVisible();
  await page.evaluate(() => { window.print = () => document.body.setAttribute('data-printed', '1'); });
  await main(page).getByRole('button', { name: 'Print or save as PDF' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-printed', '1');
  // On paper: only the sheet.
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('body > div > article').getByText('The road is ready')).toBeVisible();
  await expect(page.getByRole('main')).toBeHidden();
  await Promise.all([admin.context().close(), buyer.context().close()]);
});

// Phase 7.8 (P3 "Jameen kharidne aur bechne ke liye listing", V4-6)
test('a developer sells land, finds land, says what he looks for; everybody who asked him stands in one place', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  test.slow();
  const phone = randomPhone();
  const tail = phone.slice(-6);
  const email = await seedMember('DEVELOPER', 'ACTIVE', undefined, phone, { name: `Jayesh ${tail}` });
  const ownerPhone = randomPhone();
  const owner = await seedMember('CUSTOMER', 'ACTIVE', undefined, ownerPhone, { name: `Ramesh ${tail}` });
  const PLOT = '01992000-0000-7000-8000-000000000104';
  await seedListing(owner, { status: 'LIVE', typeId: PLOT, bhk: null, area: `Canal Road ${tail}`, price: 9_100_000 });
  await seedListing(owner, { status: 'LIVE', area: `Canal Road ${tail}` });
  const own = await seedListing(email, { status: 'LIVE', typeId: PLOT, bhk: null, area: `Vadal Road ${tail}`, price: 8_200_000 });
  await loginAs(page, email);

  // Selling: from Home, only land, never on rent.
  await page.goto('/app');
  await main(page).getByRole('link', { name: /Land for sale/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Land for sale' })).toBeVisible();
  await expect(main(page).getByText(`Vadal Road ${tail}`).first()).toBeVisible();
  await main(page).getByRole('link', { name: 'Add land for sale' }).click();
  await expect(main(page).getByRole('button', { name: 'Give on rent' })).toHaveCount(0);
  await expect(main(page).getByRole('button', { name: 'Flat', exact: true })).toHaveCount(0);
  await main(page).getByRole('button', { name: 'Farm', exact: true }).click();
  await expect(main(page).getByText('Step 2 / 6')).toBeVisible();

  // Buying: the plot of the owner is there, his flat is not.
  await page.goto('/app/find');
  await expect(page.getByRole('heading', { level: 1, name: 'Buy land' })).toBeVisible();
  await main(page).getByPlaceholder('Area or road').fill(`Canal Road ${tail}`);
  await expect(main(page).getByText('Found: 1', { exact: true })).toBeVisible();
  await main(page).getByRole('link', { name: /Plot/ }).first().click();
  const card = main(page).getByRole('region', { name: 'Contact the owner' });
  await card.getByRole('button', { name: 'Send enquiry' }).click();
  const show = page.getByRole('button', { name: 'Show the number' });
  await expect(show).toBeEnabled({ timeout: 20_000 });
  await show.click();
  await expect(card.getByRole('link', { name: 'Call' })).toHaveAttribute('href', `tel:+91${ownerPhone}`);

  // What he looks for.
  await page.goto('/app/requirements/add');
  await expect(main(page).getByText('Bedrooms (BHK)')).toHaveCount(0);
  await main(page).getByRole('button', { name: 'Plot', exact: true }).click();
  await main(page).getByLabel('Up to').fill('9500000');
  await main(page).getByRole('button', { name: 'Save requirement' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Land I look for' })).toBeVisible();
  await expect(main(page).getByRole('link', { name: 'Change' })).toBeVisible();

  // Somebody wants his land: it stands in his own enquiries, with name and number.
  const buyer = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  const buyerPhone = randomPhone();
  await loginAs(buyer, await seedMember('CUSTOMER', 'ACTIVE', undefined, buyerPhone, { name: `Kiran ${tail}` }));
  await buyer.goto(`/app/find/${own}`);
  await expect(main(buyer).getByText('Developer', { exact: true }).first()).toBeVisible();
  await main(buyer).getByRole('button', { name: 'Send enquiry' }).click();
  await expect(buyer.getByRole('button', { name: 'Show the number' })).toBeEnabled({ timeout: 20_000 });
  await buyer.getByRole('button', { name: 'Show the number' }).click();
  await expect(main(buyer).getByText(`Jayesh ${tail}`)).toBeVisible();
  await page.goto('/app/enquiries');
  await main(page).getByRole('link', { name: /^For my land 1$/ }).click();
  await main(page).getByRole('link', { name: new RegExp(`Kiran ${tail}`) }).first().click();
  await expect(page).toHaveURL(/\/app\/enquiries\/land\//);
  await expect(main(page).getByRole('link', { name: 'Call' })).toHaveAttribute('href', new RegExp(buyerPhone.slice(-10)));
  await main(page).getByRole('button', { name: 'Contacted' }).click();
  await expect(main(page).getByRole('button', { name: 'Contacted' })).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/app/enquiries?of=asked');
  await expect(main(page).getByText(new RegExp(`Canal Road ${tail}`)).filter({ visible: true }).first()).toBeVisible();

  // "Mere samjhaute" (V4-6): the four lists are there; nothing can be sent to him yet.
  await page.goto('/app/agreements');
  for (const tab of ['Sent', 'Active', 'Old', 'For you']) await main(page).getByRole('button', { name: tab, exact: true }).click();
  await expect(main(page).getByText('Nothing waits for you')).toBeVisible();
});

// Phase 7.9 (P3 "Reports", "Plan aur billing", owner rule: dashboard at the end of the Part): real numbers of his own.
test('dashboard and reports of a developer: who waits, plots, money, what was sold; plan and bills', { tag: '@pr' }, async ({ page, browser, baseURL }, info) => {
  test.slow();
  const phone = randomPhone();
  const tail = phone.slice(-6);
  await loginAs(page, await seedMember('DEVELOPER', 'ACTIVE', undefined, phone, { name: 'Jayesh Vora' }));
  const ask = async (who: Page, path: string, data: object = {}) => {
    const res = await who.request.post(`/api/v1/${path}`, { data, headers: { 'Idempotency-Key': crypto.randomUUID() } });
    expect(res.ok(), `${path} ${await res.text()}`).toBe(true);
    return res.status() === 204 ? null : await res.json();
  };
  const part = (name: string) => main(page).getByRole('region', { name, exact: true });
  // Without a company there is nothing to count: only the first step.
  await expect(main(page).getByText('Your company on Aangan')).toBeVisible();
  await expect(part('Plots and units')).toHaveCount(0);

  await ask(page, 'builder/company', { name: `Gir Land ${tail}`, since: 1998, about: null, address: null });
  const { id } = await ask(page, 'builder/projects', { name: `Gir Greens ${tail}`, type: 'PLOTTING', kinds: ['PLOT'], stage: 'READY', readyBy: null });
  await ask(page, `builder/projects/${id}/save`, { areaText: 'Khamdhrol Road', step: 'check' });
  await ask(page, `builder/projects/${id}/units`, { names: ['A-1', 'A-2', 'A-3', 'A-4'], kind: 'PLOT', bhk: null, area: 1200, price: 3_000_000 });
  await ask(page, `builder/projects/${id}/send`);
  await page.reload();
  await expect(part('Plots and units')).toContainText('No project is Live yet');
  await expect(part('Money of my projects')).toContainText('Write down what you pay');
  const admin = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await loginAsAdmin(admin);
  await ask(admin, `admin/projects/${id}/approve`);
  const { items } = (await (await page.request.get(`/api/v1/builder/projects/${id}/units?limit=50`)).json()) as { items: { id: string; name: string }[] };
  await ask(page, `builder/projects/${id}/units/${items.find((u) => u.name === 'A-1')?.id}/status`, { from: 'AVAILABLE', to: 'SOLD' });
  await ask(page, `developer/projects/${id}/progress`, { percent: 60, works: {} });
  await ask(page, `developer/projects/${id}/money/plan`, { amount: 20_000_000 });
  const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  await ask(page, `developer/projects/${id}/money`, { way: 'OUT', what: 'WORK', amount: 5_000_000, day: today, note: null });
  await ask(page, `developer/projects/${id}/money`, { way: 'IN', what: 'BUYERS', amount: 3_000_000, day: today, note: null });
  const investor = await (await browser.newContext({ baseURL })).newPage();
  await loginAs(investor, await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: `Kiran ${tail}` }));
  await ask(investor, `partners/projects/${id}`, { words: null, amount: 2_500_000 });

  await page.reload();
  await expect(main(page).getByRole('link', { name: /^Investors ?1/ })).toBeVisible();
  await expect(part('Plots and units')).toContainText('3 of 4 are free');
  await expect(part('Plots and units')).toContainText('60% done · 3 free');
  await expect(part('Money of my projects')).toContainText('₹50 L');
  await expect(part('Money of my projects')).toContainText('of ₹2 Cr planned');
  await expect(part('Sold in 6 months')).toContainText('₹30 L');
  await part('Who asked last').getByRole('link', { name: new RegExp(`Kiran ${tail}`) }).click();
  await expect(page).toHaveURL(new RegExp('/app/enquiries/partner/'));

  await page.goto('/app');
  await part('Sold in 6 months').getByRole('link', { name: 'Reports' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Reports' })).toBeVisible();
  await expect(part('By project')).toContainText('Paid: ₹50 L · Came in: ₹30 L');
  if (info.project.name === 'phone') await expect(part('Money of my projects')).toContainText('₹20,00,000');
  else await expect(main(page).getByRole('row', { name: /^Total/ })).toContainText('₹50 L');

  await page.goto('/app/plan');
  await expect(main(page).getByText('Everything of the developer panel is open for you.')).toBeVisible();
  await expect(main(page).getByText('No bill yet')).toBeVisible();
});
