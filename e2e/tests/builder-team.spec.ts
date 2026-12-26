import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { codeFor, loginAs, randomPhone, seedMember } from './panel-helpers';

const main = (page: Page) => page.getByRole('main');

/** The link in the invite email that the API really sent (to the test mail catcher). */
async function inviteLink(email: string): Promise<string> {
  const dir = process.env.E2E_MAIL_DIR as string;
  let link: string | undefined;
  await expect
    .poll(() => {
      const file = readdirSync(dir).filter((f) => f.endsWith(`-${email}.eml`)).sort().pop();
      link = file ? /\/invite\?code=3?D?([A-Z0-9]+)/.exec(readFileSync(path.join(dir, file), 'utf8').replace(/=\r?\n/g, ''))?.[1] : undefined;
      return link;
    })
    .toBeTruthy();
  return `/invite?code=${link}`;
}

// Phase 6.4 (P2 Team users): invite by email, own account, own role; out of the team = nothing is open any more.
test('the owner invites Sales by email; the person registers with the link and only looks; made manager; taken out at once', { tag: '@pr' }, async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  page.setDefaultTimeout(10_000);
  const company = `Shanti Homes ${randomPhone().slice(-6)}`;
  await loginAs(page, await seedMember('BUILDER', 'ACTIVE', undefined, randomPhone(), { name: 'Hitesh Shah' }));
  await page.goto('/app/company');
  await page.getByLabel('Name of the company').fill(company);
  await page.getByLabel('Working since which year?').fill('2008');
  await page.getByRole('button', { name: 'Save company' }).click();
  await expect(page.getByText('Company saved')).toBeVisible();
  await page.goto('/app');
  await main(page).getByRole('link', { name: /^Team/ }).click();
  await expect(main(page).getByText('Nobody in your team yet')).toBeVisible();
  await main(page).getByRole('button', { name: 'Add person' }).click();
  const card = page.getByRole('dialog', { name: 'Add person' });
  const send = card.getByRole('button', { name: 'Send invite' });
  await expect(send).toBeDisabled();
  const email = `team-${randomPhone()}@example.com`;
  await card.getByLabel('Full name').fill('Kiran Vyas');
  await card.getByLabel('Email').fill(email);
  await expect(send).toBeDisabled();
  await card.getByRole('radio', { name: /^Sales/ }).click();
  await send.click();
  await expect(page.getByRole('status').getByText('Invite sent')).toBeVisible();
  await expect(main(page).getByText('Invited', { exact: true })).toBeVisible();

  // The other side: the link says whose team, the role is fixed, only the invited email works.
  const theirs = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  theirs.setDefaultTimeout(10_000);
  await theirs.goto(await inviteLink(email));
  await expect(theirs.getByText(`${company} invites you to its team: Sales`)).toBeVisible();
  await theirs.getByRole('button', { name: 'Create account' }).click();
  await expect(theirs.getByRole('radio')).toHaveCount(1);
  await theirs.getByRole('radio', { name: /Builder/ }).click();
  await theirs.getByRole('checkbox', { name: 'Terms & Conditions' }).click();
  await theirs.getByRole('checkbox', { name: 'Privacy Policy' }).click();
  await expect(theirs.getByRole('heading', { level: 1 })).toHaveText('Your details');
  await theirs.getByLabel('Full name').fill('Kiran Vyas');
  await theirs.getByLabel('Phone number').fill(randomPhone());
  await theirs.getByLabel('City').fill('Junagadh');
  await theirs.getByLabel('Email').fill(email);
  await theirs.getByRole('button', { name: 'Send code' }).click();
  await theirs.getByLabel('Enter the 6-digit code').fill(await codeFor(email, 2));
  await expect(theirs).toHaveURL(/\/app$/, { timeout: 15_000 });
  // Sales: the projects of the company to look at; no company page, no team, nothing to add.
  await expect(main(theirs).getByRole('heading', { name: `Projects of ${company}` })).toBeVisible();
  await expect(main(theirs).getByRole('link', { name: /^Team/ })).toHaveCount(0);
  for (const path of ['/app/company', '/app/team', '/app/projects/add']) {
    await theirs.goto(path);
    await expect(theirs, path).toHaveURL(/\/app(\/projects)?$/);
  }
  await theirs.goto('/app');

  // Made a manager: the open screen of the person changes by itself.
  await page.reload();
  await expect(main(page).getByText('In the team', { exact: true })).toBeVisible();
  const open = () => main(page).getByRole('button', { name: /(Change|View): Kiran Vyas/ }).click();
  await open();
  await page.getByRole('dialog').getByRole('button', { name: 'Change role' }).click();
  await page.getByRole('dialog').getByRole('radio', { name: /^Manager/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status').getByText('Role changed')).toBeVisible();
  await expect(main(theirs).getByRole('link', { name: /^Team/ })).toBeVisible();
  // Out of the team: at once, also on the open screen.
  await open();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove from team' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove from team' }).click();
  await expect(page.getByRole('status').getByText('Out of the team')).toBeVisible();
  await expect(theirs.getByRole('heading', { name: 'You are in no team now' })).toBeVisible();
  // A new invite to the same email is answered on that screen.
  await main(page).getByRole('button', { name: 'Add person' }).click();
  await card.getByLabel('Full name').fill('Kiran Vyas');
  await card.getByLabel('Email').fill(email);
  await card.getByRole('radio', { name: /^Sales/ }).click();
  await send.click();
  await expect(page.getByRole('status').getByText('Invite sent')).toBeVisible();
  await theirs.reload();
  await theirs.getByRole('button', { name: 'Join the team' }).click();
  await expect(main(theirs).getByRole('heading', { name: `Projects of ${company}` })).toBeVisible();
  await theirs.context().close();
});
