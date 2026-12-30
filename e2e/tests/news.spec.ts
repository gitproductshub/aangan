import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';
import { FakePush } from '../../apps/api/test/fake-push';
import { loginAs, loginAsAdmin, randomPhone, seedListing, seedMember } from './panel-helpers';

// Phase 10.1 (V4-11, Common p3): the bell, the list, what somebody wants to hear, and the message on the phone.

// Playwright's small browser without a window cannot show a message of the phone; the full one, also without a window, can.
test.use({ channel: 'chromium' });

const main = (page: Page) => page.getByRole('main');
const bell = (page: Page, unread?: number) => page.getByRole('link', { name: unread ? `Notifications (${unread})` : 'Notifications', exact: true });
const sql = async (text: string, values: unknown[]) => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(text, values);
  await db.end();
};
const decide = (id: string, ok = true) => sql(ok ? `UPDATE listings l SET status = 'LIVE', approved_at = now(), live_until = now() + interval '50 days', confirmed_at = now() WHERE id = $1` : `UPDATE listings SET status = 'REJECTED', reject_reason = 'The price is missing' WHERE id = $1`, [id]);

test('the bell: comes by itself, all and unread, a tap opens it, read; switching a kind off', { tag: '@pr' }, async ({ page }) => {
  test.setTimeout(60_000);
  const email = await seedMember('BROKER', 'ACTIVE', undefined, randomPhone());
  const [first, second] = [await seedListing(email, { area: 'Zanzarda Road' }), await seedListing(email, { area: 'Timbawadi' })];
  await loginAs(page, email);
  await expect(bell(page)).toBeVisible();
  // Without a refresh: the queue tells the open screen.
  await decide(first);
  await expect(bell(page, 1)).toBeVisible({ timeout: 10_000 });
  await decide(second, false);
  await expect(bell(page, 2)).toBeVisible({ timeout: 10_000 });
  await bell(page, 2).click();
  await expect(main(page).getByRole('region', { name: 'Today' }).getByRole('listitem')).toHaveCount(2);
  await main(page).getByRole('link', { name: 'Your property needs a change' }).click();
  await expect(page).toHaveURL(new RegExp(`/app/listings/${second}`));
  await expect(bell(page, 1)).toBeVisible();
  await page.goBack();
  await main(page).getByRole('button', { name: 'Unread', exact: true }).click();
  await expect(main(page).getByRole('listitem')).toHaveCount(1);
  await main(page).getByRole('button', { name: 'Mark all as read' }).click();
  await expect(main(page).getByText('You have read everything')).toBeVisible();
  await expect(bell(page)).toBeVisible();

  await main(page).getByRole('link', { name: 'Choose notifications' }).click();
  await expect(main(page).getByText('Always on')).toHaveCount(2);
  const properties = main(page).getByRole('switch', { name: 'Properties, projects and shop' });
  const kept = page.waitForResponse((r) => r.url().endsWith('/news/choices') && r.request().method() === 'POST');
  await properties.click();
  await expect(properties).toHaveAttribute('aria-checked', 'false');
  await kept;
  await page.reload();
  await expect(properties).toHaveAttribute('aria-checked', 'false');
  await decide(await seedListing(email));
  await page.goto('/app/notifications');
  await expect(main(page).getByRole('listitem')).toHaveCount(2);
});

test('the phone: "Turn on" on Home, the message arrives sealed, the phone shows it, a tap opens the page', { tag: '@pr' }, async ({ page, context, baseURL }) => {
  test.setTimeout(60_000);
  const push = new FakePush();
  await push.start();
  const address = push.phone('p1');
  await context.grantPermissions(['notifications']);
  // A test browser has no push company behind it: ours stands in. Everything else is real (worker, sealing, sending, showing).
  await page.addInitScript(({ endpoint, p256dh, auth }) => {
    const bytes = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)).buffer;
    let on = sessionStorage.getItem('test-push');
    const subscription = () => ({ endpoint, getKey: (name: string) => bytes(name === 'auth' ? auth : p256dh), options: { applicationServerKey: bytes(on ?? '') }, unsubscribe: () => ((on = null), Promise.resolve(true)) });
    PushManager.prototype.getSubscription = () => Promise.resolve(on ? (subscription() as never) : null);
    PushManager.prototype.subscribe = (options) => {
      on = btoa(String.fromCharCode(...new Uint8Array(options?.applicationServerKey as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      sessionStorage.setItem('test-push', on);
      return Promise.resolve(subscription() as never);
    };
    // Not asked yet, until the tap on "Turn on".
    let answer: NotificationPermission = on ? 'granted' : 'default';
    Object.defineProperty(Notification, 'permission', { get: () => answer });
    Notification.requestPermission = () => Promise.resolve((answer = 'granted'));
  }, address);
  const email = await seedMember('BROKER', 'ACTIVE', undefined, randomPhone());
  const listing = await seedListing(email);
  await loginAs(page, email);
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration('/'))?.active?.state)).toBe('activated');
  const strip = main(page).getByRole('region', { name: 'Get news on this phone' });
  await strip.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByText('Notifications are on', { exact: true })).toBeVisible();
  await expect(strip).toHaveCount(0);
  await expect.poll(() => push.texts('p1')).toEqual(['Notifications are on']);
  await decide(listing);
  await expect.poll(() => push.texts('p1'), { timeout: 10_000 }).toEqual(['Notifications are on', 'Your property is live']);

  // What the push company would hand to the phone now.
  const cdp = await context.newCDPSession(page);
  const versions = new Promise<string>((found) => cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => registrations[0] && found(registrations[0].registrationId)));
  await cdp.send('ServiceWorker.enable');
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: baseURL as string, registrationId: await versions, data: JSON.stringify(push.got.get('p1')?.[1]) });
  const shown = () => page.evaluate(async () => ((await (await navigator.serviceWorker.getRegistration('/'))?.getNotifications()) ?? []).map((n) => [n.title, n.body, (n.data as { link: string }).link]));
  await expect.poll(shown).toEqual([['Your property is live', 'Buyers can see it now.', `/app/listings/${listing}`]]);
  // The tap itself belongs to the phone; what the worker then tells the open app is the same message.
  await page.evaluate((link) => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'aangan:open', link } })), `/app/listings/${listing}`);
  await expect(page).toHaveURL(new RegExp(`/app/listings/${listing}`));

  await page.goto('/app/notifications/choose');
  const here = main(page).getByRole('switch', { name: 'Show notifications' });
  await expect(here).toHaveAttribute('aria-checked', 'true');
  await here.click();
  await expect(page.getByText('Notifications are off on this device')).toBeVisible();
  await expect(here).toHaveAttribute('aria-checked', 'false');
  await push.stop();
});

// Phase 10.2 (V4-11): every kind ON / OFF by Super Admin. One setting for the whole platform, so only one of the two browsers saves it.
test('Super Admin switches one kind off: reason, saved, nobody gets it; back to default', { tag: '@pr' }, async ({ page, browser }, info) => {
  test.setTimeout(90_000);
  await loginAsAdmin(page);
  await page.goto('/app/settings');
  await main(page).getByRole('link', { name: 'Notifications', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/settings\/news$/);
  const subject = main(page).getByRole('button', { name: /^Properties, projects and shop/ });
  await subject.click();
  const kind = main(page).getByRole('switch', { name: 'Your project needs a change' });
  await kind.click();
  await expect(subject).toContainText('1 of 10 off');
  await expect(main(page).getByText('Not saved yet: 1')).toBeVisible();
  if (info.project.name !== 'phone') {
    // Leaving with something not saved asks first.
    await page.goBack();
    const ask = page.getByRole('alertdialog', { name: 'Cancel this work?' });
    await ask.getByRole('button', { name: 'No' }).click();
    await expect(ask).toHaveCount(0);
    await expect(kind).toHaveAttribute('aria-checked', 'false');
    return;
  }
  const change = async (button: string) => {
    await main(page).getByRole('button', { name: button, exact: true }).click();
    const card = page.getByRole('dialog');
    await card.getByRole('textbox', { name: 'Reason' }).fill('Asked for by the members');
    await card.getByRole('button', { name: button, exact: true }).click();
    await expect(card).toHaveCount(0);
  };
  await change('Save');
  await page.reload();
  await expect(subject).toContainText('1 of 10 off');
  const kinds = async () => {
    const other = await browser.newContext();
    const his = await other.newPage();
    const email = await seedMember('BUILDER', 'ACTIVE', undefined, randomPhone());
    await sql(`SELECT app_tell(u.id, k, '/app/projects', NULL, NULL) FROM users u, unnest(ARRAY['LISTING.PROJECT_REFUSED', 'LISTING.PROJECT_LIVE']) k WHERE u.email = $1`, [email]);
    await loginAs(his, email);
    await his.goto('/app/notifications');
    await expect(his.getByRole('link', { name: 'Your project is live' })).toBeVisible();
    const n = await his.getByRole('main').getByRole('listitem').count();
    await other.close();
    return n;
  };
  expect(await kinds()).toBe(1);
  await change('Reset to default');
  await expect(main(page).getByText('These are the default settings.')).toBeVisible();
  expect(await kinds()).toBe(2);
});
