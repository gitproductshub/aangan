import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { firstTeamLogin, loginAs, randomPhone, seedMember } from './panel-helpers';

// Phase 9.10 (P7 "Help content", "Quality aur reports"): staff write a question and tell of a known problem, the member reads both; the report of the team.

const main = (page: Page) => page.getByRole('main');

test('staff add a question and a notice in 3 languages, the member sees both, the notice ends; and the report of the team', { tag: '@pr' }, async ({ page, browser }) => {
  test.setTimeout(120_000);
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const tag = randomPhone().slice(-6);
  const email = await seedMember('STAFF', 'ACTIVE', undefined, undefined, { name: 'Komal Joshi' });
  const role = `Help ${email}`.slice(0, 40);
  await db.query(`INSERT INTO staff_roles (id, name, rights, scope, updated_at) VALUES (gen_random_uuid(), $1, '{content.help,reports.view}', 'ALL', now())`, [role]);
  await db.query('UPDATE users SET staff_role_id = (SELECT id FROM staff_roles WHERE name = $2) WHERE email = $1', [email, role]);
  // Only this test tells of a problem, and only to developers: no other test sees the strip.
  await db.query('UPDATE problem_notices SET ends_at = LEAST(ends_at, now()) WHERE NOT is_test');
  const who = await seedMember('DEVELOPER', 'ACTIVE', undefined, randomPhone(), { name: `Kiran ${tag}` });
  const card = page.getByRole('dialog');
  const phone = (page.viewportSize()?.width ?? 0) < 900;
  /** On a phone one language at a time. */
  const write = async (field: string, words: Record<'English' | 'हिंदी' | 'ગુજરાતી', string>) => {
    for (const [language, text] of Object.entries(words)) {
      if (phone) await card.getByRole('button', { name: language, exact: true }).click();
      await card.getByRole('textbox', { name: `${field} (${language})` }).fill(text);
    }
  };

  await firstTeamLogin(page, email);
  await page.goto('/app/settings/help');
  await main(page).getByRole('button', { name: 'Add question' }).first().click();
  const save = card.getByRole('button', { name: 'Save', exact: true });
  await write('Question', { English: `Where is ${tag}?`, हिंदी: `${tag} कहाँ है?`, ગુજરાતી: `${tag} ક્યાં છે?` });
  await expect(save).toBeDisabled();
  await write('Answer', { English: 'In the menu.', हिंदी: 'मेन्यू में।', ગુજરાતી: 'મેનુમાં.' });
  const link = card.getByRole('textbox', { name: /^Video link/ });
  await link.fill('https://example.com/film');
  await link.blur();
  await expect(card.getByText('This is not a link of a YouTube video')).toBeVisible();
  await expect(save).toBeDisabled();
  await link.fill('https://youtu.be/abcdefghijk');
  await save.click();
  await expect(card).toHaveCount(0);
  await main(page).getByRole('button', { name: 'Only with a video' }).click();
  await expect(main(page).getByText(`Where is ${tag}?`)).toBeVisible();

  await main(page).getByRole('button', { name: 'Known problem' }).click();
  await main(page).getByRole('button', { name: 'New notice' }).first().click();
  await card.getByRole('button', { name: 'Everybody' }).click();
  await card.getByRole('button', { name: 'Developer', exact: true }).click();
  await write('Words', { English: `Maps ${tag} are slow today.`, हिंदी: `आज नक्शा ${tag} धीमा है।`, ગુજરાતી: `આજે નકશો ${tag} ધીમો છે.` });
  await card.getByRole('button', { name: 'Tell the members' }).click();
  await expect(card).toHaveCount(0);
  const { rows } = await db.query('SELECT roles::text AS roles, words_gu FROM problem_notices WHERE words_en = $1', [`Maps ${tag} are slow today.`]);
  expect(rows).toEqual([{ roles: '{DEVELOPER}', words_gu: `આજે નકશો ${tag} ધીમો છે.` }]);

  const own = await (await browser.newContext({ viewport: page.viewportSize(), baseURL: 'http://localhost:3000' })).newPage();
  await loginAs(own, who);
  const strip = main(own).getByRole('status').filter({ hasText: `Maps ${tag}` });
  await expect(strip).toBeVisible();
  await strip.getByRole('button', { name: 'Close' }).click();
  await expect(strip).toHaveCount(0);
  await own.goto('/app/settings');
  await expect(main(own).getByRole('button', { name: /^Log out/ }).first()).toBeVisible();
  await expect(main(own).getByText(`Maps ${tag}`)).toHaveCount(0);
  // In Help it stands as long as it lasts, and the new question is there.
  await own.goto('/app/help');
  await expect(main(own).getByText(`Maps ${tag} are slow today.`)).toBeVisible();
  await expect(main(own).getByText(`Where is ${tag}?`).first()).toBeVisible();

  if (phone) await main(page).getByRole('button', { name: new RegExp(`Maps ${tag}`) }).click();
  await page.getByRole('button', { name: /^End now/ }).first().click();
  await page.getByRole('dialog').last().getByRole('button', { name: 'End now' }).click();
  await expect(card).toHaveCount(0);
  // The open page of the member hears of it by itself.
  await expect(main(own).getByText(`Maps ${tag} are slow today.`)).toHaveCount(0, { timeout: 20_000 });
  expect((await db.query("SELECT count(*)::int AS n FROM audit_logs WHERE action IN ('help.article_add', 'help.notice_add', 'help.notice_end') AND actor_user_id = (SELECT id FROM users WHERE email = $1)", [email])).rows[0].n).toBe(3);

  await page.goto('/app/reports');
  await expect(main(page).getByText('The whole team').or(main(page).getByText('Nothing in this time')).first()).toBeVisible();
  await main(page).getByRole('button', { name: '90 days' }).click();
  await expect(main(page).getByText('The whole team').or(main(page).getByText('Nothing in this time')).first()).toBeVisible();
  await expect(main(page).getByText('My work')).toHaveCount(0);
  await db.query('UPDATE help_articles SET shown = false WHERE question_en = $1', [`Where is ${tag}?`]);
  await db.end();
});
