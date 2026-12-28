import { expect, type Page, test } from '@playwright/test';
import { loginAs, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 5.3 (P4 "Lead aur deal"): customers of a broker, reminders, visits, notes; only his.
const day = (n: number) => new Date(Date.now() + n * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10);
const shown = (d: string) => d.split('-').reverse().join('/');
const part = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

test('a broker writes a customer down, calls, plans a visit, finds him again; another broker does not', { tag: '@pr' }, async ({ page, browser, baseURL }, info) => {
  const phone = randomPhone().slice(-10);
  const mail = await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name: 'Hiren Joshi' });
  await seedListing(mail, { status: 'LIVE' });
  await loginAs(page, mail);
  if (info.project.name === 'phone') {
    await page.getByRole('button', { name: 'Add new' }).click();
    await page.getByRole('dialog').getByRole('link', { name: /^Customer/ }).click();
  } else {
    await page.goto('/app/customers');
    await page.getByRole('main').getByRole('link', { name: 'Add customer' }).first().click();
  }
  await expect(page.getByRole('heading', { level: 1, name: 'Add customer' })).toBeVisible();
  const save = page.getByRole('button', { name: 'Save customer' });
  await expect(save).toBeDisabled();
  await page.getByLabel('Name', { exact: true }).fill('Zaver Malaviya');
  await page.getByLabel('Mobile number').fill(phone);
  await page.getByRole('button', { name: 'Flat', exact: true }).click();
  await page.getByRole('group', { name: 'Bedrooms (BHK)' }).getByRole('button', { name: '3 BHK', exact: true }).click();
  await page.getByLabel('Area', { exact: true }).fill('Zanzarda Road');
  await page.getByLabel('At most').fill('4500000');
  await save.click();

  await expect(page.getByRole('heading', { name: 'Zaver Malaviya' })).toBeVisible();
  await expect(part(page, 'Customer')).toContainText('Wants to buy: 3 BHK Flat, Zanzarda Road');
  await expect(part(page, 'Customer')).toContainText('Up to ₹45 lakh');
  await expect(part(page, 'Customer').getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', new RegExp(`wa.me/91${phone}\\?text=Hello%20Zaver`));

  // Called: what was said, and when again.
  await page.getByRole('button', { name: 'I called' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('What was said?').fill('Wants to see it with family');
  await dialog.getByRole('button', { name: new RegExp(shown(day(2))) }).click();
  await dialog.getByLabel('About what?').fill('Loan papers');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(part(page, 'Next call')).toContainText(`${shown(day(2))}, 11:00 AM`);
  await expect(part(page, 'Next call')).toContainText('Loan papers');
  await expect(part(page, 'My notes')).toContainText('Wants to see it with family');
  await expect(page.getByRole('button', { name: 'Contacted' })).toHaveAttribute('aria-pressed', 'true');

  // A visit of his own property.
  await page.getByRole('button', { name: 'Plan a visit' }).click();
  await dialog.getByRole('button', { name: new RegExp(shown(day(1))) }).click();
  await dialog.getByRole('button', { name: '5:00 PM' }).click();
  await dialog.getByRole('button', { name: 'Save the visit' }).click();
  await expect(part(page, 'Visits')).toContainText(`${shown(day(1))}, 5:00 PM`);
  await expect(part(page, 'Visits').getByRole('link')).toHaveAttribute('href', /\/app\/listings\//);
  await expect(part(page, 'Customer').getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', /our%20visit%20is%20on/);
  const url = page.url();

  // Home shows the visit; the list finds him by a part of the number.
  await page.goto('/app');
  await expect(part(page, 'Today').getByRole('link', { name: /Zaver Malaviya/ })).toBeVisible();
  await page.goto('/app/customers');
  await page.getByRole('searchbox').fill(phone.slice(-4));
  await expect(page.getByRole('main').getByRole('link', { name: /Zaver Malaviya/ }).last()).toBeVisible();
  await page.getByRole('searchbox').fill('geeta');
  await expect(page.getByText('Nothing here')).toBeVisible();

  const other = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await loginAs(other, await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name: 'Meena Shah' }));
  await other.goto(url);
  await expect(other.getByText('This customer is not there any more')).toBeVisible();
  await expect(other.getByText('Malaviya')).toHaveCount(0);
  await other.goto('/app/customers');
  await expect(other.getByText('No customer yet')).toBeVisible();
  await other.context().close();

  // Deleted with one question; "Undo" brings him back with everything.
  await page.goto(url);
  await page.getByRole('button', { name: 'Delete customer' }).click();
  await dialog.getByRole('button', { name: 'Delete customer' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('It is back')).toBeVisible();
  await page.goto(url);
  await expect(part(page, 'My notes')).toContainText('Wants to see it with family');
});

test('who asked on Aangan becomes his customer; "Site visit" of the Plus asks for whom', async ({ page, browser, baseURL }, info) => {
  const mail = await seedMember('BROKER', 'ACTIVE', undefined, randomPhone(), { name: 'Hiren Joshi' });
  const listing = await seedListing(mail, { status: 'LIVE' });
  const buyer = await (await browser.newContext({ baseURL, viewport: page.viewportSize() })).newPage();
  await loginAs(buyer, await seedMember('CUSTOMER', 'ACTIVE', undefined, randomPhone(), { name: 'Kiran Joshi' }));
  await buyer.goto(`/app/find/${listing}`);
  await buyer.getByRole('button', { name: /^Call/ }).first().click();
  await buyer.getByRole('dialog').getByRole('button', { name: 'Show the number' }).click();
  await expect(buyer.getByText('The number is open')).toBeVisible();
  await buyer.context().close();

  await loginAs(page, mail);
  await page.goto('/app/customers');
  await page.getByRole('button', { name: /^From Aangan \(1\)/ }).click();
  await page.getByRole('main').getByRole('link', { name: /Kiran Joshi/ }).first().click();
  await page.getByRole('button', { name: 'Keep as my customer' }).click();
  await expect(page.getByRole('heading', { name: 'Kiran Joshi' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open the enquiry on Aangan' })).toBeVisible();

  // The Plus stands on a phone; its address works everywhere.
  if (info.project.name === 'phone') {
    await page.getByRole('button', { name: 'Add new' }).click();
    await page.getByRole('dialog').getByRole('link', { name: /^Site visit/ }).click();
  } else await page.goto('/app/customers?for=visit');
  await expect(page.getByText('Whom do you show a property?')).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: /Kiran Joshi/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Plan a visit' });
  await dialog.getByLabel('Which property?').selectOption({ label: 'Another place' });
  await dialog.getByLabel('Which place?').fill('House near the bus stand');
  await dialog.getByRole('button', { name: new RegExp(shown(day(1))) }).click();
  await dialog.getByRole('button', { name: '10:00 AM' }).click();
  await dialog.getByRole('button', { name: 'Save the visit' }).click();
  await expect(part(page, 'Visits')).toContainText('House near the bus stand');
  await page.getByRole('button', { name: 'Shown' }).click();
  await expect(part(page, 'Visits').getByRole('button', { name: 'Shown' })).toHaveCount(0);
});
