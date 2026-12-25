import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { authenticatorCode, expectHome, loginAs, loginAsAdmin, seedMember } from './panel-helpers';

// Super Admin changes the Terms / Privacy himself (Phase 2.2a). Runs alone after all other tests (playwright.config.ts).

async function sql<T extends object>(text: string, values: unknown[] = []): Promise<T[]> {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const { rows } = await db.query<T>(text, values);
  await db.end();
  return rows;
}
async function noSideways(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

test('Terms: change a section, preview, publish with a fresh code; the old version stays; the member agrees again', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(60_000);
  // A try that failed half way may have left a draft.
  await sql('DELETE FROM policy_drafts');
  const old = (await sql<{ number: number }>('SELECT max(number) AS number FROM policy_versions'))[0]!.number;
  const mark = `Refund rule ${randomUUID().slice(0, 8)}`;

  const theirs = await browser.newContext();
  const member = await theirs.newPage();
  await loginAs(member, await seedMember('BROKER', 'ACTIVE'));
  await expectHome(member);

  const admin = await loginAsAdmin(page);
  await page.goto('/app/settings');
  await page.getByRole('link', { name: 'Edit Terms & Privacy' }).click();
  await expect(page.getByRole('heading', { name: `Version ${old} is live` })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Preview and publish' })).toHaveCount(0);
  await noSideways(page);

  // One more point in the first section, only in English.
  const first = page.getByRole('listitem').getByRole('button').first();
  await first.click();
  const dialog = page.getByRole('dialog', { name: 'Section 1' });
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
  await expect(dialog.getByRole('textbox')).toHaveCount(2);
  const points = dialog.getByLabel('Points (English)');
  await points.fill(`${await points.inputValue()}\n${mark}`);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved in the draft')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(first.getByText('Changed')).toBeVisible();

  // The translator does not answer: the English is saved, but it cannot be published.
  await page.getByRole('button', { name: 'Add section' }).click();
  const fresh = page.getByRole('dialog', { name: 'New section' });
  // First the way to write it, then the fields.
  await expect(fresh.getByRole('textbox')).toHaveCount(0);
  await fresh.getByRole('radio', { name: /Automatic/ }).click();
  await fresh.getByLabel('Heading (English)').fill('Half a section');
  await fresh.getByLabel('Points (English)').fill('translator down');
  await fresh.getByRole('button', { name: 'Save' }).click();
  await expect(fresh).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Half a section/ }).getByText('Not translated yet')).toBeVisible();
  await page.getByRole('link', { name: 'Preview and publish' }).click();
  await page.getByRole('button', { name: 'Translate again' }).click();
  await expect(page.getByText('Translation failed. Try again later.')).toBeVisible();
  const publish = page.getByRole('button', { name: `Publish version ${old + 1}` });
  await expect(publish).toBeDisabled();
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await page.getByRole('button', { name: /Half a section/ }).click();
  // So he writes the other two languages himself: no translator needed.
  const half = page.getByRole('dialog', { name: /^Section/ });
  await half.getByRole('radio', { name: /I write all three myself/ }).click();
  const tab = async (name: string) => {
    const button = half.getByRole('button', { name, exact: true });
    if (await button.isVisible()) await button.click();
  };
  await tab('हिंदी');
  await half.getByLabel('Heading (हिंदी)').fill('आधा भाग');
  await half.getByLabel('Points (हिंदी)').fill('अनुवादक बंद है');
  await expect(half.getByText('Still to write: ગુજરાતી')).toBeVisible();
  await tab('ગુજરાતી');
  await half.getByLabel('Heading (ગુજરાતી)').fill('અડધો ભાગ');
  await half.getByLabel('Points (ગુજરાતી)').fill('અનુવાદક બંધ છે');
  await noSideways(page);
  await half.getByRole('button', { name: 'Save' }).click();
  await expect(half).toHaveCount(0);
  await expect(page.getByText('Not translated yet')).toHaveCount(0);
  await page.getByRole('link', { name: 'Preview and publish' }).click();
  await page.getByRole('button', { name: 'ગુજરાતી' }).click();
  await expect(page.getByText('અનુવાદક બંધ છે')).toBeVisible();
  await expect(publish).toBeEnabled();
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await page.getByRole('button', { name: /Half a section/ }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog', { name: 'Delete “Half a section”?' }).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('button', { name: /Half a section/ })).toHaveCount(0);

  // Nobody else sees the draft.
  await member.goto('/terms');
  await expect(member.getByText(`Version ${old} ·`)).toBeVisible();
  await expect(member.getByText(mark)).toHaveCount(0);

  await page.getByRole('link', { name: 'Preview and publish' }).click();
  await expect(page.getByText(mark, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'ગુજરાતી' }).click();
  await expect(page.getByText(`ગુ: ${mark}`)).toBeVisible();
  await noSideways(page);
  await sql(`UPDATE sessions SET two_factor_verified_at = now() - interval '10 minutes' WHERE user_id = (SELECT id FROM users WHERE email = $1)`, [admin.email]);
  await publish.click();
  const ask = page.getByRole('dialog', { name: `Publish version ${old + 1}?` });
  await expect(ask.getByRole('radio', { name: /All members agree again/ })).toBeChecked();
  await ask.getByRole('button', { name: 'Publish', exact: true }).click();
  await ask.getByLabel('6-digit code').fill(authenticatorCode(admin.key, 1));
  await expect(page).toHaveURL(/\/app\/settings\/policy$/);
  await expect(page.getByRole('heading', { name: `Version ${old + 1} is live` })).toBeVisible();
  await expect(page.getByText('Not published yet')).toHaveCount(0);

  // The old version is still there, word for word.
  await page.getByRole('link', { name: new RegExp(`^Version ${old} ·`) }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Terms & Conditions' })).toBeVisible();
  await expect(page.getByText(mark)).toHaveCount(0);
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await expect(page.getByRole('heading', { name: `Version ${old + 1} is live` })).toBeVisible();

  // The member reads the new text and agrees again, then goes on.
  await member.goto('/terms');
  await expect(member.getByText(`Version ${old + 1} ·`)).toBeVisible();
  await expect(member.getByText(mark)).toBeVisible();
  await member.goto('/app');
  await expect(member.getByRole('heading', { level: 1 })).toHaveText('Our terms have changed');
  // The tick box is a square, not as wide as its tap area.
  const tick = (await member.getByRole('checkbox', { name: 'I agree to the Privacy Policy' }).locator('span').boundingBox())!;
  expect([Math.round(tick.width), Math.round(tick.height)]).toEqual([24, 24]);
  await member.getByRole('checkbox', { name: 'I agree to the Terms & Conditions' }).click();
  await member.getByRole('checkbox', { name: 'I agree to the Privacy Policy' }).click();
  await member.getByRole('button', { name: 'Continue' }).click();
  await expectHome(member);

  // The test point goes out again as a small fix: the member sees the new text and is not asked.
  await first.click();
  await points.fill((await points.inputValue()).replace(`\n${mark}`, ''));
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('link', { name: 'Preview and publish' }).click();
  await page.getByRole('button', { name: `Publish version ${old + 2}` }).click();
  const small = page.getByRole('dialog', { name: `Publish version ${old + 2}?` });
  await small.getByRole('radio', { name: /Small fix, do not ask again/ }).click();
  await small.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('heading', { name: `Version ${old + 2} is live` })).toBeVisible();
  await member.goto('/terms');
  await expect(member.getByText(`Version ${old + 2} ·`)).toBeVisible();
  await expect(member.getByText(mark)).toHaveCount(0);
  await member.goto('/app');
  await expectHome(member);
  // Only Super Admin has these screens.
  await member.goto('/app/settings/policy');
  await expect(member).toHaveURL(/\/app$/);
  await theirs.close();
});

test('Back in the middle of writing asks and loses nothing; Discard brings the live text back', async ({ page }) => {
  await sql('DELETE FROM policy_drafts');
  await loginAsAdmin(page);
  await page.goto('/app/settings');
  await page.getByRole('link', { name: 'Edit Terms & Privacy' }).click();
  await page.getByRole('button', { name: 'Add section' }).click();
  await page.getByRole('radio', { name: /Automatic/ }).click();
  await page.getByLabel('Heading (English)').fill('Written, not saved');
  // Owner rule 24/12/2026: Back asks first (before: saved into the draft without a word, and the screen was gone).
  await page.goBack();
  await page.getByRole('alertdialog', { name: 'Close without saving?' }).getByRole('button', { name: 'No, keep writing' }).click();
  await expect(page.getByLabel('Heading (English)')).toHaveValue('Written, not saved');
  await expect(page).toHaveURL(/\/app\/settings\/policy$/);
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Written, not saved/ })).toBeVisible();
  await page.getByRole('button', { name: 'Discard changes' }).click();
  await page.getByRole('dialog', { name: 'Discard all changes?' }).getByRole('button', { name: 'Discard changes' }).click();
  await expect(page.getByText('Changes discarded')).toBeVisible();
  await expect(page.getByRole('button', { name: /Written, not saved/ })).toHaveCount(0);
});
