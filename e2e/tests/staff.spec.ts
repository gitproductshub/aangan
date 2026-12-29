import { expect, test } from '@playwright/test';
import { lineOf, openLine, firstTeamLogin, loginAs, loginAsAdmin, randomPhone, seedMember } from './panel-helpers';

const tagOf = (word: string) => `${word}${randomPhone().replace(/\d/g, (d) => 'abcdefghij'[Number(d)] ?? 'a')}`;

// Phase 2.5: Super Admin makes a staff role and a staff member; that person approves a phone number change, and nothing else.
test('@pr staff: own role, new person, their login opens only phone number changes; a member gets the new number', async ({ page, browser }) => {
  test.setTimeout(60_000);
  const [role, name, memberName] = [tagOf('Desk '), tagOf('Meena '), tagOf('Kiran ')];
  const staffEmail = `${name.replace(' ', '.').toLowerCase()}@example.com`;
  await loginAsAdmin(page);
  await page.goto('/app/settings/staff');
  await page.getByRole('button', { name: 'Roles' }).click();
  await page.getByRole('link', { name: 'New role' }).click();
  const save = page.getByRole('button', { name: 'Save' });
  await expect(save).toBeDisabled();
  await page.getByLabel('Name of the role').fill(role);
  await page.getByRole('radio', { name: /^Company/ }).click();
  const phones = page.getByRole('checkbox', { name: 'Approve phone number changes' });
  await phones.click();
  await expect(phones).toHaveAttribute('aria-checked', 'true');
  await save.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Save' }).click();
  // One line under the name on a phone; on a computer a column for each of the three.
  await expect(lineOf(page, role)).toContainText(/CompanyRights: 1 · People: 0|Company10$/);

  await page.getByRole('button', { name: 'People' }).click();
  await page.getByRole('button', { name: 'Add staff' }).click();
  await dialog.getByLabel('Full name').fill(name);
  await dialog.getByLabel('Email').fill(staffEmail);
  await expect(dialog.getByRole('button', { name: 'Add staff' })).toBeDisabled();
  await dialog.getByLabel('Role').selectOption({ label: role });
  await dialog.getByRole('button', { name: 'Add staff' }).click();
  await expect(page.getByText('Added. They can log in now.')).toBeVisible();

  // A member asks for another number.
  const [old, next] = [randomPhone(), randomPhone()];
  const memberEmail = await seedMember('BROKER', 'ACTIVE', undefined, old, { name: memberName });
  const member = await (await browser.newContext()).newPage();
  await loginAs(member, memberEmail);
  await member.goto('/app/account');
  await member.getByRole('button', { name: 'Change phone number' }).click();
  await member.getByLabel('New phone number').fill(next);
  await member.getByRole('button', { name: 'Send request' }).click();
  await expect(member.getByText(/is waiting for approval/)).toBeVisible();

  // The staff member: no page of Super Admin, only the one the role opens.
  const staff = await (await browser.newContext()).newPage();
  await firstTeamLogin(staff, staffEmail);
  // Added by Super Admin, so this person agrees to the Terms and Privacy at the first login.
  await staff.getByRole('checkbox', { name: 'I agree to the Terms & Conditions' }).click();
  await staff.getByRole('checkbox', { name: 'I agree to the Privacy Policy' }).click();
  await staff.getByRole('button', { name: 'Continue' }).click();
  // Home shows what waits on the one page of the role (Phases 9.1, 9.11).
  await expect(staff.getByRole('main').getByRole('link', { name: /^Phone changes/ })).toBeVisible();
  await staff.goto('/app/settings');
  await expect(staff.getByRole('link', { name: 'Security' })).toHaveCount(0);
  await staff.getByRole('link', { name: /Phone number changes/ }).click();
  const card = lineOf(staff, memberName);
  const last = staff.getByRole('navigation').getByRole('button', { name: /^Page \d+$/ }).last();
  await expect(async () => {
    if (!(await card.isVisible())) await last.click({ timeout: 1_000 });
    await expect(card).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 10_000 });
  // Staff see the numbers short; the full ones come by "Show number" (owner, 29/12/2026).
  await expect(card.getByText(`+91 ${next.slice(0, 2)}••••${next.slice(6)}`)).toBeVisible();
  const open = await openLine(staff, card);
  await open.getByRole('button', { name: /^Show number/ }).click();
  await expect(open.getByText(`+91 ${next.slice(0, 5)} ${next.slice(5)}`)).toBeVisible();
  await open.getByRole('button', { name: /^Approve/ }).click();
  await staff.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await expect(card).toBeHidden();
  await staff.getByRole('button', { name: 'Decided' }).click();
  await expect(card.getByText('Approved', { exact: true })).toBeVisible();

  // Live, without a refresh: the member sees the new number.
  await expect(member.getByText(`+91 ${next.slice(0, 2)}••••${next.slice(6)}`, { exact: true })).toBeVisible();
  await expect(member.getByText(/You can change it again from/)).toBeVisible();
  // The role was taken away: the page closes for the staff member.
  await page.getByRole('button', { name: 'Roles' }).click();
  await page.getByRole('link', { name: new RegExp(role) }).click();
  await phones.click();
  await save.click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved')).toBeVisible();
  await expect(staff.getByRole('button', { name: 'Decided' })).toHaveCount(0);
});
