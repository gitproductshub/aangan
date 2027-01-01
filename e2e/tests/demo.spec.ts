import { expect, test } from '@playwright/test';
import { lineOf, openLine, loginAsAdmin, randomPhone, seedMember } from './panel-helpers';

const ONE_LINE = async (box: import('@playwright/test').Locator) => {
  const lines = await box.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
  expect(lines).toBe(1);
};

// Super Admin > Settings > Demo (P1 Demo, Phase 2.3).
test('@pr demo control: a running demo gets more days, an ended one becomes Active; the numbers and the history follow', async ({ page }) => {
  const tag = `Zdemo${randomPhone().replace(/\d/g, (d) => 'abcdefghij'[Number(d)] ?? 'a')}`;
  await seedMember('BROKER', 'DEMO', 2, undefined, { name: `${tag} Running` });
  await seedMember('VENDOR', 'DEMO', -2, undefined, { name: `${tag} Over` });
  await loginAsAdmin(page);
  await page.goto('/app/settings');
  await page.getByRole('link', { name: 'Demo (free trial)' }).click();
  await expect(page).toHaveURL(/\/app\/settings\/demo$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Demo' }).filter({ visible: true })).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Search members' });
  const openMember = async (name: string) => (await openLine(page, lineOf(page, `${tag} ${name}`))).getByRole('button', { name: /^Change/ }).click();

  await page.getByRole('button', { name: /^Ends in 3 days/ }).click();
  await search.fill(tag);
  await openMember('Running');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dialog.getByRole('radio', { name: /Fewer days/ }).click();
  await dialog.getByRole('button', { name: '30 days' }).click();
  await ONE_LINE(dialog.getByText('Too many days. Choose End now.'));
  await dialog.getByRole('radio', { name: /More days/ }).click();
  await dialog.getByRole('button', { name: '15 days' }).click();
  await expect(dialog.getByText(/^The demo then runs till \d{2}\/\d{2}\/\d{4}\.$/)).toBeVisible();
  await dialog.getByLabel('Reason').fill('Asked on the phone');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Demo changed')).toBeVisible();
  // Not in "3 days" any more; it is in "Running now" with its own days.
  await expect(page.getByText('No member found')).toBeVisible();
  await page.getByRole('button', { name: /^Running now/ }).click();
  await expect(page.getByText('Demo · 17 days left')).toBeVisible();

  await page.getByRole('button', { name: /^Demo or plan over/ }).click();
  await openMember('Over');
  await dialog.getByRole('radio', { name: /Make Active/ }).click();
  await dialog.getByLabel('Reason').fill('Paid in the office');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('No member found')).toBeVisible();
});

test('@pr demo control: rules are saved with a look first; invite link opens the registration with the role chosen', async ({ page, context }) => {
  // Phone and desktop run at the same time on one database: each looks for its own invite.
  const note = `Expo ${randomPhone()}`;
  await loginAsAdmin(page);
  await page.goto('/app/settings/demo');
  await page.getByRole('button', { name: 'Rules' }).click();
  const save = page.getByRole('button', { name: 'Save rules' });
  await expect(save).toBeDisabled();
  await expect(page.getByRole('button', { name: 'On', exact: true })).toHaveAttribute('aria-pressed', 'true');
  // "All roles" only: every role has days of its own, so members registering in other tests are not touched.
  await page.getByLabel('All roles: Demo days').selectOption('other');
  await expect(save).toBeDisabled();
  await page.getByLabel('Number of days').fill(String(20 + Math.floor(Math.random() * 300)));
  await save.click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Reason' }).fill('Longer to try it');
  await page.getByRole('dialog').getByRole('button', { name: 'Save rules' }).click();
  await expect(page.getByText('Saved')).toBeVisible();
  await expect(save).toBeDisabled();
  await page.getByRole('button', { name: 'See who changes' }).click();
  await expect(page.getByRole('dialog').getByText('Own days, not changed')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();

  await page.getByRole('button', { name: 'Invites' }).click();
  await page.getByRole('button', { name: 'New invite' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Vendor' }).click();
  await dialog.getByLabel(/^Note/).fill(note);
  const made = page.waitForResponse((r) => r.url().endsWith('/admin/demo/invites') && r.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Make invite' }).click();
  const { code } = (await (await made).json()) as { code: string };
  await expect(dialog).toBeHidden();
  const card = lineOf(page, `${code.slice(0, 5)} ${code.slice(5)}`);
  // One line under the code on a phone, two columns in the table of a computer.
  await expect(card).toContainText(/Vendor15 days/);
  // The note is in the row on a computer, in the card of the invite on a phone.
  const parts = await openLine(page, card);
  await expect(parts.getByText(note)).toBeVisible();
  if (parts !== card) await dialog.getByRole('button', { name: 'Close' }).click();

  // Somebody else, not logged in.
  const guest = await context.browser()!.newContext({ viewport: page.viewportSize() });
  const other = await guest.newPage();
  await other.goto('/invite');
  await other.getByLabel('Invite code').fill('aaaaabbbbb');
  await other.getByRole('button', { name: 'Continue' }).click();
  await expect(other.getByText('This code does not work.')).toBeVisible();
  await other.goto(`/invite?code=${code}`);
  await expect(other.getByText('Your invite: Vendor, 15 days free demo')).toBeVisible();
  await other.getByRole('button', { name: 'Create account' }).click();
  await expect(other).toHaveURL(new RegExp(`/register\\?invite=${code}$`));
  await expect(other.getByRole('radio', { name: /^Vendor/ })).toHaveAttribute('aria-checked', 'true');
  await expect(other.getByRole('status').filter({ hasText: 'Your invite: Vendor' })).toBeVisible();
  // Only the role of the invite is shown, and it stays chosen (owner rule 24/12/2026); both ticks go on to step 2.
  await expect(other.getByRole('radio')).toHaveCount(1);
  await other.getByRole('radio', { name: /^Vendor/ }).click();
  await expect(other.getByRole('radio', { name: /^Vendor/ })).toHaveAttribute('aria-checked', 'true');
  await other.reload();
  await expect(other.getByRole('radio')).toHaveCount(1);
  await other.getByRole('checkbox', { name: 'Terms & Conditions' }).click();
  await other.getByRole('checkbox', { name: 'Privacy Policy' }).click();
  await expect(other.getByRole('heading', { name: 'Your details' })).toBeVisible();
  // Without an invite the registration is as before.
  await other.goto('/register');
  await expect(other.getByRole('radio')).toHaveCount(5);
  await expect(other.getByRole('radio', { name: /^Vendor/ })).toHaveAttribute('aria-checked', 'false');
  await expect(other.getByText(/Your invite/)).toHaveCount(0);
  await guest.close();

  await (await openLine(page, card)).getByRole('button', { name: /^End/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'End' }).click();
  await expect(card.getByText('Ended')).toBeVisible();
});
