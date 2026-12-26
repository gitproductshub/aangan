import { expect, test } from '@playwright/test';
import { loginAs, loginAsAdmin, randomPhone, seedMember } from './panel-helpers';

const letters = () => randomPhone().replace(/\d/g, (d) => 'abcdefghij'[Number(d)] ?? 'a');

// Phase 2.7: Super Admin's global search (P1 Dashboard).
test('@pr search: from Home, a member by name and by phone; back keeps the search; categories; nothing found', async ({ page }) => {
  const word = `zs${letters()}`;
  const phone = randomPhone();
  await seedMember('BROKER', 'ACTIVE', undefined, phone, { name: `Kiran ${word}` });
  await loginAsAdmin(page);
  await page.goto('/app');
  await page.getByRole('link', { name: 'Name, phone, email, RERA, city...' }).click();
  await expect(page.getByRole('heading', { name: 'Search', exact: true }).filter({ visible: true })).toBeVisible();
  const box = page.getByRole('searchbox', { name: 'Search', exact: true });
  await expect(box).toBeFocused();
  await box.fill(word.toUpperCase());
  await expect(page.getByRole('button', { name: /^Members ?1$/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: `Kiran ${word}` }).click();
  await expect(page).toHaveURL(/\/app\/members\/[0-9a-f-]{36}$/);
  await page.goBack();
  await expect(box).toHaveValue(word.toUpperCase());
  await expect(page.getByRole('button', { name: `Kiran ${word}` })).toBeVisible();

  await box.fill(phone.slice(0, 6));
  await expect(page.getByText('For a phone, type all 10 digits.')).toBeVisible();
  await box.fill(phone);
  await expect(page.getByRole('button', { name: `Kiran ${word}` })).toBeVisible();

  await box.fill('junagadh');
  // Listings in Junagadh come first when there are any (Phase 3.4).
  await page.getByRole('button', { name: /^Categories, cities/ }).click();
  await page.getByRole('link', { name: /^Junagadh/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Areas of Junagadh' })).toBeVisible();

  await page.goto('/app');
  await page.getByRole('link', { name: 'Name, phone, email, RERA, city...' }).click();
  await box.fill(`nobody ${word}`);
  await expect(page.getByText('Nothing found')).toBeVisible();
});

test('search is only for Super Admin: a broker has no box on Home and is sent Home from the address', async ({ page }) => {
  await loginAs(page, await seedMember('BROKER', 'ACTIVE'));
  await page.goto('/app');
  await expect(page.getByRole('region', { name: /earnings$/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Name, phone, email, RERA, city...' })).toHaveCount(0);
  await page.goto('/app/search');
  await expect(page).toHaveURL(/\/app$/);
});
