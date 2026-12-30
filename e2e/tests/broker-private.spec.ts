import { expect, test, type Page } from '@playwright/test';
import { loginAs, loginAsAdmin, randomPhone, seedMember } from './panel-helpers';

// Phase 10.8: the private data of a broker (V3-10) is off until Super Admin chooses one broker; the rules for new agreements (V4-1, V4-5, V4-6).

const main = (page: Page) => page.getByRole('main');
const card = (page: Page) => page.getByRole('dialog');
async function withReason(page: Page, button: string, reason: string): Promise<void> {
  const send = card(page).getByRole('button', { name: button, exact: true });
  await expect(send).toBeDisabled();
  await card(page).getByRole('textbox', { name: 'Reason' }).fill(reason);
  await send.click();
}
test('one broker chosen, his diary read once and nothing changed, then off again', { tag: '@pr' }, async ({ page, browser }) => {
  // One list for the whole of Aangan: two of these at the same time would write over each other.
  test.skip(test.info().project.name !== 'desktop', 'the phone has its own test below');
  test.setTimeout(120_000);
  const name = `Ratilal Vaghela ${Date.now()}`;
  const email = await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name });
  const his = await browser.newPage();
  await loginAs(his, email);
  await his.goto('/app/diary/contacts');
  await his.getByRole('button', { name: 'Add contact' }).click();
  await card(his).getByLabel('Name', { exact: true }).fill('Zaver Malaviya');
  await card(his).getByLabel('Mobile number').fill('9825011111');
  await card(his).getByRole('button', { name: 'Save' }).click();
  await expect(main(his).getByText('Zaver Malaviya').first()).toBeVisible();
  await his.close();
  await loginAsAdmin(page);
  await page.goto('/app/settings');
  await main(page).getByRole('link', { name: 'Broker private data', exact: true }).click();
  await expect(main(page).getByRole('region', { name: 'Broker private data' })).toContainText('Off. Nobody sees it.');
  await main(page).getByRole('button', { name: 'Choose a broker' }).first().click();
  await card(page).getByRole('searchbox').fill(email);
  await card(page).getByRole('button', { name: new RegExp(name) }).click();
  await withReason(page, 'Add broker', 'Letter 12 of the police');
  await expect(card(page)).toHaveCount(0);
  await expect(main(page).getByText('On for 1 broker')).toBeVisible();

  await main(page).getByRole('button', { name: `Open: ${name}` }).click();
  await withReason(page, 'Open now', 'Letter 12, only his contacts');
  const bar = page.getByRole('region', { name: `Private data, only looking: ${name}` });
  await expect(bar).toBeVisible();
  await expect(main(page).getByRole('heading', { name: 'The private data of this broker' })).toBeVisible();
  await page.goto('/app/diary/contacts');
  await expect(main(page).getByText('Zaver Malaviya')).toBeVisible();
  // Never as a file, never a form.
  await expect(main(page).getByRole('button', { name: /Excel/ })).toHaveCount(0);
  await page.goto('/app/customers/add');
  await expect(main(page).getByText('This page stays private')).toBeVisible();
  await bar.getByRole('button', { name: 'Stop looking' }).click();
  await page.waitForURL('**/app/members/*');

  await page.goto('/app/settings/broker-data');
  await main(page).getByRole('button', { name: 'Who looked, when' }).click();
  await expect(main(page).getByRole('row').filter({ hasText: name })).toContainText('Letter 12, only his contacts');
  await main(page).getByRole('button', { name: 'Switch off' }).click();
  await withReason(page, 'Switch off', 'It is done');
  await expect(main(page).getByText('Off. Nobody sees it.').first()).toBeVisible();
  await expect(main(page).getByText('These are the default settings.')).toBeVisible();
});

test('the same page on a phone: the chosen ones as lines, a card with two buttons', async ({ page }) => {
  test.skip(test.info().project.name === 'desktop', 'computer: the test above');
  await loginAsAdmin(page);
  await page.route('**/api/v1/admin/private-data', (r) => r.fulfill({ json: { on: true, all: false, brokers: [{ id: '7b0c4c0e-0000-4000-8000-000000000001', name: 'Ratilal Vaghela', city: 'Junagadh' }] } }));
  await page.goto('/app/settings/broker-data');
  await expect(main(page).getByText('On for 1 broker')).toBeVisible();
  await main(page).getByRole('button', { name: /Ratilal Vaghela/ }).click();
  await expect(card(page).getByRole('button', { name: 'Take off' })).toBeVisible();
  await card(page).getByRole('button', { name: 'Open', exact: true }).click();
  await expect(card(page)).toContainText('Open the private data of Ratilal Vaghela?');
  await expect(card(page).getByRole('button', { name: 'Open now' })).toBeDisabled();
});

test('rules for agreements: days, the line of Aangan, a kind switched off; the broker is told at once', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(90_000);
  await loginAsAdmin(page);
  const line = { en: 'Aangan is not responsible for any money.', hi: 'आंगन किसी पैसे के लिए ज़िम्मेदार नहीं है।', gu: 'આંગણ કોઈ પૈસા માટે જવાબદાર નથી.' };
  const start = { days: 7, line, off: [] as string[] };
  let now = { ...start };
  const sent: Record<string, unknown>[] = [];
  // For everybody at once, so the answer here is our own; the server: apps/api/test/agreement-rules.e2e.spec.ts.
  await page.route('**/api/v1/admin/agreement-rules', (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ json: { ...now, defaults: start } });
    const { reason, ...change } = r.request().postDataJSON() as Record<string, unknown>;
    sent.push({ ...change, reason });
    now = { ...now, ...change };
    return r.fulfill({ status: 204 });
  });
  await page.goto('/app/settings');
  await main(page).getByRole('link', { name: 'Rules for agreements', exact: true }).click();
  const days = main(page).getByRole('region', { name: 'Days to answer' });
  await days.getByRole('combobox').selectOption('3');
  await days.getByRole('button', { name: 'Save', exact: true }).click();
  await withReason(page, 'Save', 'Three days are enough');
  await expect(days.getByRole('button', { name: 'Reset to default' })).toBeVisible();

  const words = main(page).getByRole('region', { name: "Aangan's own line" });
  await words.getByLabel('Gujarati').fill('ટૂંકું');
  await expect(words.getByRole('button', { name: 'Save the line' })).toBeDisabled();
  await words.getByLabel('Gujarati').fill(`${line.gu} ક્યારેય નહીં.`);
  await words.getByRole('button', { name: 'Save the line' }).click();
  await withReason(page, 'Save the line', 'The lawyer read it');

  const kinds = main(page).getByRole('region', { name: 'Kinds of agreement' });
  await kinds.getByRole('switch', { name: 'Broker Network' }).click();
  await kinds.getByRole('button', { name: 'Save the kinds' }).click();
  await expect(card(page)).toContainText('Broker Network: Off');
  await withReason(page, 'Save the kinds', 'Not for now');
  await expect(card(page)).toHaveCount(0);
  expect(sent).toEqual([
    { days: 3, reason: 'Three days are enough' },
    { line: { ...line, gu: `${line.gu} ક્યારેય નહીં.` }, reason: 'The lawyer read it' },
    { off: ['NETWORK'], reason: 'Not for now' },
  ]);

  const his = await browser.newPage();
  await his.route('**/api/v1/auth/session', async (r) => {
    const res = await r.fetch();
    const json = (await res.json()) as { member?: object | null };
    await r.fulfill({ response: res, json: json.member ? { ...json, member: { ...json.member, noNew: ['NETWORK'] } } : json });
  });
  await loginAs(his, await seedMember('BROKER', 'ACTIVE'));
  await his.goto('/app/network/put');
  await expect(main(his).getByText('New agreements are switched off')).toBeVisible();
  await his.close();
});
