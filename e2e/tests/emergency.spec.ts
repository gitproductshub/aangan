import { expect, test, type Page } from '@playwright/test';
import { loginAs, loginAsAdmin, seedMember } from './panel-helpers';

const main = (page: Page) => page.getByRole('main');
const card = (page: Page) => page.getByRole('dialog');
/** "04/01/2027", in India. */
const inDays = (n: number) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10).split('-').reverse().join('/');

// Phase 10.6 (P1 Master Control 7, 8, 9, 11). A switch that stops everybody is only shown here with an answer of its own: other tests
// run at the same time. What the server does with it: apps/api/test/emergency.e2e.spec.ts.
test('emergency switches: started with a reason, since when, open again', { tag: '@pr' }, async ({ page }) => {
  await loginAsAdmin(page);
  let stopped: Record<string, string> = {};
  const sent: unknown[] = [];
  await page.route('**/api/v1/admin/emergency', (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ json: { stopped } });
    const body = r.request().postDataJSON() as { what: string; stop: boolean };
    sent.push(body);
    stopped = body.stop ? { [body.what]: new Date().toISOString() } : {};
    return r.fulfill({ status: 204 });
  });
  await page.goto('/app/settings');
  await main(page).getByRole('link', { name: 'Emergency switches', exact: true }).click();
  const open = () => main(page).getByRole('button', { name: /^(View|Stop it|Open again): No new accounts$/ }).click();
  await open();
  const stop = card(page).getByRole('button', { name: 'Stop it', exact: true });
  await expect(stop).toBeDisabled();
  await card(page).getByRole('textbox', { name: 'Reason' }).fill('Too many false accounts');
  await stop.click();
  await expect(card(page)).toHaveCount(0);
  await expect(main(page).getByText('Running', { exact: true })).toBeVisible();
  await expect(main(page).getByText(/^since \d\d\/\d\d\/\d{4}, \d{1,2}:\d\d.(AM|PM)$/)).toBeVisible();
  await expect(main(page).getByRole('button', { name: 'Reset to default' })).toBeVisible();
  await open();
  await card(page).getByRole('textbox', { name: 'Reason' }).fill('It is quiet again');
  await card(page).getByRole('button', { name: 'Open again', exact: true }).click();
  await expect(main(page).getByText('These are the default settings.')).toBeVisible();
  expect(sent).toEqual([
    { what: 'signup', stop: true, reason: 'Too many false accounts' },
    { what: 'signup', stop: false, reason: 'It is quiet again' },
  ]);
});

test('what everybody sees: closed for a while, no new accounts, no Google login, only looking', async ({ page, browser }) => {
  // Registration and login say it before anybody fills in something.
  await page.route('**/api/v1/auth/login-options', (r) => r.fulfill({ json: { email: true, phone: false, google: false, signup: false } }));
  await page.goto('/register');
  await expect(page.getByRole('heading', { name: 'No new accounts for now' })).toBeVisible();
  await expect(page.getByRole('radio')).toHaveCount(0);
  await page.goto('/login');
  await expect(page.getByRole('button', { name: /Google/ })).toHaveCount(0);
  await expect(page.getByLabel(/Email/).first()).toBeVisible();

  const his = await browser.newPage();
  await loginAs(his, await seedMember('BROKER', 'ACTIVE'));
  // One line for whatever he taps; that every refused change sends it is tested in apps/web/src/lib/api.spec.ts.
  await his.goto('/app/settings');
  await his.waitForLoadState('networkidle');
  await his.evaluate(() => window.dispatchEvent(new CustomEvent('aangan:closed-now', { detail: 'READ_ONLY' })));
  await expect(his.getByText('You can only look for now')).toBeVisible();
  await his.route('**/api/v1/auth/session', (r) => r.fulfill({ status: 403, json: { statusCode: 403, code: 'MAINTENANCE' } }));
  await his.goto('/app');
  await expect(his).toHaveURL(/\/stopped\?why=care$/);
  await expect(his.getByRole('heading', { name: 'Aangan is back soon' })).toBeVisible();
  await his.close();
});

test('a feature only for some days, and "Put it back"', { tag: '@pr' }, async ({ page }) => {
  test.setTimeout(120_000);
  const name = `Nitin ${Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 6)}`;
  await seedMember('BROKER', 'ACTIVE', undefined, undefined, { name });
  await loginAsAdmin(page);
  await page.goto('/app/settings/features?of=BROKER');
  await main(page).getByRole('button', { name: /^(View|Change): Diary$/ }).click();
  await card(page).getByLabel('For whom').selectOption({ label: 'One member ...' });
  await card(page).getByRole('searchbox').fill(name);
  await card(page).getByRole('button', { name: new RegExp(name) }).click();
  await card(page).getByLabel('When').selectOption({ label: 'Only for some days' });
  await card(page).getByRole('radio', { name: /^Hidden/ }).check({ force: true });
  await card(page).getByRole('textbox', { name: 'Reason' }).fill('He is away these days');
  const save = card(page).getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeDisabled();
  await card(page).getByLabel('Last day').fill('01012020');
  await expect(card(page).getByText('Not a right day, or already over.')).toBeVisible();
  await expect(save).toBeDisabled();
  await card(page).getByLabel('Last day').fill(inDays(5).replaceAll('/', ''));
  await save.click();
  await expect(card(page)).toHaveCount(0);

  // In "Who changed what" it stands with its day, and goes back from there.
  await page.goto('/app/settings/activity?of=settings');
  await main(page).getByPlaceholder('Name of a person').fill(name);
  const row = main(page).getByText('Feature on or off', { exact: true });
  await expect(row).toHaveCount(1);
  const back = main(page).getByRole('button', { name: 'Put it back: Feature on or off' });
  if ((page.viewportSize()?.width ?? 0) < 900) {
    // Only his line is left: the list of everybody is gone, so the tap stays.
    await expect(main(page).locator('button[aria-expanded]')).toHaveCount(1);
    await main(page).locator('button[aria-expanded]').click();
  }
  await expect(main(page).getByText(`Last day: ${inDays(5)}`)).toBeVisible();
  await back.click();
  await expect(card(page)).toContainText(name);
  await card(page).getByRole('textbox', { name: 'Reason' }).fill('He is here again');
  await card(page).getByRole('button', { name: 'Put it back', exact: true }).click();
  await expect(page.getByText('It is back')).toBeVisible();
  await expect(row).toHaveCount(2);
});

test('settings as a file: saved, looked at, the same = nothing to change; another file is refused', async ({ page }, info) => {
  await loginAsAdmin(page);
  await page.goto('/app/settings/file');
  const [file] = await Promise.all([page.waitForEvent('download'), main(page).getByRole('button', { name: 'Save the file' }).click()]);
  expect(file.suggestedFilename()).toMatch(/^aangan-settings-\d{4}-\d\d-\d\d\.json$/);
  const at = info.outputPath('settings.json');
  await file.saveAs(at);
  const pick = main(page).locator('input[type=file]');
  await pick.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
  await expect(main(page).getByText('This is not a settings file of Aangan.')).toBeVisible();
  await pick.setInputFiles(at);
  await expect(main(page).getByText(/^File of \d\d\/\d\d\/\d{4}, /)).toBeVisible();
});
