import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { loginAs, loginAsAdmin, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 10.9 (V4 point 9): Aangan's own properties. "Saved" first; then the website, the Broker Network or one broker; many at once; back to "Saved".
const HOUSE = 'own@house.aangan.invalid';
const main = (page: Page) => page.getByRole('main');
/** Its line in the list (a row on a computer). */
const line = (page: Page, area: string) => main(page).getByRole('listitem').or(main(page).getByRole('row')).filter({ hasText: area });
const box = (page: Page, area: string) => line(page, area).getByRole('checkbox');
const tab = async (page: Page, name: string) => {
  const button = main(page).getByRole('group', { name: 'Where it is' }).getByRole('button', { name: new RegExp(`^${name}`) });
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
};
const sure = async (page: Page, button: string) => {
  const card = page.getByRole('dialog');
  await expect(card.getByText('From Aangan')).toBeVisible();
  for (const tick of await card.getByRole('checkbox').all()) await tick.click();
  await card.getByRole('button', { name: button }).click();
};
const session = (page: Page) => page.evaluate(async () => (await (await fetch('/api/v1/auth/session')).json()) as { member: { role: string; house?: boolean } | null });

test("Aangan's own property: Saved, several to the website, one to the network, one to a broker, back to Saved", { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(150_000);
  const tail = randomUUID().slice(0, 6);
  const [first, second, third, open] = ['First', 'Second', 'Third', 'Open'].map((n) => `${n} Lane ${tail}`) as [string, string, string, string];
  const a = await seedListing(HOUSE, { status: 'DRAFT', area: first });
  await seedListing(HOUSE, { status: 'DRAFT', area: second });
  const c = await seedListing(HOUSE, { status: 'DRAFT', area: third });
  // How many bedrooms is not said: it is not complete.
  await seedListing(HOUSE, { status: 'DRAFT', area: open, bhk: null });
  // A broker who was here.
  const taker = await (await browser.newContext({ viewport: page.viewportSize(), locale: 'en-IN', timezoneId: 'Asia/Kolkata' })).newPage();
  await loginAs(taker, await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name: `Own Broker ${tail}` }));
  await taker.goto('/app/own');
  await expect(taker).toHaveURL(/\/app$/);

  await loginAsAdmin(page);
  await page.goto('/app/own');
  await expect(main(page).getByRole('button', { name: /^Saved/ })).toBeVisible();
  await main(page).getByRole('button', { name: 'Open', exact: true }).last().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Aangan’s property', exact: true })).toContainText('You work as Aangan');
  expect((await session(page)).member).toMatchObject({ role: 'BROKER', house: true });
  // Nothing of a login, and nothing of a broker's own business.
  await expect(page.getByRole('link', { name: 'Diary' })).toHaveCount(0);

  await main(page).getByRole('button', { name: 'Select', exact: true }).click();
  await expect(line(page, first)).toBeVisible();
  await expect(box(page, open)).toHaveCount(0);
  await box(page, first).click();
  await box(page, second).click();
  await expect(main(page).getByText('2 selected')).toBeVisible();
  await main(page).getByRole('button', { name: 'Website', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('On the website: 2')).toBeVisible();
  await expect(line(page, first)).toHaveCount(0);
  await tab(page, 'Website');
  await expect(line(page, first)).toBeVisible();
  // Everybody finds it, and it is Aangan's.
  await taker.goto(`/property/${a}`);
  await expect(taker.getByText('Listed by Aangan').first()).toBeVisible();

  // One to the network only.
  await page.goto(`/app/listings/${c}`);
  await main(page).getByRole('link', { name: 'Put in: Broker Network' }).click();
  await main(page).getByRole('button', { name: '50%' }).click();
  await main(page).getByRole('button', { name: 'See it once more' }).click();
  await sure(page, 'Put it in');
  await page.waitForURL(`**/app/listings/${c}`);
  await expect(main(page).getByRole('region', { name: 'Who can find it' })).toBeVisible();

  // Two at once to one broker, each with its own agreement.
  await page.goto('/app?tab=website');
  await main(page).getByRole('button', { name: 'Select', exact: true }).click();
  await box(page, first).click();
  await box(page, second).click();
  await main(page).getByRole('button', { name: 'To a broker' }).click();
  await page.waitForURL('**/app/listings/to-broker?*');
  await expect(main(page).getByText('and 1 more')).toBeVisible();
  await main(page).getByLabel('Name or broker ID').fill(`Own Broker ${tail}`);
  await main(page).getByRole('button', { name: `Choose: Own Broker ${tail}` }).click();
  await main(page).getByRole('button', { name: '40%' }).click();
  await main(page).getByRole('button', { name: 'See it once more' }).click();
  await sure(page, 'Send agreement');
  await expect(page.getByText('Sent to the broker: 2')).toBeVisible();
  await tab(page, 'With a broker');
  await expect(line(page, first)).toContainText('Asked: 1');
  await taker.goto('/app/agreements');
  await expect(main(taker).getByText('Aangan', { exact: false }).first()).toBeVisible();

  // Back to "Saved": it is gone everywhere.
  await page.goto(`/app/listings/${a}`);
  await main(page).getByRole('button', { name: 'Take back' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Take back' }).click();
  await expect(page.getByText('Back in Saved: 1')).toBeVisible();
  await expect(main(page).getByRole('region', { name: 'Where should it go?' })).toBeVisible();

  await page.getByRole('button', { name: 'Back to Super Admin' }).click();
  await expect(page).toHaveURL(/\/app\/own$/);
  expect((await session(page)).member).toMatchObject({ role: 'SUPER_ADMIN' });
});
