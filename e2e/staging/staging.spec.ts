import { gzipSync } from 'node:zlib';
import { expect, type Page, test } from '@playwright/test';

// Pages that exist now. Every phase adds its new pages here.
/** GET /my-plan of a business member without a plan (Phase 11.1). */
const NO_PLAN = { plan: null, free: null, next: null, last: null, numbers: [], features: null, waiting: 0 };
const PAGES = ['/', '/app/promote', '/app/settings/plans?of=places', '/app/featured?show=ads', '/app/settings/plans', '/app/settings/plans/broker/basic', '/app/settings/payment', '/app/settings/payment?show=check', '/app/payments', '/app/payments?show=paid', '/app/payments/00000000-0000-7000-8000-000000000001', '/app/notifications', '/app/notifications/choose', '/app/settings/login', '/app/settings/watch', '/app/settings/features', '/stopped', '/app/listings/check', '/app/banner', '/app/events', '/app/featured', '/events', '/events?kind=EXPO', '/app/tickets', '/explore', '/directory', '/about', '/properties', '/projects', '/projects?type=PLOTTING', '/login', '/register', '/design', '/app', '/app/company', '/app/shop', '/app/services', '/app/services?add=1', '/app/old-work', '/app/ratings', '/app/settings/shops', '/app/my-tickets', '/app/my-tickets/00000000-0000-7000-8000-000000000001', '/directory?show=vendors', '/home-setup', '/app/home-setup', '/app/team', '/app/enquiries/add', '/app/visits', '/app/projects', '/app/projects?show=WAITING', '/app/projects/add', '/app/projects/00000000-0000-7000-8000-000000000001', '/app/projects/00000000-0000-7000-8000-000000000001/edit', '/app/projects/00000000-0000-7000-8000-000000000001/units', '/app/projects/00000000-0000-7000-8000-000000000001/units/add', '/app/projects/00000000-0000-7000-8000-000000000001/brokers', '/app/projects/00000000-0000-7000-8000-000000000001/vendors', '/app/projects/00000000-0000-7000-8000-000000000001/open', '/app/brokers', '/app/customers', '/app/customers?due=1', '/app/customers/add', '/app/customers/00000000-0000-7000-8000-000000000001', '/app/customers/00000000-0000-7000-8000-000000000001/edit', '/app/customers/00000000-0000-7000-8000-000000000001/send', '/app/deals', '/app/deals/commission', '/app/deals/calculator', '/app/deals/add', '/app/deals/00000000-0000-7000-8000-000000000001', '/app/deals/00000000-0000-7000-8000-000000000001/edit', '/app/diary', '/app/diary/contacts', '/app/diary/contacts/import', '/app/diary/contacts/00000000-0000-7000-8000-000000000001', '/app/diary/property', '/app/diary/property/add', '/app/diary/property/00000000-0000-7000-8000-000000000001', '/app/diary/property/00000000-0000-7000-8000-000000000001/edit', '/app/diary/files', '/app/plan', '/app/plan/00000000-0000-7000-8000-000000000001', '/app/settings', '/app/settings/policy', '/app/settings/policy/preview', '/app/account', '/app/members', '/app/members/00000000-0000-7000-8000-000000000001', '/app/approvals', '/terms', '/privacy', '/lock', '/invite', '/app/settings/demo', '/app/settings/security', '/app/settings/team', '/app/settings/activity', '/app/settings/staff', '/app/settings/staff/new', '/app/settings/phones', '/app/settings/rera', '/app/settings/lists', '/app/settings/lists/new', '/app/settings/listings', '/app/settings/map', '/app/settings/news', '/app/settings/branding', '/app/settings/website', '/app/settings/texts', '/app/settings/messages', '/app/settings/deletions', '/app/settings/download', '/app/listings', '/app/listings?show=WAITING', '/app/search', '/app/todo', '/app/switch-panel', '/app/find', '/app/find/vendors/00000000-0000-7000-8000-000000000001', '/app/find?for=RENT', '/app/saved', '/app/enquiries', '/app/enquiries/00000000-0000-7000-8000-000000000001', '/app/enquiries/asked', '/app/enquiries/asked/00000000-0000-7000-8000-000000000001', '/app/requirements', '/app/requirements/add', '/app/loan', '/app/papers', '/app/friends', '/app/help', '/app/listings?show=REPORTED', '/register?ref=ABCDEFGHJK', '/app/agreements', '/app/agreements/00000000-0000-7000-8000-000000000001', '/app/with-broker', '/app/with-broker/00000000-0000-7000-8000-000000000001', '/app/add-for', '/app/add-for/ABCDEFGH', '/directory?show=VENDORS', '/app/profile', '/app/given', '/app/network', '/app/network/00000000-0000-7000-8000-000000000001', '/app/network/projects/00000000-0000-7000-8000-000000000001', '/app/network/put', '/app/network/put/00000000-0000-7000-8000-000000000001', '/app/reports'];
// API answers that are right even though they are not 2xx. Empty now: the web asks "who is logged in" through the
// always-200 /auth/session, so a logged-out visit has no 401 (and no console error). Add an entry only with a reason.
const EXPECTED_NOT_2XX: RegExp[] = [];

interface Watch {
  api: string[];
  errors: string[];
}

// When a card closes or a field is empty again, the page steps back over its own marks in the history (apps/web/src/lib/unfinished.ts). An address
// opened in that very moment is overtaken by the step (net::ERR_ABORTED), so first let it finish. Work that stays open never ends: a short look only.
test.beforeEach(({ page }) => {
  const go = page.goto.bind(page);
  page.goto = async (...to) => {
    await page.waitForFunction(() => [undefined, null, 10].includes((window.history.state as { aanganWork?: number } | null)?.aanganWork), undefined, { timeout: 800 }).catch(() => undefined);
    return go(...to);
  };
});

/** Records every /api/v1 answer and every console error of OUR pages (Cloudflare's own iframe is not ours). */
function watch(page: Page, origin: string): Watch {
  const w: Watch = { api: [], errors: [] };
  page.on('response', (res) => {
    const url = res.url();
    if (!url.startsWith(`${origin}/api/v1/`)) return;
    const path = url.slice(origin.length).split('?')[0] ?? url;
    const ok = res.status() < 300 || EXPECTED_NOT_2XX.some((re) => re.test(path));
    if (!ok) w.api.push(`${res.request().method()} ${path} -> ${res.status()}`);
  });
  page.on('response', (res) => {
    if (res.url().startsWith(origin) && res.status() >= 400 && !res.url().includes('/api/v1/')) {
      w.errors.push(`${res.status()} ${res.url().slice(origin.length)}`);
    }
  });
  page.on('console', (msg) => {
    const where = msg.location().url;
    if (msg.type() === 'error' && (where === '' || where.startsWith(origin))) w.errors.push(msg.text().slice(0, 200));
  });
  page.on('pageerror', (err) => w.errors.push(`page error: ${err.message.slice(0, 200)}`));
  return w;
}

/** Home of a broker who earned something: six months, two enquiries, no property that is Live. */
const BROKER_BOARD = {
  period: 'month', year: 2026, since: 2025, earned: [106_000, 52_000], points: [0, 116_000, 32_000, 84_000, 52_000, 106_000].map((amount, i) => ({ day: `2026-${String(7 + i).padStart(2, '0')}-01`, amount })),
  stats: { enquiries: [3, 1], visits: [2, 2], listings: [4, 5], deals: [8, 2] }, fees: { total: 440_500, came: 235_000 }, recent: [], top: null,
};

const LAST_MONTHS = ['2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01'];
const VENDOR_BOARD = { months: LAST_MONTHS.map((month) => ({ month, n: 0 })), latest: [], works: { items: [], total: 0 }, stars: { n: 0, stars: null }, shop: { services: 0, photos: 0, videos: 0, badge: { verified: null, waiting: null, refused: null } } };
const NO_STARS = { n: 0, stars: null, spread: [], points: [] };
const NO_SHOP = { publicId: null, name: null, city: 'Junagadh', address: null, opensAt: null, closesAt: null, closedDays: [], photo: null, picture: null, categoryIds: [], areaIds: [], categories: [], areas: [], badge: { verified: null, waiting: null, refused: null } };

// Menu and Home show how many enquiries (Phase 3.7) and agreements (3.9) wait: the made-up members of these tests have none, and no broker.
test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/enquiries/numbers', (r) => r.fulfill({ json: { in: 0, out: 0 } }));
  // The bell of every screen (Phase 10.1): nothing new.
  await page.route('**/api/v1/news/numbers', (r) => r.fulfill({ json: { unread: 0, key: '', device: null } }));
  // Home of staff (Phase 9.11): only its pages.
  await page.route('**/api/v1/staff/today', (r) => r.fulfill({ json: { todo: null, mine: null, team: null } }));
  // Help on every screen of a member (Phase 9.2): no new answer.
  await page.route('**/api/v1/my-plan/choices', (r) => r.fulfill({ json: [] }));
  // Paying for a plan (Phase 11.4): not open yet, and nothing waits.
  await page.route('**/api/v1/my-bills/now', (r) => r.fulfill({ json: { open: false, waiting: null } }));
  // "My bills" on the page of the plan (Phase 11.7): none.
  await page.route('**/api/v1/my-bills?*', (r) => r.fulfill({ json: { items: [], nextCursor: null, total: 0 } }));
  await page.route('**/api/v1/my-tickets/numbers', (r) => r.fulfill({ json: { unread: 0 } }));
  await page.route('**/api/v1/help-articles?*', (r) => r.fulfill({ json: ['FIND', 'PROPERTY', 'MONEY'].map((topic, i) => ({ id: `00000000-0000-4000-8000-00000000000${i}`, topic, question: 'How do I ask about a property?', answer: 'Open it and tap "Ask".', video: null })) }));
  await page.route('**/api/v1/agreements/numbers', (r) => r.fulfill({ json: { waiting: 0 } }));
  await page.route('**/api/v1/my-listings/*/broker', (r) => r.fulfill({ json: { agreement: null } }));
  // The numbers of a customer's Home (Phase 3.10).
  await page.route('**/api/v1/customer/home', (r) => r.fulfill({ json: NO_BOARD }));
  // A broker's customers (Phase 5.3): nothing to do today.
  await page.route('**/api/v1/broker/customers/number', (r) => r.fulfill({ json: { today: 0 } }));
  // With which other brokers a broker's property stands (Phase 5.6): none.
  await page.route('**/api/v1/my-listings/*/brokers', (r) => r.fulfill({ json: { items: [] } }));
  await page.route('**/api/v1/broker/customers/day', (r) => r.fulfill({ json: { calls: [], callsTotal: 0, notes: [], visits: [] } }));
  // The shop of a vendor (Phase 8.1): nothing filled in yet.
  await page.route('**/api/v1/vendor/shop', (r) => r.fulfill({ json: NO_SHOP }));
  await page.route('**/api/v1/vendor/services?*', (r) => r.fulfill({ json: { items: [], total: 0 } }));
  await page.route('**/api/v1/vendor/work', (r) => r.fulfill({ json: { files: [], videoMinutes: 4 } }));
  await page.route('**/api/v1/vendor/shop/stars', (r) => r.fulfill({ json: NO_STARS }));
  // The dashboard of a vendor (Phase 8.8): a new shop.
  await page.route('**/api/v1/vendor/dashboard', (r) => r.fulfill({ json: VENDOR_BOARD }));
  // Shops near a property (Phase 8.6): none.
  await page.route('**/api/v1/site/properties/*/services', (r) => r.fulfill({ json: { city: null, items: [], setup: false } }));
  // The dashboard of a broker (Phase 5.9).
  await page.route('**/api/v1/broker/dashboard?*', (r) => r.fulfill({ json: BROKER_BOARD }));
});

test('API and website are Live with the newest version, health ok', async ({ request, baseURL }) => {
  const ready = await request.get(`${baseURL}/api/v1/health/ready`);
  expect(ready.status()).toBe(200);
  const body = (await ready.json()) as { status: string; database: string; version: string; captcha: string; email: string; translation: string; storage: string };
  // Hourly provider check (owner rule 16 Dec): the live Turnstile and Brevo keys work.
  expect(body).toMatchObject({ status: 'ok', database: 'ok', captcha: 'ok', email: 'ok' });
  // Translation (Gemini): off until the owner has set the key; a key that is refused is a problem.
  expect(['ok', 'off']).toContain(body.translation);
  // Photos, videos and PDFs: the storage takes our keys and our bucket is there (Phase 3.3).
  expect(body.storage).toBe('ok');
  if (process.env.EXPECT_VERSION) expect(process.env.EXPECT_VERSION.startsWith(body.version)).toBe(true);
  const web = (await (await request.get(`${baseURL}/app-version`)).json()) as { version: string };
  if (process.env.EXPECT_WEB_VERSION) expect(process.env.EXPECT_WEB_VERSION.startsWith(web.version)).toBe(true);
  expect((await request.get(`${baseURL}/favicon.ico`)).status()).toBe(200);
});

// Rate limit (V5-24, owner rule 16 Dec, CGNAT update): in India thousands of Jio / Airtel / VI / BSNL users share one IP,
// so the per-IP limit is very loose and the real limit is per account / email. 40 quick Send OTP tries from one IP are
// therefore never blocked (an empty body is enough: 400, no email is sent). The 429 itself is tested in the API tests.
test('rate limit: one shared IP (CGNAT) is not blocked by 40 quick Send OTP tries', async ({ request, baseURL }) => {
  const codes = await Promise.all(
    Array.from({ length: 40 }, () => request.post(`${baseURL}/api/v1/otp/email/send`, { data: {} }).then((r) => r.status())),
  );
  expect(codes.filter((c) => c === 429)).toEqual([]);
  expect(new Set(codes)).toEqual(new Set([400]));
});

// Validation rule (V5-28): the server never trusts the page; a wrong email is refused with 400 before anything else.
// Phase 1.6: the Google keys work (hourly check) and the callback route answers through the website (rewrite).
// A robot cannot pass the real captcha or log in to Google, so the full flow is covered by the E2E with the test stand-in.
test('Google login: keys accepted by Google; a callback without this browser\'s flow goes back to /login with a message', async ({ page, request, baseURL }) => {
  const ready = (await (await request.get(`${baseURL}/api/v1/health/ready`)).json()) as { google?: string };
  expect(ready.google).toBe('ok');
  await page.goto(`${baseURL}/api/v1/auth/google/callback?state=x&code=y`);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('alert').filter({ hasText: 'Google' })).toHaveText(
    'Google login failed. Try again.',
  );
});

test('validation: the API refuses a wrong email', async ({ request, baseURL }) => {
  const res = await request.post(`${baseURL}/api/v1/otp/email/send`, {
    data: { email: 'ramesh@gmail', purpose: 'login', locale: 'en', captchaToken: 'x' },
  });
  expect(res.status()).toBe(400);
  // The website's own requests get a normal refusal as 200 + refused (no red console line, owner 16 Dec).
  const soft = await request.post(`${baseURL}/api/v1/auth/register/check`, {
    headers: { 'X-Aangan-Answer': 'soft' },
    data: { email: 'ramesh@gmail.com' },
  });
  expect(soft.status()).toBe(200);
  expect(await soft.json()).toMatchObject({ statusCode: 400, code: 'EMAIL_NOT_VERIFIED', refused: true });
});

// Phase 1.8: the pending / demo-ended / blocked screens ask for Aangan's support number (public, may be empty).
test('support contact: answers 200 with phone and whatsapp (a number or null)', async ({ request, baseURL }) => {
  const res = await request.get(`${baseURL}/api/v1/support/contact`);
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { phone: string | null; whatsapp: string | null };
  for (const value of [body.phone, body.whatsapp]) expect(value === null || /^\+91[6-9]\d{9}$/.test(value)).toBe(true);
});

// Phase 4.1, the public website: the answer has only what everybody may see; "Contact us" refuses a wrong message (none is sent).
test('website: newest properties without a word about the owner, not for Google yet, Contact us refuses a wrong message', async ({ page, request, baseURL }) => {
  const res = await request.get(`${baseURL}/api/v1/site/home`);
  expect(res.status()).toBe(200);
  expect(res.headers()['cache-control']).toContain('no-store');
  const body = (await res.json()) as { newest: Record<string, unknown>[]; types: unknown[] };
  expect(body.types.length).toBeGreaterThan(0);
  for (const line of body.newest) for (const secret of ['ownerId', 'owner', 'phone', 'email', 'address', 'lat', 'lng', 'survey', 'surveyNo']) expect(Object.keys(line)).not.toContain(secret);
  expect((await request.get(`${baseURL}/`)).headers()['x-robots-tag']).toContain('noindex');
  expect((await request.post(`${baseURL}/api/v1/site/message`, { data: { name: 'R2', phone: '123', text: '', captchaToken: 'x' } })).status()).toBe(400);
  const w = watch(page, baseURL ?? '');
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Find your home, plot, land or shop');
  await expect(page.getByRole('heading', { name: 'New properties' })).toHaveCount(body.newest.length ? 1 : 0);
  const menu = page.getByRole('navigation', { name: 'Main menu' }).filter({ visible: true });
  for (const [link, title] of [['Explore', 'Why Aangan'], ['Directory', 'Directory'], ['About', 'About Aangan'], ['Properties', 'properties for Buy']] as const) {
    await menu.getByRole('link', { name: link }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  }
  await page.goto('/about');
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 4.2: search and list. Only questions: nothing is written.
test('website: search, kind, order, rent, More filters; 20 on a page; wrong questions refused; no console error', async ({ page, request, baseURL }) => {
  const api = `${baseURL}/api/v1/site/properties`;
  const res = await request.get(`${api}?purpose=SELL`);
  expect(res.status()).toBe(200);
  expect(res.headers()['cache-control']).toContain('no-store');
  const body = (await res.json()) as { items: Record<string, unknown>[]; total: number };
  expect(body.items.length).toBe(Math.min(20, body.total));
  for (const line of body.items) for (const secret of ['ownerId', 'owner', 'phone', 'email', 'address', 'pincode', 'lat', 'lng', 'survey']) expect(Object.keys(line)).not.toContain(secret);
  for (const wrong of ['purpose=SELL&limit=100', 'purpose=GIFT', 'purpose=SELL&ownerId=1']) expect((await request.get(`${api}?${wrong}`)).status()).toBe(400);
  expect((await request.get(`${api}?purpose=SELL&q=Junagadh%20362001`)).status()).toBe(200);
  expect(((await (await request.get(`${baseURL}/api/v1/site/places`)).json()) as unknown[]).length).toBeGreaterThan(0);
  const w = watch(page, baseURL ?? '');
  await page.goto('/properties');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('properties for Buy');
  await page.getByLabel('Sort').selectOption({ label: 'Price: low to high' });
  await expect(page).toHaveURL(/sort=CHEAP/);
  await page.getByRole('group', { name: 'Property type' }).getByRole('button', { name: 'Flat', exact: true }).dispatchEvent('click');
  await expect(page).toHaveURL(/type=/);
  await page.getByRole('button', { name: 'More filters' }).click();
  const card = page.getByRole('dialog', { name: 'More filters' });
  await card.getByLabel('City or area').fill('zzzz');
  await card.getByRole('button', { name: 'Show', exact: true }).click();
  await expect(page.getByText('Nothing found')).toBeVisible();
  await page.getByRole('button', { name: 'Rent', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('properties for Rent');
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 4.3: the map. Its pictures come from OpenStreetMap or the company Super Admin chose.
test('website: map view; only circles of 500 m; wrong questions refused; no console error', async ({ page, request, baseURL }) => {
  const api = `${baseURL}/api/v1/site`;
  const res = await request.get(`${api}/map?purpose=SELL`);
  expect(res.status()).toBe(200);
  expect(res.headers()['cache-control']).toContain('no-store');
  const body = (await res.json()) as { placed: number; spots: { lat: number; lng: number; metres: number; items: Record<string, unknown>[] }[] };
  for (const spot of body.spots) {
    // The middle of a square of 0.005 degrees, never a pin.
    for (const n of [spot.lat, spot.lng]) expect(Math.abs(n * 200 - Math.round(n * 200))).toBeLessThan(1e-6);
    expect(spot.metres).toBe(500);
    for (const line of spot.items) expect(Object.keys(line).sort()).toEqual(['area', 'bhk', 'city', 'form', 'id', 'price', 'purpose', 'type', 'typeId']);
  }
  for (const wrong of ['purpose=SELL&limit=1000', 'purpose=SELL&ownerId=1']) expect((await request.get(`${api}/map?${wrong}`)).status()).toBe(400);
  const total = ((await (await request.get(`${api}/properties?purpose=SELL`)).json()) as { total: number }).total;
  const w = watch(page, baseURL ?? '');
  await page.goto('/properties?for=SELL&view=map');
  await expect(page.getByRole('button', { name: 'Map', exact: true })).toHaveAttribute('aria-pressed', 'true');
  if (total) {
    await expect(page.locator('.leaflet-container')).toBeVisible();
    if (body.spots.length) await expect(page.locator('.leaflet-marker-icon button').first()).toBeVisible();
  }
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await expect(page).not.toHaveURL(/view=map/);
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 4.4: the page of a property. Only looks: nothing is written.
test('website: page of a property; no owner, address, pin or paper in it; its photo for WhatsApp; gone = 404; no console error', async ({ page, request, baseURL }) => {
  const api = `${baseURL}/api/v1/site/properties`;
  const nobody = '00000000-0000-7000-8000-000000000001';
  const gone = await request.get(`${api}/${nobody}`);
  expect([gone.status(), ((await gone.json()) as { code: string }).code]).toEqual([404, 'LISTING_GONE']);
  expect((await request.get(`${api}/1`)).status()).toBe(400);
  expect((await request.get(`${api}/${nobody}/photo`)).status()).toBe(404);
  expect((await request.get(`${baseURL}/property/${nobody}`)).status()).toBe(404);
  const { items } = (await (await request.get(`${api}?purpose=SELL`)).json()) as { items: { id: string; cover: string | null }[] };
  const w = watch(page, baseURL ?? '');
  for (const { id, cover } of items.slice(0, 2)) {
    const res = await request.get(`${api}/${id}`);
    expect(res.headers()['cache-control']).toContain('no-store');
    const body = (await res.json()) as { files: { kind: string }[]; near: { metres: number } | null };
    for (const secret of ['ownerId', 'owner', 'name', 'phone', 'email', 'address', 'pincode', 'lat', 'lng', 'pin', 'survey', 'broker', 'asked']) expect(Object.keys(body)).not.toContain(secret);
    expect(body.files.filter((f) => f.kind === 'PDF')).toEqual([]);
    await page.goto(`/property/${id}`);
    await expect(page.getByRole('link', { name: 'Send enquiry' })).toHaveAttribute('href', `/app/find/${id}`);
    await expect(page.getByText('Name and number after you log in')).toBeVisible();
    if (body.near) await expect(page.locator('.leaflet-container')).toBeVisible();
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /./);
    if (!cover) continue;
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', `${baseURL}/api/v1/site/properties/${id}/photo`);
    const photo = await request.get(`${api}/${id}/photo`);
    expect([photo.status(), photo.headers()['content-type']]).toEqual([200, 'image/jpeg']);
    await page.getByRole('button', { name: 'Photo 1' }).first().click();
    await page.getByRole('button', { name: 'Make bigger' }).click();
    await expect(page.getByRole('button', { name: 'Make smaller' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  // Phase 4.5: no number without a login; what was tapped waits for it.
  const [first] = items;
  if (first) {
    await page.goto(`/property/${first.id}`);
    await page.getByRole('link', { name: 'Call', exact: true }).click();
    await expect(page).toHaveURL(/\/login$/, { timeout: 20_000 });
    expect(await page.evaluate(() => [sessionStorage.getItem('aangan:then'), sessionStorage.getItem('aangan:tapped')])).toEqual([`/app/find/${first.id}`, `${first.id} number`]);
    expect((await request.post(`${baseURL}/api/v1/enquiries`, { data: { listingId: first.id }, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status()).toBe(401);
    expect((await request.get(`${baseURL}/api/v1/properties/${first.id}`)).status()).toBe(401);
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

test('speed and Google: the pages are light; photos stay near the visitor; the test link is not in Google', async ({ request, baseURL }) => {
  for (const path of ['/', '/properties?for=SELL', '/about', '/login']) {
    const res = await request.get(`${baseURL}${path}`);
    expect(res.headers()['x-robots-tag']).toContain('noindex');
    const page = await res.body();
    // Before the texts of the panels were taken out it was 128 KB and more, on every page.
    if (path === '/about' || path === '/login') expect(page.length / 1024, path).toBeLessThan(100);
    // What travels to the phone, however many properties and events are on it (the budget of speed.spec.ts).
    expect(gzipSync(page).length / 1024, path).toBeLessThan(35);
  }
  expect((await request.get(`${baseURL}/sitemap.xml`)).status()).toBe(404);
  expect(await (await request.get(`${baseURL}/robots.txt`)).text()).not.toContain('Sitemap');
  const { items } = (await (await request.get(`${baseURL}/api/v1/site/properties?purpose=SELL`)).json()) as { items: { cover: string | null }[] };
  const cover = items.find((i) => i.cover)?.cover;
  if (cover) expect((await request.get(`${baseURL}${cover}`)).headers()['content-type']).toBe('image/webp');
});

for (const path of PAGES) {
  test(`${path}: loads, no 404 links, no failed API call, no console error`, async ({ page, request, baseURL }) => {
    const origin = baseURL ?? '';
    const w = watch(page, origin);
    const res = await page.goto(path, { waitUntil: 'load' });
    expect(res?.status()).toBeLessThan(400);
    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
    const links = await page.locator('a[href^="/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
    for (const href of new Set(links)) expect((await request.get(`${origin}${href}`)).status(), href).toBeLessThan(400);
    expect(w.api).toEqual([]);
    expect(w.errors).toEqual([]);
  });
}

// Phase 1.9: Terms / Privacy are public pages with the real texts; the Settings API needs a login (a robot cannot pass the
// real captcha, so the logged-in Settings flows are covered by the E2E with the Turnstile test keys).
test('PWA: manifest + icons, service worker active, offline page, 404 page, version answers (Phase 1.11)', async ({ page, request, baseURL }) => {
  const w = watch(page, baseURL ?? '');
  const manifest = await request.get(`${baseURL}/manifest.webmanifest`);
  expect(manifest.status()).toBe(200);
  const body = (await manifest.json()) as { icons: { src: string }[]; display: string };
  expect(body.display).toBe('standalone');
  for (const icon of body.icons) expect((await request.get(`${baseURL}${icon.src}`)).status()).toBe(200);
  expect((await request.get(`${baseURL}/offline.html`)).status()).toBe(200);
  const live = (await (await request.get(`${baseURL}/app-version`)).json()) as { version: string; build: number };
  expect(live.version).not.toBe('dev');
  const policy = await request.get(`${baseURL}/api/v1/app/version-policy`);
  expect(policy.status()).toBe(200);
  expect(await policy.json()).toMatchObject({ minBuild: expect.any(Number), blocked: expect.any(Array) });

  // The service worker takes over, and with no internet a page shows the offline page instead of the browser's own error.
  await page.goto(`${baseURL}/login`);
  expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state)).toMatch(/^activat/);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await page.context().setOffline(true);
  await page.goto(`${baseURL}/login`).catch(() => undefined);
  await expect(page.getByRole('heading', { name: 'No internet' })).toBeVisible();
  // Internet back: the offline page opens the wanted page again by itself. Wait for it, so the next step does not race it.
  await page.context().setOffline(false);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible({ timeout: 20_000 });

  // 404 page: our own screen with a way back.
  const missing = await page.goto(`${baseURL}/no-such-page`);
  expect(missing?.status()).toBe(404);
  await expect(page.getByText('Page not found')).toBeVisible();
  await page.getByRole('link', { name: 'Go to home' }).click();
  await expect(page).toHaveURL(`${baseURL}/`);
  expect(w.api).toEqual([]);
});

test('terms + privacy pages open without login; Settings API answers 401 when logged out', async ({ page, request, baseURL }) => {
  const w = watch(page, baseURL as string);
  await page.goto('/terms');
  await expect(page.getByRole('heading', { level: 1, name: 'Terms & Conditions' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeVisible();
  await page.goto('/app/settings');
  await expect(page).toHaveURL(/\/login$/);
  for (const path of ['profile', 'devices', 'consent']) {
    expect((await request.get(`${baseURL}/api/v1/account/${path}`)).status()).toBe(401);
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 1.10: the "Aap nahi the?" page is public (the email link opens it); a login that is not half done has nothing to
// complete; a wrong lock link or a wrong 2FA step is refused in plain words, and the 2FA routes of Settings need a login.
test('lock page + authenticator routes: public ones answer plainly, member ones 401', async ({ page, request, baseURL }) => {
  const w = watch(page, baseURL as string);
  await page.goto('/lock');
  await expect(page.getByRole('heading', { level: 1, name: 'Lock your account?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Yes, lock my account' })).toBeDisabled();
  expect(((await (await request.get(`${baseURL}/api/v1/auth/2fa`)).json()) as { step: null }).step).toBeNull();
  const soft = { 'X-Aangan-Answer': 'soft', 'Content-Type': 'application/json' };
  const lock = await request.post(`${baseURL}/api/v1/auth/lock`, { headers: soft, data: { token: 'x'.repeat(60) } });
  expect(await lock.json()).toMatchObject({ refused: true, code: 'LOCK_LINK_INVALID' });
  const done = await request.post(`${baseURL}/api/v1/auth/2fa/complete`, { headers: soft, data: { code: '123456' } });
  expect(await done.json()).toMatchObject({ refused: true, code: 'TWO_FACTOR_EXPIRED' });
  for (const path of ['start', 'enable', 'disable', 'replace', 'backup-codes']) {
    expect((await request.post(`${baseURL}/api/v1/account/2fa/${path}`, { data: {} })).status()).toBe(401);
  }
  expect(w.errors).toEqual([]);
});

// Phase 1.11e: the email change routes are Live and need a login (the logged-in flow with real codes runs in the E2E with
// the test mail catcher; a robot cannot pass the real captcha here).
test('email change routes are Live and need a login', async ({ request, baseURL }) => {
  for (const path of ['send-old', 'verify-old', 'send-new', 'confirm']) {
    const res = await request.post(`${baseURL}/api/v1/account/email/${path}`, { data: {} });
    expect(res.status()).toBe(401);
    expect(((await res.json()) as { code?: string }).code).toBe('NOT_LOGGED_IN');
  }
});

// Phase 2.1 + 2.2: the Super Admin routes are Live and closed without a login (the logged-in flows need the real authenticator and
// captcha, so they run in the E2E with test keys).
test('Super Admin members / approvals: 401 without a login, the pages go to login', async ({ page, request, baseURL }) => {
  const id = '00000000-0000-4000-8000-000000000000';
  for (const path of ['members', 'members/summary', `members/${id}`, 'approvals', 'approvals/summary']) {
    expect((await request.get(`${baseURL}/api/v1/admin/${path}`)).status(), path).toBe(401);
  }
  for (const path of [...['approve', 'reject', 'suspend', 'block', 'restore'].map((a) => `members/${id}/${a}`), 'approvals/approve', '2fa/confirm', 'members/together', ...['logout', '2fa-reset', 'merge', `old-emails/${id}/give-back`, `old-emails/${id}/free`].map((a) => `members/${id}/${a}`)]) {
    expect((await request.post(`${baseURL}/api/v1/admin/${path}`, { data: {} })).status(), path).toBe(401);
  }
  for (const path of ['/app/members', `/app/members/${id}`, '/app/approvals', '/app/settings/policy', '/app/settings/policy/preview', `/app/settings/policy/${id}`]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});

// Phase 2.2a: the live Terms / Privacy come from the server in all three languages; changing them is only for Super Admin.
// The screens open with answers given here: a real publish on the live server would ask every member to agree again.
test('Terms / Privacy: live text in 3 languages; the editor needs a login', async ({ request, baseURL }) => {
  const live = await Promise.all(
    ['en', 'hi', 'gu'].map(async (locale) => {
      const res = await request.get(`${baseURL}/api/v1/policy?locale=${locale}`);
      expect(res.status()).toBe(200);
      return (await res.json()) as { number: number; version: string; terms: { heading: string; points: string[] }[]; privacy: { heading: string }[] };
    }),
  );
  for (const text of live) {
    expect(text.number).toBeGreaterThanOrEqual(2);
    expect(text.version).toBe(live[0]!.version);
    expect([text.terms.length, text.privacy.length]).toEqual([live[0]!.terms.length, live[0]!.privacy.length]);
    expect(text.terms.every((s) => s.heading !== '' && s.points.length > 0)).toBe(true);
  }
  expect(live[1]!.terms[0]!.heading).not.toBe(live[0]!.terms[0]!.heading);
  for (const path of ['policy', 'policy/versions', 'policy/versions/00000000-0000-4000-8000-000000000000']) {
    expect((await request.get(`${baseURL}/api/v1/admin/${path}`)).status(), path).toBe(401);
  }
  for (const path of ['policy/draft', 'policy/draft/translate', 'policy/draft/discard', 'policy/publish']) {
    expect((await request.post(`${baseURL}/api/v1/admin/${path}`, { data: {} })).status(), path).toBe(401);
  }
});

test('Super Admin: Terms / Privacy screens open: section, preview, old version; no console error', async ({ page, baseURL }) => {
  const w = watch(page, baseURL ?? '');
  const side = (heading: string) => ({ en: { heading, points: ['One', 'Two'] }, hi: { heading, points: ['One', 'Two'] }, gu: { heading, points: ['One', 'Two'] } });
  const live = { number: 2, publishedOn: '2026-12-12', texts: { terms: [side('About'), side('Money')], privacy: [side('Your data')] } };
  const draft = { rev: 1, savedAt: '2026-12-23T06:00:00Z', texts: { ...live.texts, terms: [side('About'), side('Payments')] } };
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id: '1', email: 'admin@example.com', fullName: 'Ramesh Patel', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20 } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  // The live line needs a real login (401 is its right answer to this pretended one); 204 = no line.
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/admin/policy', { live, draft });
  await give('/admin/policy/versions?*', { items: [{ id: 'v-2', number: 2, publishedOn: '2026-12-12', publishedAt: '2026-12-12T06:30:00Z', publishedBy: null }], total: 1, page: 1, pageSize: 20 });
  await give('/admin/policy/versions/v-2', live);
  await page.goto('/app/settings');
  await page.getByRole('link', { name: 'Edit Terms & Privacy' }).click();
  await expect(page.getByRole('heading', { name: 'Version 2 is live' })).toBeVisible();
  await page.getByRole('button', { name: /Payments/ }).click();
  const section = page.getByRole('dialog', { name: 'Section 2' });
  await expect(section.getByRole('button', { name: 'Save' })).toBeDisabled();
  // Phase 2.2b: "Automatic" = only English is written; by hand = all three.
  await expect(section.getByRole('textbox')).toHaveCount(2);
  await section.getByRole('radio', { name: /I write all three myself/ }).click();
  await expect(section.locator('textarea')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Preview and publish' }).click();
  await page.getByRole('button', { name: 'Publish version 3' }).click();
  await expect(page.getByRole('radio', { name: /All members agree again/ })).toBeChecked();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await page.getByRole('link', { name: /^Version 2 ·/ }).click();
  await expect(page.getByRole('heading', { name: '2. Money' })).toBeVisible();
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 2.3: demo control. A wrong invite code is refused in plain words; the Super Admin routes need a login; the screens
// open with answers given here (a robot cannot log in, and the live members are never touched).
test('Demo: invite code page, admin routes 401, the three tabs open; no console error', async ({ page, request, baseURL }) => {
  const w = watch(page, baseURL ?? '');
  const id = '00000000-0000-4000-8000-000000000000';
  for (const path of ['demo', 'demo/members', 'demo/apply', 'demo/invites']) expect((await request.get(`${baseURL}/api/v1/admin/${path}`)).status(), path).toBe(401);
  for (const path of ['demo/setting', 'demo/apply', 'demo/invites', `demo/invites/${id}/end`, `members/${id}/demo`]) {
    expect((await request.post(`${baseURL}/api/v1/admin/${path}`, { data: {} })).status(), path).toBe(401);
  }
  await page.goto('/invite');
  await page.getByLabel('Invite code').fill('aaaaa bbbbb');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('This code does not work.')).toBeVisible();
  // An invite link shows only its own role, chosen and fixed (owner rule 24/12/2026); without one all five.
  await page.route('**/api/v1/auth/invite', (r) => r.fulfill({ json: { role: 'VENDOR', days: 15 } }));
  await page.goto('/register?invite=ABCDEFGHJK');
  await expect(page.getByText('Your invite: Vendor, 15 days free demo')).toBeVisible();
  await expect(page.getByRole('radio')).toHaveCount(1);
  await expect(page.getByRole('radio', { name: /^Vendor/ })).toBeChecked();
  await page.goto('/register');
  await expect(page.getByRole('radio')).toHaveCount(5);

  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id: '1', email: 'admin@example.com', fullName: 'Ramesh Patel', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20 } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/admin/demo', {
    setting: { enabled: true, start: 'REGISTRATION', platformDays: 7, days: { BROKER: 7, BUILDER: 10, DEVELOPER: 10, VENDOR: 7 } },
    defaults: { enabled: true, start: 'REGISTRATION', platformDays: 7, days: { BROKER: 7, BUILDER: 10, DEVELOPER: 10, VENDOR: 7 } },
    summary: { running: 0, ending: 0, ended: 0, waiting: 0, hadDemo: 0, becameActive: 0 },
  });
  await give('/admin/demo/members?*', { items: [], total: 0, page: 1, pageSize: 20 });
  await give('/admin/demo/invites?*', { items: [], total: 0, page: 1, pageSize: 20 });
  await page.goto('/app/settings');
  // Super Admin's order (owner, 24/12/2026): Aangan control, Legal, Theme.
  await expect(page.getByRole('region', { name: 'Aangan control' })).toBeVisible();
  const names = await page.getByRole('main').getByRole('region').evaluateAll((all) => all.map((e) => e.getAttribute('aria-label')));
  // The install card is there only when this browser offers it.
  expect(names.filter((n) => ['Aangan control', 'Legal', 'Theme'].includes(n ?? ''))).toEqual(['Aangan control', 'Legal', 'Theme']);
  await page.getByRole('link', { name: 'Demo (free trial)' }).click();
  await expect(page.getByText('Members with a running demo come here.')).toBeVisible();
  await page.getByRole('button', { name: 'Rules' }).click();
  await expect(page.getByRole('radio', { name: /At the registration/ })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Save rules' })).toBeDisabled();
  await page.getByRole('button', { name: 'Invites' }).click();
  await expect(page.getByText('No invite yet')).toBeVisible();
  await page.getByRole('button', { name: 'New invite' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Make invite' })).toBeEnabled();
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 2.4: security settings, Super Admins, "Who changed what": closed without a login; the screens open with answers given
// here (nothing is changed on the live server).
test('Security, Super Admins, Who changed what: admin routes 401, the screens open; no console error', async ({ page, request, baseURL }) => {
  const w = watch(page, baseURL ?? '');
  const id = '00000000-0000-4000-8000-000000000000';
  for (const path of ['security', 'audit', 'team']) expect((await request.get(`${baseURL}/api/v1/admin/${path}`)).status(), path).toBe(401);
  for (const path of ['security/two-factor', 'security/devices', 'team/super-admins', `team/${id}/close`, `team/${id}/open`]) {
    expect((await request.post(`${baseURL}/api/v1/admin/${path}`, { data: {} })).status(), path).toBe(401);
  }
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const at = new Date().toISOString();
  await give('/auth/session', { member: { id, email: 'admin@example.com', fullName: 'Ramesh Patel', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20 } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/admin/security', {
    twoFactor: { CUSTOMER: false, BROKER: false, BUILDER: false, DEVELOPER: false, VENDOR: false },
    devices: { CUSTOMER: 2, BROKER: 3, BUILDER: 1, DEVELOPER: 1, VENDOR: 1 },
    defaults: {
      twoFactor: { CUSTOMER: false, BROKER: false, BUILDER: false, DEVELOPER: false, VENDOR: false },
      devices: { CUSTOMER: 2, BROKER: 1, BUILDER: 1, DEVELOPER: 1, VENDOR: 1 },
    },
  });
  await give('/admin/team?*', { items: [{ id, fullName: 'Ramesh Patel', email: 'admin@example.com', open: true, twoFactorOn: true, lastSeenAt: at, createdAt: at, me: true }], total: 1, nextCursor: null });
  await give('/admin/audit?*', {
    items: [{ id, at, action: 'member.suspend', by: { id, fullName: 'Ramesh Patel', role: 'SUPER_ADMIN' }, on: { id, fullName: 'Kiran Joshi', role: 'BROKER' }, reason: 'Wrong papers', facts: [] }],
    total: 1,
    nextCursor: null,
  });
  await page.goto('/app/settings');
  await page.getByRole('link', { name: 'Security' }).click();
  await page.getByRole('switch', { name: 'Broker' }).click();
  await expect(page.getByRole('region', { name: 'Two-step login' }).getByRole('button', { name: 'Save' })).toBeEnabled();
  // Owner, 24/12/2026: "Reset to default" says what goes back to what; Back in the middle of it asks, and the page stays.
  await expect(page.getByText('These are the default settings.')).toHaveCount(1);
  await page.getByRole('region', { name: 'Devices at the same time' }).getByRole('button', { name: 'Reset to default' }).click();
  const reset = page.getByRole('dialog', { name: 'Reset to default?' });
  await expect(reset.locator('dl > div')).toHaveCount(1);
  const question = page.getByRole('alertdialog', { name: 'Cancel this work?' });
  await page.goBack();
  await question.getByRole('button', { name: 'No, continue' }).click();
  await expect(reset).toBeVisible();
  await page.goBack();
  await question.getByRole('button', { name: 'Yes, cancel' }).click();
  await expect(reset).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Broker' })).toHaveAttribute('aria-checked', 'true');
  await page.goBack();
  await question.getByRole('button', { name: 'Yes, cancel' }).click();
  await expect(page).toHaveURL(/\/app\/settings$/);
  await page.goto('/app/settings/team');
  await expect(page.getByText('admin@example.com').last()).toBeVisible();
  await page.getByRole('button', { name: 'Add Super Admin' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Add Super Admin' })).toBeDisabled();
  await page.goto('/app/settings/activity');
  await expect(page.getByText('Suspended').filter({ visible: true }).first()).toBeVisible();
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 1200;
/** A button of one line of "Aangan control": in the row on a computer, in the card of the line on a phone (owner's design, 24/12/2026). */
async function act(page: Page, what: string, name: string): Promise<void> {
  if (!isPhone(page)) return page.getByRole('button', { name: `${what}: ${name}` }).click();
  await page.getByRole('button', { name: `View: ${name}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: what }).click();
}

// Phase 2.5: staff, staff roles, phone number changes: closed without a login; the screens open with answers given here.
test('Staff, roles, phone number changes: routes 401, the screens open; no console error', async ({ page, request, baseURL }) => {
  const w = watch(page, baseURL ?? '');
  const id = '00000000-0000-4000-8000-000000000000';
  for (const path of ['admin/staff', 'admin/staff-roles', 'admin/phone-changes']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['admin/staff', `admin/staff/${id}/role`, `admin/staff/${id}/two-factor-reset`, 'admin/staff-roles', `admin/staff-roles/${id}`, `admin/phone-changes/${id}/approve`, `admin/phone-changes/${id}/refuse`, 'account/phone/ask', 'account/phone/take-back']) {
    expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {} })).status(), path).toBe(401);
  }
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const at = new Date().toISOString();
  await give('/auth/session', { member: { id, email: 'admin@example.com', fullName: 'Ramesh Patel', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/admin/staff-roles', [{ id, key: 'support', name: 'Support Agent', scope: 'OWN', rights: ['members.phone'], people: 1, standard: { scope: 'OWN', rights: ['members.phone'] } }]);
  await give('/admin/staff?*', { items: [{ id, fullName: 'Meena Joshi', email: 'meena@example.com', open: true, twoFactorOn: true, lastSeenAt: at, createdAt: at, me: false, roleId: id }], total: 1, nextCursor: null });
  await give('/admin/phone-changes?*', {
    items: [{ id, fullName: 'Kiran Joshi', role: 'BROKER', status: 'ACTIVE', city: 'Junagadh', oldPhone: '+91 98123 45678', newPhone: '+91 98123 45679', askedAt: at, otherAccount: false, approved: null, decidedAt: null, decidedBy: null, reason: null }],
    total: 1,
    nextCursor: null,
  });
  await page.goto('/app/settings');
  await page.getByRole('link', { name: 'Staff', exact: true }).click();
  await act(page, 'Manage', 'Meena Joshi');
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Save' })).toBeDisabled();
  await page.keyboard.press('Escape');
  // A phone is back on the card of the person: X closes it.
  if (isPhone(page)) await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Roles' }).click();
  await page.getByRole('link', { name: /Support Agent/ }).click();
  await page.getByRole('checkbox', { name: 'Tickets', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
  await page.goto('/app/settings/phones');
  await act(page, 'Refuse', 'Kiran Joshi');
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Refuse' })).toBeDisabled();
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Owner's design of 24/12/2026 (design-reference/superadmin-control): tables on a computer (…-control), lines of one card on a phone (…-control-phone).
test('Aangan control: tables with the right columns on a computer; lines and the card in the middle on a phone; nothing wider than the screen', async ({ page, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  const id = '00000000-0000-4000-8000-000000000000';
  // The longest a time can be: "23/12/2026, 10:48 PM".
  const late = new Date(Date.now() - 5 * 86_400_000);
  late.setHours(22, 48);
  const at = late.toISOString();
  const list = (item: object) => ({ items: [item], total: 1, page: 1, pageSize: 20 });
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const who = { id, fullName: 'Rameshchandra Bhagvanjibhai Chudasama', role: 'DEVELOPER', status: 'ACTIVE', city: 'Surendranagar' };
  await give('/auth/session', { member: { id, email: 'admin@example.com', fullName: 'Ramesh Patel', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/admin/demo', {
    setting: { enabled: true, start: 'REGISTRATION', platformDays: 7, days: { BROKER: 7, BUILDER: 10, DEVELOPER: 10, VENDOR: 7 } },
    defaults: { enabled: true, start: 'REGISTRATION', platformDays: 7, days: { BROKER: 7, BUILDER: 10, DEVELOPER: 10, VENDOR: 7 } },
    summary: { running: 1, ending: 0, ended: 0, waiting: 0, hadDemo: 1, becameActive: 0 },
  });
  await give('/admin/demo/members?*', list({ ...who, status: 'DEMO', createdAt: at, demoDaysLeft: 365, suspendedUntil: null, emailVerified: true, phoneVerified: true, flags: [], rejected: false, email: 'rameshchandra.bhagvanjibhai@constructioncompany.example.com', demoEndsAt: at, ownDays: true }));
  await give('/admin/phone-changes?*', list({ ...who, oldPhone: '+91 98123 45678', newPhone: '+91 98123 45679', askedAt: at, otherAccount: true, approved: null, decidedAt: null, decidedBy: null, reason: null }));
  await give('/admin/rera?*', list({ ...who, number: 'PR/GJ/JUNAGADH/JUNAGADH/Others/RAA00001', askedAt: at, otherAccount: true, outcome: null, decidedAt: null, decidedBy: null, reason: null }));
  await give('/admin/shops?*', list({ ...who, role: 'VENDOR', number: 'Shree Kala Interiors, Furniture and Modular Kitchens, 204, Second floor, Station Road Shopping Centre', askedAt: at, otherAccount: true, outcome: null, decidedAt: null, decidedBy: null, reason: null, canGiveAgain: false, shop: { id, phone: '+919800000000', categories: [{ en: 'Interior designer', hi: 'इंटीरियर डिज़ाइनर', gu: 'ઇન્ટીરિયર ડિઝાઇનર' }] } }));
  await give('/admin/lists?*', list({ id, kind: 'PROPERTY', en: 'Bungalow', hi: 'बंगला', gu: 'બંગલો', shown: false, areas: 0 }));
  await give('/admin/staff-roles', [{ id, key: 'support', name: 'Support Agent', scope: 'OWN', rights: ['members.phone'], people: 1, standard: { scope: 'OWN', rights: ['members.phone'] } }]);
  const person = { id, fullName: who.fullName, email: 'rameshchandra.chudasama@construction.example.com', open: true, twoFactorOn: false, lastSeenAt: null, createdAt: at, me: false, roleId: id };
  await give('/admin/staff?*', list(person));
  await give('/admin/team?*', list(person));
  const SCREENS: [string, string[]][] = [
    ['demo', ['Member', 'Role', 'City', 'Status', 'Demo ends', 'Action']],
    ['phones', ['Member', 'Role', 'City', 'Now and new number', 'Asked', 'Status', 'Action']],
    ['rera', ['Member', 'City', 'RERA number', 'Asked', 'Status', 'Action']],
    ['shops', ['Member', 'Shop', 'Phone', 'Asked', 'Status', 'Action']],
    ['lists', ['Property type', 'Hindi', 'Gujarati', 'Action']],
    ['staff', ['Person', 'Role', 'Last used', 'Since', 'Status', 'Action']],
    ['team', ['Person', 'Last used', 'Since', 'Status', 'Action']],
  ];
  // Phone: the buttons in the card, with X.
  const PARTS: Record<string, number> = { demo: 2, phones: 3, rera: 3, shops: 3, lists: 3, staff: 2, team: 2 };
  const wide = info.project.name === 'desktop';
  for (const width of wide ? [1280, 1200] : [360]) {
    await page.setViewportSize({ width, height: 800 });
    for (const [path, columns] of SCREENS) {
      await page.goto(`/app/settings/${path}`);
      if (wide) await expect(page.getByRole('columnheader')).toHaveText(columns);
      else {
        await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1);
        await page.getByRole('button', { name: /^View: / }).click();
        await expect(page.getByRole('dialog').getByRole('button')).toHaveCount(PARTS[path] ?? 0);
        // The page behind an open card does not scroll (owner rule 24/12/2026).
        const overflow = () => page.evaluate(() => getComputedStyle(document.documentElement).overflowY);
        expect(await overflow()).toBe('hidden');
        // A card that only shows something: Back closes only it, the page stays (owner, 24/12/2026).
        await page.goBack();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(page.getByRole('alertdialog')).toHaveCount(0);
        await expect(page).toHaveURL(new RegExp(`/app/settings/${path}$`));
        expect(await overflow()).toBe('visible');
        // The floating bottom bar stands 14px above the end of the screen, also when the page is longer than its content (owner, 24/12/2026).
        await page.evaluate(() => ((document.body.style.paddingBottom = '56px'), scrollTo(0, 9999)));
        const bar = await page.getByRole('navigation', { name: 'Bottom menu' }).boundingBox();
        expect(Math.round((bar?.y ?? 0) + (bar?.height ?? 0)), `${path}: bottom bar`).toBe(786);
      }
      await expect(page.getByRole('table')).toHaveCount(wide ? 1 : 0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${path} at ${width}`).toBe(true);
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 1.12: security headers, request ID, live line through the door of the server, idempotency.
test('strict CSP with a fresh nonce on every page; request ID on API answers', async ({ request, baseURL }) => {
  const a = (await request.get(`${baseURL}/login`)).headers()['content-security-policy'] ?? '';
  const b = (await request.get(`${baseURL}/login`)).headers()['content-security-policy'] ?? '';
  expect(a).toContain("'strict-dynamic'");
  expect(a).toContain("frame-ancestors 'none'");
  expect(a).toContain('upgrade-insecure-requests');
  expect(a).not.toContain('unsafe-eval');
  expect(/'nonce-([^']+)'/.exec(a)?.[1]).not.toBe(/'nonce-([^']+)'/.exec(b)?.[1]);
  const api = await request.get(`${baseURL}/api/v1/health`);
  expect(api.headers()['x-request-id']).toBeTruthy();
});

test('live line: events stream through the website proxy at once (probe), the member line needs a login', async ({ page, request, baseURL }) => {
  expect((await request.get(`${baseURL}/api/v1/live`)).status()).toBe(401);
  await page.goto(`${baseURL}/terms`);
  const times = await page.evaluate(
    () =>
      new Promise<{ ready: number; done: number }>((resolve, reject) => {
        const started = performance.now();
        const line = new EventSource('/api/v1/live/probe');
        let ready = -1;
        line.addEventListener('ready', () => (ready = performance.now() - started));
        line.addEventListener('done', () => {
          line.close();
          resolve({ ready, done: performance.now() - started });
        });
        setTimeout(() => reject(new Error('no events')), 20_000);
      }),
  );
  // "ready" must come well before "done" (3 s apart on the server); a collecting proxy would give both together.
  expect(times.ready).toBeGreaterThanOrEqual(0);
  expect(times.done - times.ready).toBeGreaterThan(2000);
});

test('changing account routes take an Idempotency-Key and still need a login', async ({ request, baseURL }) => {
  const res = await request.post(`${baseURL}/api/v1/account/data-request`, { headers: { 'Idempotency-Key': crypto.randomUUID() } });
  expect(res.status()).toBe(401);
});

test('login: every button works; security check box shows', async ({ page, baseURL }) => {
  const w = watch(page, baseURL ?? '');
  await page.goto('/login');
  const card = page.locator('form').filter({ has: page.getByRole('heading', { level: 1 }) });
  // Security check: Cloudflare's box (or, if it cannot load, the "Check again" button) is on the page.
  await expect(card.locator('input[name="cf-turnstile-response"], button:has-text("Check again")').first()).toBeAttached({
    timeout: 20_000,
  });
  // Its box opens a moment later and moves the card down; a robot's tap in that very moment is lost. Wait for the open box.
  await expect
    .poll(
      () => card.evaluate((el) => el.textContent?.includes('Check again') || (el.querySelector('input[name="cf-turnstile-response"]')?.parentElement?.offsetHeight ?? 0) > 50),
      { timeout: 20_000 },
    )
    .toBe(true);
  // Validation rule (V5-28): Send OTP stays off until the email is right; the hint shows under the field after leaving it.
  const email = card.getByLabel('Email');
  const send = card.getByRole('button', { name: 'Send OTP' });
  await expect(send).toBeDisabled();
  await email.fill('ramesh@gmail');
  await email.blur();
  await expect(card.locator('#email-hint')).toHaveText('Enter a correct email, e.g. ramesh@gmail.com');
  await expect(send).toBeDisabled();
  await email.fill('ramesh@gmail.com');
  await expect(card.locator('#email-hint')).toHaveCount(0);
  await email.fill('');
  await expect(card.getByRole('link', { name: 'Create account' })).toHaveAttribute('href', '/register');
  const remember = page.getByRole('checkbox', { name: 'Remember me' });
  await page.getByText('Remember me', { exact: true }).click();
  await expect(remember).toHaveAttribute('aria-checked', 'false');
  await remember.click();
  await expect(remember).toHaveAttribute('aria-checked', 'true');
  for (const name of ['Terms & Conditions', 'Privacy Policy']) {
    await page.getByRole('button', { name }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
  }
  await page.getByRole('button', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Language' }).click();
  await page.getByRole('menuitemradio', { name: /हिंदी/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Welcome back');
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 2.6: categories and cities, RERA badge: closed without a login; the screens open with answers given here.
test('Categories and cities, RERA numbers: routes 401, the screens open; no console error', async ({ page, request, baseURL }) => {
  const w = watch(page, baseURL ?? '');
  const id = '00000000-0000-4000-8000-000000000000';
  for (const path of ['admin/lists?kind=CITY', `admin/lists/${id}`, 'admin/rera']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['admin/lists', `admin/lists/${id}`, `admin/lists/${id}/remove`, `admin/lists/${id}/back`, `admin/rera/${id}/approve`, `admin/rera/${id}/refuse`, `admin/rera/${id}/remove`, `admin/rera/${id}/again`, 'account/rera/ask', 'account/rera/take-back']) {
    expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {} })).status(), path).toBe(401);
  }
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const at = new Date().toISOString();
  const city = { id, kind: 'CITY', en: 'Junagadh', hi: null, gu: null, shown: true, areas: 1 };
  await give('/auth/session', { member: { id, email: 'admin@example.com', fullName: 'Ramesh Patel', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/admin/phone-changes?*', { items: [], total: 0, nextCursor: null });
  await give('/admin/lists?*', { items: [city], total: 1, nextCursor: null });
  await give(`/admin/lists/${id}`, city);
  await give('/admin/rera?*', {
    items: [{ id, fullName: 'Kiran Builders', role: 'BUILDER', status: 'ACTIVE', city: 'Junagadh', number: 'PR/GJ/JUNAGADH/RAA00001', askedAt: at, otherAccount: true, outcome: null, decidedAt: null, decidedBy: null, reason: null }],
    total: 1,
    nextCursor: null,
  });
  await page.goto('/app/settings');
  await page.getByRole('link', { name: 'Categories and cities' }).click();
  await page.getByRole('button', { name: 'Add property type' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Save' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Cities' }).click();
  await page.getByRole('link', { name: /Junagadh/ }).click();
  await expect(page.getByRole('heading', { name: 'Areas of Junagadh' })).toBeVisible();
  await page.goto('/app/settings');
  await page.getByRole('link', { name: 'RERA numbers (1)' }).click();
  await expect(page.getByText('Another account sent it too.')).toBeVisible();
  await act(page, 'Refuse', 'Kiran Builders');
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Refuse' })).toBeDisabled();
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 2.7 (search only): closed without a login; Home > box > results with answers given here.
// Phase 2.7: Super Admin's dashboard. The numbers are made up here (a robot cannot log in on staging); the page is the Live one.
const ID = '00000000-0000-4000-8000-000000000000';
/** A button of the page itself that opens a card, not "Help" beside the title (Phase 9.2); the "?" of a step (`helpButton`) is one of the page. */
const OPENS = 'button[aria-haspopup="dialog"]:is(:not([class*="help"]), [class*="helpButton"])';
/** Home of a builder's company: two projects, six months, one new customer. */
const BUILDER_BOARD = {
  customers: { waiting: 3, notGiven: 1 }, visitsToday: 2, units: { free: 24, booked: 6, sold: 30 }, liveProjects: 2,
  projects: [{ id: ID, name: 'Girnar Heights and Commercial Complex, Phase 2', free: 24, booked: 6, sold: 30 }, { id: ID.replace('4000', '4001'), name: 'Girnar Plaza', free: 0, booked: 0, sold: 0 }],
  sold: Array.from({ length: 6 }, (_, i) => ({ month: `2026-${String(i + 7).padStart(2, '0')}-01`, n: i, value: i * 4_500_000, noPrice: i === 5 ? 1 : 0 })),
  latest: [{ id: ID, name: 'Zaverchandbhai Bhagvanjibhai Malaviya', project: { id: ID, name: 'Girnar Heights' }, to: null, source: 'ASKED', broker: null, status: 'NEW', fresh: true, at: '2026-12-01T06:00:00.000Z', visit: null }],
  next: [{ id: ID, at: '2030-12-30T05:30:00.000Z', state: 'ASKED', mine: false, lead: { id: ID, name: 'Meena Shah' }, project: 'Girnar Heights', to: null }],
};
const longAgo = new Date(Date.now() - 2 * 86_400_000).toISOString();
const PERSON = { fullName: 'Rameshchandra Bhagvanjibhai Chudasama', email: 'rameshchandra.chudasama@construction.example.com', role: 'DEVELOPER', city: 'Surendranagar' };
const DASHBOARD = {
  total: 128,
  newThisWeek: 18,
  active: 86,
  held: 3,
  demo: { running: 24, ending: 4, ended: 6 },
  roles: { CUSTOMER: 64, BROKER: 32, BUILDER: 13, DEVELOPER: 6, VENDOR: 13 },
  cities: [{ city: 'Junagadh', members: 90 }, { city: 'Rajkot', members: 38 }],
  otherCities: 0,
  joined: Array.from({ length: 30 }, (_, i) => ({ day: new Date(Date.now() - (29 - i) * 86_400_000).toISOString().slice(0, 10), members: (i * 7) % 5 })),
  leads: Array.from({ length: 30 }, (_, i) => ({ day: new Date(Date.now() - (29 - i) * 86_400_000).toISOString().slice(0, 10), leads: (i * 5) % 7 })),
  site: {
    banners: 2,
    events: 1,
    featured: 3,
    first: [
      { id: ID.replace(/0$/, '1'), kind: 'event', title: { en: 'Junagadh property expo 2027', hi: 'जूनागढ़ प्रॉपर्टी एक्सपो 2027', gu: 'જૂનાગઢ પ્રોપર્ટી એક્સ્પો 2027' }, startsAt: '2030-01-12T04:30:00.000Z', endsAt: '2030-01-14T12:30:00.000Z' },
      { id: ID, kind: 'banner', title: { en: 'Shanti Homes, new flats on Zanzarda Road', hi: null, gu: null }, startsAt: null, endsAt: null },
    ],
  },
  todo: { counts: { account: 6, listing: 2, ticket: 0, complaint: 0, rera: 3, shop: 0, review: 0, locker: 1, payment: 2, ad: 0, phone: 2, project: 0, demo: 0 }, late: { account: 4, listing: 0, ticket: 0, complaint: 0, rera: 1, shop: 0, review: 0, locker: 0, payment: 0, ad: 0, phone: 0, project: 0, demo: 0 }, oldest: { account: longAgo, listing: longAgo, rera: longAgo, locker: longAgo, phone: longAgo, project: null, demo: null }, first: (['account', 'rera', 'phone', 'listing'] as const).map((kind, i) => ({ id: ID.replace(/0$/, String(i)), kind, memberId: ID, ...PERSON, at: longAgo })) },
  newest: [{ id: ID, ...PERSON, status: 'PENDING', createdAt: longAgo, demoDaysLeft: null, suspendedUntil: null, emailVerified: true, phoneVerified: false, flags: [], rejected: false, demoDays: 7 }],
  changes: [{ id: ID, action: 'member.approve', at: longAgo, by: { id: ID, fullName: 'Ramesh Patel', role: 'SUPER_ADMIN' }, on: { id: ID, fullName: PERSON.fullName, role: 'DEVELOPER' }, details: [] }],
};

// The Listings card of Home has its own numbers (Phase 3.4).
const NO_LISTINGS = { counts: { DRAFT: 0, WAITING: 0, LIVE: 0, HIDDEN: 0, EXPIRED: 0, REJECTED: 0, SOLD: 0 }, total: 0, purposes: { SELL: 0, RENT: 0 }, fresh: 0, oldestWaitingAt: null, types: [], otherTypes: 0, areas: [], otherAreas: 0, newest: [] };
const SUMMARY = { counts: { ...NO_LISTINGS.counts, DRAFT: 1, WAITING: 1 }, used: 1, most: 3, videoMinutes: 4, drafts: [] as unknown[], ask: [] as unknown[], renew: [] as unknown[] };

const NOTES = ['Call Shiv Electric about the demo', 'Think about the Uttarayan banner'].map((text, i) => ({ id: ID.replace(/0$/, String(i)), text, at: longAgo }));

const NO_BOARD = { city: null, fresh: { SELL: 0, RENT: 0 }, newest: { SELL: [] as unknown[], RENT: [] as unknown[] }, saved: 0, needs: { open: 0, fits: 0 }, mine: { SELL: { live: 0, waiting: 0 }, RENT: { live: 0, waiting: 0 } }, waiting: { in: 0, out: 0 }, asked: 0, visits: [] as unknown[], latest: [] as unknown[] };

// Phase 3.1: a customer's first-time questions and Home.
const CUSTOMER = { guide: false, kinds: ['SELLER', 'FARMER'], mode: 'SELL', city: 'Junagadh', phoneMasked: '+91 98••••3210' };
test('Customer: routes 401; the four questions and BUY / SELL / RENT in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  for (const path of ['customer/start', 'lists/CITY']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['answers', 'mode']) {
    expect((await request.post(`${baseURL}/api/v1/customer/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  }
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'CUSTOMER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/lists/CITY', [{ id: ID, en: 'Junagadh', hi: 'जूनागढ़', gu: 'જૂનાગઢ' }]);
  await give('/customer/mode', {});
  await give('/my-listings/summary', SUMMARY);
  await give('/customer/answers', {});
  const main = page.getByRole('main');
  const picked = main.locator('[role=group] button[aria-pressed=true]');
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${lang}-${theme}`;
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      await give('/customer/start', { ...CUSTOMER, guide: true });
      await page.goto('/app');
      const next = main.locator('section > div:last-child button').last();
      await expect(picked).toHaveCount(2);
      for (const n of [1, 2, 3]) {
        await expect(main.getByText(new RegExp(` ${n} / 4$`))).toBeVisible();
        expect(await fits(), `${at} question ${n}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`guide-${info.project.name}-${at}-${n}.png`) });
        // The big button is in reach, never behind the bottom bar.
        await next.click();
      }
      await main.locator('button:has(b)').nth(1).click();
      await expect(picked).toHaveCount(1);
      // BUY with the loan, RENT with the papers (Phase 3.8); SELL and RENT with a broker (Phase 3.9); SELL: a farmer also has "Sell farm land" (Phase 3.5).
      for (const [i, lines] of [4, 6, 6].entries()) {
        await main.locator('[role=group] button').nth(i).click();
        await expect(main.locator('section:has(h2) ul > li')).toHaveCount(lines);
        expect(await fits(), `${at} mode ${i}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`customer-${info.project.name}-${at}-${i}.png`) });
      }
    }
  }
  // On top of Home: every property that is not sent yet (Phase 3.5a); a complete one can be sent when a place is open.
  await give('/customer/start', CUSTOMER);
  await give('/my-listings/summary', { ...SUMMARY, drafts: [PROPERTY, { ...PROPERTY, id: ID.replace(/0$/, '1'), complete: false }] });
  await page.goto('/app');
  const drafts = main.locator('ul').first().locator(':scope > li');
  await expect(drafts).toHaveCount(2);
  await expect(drafts.first().locator('button')).toHaveCount(2);
  await expect(drafts.first().locator('button').last()).toBeEnabled();
  // Only the bin.
  await expect(drafts.last().locator('button')).toHaveCount(1);
  await expect(drafts.last().locator('a')).toHaveAttribute('href', /\/edit$/);
  await page.screenshot({ path: info.outputPath(`drafts-${info.project.name}.png`) });
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 3.2 + 3.3: a property step by step with photos and the map, and "My property".
const NAMED = (en: string, hi: string, gu: string) => ({ en, hi, gu });
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const FILE = (n: number, kind: string) => ({ id: `01992000-0000-7000-8000-00000000bb0${n}`, kind, url: `data:image/png;base64,${PIXEL}`, small: kind === 'PHOTO' ? `data:image/png;base64,${PIXEL}` : null, name: kind === 'PDF' ? 'Dastavej 7-12 Shanti Flats B-402 ground floor.pdf' : null, bytes: 250_000, width: 1600, height: 1200, seconds: null });
const PROPERTY = {
  id: ID, purpose: 'SELL', status: 'DRAFT', step: 'place', typeId: '01992000-0000-7000-8000-000000000101', type: NAMED('Flat', 'फ्लैट', 'ફ્લેટ'), form: 'FLAT',
  cityId: ID, city: NAMED('Junagadh', 'जूनागढ़', 'જૂનાગઢ'), areaId: null, areaText: 'Zanzarda Road', area: { en: 'Zanzarda Road', hi: null, gu: null }, address: 'B-402, Shanti Flats', complete: true, again: false,
  size: 1250, unit: 'SQFT', price: 4_567_890, bhk: 3, floor: 4, floors: 7, lift: true, parking: 1, maintenance: 1500, carpet: 900, builtUp: 1100, superBuiltUp: 1250,
  facing: 'NORTH_EAST', vastu: true, possession: 'READY', ownership: 'FREEHOLD', gated: true, amenities: ['WATER', 'SECURITY', 'GARDEN'], school: 'Carmel School, 500 m', hospital: null,
  description: 'Morning sun, well kept.', sentAt: null as string | null, rejectReason: null as string | null, liveUntil: null as string | null, confirmedAt: null as string | null, negotiating: false, soldAt: null as string | null, ask: false, hiddenFrom: null as string | null, renew: false, updatedAt: '2026-12-25T05:00:00.000Z',
  deposit: null as number | null, tenants: [] as string[], furnishing: null as string | null, survey: null as string | null, water: [] as string[], road: null as boolean | null, truck: null as boolean | null, power: null as number | null, zone: null as string | null,
  pincode: null as string | null, byBroker: false, whose: null as string | null, ownerName: null as string | null, ownerPhone: null as string | null,
  pin: { lat: 21.5222, lng: 70.4579 }, helping: null, cover: null as string | null, files: [FILE(1, 'PHOTO'), FILE(2, 'PHOTO'), FILE(3, 'PHOTO'), FILE(4, 'PHOTO'), FILE(5, 'PDF')],
};
// The free map without its pictures (a robot is no visitor of OpenStreetMap), and one place its search finds.
const FREE_LOOK = { provider: 'free', tiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', maxZoom: 19, credits: null, typing: false };
const drawMap = async (page: Page) => {
  await page.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: Buffer.from(PIXEL, 'base64') }));
  for (const path of ['map', 'admin/map']) {
    await page.route(`**/api/v1/${path}/look*`, (r) => r.fulfill({ json: FREE_LOOK }));
    await page.route(`**/api/v1/${path}/search?*`, (r) => r.fulfill({ json: { provider: 'free', places: [{ name: 'Zanzarda Road', detail: 'Junagadh, Gujarat', lat: 21.5312, lng: 70.4461 }] } }));
  }
};
test('Property: routes 401; the six steps with photos and the map, my property and its page in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  for (const path of ['my-listings', `my-listings/${ID}`]) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['', `/${ID}/save`, `/${ID}/send`, `/${ID}/again`, `/${ID}/reopen`, `/${ID}/copy`, `/${ID}/remove`, `/${ID}/files?kind=PHOTO`, `/${ID}/files/order`, `/${ID}/files/${ID}/remove`]) {
    expect((await request.post(`${baseURL}/api/v1/my-listings${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  }
  // A file opens only with its own link; so does a picture of the map.
  expect((await request.get(`${baseURL}/api/v1/map/pictures/12/2849/1797?until=9999999999&sig=AAAA`)).status()).toBe(403);
  expect((await request.get(`${baseURL}/api/v1/files/${ID}/big`)).status()).toBe(400);
  expect((await request.get(`${baseURL}/api/v1/files/${ID}/big?until=9999999999&sig=AAAA`)).status()).toBe(403);
  await drawMap(page);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give(`/my-listings/${ID}/files?kind=PHOTO`, FILE(6, 'PHOTO'));
  await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'CUSTOMER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/lists/CITY', [{ id: ID, ...PROPERTY.city, form: null }]);
  await give('/lists/AREA?*', []);
  await give('/lists/PROPERTY', [['101', 'FLAT', PROPERTY.type], ['104', 'LAND', NAMED('Plot', 'प्लॉट', 'પ્લોટ')], ['107', 'SHOP', NAMED('Shop', 'दुकान', 'દુકાન')]].map(([n, form, names]) => ({ id: `01992000-0000-7000-8000-000000000${String(n)}`, form, ...(names as object) })));
  await give('/my-listings', { id: ID });
  await give('/my-listings?*', { items: [PROPERTY, { ...PROPERTY, id: '01992000-0000-7000-8000-00000000aa02', status: 'WAITING', cover: FILE(1, 'PHOTO').small }], total: 2 });
  await give(`/my-listings/${ID}/save`, {});
  await give('/my-listings/summary', SUMMARY);
  await give('/customer/start', { guide: false, kinds: ['SELLER'], mode: 'SELL', city: 'Junagadh', phoneMasked: null });
  const main = page.getByRole('main');
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${lang}-${theme}`;
      const shot = async (name: string) => {
        expect(await fits(), `${at} ${name}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`property-${info.project.name}-${at}-${name}.png`) });
      };
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      await give(`/my-listings/${ID}`, PROPERTY);
      await page.goto('/app/listings');
      await expect(main.locator('li a')).toHaveCount(2);
      await shot('mine');
      await main.locator('a[href="/app/listings/add"]').click();
      // The page before has three filter buttons of its own.
      await page.waitForURL('**/app/listings/add');
      // Sell / Give on rent, then the three types.
      await expect(main.locator('button[aria-pressed]')).toHaveCount(5);
      await shot('step-1');
      await main.locator('button[aria-pressed]').nth(2).click();
      const next = main.locator('[class*=_foot] button').last();
      for (const n of [2, 3, 4, 5, 6]) {
        await expect(main.getByText(new RegExp(` ${n} / 6$`))).toBeVisible();
        await shot(`step-${n}`);
        if (n === 2) {
          // The help of this step, in the language of the app; the other two are one tap away (Phase 3.5a).
          await main.locator(OPENS).first().click();
          await expect(page.getByRole('dialog').locator('button[aria-pressed]')).toHaveCount(3);
          await expect(page.getByRole('dialog').locator('dt').first()).toBeVisible();
          await shot('help');
          await page.goBack();
          await expect(page.getByRole('dialog')).toHaveCount(0);
          // Every question is open, nothing is folded away (owner, 25/12/2026).
          await expect(main.locator('button[aria-expanded]')).toHaveCount(0);
          await expect(main.locator('.leaflet-tile').first()).toBeVisible();
          await main.locator('button[class*=setPin]').first().click();
          await expect(page.getByRole('dialog').locator('.leaflet-tile').first()).toBeVisible();
          await shot('map');
          await page.getByRole('dialog').locator('button').last().click();
          await expect(page.getByRole('dialog')).toHaveCount(0);
        }
        if (n === 5) {
          await main.locator('input[type=file]').nth(1).setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(PIXEL, 'base64') });
          await expect(main.locator('li[draggable]')).toHaveCount(5);
          await main.locator('li[draggable] button').first().click();
          await expect(page.getByRole('dialog').locator('img')).toBeVisible();
          await shot('photo');
          await page.goBack();
          await expect(page.getByRole('dialog')).toHaveCount(0);
        }
        await expect(next).toBeEnabled();
        if (n < 6) await next.click();
      }
      await give(`/my-listings/${ID}`, { ...PROPERTY, status: 'WAITING', sentAt: PROPERTY.updatedAt });
      await page.goto(`/app/listings/${ID}`);
      await expect(main.getByText('B-402, Shanti Flats')).toBeVisible();
      await expect(main.locator('.leaflet-tile').first()).toBeAttached();
      await shot('page');
      await main.locator('button').last().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 3.4: approve / reject up to Live, "still available?", Sold, how many are free.
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
const LISTED = (status: string) => ({ ...PROPERTY, status, sentAt: longAgo, liveUntil: day(40), confirmedAt: day(-4), hiddenFrom: day(11), approvedAt: day(-20), reports: [], claims: [], agreements: [] as object[], owner: { id: ID, ...PERSON, role: 'CUSTOMER', phone: '+919825012345' } });
const NUMBERS = {
  ...NO_LISTINGS, counts: { ...NO_LISTINGS.counts, LIVE: 9, WAITING: 2, EXPIRED: 4 }, total: 15, reported: 1, purposes: { SELL: 9, RENT: 0 }, fresh: 3, oldestWaitingAt: longAgo,
  types: [{ id: ID, name: PROPERTY.type, n: 9 }], areas: [{ id: ID, name: NAMED('Zanzarda Road', 'ज़ांज़रडा रोड', 'ઝાંઝરડા રોડ'), n: 6 }], otherAreas: 3, newest: [LISTED('WAITING')],
};
test('Listings: routes 401; the owner answers "still available?", Super Admin approves; 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  for (const path of ['my-listings/summary', 'admin/listings?limit=10', `admin/listings/${ID}`, 'admin/listings/numbers', 'admin/listings/settings', 'map/look', 'map/search?q=Road&lat=21.5&lng=70.4&lang=en']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of [...['available', 'deal', 'sold', 'price', 'renew'].map((x) => `my-listings/${ID}/${x}`), ...['approve', 'reject', 'owner'].map((x) => `admin/listings/${ID}/${x}`), 'admin/listings/together', 'admin/listings/settings', 'admin/listings/settings/video']) {
    expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  }
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const as = (role: string) => give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role, status: 'ACTIVE', sessionKind: role === 'CUSTOMER' ? 'remembered' : 'admin', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await drawMap(page);
  const asked = { ...LISTED('LIVE'), ask: true, hiddenFrom: day(2) };
  await give('/my-listings/summary', { ...SUMMARY, counts: { ...SUMMARY.counts, LIVE: 1, SOLD: 1 }, used: 2, ask: [asked] });
  await give('/my-listings?*', { items: [asked, LISTED('SOLD')], total: 2 });
  await give(`/my-listings/${ID}`, asked);
  await give(`/my-listings/${ID}/available`, {});
  await give('/admin/listings?*', { items: ['WAITING', 'LIVE', 'EXPIRED'].map((status, i) => ({ ...LISTED(status), id: ID.replace(/0$/, String(i)) })), total: 3, nextCursor: null });
  await give('/admin/listings/numbers*', NUMBERS);
  await give(`/admin/listings/${ID}`, LISTED('WAITING'));
  await give('/admin/listings/settings', { free: 5, videoMinutes: 10, perDay: { listings: 5, enquiries: 10 }, defaults: { free: 3, videoMinutes: 4, perDay: { listings: 5, enquiries: 10 } } });
  const main = page.getByRole('main');
  const card = page.getByRole('dialog');
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${lang}-${theme}`;
      const shot = async (name: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${at} ${name}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`listings-${info.project.name}-${at}-${name}.png`) });
      };
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      await as('CUSTOMER');
      await page.goto('/app/listings');
      await expect(main.locator('section h3').first()).toBeVisible();
      await shot('mine');
      await page.goto(`/app/listings/${ID}`);
      await expect(main.getByText('B-402, Shanti Flats')).toBeVisible();
      await shot('live');
      await as('SUPER_ADMIN');
      await page.goto('/app/listings');
      await expect(main.locator(`a[href^="/app/listings/${ID.slice(0, 8)}"]`)).toHaveCount(3);
      await shot('all');
      await page.goto(`/app/listings/${ID}`);
      await expect(main.getByText('+919825012345')).toBeVisible();
      await shot('one');
      await main.locator('button').last().click();
      await expect(card).toBeVisible();
      await shot('owner');
      await page.keyboard.press('Escape');
      await page.goto('/app/settings/listings');
      await expect(main.locator('select').first()).toHaveValue('5');
      await expect(main.locator('select').last()).toHaveValue('10');
      await shot('free');
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 10.2 to 10.6: the settings of the whole platform. Its own test, so neither is too long for the slow phone of the check.
test('Aangan control: routes 401; map, notifications, login, watch, features; 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  for (const path of ['admin/map', 'admin/payments/check', 'admin/payments/waiting', `admin/payments/${ID}/photo/small`, 'admin/login', 'admin/watch', 'admin/watch/alerts', 'admin/watch/blocked', 'admin/watch/use', 'admin/watch/use/one', 'admin/features', `admin/features/plan/${ID}`, 'admin/plans', 'admin/payment', 'admin/payment/qr?id=a.b@okaxis&name=A', 'my-plan', 'my-plan/choices']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['admin/map', 'admin/payment/test', 'admin/payment/tested', `admin/payments/${ID}/found`, `admin/payments/${ID}/not-found`, 'admin/login', 'admin/login/reset', 'admin/login/test-email', 'admin/login/test-captcha', 'admin/watch/alerts/seen', 'admin/watch/limits', 'admin/watch/limits/reset', 'admin/watch/blocked', `admin/watch/blocked/${ID}/open`, 'admin/features', 'admin/features/reset', 'admin/plans', 'admin/payment', 'admin/payment/keys']) {
    expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  }
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await drawMap(page);
  const login = { method: 'email', email: 'brevo', remember: '7', captcha: 'turnstile', translation: 'gemini' };
  const limits = { login: 600, otpSend: 300, otpVerify: 600, search: 600, perAccount: 240, perIp: 3000, tries: 50, megabytes: 50 };
  const used = { count: 1200, refused: 3, bytes: 12_400_000, ms: 42, lastAt: day(0) };
  const alert = { id: ID, kind: 'LOGIN', ip: '49.36.10.7', blocked: false, member: null, company: null, number: 60, at: day(1), lastAt: day(0), seen: true };
  await give('/admin/watch', { waiting: 0, limits: { now: { ...limits, search: 700 }, defaults: limits, least: { ...limits, search: 60 }, most: 100_000 }, perDay: { listings: 5, enquiries: 10 }, own: '49.36.10.9' });
  await give('/admin/watch/alerts?*', { items: [alert, { ...alert, id: ID.replace(/0$/, '1'), kind: 'COMPANY', ip: null, company: 'email', number: null }], total: 2 });
  await give('/admin/watch/blocked?*', { items: [{ id: ID, net: '49.36.10.8', reason: 'Copies every page', until: null, at: day(1), by: 'Kiran Vyas', state: 'ON' }], total: 1 });
  await give('/admin/watch/use?*', [{ member: { id: ID, fullName: 'Kiran Vyas', role: 'BROKER' }, ...used }, { member: null, ...used }]);
  await give('/admin/watch/use/one?*', { days: [{ day: '2026-12-29', count: 200 }], rows: [{ route: 'GET /my-listings', ...used }] });
  const plan = (role: string, tier: string, price: number) => ({ role, tier, name: NAMED(tier, tier, tier), price, days: 30, on: true, features: price === 699 ? ['reports', 'team'] : ['team'], limits: { projects: 10, team: 15, leads: price === 699 ? null : 300, photos: 25, videoMinutes: 6 } });
  const plans = Object.fromEntries(['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'].map((role) => [role, { BASIC: plan(role, 'BASIC', 499), NORMAL: plan(role, 'NORMAL', 599), PREMIUM: plan(role, 'PREMIUM', 699) }]));
  await give('/admin/plans', { plans, defaults: plans });
  const upi = { id: 'aangan.junagadh@okaxis', name: 'Aangan' };
  const method = { provider: 'UPI', mode: 'LIVE' };
  await give('/admin/payment', { method, upi, sample: true, keys: [{ provider: 'RAZORPAY', mode: 'TEST', hint: 'rzp_test_8••••Qa', savedAt: day(1), tested: false }], defaults: { method, upi }, example: { name: NAMED('Basic', 'Basic', 'Basic'), price: 499, days: 30 } });
  await give('/admin/payment/qr?*', { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path d="M1 1h7v7H1z"/></svg>' });
  const paid = (n: number, more: object) => ({ id: ID.replace(/0$/, String(n)), number: `INV-100${n}`, member: { id: ID, fullName: 'Bharat Bhai Chudasama Prajapati', role: 'BROKER' }, name: NAMED('Normal', 'Normal', 'Normal'), days: 30, paise: 59_900, utr: `41234567890${n}`, sentAt: day(1), until: null, photo: n === 1, state: 'WAITING', ...more });
  const checks = [paid(1, { until: new Date(Date.now() + 5 * 3_600_000).toISOString() }), paid(2, { state: 'EXPIRED' }), paid(3, {}), paid(4, { state: 'PAID' }), paid(5, { state: 'REFUSED' })];
  await give('/admin/payments/waiting', { waiting: 3 });
  await give('/admin/payments/check?*', { items: checks, nextCursor: null, total: checks.length });
  const rule = { id: ID, feature: 'diary', scope: 'ROLE', role: 'BROKER', plan: null, member: null, state: 'SOON', reason: 'Not ready yet', at: day(1), by: 'Kiran Vyas' };
  await give('/admin/features', [rule, { ...rule, id: ID.replace(/0$/, '1'), scope: 'MEMBER', role: null, member: { id: ID, name: 'Kiran Vyas', role: 'BROKER', status: 'ACTIVE' }, state: 'HIDDEN' }]);
  await give('/admin/login', { now: { ...login, remember: '30' }, defaults: login, can: { method: ['email'], email: ['brevo'], captcha: ['turnstile', 'off'], translation: ['gemini', 'off'] }, siteKeys: {} });
  await give('/admin/map', { provider: 'ola', inUse: 'free', available: ['ola', 'free'], defaults: { provider: 'free' } });
  await give('/admin/news?*', { kinds: ['ACCOUNT.ACTIVE', 'AGREEMENT.NEW', 'LISTING.LIVE', 'WORK.TICKET'].map((kind) => ({ kind, group: kind.split('.')[0], title: 'A new ticket', text: 'Ticket waits for an answer.' })), off: ['LISTING.LIVE'], defaults: [] });
  const main = page.getByRole('main');
  const card = page.getByRole('dialog');
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${lang}-${theme}`;
      const shot = async (name: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${at} ${name}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`control-${info.project.name}-${at}-${name}.png`) });
      };
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      await page.goto('/app/settings/map');
      await expect(main.getByRole('radio')).toHaveCount(3);
      await main.getByRole('searchbox').fill('Zanzarda');
      await main.getByRole('searchbox').press('Enter');
      await main.getByRole('button', { name: /^Zanzarda Road/ }).click();
      await expect(main.locator('.leaflet-tile[src*="/17/"]').first()).toBeVisible();
      await shot('map');
      // Phase 10.2: every kind of news ON / OFF.
      await page.goto('/app/settings/news');
      await main.locator('button[aria-expanded]').nth(1).click();
      await main.getByRole('switch').first().click();
      await expect(main.getByRole('switch').first()).toHaveAttribute('aria-checked', 'false');
      await shot('news');
      // Phase 10.3: login method, email, Remember me, security check, translation.
      await page.goto('/app/settings/login');
      const line = main.locator('li button, tbody button');
      await line.nth(3).click();
      await expect(card.getByRole('radio', { name: /^Google reCAPTCHA/ })).toBeDisabled();
      await expect(card.getByRole('radio', { checked: true })).toHaveCount(1);
      await shot('login');
      await page.keyboard.press('Escape');
      await line.first().click();
      await expect(card.getByRole('radio').last()).toBeDisabled();
      await page.keyboard.press('Escape');
      // Phase 10.4: alerts, limits, blocked connections, who uses what.
      for (const tab of ['alerts', 'limits', 'blocked', 'use']) {
        await page.goto(`/app/settings/watch?tab=${tab}`);
        await line.first().click();
        await expect(card).toBeVisible();
        await shot(`watch-${tab}`);
        await page.keyboard.press('Escape');
      }
      // Phase 10.5: features on and off, panel by panel.
      for (const of of ['BROKER', 'SITE']) {
        await page.goto(`/app/settings/features?of=${of}`);
        await line.first().click();
        await expect(card.getByRole('radio', { checked: true })).toHaveCount(1);
        await shot(`features-${of}`);
        await page.keyboard.press('Escape');
      }
      // Phase 11.1: the plans of a role, and one of them to change.
      await page.goto('/app/settings/plans?of=builder&plan=normal');
      await expect(main.getByText('₹599')).toBeVisible();
      await shot('plans');
      await page.goto('/app/settings/plans/builder/normal');
      await expect(main.locator('input[inputmode="numeric"]')).toHaveCount(7);
      await shot('plan-change');
      // Phase 11.3: how the money comes; the UPI ID with its QR code, then a company.
      await page.goto('/app/settings/payment');
      await expect(main.getByText('INV-1024')).toBeVisible();
      await expect(main.locator('aside img')).toBeVisible();
      await shot('payment-upi');
      await main.getByRole('radio').nth(1).click();
      await expect(main.getByLabel('Key ID')).toBeVisible();
      // Phase 11.6: the keys are kept, so the Rs 1 test payment can be done.
      await expect(main.locator('button[class*="outline"]').last()).toBeEnabled();
      await expect(main.getByText('/api/v1/payment-messages/razorpay')).toBeVisible();
      await shot('payment-company');
      // Phase 11.5: "UPI check", what waits and what was decided.
      await page.goto('/app/settings/payment?show=check');
      await expect(main.getByText('412345678901')).toBeVisible();
      await expect(main.locator('tbody tr')).toHaveCount(5);
      await shot('payment-check');
      await main.locator('tbody tr').first().getByRole('button').last().click();
      await expect(card.getByRole('textbox')).toBeVisible();
      await shot('payment-not-found');
      await page.keyboard.press('Escape');
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 10.6: emergency switches, the settings as a file, "Put it back"; closed for everybody, only looking. The switches are never turned here.
test('Aangan control 2: routes 401; emergency, settings file, put back; closed for a while; 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  for (const path of ['admin/emergency', 'admin/settings-file']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['admin/emergency', 'admin/emergency/reset', `admin/audit/${ID}/back`, 'admin/settings-file', 'admin/settings-file/check']) {
    expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  }
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/admin/emergency', { stopped: { readOnly: day(0) } });
  const by = { id: ID, fullName: 'Kiran Vyas', role: 'SUPER_ADMIN' };
  const changed = { action: 'emergency.change', facts: [{ what: 'stop_readOnly', role: null, from: 'false', to: 'true' }] };
  await give('/admin/audit?*', { items: [{ id: ID, at: day(0), by, on: null, reason: 'We move the server', ...changed, back: true }], total: 1 });
  await give('/admin/settings-file/check', [changed, { action: 'demo.setting.change', facts: [{ what: 'demoDays', role: 'BROKER', from: '7', to: '14' }] }]);
  const main = page.getByRole('main');
  const card = page.getByRole('dialog');
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${lang}-${theme}`;
      const shot = async (name: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${at} ${name}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`control2-${info.project.name}-${at}-${name}.png`) });
      };
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      await page.goto('/app/settings/emergency');
      const line = main.locator('li button, tbody button');
      await line.first().click();
      await expect(card.getByRole('textbox')).toBeVisible();
      await shot('emergency');
      await page.keyboard.press('Escape');
      await page.goto('/app/settings/file');
      await main.locator('input[type=file]').setInputFiles({ name: 'settings.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ aangan: 'settings', version: 1, at: day(1), settings: {}, features: [] })) });
      await expect(main.locator('li')).toHaveCount(2);
      await shot('file');
      await page.goto('/app/settings/activity?of=settings');
      if (info.project.name !== 'desktop') await main.locator('button[aria-expanded]').last().click();
      await main.getByRole('button', { name: /.: ./ }).last().click();
      await expect(card.getByRole('textbox')).toBeVisible();
      await shot('back');
      await page.keyboard.press('Escape');
      await page.goto('/stopped?why=care');
      await shot('closed');
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

test('Aangan control 3: routes 401; add a member, his page, closed and deleted; 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  for (const path of ['admin/deletions/numbers', 'admin/deletions/accounts?tab=back', 'admin/deletions/data', 'admin/deletions/listings', 'account/data-copy']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['admin/members', ...['edit', 'close', 'open-closed', 'delete', 'look'].map((a) => `admin/members/${ID}/${a}`), `admin/deletions/data/${ID}/ready`, ...['delete', 'bring-back', 'forget'].map((a) => `admin/listings/${ID}/${a}`)]) {
    expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  }
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  const person = { id: ID, fullName: 'Hansaben Pravinchandra Patel', role: 'BROKER', city: 'Junagadh', email: 'hansaben.patel@example.com' };
  const row = { ...person, status: 'CLOSED', createdAt: day(-9), demoDaysLeft: null, suspendedUntil: null, emailVerified: true, phoneVerified: true, flags: [], rejected: false };
  await give('/admin/members/summary', { total: 1, newThisWeek: 1, waiting: 0, flagged: 0, oldestWaitingAt: null, active: 0, held: 0, roles: { CUSTOMER: 0, BROKER: 1, BUILDER: 0, DEVELOPER: 0, VENDOR: 0 } });
  await give('/admin/members?*', { items: [row], total: 1 });
  await give(`/care/members/${ID}/talks?*`, { items: [], total: 0 });
  await give(`/admin/members/${ID}`, { ...row, demoDays: null, phone: '+919876543210', rera: { verified: null, waiting: null }, team: null, kinds: [], demoTotalDays: null, demoEndsAt: null, twoFactorOn: false, devicesLoggedIn: 0, devices: [], lastSeenAt: null, oldEmails: [], mergedInto: null, closed: { at: day(0), until: day(30), by: 'AANGAN', gone: null }, history: [] });
  await give('/admin/deletions/numbers', { back: 1, over: 1, data: 1, listings: 1 });
  await give('/admin/deletions/accounts?*', { items: [{ ...person, closedAt: day(0), until: day(30), by: 'MEMBER' }], total: 1 });
  await give('/admin/deletions/data?*', { items: [{ id: ID, at: day(0), member: person }], total: 1 });
  await give('/admin/deletions/listings?*', { items: [{ id: ID, title: '3 BHK Flat, Zanzarda Road', owner: person, at: day(0), until: day(30), over: false }], total: 1 });
  const main = page.getByRole('main');
  const card = page.getByRole('dialog');
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${lang}-${theme}`;
      const shot = async (name: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${at} ${name}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`control3-${info.project.name}-${at}-${name}.png`) });
      };
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      await page.goto('/app/members');
      await main.locator('button', { has: page.locator('path[d="M12 5v14M5 12h14"]') }).first().click();
      await card.getByRole('combobox').selectOption('BROKER');
      await expect(card.getByRole('radio')).toHaveCount(2);
      await shot('add');
      await page.keyboard.press('Escape');
      await page.goto(`/app/members/${ID}`);
      await expect(main.getByRole('heading', { name: 'Hansaben Pravinchandra Patel' })).toBeVisible();
      await shot('closed');
      for (const tab of ['back', 'data', 'listings']) {
        await page.goto(`/app/settings/deletions?tab=${tab}`);
        await main.locator('li button, tbody button').first().click();
        await expect(card.first()).toBeVisible();
        await shot(`deleted-${tab}`);
      }
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 10.8: the private data of a broker (off from the start) and the rules for new agreements.
test('Aangan control 4: routes 401; broker private data, rules for agreements; 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  for (const path of ['admin/private-data', 'admin/private-data/looks', 'admin/agreement-rules']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['admin/private-data', 'admin/agreement-rules']) {
    expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  }
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  const broker = { id: ID, name: 'Hansaben Pravinchandra Patel', city: 'Junagadh' };
  await give('/admin/private-data', { on: true, all: false, brokers: [broker] });
  await give('/admin/private-data/looks?*', { items: [{ id: ID, at: day(0), by: 'Kiran Vyas', broker, reason: 'Letter 12 of the police' }], total: 1 });
  const rules = { days: 7, line: { en: 'Aangan is not responsible for any money.', hi: 'आंगन किसी पैसे के लिए ज़िम्मेदार नहीं है।', gu: 'આંગણ કોઈ પૈસા માટે જવાબદાર નથી.' }, off: [] };
  await give('/admin/agreement-rules', { ...rules, off: ['NETWORK'], defaults: rules });
  const main = page.getByRole('main');
  const card = page.getByRole('dialog');
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${lang}-${theme}`;
      const shot = async (name: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${at} ${name}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`control4-${info.project.name}-${at}-${name}.png`) });
      };
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      await page.goto('/app/settings/broker-data');
      await main.locator('li button, tbody button').first().click();
      await expect(card.first()).toBeVisible();
      await shot('broker');
      await page.keyboard.press('Escape');
      await main.locator('[role=group] button').nth(1).click();
      await expect(main.locator('li, tbody tr').filter({ hasText: broker.name })).toBeVisible();
      await shot('looks');
      await page.goto('/app/settings/agreements');
      await expect(main.getByRole('switch')).toHaveCount(7);
      await expect(main.getByRole('textbox')).toHaveCount(3);
      await shot('rules');
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 10.10: reviews, words that are not allowed, support.
test('Aangan control 5: routes 401; reviews, words not allowed, support; 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  for (const path of ['admin/reviews?state=WAITING', 'admin/reviews/numbers', 'admin/words', 'admin/words/places?word=casino', 'admin/support-rules']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of [`admin/reviews/${ID}/show`, `admin/reviews/${ID}/refuse`, 'admin/words', 'admin/support-rules']) {
    expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  }
  const support = (await (await request.get(`${baseURL}/api/v1/support/contact`)).json()) as { opens: number; closes: number; days: number[] };
  expect(support.opens).toBeLessThan(support.closes);
  expect(support.days.length).toBeGreaterThan(0);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  const review = { id: ID, words: 'Clean work and ready before the day he had promised. The price stayed the same.', state: 'WAITING', at: day(-1), stars: 5, shop: { memberId: ID, name: 'Soni Interiors and Modular Kitchens' }, from: { memberId: ID, name: 'Hansaben Pravinchandra Patel' }, reason: null };
  await give('/admin/reviews?*', { items: [review], total: 1 });
  await give('/admin/reviews/numbers', { WAITING: 1, SHOWN: 0, REFUSED: 0 });
  await give('/admin/words', { words: ['casino', 'सट्टा', 'લોટરી'], defaults: ['casino'] });
  await give('/admin/words/places?*', { items: [{ kind: 'LISTING', id: ID, memberId: ID, name: '3 BHK flat, Zanzarda Road', text: 'Near the old casino, first floor' }] });
  const rules = { time: { opens: 10, closes: 19, days: [1, 2, 3, 4, 5, 6] }, answer: { urgent: 2, normal: 9, closeDays: 7 }, kinds: { urgent: [], off: [] }, numbers: { phone: '+919000000000', whatsapp: null }, staff: { days: 7, late: 0 } };
  await give('/admin/support-rules', { ...rules, staff: { days: 10, late: 9 }, defaults: rules });
  const main = page.getByRole('main');
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${lang}-${theme}`;
      const shot = async (name: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${at} ${name}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`control5-${info.project.name}-${at}-${name}.png`) });
      };
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      await page.goto('/app/reviews');
      await expect(main.getByText(review.words).filter({ visible: true }).first()).toBeVisible();
      await main.locator('li button, tbody button').last().click();
      await expect(page.getByRole('dialog').first()).toBeVisible();
      await shot('review');
      await page.goto('/app/settings/words');
      await main.getByRole('button', { name: 'casino', exact: true }).click();
      await expect(main.getByText('3 BHK flat, Zanzarda Road')).toBeVisible();
      await shot('words');
      await page.goto('/app/settings/support');
      await expect(main.getByRole('switch')).toHaveCount(5);
      await shot('support');
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 10.11: the words of the website, of the app, and of the messages.
test('Aangan control 6: routes 401; website, words of the app, messages; 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  for (const path of ['admin/texts?area=NEWS', 'admin/site-home']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['admin/texts', 'admin/site-home']) {
    expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  }
  expect(Object.keys((await (await request.get(`${baseURL}/api/v1/site/texts`)).json()) as object).sort()).toEqual(['en', 'gu', 'hi']);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/admin/site-home', { newest: 6, default: 6 });
  const text = (key: string, en: string, now = en) => ({ key, was: { en, hi: 'आपका खाता चालू है', gu: 'તમારું ખાતું ચાલુ છે' }, now: { en: now, hi: 'आपका खाता चालू है', gu: 'તમારું ખાતું ચાલુ છે' } });
  await give('/admin/texts?area=NEWS', { items: [text('ACCOUNT.ACTIVE.0', 'Your account is active', 'Your account is open'), text('ACCOUNT.ACTIVE.1', 'You can use everything of your panel.')] });
  await give('/admin/texts?area=EMAIL', { items: [text('COMMON.valid', 'It is valid for 5 minutes.'), text('LOGIN.subject', 'Aangan login code: {code}')] });
  const main = page.getByRole('main');
  const wide = (page.viewportSize()?.width ?? 0) >= 1200;
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${lang}-${theme}`;
      const shot = async (name: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${at} ${name}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`control6-${info.project.name}-${at}-${name}.png`) });
      };
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      const line = main.locator('section li button').first();
      const open = () => (wide ? Promise.resolve() : main.locator('button[aria-expanded]').first().click());
      await page.goto('/app/settings/website');
      await expect(main.locator('button[aria-expanded]')).toHaveCount(6);
      await open();
      await shot('website');
      await line.click();
      await expect(page.getByRole('dialog').first().locator('input, textarea')).toHaveCount(3);
      await shot('card');
      await page.goto('/app/settings/texts');
      await main.getByRole('searchbox').fill('Aangan');
      await expect(main.locator('li button, tbody button')).toHaveCount(20);
      await shot('words');
      await page.goto('/app/settings/messages');
      await expect(main.locator('button[aria-expanded]')).toHaveCount(7);
      await open();
      await expect(line).toBeVisible();
      await shot('messages');
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 10.14: a list of Aangan as a file.
test('Download data: routes 401; the page, its days, the question, an Excel file; the old versions switch; 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  expect((await request.get(`${baseURL}/api/v1/admin/download?what=members&from=2026-12-01&to=2026-12-31`)).status()).toBe(401);
  expect((await request.post(`${baseURL}/api/v1/admin/download`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status()).toBe(401);
  // Open to everybody: which copies of the app have to load the newest version. The one that is live never counts as too old.
  const policy = await (await request.get(`${baseURL}/api/v1/app/version-policy`)).json();
  expect(Object.keys(policy).sort()).toEqual(['blocked', 'minBuild']);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/admin/emergency', { stopped: { oldApps: '2026-12-31T05:00:00.000Z' } });
  await page.route('**/api/v1/admin/download*', (r) => r.fulfill({ json: r.request().method() === 'GET' ? { count: 128, most: 10_000 } : { rows: [] } }));
  const main = page.getByRole('main');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    const at = `${lang}-${theme}`;
    const shot = async (name: string, fullPage = false) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll('[role=dialog]')].every((d) => d.scrollWidth <= d.clientWidth)), `${at} ${name}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`download-${info.project.name}-${at}-${name}.png`), fullPage });
    };
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    await page.goto('/app/settings/download');
    await expect(main.getByRole('status')).toContainText('128');
    await shot('page', true);
    await main.locator('button[aria-expanded]').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await shot('days');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await main.locator('section').last().locator(':scope > button').click();
    const ask = page.getByRole('dialog');
    await ask.getByRole('textbox').fill('For the tax adviser');
    await shot('ask');
    const [file] = await Promise.all([page.waitForEvent('download'), ask.locator('button').last().click()]);
    expect(file.suggestedFilename()).toMatch(/^aangan-members-.*\.xlsx$/);
    await expect(ask).toHaveCount(0);
    await page.goto('/app/settings/emergency');
    await expect(main.getByText('31/12/2026', { exact: false }).first()).toBeVisible();
    await shot('versions', true);
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 10.13: offers, expos and seminars, and what is Featured.
test('Events and Featured: routes 401, the public part open; both pages with their cards and the website; 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  for (const path of ['admin/events', 'admin/events/numbers', 'admin/featured', 'admin/featured/numbers', 'admin/featured/asked']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['admin/events', `admin/events/${ID}`, `admin/events/${ID}/photo`, `admin/events/${ID}/on`, `admin/events/${ID}/off`, `admin/events/${ID}/remove`, `admin/events/${ID}/restore`, 'admin/featured', `admin/featured/asked/${ID}/yes`, `admin/featured/asked/${ID}/no`, `admin/featured/${ID}/days`, `admin/featured/${ID}/end`]) {
    expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  }
  // Every event that is there: only what everybody may see, and its page opens. One that is not there says so.
  const { items } = (await (await request.get(`${baseURL}/api/v1/site/events`)).json()) as { items: { id: string }[] };
  for (const event of items.slice(0, 3)) {
    expect(Object.keys(event).sort()).toEqual(['by', 'city', 'endsAt', 'id', 'kind', 'photo', 'place', 'startsAt', 'title']);
    expect((await request.get(`${baseURL}/events/${event.id}`)).status()).toBe(200);
  }
  expect((await request.get(`${baseURL}/events/${ID}`)).status()).toBe(404);
  const home = (await (await request.get(`${baseURL}/api/v1/site/home`)).json()) as { featured: object[]; events: object[] };
  expect(home.featured.length).toBeLessThanOrEqual(6);
  expect(home.events.length).toBeLessThanOrEqual(3);

  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  const three = (en: string, hi: string, gu: string) => ({ en, hi, gu });
  const city = three('Junagadh', 'जूनागढ़', 'જૂનાગઢ');
  const event = (n: number, more: object) => ({ id: ID.slice(0, -1) + n, kind: 'EXPO', title: three('Property expo of the whole district 2027', 'पूरे जिले का प्रॉपर्टी एक्सपो 2027', 'આખા જિલ્લાનો પ્રોપર્ટી એક્સ્પો 2027'), about: three('Forty builders in one hall.', 'एक हॉल में चालीस बिल्डर।', 'એક હોલમાં ચાલીસ બિલ્ડર.'), by: 'Junagadh Builders Association', city, cityId: ID, place: 'Town hall, near the railway station', startsAt: '2027-01-12T04:30:00.000Z', endsAt: '2027-01-14T12:30:00.000Z', photo: { big: FILE(1, 'PHOTO').url, small: FILE(1, 'PHOTO').small }, link: '/projects', shown: true, ...more });
  await give('/admin/events?*', { items: [event(1, {}), event(2, { kind: 'OFFER', photo: null, city: null, cityId: null, place: null }), event(3, { kind: 'SEMINAR', shown: false })], total: 3, nextCursor: null });
  await give('/admin/events/numbers', { next: 3, over: 0 });
  const listing = { id: ID, purpose: 'SELL', status: 'LIVE', typeId: ID, type: three('Flat', 'फ्लैट', 'ફ્લેટ'), form: 'FLAT', city, area: three('Zanzarda Road', 'झांझरडा रोड', 'ઝાંઝરડા રોડ'), bhk: 3, size: 1250, unit: 'SQFT', price: 4_500_000, cover: null };
  const owner = { id: ID, fullName: 'Rameshchandra Bhagvanjibhai Chudasama', role: 'BROKER', company: 'Shanti Homes and Developers' };
  const spot = (n: number, more: object) => ({ id: ID.slice(0, -1) + n, listing, project: null, owner, open: true, until: '2099-01-14T18:29:59.000Z', since: '2026-12-30T10:00:00.000Z', ...more });
  await give('/admin/featured?*', { items: [spot(1, {}), spot(2, { open: false })], total: 2, nextCursor: null });
  await give('/admin/featured/asked?*', { items: [{ ...spot(3, {}), ticket: 1042, at: '2026-12-30T10:00:00.000Z', words: 'The owner called: he wants it on top for a week.', there: false }], total: 1, nextCursor: null });
  await give('/admin/featured/numbers', { now: 2, asked: 1, over: 0 });
  await give('/admin/ads/numbers', { asked: 0, yes: 0 });
  const main = page.getByRole('main');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    const at = `${lang}-${theme}`;
    const shot = async (name: string, fullPage = false) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll('[role=dialog]')].every((d) => d.scrollWidth <= d.clientWidth)), `${at} ${name}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`events-${info.project.name}-${at}-${name}.png`), fullPage });
    };
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    const lines = main.getByRole(isPhone(page) ? 'listitem' : 'row');
    for (const [path, words] of [['events', '12/01/2027'], ['featured', 'BHK']] as const) {
      await page.goto(`/app/${path}`);
      await expect(lines.filter({ hasText: words })).toHaveCount(path === 'events' ? 3 : 2);
      await shot(path);
      if (isPhone(page)) {
        await lines.filter({ hasText: words }).first().getByRole('button').first().click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await shot(`${path}-card`);
      }
    }
    await page.goto('/app/featured');
    await main.locator('button[aria-pressed]').nth(1).click();
    await expect(lines.filter({ hasText: 'BHK' })).toHaveCount(1);
    await shot('asked');
    await page.goto('/events');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await shot('website', true);
  }
  // English again: the form of an event.
  await page.context().clearCookies();
  await page.goto('/app/events');
  await main.getByRole('button', { name: 'Add event' }).click();
  const form = page.getByRole('dialog');
  await form.getByRole('button', { name: 'Diwali offer' }).click();
  await form.getByLabel('First day').fill('05112027');
  await form.getByLabel('Last day').fill('01112027');
  await expect(form.getByText('It ends before it starts.')).toBeVisible();
  await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled();
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 10.12: the branding, its preview and the pictures under their public names.
test('Branding: routes 401, the public part open; the page, its cards and the earlier versions; 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  for (const path of ['admin/brand', 'admin/brand/versions']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['admin/brand', 'admin/brand/pictures/logo', `admin/brand/versions/${ID}/back`]) expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  const open = await (await request.get(`${baseURL}/api/v1/site/brand`)).json();
  expect(Object.keys(open).sort()).toEqual(['about', 'color', 'email', 'favicon', 'footer', 'icon', 'logo', 'logoDark', 'name', 'social', 'tagline', 'title', 'version']);
  const app = await (await request.get(`${baseURL}/manifest.webmanifest`)).json();
  for (const { src } of app.icons) expect((await request.get(`${baseURL}${src}`)).status(), src).toBe(200);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  const none = { name: null, tagline: null, logo: null, logoDark: null, icon: null, favicon: null, color: null, footer: null, email: null, social: { facebook: null, instagram: null, youtube: null, x: null, linkedin: null }, title: null, about: null };
  const pictures = { logo: null, logoDark: null, icon: null, favicon: null };
  const now = { ...none, name: { en: 'Griha', hi: 'गृह', gu: 'ગૃહ' }, color: '#6d3fc0' };
  await give('/admin/brand', { brand: now, pictures });
  const version = (n: number, brand: object, changed: string[]) => ({ id: ID.slice(0, -1) + n, at: '2026-12-30T10:00:00.000Z', reason: 'Our new name', changed, brand, pictures });
  await give('/admin/brand/versions?*', { items: [version(2, now, ['name', 'color']), version(1, { ...none, email: 'help@example.com' }, ['email'])], total: 2 });
  const main = page.getByRole('main');
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${lang}-${theme}`;
      const shot = async (name: string, fullPage = false) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${at} ${name}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`control7-${info.project.name}-${at}-${name}.png`), fullPage });
      };
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      await page.goto('/app/settings/branding');
      const line = main.locator('section li button:has(small)');
      await expect(line).toHaveCount(12);
      await expect(main.getByText({ en: 'Griha', hi: 'गृह', gu: 'ગૃહ' }[lang] ?? '', { exact: true }).first()).toBeVisible();
      await shot('page', true);
      for (const [i, name] of [[0, 'name'], [4, 'logo'], [8, 'colour'], [11, 'social']] as const) {
        await line.nth(i).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await shot(name);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 10.9: Aangan's own property, from Super Admin's page and while he works as Aangan.
test("Aangan's own property: routes 401; the page of Super Admin, the lists, several at once, the forms; 3 languages, Light and Dark; no console error", async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  for (const path of ['admin/own', 'own?tab=saved', 'own/numbers']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['admin/own/open', 'own/publish', 'own/network', 'own/give', 'own/unpublish']) {
    expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  }
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const who = (more: object) => give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: [], ...more } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  const numbers = { saved: 2, website: 1, network: 1, broker: 1, sold: 0, over: 0, enquiries: 3, agreements: 1 };
  await give('/admin/own', numbers);
  await give('/own/numbers', numbers);
  await give('/enquiries/numbers', { in: 3, out: 0 });
  await give('/my-listings/summary', { ...SUMMARY, ask: [], renew: [] });
  const other = 'aaaaaaaa-0000-7000-8000-000000000002';
  const saved = { ...LISTED('DRAFT'), complete: true, network: false, brokers: 0, asked: 0 };
  await give('/own?*', { items: [saved, { ...saved, id: other, complete: false, price: null }], total: 2 });
  await give(`/my-listings/${ID}`, saved);
  await give(`/my-listings/${ID}/doors`, { website: false, offer: null });
  await give(`/my-listings/${ID}/brokers`, { items: [] });
  await give('/brokers?*', { items: [], more: false, area: null, seed: 1 });
  const main = page.getByRole('main');
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${lang}-${theme}`;
      const shot = async (name: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${at} ${name}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`own-${info.project.name}-${at}-${name}.png`) });
      };
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      await who({});
      await page.goto('/app/own');
      await expect(main.getByRole('listitem')).toHaveCount(3);
      await shot('start');
      await who({ role: 'BROKER', fullName: 'Aangan', email: '', house: true });
      await page.goto('/app');
      await expect(main.locator(`a[href="/app/listings/${ID}"]`)).toBeVisible();
      await expect(page.locator('a[href="/app/diary"]')).toHaveCount(0);
      await main.locator('button', { has: page.locator('path[d^="M9 11l3 3"]') }).click();
      await main.getByRole('checkbox').first().click();
      await shot('several');
      await page.goto(`/app/listings/${ID}`);
      await expect(main.locator('a[href^="/app/listings/to-network?ids="]')).toBeVisible();
      await shot('one');
      await page.goto(`/app/listings/to-network?ids=${ID}`);
      await expect(main.getByRole('textbox').first()).toBeVisible();
      await shot('network');
      await page.goto(`/app/listings/to-broker?ids=${ID}`);
      await expect(main.getByRole('searchbox')).toBeVisible();
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 3.5: on rent, farm land, godown and industrial land.
const ON_RENT = { ...LISTED('LIVE'), purpose: 'RENT', price: 12_500, deposit: 30_000, tenants: ['FAMILY', 'COMPANY'], furnishing: 'SEMI', ask: true, hiddenFrom: day(2), ownership: null };
const FARM = { ...PROPERTY, form: 'FARM', typeId: '01992000-0000-7000-8000-000000000106', type: NAMED('Farm', 'खेत', 'ખેતર'), size: 5.5, unit: 'VIGHA', price: 6_000_000, bhk: null, amenities: [], water: ['BOREWELL', 'CANAL'], road: true, survey: '142/2' };
const GODOWN = { ...PROPERTY, purpose: 'RENT', form: 'FACTORY', typeId: '01992000-0000-7000-8000-000000000110', type: NAMED('Godown', 'गोदाम', 'ગોડાઉન'), price: 60_000, deposit: 200_000, bhk: null, water: ['PIPELINE'], power: 100, zone: 'INDUSTRIAL', truck: true };
test('Rent, farm, industry: first tap by what I am, the questions of each, rented; 3 languages, Light and Dark; no console error', async ({ page, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'CUSTOMER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await drawMap(page);
  await give('/customer/start', { guide: false, kinds: ['FARMER', 'INDUSTRY'], mode: 'SELL', city: 'Junagadh', phoneMasked: '+91 98••••3210' });
  await give('/my-listings/summary', SUMMARY);
  await give('/lists/CITY', [{ id: ID, ...PROPERTY.city, form: null }]);
  await give('/lists/AREA?*', []);
  await give('/lists/PROPERTY', [PROPERTY, FARM, GODOWN].map((l) => ({ id: l.typeId, form: l.form, ...l.type })));
  await give(`/my-listings/${ID}/save`, {});
  const main = page.getByRole('main');
  const types = main.locator('button[aria-pressed]');
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${lang}-${theme}`;
      const shot = async (name: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${at} ${name}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`rent-${info.project.name}-${at}-${name}.png`) });
      };
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      await page.goto('/app/listings/add');
      await expect(types).toHaveCount(5);
      await expect(types.nth(2)).toContainText(FARM.type[lang as 'en']);
      await shot('kinds');
      // Farm land is not given on rent.
      await types.nth(1).click();
      await expect(types).toHaveCount(4);
      await expect(types.nth(2)).toContainText(GODOWN.type[lang as 'en']);
      for (const [name, listing, step] of [['farm-price', FARM, 'price'], ['farm', FARM, 'details'], ['godown', GODOWN, 'details'], ['rent-price', { ...ON_RENT, status: 'DRAFT' }, 'price'], ['rent', { ...ON_RENT, status: 'DRAFT' }, 'details']] as const) {
        await give(`/my-listings/${ID}`, { ...listing, step });
        await page.goto(`/app/listings/${ID}/edit`);
        await expect(main.getByText(new RegExp(` ${step === 'price' ? 3 : 4} / 6$`))).toBeVisible();
        await expect(main.locator('[class*=_foot] button').last()).toBeEnabled();
        await shot(name);
      }
      for (const [name, listing, text] of [['page-live', ON_RENT, '₹12,500'], ['page-rented', { ...ON_RENT, status: 'SOLD', ask: false, soldAt: longAgo }, '₹12,500'], ['page-farm', { ...FARM, status: 'WAITING', sentAt: longAgo }, '142/2'], ['page-godown', { ...GODOWN, status: 'WAITING', sentAt: longAgo }, '100 HP']] as const) {
        await give(`/my-listings/${ID}`, listing);
        await page.goto(`/app/listings/${ID}`);
        await expect(main.getByText(text).first()).toBeVisible();
        await shot(name);
      }
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

test('Dashboard: routes 401; every card and line leads to its page; the new bottom bar for every role; no console error', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  for (const path of ['dashboard', 'dashboard/joined?from=2026-12-01&to=2026-12-02', 'todo', 'todo/counts', 'todo/day?day=2026-12-24', 'notes']) expect((await request.get(`${baseURL}/api/v1/admin/${path}`)).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const member = { id: ID, email: 'admin@example.com', fullName: 'Ramesh Patel', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: [] };
  await give('/auth/session', { member });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/admin/dashboard', DASHBOARD);
  await give('/admin/notes', NOTES);
  await give('/admin/listings/numbers*', NUMBERS);
  await give('/admin/todo/counts*', DASHBOARD.todo.counts);
  await give('/admin/todo?*', { items: DASHBOARD.todo.first, total: 11, nextCursor: null });
  await page.goto('/app');
  const main = page.getByRole('main');
  await expect(page.getByRole('heading', { name: 'To do today' })).toBeVisible();
  await expect(main.getByRole('link', { name: /^Demo running/ })).toHaveAttribute('href', '/app/members?status=DEMO');
  await expect(main.getByRole('link', { name: /^Suspended/ })).toHaveAttribute('href', '/app/members?status=HELD');
  // The Listings card: numbers, types and areas open the filtered list (Phase 3.4).
  for (const query of ['show=LIVE', 'show=WAITING', 'show=EXPIRED']) await expect(main.locator(`a[href="/app/listings?${query}"]`).last()).toBeVisible();
  await expect(main.getByRole('link', { name: /^3 BHK Flat/ })).toHaveAttribute('href', `/app/listings/${ID}`);
  // A computer: one line per item; a phone: one line per kind of work.
  const wide = info.project.name === 'desktop';
  for (const path of ['/app/approvals', '/app/settings/rera', '/app/settings/phones']) await expect(main.locator(wide ? `a[href^="${path}?open="]` : `li a[href="${path}"]`)).toHaveCount(1);
  if (!wide) {
    await main.getByRole('button', { name: '5 late' }).click();
    await expect(main.locator('li a[href="/app/approvals?late=1"]')).toHaveCount(1);
    await expect(main.locator('li a[href^="/app/settings/phones"]')).toHaveCount(0);
  }
  // Two charts of 7 days: new members and enquiries (Phase 10.14); under them what the website shows now.
  await expect(main.locator('caption + tbody tr')).toHaveCount(14);
  await expect(main.locator('a[href="/app/events"]').last()).toBeVisible();
  await expect(main.locator('a[href="/app/featured"]').last()).toBeVisible();
  await main.getByRole('button', { name: 'City' }).click();
  await expect(main.getByRole('link', { name: /^Junagadh.*%$/ })).toHaveAttribute('href', '/app/members?city=Junagadh');
  const narrow = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      await page.goto('/app');
      await expect(main.locator(wide ? 'a[href^="/app/approvals?open="]' : 'li a[href="/app/approvals"]')).toBeVisible();
      expect(await narrow(), `${lang} ${theme}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`dashboard-${info.project.name}-${lang}-${theme}.png`), fullPage: true });
    }
  }
  await page.context().clearCookies();
  await page.goto('/app/todo');
  await expect(main.locator('a[href*="?open="]')).toHaveCount(3);
  await expect(main.locator(`a[href^="/app/listings/"]`)).toHaveCount(1);
  // The same floating bar for every role, 14px above the end of the screen.
  if (info.project.name !== 'desktop') {
    await give('/customer/start', CUSTOMER);
    await give('/my-listings/summary', SUMMARY);
    await give('/builder/company', COMPANY);
    for (const role of ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR', 'STAFF']) {
      await give('/auth/session', { member: { ...member, role, sessionKind: 'remembered' } });
      await page.goto('/app');
      const bar = page.getByRole('navigation', { name: 'Bottom menu' });
      // Icons only: the names are for screen readers (owner, 24/12/2026).
      await expect(bar.getByRole('link', { name: 'Home', exact: true })).toBeVisible();
      expect((await bar.innerText()).trim(), role).toBe('');
      // The sky of the hour in the greeting card.
      await expect(page.locator('[data-scene]'), role).toBeVisible();
      const box = await bar.boundingBox();
      expect(Math.round((box?.y ?? 0) + (box?.height ?? 0)), role).toBe(786);
      expect(Math.round(box?.x ?? 0), role).toBe(14);
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 3.6: finding a property, its page for a buyer, saved ones.
test('Finding: routes 401; search, property page and saved ones in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  for (const path of ['properties?purpose=SELL', `properties/${ID}`, 'properties/saved', 'properties/seen']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['save', 'seen']) expect((await request.post(`${baseURL}/api/v1/properties/${ID}/${path}`, { data: { on: true }, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'CUSTOMER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/customer/start', CUSTOMER);
  await give('/lists/CITY', [{ id: ID, ...PROPERTY.city, form: null }]);
  await give('/lists/AREA?*', [{ id: ID, en: 'Moti Baug', hi: 'मोती बाग', gu: 'મોતી બાગ', form: null }]);
  await give('/lists/PROPERTY', [{ id: PROPERTY.typeId, ...PROPERTY.type, form: 'FLAT' }]);
  await drawMap(page);
  const one = { ...PROPERTY, pin: null, address: null, sold: false, saved: false, mine: false, by: 'CUSTOMER', prices: [], asked: null, confirmedAt: longAgo, cover: FILE(1, 'PHOTO').small, files: PROPERTY.files.slice(0, 4) };
  const list = { items: [one, { ...one, id: ID.replace(/0$/, '1'), sold: true, saved: true }, { ...one, id: ID.replace(/0$/, '2'), cover: null, negotiating: true }], total: 3 };
  // What is saved is kept for "no internet" (Phase 3.10): it asks for each one.
  await give('/properties/*', { ...one, saved: true, near: null, like: [] });
  await give('/properties?*', list);
  await give('/properties/saved?*', list);
  await give('/properties/seen?*', list);
  await give(`/properties/${ID}/save`, {});
  await give(`/properties/${ID}/seen`, {});
  await give(`/properties/${ID}`, { ...one, near: { lat: 21.52, lng: 70.46, metres: 500 }, like: list.items.slice(1) });
  const main = page.getByRole('main');
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${info.project.name}-${lang}-${theme}`;
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      await page.goto('/app/find');
      await expect(main.locator('li a')).toHaveCount(3);
      await main.locator('button[aria-expanded]').click();
      expect(await fits(), `find ${at}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`find-${at}.png`) });
      await main.locator('li button[aria-pressed]').first().click();
      await expect(main.locator('li button[aria-pressed]').first()).toHaveAttribute('aria-pressed', 'true');
      await main.locator('li a').first().click();
      await page.waitForURL(`**/app/find/${ID}`);
      await expect(main.locator('.leaflet-container')).toBeVisible();
      expect(await fits(), `one ${at}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`found-${at}.png`), fullPage: true });
      await page.goto('/app/saved');
      await main.locator('[role=group] button').nth(1).click();
      await expect(main.locator('li a')).toHaveCount(3);
      expect(await fits(), `saved ${at}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`saved-${at}.png`) });
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 3.10: the dashboard, near me, Lite mode, share, and what the phone keeps for "no internet".
test('Customer dashboard, near me, no internet, Lite mode: routes 401; 3 languages, Light and Dark; no console error', async ({ page, context, request, baseURL }, info) => {
  test.setTimeout(150_000);
  const w = watch(page, baseURL ?? '');
  for (const path of ['customer/home', 'properties?purpose=SELL&lat=21.522&lng=70.458&km=10']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of [`${ID}/restore`, `${ID}/files/${ID}/restore`]) expect((await request.post(`${baseURL}/api/v1/my-listings/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const member = { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'CUSTOMER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 };
  await give('/auth/session', { member });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/customer/start', { ...CUSTOMER, mode: 'BUY' });
  await give('/customer/mode', {});
  await give('/my-listings/summary', SUMMARY);
  await give('/lists/CITY', [{ id: ID, ...PROPERTY.city, form: null }]);
  await give('/lists/AREA?*', []);
  await give('/lists/PROPERTY', [{ id: PROPERTY.typeId, ...PROPERTY.type, form: 'FLAT' }]);
  await drawMap(page);
  const one = { ...PROPERTY, pin: null, address: null, sold: false, saved: false, mine: false, by: 'CUSTOMER', prices: [], asked: null, confirmedAt: longAgo, cover: null, files: [] };
  const lines = [1, 2, 3, 4].map((n) => ({ ...one, id: ID.replace(/0$/, String(n)), negotiating: n === 2, saved: n === 3 }));
  const person = { side: 'in', at: longAgo, name: 'Harshadbhai Chandravadanbhai Vaghasiya', property: one, visit: null, status: 'NEW', fresh: true, broker: false };
  await give('/customer/home', {
    ...NO_BOARD, city: PROPERTY.city, fresh: { SELL: 128, RENT: 14 }, newest: { SELL: lines, RENT: lines }, saved: 3, needs: { open: 2, fits: 41 }, waiting: { in: 2, out: 1 }, asked: 5,
    visits: [{ ...person, id: ID, visit: { at: new Date(Date.now() + 2 * 86_400_000).toISOString(), state: 'AGREED', mine: true } }], latest: [{ ...person, id: ID }, { ...person, id: ID.replace(/0$/, '1'), fresh: false, status: 'CONTACTED' }],
  });
  await give('/properties/*', { ...one, near: { lat: 21.52, lng: 70.46, metres: 500 }, like: [] });
  await give('/properties?*', { items: lines.map((l, i) => ({ ...l, away: i + 0.6 })), total: 4 });
  await give(`/properties/${ID}/seen`, {});
  await context.grantPermissions(['geolocation'], { origin: baseURL });
  await context.setGeolocation({ latitude: 21.5222, longitude: 70.4579, accuracy: 20 });
  const main = page.getByRole('main');
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  await page.goto('/app');
  await page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state);
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${info.project.name}-${lang}-${theme}`;
      await context.addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      await page.goto('/app');
      for (const [i, visits] of [1, 1, 1].entries()) {
        await main.locator('[role=group] button').nth(i).click();
        await expect(main.locator('section > a:has(svg)')).toHaveCount(4);
        await expect(main.locator('a[href^="/app/enquiries/"]')).toHaveCount(visits + (i === 0 ? 0 : 2));
        await expect(main.locator('a[href^="/app/find/"]')).toHaveCount(i === 1 ? 0 : 4);
        expect(await fits(), `dashboard ${at} ${i}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`dashboard-${at}-${i}.png`), fullPage: true });
      }
      await page.goto('/app/find');
      const near = main.locator('button[aria-busy]');
      if ((await near.getAttribute('aria-pressed')) !== 'true') await near.click();
      await expect(near).toHaveAttribute('aria-pressed', 'true');
      await expect(main.locator('li a')).toHaveCount(4);
      expect(await fits(), `near ${at}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`near-${at}.png`) });
      await page.goto(`/app/find/${ID}`);
      await expect(main.locator('a[href^="https://wa.me/?text="]')).toBeVisible();
      await expect.poll(() => page.evaluate(() => caches.has('aangan-kept'))).toBe(true);
      await page.waitForLoadState('networkidle');
      // No internet: the copy of this property, at the same address; back online the real page.
      const seen = w.errors.length;
      await context.setOffline(true);
      await page.goto(`/app/find/${ID}`).catch(() => undefined);
      await expect(page.locator('article h1')).toBeVisible();
      expect(await fits(), `offline ${at}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`offline-${at}.png`) });
      await context.setOffline(false);
      await expect(main.locator('a[href^="https://wa.me/?text="]')).toBeVisible({ timeout: 20_000 });
      // "Failed to fetch" while there is no internet is the browser's own line.
      w.errors.splice(seen);
    }
  }
  await page.goto('/app/settings');
  await main.getByRole('switch').click();
  await page.screenshot({ path: info.outputPath(`lite-${info.project.name}.png`), fullPage: true });
  await page.goto(`/app/find/${ID}`);
  await expect(main.locator('.leaflet-container')).toHaveCount(0);
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 3.7: contact with an owner, the enquiries, a visit.
test('Enquiries: routes 401; the list, one enquiry, contact and a visit in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  for (const path of ['enquiries?side=in', 'enquiries/numbers', 'enquiries/auto-reply', `enquiries/${ID}`]) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  const at = new Date(`${new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)}T05:30:00.000Z`).toISOString();
  const posts: [string, object][] = [['', { listingId: ID }], ['/auto-reply', { text: 'x' }], [`/${ID}/opened`, {}], [`/${ID}/status`, { status: 'CLOSED' }], [`/${ID}/note`, { text: 'x' }], [`/${ID}/visit`, { at }], [`/${ID}/visit/answer`, { at, yes: true }]];
  for (const [path, data] of posts) expect((await request.post(`${baseURL}/api/v1/enquiries${path}`, { data, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'CUSTOMER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/customer/start', CUSTOMER);
  await drawMap(page);
  const home = { ...PROPERTY, pin: null, address: null, sold: false, saved: false, mine: false, by: 'CUSTOMER', prices: [], confirmedAt: longAgo, cover: FILE(1, 'PHOTO').small, files: PROPERTY.files.slice(0, 4) };
  const one = { id: ID, side: 'in', at: longAgo, name: 'Venkataramanan Krishnamoorthy', property: home, visit: { at, state: 'ASKED', mine: false }, status: 'NEW', fresh: false, phone: '+919800000000', note: null, autoReply: null, rating: null };
  await give('/enquiries?*', { items: [one, { ...one, id: ID.replace(/0$/, '1'), name: 'Meera Joshi', visit: null, fresh: true }, { ...one, id: ID.replace(/0$/, '2'), name: null, property: null, visit: null, status: 'CLOSED' }], total: 3 });
  await give('/enquiries/numbers', { in: 2, out: 1 });
  await give('/enquiries/auto-reply', { text: 'Please call after 6.' });
  await give(`/enquiries/${ID}`, one);
  await give(`/properties/${ID}/seen`, {});
  await give(`/properties/${ID}`, { ...home, asked: ID, near: { lat: 21.52, lng: 70.46, metres: 500 }, like: [] });
  const main = page.getByRole('main');
  const card = page.getByRole('dialog');
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll('[role=dialog]')].every((d) => d.getBoundingClientRect().left >= 0 && d.getBoundingClientRect().right <= window.innerWidth && d.scrollWidth <= d.clientWidth));
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${info.project.name}-${lang}-${theme}`;
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      await page.goto('/app/enquiries');
      const lines = main.locator('a[href^="/app/enquiries/"]');
      await expect(lines.first()).toBeVisible();
      expect(await fits(), `enquiries ${at}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`enquiries-${at}.png`) });
      await lines.first().click();
      await page.waitForURL(`**/app/enquiries/${ID}`);
      await expect(main.getByText('+91 98000 00000')).toBeVisible();
      await expect(main.locator('textarea')).toBeVisible();
      expect(await fits(), `enquiry ${at}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`enquiry-${at}.png`), fullPage: true });
      await page.goto(`/app/find/${ID}`);
      await expect(main.locator('a[href^="https://wa.me/919800000000"]')).toBeVisible();
      // The visit: "another time" opens days and hours.
      await main.locator('section').filter({ hasText: /\d{4}, 11:00.AM/ }).getByRole('button').nth(1).click();
      await expect(card.getByRole('group').first()).toBeVisible();
      expect(await fits(), `visit ${at}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`visit-${at}.png`) });
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 3.8: requirements, loan, rent papers, invite friends, help, plan, report, stars; reports for Super Admin.
test('A plan without a feature (Phase 11.2): the page is locked and says in which plan it is; 3 languages, Light and Dark; no console error', async ({ page, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const basic = { tier: 'BASIC', name: NAMED('Basic', 'बेसिक', 'બેઝિક'), price: 499, days: 30, limits: { properties: 25, leads: 100, photos: 15, videoMinutes: 4 }, features: ['customers', 'diary'] };
  await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'BROKER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20, rights: [], off: { deals: 'LOCK', network: 'LOCK', reports: 'LOCK' } } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/support/contact', { phone: '+919800000000', whatsapp: '+919800000000' });
  await give('/my-plan', { plan: { tier: 'BASIC', name: basic.name, provisional: false, from: day(1), until: day(0) }, free: null, numbers: [{ what: 'properties', most: 25, used: 3 }], features: basic.features, waiting: 0 });
  await give('/my-plan/choices', [basic, { ...basic, tier: 'PREMIUM', name: NAMED('Premium', 'प्रीमियम', 'પ્રીમિયમ'), price: 699, features: ['customers', 'diary', 'deals', 'network', 'reports'] }]);
  for (const [lang, name] of [['en', 'Premium'], ['hi', 'प्रीमियम'], ['gu', 'પ્રીમિયમ']] as const) {
    for (const theme of ['light', 'dark']) {
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      for (const path of ['/app/deals', '/app/plan']) {
        await page.goto(path);
        await expect(page.getByRole('main').getByText(name).first()).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${lang} ${path}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`plan-${info.project.name}-${lang}-${theme}-${path.slice(5)}.png`) });
      }
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});
// Phase 11.9: places on the website that a member pays for, and what Super Admin has for them.
test('Paid places (Phase 11.9): routes 401; "Promote", its forms, prices, ads of members; 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.setTimeout(150_000);
  const w = watch(page, baseURL ?? '');
  for (const path of ['my-places', 'my-places/links', 'admin/places', 'admin/ads?tab=asked', 'admin/ads/numbers']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['my-bills/place', 'my-places/banners', 'my-places/events', `my-places/banners/${ID}`, `my-places/events/${ID}`, `my-places/banners/${ID}/photo`, `my-places/banners/${ID}/remove`, `my-places/events/${ID}/restore`, 'admin/places', `admin/ads/banners/${ID}/yes`, `admin/ads/events/${ID}/no`])
    expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const as = (role: string, sessionKind = 'remembered') => give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role, status: 'ACTIVE', sessionKind, demo: null, rowsPerPage: 20, rights: [] } });
  const all = (t: string) => NAMED(t, t, t);
  const ad = { title: 'Paint your home', line: null, place: null, price: null, link: `/vendors/${ID}` };
  const mine = (n: number, what: string, state: string, more: object = {}) => ({ what, ref: ID.replace(/0$/, String(n)), name: all('Paint your home before Diwali with Parmar Paints and Colours'), photo: null, state, until: null, bill: null, reason: null, ad: what === 'BANNER' ? ad : null, ...more });
  const offer = (what: string, price: number, days: number | null, more: object = {}) => ({ what, price, days, ready: true, full: false, ...more });
  const places = Object.fromEntries([['PROPERTY', 199, 7], ['PROJECT', 499, 7], ['SHOP', 299, 30], ['BROKER', 299, 30], ['BANNER', 999, 30], ['EVENT', 499, null]].map(([what, price, days]) => [what, { what, price, days, on: what !== 'BROKER' }]));
  const row = (n: number, more: object = {}) => ({ id: ID.replace(/0$/, String(n)), of: 'BANNER', kind: 'VENDOR', title: 'Paint your home before Diwali', text: 'Ten percent off on all colours', by: 'Parmar Paints', city: null, place: 'Motibaug', price: 'From 999', startsAt: null, endsAt: null, link: `/vendors/${ID}`, photo: null, askedAt: longAgo, owner: { id: ID, fullName: 'Rameshchandra Bhagvanjibhai Chudasama', role: 'VENDOR' }, until: null, checked: false, ...more });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/my-bills/now', { open: true, waiting: null });
  await give('/my-places/links', { items: [{ link: `/vendors/${ID}`, of: 'PAGE', name: all('Parmar Paints') }] });
  await give('/my-places', { locked: false, offers: [offer('SHOP', 299, 30), offer('BANNER', 999, 30), offer('EVENT', 499, null), offer('PROPERTY', 199, 7, { full: true })], mine: [mine(1, 'SHOP', 'RUNS', { ref: null, until: day(-6) }), mine(2, 'BANNER', 'PAY'), mine(3, 'BANNER', 'NO', { reason: 'The photo is not clear.' }), mine(4, 'PROPERTY', 'CHECK', { bill: ID })] });
  await give('/admin/places', { places, defaults: places });
  const plan = (role: string, tier: string, price: number) => ({ role, tier, name: NAMED(tier, tier, tier), price, days: 30, on: true, features: [], limits: {} });
  const plans = Object.fromEntries(['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'].map((role) => [role, { BASIC: plan(role, 'BASIC', 499), NORMAL: plan(role, 'NORMAL', 599), PREMIUM: plan(role, 'PREMIUM', 699) }]));
  await give('/admin/plans', { plans, defaults: plans });
  await give('/admin/payment', { mode: 'UPI', sample: false });
  await give('/admin/featured/numbers', { now: 1, asked: 0, over: 0 });
  await give('/admin/ads/numbers*', { asked: 2, yes: 0 });
  await give('/admin/ads?*', { items: [row(1), row(2, { of: 'EVENT', kind: 'EXPO', startsAt: day(-5), endsAt: day(-6), link: null })], nextCursor: null, total: 2 });
  const main = page.getByRole('main');
  const wide = info.project.name === 'desktop';
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light'], ['en', 'dark']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    const shot = async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${lang} ${name}`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}-${lang}-${theme}.png`), fullPage: true });
    };
    await as('VENDOR');
    await page.goto('/app/promote');
    await expect(main.getByText('₹999').first()).toBeVisible();
    await shot('promote');
    // The banner on its way: what is asked, and how it will look.
    if (!wide) await main.locator('section').last().getByRole('listitem').nth(1).getByRole('button').click();
    await (wide ? main.locator('article').nth(1).getByRole('button') : page.getByRole('dialog').getByRole('button').last()).click();
    await expect(page.getByRole('dialog').locator('input[type=file]')).toBeAttached();
    await shot('promote-banner');

    await as('SUPER_ADMIN', 'admin');
    await page.goto('/app/settings/plans?of=places');
    await expect(main.getByText('₹999').first()).toBeVisible();
    await shot('places');
    await page.goto('/app/featured?show=ads');
    await expect(main.getByText('Paint your home before Diwali').first()).toBeVisible();
    await shot('ads');
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});
// Phase 11.8 (V5-22): demo or plan over, the last days, renew and upgrade.
test('Demo or plan over (Phase 11.8): plans, what stays open, the last days, renew and upgrade; 3 languages, Light and Dark; no console error', async ({ page, baseURL }, info) => {
  test.setTimeout(150_000);
  const w = watch(page, baseURL ?? '');
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const as = (status: string, more = {}) => give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'BROKER', status, sessionKind: 'remembered', demo: null, rowsPerPage: 20, rights: [], ...more } });
  const plan = (tier: string, name: string, price: number, starts: string | null) => ({ tier, name: NAMED(name, name, name), price, days: 30, limits: { properties: 25, leads: 100, photos: 15, videoMinutes: 4 }, features: ['customers', 'diary'], starts });
  const choices = (after: string | null) => [plan('BASIC', 'Basic', 499, after), plan('NORMAL', 'Normal', 599, after), plan('PREMIUM', 'Premium', 699, null)];
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/support/contact', { phone: '+919800000000', whatsapp: '+919800000000' });
  await give('/my-bills/now', { open: true, waiting: null });
  await give('/my-bills?*', { items: [], total: 0, nextCursor: null });
  await give('/agreements?*', { items: [], total: 0, nextCursor: null });
  const main = page.getByRole('main');
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${info.project.name}-${lang}-${theme}`;
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      await as('DEMO_EXPIRED');
      await give('/my-plan', { ...NO_PLAN, last: { name: NAMED('Basic', 'Basic', 'Basic'), until: day(1) } });
      await give('/my-plan/choices', choices(null));
      await page.goto('/app/customers');
      await expect(main.getByText('₹499')).toBeVisible();
      await expect(main.locator('a[href="tel:+919800000000"]')).toBeVisible();
      expect(await fits(), `over ${at}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`over-${at}.png`), fullPage: true });
      // What is signed never costs anything.
      await main.locator('a[href="/app/agreements"]').click();
      await expect(page).toHaveURL(/\/app\/agreements$/);
      await expect(main.getByRole('tab').or(main.getByRole('button')).first()).toBeVisible();
      await expect(main.getByText('₹499')).toBeHidden();

      await as('ACTIVE', { planDaysLeft: 2 });
      await give('/my-plan', { ...NO_PLAN, plan: { tier: 'NORMAL', name: NAMED('Normal', 'Normal', 'Normal'), provisional: false, from: day(28), until: day(-2) }, next: null });
      await give('/my-plan/choices', choices(day(-2)));
      await page.goto('/app/plan');
      // Seen first: the one over his own; it starts at once.
      await expect(main.getByText('₹699')).toBeVisible();
      await expect(page.locator('a[href="/app/plan"]').filter({ hasText: /2/ }).locator('visible=true').first()).toBeVisible();
      expect(await fits(), `ends ${at}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`ends-${at}.png`), fullPage: true });
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});
// Phase 11.7: every payment with its bill, for Super Admin and the Finance Manager.
test('Payments and bills: routes 401; the list, one payment, the bill; Finance Manager; 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.setTimeout(150_000);
  const w = watch(page, baseURL ?? '');
  for (const path of ['admin/payments', 'admin/payments/numbers', `admin/payments/${ID}`]) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const as = (role: string) => give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role, status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: role === 'STAFF' ? ['finance.view'] : [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  const who = { id: ID, fullName: 'Rameshchandra Bhagvanjibhai Chudasama', firm: 'Shree Girnar Infrastructure and Developers Private Limited', role: 'BUILDER' };
  const line = (n: number, state: string, more: object = {}) => ({ id: ID.replace(/0$/, String(n)), number: `INV-100${n}`, state, provider: 'UPI', tier: 'NORMAL', name: NAMED('Normal', 'नॉर्मल', 'નોર્મલ'), days: 30, paise: 59_900, at: longAgo, paidAt: state === 'PAID' ? longAgo : null, member: who, transactionId: `41234567890${n}`, ...more });
  const paid = line(1, 'PAID');
  await give('/admin/payments?*', { items: [paid, line(2, 'WAITING'), line(3, 'EXPIRED'), line(4, 'REFUSED'), line(5, 'NEW', { transactionId: null }), line(6, 'PAID', { provider: 'RAZORPAY', transactionId: 'pay_QsT4mZk81xVbC2', firm: null })], nextCursor: null, total: 6 });
  await give('/admin/payments/numbers*', { total: 6, PAID: 2, WAITING: 2, REFUSED: 1, UNPAID: 1, month: { paise: 119_800, n: 2 } });
  await give('/admin/payments/check?*', { items: [], nextCursor: null, total: 0 });
  const one = { ...paid, sentAt: longAgo, decidedAt: longAgo, decidedBy: 'Hetal Shah', reason: null, photo: false, test: false };
  await give(`/admin/payments/${paid.id}`, { ...one, bill: { ...paid, payer: who.fullName, firm: who.firm, role: who.role, from: longAgo, to: day(28) } });
  await give(`/admin/payments/${ID.replace(/0$/, '2')}`, { ...one, ...line(2, 'WAITING'), decidedAt: null, decidedBy: null, bill: null });
  const main = page.getByRole('main');
  for (const [lang, theme, role] of [['en', 'light', 'SUPER_ADMIN'], ['hi', 'dark', 'STAFF'], ['gu', 'light', 'SUPER_ADMIN'], ['en', 'dark', 'STAFF']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    await as(role);
    const shot = async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${lang} ${name}`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}-${lang}-${theme}.png`) });
    };
    await page.goto('/app/payments');
    await expect(main.getByText('₹1,198')).toBeVisible();
    await expect(main.getByText('INV-1006').or(main.getByRole('link', { name: /Rameshchandra/ })).first()).toBeVisible();
    await shot('payments');
    await page.goto('/app/payments?show=check');
    await expect(main.locator('[aria-pressed="true"]').first()).toBeVisible();
    await shot('payments-check');
    await page.goto(`/app/payments/${paid.id}`);
    await expect(main.locator('article').getByText('INV-1001')).toBeVisible();
    await shot('payment-bill');
    await page.goto(`/app/payments/${ID.replace(/0$/, '2')}`);
    await expect(main.locator('section').nth(1).getByRole('button')).toHaveCount(2);
    await shot('payment-waits');
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 11.4: the plans with their buttons, the bill with its QR code, and how it stands after the number was typed.
test('Paying for a plan: routes 401; choose, the bill, waiting, not found; 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.setTimeout(180_000);
  const w = watch(page, baseURL ?? '');
  for (const path of ['my-bills', 'my-bills/now', `my-bills/${ID}`, `my-bills/${ID}/photo/small`]) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  // Without the signature of the company nothing is heard (Phase 11.6).
  for (const company of ['razorpay', 'cashfree']) expect((await request.post(`${baseURL}/api/v1/payment-messages/${company}`, { data: { event: 'payment_link.paid' } })).status(), company).toBe(401);
  for (const path of ['my-bills', `my-bills/${ID}/sent`, `my-bills/${ID}/page`, `my-bills/${ID}/look`]) {
    expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  }
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const basic = { tier: 'BASIC', name: NAMED('Basic', 'बेसिक', 'બેઝિક'), price: 499, days: 30, limits: { properties: 25, leads: 100, photos: 15, videoMinutes: 4 }, features: ['customers', 'diary'] };
  const bill = { id: ID, number: 'INV-1001', state: 'NEW', provider: 'UPI', tier: 'BASIC', name: basic.name, days: 30, paise: 49_900, at: longAgo, transactionId: null as string | null, sentAt: null, until: null as string | null, photo: false, reason: null as string | null, starts: null, runs: false, paidAt: null as string | null, paper: null as object | null, pay: { id: 'aangan@okaxis', name: 'Aangan', link: 'upi://pay?pa=aangan@okaxis', qr: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path d="M1 1h7v7H1z"/></svg>' } };
  const sent = { ...bill, transactionId: '412345678901', sentAt: longAgo, pay: null };
  await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'BROKER', status: 'DEMO', sessionKind: 'remembered', demo: { daysLeft: 4, totalDays: 14 }, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/support/contact', { phone: '+919800000000', whatsapp: '+919800000000' });
  await give('/my-plan', NO_PLAN);
  await give('/my-plan/choices', [basic, { ...basic, tier: 'PREMIUM', name: NAMED('Premium', 'प्रीमियम', 'પ્રીમિયમ'), price: 699, features: ['customers', 'diary', 'deals', 'network', 'reports'] }]);
  await give('/my-bills/now', { open: true, waiting: null });
  await page.route(`**/api/v1/my-bills/${ID}/look`, (r) => r.fulfill({ status: 204 }));
  for (const [lang, choose, wait, lost] of [['en', 'Choose plan: Basic', 'Basic is on', 'We did not find this payment'], ['hi', 'प्लान चुनें: बेसिक', 'बेसिक चालू है', 'यह भुगतान हमें नहीं मिला'], ['gu', 'પ્લાન પસંદ કરો: બેઝિક', 'બેઝિક ચાલુ છે', 'આ ચુકવણું અમને મળ્યું નથી']] as const) {
    for (const theme of ['light', 'dark']) {
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      const main = page.getByRole('main');
      const shot = async (name: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${lang} ${name}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}-${lang}-${theme}.png`) });
      };
      await page.goto('/app/plan');
      await expect(main.getByRole('button', { name: choose })).toBeEnabled();
      await shot('choose');
      await give(`/my-bills/${ID}`, bill);
      await page.goto(`/app/plan/${ID}`);
      await expect(main.getByText('INV-1001')).toBeVisible();
      await expect(main.locator('button[type="submit"]')).toBeDisabled();
      await main.locator('input[inputmode="numeric"]').fill('41234567890123');
      await expect(main.locator('input[inputmode="numeric"]')).toHaveValue('412345678901');
      await expect(main.locator('button[type="submit"]')).toBeEnabled();
      await shot('pay');
      await main.locator('input[inputmode="numeric"]').fill('');
      // Phase 11.6: through a company, and back from its page.
      await give(`/my-bills/${ID}`, { ...bill, provider: 'RAZORPAY', pay: { company: 'RAZORPAY', started: true } });
      await page.goto(`/app/plan/${ID}?back=1`);
      await expect(main.getByRole('status')).toContainText('Razorpay');
      await expect(main.locator('input')).toHaveCount(0);
      await shot('pay-company');
      await give(`/my-bills/${ID}`, { ...sent, state: 'WAITING', runs: true, until: day(0) });
      await page.goto(`/app/plan/${ID}`);
      await expect(main.getByRole('heading', { name: wait })).toBeVisible();
      await shot('pay-waits');
      await give(`/my-bills/${ID}`, { ...sent, state: 'REFUSED', reason: 'No payment with this number came to our bank account.' });
      await page.goto(`/app/plan/${ID}`);
      await expect(main.getByRole('heading', { name: lost })).toBeVisible();
      await shot('pay-lost');
      // Phase 11.7: received, with its bill; and "My bills".
      const paid = { ...sent, state: 'PAID', paidAt: longAgo };
      await give(`/my-bills/${ID}`, { ...paid, runs: true, paper: { ...paid, payer: 'Kiran Vyas', firm: 'Shree Girnar Infrastructure and Developers Private Limited', role: 'BROKER', from: longAgo, to: day(28) } });
      await page.goto(`/app/plan/${ID}`);
      await expect(main.locator('article').getByText('INV-1001')).toBeVisible();
      await shot('bill');
      await give('/my-bills?*', { items: [paid, { ...sent, id: ID.replace(/0$/, '1'), number: 'INV-1002', state: 'REFUSED' }], nextCursor: null, total: 2 });
      await page.goto('/app/plan');
      await main.getByRole('link', { name: /INV-1001/ }).scrollIntoViewIfNeeded();
      await shot('bills');
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});
test('Help: routes 401; every page of Phase 3.8 in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.setTimeout(180_000);
  const w = watch(page, baseURL ?? '');
  for (const path of ['requirements', `requirements/${ID}`, 'referral', 'admin/listings?reported=1']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['requirements', `requirements/${ID}`, `requirements/${ID}/open`, 'reports', `enquiries/${ID}/rating`, `admin/listings/${ID}/reports-done`]) {
    expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  }
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/my-plan', { plan: null, free: NAMED('Free', 'Free', 'Free'), numbers: [{ what: 'properties', most: 3, used: 2 }, { what: 'photos', most: 15, used: null }], features: ['requirements', 'homeSetup', 'papers'], waiting: 0 });
  const as = (role: string) => give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role, status: 'ACTIVE', sessionKind: role === 'CUSTOMER' ? 'remembered' : 'admin', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/customer/start', CUSTOMER);
  await give('/lists/CITY', [{ id: ID, ...PROPERTY.city, form: null }]);
  await give('/lists/AREA?*', [{ id: ID, en: 'Moti Baug', hi: 'मोती बाग', gu: 'મોતી બાગ', form: null }]);
  await give('/lists/PROPERTY', [{ id: PROPERTY.typeId, ...PROPERTY.type, form: 'FLAT' }]);
  await give('/support/contact', { phone: '+919800000000', whatsapp: '+919800000000' });
  await give('/my-listings/summary', { counts: {}, used: 2, most: 3, ask: [], renew: [], drafts: [], videoMinutes: 4 });
  await give('/referral', { code: 'ABCDEFGHJK', each: 100, joined: 3, waiting: 100, points: 200 });
  await drawMap(page);
  const need = { id: ID, purpose: 'SELL', typeId: PROPERTY.typeId, cityId: ID, areaId: ID, min: null, max: 4_500_000, bhk: 3, furnishing: null, tenant: null, possession: 'READY', zone: null, road: false, note: 'Near a school', type: PROPERTY.type, form: 'FLAT', city: PROPERTY.city, area: NAMED('Moti Baug', 'मोती बाग', 'મોતી બાગ'), open: true, at: longAgo, found: 12 };
  await give('/requirements?*', { items: [need, { ...need, id: ID.replace(/0$/, '1'), purpose: 'RENT', max: 12_000, found: 0 }], total: 2 });
  const home = { ...PROPERTY, pin: null, address: null, sold: false, saved: false, mine: false, by: 'CUSTOMER', prices: [], asked: ID, reported: false, rating: { stars: 4.3, n: 3 }, confirmedAt: longAgo, cover: null, files: [] };
  await give(`/enquiries/${ID}`, { id: ID, side: 'out', at: longAgo, name: 'Ramesh Patel', contact: null, project: null, property: home, visit: null, status: null, fresh: false, phone: '+919800000000', note: null, autoReply: null, rating: { stars: 4, points: ['POLITE'] } });
  await give(`/properties/${ID}/seen`, {});
  await give(`/properties/${ID}`, { ...home, near: { lat: 21.52, lng: 70.46, metres: 500 }, like: [] });
  await give(`/admin/listings/${ID}`, { ...LISTED('LIVE'), reports: [{ id: ID, reason: 'SOLD', note: 'He said so on the phone', at: longAgo, by: { id: ID, ...PERSON, role: 'CUSTOMER' } }] });
  await give('/admin/listings?*', { items: [{ ...LISTED('LIVE'), reports: 2 }], total: 1 });
  await give('/admin/listings/numbers*', NUMBERS);
  const main = page.getByRole('main');
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${info.project.name}-${lang}-${theme}`;
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      await as('CUSTOMER');
      const pages: [string, string, string][] = [
        ['requirements', 'requirements', 'li a[href="/app/find"]'],
        ['requirements/add', 'new', 'textarea'],
        ['loan', 'loan', 'ol li'],
        ['papers', 'papers', 'article'],
        ['friends', 'friends', 'a[href^="https://wa.me/"]'],
        ['help', 'help', 'details'],
        ['plan', 'plan', 'a[href^="tel:"]'],
        [`enquiries/${ID}`, 'stars', 'button[data-on]'],
        [`find/${ID}`, 'found', OPENS],
      ];
      for (const [path, name, shows] of pages) {
        await page.goto(`/app/${path}`);
        await expect(main.locator(shows).first(), `${name} ${at}`).toBeVisible();
        expect(await fits(), `${name} ${at}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`${name}-${at}.png`), fullPage: true });
      }
      // Something wrong here?
      await main.locator(OPENS).last().click();
      await page.getByRole('dialog').getByRole('group').getByRole('button').first().click();
      await expect(page.getByRole('dialog').getByRole('textbox')).toBeVisible();
      await page.screenshot({ path: info.outputPath(`report-${at}.png`) });
      await as('SUPER_ADMIN');
      await page.goto('/app/listings?show=REPORTED');
      await expect(main.locator(`a[href="/app/listings/${ID}"]`).first()).toBeVisible();
      expect(await fits(), `reported ${at}`).toBe(true);
      await page.goto(`/app/listings/${ID}`);
      await expect(main.getByText('He said so on the phone')).toBeVisible();
      expect(await fits(), `reports ${at}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`reports-${at}.png`), fullPage: true });
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 3.9: agreements, "Sell with a broker", "Add a property for me"; a broker's Home; the record for Super Admin.
test('Agreements: routes 401; every page of Phase 3.9 in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.setTimeout(240_000);
  const w = watch(page, baseURL ?? '');
  for (const path of ['agreements', 'agreements/numbers', 'agreements/line', `agreements/${ID}`, `brokers?listingId=${ID}`, `my-listings/${ID}/broker`, 'helping', 'helping/ABCDEFGH']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['agreements', ...['accept', 'counter', 'reject', 'withdraw', 'end'].map((what) => `agreements/${ID}/${what}`), `my-listings/${ID}/to-owner`, 'helping', `helping/${ID}/stop`, 'helping/ABCDEFGH/start']) {
    expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  }
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const as = (role: string) => give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role, status: 'ACTIVE', sessionKind: role === 'SUPER_ADMIN' ? 'admin' : 'remembered', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/customer/start', CUSTOMER);
  await give('/lists/PROPERTY', [{ id: PROPERTY.typeId, ...PROPERTY.type, form: 'FLAT' }]);
  await give('/my-listings/summary', { counts: {}, used: 2, most: 3, ask: [], renew: [], drafts: [], videoMinutes: 4 });
  await give('/enquiries/numbers', { in: 1, out: 0 });
  await give('/agreements/numbers', { waiting: 1 });
  await drawMap(page);
  const line = {
    en: 'Aangan only keeps the record of this agreement. The money is between the two of you. Aangan is not responsible for any payment, loss or dispute.',
    hi: 'आंगन सिर्फ इस समझौते का रिकॉर्ड रखता है। पैसों का लेन-देन आप दोनों के बीच है।',
    gu: 'આંગન ફક્ત આ કરારનો રેકોર્ડ રાખે છે. પૈસાની લેવડ-દેવડ તમારા બંને વચ્ચે છે.',
  };
  await give('/agreements/line', line);
  const terms = { feeKind: 'PERCENT', fee: 1.5, days: 90, exclusive: false, words: 'Visits only on Sunday. The key is with the guard.' };
  const { purpose, form, type, city, bhk, size, unit, price } = PROPERTY;
  const soon = new Date(Date.now() + 6 * 86_400_000).toISOString();
  const asked = { id: ID, number: 'AG-00007', kind: 'OWNER_BROKER', state: 'PENDING', mine: false, turn: 'ME', other: 'Meena Shah', property: { purpose, form, type, city, area: NAMED('Moti Baug', 'मोती बाग', 'મોતી બાગ'), bhk, size, unit, price, cover: null }, terms, at: longAgo, answerBy: soon, validUntil: null };
  const act = (what: string, mine: boolean) => ({ what, no: 1, mine, at: longAgo, note: null, termsAt: longAgo, moneyAt: longAgo });
  const full = { ...asked, no: 1, agreedNo: null, versions: [{ no: 1, mine: false, at: longAgo, terms }], acts: [act('SENT', false)], me: 'Bharat Properties and Land Consultants', acceptedAt: null, endedAt: null, line, phone: null, open: null, listingId: null };
  await give('/agreements?*', { items: [asked, { ...asked, id: ID.replace(/0$/, '1'), state: 'ACTIVE', turn: null, answerBy: null, validUntil: soon }], total: 2 });
  await give('/my-listings?*', { items: [{ ...PROPERTY, status: 'LIVE' }], total: 1 });
  await give(`/my-listings/${ID}`, { ...PROPERTY, status: 'LIVE' });
  await give(`/my-listings/${ID}/broker`, { agreement: null });
  await give('/brokers?*', { items: ['Bharat Properties and Land Consultants', 'Girnar Estate'].map((name, i) => ({ pick: `p${i}`, name, city: 'Junagadh', office: i ? null : 'Bharat House, Kalwa Chowk', years: i ? null : 14, photo: null, sold: i ? 0 : 7, areas: [], verified: i === 0, since: longAgo })), more: true, area: NAMED('Moti Baug', 'मोती बाग', 'મોતી બાગ'), seed: 3 });
  await give('/helping', [
    { id: ID, code: 'ABCDEFGH', state: 'OPEN', helper: null, until: soon, agreementId: null },
    { id: ID.replace(/0$/, '1'), code: 'BCDEFGHJ', state: 'SENT', helper: 'Kiran Vyas', until: soon, agreementId: ID },
  ]);
  await give('/helping/ABCDEFGH', { owner: 'Meena Shah', state: 'OPEN', listingId: null });
  await give(`/admin/listings/${ID}`, { ...LISTED('LIVE'), agreements: [{ id: ID, number: 'AG-00007', kind: 'OWNER_BROKER', state: 'ACTIVE', from: 'Meena Shah', to: 'Bharat Properties', terms, at: longAgo, validUntil: soon }] });
  const main = page.getByRole('main');
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  const ask = `/agreements/${ID}`;
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${info.project.name}-${lang}-${theme}`;
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      const see = async (path: string, name: string, shows: string) => {
        await page.goto(`/app/${path}`);
        await expect(main.locator(shows).first(), `${name} ${at}`).toBeVisible();
        expect(await fits(), `${name} ${at}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`${name}-${at}.png`), fullPage: true });
      };
      await as('BROKER');
      await give(ask, full);
      await see('', 'broker-home', 'a[href="/app/agreements"]');
      await see('agreements', 'agreements', `a[href="/app/agreements/${ID}"]`);
      await see(`agreements/${ID}`, 'asked', 'ol li');
      // Accept is off until both boxes are ticked.
      await main.locator('section').first().getByRole('button').first().click();
      const card = page.getByRole('dialog');
      const yes = card.getByRole('button').last();
      await expect(yes).toBeDisabled();
      for (const n of [0, 1]) await card.getByRole('checkbox').nth(n).click();
      await expect(yes).toBeEnabled();
      await page.screenshot({ path: info.outputPath(`accept-${at}.png`) });
      await give(ask, { ...full, state: 'ACTIVE', turn: null, answerBy: null, validUntil: soon, agreedNo: 1, acts: [act('SENT', false), act('ACCEPTED', true)], phone: '+919800000000', open: { ...PROPERTY, status: 'LIVE' } });
      await page.goto('/app');
      await see(`agreements/${ID}`, 'active', 'a[href="tel:+919800000000"]');
      await as('CUSTOMER');
      await see('with-broker', 'which', `a[href="/app/with-broker/${ID}"]`);
      await see(`with-broker/${ID}`, 'brokers', 'ul button');
      await main.locator('ul button').first().click();
      await expect(main.locator('textarea')).toBeVisible();
      expect(await fits(), `terms ${at}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`terms-${at}.png`), fullPage: true });
      await see('add-for', 'add-for', 'a[href^="https://wa.me/"]');
      await see('add-for/ABCDEFGH', 'offer', '[role=group] button');
      await as('SUPER_ADMIN');
      await page.goto(`/app/listings/${ID}`);
      await expect(main.getByText(/AG-00007/)).toBeVisible();
      expect(await fits(), `record ${at}`).toBe(true);
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// After Phase 3.10 (owner, 25/12/2026): the records of agreements for Super Admin, several test accounts, "Add test properties", the arrow beside the title.
test('Records of agreements, test accounts, the arrow: routes 401, 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.setTimeout(150_000);
  const w = watch(page, baseURL ?? '');
  for (const path of ['admin/agreements', 'admin/agreements/numbers', `admin/agreements/${ID}`, 'admin/test-panel']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['admin/test-panel/fill', 'admin/test-panel/open']) expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id: ID, email: 'admin@example.com', fullName: 'Ramesh Patel', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  const names = ['Test Customer 1', 'Test Customer 2', 'Test Broker 1', 'Test Staff'];
  await give('/admin/test-panel', { on: true, defaults: { on: true }, accounts: names.map((name, i) => ({ id: ID.replace(/0$/, String(i)), name, role: name.split(' ')[1]?.toUpperCase() })) });
  await give('/admin/listings?*', { items: [], total: 0 });
  const terms = { feeKind: 'PERCENT', fee: 1.5, days: 90, exclusive: false, words: 'Visits only on Sunday. The key is with the guard.' };
  const { purpose, form, type, city, bhk, size, unit, price } = PROPERTY;
  const [from, to] = ['Meena Harshadbhai Chudasama', 'Bharat Properties and Land Consultants'];
  const row = { id: ID, number: 'AG-00007', kind: 'OWNER_BROKER', state: 'ENDED', mine: true, turn: null, from, other: to, property: { purpose, form, type, city, area: NAMED('Moti Baug', 'मोती बाग', 'મોતી બાગ'), bhk, size, unit, price, cover: null }, terms, at: longAgo, answerBy: null, validUntil: null };
  const person = (fullName: string, role: string) => ({ id: ID, fullName, role, city: 'Junagadh', email: 'somebody.with.a.long.name@example.com', phone: '+919800000000', closed: false });
  await give('/admin/agreements?*', { items: [row], total: 1 });
  await give('/admin/agreements/numbers', { waiting: 0, active: 0, old: 1, total: 1 });
  await give(`/admin/agreements/${ID}`, {
    ...row, no: 1, agreedNo: 1, versions: [{ no: 1, mine: true, at: longAgo, terms }], me: from, acceptedAt: longAgo, endedAt: longAgo, line: { en: 'Aangan only keeps the record.', hi: 'आंगन सिर्फ रिकॉर्ड रखता है।', gu: 'આંગન ફક્ત રેકોર્ડ રાખે છે.' },
    acts: [{ what: 'SENT', no: 1, mine: true, at: longAgo, note: null, termsAt: longAgo, moneyAt: longAgo }, { what: 'ENDED', no: 1, mine: null, at: longAgo, note: 'PROPERTY_REMOVED', termsAt: null, moneyAt: null }],
    from: person(from, 'CUSTOMER'), to: person(to, 'BROKER'), listing: { id: ID, there: false, deletedAt: longAgo, address: 'B-402, Shanti Flats, Moti Baug' }, deals: [], test: false,
  });
  const main = page.getByRole('main');
  const arrow = page.locator('main, header').locator('button:has(+ div h1)').filter({ visible: true });
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${info.project.name}-${lang}-${theme}`;
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      const see = async (path: string, name: string, shows: string) => {
        await expect(main.getByText(shows).first(), `${name} ${at}`).toBeVisible();
        await expect(arrow, `${name} ${at}`).toHaveCount(1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${at}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`${name}-${at}.png`), fullPage: true });
        expect(new URL(page.url()).pathname).toBe(`/app/${path}`);
      };
      await page.goto('/app/switch-panel');
      await expect(main.locator('ul button')).toHaveCount(4);
      await see('switch-panel', 'switch', '2');
      await page.goto('/app/agreements');
      await see('agreements', 'records', from);
      await main.locator(`a[href="/app/agreements/${ID}"]`).click();
      await see(`agreements/${ID}`, 'record', 'B-402, Shanti Flats, Moti Baug');
      await expect(main.getByText('+919800000000')).toHaveCount(2);
      await arrow.click();
      await see('agreements', 'records-again', from);
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 2.8: My notes, the calendar with its week, From - To.
test('Dashboard: my notes, a day of the calendar, From - To in 3 languages, Light and Dark; no console error', async ({ page, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id: ID, email: 'admin@example.com', fullName: 'Ramesh Patel', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/admin/dashboard', DASHBOARD);
  await give('/admin/notes', NOTES);
  await give('/admin/listings/numbers*', NUMBERS);
  await give('/admin/notes/*/done', {});
  await give('/admin/todo/day?*', { ...DASHBOARD.todo, counts: { account: 1, listing: 0, rera: 0, shop: 0, review: 0, locker: 0, payment: 0, ad: 0, phone: 0, demo: 0 }, first: DASHBOARD.todo.first.slice(0, 1) });
  await give('/admin/dashboard/joined?*', { by: 'month', days: ['2026-10-01', '2026-11-01', '2026-12-01'].map((day, i) => ({ day, members: 20 + i })) });
  // Notes, the day and From - To: the three buttons that open a small card, in this order.
  const opens = page.locator('main button[aria-expanded]');
  const card = page.getByRole('dialog');
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll('[role=dialog]')].every((d) => d.getBoundingClientRect().left >= 0 && d.getBoundingClientRect().right <= window.innerWidth && d.scrollWidth <= d.clientWidth));
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light'], ['en', 'dark']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    await page.goto('/app');
    await expect(opens).toHaveCount(3);
    for (const [i, name] of ['notes', 'day', 'dates'].entries()) {
      await opens.nth(i).scrollIntoViewIfNeeded();
      await opens.nth(i).click();
      await expect(card).toBeVisible();
      if (name === 'notes') await expect(card.getByRole('checkbox')).toHaveCount(2);
      expect(await fits(), `${name} ${lang} ${theme}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}-${lang}-${theme}.png`) });
      await page.keyboard.press('Escape');
      await expect(card).toHaveCount(0);
    }
  }
  // Another day: its work, then back to today.
  await opens.nth(1).click();
  await card.getByRole('button', { name: 'Next month' }).click();
  await card.getByRole('button', { name: /^15\// }).click();
  await expect(page.getByRole('heading', { name: /^To do on 15\/\d{2}\/\d{4}$/ })).toBeVisible();
  await expect(page.getByRole('main').locator('a[href^="/app/todo?day="]')).toHaveCount(1);
  await page.getByRole('main').getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'To do today' })).toBeVisible();
  await opens.nth(2).click();
  await card.getByRole('button', { name: 'Month before' }).click();
  await card.getByRole('button', { name: /^10\// }).click();
  await card.getByRole('button', { name: /^20\// }).click();
  await card.getByRole('button', { name: 'Show' }).click();
  await expect(page.getByRole('main').getByText('63 joined')).toBeVisible();
  await opens.nth(0).click();
  await card.getByRole('checkbox').first().click();
  await expect(card.getByRole('button', { name: 'Undo' })).toBeVisible();
  // Nothing typed: Back closes only the card.
  await page.goBack();
  await expect(card).toHaveCount(0);
  await expect(page).toHaveURL(/\/app$/);
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

test('Search: routes 401, the box on Home, tabs and results; no console error', async ({ page, request, baseURL }) => {
  const w = watch(page, baseURL ?? '');
  const id = '00000000-0000-4000-8000-000000000000';
  for (const path of ['', '/members', '/listings', '/team', '/invites', '/lists']) expect((await request.get(`${baseURL}/api/v1/admin/search${path}?q=ramesh`)).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id, email: 'admin@example.com', fullName: 'Ramesh Patel', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/admin/dashboard', DASHBOARD);
  await give('/admin/notes', NOTES);
  await give('/admin/listings/numbers*', NUMBERS);
  await give('/admin/search?*', { members: 0, listings: 1, team: 1, invites: 0, lists: 1 });
  await give('/admin/search/listings?*', { items: [LISTED('WAITING')], total: 1, nextCursor: null });
  await give('/admin/search/team?*', { items: [{ id, fullName: 'Meena Joshi', role: 'STAFF', email: 'meena@example.com', open: true }], total: 1, nextCursor: null });
  await give('/admin/search/lists?*', { items: [{ id, kind: 'AREA', en: 'Station Road', hi: null, gu: null, shown: true, city: { id, en: 'Junagadh', hi: null, gu: null } }], total: 1, nextCursor: null });
  await page.goto('/app');
  await page.getByRole('link', { name: 'Name, phone, email, RERA, city...' }).click();
  await page.getByRole('searchbox', { name: 'Search', exact: true }).fill('station');
  await expect(page.getByRole('main').locator(`a[href="/app/listings/${ID}"]`)).toBeVisible();
  await page.getByRole('button', { name: /^Team/ }).click();
  await expect(page.getByRole('link', { name: /Meena Joshi/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Members/ })).toHaveCount(0);
  await page.getByRole('button', { name: /^Categories, cities/ }).click();
  await expect(page.getByRole('link', { name: /Station Road/ })).toBeVisible();
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Owner rule (17 Dec): the security check box fills the card on small phones, and Send OTP + Google stay off until
// Cloudflare says Success. (A robot may never get Success from the real key; then both must simply stay off.)
for (const width of [320, 360]) {
  test(`login at ${width}px: security check box as wide as the card; buttons off until Success`, async ({ page, baseURL }) => {
    const w = watch(page, baseURL ?? '');
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/login');
    await page.getByLabel('Email').fill('ramesh@gmail.com');
    const token = page.locator('input[name="cf-turnstile-response"]');
    await expect(token).toBeAttached({ timeout: 20_000 });
    const [box, field] = await Promise.all([
      token.evaluate((el) => el.parentElement!.getBoundingClientRect().toJSON() as DOMRect),
      page.locator('[data-field]').filter({ has: page.getByLabel('Email') }).evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect),
    ]);
    expect(Math.abs(box.left - field.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.right - field.right)).toBeLessThanOrEqual(1);
    const solved = (await token.inputValue()) !== '';
    for (const name of ['Send OTP', 'Continue with Google']) {
      const button = page.getByRole('button', { name });
      if (solved) await expect(button).toBeEnabled();
      else await expect(button).toBeDisabled();
    }
    expect(w.api).toEqual([]);
    expect(w.errors).toEqual([]);
  });
}

test('register: step 1 and step 2 buttons, consent, field rules, security check box', async ({ page, baseURL }) => {
  const w = watch(page, baseURL ?? '');
  const ready = page.waitForResponse(/register\/prefill/);
  await page.goto('/register');
  await ready;
  await expect(page.getByRole('link', { name: 'Have an account?' })).toHaveAttribute('href', '/login');
  // Nothing is chosen at first: Continue explains what is missing (one line, red box).
  const next = page.getByRole('button', { name: 'Continue', exact: true });
  await next.click({ force: true });
  await expect(page.getByRole('alert').filter({ hasText: 'Pick the one role' })).toBeVisible();
  await page.getByRole('radio', { name: /Broker/ }).click();
  await next.click({ force: true });
  await expect(page.getByRole('alert').filter({ hasText: 'Tick both boxes' })).toBeVisible();
  for (const name of ['Terms & Conditions', 'Privacy Policy']) {
    await page.getByRole('button', { name }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'I agree' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.getByRole('checkbox', { name })).toHaveAttribute('aria-checked', 'true');
  }
  // Role + both boxes: goes on by itself (owner, 16 Dec).
  await expect(page.getByText('Step 2 of 2')).toBeVisible();
  await expect(page.getByText('Fixed')).toBeVisible();
  // Field rules (V5-28): a short hint after leaving a wrong field; the phone takes only 10 digits.
  const name = page.getByLabel('Full name');
  await name.fill('R2');
  await name.blur();
  await expect(page.getByText('Enter your full name (letters only).')).toBeVisible();
  await name.fill('Ramesh Patel');
  const phone = page.getByLabel('Phone number');
  await phone.pressSequentially('98765432109');
  await expect(phone).toHaveValue(/^98765\s?43210$/);
  const send = page.getByRole('button', { name: 'Send code' });
  await expect(send).toBeDisabled();
  await page.getByLabel('Email').fill('ramesh@gmail.com');
  await expect(page.locator('input[name="cf-turnstile-response"], button:has-text("Check again")').first()).toBeAttached({
    timeout: 20_000,
  });
  await expect(page.getByRole('button', { name: 'Continue to dashboard' })).toHaveAttribute('aria-disabled', 'true');
  // Back in a half-filled form asks first (owner, 24/12/2026).
  const question = page.getByRole('alertdialog', { name: 'Cancel registration?' });
  await page.goBack();
  await question.getByRole('button', { name: 'No, continue' }).click();
  await expect(name).toHaveValue('Ramesh Patel');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByText('Step 1 of 2')).toBeVisible();
  await expect(page.getByRole('radio', { name: /Broker/ })).toBeChecked();
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 6.1: the builder's company. The website answers only what everybody may see; the page is looked at with a made-up builder.
test('Builder company: routes 401; Directory opens with builders; public page without a number of a person; 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  expect((await request.get(`${baseURL}/api/v1/builder/company`)).status()).toBe(401);
  for (const path of ['', '/pictures/logo', '/pictures/banner', '/pictures/logo/remove']) expect((await request.post(`${baseURL}/api/v1/builder/company${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  const list = (await (await request.get(`${baseURL}/api/v1/site/builders`)).json()) as { items: Record<string, unknown>[] };
  for (const one of list.items) expect(Object.keys(one).sort()).toEqual(['city', 'id', 'logo', 'name', 'projects', 'rera', 'role', 'since']);
  expect((await request.get(`${baseURL}/api/v1/site/builders/${ID}`)).status()).toBe(404);
  await page.goto('/directory');
  await expect(page.getByRole('button', { name: 'Builders' })).toHaveAttribute('aria-pressed', 'true');
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/account/consent', { current: true, policyVersion: '1' });
  await give('/builder/leads/numbers', { counts: { NEW: 0, CONTACTED: 0, CLOSED: 0 }, total: 0, notGiven: 0, waiting: 0 });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/auth/session', { member: { id: ID, email: 'hitesh@example.com', fullName: 'Hitesh Shah', role: 'BUILDER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  await give('/builder/company', { publicId: null, name: 'Girnar Developers and Infrastructure Private Limited', since: 2008, about: 'Flats and shops.', address: null, city: 'Junagadh', logo: null, banner: null, rera: { verified: 'PR/GJ/JUNAGADH/RAA00001', waiting: null, refused: null } });
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    await page.goto('/app/company');
    await expect(page.getByRole('main').getByRole('heading', { name: 'Girnar Developers' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`company-${info.project.name}-${lang}-${theme}.png`), fullPage: true });
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 8.1: the shop of a vendor. The website answers only what everybody may see; the panel is looked at with a made-up vendor.
test('Shop of a vendor: routes 401; Directory > Vendors with kind of work and city; the form in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  expect((await request.get(`${baseURL}/api/v1/vendor/shop`)).status()).toBe(401);
  for (const path of ['vendor/shop', 'vendor/shop/photo', 'vendor/shop/photo/remove']) expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  const list = (await (await request.get(`${baseURL}/api/v1/site/vendors`)).json()) as { items: Record<string, unknown>[]; categories: { id: string; en: string }[] };
  for (const one of list.items) expect(Object.keys(one).sort()).toEqual(['areas', 'categories', 'city', 'id', 'name', 'photo', 'rating', 'verified']);
  expect(list.categories.length).toBeGreaterThan(0);
  expect((await request.get(`${baseURL}/api/v1/site/vendors/${ID}`)).status()).toBe(404);
  await page.goto('/directory');
  await page.getByRole('button', { name: 'Vendors' }).click();
  await expect(page.getByRole('button', { name: 'Vendors' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Kind of work').selectOption({ label: list.categories[0]?.en ?? '' });
  await expect(page).toHaveURL((url) => url.searchParams.get('kind') === list.categories[0]?.id);
  await expect(page.getByRole('main').getByText(/^(No shop of this kind here|View shop)$/).first()).toBeVisible();
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/auth/session', { member: { id: ID, email: 'kala@example.com', fullName: 'Kalaben Rathod', role: 'VENDOR', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  const areas = ['MG Road', 'Moti Baug', 'Zanzarda Road', 'Timbawadi', 'Joshipura'].map((name, i) => ({ id: ID.replace(/0$/, String(i)), en: name, hi: null, gu: null }));
  const name = 'Shree Kala Interiors, Furniture and Modular Kitchens';
  await give('/vendor/shop', { ...NO_SHOP, publicId: ID, name, address: '12, Station Road', opensAt: 570, closesAt: 1290, closedDays: [0], categories: list.categories, categoryIds: list.categories.slice(1, 3).map((c) => c.id), areas, areaIds: [areas[0]?.id] });
  const main = page.getByRole('main');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    const shot = async (what: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), what).toBe(true);
      await page.screenshot({ path: info.outputPath(`${what}-${info.project.name}-${lang}-${theme}.png`), fullPage: true });
    };
    await page.goto('/app/shop');
    await expect(main.getByRole('heading', { name })).toBeVisible();
    await shot('shop');
    await page.goto('/app');
    await expect(main.getByRole('heading', { name })).toBeVisible();
    await shot('vendor-home');
    await page.goto('/directory?show=vendors');
    await expect(main.locator('select').first()).toBeVisible();
    await shot('vendors');
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 7.1: the panel of a developer, looked at with a made-up one.
const COMPANY = { publicId: ID, name: 'Sorath Township and Land Developers Private Limited', since: 1998, about: 'Townships and plotting.', address: null, city: 'Junagadh', logo: null, banner: null, rera: { verified: 'PR/GJ/JUNAGADH/RAA00002', waiting: null, refused: null } };
const DEVELOPER = { id: ID, email: 'jayesh@example.com', fullName: 'Jayesh Vora', role: 'DEVELOPER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 };
/** Home of a developer (Phase 7.9): made-up numbers. */
const DEVELOPER_WAITS = { counts: { NEW: 1, CONTACTED: 1, CLOSED: 0 }, total: 2, notGiven: 0, waiting: 1, others: { INVEST: 2, LAND: 1, SALE: 0, ASKED: 0, PAPERS: 1 } };
const DEVELOPER_BOARD = {
  customers: { waiting: 1, notGiven: 0 }, visitsToday: 1, units: { free: 64, booked: 18, sold: 54 }, liveProjects: 2,
  projects: [{ id: ID, name: 'Girnar Greens Township and Villas', free: 47, booked: 10, sold: 16, done: 60 }, { id: ID.replace(/0$/, '1'), name: 'Kesar Plots', free: 0, booked: 0, sold: 0, done: null }],
  sold: Array.from({ length: 6 }, (_, i) => ({ month: `2026-${String(7 + i).padStart(2, '0')}-01`, n: i * 2, value: i * 7_250_000, noPrice: i === 5 ? 1 : 0 })),
  money: { plan: 227_000_000, out: 133_400_000, in: 177_700_000 },
  latest: [{ id: ID, name: 'Rameshchandra Bhagvanjibhai Chudasama', project: { id: ID, name: 'Girnar Greens Township and Villas' }, to: null, source: 'ASKED', broker: null, status: 'NEW', fresh: true, at: '2026-12-26T05:00:00.000Z', visit: null }],
  partners: [{ id: ID.replace(/0$/, '2'), kind: 'LAND', at: '2026-12-25T05:00:00.000Z', name: 'Meenakshiben Solanki', role: 'CUSTOMER', city: 'Junagadh', project: null, details: { words: null, place: 'Khamdhrol', size: 6, unit: 'VIGHA' }, status: 'CONTACTED', fresh: false }],
  next: [{ id: ID, at: '2027-01-04T05:30:00.000Z', state: 'ASKED', mine: false, lead: { id: ID, name: 'Rameshchandra Bhagvanjibhai Chudasama' }, project: 'Girnar Greens Township and Villas', to: null }],
};
test('Developer: Home and the company in 3 languages, Light and Dark; no console error', async ({ page, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/auth/session', { member: DEVELOPER });
  await give('/builder/company', COMPANY);
  await give('/builder/leads/numbers', DEVELOPER_WAITS);
  await give('/developer/dashboard', DEVELOPER_BOARD);
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    for (const path of ['/app', '/app/company']) {
      await page.goto(path);
      await expect(page.getByRole('main').getByRole('heading', { name: 'Sorath Township' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${path} ${lang}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`developer${path.replaceAll('/', '-')}-${info.project.name}-${lang}-${theme}.png`), fullPage: true });
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 7.2: the land bank, looked at with a made-up developer and a made-up Super Admin.
const LAND = { id: ID, name: 'Khamdhrol road land behind the old mill, big part', place: 'Khamdhrol', address: 'Khamdhrol road, after the canal', surveys: '123/1, 123/2, 125 paiki', size: 32.5, unit: 'VIGHA', pin: null, note: 'All papers are here.', at: '2026-12-01T10:00:00Z', papers: { NA: { state: 'DONE', no: 'NA/JND/778/26', on: '2024-11-20' }, TP: { state: 'APPLIED', no: null, on: '2026-06-02' }, PERMIT: { state: 'REFUSED', no: 'DEV/0142', on: null }, RERA: { state: null, no: null, on: null } } };
test('Land bank: routes 401; list, one land, writing one down and the page of Super Admin in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  for (const path of ['developer/lands', `developer/lands/${ID}`, `admin/lands/${ID}`]) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['', `/${ID}`, `/${ID}/remove`, `/${ID}/restore`]) expect((await request.post(`${baseURL}/api/v1/developer/lands${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/auth/session', { member: DEVELOPER });
  await give('/builder/company', COMPANY);
  await give('/developer/lands?**', { items: [LAND], total: 1, nextCursor: null });
  await give(`/developer/lands/${ID}`, LAND);
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    for (const path of ['/app/land', `/app/land/${ID}`, `/app/land/${ID}/edit`, '/app/land/add']) {
      await page.goto(path);
      const there = page.getByRole('main');
      await expect(path.endsWith('/add') ? there.getByPlaceholder('123/1, 123/2') : path.endsWith('/edit') ? there.locator('input').first() : there.getByText('Khamdhrol road land').first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${path} ${lang}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`land${path.replace(ID, 'one').replaceAll('/', '-')}-${info.project.name}-${lang}-${theme}.png`), fullPage: true });
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 6.2: the projects of a builder, looked at with a made-up builder and a made-up Super Admin.
test('Projects: routes 401; my projects, one project, the steps and the page of Super Admin in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  for (const path of ['builder/projects', 'builder/projects/summary', `builder/projects/${ID}`, 'admin/projects', 'admin/projects/numbers', `admin/projects/${ID}`]) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['builder/projects', ...['/save', '/send', '/reopen', '/remove', '/restore', '/files', '/files/order'].map((x) => `builder/projects/${ID}${x}`), `admin/projects/${ID}/approve`, `admin/projects/${ID}/reject`])
    expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const place = { area: { en: 'Zanzarda Road', hi: null, gu: null }, city: { en: 'Junagadh', hi: null, gu: null } };
  const now = new Date().toISOString();
  const line = { id: ID, name: 'Girnar Heights and Residency', type: null, kinds: ['FLAT', 'SHOP'], stage: 'BUILDING', readyBy: '2028-06', ...place, cover: null, status: 'WAITING', complete: true, sentAt: now, approvedAt: null, updatedAt: now };
  const full = { ...line, cityId: ID, areaId: null, areaText: 'Zanzarda Road', address: 'Near the ring road circle', pin: null, rera: null, amenities: ['GYM', 'GARDEN'], about: 'Two towers.', step: 'check', rejectReason: null, files: [], from: null, units: { total: 0, free: 0, from: null, types: [] }, plots: [], progress: null, plan: [] };
  const owner = { id: ID, fullName: 'Hitesh Shah', email: 'hitesh@example.com', city: 'Junagadh', role: 'BUILDER', company: 'Girnar Developers' };
  const paged = (items: unknown[]) => ({ items, total: items.length, page: 1, pages: 1, nextCursor: null });
  const login = (role: string) => give('/auth/session', { member: { id: ID, email: 'hitesh@example.com', fullName: 'Hitesh Shah', role, status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await give('/builder/leads/numbers', { counts: { NEW: 0, CONTACTED: 0, CLOSED: 0 }, total: 0, notGiven: 0, waiting: 0 });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/builder/projects?**', paged([line, { ...line, id: ID.replace('4000', '4001'), status: 'LIVE', approvedAt: now }]));
  await give('/builder/projects/summary', { counts: { DRAFT: 0, WAITING: 1, LIVE: 1, REJECTED: 0 }, company: true, videoMinutes: 5 });
  await give(`/builder/projects/${ID}`, full);
  await give(`/builder/projects/${ID}/brokers`, { items: [], offer: null });
  await give(`/builder/projects/${ID}/vendors`, { items: [] });
  await give('/admin/projects?**', paged([{ ...line, owner }]));
  await give('/admin/projects/numbers', { counts: { DRAFT: 0, WAITING: 1, LIVE: 0, REJECTED: 0 }, total: 1 });
  await give(`/admin/projects/${ID}`, { ...full, test: false, owner: { ...owner, phone: '+919800000000', rera: null } });
  const look = async (address: string, name: string) => {
    await page.goto(address);
    await expect(page.getByRole('main').getByText('Girnar Heights and Residency').filter({ visible: true }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), name).toBe(true);
    await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true });
  };
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    await login('BUILDER');
    await look('/app/projects', `projects-${lang}-${theme}`);
    await look(`/app/projects/${ID}`, `project-${lang}-${theme}`);
    await login('SUPER_ADMIN');
    await look('/app/projects?show=WAITING', `admin-projects-${lang}-${theme}`);
    await look(`/app/projects/${ID}`, `admin-project-${lang}-${theme}`);
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 7.3: the projects of a developer: township, master plan, the RERA number that is still missing, and who asked.
test('Developer projects: routes 401; list, one project, first step, enquiries and the page of Super Admin in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  expect((await request.post(`${baseURL}/api/v1/builder/projects/${ID}/fill`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status()).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const place = { area: { en: 'Khamdhrol Road', hi: null, gu: null }, city: { en: 'Junagadh', hi: null, gu: null } };
  const now = new Date().toISOString();
  const line = { id: ID, name: 'Girnar Greens Township and Villas', type: 'TOWNSHIP', kinds: ['PLOT', 'BUNGALOW', 'SHOP'], stage: 'BUILDING', readyBy: '2028-06', ...place, cover: null, status: 'LIVE', complete: true, sentAt: now, approvedAt: now, updatedAt: now };
  const full = { ...line, cityId: ID, areaId: null, areaText: 'Khamdhrol Road', address: 'Beside the water tank', pin: null, rera: null, amenities: ['GARDEN'], about: 'Wide roads.', step: 'check', rejectReason: null, files: [], from: null, units: { total: 0, free: 0, from: null, types: [] }, plots: [], progress: null, plan: [] };
  const lead = { id: ID, name: 'Bhavesh Solanki', source: 'ASKED', status: 'NEW', fresh: true, at: now, to: null, broker: null, visit: null, project: { id: ID, name: line.name } };
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/builder/company', COMPANY);
  await give('/builder/leads/numbers', { counts: { NEW: 1, CONTACTED: 0, CLOSED: 0 }, total: 1, notGiven: 1, waiting: 1 });
  await give('/builder/leads?**', { items: [lead], total: 1, page: 1, pages: 1, nextCursor: null });
  await give('/builder/projects?**', { items: [line], total: 1, page: 1, pages: 1, nextCursor: null });
  await give('/builder/projects/summary', { counts: { DRAFT: 0, WAITING: 0, LIVE: 1, REJECTED: 0 }, company: true, videoMinutes: 5 });
  await give(`/builder/projects/${ID}`, full);
  await give(`/admin/projects/${ID}`, { ...full, rera: 'PR/GJ/JUNAGADH/RAA00071', test: false, owner: { id: ID, fullName: 'Jayesh Vora', email: 'jayesh@example.com', city: 'Junagadh', role: 'DEVELOPER', company: 'Sorath Township', phone: '+919800000000', rera: null } });
  const look = async (path: string, text: string | RegExp, name: string) => {
    await page.goto(path);
    await expect(page.getByRole('main').getByText(text).filter({ visible: true }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), name).toBe(true);
    await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true });
  };
  for (const [lang, theme, all] of [['en', 'light', 'Township'], ['hi', 'dark', 'टाउनशिप'], ['gu', 'light', 'ટાઉનશિપ']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    await give('/auth/session', { member: DEVELOPER });
    await look('/app/projects', all, `developer-projects-${lang}-${theme}`);
    await look(`/app/projects/${ID}`, 'Girnar Greens Township and Villas', `developer-project-${lang}-${theme}`);
    await look('/app/projects/add', all, `developer-add-${lang}-${theme}`);
    await look('/app/enquiries', 'Bhavesh Solanki', `developer-enquiries-${lang}-${theme}`);
    await give('/auth/session', { member: { ...DEVELOPER, role: 'SUPER_ADMIN' } });
    await look(`/app/projects/${ID}`, 'PR/GJ/JUNAGADH/RAA00071', `admin-developer-project-${lang}-${theme}`);
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 7.4: the plots of a made-up developer on their map; the public list of township and plotting.
test('Plots: routes 401; the map, the list, adding, one plot in 3 languages, Light and Dark; Township and plotting on the website; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  const api = `${baseURL}/api/v1`;
  expect((await request.get(`${api}/builder/projects/${ID}/plots`)).status()).toBe(401);
  const town = await request.get(`${api}/site/projects`);
  expect(town.status()).toBe(200);
  for (const secret of ['"email"', '"phone"', '"ownerId"', '"address"', '"rejectReason"']) expect(await town.text()).not.toContain(secret);
  expect((await request.get(`${api}/site/projects?type=FARM`)).status()).toBe(400);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const place = { area: { en: 'Khamdhrol Road', hi: null, gu: null }, city: { en: 'Junagadh', hi: null, gu: null } };
  const now = new Date().toISOString();
  const plots = Array.from({ length: 40 }, (_, i) => ({ id: ID.replace('4000', `4${String(i).padStart(3, '0')}`), name: `${i < 24 ? 'A' : 'B'}-${i < 24 ? i + 1 : i - 23}`, kind: 'PLOT', bhk: null, area: 1800, price: 2700000, status: ['AVAILABLE', 'BOOKED', 'SOLD'][i % 3], bookedAt: i % 3 ? now : null, soldAt: i % 3 === 2 ? now : null, customer: null }));
  const units = { total: 40, free: 14, from: 2700000, types: [{ kind: 'PLOT', bhk: null, total: 40, free: 14, area: [1800, 1800], price: [2700000, 2700000] }] };
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/auth/session', { member: DEVELOPER });
  await give('/builder/company', COMPANY);
  await give('/builder/leads/numbers', { counts: { NEW: 0, CONTACTED: 0, CLOSED: 0 }, total: 0, notGiven: 0, waiting: 0 });
  await give(`/builder/projects/${ID}`, {
    ...{ id: ID, name: 'Girnar Greens Township and Villas', type: 'PLOTTING', kinds: ['PLOT'], stage: 'BUILDING', readyBy: '2028-06', ...place, cover: null, status: 'LIVE', complete: true, sentAt: now, approvedAt: now, updatedAt: now, from: 2700000 },
    ...{ cityId: ID, areaId: null, areaText: 'Khamdhrol Road', address: 'Beside the water tank', pin: null, rera: null, amenities: [], about: null, step: 'check', rejectReason: null, files: [], units, plots: plots.map(({ name, area, status }) => ({ name, area, status })), plan: [] },
  });
  await give(`/builder/projects/${ID}/units/counts`, { total: 40, counts: { AVAILABLE: 14, BOOKED: 13, SOLD: 13 } });
  await give(`/builder/projects/${ID}/units?**`, { items: plots.slice(0, 20), total: 40, page: 1, pages: 2, nextCursor: null });
  await give(`/builder/projects/${ID}/plots`, plots);
  const main = page.getByRole('main');
  const shot = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), name).toBe(true);
    await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true });
  };
  for (const [lang, theme, list, title] of [['en', 'light', 'List', 'Township and plotting'], ['hi', 'dark', 'लिस्ट', 'टाउनशिप और प्लॉटिंग'], ['gu', 'light', 'લિસ્ટ', 'ટાઉનશિપ અને પ્લોટિંગ']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    await page.goto(`/app/projects/${ID}/units`);
    await main.getByRole('button', { name: /A-2,/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await shot(`plot-${lang}-${theme}`);
    await page.keyboard.press('Escape');
    await shot(`plots-${lang}-${theme}`);
    await main.getByRole('button', { name: list, exact: true }).click();
    await expect(main.getByText('A-2', { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await shot(`plots-list-${lang}-${theme}`);
    await page.goto(`/app/projects/${ID}/units/add`);
    await expect(main.getByRole('heading').first()).toBeVisible();
    await shot(`plots-add-${lang}-${theme}`);
    await page.goto(`/app/projects/${ID}`);
    await expect(main.getByRole('img', { name: /A-2,/ })).toBeVisible();
    await shot(`plots-project-${lang}-${theme}`);
    await page.goto('/projects');
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await shot(`town-${lang}-${theme}`);
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 7.5: how far a project is, and its money: only for the developer and Super Admin.
test('Progress and money of a project: routes 401; saying it, the money, an entry in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  const api = `${baseURL}/api/v1`;
  for (const path of [`developer/projects/${ID}/money`, `developer/projects/${ID}/money/entries`]) expect((await request.get(`${api}/${path}`)).status(), path).toBe(401);
  for (const path of [`developer/projects/${ID}/progress`, `developer/projects/${ID}/money/plan`, `developer/projects/${ID}/money`]) expect((await request.post(`${api}/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const place = { area: { en: 'Khamdhrol Road', hi: null, gu: null }, city: { en: 'Junagadh', hi: null, gu: null } };
  const now = new Date().toISOString();
  const name = 'Girnar Greens Township and Villas';
  const progress = { percent: 60, works: [{ work: 'LEVEL', state: 'DONE' }, { work: 'ROADS', state: 'DONE' }, { work: 'WATER', state: 'NOW' }, { work: 'GARDEN', state: 'TODO' }], day: '2026-12-20', before: [{ day: '2026-11-01', percent: 35 }] };
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/auth/session', { member: DEVELOPER });
  await give('/builder/company', COMPANY);
  await give('/builder/leads/numbers', { counts: { NEW: 0, CONTACTED: 0, CLOSED: 0 }, total: 0, notGiven: 0, waiting: 0 });
  await give(`/builder/projects/${ID}`, {
    ...{ id: ID, name, type: 'TOWNSHIP', kinds: ['PLOT'], stage: 'BUILDING', readyBy: '2028-06', ...place, cover: null, status: 'LIVE', complete: true, sentAt: now, approvedAt: now, updatedAt: now, from: null },
    ...{ cityId: ID, areaId: null, areaText: 'Khamdhrol Road', address: 'Beside the water tank', pin: null, rera: null, amenities: [], about: null, step: 'check', rejectReason: null, files: [], units: { total: 0, free: 0, from: null, types: [] }, plots: [], progress, plan: [] },
  });
  await give(`/developer/projects/${ID}/money`, {
    ...{ project: { id: ID, name }, plan: 185000000, out: 97620000, in: 119250000 },
    by: { OUT: [{ what: 'LAND', amount: 62000000 }, { what: 'WORK', amount: 20300000 }, { what: 'MATERIAL', amount: 15320000 }], IN: [{ what: 'OWN', amount: 50000000 }, { what: 'BUYERS', amount: 69250000 }] },
    units: { SOLD: { n: 6, worth: 16200000 }, BOOKED: { n: 4, worth: 10800000 }, AVAILABLE: { n: 30, worth: 81000000 }, open: 2 },
  });
  await give(`/developer/projects/${ID}/money/entries?**`, { items: [{ id: ID, way: 'OUT', what: 'WORK', amount: 14200000, day: '2026-12-01', note: 'Roads, first part, paid to the contractor of Khamdhrol' }], total: 1, page: 1, pages: 1, nextCursor: null });
  const main = page.getByRole('main');
  const shot = async (called: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), called).toBe(true);
    await page.screenshot({ path: info.outputPath(`${called}-${info.project.name}.png`), fullPage: true });
  };
  for (const [lang, theme, say, add] of [['en', 'light', 'Update the work', 'Add entry'], ['hi', 'dark', 'काम बताएँ', 'एंट्री जोड़ें'], ['gu', 'light', 'કામ જણાવો', 'એન્ટ્રી ઉમેરો']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    await page.goto(`/app/projects/${ID}`);
    await expect(main.getByText('60%').filter({ visible: true }).first()).toBeVisible();
    await shot(`work-${lang}-${theme}`);
    await main.getByRole('button', { name: say }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await shot(`work-say-${lang}-${theme}`);
    await page.goto(`/app/projects/${ID}/money`);
    await expect(main.getByText('₹9.76').filter({ visible: true }).first()).toBeVisible();
    await shot(`money-${lang}-${theme}`);
    await main.getByRole('button', { name: add }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await shot(`money-add-${lang}-${theme}`);
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 7.6: the papers of a project (made-up developer, asker and Super Admin): locked for everybody else.
test('Document locker: routes 401; papers, who may see them, asking, my requests and Super Admin in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  const api = `${baseURL}/api/v1`;
  for (const path of ['locker', `locker/projects/${ID}`, `locker/files/${ID}/link`, `locker/open/${ID}?until=9999999999&sig=x`, `developer/projects/${ID}/locker`, `developer/projects/${ID}/locker/doors`, `developer/projects/${ID}/locker/looks`, 'admin/locker', `admin/locker/projects/${ID}/files`, `admin/locker/projects/${ID}/looks`]) expect((await request.get(`${api}/${path}`)).status(), path).toBe(401);
  for (const path of [`locker/projects/${ID}/ask`, `developer/locker/doors/${ID}/yes`, `admin/locker/doors/${ID}/open`, `developer/locker/files/${ID}/remove`]) expect((await request.post(`${api}/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const list = (item: object) => ({ items: [item], total: 1, page: 1, pageSize: 20, nextCursor: null });
  const ends = new Date(Date.now() + 5 * 86_400_000).toISOString();
  const project = { id: ID, name: 'Girnar Greens Township and Villas' };
  const file = (paper: string, kind: string) => ({ id: ID, paper, kind, bytes: 840_000, at: longAgo });
  const files = [file('LAND712', 'PDF'), file('NA', 'PHOTO')];
  const person = { id: ID, name: 'Rameshchandra Bhagvanjibhai Chudasama', phone: '+919800000000', role: 'CUSTOMER', city: 'Surendranagar', at: longAgo, looks: 3, lastLook: longAgo };
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/builder/company', COMPANY);
  await give('/builder/leads/numbers', { counts: { NEW: 0, CONTACTED: 0, CLOSED: 0 }, total: 0, notGiven: 0, waiting: 0 });
  await give('/enquiries/numbers', { in: 0, out: 0, papers: 1 });
  await give(`/developer/projects/${ID}/locker`, files);
  await give(`/developer/projects/${ID}/locker/doors?*`, list({ ...person, state: 'ASKED', endsAt: null }));
  await give(`/developer/projects/${ID}/locker/looks?*`, list({ id: ID, name: person.name, paper: 'LAND712', at: longAgo }));
  await give(`/locker/projects/${ID}`, { name: project.name, company: COMPANY.name, papers: ['LAND712', 'NA'], own: false, door: { id: ID, state: 'OPEN', at: longAgo, endsAt: ends, project, files } });
  await give('/locker?*', list({ id: ID, state: 'OPEN', at: longAgo, endsAt: ends, project, files: [] }));
  await give('/admin/locker?*', list({ ...person, userId: ID, state: 'AGREED', endsAt: null, agreedAt: longAgo, project, company: COMPANY.name }));
  const main = page.getByRole('main');
  const customer = { ...DEVELOPER, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'CUSTOMER' };
  const admin = { ...DEVELOPER, email: 'admin@example.com', fullName: 'Ramesh Patel', role: 'SUPER_ADMIN', sessionKind: 'admin', rights: [] };
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    for (const [name, member, path, text] of [['lock', DEVELOPER, `/app/projects/${ID}/locker`, person.name], ['lock-ask', customer, `/app/locker/${ID}`, project.name], ['lock-mine', customer, '/app/locker', project.name], ['lock-admin', admin, '/app/settings/locker', person.name]] as const) {
      await give('/auth/session', { member });
      await page.goto(path);
      await expect(main.getByText(text).filter({ visible: true }).first(), `${name} ${lang}`).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${lang}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}-${lang}-${theme}.png`), fullPage: true });
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 7.7: investors and owners of land (made-up), and the summary of a project.
test('Investors and land owners: routes 401; asking, my list, the developer and the summary in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  const api = `${baseURL}/api/v1`;
  for (const path of ['partners', `partners/projects/${ID}`, `partners/companies/${ID}`, 'developer/partners?kind=INVEST', `developer/partners/${ID}`]) expect((await request.get(`${api}/${path}`)).status(), path).toBe(401);
  for (const path of [`partners/projects/${ID}`, `partners/companies/${ID}`, `developer/partners/${ID}/opened`, `developer/partners/${ID}/status`, `developer/partners/${ID}/note`]) expect((await request.post(`${api}/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const list = (item: object) => ({ items: [item], total: 1, page: 1, pageSize: 20, nextCursor: null });
  const project = { id: ID, name: 'Girnar Greens Township and Villas' };
  const invest = { id: ID, kind: 'INVEST', at: longAgo, name: PERSON.fullName, role: 'CUSTOMER', city: 'Surendranagar', project, details: { words: 'I would like to know how it works.', amount: 2_500_000 }, status: 'CONTACTED', fresh: false };
  const land = { ...invest, kind: 'LAND', project: null, details: { words: null, place: 'Khamdhrol road, after the canal', size: 6, unit: 'VIGHA' }, status: 'NEW', fresh: true };
  const place = { area: { en: 'Khamdhrol Road', hi: null, gu: null }, city: { en: 'Junagadh', hi: null, gu: null } };
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/builder/company', COMPANY);
  await give('/builder/leads/numbers', { counts: { NEW: 0, CONTACTED: 0, CLOSED: 0 }, total: 0, notGiven: 0, waiting: 0, others: { INVEST: 1, LAND: 1 } });
  await give('/enquiries/numbers', { in: 0, out: 0, papers: 0, partners: 2 });
  await give(`/partners/projects/${ID}`, { company: COMPANY.name, project: project.name, own: false, asked: null });
  await give(`/partners/companies/${ID}`, { company: COMPANY.name, project: null, own: false, asked: { at: longAgo, details: land.details } });
  await give('/partners?*', list({ id: ID, kind: 'INVEST', at: longAgo, details: invest.details, companyId: ID, projectId: ID, company: COMPANY.name, project: project.name }));
  await give('/developer/partners?*', list(land));
  await give(`/developer/partners/${ID}`, { ...invest, phone: '+919800000000', note: null });
  await give('/developer/lands?*', { items: [], total: 0, page: 1, pageSize: 50, nextCursor: null });
  await give(`/site/projects/${ID}`, { ...project, ...place, type: 'TOWNSHIP', kinds: ['PLOT'], stage: 'BUILDING', readyBy: '2028-06', cover: null, from: 2_700_000, address: 'Beside the water tank', pin: null, rera: null, about: 'Wide roads.', amenities: ['GARDEN'], files: [], units: { total: 40, free: 30, from: 2_700_000, types: [{ kind: 'PLOT', bhk: null, total: 40, free: 30, area: [1350, 1800], price: [2_700_000, 3_600_000] }] }, plots: [], progress: null, papers: ['LAND712'], plan: [{ what: 'Booking', percent: 10 }, { what: 'Papers', percent: 90 }], brochures: 0, company: { id: ID, role: 'DEVELOPER', name: COMPANY.name, projects: 1, city: 'Junagadh', since: 1998, logo: null, rera: null } });
  const main = page.getByRole('main');
  const customer = { ...DEVELOPER, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'CUSTOMER' };
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    for (const [name, member, path, text] of [['invest', customer, `/app/invest/${ID}`, project.name], ['partner', customer, `/app/partner/${ID}`, 'Khamdhrol road'], ['partners', customer, '/app/partners', project.name], ['owners', DEVELOPER, '/app/enquiries?of=owners', PERSON.fullName], ['investor', DEVELOPER, `/app/enquiries/partner/${ID}`, 'I would like to know'], ['summary', DEVELOPER, `/app/projects/${ID}/summary`, project.name]] as const) {
      await give('/auth/session', { member });
      await page.goto(path);
      await expect(main.getByText(text).filter({ visible: true }).first(), `${name} ${lang}`).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${lang}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}-${lang}-${theme}.png`), fullPage: true });
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 7.8: land of a developer (sell, buy, wanted), everybody who asked in one place, "My agreements" (made-up answers).
test('Developer land for sale: routes 401; own land, buying, wanted, the six kinds of enquiries and agreements in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  expect((await request.get(`${baseURL}/api/v1/developer/locker/doors`)).status()).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const list = (...items: object[]) => ({ items, total: items.length, page: 1, pageSize: 20, nextCursor: null });
  const PLOT = { id: '01992000-0000-7000-8000-000000000104', ...NAMED('Plot', 'प्लॉट', 'પ્લોટ'), form: 'LAND' };
  const land = { ...PROPERTY, status: 'LIVE', typeId: PLOT.id, type: NAMED('Plot', 'प्लॉट', 'પ્લોટ'), form: 'LAND', bhk: null, floor: null, floors: null, lift: null, size: 900, unit: 'SQYD', cover: FILE(1, 'PHOTO').small, files: PROPERTY.files.slice(0, 2), confirmedAt: longAgo };
  const found = { ...land, pin: null, address: null, sold: false, saved: false, mine: false, by: 'CUSTOMER', prices: [], asked: null };
  const asked = { id: ID, side: 'in', at: longAgo, name: PERSON.fullName, property: found, visit: null, status: 'NEW', fresh: true, phone: '+919800000000', note: null, autoReply: null, rating: null };
  const need = { id: ID, purpose: 'SELL', typeId: PLOT.id, cityId: ID, areaId: ID, min: null, max: 9_500_000, bhk: null, furnishing: null, tenant: null, possession: null, zone: 'RESIDENTIAL', road: true, note: null, type: land.type, form: 'LAND', city: PROPERTY.city, area: NAMED('Moti Baug', 'मोती बाग', 'મોતી બાગ'), open: true, at: longAgo, found: 4 };
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/auth/session', { member: DEVELOPER });
  await give('/builder/company', COMPANY);
  await give('/builder/leads/numbers', { counts: { NEW: 0, CONTACTED: 0, CLOSED: 0 }, total: 0, notGiven: 0, waiting: 0, others: { INVEST: 1, LAND: 1, SALE: 2, ASKED: 0, PAPERS: 1 } });
  await give('/lists/CITY', [{ id: ID, ...PROPERTY.city, form: null }]);
  await give('/lists/AREA?*', [{ id: ID, ...NAMED('Moti Baug', 'मोती बाग', 'મોતી બાગ'), form: null }]);
  await give('/lists/PROPERTY', [PLOT, { id: PROPERTY.typeId, ...PROPERTY.type, form: 'FLAT' }]);
  await give('/my-listings/summary', { ...SUMMARY, most: null, counts: { ...NO_LISTINGS.counts, LIVE: 1 }, used: 1 });
  await give('/my-listings?*', list(land));
  await give('/properties?*', list(found));
  await give('/requirements?*', list(need));
  await give('/enquiries?*', list(asked));
  await give('/enquiries/numbers', { in: 1, out: 0 });
  await give(`/enquiries/${ID}`, asked);
  await give('/developer/locker/doors?*', list({ id: ID, state: 'ASKED', at: longAgo, until: null, name: PERSON.fullName, role: 'CUSTOMER', city: 'Surendranagar', phone: null, project: { id: ID, name: 'Girnar Greens Township and Villas' } }));
  await give('/agreements?*', { items: [], total: 0 });
  await give('/agreements/numbers', { waiting: 0 });
  await drawMap(page);
  const main = page.getByRole('main');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    const shot = async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${lang}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}-${lang}-${theme}.png`), fullPage: true });
    };
    await page.goto('/app/listings');
    await expect(main.locator('li a').first()).toBeVisible();
    await shot('land-sell');
    // Land only, never on rent: one type is left of the two, and nothing to choose between selling and renting.
    await page.goto('/app/listings/add');
    await expect(main.locator('button[aria-pressed]')).toHaveCount(1);
    await shot('land-add');
    await page.goto('/app/find');
    await expect(main.locator('li a').first()).toBeVisible();
    await shot('land-find');
    await page.goto('/app/requirements');
    await expect(main.locator('a[href*="/app/requirements/"]').first()).toBeVisible();
    await shot('land-needs');
    for (const of of ['land', 'papers', 'asked']) {
      await page.goto(`/app/enquiries?of=${of}`);
      await expect(main.locator('nav a')).toHaveCount(6);
      await expect(main.locator('nav a[aria-current=page]')).toHaveCount(1);
      await expect(main.getByText(PERSON.fullName).filter({ visible: true }).first(), `${of} ${lang}`).toBeVisible();
      await shot(`asked-${of}`);
    }
    await page.goto(`/app/enquiries/land/${ID}`);
    await expect(main.getByText('+91 98000 00000')).toBeVisible();
    await shot('land-asked');
    await page.goto('/app/agreements');
    await expect(main.getByRole('button').first()).toBeVisible();
    await shot('land-agreements');
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 7.9: dashboard, reports and plan of a developer (made-up numbers).
test('Developer dashboard: routes 401; Home, reports and plan in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  for (const path of ['developer/dashboard', 'developer/reports', 'developer/reports?year=2025']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/my-plan', NO_PLAN);
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/auth/session', { member: DEVELOPER });
  await give('/builder/company', COMPANY);
  await give('/builder/leads/numbers', DEVELOPER_WAITS);
  await give('/developer/dashboard', DEVELOPER_BOARD);
  await give('/support/contact', { phone: '+919800000000', whatsapp: '+919800000000' });
  const year = (i: number) => ({ sold: { n: i, value: i * 7_250_000, noPrice: 0 }, customers: i, visits: 1, INVEST: i % 3, LAND: 1, out: i * 61_250_000, in: 75_000_000 });
  const report = { year: 2026, since: 2025, months: Array.from({ length: 9 }, (_, i) => ({ month: `2026-${String(4 + i).padStart(2, '0')}-01`, ...year(i) })), projects: [{ id: ID, name: 'Girnar Greens Township and Villas', ...year(9) }] };
  await give('/developer/reports', report);
  const main = page.getByRole('main');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    const shot = async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${lang}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}-${lang}-${theme}.png`), fullPage: true });
    };
    await page.goto('/app');
    await expect(main.locator('a[href="/app/enquiries?of=investors"]')).toContainText('2');
    await expect(main.getByText('₹13.34').first()).toBeVisible();
    await expect(main.locator(`a[href="/app/enquiries/partner/${ID.replace(/0$/, '2')}"]`)).toBeVisible();
    await shot('developer-board');
    await page.goto('/app/reports');
    await expect(main.getByText('Girnar Greens Township and Villas')).toBeVisible();
    await shot('developer-report');
    await page.goto('/app/plan');
    await expect(main.locator('li')).toHaveCount(9);
    await shot('developer-plan');
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 6.3: the units of a project (made-up builder) and the public page of a project.
test('Units: routes 401; units, adding, card and payment plan in 3 languages, Light and Dark; the public page of a project; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  const api = `${baseURL}/api/v1`;
  for (const path of [`builder/projects/${ID}/units`, `builder/projects/${ID}/units/counts`, `site/projects/${ID}/brochures`]) expect((await request.get(`${api}/${path}`)).status(), path).toBe(401);
  for (const end of ['units', `units/${ID}/save`, `units/${ID}/status`, `units/${ID}/remove`, `units/${ID}/restore`, 'plan'])
    expect((await request.post(`${api}/builder/projects/${ID}/${end}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), end).toBe(401);
  expect((await request.get(`${api}/site/projects/${ID}`)).status()).toBe(404);
  const pages = (await (await request.get(`${api}/site/pages`)).json()) as { id: string; of: string }[];
  const real = pages.find((p) => p.of === 'projects');
  if (real) {
    const project = await (await request.get(`${api}/site/projects/${real.id}`)).text();
    for (const secret of ['"email"', '"phone"', '"ownerId"', '"rejectReason"']) expect(project).not.toContain(secret);
    await page.goto(`/projects/${real.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const now = new Date().toISOString();
  const units = { total: 3, free: 1, from: 3850000, types: [{ kind: 'FLAT', bhk: 2, total: 3, free: 1, area: [950, 950], price: [3850000, 3925000] }] };
  const place = { area: { en: 'Zanzarda Road', hi: null, gu: null }, city: { en: 'Junagadh', hi: null, gu: null } };
  await give('/auth/session', { member: { id: ID, email: 'hitesh@example.com', fullName: 'Hitesh Shah', role: 'BUILDER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await give('/builder/leads/numbers', { counts: { NEW: 0, CONTACTED: 0, CLOSED: 0 }, total: 0, notGiven: 0, waiting: 0 });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give(`/builder/projects/${ID}`, {
    ...{ id: ID, name: 'Girnar Heights and Residency', kinds: ['FLAT', 'SHOP'], stage: 'BUILDING', readyBy: '2028-06', ...place, cover: null, status: 'LIVE', complete: true, sentAt: now, approvedAt: now, updatedAt: now, from: 3850000 },
    ...{ cityId: ID, areaId: null, areaText: 'Zanzarda Road', address: 'Near the ring road circle', amenities: [], about: null, step: 'check', rejectReason: null, files: [], units, plots: [], progress: null, plan: [{ what: 'Booking', percent: 40 }, { what: 'Keys', percent: 60 }] },
  });
  const line = (n: number, status: string) => ({ id: ID.replace('4000', `400${n}`), name: `A-10${n}`, kind: 'FLAT', bhk: 2, area: 950, price: 3850000, status, bookedAt: status === 'AVAILABLE' ? null : now, soldAt: status === 'SOLD' ? now : null });
  await give(`/builder/projects/${ID}/units/counts`, { total: 3, counts: { AVAILABLE: 1, BOOKED: 1, SOLD: 1 } });
  await give(`/builder/projects/${ID}/units?**`, { items: [line(1, 'AVAILABLE'), line(2, 'BOOKED'), line(3, 'SOLD')], total: 3, page: 1, pages: 1, nextCursor: null });
  const main = page.getByRole('main');
  const shot = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), name).toBe(true);
    await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true });
  };
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    await page.goto(`/app/projects/${ID}/units`);
    await expect(main.getByText('A-102').filter({ visible: true })).toBeVisible();
    await shot(`units-${lang}-${theme}`);
    await main.getByRole('button', { name: /A-102/ }).filter({ visible: true }).last().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await shot(`unit-${lang}-${theme}`);
    await page.goto(`/app/projects/${ID}/units/add`);
    await expect(main.getByRole('heading').first()).toBeVisible();
    await shot(`units-add-${lang}-${theme}`);
    await page.goto(`/app/projects/${ID}`);
    await expect(main.getByText('60%')).toBeVisible();
    await shot(`units-project-${lang}-${theme}`);
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 6.4: the team of a company.
test('Team: routes 401; the team, adding, one person, Sales on Home, out of the team, in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  const api = `${baseURL}/api/v1`;
  for (const path of ['builder/team', 'builder/team/offers']) expect((await request.get(`${api}/${path}`)).status(), path).toBe(401);
  for (const end of ['', '/again', '/role', '/remove'].map((x) => (x ? `/${ID}${x}` : '')).concat(`/offers/${ID}/join`)) expect((await request.post(`${api}/builder/team${end}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), end).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const now = new Date().toISOString();
  const member = { id: ID, email: 'hitesh@example.com', fullName: 'Hitesh Shah', role: 'BUILDER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 };
  const line = (n: number, more: object) => ({ id: ID.replace('4000', `400${n}`), name: 'Kiranbhai Vyas', email: 'kiran.vyas.junagadh.office@example.com', role: 'SALES', state: 'IN', since: now, change: true, me: false, ...more });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await give('/builder/leads/numbers', { counts: { NEW: 0, CONTACTED: 0, CLOSED: 0 }, total: 0, notGiven: 0, waiting: 0 });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/builder/projects/summary', { counts: { DRAFT: 0, WAITING: 0, LIVE: 2, REJECTED: 0 }, company: true, videoMinutes: 4 });
  await give('/builder/dashboard', BUILDER_BOARD);
  await give('/agreements/numbers', { waiting: 0 });
  await give('/builder/team?**', { items: [line(1, { role: 'MANAGER', name: 'Meenakshiben Ramanbhai Chudasama' }), line(2, {}), line(3, { state: 'INVITED' }), line(4, { state: 'LATE' })], total: 4, nextCursor: null });
  await give('/builder/team/offers', [{ id: ID, company: 'Girnar Developers and Infrastructure Private Limited', role: 'SALES' }]);
  const main = page.getByRole('main');
  const as = (team?: object) => give('/auth/session', { member: { ...member, ...(team ? { team } : {}) } });
  const shot = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), name).toBe(true);
    await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true });
  };
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    await as();
    await page.goto('/app/team');
    await expect(main.getByText('Kiranbhai Vyas').first()).toBeVisible();
    await shot(`team-${lang}-${theme}`);
    await main.getByRole('button', { name: /Meenakshiben/ }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await shot(`team-one-${lang}-${theme}`);
    await as({ role: 'SALES', company: 'Girnar Developers and Infrastructure Private Limited' });
    await page.goto('/app');
    await expect(main.getByRole('heading', { name: /Girnar Developers/ })).toBeVisible();
    await shot(`team-sales-${lang}-${theme}`);
    await as({ role: 'OUT', company: null });
    await page.goto('/app');
    await expect(page.getByText('Girnar Developers and Infrastructure')).toBeVisible();
    await shot(`team-out-${lang}-${theme}`);
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 6.5: customers of a company, who looks after them, the calendar of visits.
test('Leads: routes 401; the customers, one customer, writing one down, the calendar and the page of a project for a customer in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.slow();
  const w = watch(page, baseURL ?? '');
  const api = `${baseURL}/api/v1`;
  for (const path of ['builder/leads', 'builder/leads/numbers', 'builder/leads/people', `builder/leads/${ID}`, 'builder/visits?from=2026-12-01&days=35', `enquiries/of-project/${ID}`]) expect((await request.get(`${api}/${path}`)).status(), path).toBe(401);
  for (const end of ['', ...['give', 'opened', 'status', 'note', 'visit', 'visit/answer', 'unit'].map((x) => `/${ID}/${x}`)]) expect((await request.post(`${api}/builder/leads${end}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), end).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const at = new Date(Math.ceil(Date.now() / 86_400_000) * 86_400_000 + 5.5 * 3_600_000).toISOString();
  const member = { id: ID, email: 'hitesh@example.com', fullName: 'Hitesh Shah', role: 'BUILDER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 };
  const project = { id: ID, name: 'Girnar Heights and Residency' };
  const to = { id: ID, name: 'Meenakshiben Ramanbhai Chudasama' };
  const line = (n: number, more: object) => ({ id: ID.replace('4000', `400${n}`), name: 'Meera Joshi', source: 'ASKED', broker: null, project, to, visit: null, status: 'NEW', fresh: false, at, ...more });
  const full = { ...line(1, { visit: { at, state: 'ASKED', mine: false } }), phone: '+919876543210', note: 'Wants 3 BHK, looks at block B.', units: [{ id: ID, name: 'B-302', status: 'BOOKED' }] };
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/auth/session', { member });
  await give('/builder/leads?**', { items: [line(1, { visit: full.visit }), line(2, { to: null, name: 'Dineshbhai Popatbhai Raval' }), line(3, { source: 'OWN', status: 'CONTACTED' })], total: 3, nextCursor: null });
  await give('/builder/leads/numbers', { counts: { NEW: 2, CONTACTED: 1, CLOSED: 0 }, total: 3, notGiven: 1, waiting: 1 });
  await give('/builder/leads/people', [{ id: ID.replace('4000', '4001'), name: 'Hitesh Shah', role: 'OWNER', open: 0 }, { ...to, role: 'SALES', open: 2 }]);
  await give(`/builder/leads/${full.id}`, full);
  await give('/builder/projects?**', { items: [project], total: 1, nextCursor: null });
  await give('/builder/visits?**', [{ id: ID, at, state: 'ASKED', lead: { id: full.id, name: 'Meera Joshi' }, project: project.name, to: to.name }]);
  const main = page.getByRole('main');
  const shot = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), name).toBe(true);
    await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true });
  };
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    await page.goto('/app/enquiries');
    await expect(main.getByText('Meera Joshi').first()).toBeVisible();
    await shot(`leads-${lang}-${theme}`);
    await page.goto(`/app/enquiries/${full.id}`);
    await expect(main.getByText('B-302')).toBeVisible();
    await shot(`lead-${lang}-${theme}`);
    await page.goto('/app/enquiries/add');
    await expect(main.getByRole('radio').nth(1)).toBeVisible();
    await shot(`lead-add-${lang}-${theme}`);
    await page.goto('/app/visits');
    await expect(main.locator('button[aria-pressed=true]').first()).toBeVisible();
    await shot(`visits-${lang}-${theme}`);
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 6.6: a project of a builder to a broker.
test('Project share: routes 401; which units, brokers, the terms, what the broker reads before and after the yes, in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.setTimeout(180_000);
  const w = watch(page, baseURL ?? '');
  const api = `${baseURL}/api/v1`;
  for (const path of ['agreements/projects', `agreements/${ID}/units`, `builder/projects/${ID}/to-share`, `builder/projects/${ID}/brokers`, `brokers?projectId=${ID}`]) expect((await request.get(`${api}/${path}`)).status(), path).toBe(401);
  expect((await request.post(`${api}/builder/projects/${ID}/brokers`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status()).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const as = (role: string) => give('/auth/session', { member: { id: ID, email: 'hitesh@example.com', fullName: 'Hitesh Shah', role, status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  const soon = new Date(Date.now() + 6 * 86_400_000).toISOString();
  const place = { city: NAMED('Junagadh', 'जूनागढ़', 'જૂનાગઢ'), area: NAMED('Zanzarda Road', 'झांझरडा रोड', 'ઝાંઝરડા રોડ') };
  const project = { id: ID, name: 'Girnar Heights and Residency', kinds: ['FLAT', 'SHOP'], stage: 'BUILDING', readyBy: '2028-06', ...place, cover: null, from: 3850000 };
  const unit = (n: number, more: object = {}) => ({ id: ID.replace('4000', `40${10 + n}`), name: `A-${101 + n}`, kind: 'FLAT', bhk: 2, area: 950, price: 3850000 + n * 50000, status: 'AVAILABLE', ...more });
  const terms = { feeKind: 'PERCENT', fee: 2, days: 90, exclusive: false, words: 'Paid when the booking amount has come.' };
  const line = { en: 'Aangan only keeps the record of this agreement. Aangan is not responsible for any payment, loss or dispute.', hi: 'आंगन सिर्फ इस समझौते का रिकॉर्ड रखता है।', gu: 'આંગન ફક્ત આ કરારનો રેકોર્ડ રાખે છે.' };
  const act = (what: string, mine: boolean) => ({ what, no: 1, mine, at: longAgo, note: null, termsAt: longAgo, moneyAt: longAgo });
  const property = { purpose: 'SELL', form: null, type: null, ...place, bhk: null, size: null, unit: null, price: 3850000, cover: null, project: { name: project.name, kinds: ['FLAT'], units: ['A-101', 'A-102', 'A-103'] } };
  const asked = { id: ID, number: 'AG-00031', kind: 'PROJECT', state: 'PENDING', mine: false, turn: 'ME', other: 'Girnar Developers and Infrastructure Private Limited', me: 'Bharat Properties', property, terms, at: longAgo, answerBy: soon, validUntil: null, no: 1, agreedNo: null, versions: [{ no: 1, mine: false, at: longAgo, terms }], acts: [act('SENT', false)], acceptedAt: null, endedAt: null, line, phone: null, open: null, lent: null, listingId: null, customer: null, project: null, projectId: null, offered: false };
  const active = { ...asked, state: 'ACTIVE', turn: null, answerBy: null, validUntil: soon, agreedNo: 1, acts: [act('SENT', false), act('ACCEPTED', true)], phone: '+919800000000', project: { ...project, address: 'Near the ring road circle', about: 'Two towers.', amenities: ['GYM'], files: [], units: { total: 3, free: 2, from: 3850000, types: [{ kind: 'FLAT', bhk: 2, total: 3, free: 2, area: [950, 950], price: [3850000, 3950000] }] }, plots: [], progress: null, plan: [] } };
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/builder/leads/numbers', { counts: { NEW: 0, CONTACTED: 0, CLOSED: 0 }, total: 0, notGiven: 0, waiting: 0 });
  await give('/agreements/numbers', { waiting: 1 });
  await give('/agreements/line', line);
  await give(`/builder/projects/${ID}/to-share`, { project, units: Array.from({ length: 30 }, (_, n) => unit(n)).concat(unit(40, { name: 'S-01', kind: 'SHOP', bhk: null })) });
  await give('/brokers?*', { items: ['Bharat Properties and Land Consultants', 'Girnar Estate'].map((name, i) => ({ pick: `p${i}`, name, city: 'Junagadh', office: i ? null : 'Bharat House, Kalwa Chowk', years: i ? null : 14, photo: null, sold: 0, areas: [], verified: i === 0, since: longAgo, asked: i === 1 })), more: false, area: null, seed: 3, total: 14 });
  await give(`/agreements/${ID}/customers?*`, { items: [], total: 0, nextCursor: null });
  await give(`/agreements/${ID}/deals?*`, { items: [], total: 0, nextCursor: null });
  await give(`/agreements/${ID}/units?*`, { items: [unit(0), unit(1, { status: 'BOOKED' }), unit(2, { status: 'SOLD', price: null })], total: 3, nextCursor: null });
  await give('/agreements/properties?*', { items: [], total: 0, nextCursor: null });
  await give('/agreements/projects?*', { items: [{ id: ID, number: 'AG-00031', from: active.other, terms, validUntil: soon, units: 3, project }], total: 1, nextCursor: null });
  const main = page.getByRole('main');
  const shot = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), name).toBe(true);
    await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true });
  };
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    await as('BUILDER');
    await page.goto(`/app/projects/${ID}/brokers`);
    await main.getByRole('radio').nth(1).click();
    await main.getByRole('button', { name: 'A-101' }).click();
    await shot(`share-units-${lang}-${theme}`);
    await main.getByRole('button').last().click();
    await expect(main.getByText('Girnar Estate')).toBeVisible();
    await shot(`share-brokers-${lang}-${theme}`);
    await main.locator('ul button').first().click();
    await expect(main.locator('textarea')).toBeVisible();
    await shot(`share-terms-${lang}-${theme}`);
    await as('BROKER');
    await give(`/agreements/${ID}`, asked);
    await page.goto(`/app/agreements/${ID}`);
    await expect(main.locator('ol li').first()).toBeVisible();
    await shot(`share-asked-${lang}-${theme}`);
    await give(`/agreements/${ID}`, active);
    await page.goto('/app/given');
    await main.getByRole('group').getByRole('button').nth(1).click();
    await expect(main.getByText(project.name).first()).toBeVisible();
    await shot(`share-given-${lang}-${theme}`);
    await page.goto(`/app/agreements/${ID}`);
    await expect(main.getByText('A-103')).toBeVisible();
    await shot(`share-active-${lang}-${theme}`);
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 6.7: a project for all brokers, the customers a broker brings, units sold and commission.
test('Projects in the Broker Network: routes 401; for all brokers, one project, his customers, the brokers of a company and commission in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.setTimeout(240_000);
  const w = watch(page, baseURL ?? '');
  const api = `${baseURL}/api/v1`;
  for (const path of ['network/projects', 'network/projects/glimpse', `network/projects/${ID}`, `agreements/${ID}/customers`, `agreements/${ID}/deals`, 'builder/brokers', 'builder/deals']) expect((await request.get(`${api}/${path}`)).status(), path).toBe(401);
  for (const path of [`builder/projects/${ID}/open`, `builder/projects/${ID}/open/out`, `network/projects/${ID}/interested`, `agreements/${ID}/customers`, `agreements/${ID}/customers/${ID}/give`, `agreements/${ID}/deals/${ID}/got`, `builder/deals/${ID}/paid`]) expect((await request.post(`${api}/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const as = (role: string, demo = false) => give('/auth/session', { member: { id: ID, email: 'hitesh@example.com', fullName: 'Hitesh Shah', role, status: demo ? 'DEMO' : 'ACTIVE', sessionKind: 'remembered', demo: demo ? { daysLeft: 9, endsAt: new Date(Date.now() + 9 * 86_400_000).toISOString(), over: false } : null, rowsPerPage: 20 } });
  const soon = new Date(Date.now() + 60 * 86_400_000).toISOString();
  const other = '00000000-0000-7000-8000-000000000002';
  const place = { city: NAMED('Junagadh', 'जूनागढ़', 'જૂનાગઢ'), area: NAMED('Zanzarda Road', 'झांझरडा रोड', 'ઝાંઝરડા રોડ') };
  const project = { id: ID, name: 'Girnar Heights and Residency', kinds: ['FLAT', 'SHOP'], stage: 'BUILDING', readyBy: '2028-06', ...place, cover: null, from: 3850000 };
  const company = 'Girnar Developers and Infrastructure Private Limited';
  const broker = 'Bharat Properties and Land Consultants';
  const terms = { feeKind: 'PERCENT', fee: 2, days: 90, exclusive: false, words: 'Paid when the booking amount has come.' };
  const look = { ...project, address: 'Near the ring road circle', about: 'Two towers.', amenities: ['GYM'], files: [], units: { total: 30, free: 12, from: 3850000, types: [{ kind: 'FLAT', bhk: 2, total: 30, free: 12, area: [950, 950], price: [3850000, 3950000] }] }, plots: [], progress: null, plan: [] };
  const line = { id: ID, project, from: company, terms, units: 12, since: longAgo, agreement: null };
  const deal = { id: ID, unit: 'A-101', price: 38500000, feeKind: 'PERCENT', fee: 2, amount: 770000, soldAt: longAgo, undoneAt: null, paidAt: null, gotAt: null };
  const deals = [deal, { ...deal, id: other, unit: 'A-102', paidAt: longAgo }, { ...deal, id: ID.replace('4000', '4001'), unit: 'A-103', undoneAt: longAgo }];
  const words = { en: 'Aangan only keeps the record of this agreement. Aangan is not responsible for any payment, loss or dispute.', hi: 'आंगन सिर्फ इस समझौते का रिकॉर्ड रखता है।', gu: 'આંગણ ફક્ત આ કરારનો રેકોર્ડ રાખે છે.' };
  const act = (what: string, mine: boolean) => ({ what, no: 1, mine, at: longAgo, note: null, termsAt: longAgo, moneyAt: longAgo });
  const about = { purpose: 'SELL', form: null, type: null, ...place, bhk: null, size: null, unit: null, price: 3850000, cover: null, project: { name: project.name, kinds: ['FLAT'], units: ['A-101', 'A-102'] } };
  const agreement = { id: ID, number: 'AG-00031', kind: 'PROJECT', state: 'ACTIVE', mine: false, turn: null, other: company, me: broker, property: about, terms, at: longAgo, answerBy: null, validUntil: soon, no: 1, agreedNo: 1, versions: [{ no: 1, mine: true, at: longAgo, terms }], acts: [act('SENT', true), act('ACCEPTED', false)], acceptedAt: longAgo, endedAt: null, line: words, phone: '+919800000000', open: null, lent: null, listingId: null, customer: null, project: look, projectId: null, offered: true };
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/builder/dashboard', BUILDER_BOARD);
  await give('/builder/leads/numbers', { counts: { NEW: 0, CONTACTED: 0, CLOSED: 0 }, total: 0, notGiven: 0, waiting: 0 });
  await give('/agreements/numbers', { waiting: 1 });
  await give('/agreements/line', words);
  await give('/network?*', { items: [], total: 0 });
  await give('/network/glimpse', { total: 0, items: [] });
  await give('/network/projects?*', { items: [line, { ...line, id: other, project: { ...project, id: other, name: 'Shanti Heights' }, agreement: { id: ID, active: true } }], total: 2, nextCursor: null });
  await give('/network/projects/glimpse', { total: 14, items: [project] });
  await give(`/network/projects/${ID}`, { ...line, page: look });
  await give(`/agreements/${ID}`, agreement);
  await give(`/agreements/${ID}/units?*`, { items: [{ id: ID, name: 'A-101', kind: 'FLAT', bhk: 2, area: 950, price: 3850000, status: 'AVAILABLE' }], total: 1, nextCursor: null });
  await give(`/agreements/${ID}/customers?*`, { items: [{ id: ID, customer: { id: ID, name: 'Meenakshiben Ramanbhai Chudasama' }, at: longAgo, givenAt: null, now: null }, { id: other, customer: { id: other, name: 'Meera Joshi' }, at: longAgo, givenAt: longAgo, now: { status: 'CONTACTED', visit: null, units: [{ name: 'A-101', status: 'SOLD' }] } }], total: 2, nextCursor: null });
  await give(`/agreements/${ID}/deals?*`, { items: deals, total: 3, nextCursor: null });
  await give('/builder/brokers?*', { items: [{ id: ID, name: broker, active: true, projects: 2, registered: 9, given: 7, deals: 3, amount: 2310000, open: 770000 }, { id: other, name: 'Girnar Estate', active: false, projects: 1, registered: 1, given: 0, deals: 0, amount: 0, open: 0 }], total: 2, sums: { brokers: 2, given: 7, deals: 3, open: 770000 } });
  await give('/builder/deals?*', { items: deals.map((d) => ({ ...d, broker, project: { id: ID, name: project.name }, agreementId: ID })), total: 3, nextCursor: null });
  await give(`/builder/projects/${ID}/to-share`, { project, units: [{ id: ID, name: 'A-101', kind: 'FLAT', bhk: 2, area: 950, price: 3850000, status: 'AVAILABLE' }] });
  const main = page.getByRole('main');
  const shot = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), name).toBe(true);
    await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true });
  };
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    const at = `${lang}-${theme}`;
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    await as('BUILDER');
    await page.goto(`/app/projects/${ID}/open`);
    await main.getByRole('radio').first().click();
    await main.getByRole('button').last().click();
    await main.getByRole('button', { name: '2%', exact: true }).click();
    await shot(`open-${at}`);
    await page.goto('/app');
    await page.goto('/app/brokers');
    await expect(main.getByText(broker).first()).toBeVisible();
    await shot(`sellers-${at}`);
    await main.getByRole('group').first().getByRole('button').nth(1).click();
    await expect(main.getByText(/A-103/).first()).toBeVisible();
    await shot(`commission-${at}`);
    await as('BROKER');
    await page.goto('/app/network');
    await main.getByRole('group').first().getByRole('button').nth(1).click();
    await expect(main.locator(`a[href="/app/network/projects/${ID}"]`)).toBeVisible();
    await shot(`net-projects-${at}`);
    await page.goto(`/app/network/projects/${ID}`);
    await expect(main.getByText(company).first()).toBeVisible();
    await shot(`net-project-${at}`);
    await page.goto(`/app/agreements/${ID}`);
    await expect(main.getByText('Meera Joshi')).toBeVisible();
    await expect(main.getByText(/A-103/).first()).toBeVisible();
    await shot(`net-agreement-${at}`);
    await as('BROKER', true);
    await page.goto('/app/network');
    await main.getByRole('group').first().getByRole('button').nth(1).click();
    await expect(main.getByText('14', { exact: true })).toBeVisible();
    await expect(main.locator('li a')).toHaveCount(0);
    await shot(`net-demo-${at}`);
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 6.8: the work on a project to a vendor, and the project page for everybody.
test('Work on a project: routes 401; the vendors, the work and its price, what the vendor reads before and after the yes, his Home, in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.setTimeout(180_000);
  const w = watch(page, baseURL ?? '');
  const api = `${baseURL}/api/v1`;
  for (const path of [`builder/projects/${ID}/vendors`, `builder/projects/${ID}/vendors/choose`]) expect((await request.get(`${api}/${path}`)).status(), path).toBe(401);
  expect((await request.post(`${api}/builder/projects/${ID}/vendors`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status()).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const as = (role: string) => give('/auth/session', { member: { id: ID, email: 'hitesh@example.com', fullName: 'Hitesh Shah', role, status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  const soon = new Date(Date.now() + 6 * 86_400_000).toISOString();
  const place = { city: NAMED('Junagadh', 'जूनागढ़', 'જૂનાગઢ'), area: NAMED('Zanzarda Road', 'झांझरडा रोड', 'ઝાંઝરડા રોડ') };
  const project = { id: ID, name: 'Girnar Heights and Residency', kinds: ['FLAT', 'SHOP'], stage: 'BUILDING', readyBy: '2028-06', ...place, cover: null, from: null };
  const terms = { feeKind: 'AMOUNT', fee: 450000, days: 90, exclusive: false, words: 'Kitchen and wardrobes for 12 flats, with all material.' };
  const line = { en: 'Aangan only keeps the record of this agreement. Aangan is not responsible for any payment, loss or dispute.', hi: 'आंगन सिर्फ इस समझौते का रिकॉर्ड रखता है।', gu: 'આંગન ફક્ત આ કરારનો રેકોર્ડ રાખે છે.' };
  const act = (what: string, mine: boolean) => ({ what, no: 1, mine, at: longAgo, note: null, termsAt: longAgo, moneyAt: longAgo });
  const property = { purpose: 'SELL', form: null, type: null, ...place, bhk: null, size: null, unit: null, price: null, cover: null, project: { name: project.name, kinds: ['FLAT'], units: null } };
  const asked = { id: ID, number: 'AG-00041', kind: 'WORK', state: 'PENDING', mine: false, turn: 'ME', other: 'Girnar Developers and Infrastructure Private Limited', me: 'Kala Interiors', property, terms, at: longAgo, answerBy: soon, validUntil: null, no: 1, agreedNo: null, versions: [{ no: 1, mine: false, at: longAgo, terms }], acts: [act('SENT', false)], acceptedAt: null, endedAt: null, line, phone: null, open: null, lent: null, listingId: null, customer: null, project: null, projectId: null, offered: false, shop: null };
  const active = { ...asked, state: 'ACTIVE', turn: null, answerBy: null, validUntil: soon, agreedNo: 1, acts: [act('SENT', false), act('ACCEPTED', true)], phone: '+919800000000', project: { ...project, address: 'Near the ring road circle', about: 'Two towers.', amenities: ['GYM'], files: [], units: { total: 0, free: 0, from: null, types: [] }, plots: [], progress: null, plan: [] } };
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/builder/leads/numbers', { counts: { NEW: 0, CONTACTED: 0, CLOSED: 0 }, total: 0, notGiven: 0, waiting: 0 });
  await give('/agreements/numbers', { waiting: 1 });
  await give('/agreements/line', line);
  await give(`/builder/projects/${ID}`, { ...project, address: 'Near the ring road circle', about: null, amenities: [], files: [], status: 'LIVE', complete: true, sentAt: longAgo, approvedAt: longAgo, updatedAt: longAgo, cityId: ID, areaId: null, areaText: null, step: 'check', rejectReason: null, units: { total: 0, free: 0, from: null, types: [] }, plots: [], progress: null, plan: [] });
  await give(`/builder/projects/${ID}/brokers`, { items: [], offer: null });
  await give(`/builder/projects/${ID}/vendors`, { items: [{ id: ID, name: 'Kala Interiors', state: 'ACTIVE', until: soon, asks: false }] });
  await give(`/builder/projects/${ID}/vendors/choose?*`, { items: ['Kala Interiors and Modular Kitchens', 'Vijli Electric'].map((name, i) => ({ pick: `p${i}`, name: i === 0 ? 'Kalaben Rameshchandra Solanki' : name, city: 'Junagadh', since: longAgo, asked: i === 1, shop: i === 0 ? { id: ID, name, photo: null, categories: [NAMED('Interior designer', 'इंटीरियर डिज़ाइनर', 'ઇન્ટિરિયર ડિઝાઇનર'), NAMED('Furniture', 'फ़र्नीचर', 'ફર્નિચર')], verified: true, rating: { stars: 4.5, n: 12 } } : null })), categories: [{ id: ID, ...NAMED('Interior designer', 'इंटीरियर डिज़ाइनर', 'ઇન્ટિરિયર ડિઝાઇનર') }], more: false, seed: 3 });
  const main = page.getByRole('main');
  const shot = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), name).toBe(true);
    await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true });
  };
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    await as('BUILDER');
    await page.goto(`/app/projects/${ID}`);
    await expect(main.locator('a[href^="https://wa.me/"]')).toBeVisible();
    await shot(`work-project-${lang}-${theme}`);
    await page.goto(`/app/projects/${ID}/vendors`);
    await expect(main.getByText('Vijli Electric')).toBeVisible();
    await shot(`work-vendors-${lang}-${theme}`);
    await main.locator('ul button').first().click();
    await expect(main.locator('textarea')).toBeVisible();
    await shot(`work-terms-${lang}-${theme}`);
    await as('VENDOR');
    await page.goto('/app');
    await expect(main.locator('a[href="/app/agreements"]').first()).toBeVisible();
    await shot(`work-home-${lang}-${theme}`);
    await give(`/agreements/${ID}`, asked);
    await page.goto(`/app/agreements/${ID}`);
    await expect(main.locator('ol li').first()).toBeVisible();
    await shot(`work-asked-${lang}-${theme}`);
    await give(`/agreements/${ID}`, active);
    await page.reload();
    await expect(main.getByText('Near the ring road circle')).toBeVisible();
    await shot(`work-active-${lang}-${theme}`);
    // The same doors for a developer, with the shop of the vendor (Phase 8.5).
    await as('DEVELOPER');
    await give(`/agreements/${ID}`, { ...active, mine: true, me: asked.other, other: 'Kalaben Rameshchandra Solanki', shop: { id: ID, name: 'Kala Interiors and Modular Kitchens' }, project: null, projectId: ID });
    await page.goto(`/app/agreements/${ID}`);
    await expect(main.locator(`a[href="/vendors/${ID}"]`)).toBeVisible();
    await shot(`work-given-${lang}-${theme}`);
    await page.goto(`/app/projects/${ID}/vendors`);
    await expect(main.locator(`a[href="/vendors/${ID}"]`)).toBeVisible();
    await page.goto(`/app/projects/${ID}`);
    await expect(main.locator(`a[href="/app/projects/${ID}/open"]`)).toBeVisible();
    await expect(main.locator(`a[href="/app/projects/${ID}/vendors"]`).first()).toBeVisible();
    await shot(`work-developer-${lang}-${theme}`);
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 6.9: Home of a builder's company, its year, the plan.
test('Dashboard, sales report and plan of a builder: routes 401; owner, Sales and demo in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.setTimeout(240_000);
  const w = watch(page, baseURL ?? '');
  for (const path of ['builder/dashboard', 'builder/reports', 'builder/reports?year=2026']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/my-plan', NO_PLAN);
  const as = (more: object) => give('/auth/session', { member: { id: ID, email: 'hitesh@example.com', fullName: 'Hiteshkumar Bhagvanjibhai Chudasama', role: 'BUILDER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20, ...more } });
  const company = 'Girnar Developers and Infrastructure Private Limited';
  await give('/account/consent', { current: true, policyVersion: '1' });
  await give('/support/contact', { phone: null, whatsapp: null });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/builder/leads/numbers', { counts: { NEW: 2, CONTACTED: 1, CLOSED: 0 }, total: 3, notGiven: 1, waiting: 3 });
  await give('/builder/projects/summary', { counts: { DRAFT: 0, WAITING: 0, LIVE: 2, REJECTED: 0 }, company: true, videoMinutes: 4 });
  await give('/agreements/numbers', { waiting: 2 });
  const none = { n: 0, value: 0, noPrice: 0 };
  const months = Array.from({ length: 9 }, (_, i) => ({ month: `2026-${String(i + 4).padStart(2, '0')}-01`, sold: i > 3 ? { n: i, value: i * 4_500_000, noPrice: i === 8 ? 2 : 0 } : none, customers: i * 3, visits: i }));
  const sum = { sold: { n: 30, value: 135_000_000, noPrice: 2 }, customers: 108, visits: 36 };
  await give('/builder/reports*', { year: 2026, since: 2025, months, projects: [{ id: ID, name: BUILDER_BOARD.projects[0]?.name, ...sum }], people: [{ id: ID, name: 'Kiranbhai Rameshchandra Vyas', role: 'SALES', ...sum }, { id: null, name: null, role: null, sold: none, customers: 4, visits: 0 }], from: { ASKED: 60, OWN: 30, BROKER: 18 } });
  const main = page.getByRole('main');
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${info.project.name}-${lang}-${theme}`;
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      const shot = async (name: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${at}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`company-${name}-${at}.png`), fullPage: true });
      };
      await give('/builder/dashboard', BUILDER_BOARD);
      await as({});
      await page.goto('/app');
      await expect(main.getByText('Zaverchandbhai'), at).toBeVisible();
      await expect(main.locator('a[href="/app/reports"]').first()).toBeVisible();
      await main.locator('button[aria-pressed]').nth(3).click();
      await shot('home');
      await page.goto('/app/reports');
      await expect(main.getByText('2026-27'), at).toBeVisible();
      await expect(main.locator('a[href="/app/brokers"]')).toBeVisible();
      await shot('reports');
      await as({ status: 'DEMO', demo: { daysLeft: 4, totalDays: 7 } });
      await page.goto('/app/plan');
      await expect(main.locator('li[data-part]')).toBeVisible();
      await shot('plan');
      await give('/builder/dashboard', { ...BUILDER_BOARD, sold: null });
      await as({ team: { role: 'SALES', company } });
      await page.goto('/app');
      await expect(main.getByText('Zaverchandbhai'), at).toBeVisible();
      await expect(main.locator('a[href="/app/reports"]')).toHaveCount(0);
      await shot('sales');
      await page.goto('/app/plan');
      await expect(main.getByText(/owner|मालिक|માલિક/).last()).toBeVisible();
      await shot('team-plan');
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 4.7: what the installed app opens, the way back to the website in every menu, one look of a property, the black message.
// Phase 5.1: the broker's profile. The website answers only what everybody may see; the form is looked at with a made-up broker.
test('Broker profile: routes 401; Directory and public page without a number; the form in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  expect((await request.get(`${baseURL}/api/v1/broker/profile`)).status()).toBe(401);
  for (const path of ['broker/profile', 'broker/profile/photo', 'broker/profile/photo/remove']) expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  const list = (await (await request.get(`${baseURL}/api/v1/site/brokers`)).json()) as { items: Record<string, unknown>[] };
  for (const one of list.items) for (const secret of ['phone', 'email', 'userId', 'address']) expect(Object.keys(one)).not.toContain(secret);
  expect((await request.get(`${baseURL}/api/v1/site/brokers/${ID}`)).status()).toBe(404);
  await page.goto('/directory');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Directory');
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'BROKER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  const areas = ['MG Road', 'Moti Baug', 'Zanzarda Road', 'Timbawadi', 'Joshipura'].map((name, i) => ({ id: ID.replace(/0$/, String(i)), en: name, hi: null, gu: null }));
  await give('/broker/profile', { publicId: ID, code: 482_913, name: 'Kiran Vyas', city: 'Junagadh', office: 'Girnar Estate', address: null, years: 12, photo: null, picture: null, areaIds: [areas[0]?.id], sold: 7, choices: areas });
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    await page.goto('/app/profile');
    await expect(page.getByRole('main').getByRole('heading', { name: 'Kiran Vyas' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`profile-${info.project.name}-${lang}-${theme}.png`), fullPage: true });
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

test('Property of a broker: routes 401; whose it is and the pincode; the owner on his page; 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  for (const path of ['my-listings', `my-listings/${ID}`]) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['my-listings', `my-listings/${ID}/save`]) expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'BROKER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  for (const kind of ['CITY', 'AREA?*', 'PROPERTY']) await give(`/lists/${kind}`, []);
  const owner = 'Zaverchandbhai Bhagvanjibhai Malaviya';
  const his = { ...PROPERTY, byBroker: true, whose: 'OWNER', ownerName: owner, ownerPhone: '0000000101' };
  await give('/my-listings/summary', { counts: { DRAFT: 1, WAITING: 0, LIVE: 0, HIDDEN: 0, EXPIRED: 0, REJECTED: 0, SOLD: 0 }, used: 0, most: 0, ask: [], renew: [], drafts: [], videoMinutes: 4 });
  await give('/my-listings?*', { items: [his], total: 1 });
  await give(`/my-listings/${ID}/save`, {});
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    const look = async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), name).toBe(true);
      await page.screenshot({ path: info.outputPath(`broker-${name}-${info.project.name}-${lang}-${theme}.png`), fullPage: true });
    };
    await page.goto('/app/listings');
    await expect(page.getByRole('main').getByText(owner)).toBeVisible();
    await look('list');
    await give(`/my-listings/${ID}`, { ...his, status: 'LIVE' });
    await page.goto(`/app/listings/${ID}`);
    await expect(page.getByRole('main').getByRole('heading', { name: owner })).toBeVisible();
    await look('one');
    await give(`/my-listings/${ID}`, { ...his, status: 'DRAFT', step: 'owner' });
    await page.goto(`/app/listings/${ID}/edit`);
    await expect(page.getByRole('main').locator('input').first()).toHaveValue(owner);
    await look('owner');
    await give(`/my-listings/${ID}`, { ...his, status: 'DRAFT', step: 'place' });
    await page.goto(`/app/listings/${ID}/edit`);
    await expect(page.getByRole('main').getByPlaceholder('362001')).toBeVisible();
    await look('place');
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

test('Start of the app, "Back to Aangan website", the property looks like on the website, the message is one line', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  expect(((await (await request.get(`${baseURL}/manifest.webmanifest`)).json()) as { start_url: string }).start_url).toBe('/start');
  const start = await request.get(`${baseURL}/start`, { maxRedirects: 0 });
  expect(start.status()).toBe(307);
  expect(new URL(start.headers().location ?? '', baseURL).pathname).toBe('/');
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  for (const role of ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR', 'STAFF', 'SUPER_ADMIN']) {
    const admin = role === 'STAFF' || role === 'SUPER_ADMIN';
    await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role, status: 'ACTIVE', sessionKind: admin ? 'admin' : 'remembered', demo: null, rowsPerPage: 20, rights: [] } });
    await page.goto('/app/settings');
    if (isPhone(page)) await page.getByRole('button', { name: 'Menu' }).click();
    await expect(page.getByRole('link', { name: 'Back to Aangan website' }), role).toHaveAttribute('href', '/');
    await page.screenshot({ path: info.outputPath(`website-button-${info.project.name}-${role}.png`) });
  }
  // The same component on the website and in the panel: the parts of a card have the same sizes, letters and colours.
  const looks = () =>
    page.getByRole('main').locator('a[href*="/property/"], a[href^="/app/find/"]').first().evaluate((a) =>
      Object.fromEntries([a, ...a.querySelectorAll('[class]:not(svg):not(img)')].map((e) => {
        const c = getComputedStyle(e);
        return [e.className, [c.fontSize, c.fontWeight, c.color, c.backgroundColor, c.borderRadius, c.padding].join(' ')];
      })),
    );
  await give('/auth/session', { member: { id: ID, email: 'kiran@example.com', fullName: 'Kiran Vyas', role: 'CUSTOMER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  await page.goto('/properties');
  const real = page.getByRole('main').locator('a[href*="/property/"]').first();
  await expect(real.or(page.getByRole('main').getByText('Nothing found')).first()).toBeVisible();
  if (await real.isVisible()) {
    const site = await looks();
    expect(Object.keys(site).length).toBeGreaterThan(8);
    await give('/customer/start', CUSTOMER);
    for (const kind of ['CITY', 'AREA?*', 'PROPERTY']) await give(`/lists/${kind}`, []);
    const one = { ...PROPERTY, pin: null, address: null, sold: false, saved: false, mine: false, by: 'CUSTOMER', prices: [], confirmedAt: longAgo, cover: null, files: [] };
    await give('/properties?*', { items: [one], total: 1 });
    await give(`/properties/${ID}/save`, {});
    await give('/properties/*', { ...one, saved: true, near: null, like: [] });
    await page.goto('/app/find');
    await expect(page.getByRole('main').locator('a[href^="/app/find/"]').first()).toBeVisible();
    const panel = await looks();
    const both = Object.keys(site).filter((k) => k in panel);
    expect(both.length).toBeGreaterThan(8);
    for (const k of both) expect(panel[k], k).toBe(site[k]);
    // The black message, in Gujarati (the longest words), on this screen.
    await page.context().addCookies([{ name: 'aangan_lang', value: 'gu', url: baseURL ?? '' }]);
    await page.reload();
    await page.getByRole('main').locator('li button[aria-pressed]').first().click();
    const toast = page.locator('[role=status][aria-live=polite] > div').first();
    await expect(toast).toBeVisible();
    expect((await toast.boundingBox())?.height ?? 99).toBeLessThan(64);
    await page.screenshot({ path: info.outputPath(`message-${info.project.name}.png`) });
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 5.3 (P4 "Lead aur deal"): the customers of a broker, only for him: list, one customer, the cards for a call and a visit, the form.
test('Customers of a broker: routes 401; today, list, one customer, call, visit and form in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
  const book = `${baseURL}/api/v1/broker/customers`;
  for (const path of ['', '/number', '/day', '/places', `/${ID}`, `/of-enquiry/${ID}`]) expect((await request.get(book + path)).status(), path).toBe(401);
  for (const path of ['', '/from-enquiry', ...['', '/status', '/call', '/notes', `/notes/${ID}`, '/visits', `/visits/${ID}`, '/remove', '/restore'].map((x) => `/${ID}${x}`)]) {
    expect((await request.post(book + path, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  }
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const one = { id: ID, name: 'Zaverchandbhai Bhagvanjibhai Malaviya', phone: '9876501234', purpose: 'SELL', typeId: PROPERTY.typeId, type: PROPERTY.type, areaText: 'Zanzarda Road, near Bypass Circle', bhk: 3, max: 4_500_000, status: 'NEW', callAt: at(-2), at: at(-5) };
  const visit = { id: ID, at: at(1), state: 'PLANNED', property: null, place: 'House near the bus stand, Timbawadi' };
  await give('/auth/session', { member: { id: ID, email: 'hiren@example.com', fullName: 'Hiren Joshi', role: 'BROKER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/lists/PROPERTY_TYPE', [{ id: PROPERTY.typeId, form: 'FLAT', ...PROPERTY.type }]);
  await give('/broker/customers/number', { today: 1, notes: 0 });
  await give('/broker/customers/day', { calls: [{ id: ID, name: one.name, phone: one.phone, at: at(-2), about: 'Loan papers' }], callsTotal: 1, notes: [], visits: [{ ...visit, of: 'customer', name: one.name }] });
  await give('/broker/customers?*', { items: [one, { ...one, id: ID.replace(/0$/, '1'), name: 'Geeta Ben', phone: null, type: null, typeId: null, bhk: null, max: null, areaText: null, callAt: null, status: 'CLOSED' }], total: 2 });
  await give('/broker/customers/places', []);
  await give('/broker/deals?*', { items: [], total: 0 });
  await give(`/broker/needs/${ID}`, { items: [] });
  await give(`/broker/claims/customer/${ID}`, { items: [] });
  await give(`/broker/customers/${ID}`, { ...one, callAbout: 'Loan papers', enquiryId: null, notes: [{ id: ID, text: 'Will come with the whole family.', at: at(-1) }], visits: [visit] });
  const main = page.getByRole('main');
  const dialog = page.getByRole('dialog');
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const shot = async (name: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${lang} ${theme} ${name}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`customers-${info.project.name}-${lang}-${theme}-${name}.png`) });
      };
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      await page.goto('/app');
      await expect(main.locator('a[href="tel:+919876501234"]')).toBeVisible();
      await shot('home');
      await page.goto('/app/customers');
      await expect(main.getByText('Geeta Ben').filter({ visible: true })).toHaveCount(1);
      await shot('list');
      await page.goto(`/app/customers/${ID}`);
      await expect(main.locator('a[href^="https://wa.me/919876501234?text="]')).toBeVisible();
      await shot('one');
      await page.goto(`/app/customers/${ID}?visit=1`);
      await expect(dialog.locator('button[aria-pressed]').first()).toBeVisible();
      await shot('visit');
      await page.goto('/app/customers/add');
      await expect(main.locator('input[name=name], input[autocomplete=off]').first()).toBeVisible();
      await expect(main.locator('button').last()).toBeDisabled();
      await shot('add');
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 5.4 (P4 "Deal pipeline", "Commission tracker", V4-7): deals of a broker, only for him: stages, one deal, done and commission, calculator, form.
test('Deals of a broker: routes 401; list, one deal, commission, calculator and form in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  const book = `${baseURL}/api/v1/broker/deals`;
  for (const path of ['', '/summary', '/usual', `/${ID}`]) expect((await request.get(book + path)).status(), path).toBe(401);
  for (const path of ['', ...['', '/stage', '/payments', `/payments/${ID}/remove`, '/remove', '/restore'].map((x) => `/${ID}${x}`)]) {
    expect((await request.post(book + path, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  }
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const at = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const run = { id: ID, kind: 'BUY', name: 'Zaverchandbhai Bhagvanjibhai Malaviya', property: null, place: 'Flat at Moti Baug, near the garden gate', amount: 12_500_000, feeTotal: 187_500, received: 0, stage: 'PRICE', stageAt: at };
  const done = { ...run, id: ID.replace(/0$/, '1'), kind: 'RENT', name: 'Geeta Ben', amount: 14_000, feeTotal: 14_000, received: 10_000, stage: 'DONE' };
  const none = { n: 0, amount: 0 };
  await give('/auth/session', { member: { id: ID, email: 'hiren@example.com', fullName: 'Hiren Joshi', role: 'BROKER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/broker/customers/number', { today: 0, notes: 0 });
  await give('/broker/customers/places', []);
  await give('/broker/deals?*', { items: [run, done], total: 2 });
  await give('/broker/deals/usual', { BUY: { feeKind: 'PERCENT', fee: 1 }, SELL: null, RENT: null });
  await give('/broker/deals/summary', { stages: { TALK: none, SHOWN: none, PRICE: { n: 1, amount: 12_500_000 }, TOKEN: none, PAPERS: none, DONE: { n: 1, amount: 14_000 }, LOST: none }, running: 187_500, due: { n: 1, amount: 4_000 }, month: 10_000, year: 110_000, yearFrom: '2026-04-01' });
  await give(`/broker/deals/${run.id}`, { ...run, customerId: null, feeKind: 'PERCENT', fee: 1.5, note: 'Bank is ready.', at, payments: [] });
  await give(`/broker/deals/${done.id}`, { ...done, customerId: null, feeKind: 'MONTHS', fee: 1, note: null, at, payments: [{ id: ID, amount: 10_000, day: '2026-12-20' }] });
  const main = page.getByRole('main');
  const dialog = page.getByRole('dialog');
  const seen = (text: string) => expect(main.getByText(text).filter({ visible: true }).first()).toBeVisible();
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const shot = async (name: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${lang} ${theme} ${name}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`deals-${info.project.name}-${lang}-${theme}-${name}.png`) });
      };
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      await page.goto('/app/deals');
      await seen('Geeta Ben');
      await shot('list');
      await page.goto(`/app/deals/${run.id}`);
      await seen('₹1,87,500');
      await expect(main.locator('[aria-current=step]')).toHaveCount(1);
      await shot('one');
      await main.locator('ol + div button').nth(1).click();
      await expect(dialog.locator('input').first()).toHaveValue('12500000');
      await shot('done');
      await page.goto(`/app/deals/${done.id}`);
      await seen('20/12/2026');
      await page.goto('/app/deals/commission');
      await seen('₹4,000');
      await shot('commission');
      await page.goto('/app/deals/calculator');
      await main.locator('input').first().fill('5000000');
      await seen('₹1,00,000');
      await shot('calculator');
      await page.goto('/app/deals/add');
      await expect(main.locator('button').last()).toBeDisabled();
      await shot('add');
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 5.5 (P4 "Mera Private Data", V3-10): the private diary of a broker: notes, contacts, property, files; nobody else gets anything.
test('Private diary: every route 401; notes, contacts, one contact, import, property, files and form in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.setTimeout(240_000);
  const w = watch(page, baseURL ?? '');
  const diary = `${baseURL}/api/v1/broker/diary`;
  for (const path of ['/export', '/contacts', `/contacts/${ID}`, '/notes', '/reminders', '/property', `/property/${ID}`, '/files', `/files/${ID}/full`, `/files/${ID}/small`]) expect((await request.get(diary + path)).status(), path).toBe(401);
  for (const path of ['/contacts', '/contacts/import', '/notes', `/notes/${ID}/done`, '/property', `/property/${ID}/photos`, '/files?kind=PDF', ...['contacts', 'notes', 'property', 'files'].flatMap((x) => ['', '/remove', '/restore'].map((y) => `/${x}/${ID}${y}`))]) {
    expect((await request.post(diary + path, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  }
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const at = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const contact = { id: ID, kind: 'OWNER', name: 'Zaverchandbhai Bhagvanjibhai Malaviya', phone: '9876501234', at };
  const flat = { id: ID, purpose: 'SELL', typeId: ID, type: { en: 'Flat', hi: 'फ्लैट', gu: 'ફ્લેટ' }, form: 'HOME', place: 'Kalwa Chowk', price: 4_500_000, size: 1200, unit: 'SQFT', bhk: 3, cover: null, at };
  const note = { id: ID, text: 'Ask the bank about the loan', remindAt: at, doneAt: null, contact: { id: ID, name: contact.name }, property: null, at };
  const plain = { ...note, id: ID.replace(/0$/, '1'), text: 'Stamp duty: ask the lawyer', remindAt: null, contact: null };
  await give('/auth/session', { member: { id: ID, email: 'hiren@example.com', fullName: 'Hiren Joshi', role: 'BROKER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/broker/customers/number', { today: 0, notes: 1 });
  await give('/broker/diary/reminders', [note]);
  await give('/broker/diary/notes?*', { items: [plain], total: 1 });
  await give('/broker/diary/contacts?*', { items: [contact], total: 1 });
  await give(`/broker/diary/contacts/${ID}`, { ...contact, notes: [plain], properties: [flat] });
  await give('/broker/diary/property?*', { items: [flat], total: 1 });
  await give(`/broker/diary/property/${ID}`, { ...flat, address: 'B-402, Shanti Flats', note: 'The key is with the neighbour.', owner: contact, photos: [], notes: [note] });
  await give('/broker/diary/files?*', { items: [{ id: ID, kind: 'PDF', name: 'Dastavej', url: '#', small: null, bytes: 51_000, at }], total: 1 });
  const main = page.getByRole('main');
  const seen = (text: string) => expect(main.getByText(text).filter({ visible: true }).first()).toBeVisible();
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const shot = async (name: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${lang} ${theme} ${name}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`diary-${info.project.name}-${lang}-${theme}-${name}.png`) });
      };
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      for (const [path, text, name] of [
        ['', 'Stamp duty', 'notes'],
        ['/contacts', 'Zaverchandbhai', 'contacts'],
        [`/contacts/${ID}`, '+91 98765 01234', 'contact'],
        ['/property', 'Kalwa Chowk', 'property'],
        [`/property/${ID}`, 'B-402, Shanti Flats', 'one'],
        ['/files', 'Dastavej', 'files'],
      ] as const) {
        await page.goto(`/app/diary${path}`);
        await seen(text);
        await shot(name);
      }
      await page.goto('/app/diary/contacts/import');
      await main.locator('input[type=file]').last().setInputFiles({ name: 'people.csv', mimeType: 'text/csv', buffer: Buffer.from('Name,Mobile\nMeena Joshi,9825011111\n') });
      await expect(main.getByRole('checkbox', { name: /Meena Joshi/ })).toBeChecked();
      await shot('import');
      await page.goto('/app/diary/property/add');
      await expect(main.locator('button').last()).toBeDisabled();
      await shot('add');
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 5.6 (P4 Network, V3-8 to V3-10): a broker gives a property to another broker; what the other one gets, and the record.
test('Broker to broker: routes 401; choose, terms, waiting with the WhatsApp link, active, given to me and the record in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.setTimeout(240_000);
  const w = watch(page, baseURL ?? '');
  for (const path of ['agreements/properties', `my-listings/${ID}/brokers`]) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  expect((await request.post(`${baseURL}/api/v1/agreements/${ID}/mark`, { data: { what: 'DEAL_DONE' }, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status()).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const as = (role: string) => give('/auth/session', { member: { id: ID, email: 'hiren@example.com', fullName: 'Hiren Joshi', role, status: 'ACTIVE', sessionKind: role === 'SUPER_ADMIN' ? 'admin' : 'remembered', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await drawMap(page);
  const line = { en: 'Aangan is not responsible for any payment.', hi: 'आंगन किसी भुगतान के लिए ज़िम्मेदार नहीं है।', gu: 'આંગન કોઈ ચુકવણી માટે જવાબદાર નથી.' };
  await give('/agreements/line', line);
  const terms = { feeKind: 'PERCENT', fee: 40, days: 90, exclusive: false, words: 'Visits only with me.' };
  const { purpose, form, type, typeId, city, area, bhk, size, unit, price, amenities, description } = PROPERTY;
  const until = new Date(Date.now() + 80 * 86_400_000).toISOString();
  const property = { purpose, form, type, city, area, bhk, size, unit, price, cover: null };
  const open = { ...property, id: ID, typeId, amenities, description, confirmedAt: longAgo, negotiating: false, sold: false, saved: false, mine: false, by: 'BROKER', files: [], near: { lat: 21.52, lng: 70.46, metres: 500 }, prices: [], rating: null, reported: false, asked: null, broker: false, like: [] };
  const act = (what: string, mine: boolean) => ({ what, no: 1, mine, at: longAgo, note: null, termsAt: null, moneyAt: null });
  const sent = { id: ID, number: 'AG-00007', kind: 'BROKER_BROKER', state: 'PENDING', mine: true, turn: 'OTHER', other: 'Bharat Properties and Land Consultants', property, terms, at: longAgo, answerBy: until, validUntil: null, no: 1, agreedNo: null, versions: [{ no: 1, mine: true, at: longAgo, terms }], acts: [act('SENT', true)], me: 'Hiren Joshi', acceptedAt: null, endedAt: null, line, phone: null, open: null, lent: null, listingId: ID };
  const active = { ...sent, mine: false, state: 'ACTIVE', turn: null, answerBy: null, validUntil: until, agreedNo: 1, acceptedAt: longAgo, acts: [act('SENT', false), act('ACCEPTED', true), act('DEAL_DONE', false)], phone: '+919800000000', lent: open, listingId: null };
  await give('/my-listings?*', { items: [{ ...PROPERTY, status: 'LIVE' }], total: 1 });
  await give(`/my-listings/${ID}`, { ...PROPERTY, status: 'LIVE' });
  await give('/brokers?*', { items: ['Bharat Properties and Land Consultants', 'Girnar Estate'].map((name, i) => ({ pick: `p${i}`, name, city: 'Junagadh', office: null, years: i ? null : 14, photo: null, sold: 0, areas: [], verified: false, since: longAgo, code: i ? null : 482_913, asked: i === 1 })), more: false, area: null, seed: 3 });
  await give('/agreements/properties?*', { items: [{ id: ID, number: 'AG-00007', kind: 'BROKER_BROKER', from: sent.other, terms, validUntil: until, property: open }], total: 1 });
  const who = (fullName: string) => ({ id: ID, fullName, role: 'BROKER', city: 'Junagadh', email: 'b@example.com', phone: '+919800000000', closed: false });
  await give(`/admin/agreements/${ID}`, { ...active, from: who('Hiren Joshi'), to: who('Bharat Properties'), listing: { id: ID, there: true, deletedAt: null, address: 'B-402' }, test: false, deals: [] });
  const main = page.getByRole('main');
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${info.project.name}-${lang}-${theme}`;
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      const see = async (path: string, name: string, shows: string) => {
        await page.goto(`/app/${path}`);
        await expect(main.locator(shows).first(), `${name} ${at}`).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${at}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`share-${name}-${at}.png`), fullPage: true });
      };
      await as('BROKER');
      await see('with-broker', 'which', `a[href="/app/with-broker/${ID}"]`);
      await see(`with-broker/${ID}`, 'brokers', 'ul button:disabled');
      await main.locator('ul button').first().click();
      await main.getByRole('button', { name: '40%', exact: true }).click();
      await expect(main.locator('button').last()).toBeEnabled();
      await page.screenshot({ path: info.outputPath(`share-terms-${at}.png`), fullPage: true });
      await give(`/agreements/${ID}`, sent);
      await see(`agreements/${ID}`, 'sent', 'a[href^="https://wa.me/?text="]');
      await give(`/agreements/${ID}`, active);
      await see('given', 'given', `a[href="/app/agreements/${ID}"]`);
      await see(`agreements/${ID}`, 'active', 'dd[data-done="true"]');
      await expect(main.locator('a[href="tel:+919800000000"]').first()).toBeVisible();
      await as('SUPER_ADMIN');
      await see(`agreements/${ID}`, 'record', 'ol li');
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 5.7 (P4 Network, V3-9, V3-11). The answers behind a login are given here: this test makes no real login on the live server.
test('Broker Network: all, his own, the few of a demo, one with its terms, putting one in, the two doors, out of the diary', async ({ page, request, baseURL }, info) => {
  test.setTimeout(240_000);
  const w = watch(page, baseURL ?? '');
  for (const path of ['network', 'network/glimpse', 'network/mine', `network/${ID}`, `my-listings/${ID}/doors`]) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of [`network/${ID}/interested`, `my-listings/${ID}/network`, `my-listings/${ID}/website`, `broker/diary/property/${ID}/put-up`]) expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const as = (role: string, status = 'ACTIVE') => give('/auth/session', { member: { id: ID, email: 'hiren@example.com', fullName: 'Hiren Joshi', role, status, sessionKind: 'remembered', demo: status === 'DEMO' ? { daysLeft: 9, endsAt: new Date(Date.now() + 9 * 86_400_000).toISOString() } : null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await drawMap(page);
  const terms = { feeKind: 'PERCENT', fee: 40, days: 90, exclusive: false, words: 'Visits only with me.' };
  const { purpose, form, type, typeId, city, area, bhk, size, unit, price } = PROPERTY;
  const other = '00000000-0000-7000-8000-000000000002';
  const seen = { id: other, purpose, form, type, typeId, city, area, bhk, size, unit, price, cover: null, confirmedAt: longAgo, negotiating: false, sold: false, saved: false, mine: false, by: 'BROKER' };
  const offer = { id: ID, terms, access: 'FIVE', taken: 2, since: longAgo };
  const line = { ...offer, property: seen, from: 'Bharat Properties and Land Consultants', mine: false, agreement: null };
  const own = { ...PROPERTY, status: 'LIVE', offWebsite: true };
  await give('/network?*', { items: [line, { ...line, id: other, agreement: { id: ID, active: false } }], total: 2 });
  await give('/network/mine?*', { items: [{ ...offer, listing: own, asks: 2 }], total: 1 });
  await give('/network/glimpse', { total: 57, items: [seen, { ...seen, id: ID }] });
  await give(`/network/${other}`, line);
  await give('/my-listings?*', { items: [{ ...own, id: other }], total: 1 });
  await give(`/my-listings/${ID}`, own);
  await give(`/my-listings/${other}`, { ...own, id: other });
  await give('/broker/claims?*', { may: false, total: 0, items: [] });
  await give(`/my-listings/${ID}/doors`, { website: false, offer });
  await give(`/my-listings/${other}/doors`, { website: true, offer: null });
  await give(`/my-listings/${ID}/brokers`, { items: [{ id: ID, name: 'Girnar Estate', state: 'PENDING', until: longAgo, asks: true }], total: 1 });
  await give('/agreements/line', { en: 'Aangan is not responsible for any payment.', hi: 'आंगन किसी भुगतान के लिए ज़िम्मेदार नहीं है।', gu: 'આંગણ કોઈ ચુકવણી માટે જવાબદાર નથી.' });
  await give(`/broker/diary/property/${ID}`, { id: ID, purpose, typeId, type, form, place: 'Zanzarda Road', bhk, size, unit, price, cover: null, at: longAgo, address: null, note: null, owner: null, photos: [], notes: [], listing: null });
  const main = page.getByRole('main');
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${info.project.name}-${lang}-${theme}`;
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      const shot = async (name: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${at}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`network-${name}-${at}.png`), fullPage: true });
      };
      const see = async (path: string, name: string, shows: string) => {
        await page.goto(`/app/${path}`);
        await expect(main.locator(shows).first(), `${name} ${at}`).toBeVisible();
        await shot(name);
      };
      await as('BROKER');
      await see('network', 'all', `a[href="/app/network/${other}"]`);
      await main.getByRole('group').first().getByRole('button').nth(2).click();
      await expect(main.locator(`a[href="/app/listings/${ID}"]`)).toBeVisible();
      await shot('mine');
      await see(`network/${other}`, 'one', 'dl');
      await main.getByRole('button').last().click();
      const card = page.getByRole('dialog');
      await expect(card.getByRole('button').last()).toBeDisabled();
      for (const box of await card.getByRole('checkbox').all()) await box.click();
      await expect(card.getByRole('button').last()).toBeEnabled();
      await page.screenshot({ path: info.outputPath(`network-sure-${at}.png`) });
      await page.goto('/app');
      await see('network/put', 'which', `a[href="/app/network/put/${other}"]`);
      await see(`network/put/${other}`, 'put', 'textarea');
      await main.getByRole('button', { name: '40%', exact: true }).click();
      await expect(main.locator('button').last()).toBeEnabled();
      await page.goto('/app');
      await see(`listings/${ID}`, 'doors', 'li[data-on="true"]');
      await expect(main.locator('a[href^="https://wa.me/"]')).toHaveCount(0);
      await see(`diary/property/${ID}`, 'diary', 'h2');
      await as('BROKER', 'DEMO');
      await page.goto('/app/network');
      await expect(main.getByText('57', { exact: true })).toBeVisible();
      await expect(main.locator('li a')).toHaveCount(0);
      await expect(main.getByText('Bharat Properties')).toHaveCount(0);
      await shot('demo');
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 5.8 (P4 Network and Commission, V3-9, V4-2). The answers behind a login are given here: this test makes no real login on the live server.
test('Customers between brokers: a wish sent and read without a name, who registered a customer first, invite brokers', async ({ page, request, baseURL }, info) => {
  test.setTimeout(240_000);
  const w = watch(page, baseURL ?? '');
  for (const path of [`broker/needs/${ID}`, `broker/claims?listingId=${ID}`, `broker/claims/customer/${ID}`, `brokers?customerId=${ID}`]) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['broker/needs', 'broker/claims']) expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const as = (role: string) => give('/auth/session', { member: { id: ID, email: 'hiren@example.com', fullName: 'Hiren Joshi', role, status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await drawMap(page);
  const other = '00000000-0000-7000-8000-000000000002';
  const until = new Date(Date.now() + 6 * 86_400_000).toISOString();
  const who = { id: ID, name: 'Zaverchandbhai Bhagvanjibhai Malaviya', phone: '9876501234', purpose: 'SELL', typeId: PROPERTY.typeId, type: PROPERTY.type, areaText: 'Zanzarda Road', bhk: 3, max: 4_500_000, status: 'NEW', callAt: null, at: longAgo };
  await give(`/broker/customers/${ID}`, { ...who, callAbout: null, enquiryId: null, notes: [], visits: [] });
  await give('/broker/customers?*', { items: [who, { ...who, id: other, name: 'Geeta Ben', phone: null }], total: 2 });
  await give('/broker/customers/number', { today: 0, notes: 0 });
  await give('/broker/deals?*', { items: [], total: 0 });
  await give('/enquiries/auto-reply', { text: null });
  await give(`/broker/needs/${ID}`, { items: [{ id: ID, number: 'AG-00041', name: 'Bharat Properties and Land Consultants', state: 'ACTIVE', at: longAgo }] });
  await give(`/broker/claims/customer/${ID}`, { items: [{ id: ID, at: longAgo, property: null }] });
  await give('/brokers?*', { items: [{ pick: 'p1', name: 'Girnar Estate', photo: null, office: 'Girnar Estate', years: 6, sold: 4, city: 'Junagadh', verified: false, since: longAgo, code: 482913, asked: false }], more: false, area: null, seed: 1 });
  await give('/agreements/line', { en: 'Aangan is not responsible for any payment.', hi: 'आंगन किसी भुगतान के लिए ज़िम्मेदार नहीं है।', gu: 'આંગણ કોઈ ચુકવણી માટે જવાબદાર નથી.' });
  const terms = { feeKind: 'PERCENT', fee: 50, days: 90, exclusive: false, words: null };
  const wish = { purpose: 'SELL', form: null, type: PROPERTY.type, city: null, area: { en: 'Zanzarda Road', hi: null, gu: null }, bhk: 3, size: null, unit: null, price: 4_500_000, cover: null };
  await give(`/agreements/${ID}`, {
    id: ID, number: 'AG-00041', kind: 'NEED', state: 'PENDING', mine: false, turn: 'ME', other: 'Girnar Estate', me: 'Hiren Joshi', property: wish, terms, at: longAgo, answerBy: until, validUntil: null,
    no: 1, agreedNo: null, versions: [{ no: 1, mine: false, at: longAgo, terms }], acts: [{ what: 'SENT', no: 1, mine: false, at: longAgo, note: null, termsAt: longAgo, moneyAt: longAgo }], acceptedAt: null, endedAt: null,
    line: { en: 'Aangan is not responsible.', hi: 'आंगन ज़िम्मेदार नहीं है।', gu: 'આંગણ જવાબદાર નથી.' }, phone: null, open: null, lent: null, listingId: null, customer: null,
  });
  await give(`/my-listings/${ID}`, { ...PROPERTY, status: 'LIVE' });
  await give(`/my-listings/${ID}/doors`, { website: true, offer: null });
  await give(`/my-listings/${ID}/brokers`, { items: [], total: 0 });
  const claim = { id: ID, by: 'Bharat Properties and Land Consultants', at: longAgo, mine: false, customer: null };
  await page.route('**/api/v1/broker/claims?*', (r) => r.fulfill({ json: { may: true, total: 2, items: [claim, { ...claim, id: other, by: 'Hiren Joshi', mine: true, customer: { id: ID, name: who.name } }] } }));
  await page.route('**/api/v1/broker/claims', (r) => r.fulfill({ json: { state: 'TAKEN', by: claim.by, at: longAgo } }));
  await give('/referral', { code: 'ABCDEFGHJK', each: 100, joined: 3, waiting: 1, points: 200 });
  await give(`/admin/listings/${ID}`, { ...LISTED('LIVE'), claims: [{ id: ID, by: claim.by, at: longAgo }] });
  const main = page.getByRole('main');
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${info.project.name}-${lang}-${theme}`;
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      const see = async (path: string, name: string, shows: string) => {
        await page.goto(`/app/${path}`);
        await expect(main.locator(shows).first(), `${name} ${at}`).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${at}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`needs-${name}-${at}.png`), fullPage: true });
      };
      await as('BROKER');
      await see(`customers/${ID}`, 'customer', `a[href="/app/customers/${ID}/send"]`);
      await see(`customers/${ID}/send`, 'send', 'ul button');
      await main.locator('ul button').first().click();
      await main.getByRole('button', { name: '40%', exact: true }).click();
      await expect(main.locator('button').last()).toBeEnabled();
      await page.goto('/app');
      await see(`agreements/${ID}`, 'read', 'dl');
      expect(await main.innerText()).not.toContain('Zaverchandbhai');
      await see('friends', 'friends', 'a[href^="https://wa.me/"]');
      await see(`listings/${ID}`, 'property', `a[href="/app/customers/${ID}"]`);
      await main.locator('section', { has: page.locator(`a[href="/app/customers/${ID}"]`) }).last().getByRole('button').last().click();
      const card = page.getByRole('dialog');
      await expect(card.getByRole('radio').nth(1)).toBeDisabled();
      await card.getByRole('radio').first().click();
      await page.screenshot({ path: info.outputPath(`needs-which-${at}.png`) });
      await card.getByRole('button').last().click();
      await expect(card.getByText(claim.by).first()).toBeVisible();
      await page.screenshot({ path: info.outputPath(`needs-first-${at}.png`) });
      await page.goBack();
      await expect(card).toHaveCount(0);
      await as('SUPER_ADMIN');
      await page.goto(`/app/listings/${ID}`);
      await expect(main.getByText(claim.by)).toBeVisible();
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 5.9 (P4 "Reports", "Plan aur billing", locked Home of a broker). The answers behind a login are given here: this test makes no real login on the live server.
test('Dashboard, reports and plan of a broker: routes 401; every time and year, who to call, what to share; 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.setTimeout(240_000);
  const w = watch(page, baseURL ?? '');
  for (const path of ['broker/dashboard', 'broker/dashboard?period=year&year=2026', 'broker/reports', 'broker/reports?year=2026']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/my-plan', NO_PLAN);
  const as = (more: object) => give('/auth/session', { member: { id: ID, email: 'rameshchandra@example.com', fullName: 'Rameshchandra Bhagvanjibhai Chudasama', role: 'BROKER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20, rights: [], ...more } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await give('/support/contact', { phone: null, whatsapp: null });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/my-listings/summary', { counts: {}, used: 0, most: 3, ask: [], renew: [], drafts: [], videoMinutes: 4 });
  const asked = { side: 'in', at: longAgo, property: null, visit: null, fresh: false, broker: false };
  const board = {
    ...BROKER_BOARD, top: { property: { ...PROPERTY, id: ID, mine: true, saved: false }, enquiries: 8, visits: 2 },
    recent: [{ ...asked, id: ID, name: 'Zaverchandbhai Bhagvanjibhai Malaviya', status: 'NEW', fresh: true }, { ...asked, id: `${ID.slice(0, -1)}2`, name: 'Meena Shah', status: 'NEW', visit: { at: longAgo, state: 'ASKED', mine: false } }, { ...asked, id: `${ID.slice(0, -1)}3`, name: 'Arjun Kumar', status: 'CONTACTED' }],
  };
  await page.route('**/api/v1/broker/dashboard?*', (r) => {
    const period = new URL(r.request().url()).searchParams.get('period');
    return r.fulfill({ json: period === 'year' ? { ...board, period, points: Array.from({ length: 12 }, (_, i) => ({ day: `2026-${String(i + 1).padStart(2, '0')}-01`, amount: i > 10 ? null : i * 9_000 })) } : { ...board, period } });
  });
  await give('/broker/customers?*', { items: [{ id: ID, name: 'Savita Vaghasiya', phone: '9876501234', purpose: 'SELL', typeId: PROPERTY.typeId, type: PROPERTY.type, areaText: 'Zanzarda Road', bhk: 3, max: 4_500_000, status: 'NEW', callAt: null, at: longAgo }], total: 1 });
  await give('/my-listings?*', { items: [], total: 0 });
  await give('/broker/profile', { publicId: ID, code: 482_913, name: 'Kiran Vyas', city: 'Junagadh', office: 'Girnar Estate', address: null, years: 12, photo: null, picture: null, areaIds: [], sold: 7, choices: [] });
  const none = { n: 0, fee: 0 };
  const months = Array.from({ length: 9 }, (_, i) => ({ month: `2026-${String(i + 4).padStart(2, '0')}-01`, earned: i * 12_000, enquiries: i, visits: 2, listings: 1, customers: 3, agreements: i % 3, deals: { BUY: i > 5 ? { n: 1, fee: 45_000 } : none, SELL: none, RENT: i === 8 ? { n: 2, fee: 28_000 } : none } }));
  await give('/broker/reports*', { year: 2026, since: 2025, months, asked: [{ property: { ...PROPERTY, id: ID, mine: true, saved: false }, n: 8 }] });
  const main = page.getByRole('main');
  for (const lang of ['en', 'hi', 'gu']) {
    for (const theme of ['light', 'dark']) {
      const at = `${info.project.name}-${lang}-${theme}`;
      await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
      const shot = async (name: string, fullPage = true) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${at}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`board-${name}-${at}.png`), fullPage });
      };
      await as({});
      await page.goto('/app');
      await expect(main.getByText('₹1,06,000').first(), at).toBeVisible();
      await expect(main.getByText('Zaverchandbhai')).toBeVisible();
      await shot('home');
      const times = main.getByRole('group').getByRole('button');
      await times.nth(3).click();
      await main.locator('button[aria-expanded]').click();
      await main.getByRole('option').first().waitFor();
      await shot('year', false);
      await main.getByRole('option', { name: '2026' }).click();
      const quick = main.locator('a[href="/app/listings/add"] ~ button');
      for (const [i, shows] of [[0, 'a[href="tel:+919876501234"]'], [1, 'a[href="https://wa.me/919876501234"]'], [2, `a[href*="brokers%2F${ID}"]`]] as const) {
        await quick.nth(i).click();
        await expect(page.getByRole('dialog').locator(shows)).toBeVisible();
        await shot(['call', 'write', 'share'][i] ?? '', false);
        await page.goBack();
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
      await page.goto('/app/reports');
      await expect(main.getByText('2026-27'), at).toBeVisible();
      await expect(main.locator(`a[href="/app/enquiries?property=${ID}"]`)).toBeVisible();
      await shot('reports');
      await page.goto('/app/plan');
      await expect(main.getByRole('listitem').nth(5), at).toBeVisible();
      await shot('plan');
      await as({ status: 'DEMO', demo: { daysLeft: 4, totalDays: 7 } });
      await page.goto('/app/plan');
      await expect(main.locator('li[data-part]')).toBeVisible();
      await shot('demo');
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Owner rule 23/12/2026. The answers behind a login are given here: this test makes no real login on the live server.
test('Back button: screen by screen, then "Log out?"; No stays, Yes logs out; /login opens the panel while logged in', async ({ page }) => {
  let loggedIn = true;
  const give = (end: string, answer: () => unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json: answer() }));
  await give('/auth/session', () => ({
    member: loggedIn ? { id: '1', email: 'ramesh@example.com', fullName: 'Ramesh Patel', role: 'BROKER', status: 'ACTIVE', sessionKind: 'remembered', demo: null } : null,
  }));
  await give('/account/consent', () => ({ current: true, policyVersion: '1' }));
  await give('/auth/logout', () => {
    loggedIn = false;
    return {};
  });
  const ask = page.getByRole('alertdialog', { name: 'Log out?' });
  await page.goto('/login');
  await expect(page).toHaveURL(/\/app$/);
  // Phone: Back closes the side menu, the page stays (owner, 24/12/2026).
  if (isPhone(page)) {
    await page.getByRole('button', { name: 'Menu' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(ask).toHaveCount(0);
  }
  await page.getByRole('button', { name: 'Profile' }).click();
  await page.getByRole('menuitem', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/\/app\/settings$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/app$/);
  await expect(ask).toHaveCount(0);
  await page.goBack();
  await expect(ask).toBeVisible();
  await page.getByRole('button', { name: 'No, stay' }).click();
  await expect(page).toHaveURL(/\/app$/);
  // Quick Backs (owner's bug, 23/12/2026) do not get past the question.
  await page.evaluate(() => {
    for (let i = 0; i < 6; i++) window.history.back();
  });
  await expect(ask).toBeVisible();
  await expect(page).toHaveURL(/\/app$/);
  await page.getByRole('button', { name: 'Yes, log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

test('screenshots for the Testing PDF (Light and Dark)', async ({ page, context, baseURL }, info) => {
  for (const theme of ['light', 'dark'] as const) {
    // Light is the default theme (Common p4); the chosen theme lives in the aangan_theme cookie.
    await context.addCookies([{ name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    await page.goto('/login');
    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
    await page.waitForTimeout(3000);
    await page.screenshot({ path: info.outputPath(`login-${info.project.name}-${theme}.png`), fullPage: true });
    const ready = page.waitForResponse(/register\/prefill/);
    await page.goto('/register');
    await ready;
    await page.getByRole('radio', { name: /Broker/ }).click();
    await page.mouse.move(0, 0);
    await page.screenshot({ path: info.outputPath(`register1-${info.project.name}-${theme}.png`), fullPage: true });
    await page.getByRole('checkbox', { name: 'Terms & Conditions' }).click();
    await page.getByRole('checkbox', { name: 'Privacy Policy' }).click();
    await page.waitForTimeout(3000);
    await page.mouse.move(0, 0);
    await page.screenshot({ path: info.outputPath(`register2-${info.project.name}-${theme}.png`), fullPage: true });
  }
});

// Phase 7.10: a project and the land for sale of a developer to a broker (made-up answers).
test('Developer and brokers: routes 401; some plots, the paper on both sides, his brokers, his land in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.setTimeout(180_000);
  const w = watch(page, baseURL ?? '');
  for (const path of [`builder/projects/${ID}/to-share`, `my-listings/${ID}/broker`, 'builder/brokers']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const soon = new Date(Date.now() + 60 * 86_400_000).toISOString();
  const place = { city: PROPERTY.city, area: NAMED('Khamdhrol Road', 'खामध्रोल रोड', 'ખામધ્રોળ રોડ') };
  const project = { id: ID, name: 'Girnar Greens Plotting and Farms', type: 'PLOTTING', kinds: ['PLOT'], stage: 'READY', readyBy: null, ...place, cover: null, from: 1600000 };
  const plot = (n: number) => ({ id: ID.replace('4000', `40${10 + n}`), name: `A-${1 + n}`, kind: 'PLOT', bhk: null, area: 1800, price: 1600000 + n * 50000, status: 'AVAILABLE' });
  const terms = { feeKind: 'PERCENT', fee: 2, days: 90, exclusive: false, words: 'Paid when the booking amount has come.' };
  const words = { en: 'Aangan only keeps the record of this agreement. Aangan is not responsible for any payment, loss or dispute.', hi: 'आंगन सिर्फ इस समझौते का रिकॉर्ड रखता है।', gu: 'આંગન ફક્ત આ કરારનો રેકોર્ડ રાખે છે.' };
  const act = (what: string, mine: boolean) => ({ what, no: 1, mine, at: longAgo, note: null, termsAt: longAgo, moneyAt: longAgo });
  const about = { purpose: 'SELL', form: null, type: null, ...place, bhk: null, size: null, unit: null, price: 1600000, cover: null, project: { name: project.name, kinds: ['PLOT'], units: ['A-1', 'A-2', 'A-3'], developer: true } };
  const look = { ...project, address: 'Beside the water tank', about: 'Plots with road and water.', amenities: [], files: [], units: { total: 3, free: 3, from: 1600000, types: [] }, plots: [], progress: null, plan: [] };
  const paper = { id: ID, number: 'AG-00061', kind: 'PROJECT', state: 'ACTIVE', mine: false, turn: null, other: COMPANY.name, me: 'Bharat Properties', property: about, terms, at: longAgo, answerBy: null, validUntil: soon, no: 1, agreedNo: 1, versions: [{ no: 1, mine: false, at: longAgo, terms }], acts: [act('SENT', false), act('ACCEPTED', true)], acceptedAt: longAgo, endedAt: null, line: words, phone: '+919800000000', open: null, lent: null, listingId: null, customer: null, project: look, projectId: null, offered: false };
  const deal = { id: ID, unit: 'A-1', price: 1600000, feeKind: 'PERCENT', fee: 2, amount: 32000, soldAt: longAgo, undoneAt: null, paidAt: null, gotAt: null };
  const broker = 'Bharat Properties and Land Consultants';
  const PLOT = { id: '01992000-0000-7000-8000-000000000104', ...NAMED('Plot', 'प्लॉट', 'પ્લોટ'), form: 'LAND' };
  const land = { ...PROPERTY, status: 'LIVE', typeId: PLOT.id, type: NAMED('Plot', 'प्लॉट', 'પ્લોટ'), form: 'LAND', bhk: null, floor: null, floors: null, lift: null, size: 900, unit: 'SQYD', cover: FILE(1, 'PHOTO').small, files: PROPERTY.files.slice(0, 2), confirmedAt: longAgo };
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/builder/leads/numbers', { counts: { NEW: 0, CONTACTED: 0, CLOSED: 0 }, total: 0, notGiven: 0, waiting: 0 });
  await give('/builder/company', COMPANY);
  await give('/enquiries/numbers', { in: 0, out: 0 });
  await give('/agreements/numbers', { waiting: 1 });
  await give('/agreements/line', words);
  await give(`/builder/projects/${ID}/to-share`, { project, units: Array.from({ length: 24 }, (_, n) => plot(n)) });
  await give('/brokers?*', { items: [broker, 'Girnar Estate'].map((name, i) => ({ pick: `p${i}`, name, city: 'Junagadh', office: null, years: i ? null : 14, photo: null, sold: 0, areas: [], verified: i === 0, since: longAgo, asked: i === 1 })), more: false, area: null, seed: 3, total: 14 });
  await give(`/agreements/${ID}`, paper);
  await give(`/agreements/${ID}/units?*`, { items: [plot(0), plot(1), plot(2)], total: 3, nextCursor: null });
  await give(`/agreements/${ID}/customers?*`, { items: [{ id: ID, customer: { id: ID, name: 'Meera Joshi' }, at: longAgo, givenAt: null, now: null }], total: 1, nextCursor: null });
  await give(`/agreements/${ID}/deals?*`, { items: [deal], total: 1, nextCursor: null });
  await give('/builder/brokers?*', { items: [{ id: ID, name: broker, active: true, projects: 1, registered: 4, given: 3, deals: 1, amount: 32000, open: 32000 }], total: 1, sums: { brokers: 1, given: 3, deals: 1, open: 32000 } });
  await give('/builder/deals?*', { items: [{ ...deal, broker, project: { id: ID, name: project.name }, agreementId: ID }], total: 1, nextCursor: null });
  await give('/my-listings/summary', { ...SUMMARY, most: null, counts: { ...NO_LISTINGS.counts, LIVE: 1 }, used: 1 });
  await give('/my-listings?*', { items: [land], total: 1, page: 1, pageSize: 20, nextCursor: null });
  await give(`/my-listings/${ID}`, land);
  await give(`/my-listings/${ID}/broker`, { agreement: null });
  await drawMap(page);
  const main = page.getByRole('main');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    const shot = async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${lang}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}-${lang}-${theme}.png`), fullPage: true });
    };
    await give('/auth/session', { member: DEVELOPER });
    await page.goto(`/app/projects/${ID}/brokers`);
    await main.getByRole('radio').nth(1).click();
    await main.getByRole('button', { name: 'A-2', exact: true }).click();
    await shot('dev-plots');
    await main.getByRole('button').last().click();
    await expect(main.getByText('Girnar Estate')).toBeVisible();
    await shot('dev-choose');
    await page.goto('/app/brokers');
    await expect(main.getByText(broker).first()).toBeVisible();
    await shot('dev-brokers');
    await main.getByRole('group').first().getByRole('button').nth(1).click();
    await expect(main.getByText(/A-1/).first()).toBeVisible();
    await shot('dev-commission');
    await page.goto('/app/with-broker');
    await expect(main.locator('a[href*="/app/with-broker/"]').first()).toBeVisible();
    await shot('dev-land');
    await page.goto(`/app/listings/${ID}`);
    await expect(main.locator(`a[href="/app/with-broker/${ID}"]`)).toBeVisible();
    await shot('dev-land-one');
    await give('/auth/session', { member: { ...DEVELOPER, role: 'BROKER' } });
    await page.goto(`/app/agreements/${ID}`);
    await expect(main.getByText('Meera Joshi')).toBeVisible();
    await shot('dev-paper');
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

test('Banner, side menu, small arrow, 12-hour time: routes 401; the ad on top of Home; the page of Super Admin in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  test.setTimeout(120_000);
  const w = watch(page, baseURL ?? '');
  expect((await request.get(`${baseURL}/api/v1/admin/banners`)).status()).toBe(401);
  const { ads } = (await (await request.get(`${baseURL}/api/v1/site/home`)).json()) as { ads: { title: string }[] };
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll('[role=dialog]')].every((d) => d.scrollWidth <= d.clientWidth));
  const looks = [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const;
  const look = async ([lang, theme]: (typeof looks)[number]) => page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
  for (const one of looks) {
    await look(one);
    await page.goto('/');
    const slides = page.locator('main [data-active]');
    // Only what Super Admin put in, and always our own as the last one.
    await expect(slides).toHaveCount(ads.length + 1);
    await expect(slides.last().locator('a')).toHaveAttribute('href', '/about#contact');
    expect((await slides.first().boundingBox())!.y).toBeLessThan((await page.locator('main form, main select').first().boundingBox())!.y);
    expect(await fits(), `home ${one[0]}`).toBe(true);
    await page.screenshot({ path: info.outputPath(`ad-${info.project.name}-${one.join('-')}.png`) });
  }
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id: ID, email: 'admin@example.com', fullName: 'Ramesh Patel', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: [] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/admin/todo/numbers', DASHBOARD.todo.counts);
  const ad = (n: number, more: object) => ({ id: ID.replace(/0$/, String(n)), kind: 'BUILDER', title: 'Two and three room flats near the Girnar ropeway road', line: 'Ready in 2027, with garden and parking', by: 'Shanti Homes and Developers', place: 'Junagadh', price: 'from ₹32 lakh', link: '/projects', photo: FILE(1, 'PHOTO').small, shown: true, ...more });
  await give('/admin/banners', { items: [ad(1, {}), ad(2, { kind: 'OWNER', link: 'https://example.com/a/long/address/of/one/page', shown: false }), ad(3, { photo: null, shown: false })] });
  for (const one of looks) {
    await look(one);
    await page.goto('/app/banner');
    const lines = page.getByRole('main').getByRole(isPhone(page) ? 'listitem' : 'row').filter({ hasText: 'Girnar ropeway' });
    await expect(lines).toHaveCount(3);
    expect(await fits(), `list ${one[0]}`).toBe(true);
    await page.screenshot({ path: info.outputPath(`banner-${info.project.name}-${one.join('-')}.png`) });
    if (isPhone(page)) {
      await lines.first().getByRole('button').first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      expect(await fits(), `card ${one[0]}`).toBe(true);
      await page.screenshot({ path: info.outputPath(`banner-card-${info.project.name}-${one.join('-')}.png`) });
    }
  }
  // English again: the form, the menu in his order, the arrow of 36px.
  await look(looks[0]);
  await page.goto('/app/banner');
  await page.getByRole('button', { name: 'Add banner' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Save' })).toBeDisabled();
  await page.getByLabel('Link of the button').fill('http://example.com');
  await page.getByLabel('Title', { exact: true }).fill('New flats');
  await expect(page.getByText('Start with / or https://')).toBeVisible();
  expect(await fits()).toBe(true);
  // No word of a button lies over the next one (01/01/2027: six kinds in a row were too many for a phone).
  expect(await page.getByRole('dialog').evaluate((d) => [...d.querySelectorAll('[role=group] button')].filter((b) => b.scrollWidth > b.clientWidth).map((b) => b.textContent))).toEqual([]);
  await page.goto('/app/banner');
  expect(await page.getByRole('button', { name: 'Go back', exact: true }).first().evaluate((b) => [b.getBoundingClientRect().width, b.getBoundingClientRect().height])).toEqual([36, 36]);
  if (isPhone(page)) await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Menu', exact: true }).getByRole('link')).toHaveText([/^Home/, /^Approvals/, /^Members/, /^Listings/, /^Check properties/, /^Projects/, /^Tickets/, /^Complaints/, /^Members to call/, /^Reviews/, /^Agreements/, /^Payments/, /^Banner/, /^Featured/, /^Events/, /^Aangan’s property/, /^Switch panel/, /^Reports/, /^Settings/]);
  await page.screenshot({ path: info.outputPath(`menu-${info.project.name}.png`) });
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 8.2: services with rates and old work of a vendor, looked at with a made-up vendor.
test('Services, rates and old work of a vendor: routes 401; the pages and their cards in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  for (const path of ['vendor/services', 'vendor/work']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['vendor/services', `vendor/services/${ID}`, `vendor/services/${ID}/photo`, `vendor/services/${ID}/photo/remove`, `vendor/services/${ID}/remove`, `vendor/services/${ID}/restore`, 'vendor/work/files?kind=PHOTO', 'vendor/work/files/order', `vendor/work/files/${ID}/remove`, `vendor/work/files/${ID}/restore`]) expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  // Every shop that is there: only what everybody may see.
  const { items } = (await (await request.get(`${baseURL}/api/v1/site/vendors`)).json()) as { items: { id: string }[] };
  for (const { id } of items.slice(0, 3)) {
    const shop = (await (await request.get(`${baseURL}/api/v1/site/vendors/${id}`)).json()) as { services: object[]; files: object[] };
    for (const s of shop.services) expect(Object.keys(s).sort()).toEqual(['about', 'id', 'name', 'photo', 'picture', 'rate', 'unit']);
    expect(Array.isArray(shop.files)).toBe(true);
  }
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/auth/session', { member: { id: ID, email: 'kala@example.com', fullName: 'Kalaben Rathod', role: 'VENDOR', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  await give('/vendor/shop', { ...NO_SHOP, publicId: ID, name: 'Shree Kala Interiors' });
  const about = 'With all material, fitting and cleaning at the end; three colours to choose from, ready in about four weeks.';
  await give('/vendor/services?*', { items: ['JOB', 'SQFT', null].map((unit, i) => ({ id: ID.replace(/0$/, String(i)), name: ['Modular kitchen with stone top and tall unit', 'Wall paint', 'Wardrobe'][i], about: i ? null : about, rate: unit ? 9_999_999 : null, unit, photo: null, picture: null })), total: 3 });
  const main = page.getByRole('main');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    const shot = async (what: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), what).toBe(true);
      await page.screenshot({ path: info.outputPath(`${what}-${info.project.name}-${lang}-${theme}.png`), fullPage: true });
    };
    await page.goto('/app/services');
    await expect(main.getByText('Wall paint')).toBeVisible();
    await shot('services');
    await page.goto('/app/services?add=1');
    await expect(page.getByRole('dialog')).toBeVisible();
    await shot('service-card');
    await page.goto('/app/old-work');
    await expect(main.getByText('0 / 30')).toBeVisible();
    await shot('old-work');
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 8.3: a customer asks a shop; looked at with a made-up customer and vendor.
test('Enquiries of a vendor: routes 401; the shop for a customer, the question, the enquiries of the vendor in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  expect((await request.get(`${baseURL}/api/v1/enquiries/of-shop/${ID}`)).status()).toBe(401);
  expect((await request.post(`${baseURL}/api/v1/enquiries`, { data: { shopId: ID }, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status()).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const as = (role: string) => give('/auth/session', { member: { id: ID, email: 'kala@example.com', fullName: 'Kalaben Rathod', role, status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/customer/start', CUSTOMER);
  await drawMap(page);
  const categories = [NAMED('Interior designer', 'इंटीरियर डिज़ाइनर', 'ઇન્ટીરિયર ડિઝાઇનર'), NAMED('Furniture', 'फर्नीचर', 'ફર્નિચર')];
  const shop = { id: ID, name: 'Shree Kala Interiors and Modular Kitchens', city: 'Junagadh', photo: null, picture: null, categories, areas: [], address: '12, Station Road', opensAt: 570, closesAt: 1290, closedDays: [0], pin: { lat: 21.52, lng: 70.46 }, services: [], files: [], verified: false, rating: null, reviews: NO_STARS };
  await give(`/site/vendors/${ID}`, shop);
  await give(`/enquiries/of-shop/${ID}`, { id: null });
  const words = 'Kitchen and two wardrobes for a new 3 BHK flat near the bus stand. What would it cost, and when can you come to see it?';
  const one = { id: ID, side: 'in', at: longAgo, name: 'Venkataramanan Krishnamoorthy', property: null, project: null, contact: null, toShop: true, shop, words, visit: null, status: 'NEW', fresh: false, broker: false, phone: '+919800000000', note: null, autoReply: null, rating: null };
  await give('/enquiries?*', { items: [one, { ...one, id: ID.replace(/0$/, '1'), name: 'Meera Joshi', words: null, status: 'CONTACTED' }], total: 2 });
  await give('/enquiries/numbers', { in: 1, out: 0 });
  await give('/enquiries/auto-reply', { text: null });
  await give(`/enquiries/${ID}`, one);
  const main = page.getByRole('main');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    const shot = async (what: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), what).toBe(true);
      await page.screenshot({ path: info.outputPath(`${what}-${info.project.name}-${lang}-${theme}.png`), fullPage: true });
    };
    await as('CUSTOMER');
    await page.goto(`/app/find/vendors/${ID}`);
    await expect(main.locator('a[href*="21.52,70.46"]')).toBeVisible();
    await shot('found-shop');
    await main.locator(OPENS).first().click();
    await expect(page.getByRole('dialog').locator('textarea')).toBeVisible();
    await shot('ask-shop');
    await as('VENDOR');
    await page.goto('/app/enquiries');
    const lines = main.locator('a[href^="/app/enquiries/"]');
    await expect(lines.first()).toBeVisible();
    await shot('vendor-enquiries');
    await lines.first().click();
    await page.waitForURL(`**/app/enquiries/${ID}`);
    await expect(main.getByText(words)).toBeVisible();
    await expect(main.locator('a[href^="https://wa.me/919800000000"]')).toBeVisible();
    await shot('vendor-enquiry');
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 8.9: a broker, a builder and a developer ask a shop too; looked at with made-up members.
test('Shops asked by a broker, a builder and a developer: the shop, the way to it, the list and one of them in 3 languages, Light and Dark; no console error', async ({ page, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const as = (role: string) => give('/auth/session', { member: { id: ID, email: 'kala@example.com', fullName: 'Kalaben Rathod', role, status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await drawMap(page);
  const categories = [NAMED('Interior designer', 'इंटीरियर डिज़ाइनर', 'ઇન્ટીરિયર ડિઝાઇનર'), NAMED('Furniture', 'फर्नीचर', 'ફર્નિચર')];
  const name = 'Shree Kala Interiors and Modular Kitchens';
  const shop = { id: ID, name, city: 'Junagadh', photo: null, picture: null, categories, areas: [], address: '12, Station Road', opensAt: 570, closesAt: 1290, closedDays: [0], pin: { lat: 21.52, lng: 70.46 }, services: [], files: [], verified: false, rating: null, reviews: NO_STARS };
  await give(`/site/vendors/${ID}`, shop);
  await give(`/enquiries/of-shop/${ID}`, { id: null });
  const words = 'Kitchen for the sample flat of my new project, about 90 sq ft. When can you come to see it?';
  const one = { id: ID, side: 'out', at: longAgo, name, property: null, project: null, contact: null, toShop: true, shop, words, visit: null, status: null, fresh: false, broker: false, phone: '+919800000000', note: null, autoReply: null, rating: null };
  await give('/enquiries?*', { items: [one, { ...one, id: ID.replace(/0$/, '1'), name: null, shop: null, words: null }], total: 2 });
  await give('/enquiries/numbers', { in: 0, out: 0, papers: 0, partners: 0, shops: 2 });
  await give('/enquiries/auto-reply', { text: null });
  await give(`/enquiries/${ID}`, one);
  await give('/builder/leads/numbers', { total: 0, waiting: 0, notGiven: 0, counts: { NEW: 0, CONTACTED: 0, CLOSED: 0 }, others: { INVEST: 0, LAND: 0, SALE: 0, ASKED: 0, PAPERS: 0 } });
  await give('/builder/leads?*', { items: [], total: 0 });
  const main = page.getByRole('main');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    const shot = async (what: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), what).toBe(true);
      await page.screenshot({ path: info.outputPath(`${what}-${info.project.name}-${lang}-${theme}.png`), fullPage: true });
    };
    for (const role of ['BROKER', 'BUILDER', 'DEVELOPER']) {
      await as(role);
      await page.goto(`/app/find/vendors/${ID}`);
      await main.locator(OPENS).first().click();
      await expect(page.getByRole('dialog').locator('textarea')).toBeVisible();
      await page.goto(role === 'DEVELOPER' ? '/app/enquiries?of=asked' : '/app/enquiries');
      if (role !== 'DEVELOPER') {
        await expect(main.locator('a[href="/app/enquiries/asked"]')).toContainText('(2)');
        await shot(`${role}-enquiries`);
        await main.locator('a[href="/app/enquiries/asked"]').click();
        await page.waitForURL('**/app/enquiries/asked');
      }
      const line = main.locator(`a[href="/app/enquiries/${role === 'DEVELOPER' ? 'land' : 'asked'}/${ID}"]`).first();
      await expect(line).toBeVisible();
      await shot(`${role}-shops`);
      await line.click();
      await expect(main.getByText(words)).toBeVisible();
      await expect(main.locator('a[href^="https://wa.me/919800000000"]')).toBeVisible();
      await shot(`${role}-shop`);
    }
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 8.4: stars of a shop and its "Verified" badge; looked at with a made-up vendor, customer and Super Admin.
test('Stars and badge of a vendor: routes 401; the shop, his Ratings, My shop, the stars of a customer and Shops to check in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  for (const path of ['vendor/shop/stars', 'admin/shops']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['vendor/shop/badge', 'vendor/shop/badge/take-back', `admin/shops/${ID}/approve`, `admin/shops/${ID}/refuse`, `admin/shops/${ID}/remove`, `admin/shops/${ID}/again`]) expect((await request.post(`${baseURL}/api/v1/${path}`, { data: {}, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/my-plan', NO_PLAN);
  const as = (role: string) => give('/auth/session', { member: { id: ID, email: 'kala@example.com', fullName: 'Kalaben Rathod', role, status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/customer/start', CUSTOMER);
  const reviews = { n: 1284, stars: 4.6, spread: [21, 34, 60, 301, 868], points: [['GOOD_WORK', 902], ['ON_TIME', 640], ['FAIR_PRICE', 512], ['POLITE', 498], ['LATE', 31], ['PRICE_UP', 12]].map(([point, n]) => ({ point, n })) };
  await give('/vendor/shop/stars', reviews);
  const categories = [NAMED('Interior designer', 'इंटीरियर डिज़ाइनर', 'ઇન્ટીરિયર ડિઝાઇનર'), NAMED('Furniture', 'फर्नीचर', 'ફર્નિચર')];
  const name = 'Shree Kala Interiors and Modular Kitchens';
  const shop = { id: ID, name, city: 'Junagadh', photo: null, picture: null, categories, areas: [], address: '12, Station Road', opensAt: 570, closesAt: 1290, closedDays: [0], pin: null, services: [], files: [], verified: true, rating: { stars: 4.6, n: 1284 }, reviews };
  await give(`/site/vendors/${ID}`, shop);
  await give(`/enquiries/of-shop/${ID}`, { id: ID });
  await give(`/enquiries/${ID}`, { id: ID, side: 'out', at: longAgo, name, property: null, project: null, contact: null, toShop: true, shop, words: null, visit: null, status: null, fresh: false, broker: false, phone: '+919800000000', note: null, autoReply: null, rating: { stars: 5, points: ['GOOD_WORK'] } });
  await give('/vendor/shop', { ...NO_SHOP, publicId: ID, name, address: '12, Station Road', badge: { verified: null, waiting: null, refused: { number: name, reason: 'Nobody was there at this address. Please write it exactly.' } } });
  const main = page.getByRole('main');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    const shot = async (what: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), what).toBe(true);
      await page.screenshot({ path: info.outputPath(`${what}-${info.project.name}-${lang}-${theme}.png`), fullPage: true });
    };
    await as('CUSTOMER');
    await page.goto(`/app/find/vendors/${ID}`);
    await expect(main.locator('article').getByText('Verified', { exact: true })).toBeVisible();
    await expect(main.getByText('902')).toBeVisible();
    await shot('shop-stars');
    await page.goto(`/app/enquiries/${ID}`);
    await expect(main.locator('button[aria-pressed="true"]').first()).toBeVisible();
    await shot('rate-shop');
    await as('VENDOR');
    await page.goto('/app/ratings');
    await expect(main.getByText('4.6')).toBeVisible();
    await shot('ratings');
    // Phase 8.7: plan and bills of a vendor.
    await page.goto('/app/plan');
    // With a plan "Featured" is open (Phase 11.9).
    await expect(main.locator('li:not([data-part]) svg').first()).toBeVisible();
    await expect(main.locator('li[data-part]')).toHaveCount(0);
    await shot('plan');
    await page.goto('/app/shop');
    await expect(main.locator('button[data-main]')).toBeVisible();
    await shot('badge');
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 8.6: services near a property and the Home Setup Package; the real answers without a login, then the pages with made-up shops.
test('Services near a property, Home Setup Package: open routes; the page of a property, choosing, asking and the numbers in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  expect((await request.post(`${baseURL}/api/v1/enquiries/home-setup`, { data: { shopIds: [ID] }, headers: { 'Idempotency-Key': crypto.randomUUID() } })).status()).toBe(401);
  expect((await request.get(`${baseURL}/api/v1/site/properties/${ID}/services`)).status()).toBe(404);
  const live = await request.get(`${baseURL}/api/v1/site/home-setup`);
  expect(live.status()).toBe(200);
  expect(((await live.json()) as { steps: { kind: string }[] }).steps.map((s) => s.kind)).toEqual(['INTERIOR', 'FURNITURE', 'ELECTRIC', 'PAINT']);
  expect(await live.text()).not.toMatch(/\+91|@/);
  const { items } = (await (await request.get(`${baseURL}/api/v1/site/properties?purpose=SELL`)).json()) as { items: { id: string }[] };
  if (items[0]) expect((await request.get(`${baseURL}/api/v1/site/properties/${items[0].id}/services`)).status()).toBe(200);

  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/auth/session', { member: { id: ID, email: 'kala@example.com', fullName: 'Kiran Joshi', role: 'CUSTOMER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/customer/start', CUSTOMER);
  const city = { ...NAMED('Junagadh', 'जूनागढ़', 'જૂનાગઢ'), id: ID };
  const card = (n: number, name: string, kind: ReturnType<typeof NAMED>) => ({ id: ID.replace(/0$/, String(n)), name, city: 'Junagadh', photo: null, categories: [kind], areas: [], verified: n === 1, rating: n < 3 ? { stars: 4.6, n: 12 } : null });
  const works = [NAMED('Interior designer', 'इंटीरियर डिज़ाइनर', 'ઇન્ટીરિયર ડિઝાઇનર'), NAMED('Furniture', 'फर्नीचर', 'ફર્નિચર'), NAMED('Electric shop', 'बिजली की दुकान', 'ઇલેક્ટ્રિક દુકાન')] as const;
  const shops = [1, 2, 3, 4, 5].map((n) => card(n, n === 1 ? 'Shree Kala Interiors and Modular Kitchens' : `Girnar Home ${n}`, works[n % 3] ?? works[0]));
  await give('/site/home-setup*', { city, steps: [{ kind: 'INTERIOR', shops }, { kind: 'FURNITURE', shops: shops.slice(1, 3) }, { kind: 'ELECTRIC', shops: [] }, { kind: 'PAINT', shops: shops.slice(3) }] });
  await give('/site/places*', [city]);
  const asked = (n: number) => ({ id: ID.replace(/0$/, String(n)), side: 'out', at: longAgo, name: shops[n]?.name, property: null, project: null, contact: null, toShop: true, shop: { ...shops[n], city: 'Junagadh' }, words: null, visit: null, status: null, fresh: false, broker: false, phone: '+919800000000', note: null, autoReply: null, rating: null });
  await give('/enquiries/home-setup', [asked(0), asked(1)]);
  const main = page.getByRole('main');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    const shot = async (what: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), what).toBe(true);
      await page.screenshot({ path: info.outputPath(`${what}-${info.project.name}-${lang}-${theme}.png`), fullPage: true });
    };
    await page.goto('/app/home-setup');
    const steps = main.locator('button[aria-pressed]');
    await expect(steps).toHaveCount(3 + 2 + 2);
    await steps.nth(0).click();
    await steps.nth(3).click();
    await expect(main.locator('button[aria-pressed="true"]')).toHaveCount(2);
    // What he chose is still there after a reload.
    await page.reload();
    await expect(main.locator('button[aria-pressed="true"]')).toHaveCount(2);
    await shot('home-setup');
    await main.locator(OPENS).click();
    await expect(page.getByRole('dialog').locator('textarea')).toBeVisible();
    await page.keyboard.press('Escape');
    await steps.nth(0).click();
    await steps.nth(3).click();
    await expect(main.locator(OPENS)).toBeDisabled();
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 8.8: the dashboard of a vendor, a new shop and one with the longest values.
test('Vendor dashboard: route 401; Home of a new shop and of a busy one in 3 languages, Light and Dark; no console error', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  expect((await request.get(`${baseURL}/api/v1/vendor/dashboard`)).status()).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/auth/session', { member: { id: ID, email: 'kala@example.com', fullName: 'Kalaben Rathod', role: 'VENDOR', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 } });
  const name = 'Shree Kala Interiors, Furniture and Modular Kitchens';
  await give('/vendor/shop', { ...NO_SHOP, publicId: ID, name });
  const words = 'Modular kitchen for a flat near the bus stand, about 10 by 12 feet, and two wardrobes with a loft';
  const asked = (n: number, status: string, fresh: boolean) => ({ id: ID.replace(/0$/, String(n)), side: 'in', at: longAgo, name: n === 2 ? null : 'Kiranbhai Jayantilal Vaghela', property: null, project: null, contact: null, toShop: true, shop: null, words: n === 1 ? null : words, visit: null, status, fresh, broker: false });
  const work = (n: number) => ({ id: ID.replace(/0$/, String(n)), number: `AG-${n}`, kind: 'WORK', offered: false, state: 'ACTIVE', mine: false, turn: null, other: 'Shanti Developers and Land Owners Private Limited', property: { purpose: 'SELL', type: null, bhk: null, city: null, area: null, areaText: 'Zanzarda Road', price: null, project: { name: 'Shanti Heights Phase 2, Towers A to F', kinds: ['FLAT'], units: null }, cover: null }, terms: null, at: longAgo, answerBy: null, validUntil: '2027-03-25T10:00:00Z' });
  const busy = {
    months: LAST_MONTHS.map((month, i) => ({ month, n: [0, 12, 148, 96, 1204, 987][i] })),
    latest: [asked(0, 'NEW', true), asked(1, 'CONTACTED', false), asked(2, 'CLOSED', false), asked(3, 'NEW', false), asked(4, 'NEW', false)],
    works: { items: [1, 2, 3].map(work), total: 14 }, stars: { n: 1284, stars: 4.6 },
    shop: { services: 100, photos: 60, videos: 12, badge: { verified: null, waiting: name, refused: null } },
  };
  const main = page.getByRole('main');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    const shot = async (what: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), what).toBe(true);
      await page.screenshot({ path: info.outputPath(`${what}-${info.project.name}-${lang}-${theme}.png`), fullPage: true });
    };
    await give('/vendor/dashboard', VENDOR_BOARD);
    await give('/enquiries/numbers', { in: 0, out: 0 });
    await page.goto('/app');
    await expect(main.locator('a[href="/app/ratings"]').first()).toBeVisible();
    await expect(main.locator('a[href^="/app/enquiries/"]')).toHaveCount(0);
    await shot('vendor-new');
    await give('/vendor/dashboard', busy);
    await give('/enquiries/numbers', { in: 1204, out: 0 });
    await page.goto('/app');
    await expect(main.locator('a[href^="/app/enquiries/"]')).toHaveCount(5);
    await expect(main.locator('a[href^="/app/agreements/"]')).toHaveCount(3);
    await shot('vendor-busy');
  }
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 9.1: the staff panel: each role its own menu, only the pages of its rights; numbers short until "Show number".
test('Staff panel: routes 401; every role its own menu and Home; a page without the right stays closed; "Show number"; no console error', async ({ page, request, baseURL }, info) => {
  const w = watch(page, baseURL ?? '');
  for (const path of [`admin/phone-changes/${ID}/number`, `admin/shops/${ID}/number`]) expect((await request.post(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const at = new Date().toISOString();
  const row = { id: ID, fullName: 'Rameshchandra Bhagvanjibhai Chudasama', role: 'VENDOR', status: 'ACTIVE', city: 'Surendranagar', askedAt: at, otherAccount: false, approved: null, outcome: null, decidedAt: null, decidedBy: null, reason: null };
  const login = (rights: string[]) => give('/auth/session', { member: { id: ID, email: 'meena@example.com', fullName: 'Meena Joshi', role: 'STAFF', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/admin/phone-changes?*', { items: [{ ...row, oldPhone: '+91 98••••5678', newPhone: '+91 91••••4321' }], total: 1, nextCursor: null });
  await give('/admin/phone-changes/*/number', { oldPhone: '+91 98123 45678', newPhone: '+91 91234 54321' });
  await give('/admin/shops?*', { items: [{ ...row, number: 'Shree Kala Interiors, 204, Station Road', canGiveAgain: false, shop: { id: ID, phone: '+91 98••••5678', categories: [{ en: 'Interior designer', hi: 'इंटीरियर डिज़ाइनर', gu: 'ઇન્ટીરિયર ડિઝાઇનર' }] } }], total: 1, nextCursor: null });
  const main = page.getByRole('main');
  await login([]);
  await page.goto('/app');
  await expect(main.getByText('No work here yet')).toBeVisible();
  await page.goto('/app/settings/phones');
  await expect(main.getByText('Kiran', { exact: false })).toHaveCount(0);
  await expect(page).toHaveURL(/\/app$/);
  await login(['members.phone', 'verify.rera', 'verify.vendor']);
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    await page.goto('/app');
    await expect(main.locator('a[href^="/app/settings/"]')).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), lang).toBeLessThanOrEqual(0);
  }
  await page.context().clearCookies();
  await page.goto('/app');
  await main.getByRole('link', { name: /^Number changes/ }).click();
  if (isPhone(page)) await page.getByRole('button', { name: /^View: / }).click();
  await page.getByRole('button', { name: /^Show number/ }).click();
  await expect(page.getByText('+91 91234 54321').filter({ visible: true }).first()).toBeVisible();
  await page.goto('/app/settings/shops');
  await expect(main.getByText('Shree Kala', { exact: false }).first()).toBeVisible();
  if (info.project.name !== 'desktop') await expect(page.getByRole('navigation', { name: 'Bottom menu' }).getByRole('link')).toHaveCount(4);
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

test('Help: routes 401; on every screen, report with ticket number, my tickets, one ticket; 3 languages, light and dark; no console error', async ({ page, request, baseURL }) => {
  test.setTimeout(90_000);
  const w = watch(page, baseURL ?? '');
  for (const path of ['help-articles?lang=en', 'my-tickets', 'my-tickets/numbers', `my-tickets/${ID}`]) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['my-tickets', `my-tickets/${ID}/reply`, `my-tickets/${ID}/rate`]) expect((await request.post(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  await give('/my-plan', NO_PLAN);
  const at = new Date().toISOString();
  const ticket = { id: ID, number: 1042, category: 'LISTING', status: 'SOLVED', unread: true, stars: null, at, lastAt: at };
  await give('/auth/session', { member: { id: ID, email: 'ramesh@example.com', fullName: 'Rameshchandra Bhagvanjibhai Chudasama', role: 'CUSTOMER', status: 'ACTIVE', sessionKind: 'member', demo: null, rowsPerPage: 20 } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/my-tickets/numbers', { unread: 1 });
  await give(`/my-tickets/${ID}`, { ...ticket, unread: false, answerBy: null, pictures: true, list: [{ id: ID, mine: true, words: 'The photos do not come up' }, { id: ID.replace(/0$/, '2'), mine: false, words: 'Please look again, we have put it right.' }].map((m) => ({ event: null, detail: null, at, files: [], ...m })) });
  await page.route(/\/api\/v1\/my-tickets(\?.*)?$/, (r) => r.fulfill({ json: r.request().method() === 'POST' ? { id: ID, number: 1043, messageId: ID, answerBy: at } : { items: [{ ...ticket, words: 'The photos of my property do not come up on my phone since yesterday evening' }], total: 1, nextCursor: null } }));
  const main = page.getByRole('main');
  for (const [lang, theme, help] of [['en', 'light', 'Help'], ['hi', 'dark', 'मदद'], ['gu', 'light', 'મદદ']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    for (const path of ['/app/help', '/app/my-tickets', `/app/my-tickets/${ID}`, '/app/plan']) {
      await page.goto(path);
      await expect(main).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${lang} ${path}`).toBeLessThanOrEqual(0);
    }
    await page.getByRole('button', { name: new RegExp(`^${help}`) }).filter({ visible: true }).click();
    await expect(page.getByRole('dialog', { name: help })).toBeVisible();
    await page.keyboard.press('Escape');
  }
  await page.context().clearCookies();
  await page.goto('/app/plan');
  await page.getByRole('button', { name: /^Help/ }).filter({ visible: true }).click();
  await page.getByRole('button', { name: /^Report a problem/ }).click();
  await page.getByLabel('What happened?').fill('My plan is not right');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ticket 1043' })).toBeVisible();
  await page.goto('/app/my-tickets');
  await expect(main.getByText('Ticket 1042').filter({ visible: true }).first()).toBeVisible();
  await page.goto(`/app/my-tickets/${ID}`);
  await expect(main.getByRole('button', { name: /star/i })).toHaveCount(5);
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 9.9: a complaint and what is done, a ticket that becomes one, whom to call, and "A person" in "Report a problem".
test('Complaints and members to call: routes 401; decide, send on, say who, make one, call; 3 languages, light and dark; no console error', async ({ page, request, baseURL }) => {
  test.setTimeout(120_000);
  const w = watch(page, baseURL ?? '');
  for (const path of ['complaints', ...['about', 'send-on', 'decide'].map((what) => `complaints/${ID}/${what}`)]) expect((await request.post(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['complaints', 'complaints/numbers', `complaints/${ID}`, 'follow-up', 'follow-up/numbers', 'my-tickets/people']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const at = new Date().toISOString();
  const other = ID.replace(/.$/, '2');
  const ended = ID.replace(/.$/, '3');
  const name = 'Rameshchandra Bhagvanjibhai Chudasama';
  const about = { id: ID, name, role: 'BROKER', city: 'Junagadh' };
  const from = { id: other, name: 'Kiran Patel', role: 'CUSTOMER', city: null };
  const said = 'He writes to me ten times a day, also at night.';
  const line = { id: ID, kind: 'SPAM', reason: null, from, count: 2, about, listing: null, words: said, sentOn: false, outcome: null, at, doneAt: null };
  const star = { id: ID, stars: 1, points: ['LATE'], at, since: at, given: 3, low: 1, name: null, out: false };
  const full = { ...line, said: [{ id: ID, from, reason: null, words: said, at }], ticket: { id: ID, number: 1001 }, sentOnWords: null, before: [{ id: ended, kind: 'SPAM', outcome: 'WARNED', at }], beforeCount: 1, beforeBad: 1, ratings: [star], ends: ['WARNED', 'SUSPENDED', 'DONE', 'NOTHING'], days: null, doneBy: null, doneWords: null };
  const page1 = (...items: object[]) => ({ items, total: items.length });
  const person = { id: ID, fullName: name, email: 'ra••••@example.com', role: 'BROKER', status: 'DEMO', rejected: false, city: 'Junagadh', createdAt: at, demoDaysLeft: 2, suspendedUntil: null, emailVerified: true, phoneVerified: true, flags: [], phone: '+91 98••••5678', business: 'Chudasama Bhagvanjibhai and Sons Real Estate', demoEndsAt: at, last: { kind: 'CALL', result: 'LATER', at, againOn: at }, steps: { profile: true, first: false, rera: false } };
  const member = (more: object) => give('/auth/session', { member: { id: ID, email: 'meena@example.com', fullName: 'Meena Joshi', role: 'STAFF', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: ['complaints.work', 'outreach.work', 'members.view', 'members.suspend'], ...more } });
  await member({});
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/complaints/numbers', { open: 2, sent: 0 });
  await give('/complaints?*', page1(line, { ...line, id: other, kind: 'BEHAVIOUR', about: null, count: 1 }));
  await give(`/complaints/${ID}`, full);
  await give(`/complaints/${other}`, { ...full, id: other, kind: 'BEHAVIOUR', about: null, before: [], ratings: [] });
  await give(`/complaints/${ended}`, { ...full, id: ended, outcome: 'SUSPENDED', days: 3, doneAt: at, doneBy: 'Meena Joshi', doneWords: 'He wrote to four customers every day.' });
  await give('/follow-up/numbers', { TODAY: 1, ENDING: 1, OVER: 0, WAITING: 0, NEW: 1 });
  await give('/follow-up?*', page1(person));
  await give('/tickets/person?*', { member: about });
  const sent: Record<string, unknown> = {};
  const post = (end: string, json?: unknown) =>
    page.route(`**/api/v1${end}`, (r) => {
      if (r.request().method() !== 'POST') return r.fallback();
      sent[end] = [...((sent[end] as unknown[] | undefined) ?? []), r.request().postDataJSON()];
      return json ? r.fulfill({ json }) : r.fulfill({ status: 204 });
    });
  await post(`/complaints/${ID}/decide`);
  await post(`/complaints/${ID}/send-on`);
  await post(`/complaints/${other}/about`);
  await post(`/care/members/${ID}/number`, { phone: '+919876543210' });
  await post(`/care/members/${ID}/talks`);
  const main = page.getByRole('main');
  const card = page.getByRole('dialog');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    for (const path of ['/app/complaints', `/app/complaints/${ID}`, `/app/complaints/${ended}`, '/app/follow-up']) {
      await page.goto(path);
      await expect(main.getByText(/Rameshchandra/).filter({ visible: true }).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${lang} ${path}`).toBeLessThanOrEqual(0);
    }
  }
  await page.context().clearCookies();
  const why = 'He said it on the phone';
  const decide = async (row: RegExp, fill: () => Promise<unknown>, button: string) => {
    await main.getByRole('button', { name: row }).first().click();
    await fill();
    await card.getByRole('textbox', { name: 'Reason' }).fill(why);
    await card.getByRole('button', { name: button, exact: true }).last().click();
    await expect(card).toHaveCount(0);
  };
  const warning = 'Please write only when somebody asked you.';
  await page.goto(`/app/complaints/${ID}`);
  await decide(/^Warn/, () => card.getByRole('textbox', { name: 'What the member reads' }).fill(warning), 'Warn');
  await decide(/^Suspend/, () => card.getByRole('button', { name: '3', exact: true }).click(), 'Suspend');
  await decide(/^Take out/, () => card.getByRole('textbox', { name: /A word to/ }).fill('Thank you for telling us.'), 'Take out');
  await main.getByRole('button', { name: /^Send on/ }).click();
  await card.getByRole('textbox').fill(why);
  await card.getByRole('button', { name: 'Send on', exact: true }).click();
  await expect(card).toHaveCount(0);
  await page.goto(`/app/complaints/${other}`);
  await main.getByRole('button', { name: 'Say who it is' }).click();
  await card.getByRole('textbox').fill('9876543210');
  await card.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(card).toHaveCount(0);
  await page.goto('/app/follow-up');
  await page.getByRole('button', { name: new RegExp(name) }).first().click();
  await card.getByRole('button', { name: 'Show number' }).click();
  await expect(card.getByText('+91 98765 43210')).toBeVisible();
  await card.getByRole('button', { name: 'Add call' }).click();
  await card.getByRole('button', { name: 'We talked' }).click();
  await card.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(card).toHaveCount(0);
  expect(sent).toMatchObject({
    [`/complaints/${ID}/decide`]: [{ outcome: 'WARNED', reason: why, warning }, { outcome: 'SUSPENDED', reason: why, days: 3 }, { outcome: 'RATING_OUT', reason: why, ratingId: ID, answer: 'Thank you for telling us.' }],
    [`/complaints/${ID}/send-on`]: [{ words: why }],
    [`/complaints/${other}/about`]: [{ phone: '9876543210' }],
    [`/care/members/${ID}/talks`]: [{ result: 'TALKED' }],
  });

  // The member: "Report a problem", a person he knows.
  await member({ email: 'kiran@example.com', fullName: 'Kiran Patel', role: 'CUSTOMER', sessionKind: 'member', rights: undefined });
  await give('/my-tickets/people', { people: [about], stars: false });
  await give('/help-articles?*', []);
  await give('/enquiries/numbers', {});
  await give('/my-tickets/numbers', { open: 0, unread: 0 });
  await post('/my-tickets', { id: ID, number: 1002, messageId: ID, answerBy: at });
  await page.goto('/app/help');
  await main.getByRole('button', { name: 'Report a problem' }).click();
  await card.getByRole('button', { name: 'A person' }).click();
  await card.getByRole('button', { name: 'Too many messages' }).click();
  await card.getByRole('combobox', { name: 'Who is it?' }).selectOption(ID);
  await card.getByRole('textbox').fill(said);
  await card.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(card.getByRole('link', { name: 'See my ticket' })).toBeVisible();
  expect(sent['/my-tickets']).toMatchObject([{ category: 'MEMBER', words: said, complaint: { kind: 'SPAM', aboutId: ID } }]);
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 9.11: Home of staff: what waits, his tickets with the timer, the work of the team; the two new kinds on Super Admin's list.
test('Staff Home: routes 401; to do today, my tickets with timer, work of the team; the lines open their pages; an agreement in a dispute; tickets and complaints in the list of Super Admin; no console error', async ({ page, request, baseURL }) => {
  test.setTimeout(90_000);
  const w = watch(page, baseURL ?? '');
  expect((await request.get(`${baseURL}/api/v1/staff/today`)).status()).toBe(401);
  for (const end of ['', `/${ID}/answer`, `/${ID}/open`]) expect((await request.post(`${baseURL}/api/v1/tickets/${ID}/agreements${end}`)).status(), end).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
  const name = 'Rameshchandra Bhagvanjibhai Chudasama';
  const login = (role: string, rights?: string[]) => give('/auth/session', { member: { id: ID, email: 'komal@example.com', fullName: 'Komal Joshi', role, status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights } });
  const kind = (k: string, n: number, late = 0) => ({ kind: k, n, late, oldest: k === 'check' ? null : ago(50) });
  const line = { id: ID, number: 1042, status: 'NEW', category: 'LISTING', priority: 'URGENT', source: 'APP', words: 'The photos do not come up', member: { id: ID, name, role: 'VENDOR', city: 'Surendranagar' }, contact: null, assigned: { id: ID, name: 'Komal Joshi' }, askedAt: ago(50), dueAt: ago(30), late: true };
  const person = (n: number, open: number) => ({ id: ID.replace(/.$/, String(n)), name, role: 'support', open, late: 2, solved: 4 });
  await login('STAFF', ['tickets.work', 'tickets.lead', 'complaints.work', 'verify.rera', 'verify.vendor', 'listings.approve', 'listings.check', 'members.phone', 'outreach.work', 'members.view']);
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/staff/today', {
    todo: [kind('complaint', 7, 3), kind('ticket', 14, 2), kind('listing', 9), kind('rera', 3), kind('shop', 128, 128), kind('phone', 1), kind('call', 4), kind('check', 12), kind('demo', 5)],
    mine: { n: 23, first: [line, { ...line, id: ID.replace(/.$/, '2'), dueAt: ago(-30), late: false }, { ...line, id: ID.replace(/.$/, '3'), dueAt: null, late: false, status: 'WAITING', member: null, contact: 'Bhavna' }] },
    team: { free: 14, people: [person(1, 22), person(2, 9), person(3, 0)] },
  });
  await give('/tickets/numbers', { free: 14, mine: 23, all: 40, sent: 1, urgent: 1, late: 1, seesAll: true });
  await page.route(/\/api\/v1\/tickets\?.*$/, (r) => r.fulfill({ json: { items: [], total: 0, nextCursor: null } }));
  const main = page.getByRole('main');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    await page.goto('/app');
    await expect(main.getByText(name).filter({ visible: true }).first()).toBeVisible();
    await expect(main.locator('a[href="/app/tickets?show=FREE"]')).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), lang).toBeLessThanOrEqual(0);
  }
  await page.context().clearCookies();
  await page.goto('/app');
  await main.getByRole('link', { name: /^New tickets/ }).click();
  await expect(main.getByRole('button', { name: /^To take/ })).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/app');
  await main.getByRole('link', { name: 'My tickets: All 23' }).click();
  await expect(main.getByRole('button', { name: /^Mine/ })).toHaveAttribute('aria-pressed', 'true');
  // An agreement in a dispute (V4-6): Super Admin said yes, staff read it, without what is private.
  const paper = { id: ID, number: 'AG-00012', kind: 'BROKER_BROKER', offered: false, state: 'ACTIVE', mine: true, turn: null, other: name, property: null, terms: null, at: ago(90), answerBy: null, validUntil: ago(-900), no: 1, agreedNo: 1, versions: [{ no: 1, mine: true, at: ago(90), terms: { feeKind: 'PERCENT', fee: 50, days: 90, exclusive: false, words: 'I come along to every visit.' } }], acts: [{ what: 'SENT', no: 1, mine: true, at: ago(90), note: null, termsAt: ago(90), moneyAt: ago(90) }], me: 'Komal Joshi', acceptedAt: ago(80), endedAt: null, line: { en: 'Aangan only keeps the record.', hi: 'आंगन सिर्फ़ रिकॉर्ड रखता है।', gu: 'આંગણ ફક્ત રેકોર્ડ રાખે છે.' }, from: { name, role: 'BROKER', city: 'Junagadh' }, to: { name, role: 'BROKER', city: 'Surendranagar' } };
  await give(`/tickets/${ID}`, { ...line, status: 'OPEN', agreements: [{ id: ID, number: 'AG-00012', allowed: true, agreementId: null }], phone: null, email: null, gone: false, screen: null, listing: null, errorCode: null, device: null, appVersion: null, stars: null, closesAt: null, sentTo: null, at: ago(50), others: 0, otherList: [], list: [], lead: false });
  await give('/tickets/replies', []);
  await give(`/tickets/${ID}/agreements/${ID}/open`, paper);
  await page.goto(`/app/tickets/${ID}`);
  await expect(main.getByRole('button', { name: 'Read an agreement' })).toBeVisible();
  await main.getByRole('link', { name: 'Read the agreement' }).click();
  await expect(main.getByText('What it is about stays private.')).toBeVisible();
  await expect(main.getByText('I come along to every visit.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  // Super Admin: what the team sent on.
  await login('SUPER_ADMIN');
  const row = { memberId: ID, fullName: name, email: 'ramesh@example.com', role: 'VENDOR', city: 'Junagadh', at: ago(30) };
  const counts = { account: 0, listing: 0, project: 0, ticket: 1, complaint: 1, rera: 0, shop: 0, review: 0, locker: 0, payment: 0, ad: 0, phone: 0, demo: 0 };
  await give('/admin/todo/counts', counts);
  await give('/admin/todo?*', { items: [{ ...row, id: ID, kind: 'ticket', memberId: null, email: null, role: null, city: null, fullName: '' }, { ...row, id: ID.replace(/.$/, '2'), kind: 'complaint' }], total: 2, nextCursor: null });
  await page.goto('/app/todo');
  await expect(main.locator(`a[href="/app/tickets/${ID}"]`).first()).toBeVisible();
  await expect(main.locator('a[href^="/app/complaints/"]').first()).toBeVisible();
  // Those of the test accounts, by themselves.
  await give('/tickets/numbers?test=1', { free: 4, mine: 0, all: 9, sent: 2, urgent: 1, late: 1, seesAll: true });
  await give('/complaints/numbers*', { open: 3, sent: 1 });
  await page.route(/\/api\/v1\/complaints\?.*$/, (r) => r.fulfill({ json: { items: [], total: 0, nextCursor: null } }));
  for (const list of ['tickets', 'complaints']) {
    await page.goto(`/app/${list}`);
    const asked = page.waitForRequest((r) => new RegExp(`/api/v1/${list}\\?.*test=1`).test(r.url()));
    await main.getByRole('button', { name: 'Test accounts' }).click();
    await asked;
    await expect(main.getByRole('button', { name: 'Test accounts' })).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), list).toBeLessThanOrEqual(0);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 9.10: the questions of the help, ready replies, "known problem", and the reports of support.
test('Help and notices, reports: routes 401; add, change and hide in 3 languages, tell the members and end it; light and dark; no console error', async ({ page, request, baseURL }) => {
  test.setTimeout(120_000);
  const w = watch(page, baseURL ?? '');
  for (const path of ['articles', `articles/${ID}`, `articles/${ID}/shown`, 'replies', `replies/${ID}`, `replies/${ID}/shown`, 'notices', `notices/${ID}/end`, 'translate']) expect((await request.post(`${baseURL}/api/v1/help-content/${path}`)).status(), path).toBe(401);
  for (const path of ['help-content/articles', 'help-content/replies', 'help-content/notices', 'support-reports?days=7']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const at = new Date().toISOString();
  const name = 'Rameshchandra Bhagvanjibhai Chudasama';
  const three = (en: string) => ({ en, hi: en, gu: en });
  const page1 = (...items: object[]) => ({ items, total: items.length });
  const article = { id: ID, topic: 'ACCOUNT', roles: ['CUSTOMER', 'VENDOR'], question: three('How do I change my phone number?'), answer: three('Open Manage account and press Change number.'), video: 'https://youtu.be/abcdefghijk', shown: true };
  const reply = { id: ID, category: 'LISTING', name: three('More photos'), words: three('Please add three clear photos and send it again.'), shown: false };
  const words = three('Payments by UPI are slow today. We are working on it; nothing is lost.');
  const notice = { id: ID, roles: ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'], words, createdAt: at, endsAt: at, running: true, by: name };
  const work = { solved: 128, answers: 140, minutes: 1630, late: 3, rated: 12, stars: 4.6, decided: 2 };
  const problem = (what: string, of: string) => ({ what, name: of, n: 41, before: 30 });
  const report = (day: string) => ({ all: true, me: { id: ID, name, ...work, open: 9 }, people: [{ id: ID, name, ...work, open: 9 }], problems: [problem('KIND', 'PAYMENT'), problem('PAGE', '/app/agreements/projects'), problem('ERROR', 'LIMIT_PER_DAY_REACHED')], times: [{ day, came: 12, complaints: 1, ...work }] });
  const member = (more: object, notices?: object[]) => give('/auth/session', { member: { id: ID, email: 'komal@example.com', fullName: 'Komal Joshi', role: 'STAFF', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: ['content.help', 'tickets.lead', 'tickets.work'], ...more }, notices });
  await member({});
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/help-content/articles?*', page1(article));
  await give('/help-content/replies?*', page1(reply));
  await give('/help-content/notices?*', page1(notice));
  await give('/support-reports?*', report('2026-12-28'));
  const sent: Record<string, unknown> = {};
  const post = (end: string, json?: unknown) =>
    page.route(`**/api/v1/help-content/${end}`, (r) => {
      sent[end] = r.request().postDataJSON();
      return json ? r.fulfill({ json }) : r.fulfill({ status: 204 });
    });
  await post('articles', { id: ID });
  await post(`replies/${ID}/shown`);
  await post('notices', { id: ID });
  await post(`notices/${ID}/end`);
  await post('translate', { hi: ['सवाल यह है', 'जवाब यह है'], gu: ['સવાલ આ છે', 'જવાબ આ છે'] });
  const main = page.getByRole('main');
  const card = page.getByRole('dialog');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    for (const [path, seen] of [['/app/settings/help', article.question.en], ['/app/settings/help?show=replies', 'More photos'], ['/app/settings/help?show=notice', words.en], ['/app/reports', name]] as const) {
      await page.goto(path);
      await expect(main.getByText(seen).filter({ visible: true }).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${lang} ${path}`).toBeLessThanOrEqual(0);
    }
  }
  await page.context().clearCookies();

  // A question in English; the other two come by themselves and can be corrected.
  await page.goto('/app/settings/help');
  await main.getByRole('button', { name: 'Add question' }).first().click();
  await card.getByRole('textbox', { name: 'Question (English)' }).fill('This is the question');
  await card.getByRole('textbox', { name: 'Answer (English)' }).fill('This is the answer');
  await card.getByRole('button', { name: /^Fill in/ }).click();
  await expect(card.getByRole('textbox', { name: 'Question (हिंदी)' })).toHaveValue('सवाल यह है');
  await card.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(card).toHaveCount(0);
  // A ready reply is shown again.
  await page.goto('/app/settings/help?show=replies');
  const open = async (text: string) => (await main.getByRole('table').count()) === 0 && main.getByRole('button', { name: new RegExp(text) }).first().click();
  await expect(main.getByText('More photos').first()).toBeVisible();
  await open('More photos');
  await page.getByRole('button', { name: /^Show again/ }).first().click();
  await expect(card).toHaveCount(0);
  await expect.poll(() => sent[`replies/${ID}/shown`]).toEqual({ shown: true });
  // A known problem: told to vendors for a day, and ended.
  await page.goto('/app/settings/help?show=notice');
  await expect(main.getByText(words.en).first()).toBeVisible();
  await main.getByRole('button', { name: 'New notice' }).first().click();
  await card.getByRole('button', { name: 'Everybody' }).click();
  await card.getByRole('button', { name: 'Vendor', exact: true }).click();
  await card.getByRole('button', { name: '1 day', exact: true }).click();
  for (const language of ['English', 'हिंदी', 'ગુજરાતી']) {
    const tab = card.getByRole('button', { name: language, exact: true });
    if (await tab.isVisible()) await tab.click();
    await card.getByRole('textbox', { name: `Words (${language})` }).fill('Photos open slowly today.');
  }
  await card.getByRole('button', { name: 'Tell the members' }).click();
  await expect(card).toHaveCount(0);
  await open('Payments by UPI');
  await page.getByRole('button', { name: /^End now/ }).first().click();
  await card.last().getByRole('button', { name: 'End now' }).click();
  await expect(card).toHaveCount(0);
  expect(sent).toMatchObject({
    articles: { topic: 'ACCOUNT', video: null, question: { en: 'This is the question', hi: 'सवाल यह है', gu: 'સવાલ આ છે' }, answer: { gu: 'જવાબ આ છે' } },
    notices: { roles: ['VENDOR'], hours: 24, words: three('Photos open slowly today.') },
  });
  // The report of a longer time.
  await page.goto('/app/reports');
  await main.getByRole('button', { name: '90 days' }).click();
  await expect(main.getByText('Week by week')).toBeVisible();

  // The member: the notice until he closes it; in Help it stays.
  await member({ email: 'kiran@example.com', fullName: 'Kiran Patel', role: 'CUSTOMER', sessionKind: 'member', rights: undefined }, [{ id: ID, words }]);
  await give('/enquiries/numbers', {});
  await give('/my-tickets/numbers', { open: 0, unread: 0 });
  await give('/help-articles?*', []);
  await page.goto('/app/settings');
  await main.getByRole('status').filter({ hasText: words.en }).getByRole('button', { name: 'Close' }).click();
  await expect(main.getByText(words.en)).toHaveCount(0);
  await page.goto('/app/help');
  await expect(main.getByText(words.en)).toBeVisible();
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 9.8: two that look the same, poor photos, the login code once more, the papers of projects.
test('Checks for staff: routes 401; two put together, a poor photo out, Featured, a login code, a paper with its reason; 3 languages, light and dark; no console error', async ({ page, request, baseURL }) => {
  test.setTimeout(120_000);
  const w = watch(page, baseURL ?? '');
  for (const path of [`admin/checks/doubles/${ID}/different`, `admin/checks/doubles/${ID}/remove`, `admin/checks/doubles/${ID}/join`, `admin/checks/photos/${ID}/fine`, `admin/checks/photos/${ID}/files/${ID}/remove`, 'tickets/featured', `care/members/${ID}/code`, `admin/papers/files/${ID}/look`]) expect((await request.post(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['admin/checks/numbers', 'admin/checks/doubles', 'admin/checks/photos', 'admin/papers', `admin/papers/${ID}`]) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const at = new Date().toISOString();
  const other = ID.replace(/.$/, '2');
  const name = 'Rameshchandra Bhagvanjibhai Chudasama';
  const words = (en: string) => ({ en, hi: en, gu: en });
  const owner = { id: ID, fullName: name, email: 'ra••••@example.com', role: 'CUSTOMER', city: 'Junagadh', phone: '+91 98••••5678' };
  const line = { id: ID, purpose: 'RENT', status: 'LIVE', complete: true, typeId: ID, type: words('Flat'), form: 'FLAT', city: words('Junagadh'), area: words('Zanzarda Road'), bhk: 3, size: 1250, unit: 'SQFT', price: 12_000, cover: null, updatedAt: at, sentAt: at, liveUntil: at, confirmedAt: at, negotiating: false, soldAt: null, offWebsite: false, ask: false, hiddenFrom: null, renew: false, helping: null, byBroker: false, whose: null, ownerName: null, reports: 0, owner };
  const empty = Object.fromEntries(['pin', 'rejectReason', 'heldReason', 'correctedAt', 'areaId', 'pincode', 'address', 'lift', 'parking', 'maintenance', 'carpet', 'builtUp', 'superBuiltUp', 'facing', 'vastu', 'ownership', 'gated', 'school', 'hospital', 'description', 'deposit', 'furnishing', 'survey', 'road', 'truck', 'power', 'zone', 'ownerPhone'].map((field) => [field, null]));
  const full = { ...line, ...empty, step: 'words', again: false, byAangan: false, cityId: ID, areaText: 'Zanzarda Road', floor: 2, floors: 4, possession: 'READY', amenities: [], tenants: [], water: [], files: [], prices: [], approvedAt: at, reports: [], agreements: [], claims: [], test: false };
  const picture = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const poor = { id: ID, kind: 'PHOTO', url: picture, small: picture, name: null, bytes: 1, width: 800, height: 600, seconds: null, hints: ['BLURRY', 'SMALL'] };
  const pair = { id: ID, at, signs: ['PHOTO', 'OWNER'], photos: 2, join: true, pair: [line, { ...line, id: other, status: 'WAITING' }] };
  const paper = { id: ID, name: 'Shree Swaminarayan Residency and Commercial Complex Phase Two', company: 'Chudasama Bhagvanjibhai and Sons Infrastructure Private Limited', city: 'Junagadh', status: 'LIVE', papers: ['LAND712', 'NA', 'TP'] };
  const page1 = (...items: object[]) => ({ items, total: items.length });
  await give('/auth/session', { member: { id: ID, email: 'meena@example.com', fullName: 'Meena Joshi', role: 'STAFF', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: ['members.view', 'members.login', 'listings.check', 'tickets.work', 'verify.documents'] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/admin/checks/numbers', { doubles: 1, photos: 1 });
  await give('/admin/checks/doubles?*', page1(pair));
  await give('/admin/checks/photos?*', page1({ id: ID, listing: line, files: [poor] }));
  await give('/admin/papers?*', page1(paper));
  await give(`/admin/papers/${ID}`, { ...paper, files: [{ id: ID, paper: 'NA', kind: 'PHOTO', bytes: 220_000, at }] });
  await give(`/admin/listings/${ID}`, full);
  await give(`/care/members/${ID}`, { id: ID, fullName: name, role: 'CUSTOMER', status: 'ACTIVE', rejected: false, city: 'Junagadh', createdAt: at, demoDaysLeft: null, suspendedUntil: null, emailVerified: true, phoneVerified: false, flags: [], email: owner.email, phone: owner.phone, business: null, kinds: [], teamRole: null, rera: null, shopChecked: false, demoTotalDays: null, demoEndsAt: null, twoFactorOn: false, devicesLoggedIn: 1, lastSeenAt: at, mergedInto: null, help: { logOut: false, google: false, open: null, freeDays: null, suspend: false, openAgain: null, look: false, code: { sentAt: at, used: false, why: null, waitUntil: null } }, listings: { total: 0, items: [] }, enquiries: { total: 0, items: [] }, tickets: { total: 0, items: [] } });
  await give(`/care/members/${ID}/talks**`, { items: [], total: 0, nextCursor: null });
  const sent: Record<string, unknown> = {};
  const post = (end: string, json?: unknown) =>
    page.route(`**/api/v1${end}`, (r) => {
      sent[end] = r.request().postDataJSON();
      return json ? r.fulfill({ json }) : r.fulfill({ status: 204 });
    });
  await post(`/admin/checks/doubles/${ID}/join`, { photos: 2 });
  await post(`/admin/checks/photos/${ID}/files/${ID}/remove`);
  await post('/tickets/featured', { id: ID, number: 1001 });
  await post(`/care/members/${ID}/code`);
  await post(`/admin/papers/files/${ID}/look`, { url: picture, until: at });
  const main = page.getByRole('main');
  const card = page.getByRole('dialog');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    for (const path of ['/app/listings/check', '/app/listings/check?show=photos', `/app/listings/${ID}`, `/app/members/${ID}`, '/app/locker']) {
      await page.goto(path);
      await expect(main.getByText(/Rameshchandra|Swaminarayan/).filter({ visible: true }).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${lang} ${path}`).toBeLessThanOrEqual(0);
    }
  }
  await page.context().clearCookies();
  const why = async (button: string) => {
    await card.getByRole('textbox').fill('He said it on the phone');
    await card.getByRole('button', { name: button, exact: true }).last().click();
  };
  await page.goto('/app/listings/check');
  await main.getByRole('button', { name: 'It is the same' }).click();
  await card.getByRole('radio').first().click();
  await why('Put together');
  await expect(card).toHaveCount(0);
  await main.getByRole('button', { name: 'Photos (1)' }).click();
  await main.getByRole('button', { name: /Not clear, Too small/ }).click();
  await card.getByRole('button', { name: 'Take it out' }).click();
  await why('Take it out');
  await expect(card).toHaveCount(0);
  await page.goto(`/app/listings/${ID}`);
  await expect(main.getByRole('link', { name: 'Compare' })).toHaveAttribute('href', `/app/listings/check?of=${ID}`);
  await main.getByRole('button', { name: 'Ask for Featured' }).click();
  await why('Ask for Featured');
  await expect(card).toHaveCount(0);
  await page.goto(`/app/members/${ID}`);
  await main.getByRole('button', { name: /Send the login code again/ }).click();
  await why('Send code');
  await expect(card).toHaveCount(0);
  await page.goto('/app/locker');
  await main.getByRole('button', { name: /^View/ }).click();
  await card.getByRole('button', { name: /NA order/ }).click();
  await why('See the paper');
  await expect(card.getByRole('img')).toBeVisible();
  const reason = 'He said it on the phone';
  expect(sent).toEqual({
    [`/admin/checks/doubles/${ID}/join`]: { listingId: ID, reason },
    [`/admin/checks/photos/${ID}/files/${ID}/remove`]: { reason },
    '/tickets/featured': { listingId: ID, source: 'CALL', words: reason },
    [`/care/members/${ID}/code`]: { reason, locale: 'en' },
    [`/admin/papers/files/${ID}/look`]: { reason },
  });
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 9.7: staff and the properties of members.
test('Properties of members for staff: routes 401; list, one, put right, hide, one put in for a member; 3 languages, light and dark; no console error', async ({ page, request, baseURL }) => {
  test.setTimeout(120_000);
  const w = watch(page, baseURL ?? '');
  for (const path of [...['correct', 'sold', 'renew', 'end', 'hide', 'show'].map((what) => `admin/listings/${ID}/${what}`), 'admin/listings/together/hide', 'help-listings', ...['save', 'send', 'remove'].map((what) => `help-listings/${ID}/${what}`)]) expect((await request.post(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['admin/listings', `admin/listings/${ID}`, `help-listings/${ID}`]) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const at = new Date().toISOString();
  const name = 'Rameshchandra Bhagvanjibhai Chudasama';
  const words = (en: string) => ({ en, hi: en, gu: en });
  const owner = { id: ID, fullName: name, email: 'ra••••@example.com', role: 'CUSTOMER', city: 'Junagadh', phone: '+91 98••••5678' };
  const type = { id: ID, ...words('Flat'), form: 'FLAT' };
  const line = { id: ID, purpose: 'SELL', status: 'LIVE', complete: true, typeId: ID, type: words('Flat'), form: 'FLAT', city: words('Junagadh'), area: words('Zanzarda Road'), bhk: 3, size: 1250, unit: 'SQFT', price: 4_500_000, cover: null, updatedAt: at, sentAt: at, liveUntil: at, confirmedAt: at, negotiating: false, soldAt: null, offWebsite: false, ask: false, hiddenFrom: null, renew: false, helping: null, byBroker: false, whose: null, ownerName: null, reports: 0, owner };
  const empty = Object.fromEntries(['pin', 'rejectReason', 'heldReason', 'correctedAt', 'areaId', 'pincode', 'address', 'lift', 'parking', 'maintenance', 'carpet', 'builtUp', 'superBuiltUp', 'facing', 'vastu', 'ownership', 'gated', 'school', 'hospital', 'description', 'deposit', 'furnishing', 'survey', 'road', 'truck', 'power', 'zone', 'ownerPhone'].map((field) => [field, null]));
  const full = { ...line, ...empty, step: 'words', again: false, byAangan: false, cityId: ID, areaText: 'Zanzarda Road', floor: 2, floors: 4, possession: 'READY', amenities: [], tenants: [], water: [], files: [], prices: [], approvedAt: at, reports: [], agreements: [], claims: [], test: false };
  const draft = { ...full, status: 'DRAFT', byAangan: true, step: 'place', used: 1, most: 3, videoMinutes: 4 };
  let hidden = false;
  await give('/auth/session', { member: { id: ID, email: 'meena@example.com', fullName: 'Meena Joshi', role: 'STAFF', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: ['members.view', 'listings.approve', 'listings.edit', 'listings.status'] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/lists/**', [type]);
  await give('/admin/listings?*', { items: [line], total: 1, nextCursor: null });
  await give('/admin/listings/numbers', { counts: { DRAFT: 0, WAITING: 0, LIVE: 1, HIDDEN: 0, EXPIRED: 0, HELD: 0, REJECTED: 0, SOLD: 0 }, total: 1, purposes: { SELL: 1, RENT: 0 }, reported: 0, fresh: 1, oldestWaitingAt: null, types: [], otherTypes: 0, areas: [], otherAreas: 0, newest: [] });
  await page.route(`**/api/v1/admin/listings/${ID}`, (r) => r.fulfill({ json: hidden ? { ...full, status: 'HELD', heldReason: 'Somebody else says it is his' } : full }));
  await page.route(`**/api/v1/admin/listings/${ID}/hide`, (r) => {
    hidden = true;
    return r.fulfill({ status: 204 });
  });
  await page.route(`**/api/v1/admin/listings/${ID}/correct`, (r) => r.fulfill({ status: 204 }));
  await page.route('**/api/v1/help-listings', (r) => r.fulfill({ status: 201, json: { id: ID } }));
  await give(`/help-listings/${ID}`, draft);
  await give(`/care/members/${ID}`, { id: ID, fullName: name, role: 'CUSTOMER', status: 'ACTIVE', rejected: false, city: 'Junagadh', createdAt: at, demoDaysLeft: null, suspendedUntil: null, emailVerified: true, phoneVerified: false, flags: [], email: owner.email, phone: owner.phone, business: null, kinds: [], teamRole: null, rera: null, shopChecked: false, demoTotalDays: null, demoEndsAt: null, twoFactorOn: false, devicesLoggedIn: 1, lastSeenAt: at, mergedInto: null, listings: { total: 0, items: [] }, enquiries: { total: 0, items: [] }, tickets: { total: 0, items: [] } });
  await give(`/care/members/${ID}/talks**`, { items: [], total: 0, nextCursor: null });
  const main = page.getByRole('main');
  const card = page.getByRole('dialog');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    for (const path of ['/app/listings', `/app/listings/${ID}`, `/app/listings/${ID}/correct`, `/app/listings/${ID}/edit`, `/app/members/${ID}/add`]) {
      await page.goto(path);
      await expect(main.getByText(name.split(' ')[0] ?? '').filter({ visible: true }).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${lang} ${path}`).toBeLessThanOrEqual(0);
    }
  }
  await page.context().clearCookies();
  await page.goto(`/app/listings/${ID}`);
  await main.getByRole('link', { name: 'Put it right' }).click();
  await main.getByRole('button', { name: /^Price/ }).click();
  await main.getByLabel('Your price', { exact: true }).fill('3900000');
  await main.getByRole('button', { name: 'Done', exact: true }).click();
  await main.getByRole('button', { name: 'Save', exact: true }).click();
  await card.getByRole('textbox').fill('He said it on the phone');
  await card.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/app/listings/${ID}$`));
  await main.getByRole('button', { name: 'Hide', exact: true }).click();
  await card.getByRole('textbox').fill('Somebody else says it is his');
  await card.getByRole('button', { name: 'Hide', exact: true }).click();
  await expect(main.getByRole('button', { name: 'Show again', exact: true })).toBeVisible();
  await page.goto(`/app/members/${ID}`);
  await main.getByRole('link', { name: 'Put in a property' }).click();
  await main.getByRole('button', { name: 'Flat', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/app/listings/${ID}/edit$`));
  await expect(main.getByText('Where is it?')).toBeVisible();
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 9.6: what support does for an account, and the screens of a member, only to look.
test('Help with the account and "See the screen": routes 401; the steps with a reason, the bar on every page, private pages shut; 3 languages, light and dark; no console error', async ({ page, request, baseURL }) => {
  test.setTimeout(90_000);
  const w = watch(page, baseURL ?? '');
  for (const path of [...['log-out', 'google-off', 'open', 'free-days', 'suspend', 'open-again', 'look'].map((what) => `care/members/${ID}/${what}`), 'auth/look/end']) expect((await request.post(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const at = new Date().toISOString();
  const name = 'Rameshchandra Bhagvanjibhai Chudasama';
  const staff = { id: ID, email: 'meena@example.com', fullName: 'Meena Joshi', role: 'STAFF', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: ['members.view'] };
  const looked = { ...staff, id: ID.replace(/.$/, '1'), email: 'ra•••@example.com', fullName: name, role: 'VENDOR', rights: [], look: { until: new Date(Date.now() + 14.5 * 60_000).toISOString() } };
  let member: object = staff;
  await page.route('**/api/v1/auth/session', (r) => r.fulfill({ json: { member } }));
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/enquiries/numbers', { statusCode: 403, code: 'LOOK_ONLY', refused: true });
  const help = { logOut: true, google: true, open: 'ADMIN', freeDays: 'YES', suspend: true, openAgain: null, look: true };
  await give(`/care/members/${ID}`, { id: ID, fullName: name, role: 'VENDOR', status: 'DEMO', rejected: false, city: 'Surendranagar', createdAt: at, demoDaysLeft: 6, suspendedUntil: null, emailVerified: true, phoneVerified: false, flags: [], email: 'ra•••@example.com', phone: '+91 98••••5678', business: null, kinds: [], teamRole: null, rera: null, shopChecked: false, demoTotalDays: 15, demoEndsAt: at, twoFactorOn: false, devicesLoggedIn: 2, lastSeenAt: at, mergedInto: null, listings: { total: 0, items: [] }, enquiries: { total: 0, items: [] }, tickets: null, help });
  await give(`/care/members/${ID}/talks**`, { items: [], total: 0, nextCursor: null });
  await page.route(`**/api/v1/care/members/${ID}/free-days`, (r) => r.fulfill({ status: 204 }));
  await page.route(`**/api/v1/care/members/${ID}/look`, (r) => {
    member = looked;
    return r.fulfill({ status: 204 });
  });
  await page.route('**/api/v1/auth/look/end', (r) => {
    member = staff;
    return r.fulfill({ status: 204 });
  });
  const main = page.getByRole('main');
  const card = page.getByRole('dialog');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    for (const [who, path, text] of [[staff, `/app/members/${ID}`, name], [looked, '/app', name], [looked, '/app/customers', '']] as const) {
      // Away first: a page that is still open would notice by itself that the look is over and leave.
      await page.goto('about:blank');
      member = who;
      await page.goto(path);
      if (who === looked) await expect(page.getByRole('region').filter({ hasText: name }).first()).toBeVisible();
      else await expect(main.getByText(text).filter({ visible: true }).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${lang} ${path}`).toBeLessThanOrEqual(0);
    }
  }
  await page.goto('about:blank');
  member = staff;
  await page.context().clearCookies();
  await page.goto(`/app/members/${ID}`);
  await main.getByRole('button', { name: 'Give free days' }).click();
  await card.getByRole('button', { name: '3', exact: true }).click();
  await card.getByRole('textbox').fill('Was ill for some days');
  await card.getByRole('button', { name: 'Give free days' }).click();
  await expect(page.getByText('Free days given')).toBeVisible();
  await main.getByRole('button', { name: 'See the screen' }).click();
  await card.getByRole('textbox').fill('Cannot find his photos');
  await card.getByRole('button', { name: 'See the screen' }).click();
  await expect(main.getByRole('list', { name: 'Pages you can open' }).getByRole('link').first()).toBeVisible();
  await page.goto('/app/enquiries');
  await expect(main.getByText('This page stays private')).toBeVisible();
  await page.getByRole('button', { name: 'Stop looking' }).click();
  await expect(page.getByRole('button', { name: 'Stop looking' })).toHaveCount(0);
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

// Phase 9.3: the inbox of support.
test('Support about one member: routes 401; search, one member, "Show number", a call and a note; 3 languages, light and dark; no console error', async ({ page, request, baseURL }) => {
  test.setTimeout(90_000);
  const w = watch(page, baseURL ?? '');
  for (const path of ['care/members?q=meena', `care/members/${ID}`, `care/members/${ID}/talks`]) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of [`care/members/${ID}/number`, `care/members/${ID}/talks`]) expect((await request.post(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const at = new Date().toISOString();
  const name = 'Rameshchandra Bhagvanjibhai Chudasama';
  const line = { id: ID, fullName: name, role: 'VENDOR', status: 'DEMO', rejected: false, city: 'Surendranagar', createdAt: at, demoDaysLeft: 6, suspendedUntil: null, emailVerified: true, phoneVerified: false, flags: [], email: 'ra•••@example.com', phone: '+91 98••••5678', business: 'Shree Khodiyar Electric and Furniture Works' };
  const place = { en: 'Zanzarda Road', hi: null, gu: null };
  const listing = { id: ID, purpose: 'SELL', status: 'LIVE', type: null, bhk: 3, area: place, city: place, price: 4_500_000 };
  await give('/auth/session', { member: { id: ID, email: 'meena@example.com', fullName: 'Meena Joshi', role: 'STAFF', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: ['members.view', 'tickets.work'] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/care/members?*', { items: [line], total: 1, nextCursor: null });
  await give(`/care/members/${ID}`, { ...line, kinds: [], teamRole: null, rera: null, shopChecked: true, demoTotalDays: 15, demoEndsAt: at, twoFactorOn: false, devicesLoggedIn: 2, lastSeenAt: at, mergedInto: null, listings: { total: 1, items: [listing] }, enquiries: { total: 1, items: [{ id: ID, listing, name: null, status: 'NEW', at }] }, tickets: { total: 1, items: [{ id: ID, number: 1042, category: 'LISTING', status: 'NEW', at }] } });
  await give(`/care/members/${ID}/number`, { phone: '+91 98123 45678' });
  await page.route(`**/api/v1/care/members/${ID}/talks**`, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 204 }) : r.fulfill({ json: { items: [{ id: ID, kind: 'CALL', result: 'LATER', words: 'He is in a shop now', againOn: '2027-01-04', by: 'Raviraj Vyas', at }], total: 1, nextCursor: null } })));
  const main = page.getByRole('main');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    for (const path of ['/app/members', `/app/members/${ID}`]) {
      await page.goto(path);
      await expect(main.getByText(name).filter({ visible: true }).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${lang} ${path}`).toBeLessThanOrEqual(0);
    }
  }
  await page.context().clearCookies();
  await page.goto('/app');
  await main.getByRole('link', { name: /^Members/ }).click();
  await main.getByRole('searchbox').fill('Ramesh');
  await main.getByRole('link', { name: `View: ${name}` }).click();
  await expect(main.getByText('Call again on 04/01/2027')).toBeVisible();
  await main.getByRole('button', { name: 'Show number' }).click();
  await expect(main.getByText('+91 98123 45678')).toBeVisible();
  await main.getByRole('button', { name: 'Add call' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Interested', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Written down', { exact: true })).toBeVisible();
  await main.getByRole('button', { name: 'Add note' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('Speaks Gujarati');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

test('Tickets of the team: routes 401; the list with filters, one ticket, answer, note, "Show number", written down by hand; 3 languages, light and dark; no console error', async ({ page, request, baseURL }) => {
  test.setTimeout(90_000);
  const w = watch(page, baseURL ?? '');
  for (const path of ['tickets?view=FREE', 'tickets/numbers', 'tickets/people', 'tickets/replies', 'tickets/person?phone=9812345678', `tickets/${ID}`]) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['tickets', ...['answer', 'note', 'change', 'assign', 'number', 'merge', 'send-on'].map((what) => `tickets/${ID}/${what}`)]) expect((await request.post(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const at = new Date().toISOString();
  const member = { id: ID, name: 'Rameshchandra Bhagvanjibhai Chudasama', role: 'VENDOR', city: 'Surendranagar' };
  const ticket = { id: ID, number: 1042, category: 'LISTING', priority: 'URGENT', status: 'NEW', source: 'APP', member, contact: null, at, askedAt: at, dueAt: '2026-01-01T06:00:00.000Z', sentTo: null };
  const word = { id: ID, mine: false, internal: false, by: null, words: 'The photos do not come up', event: null, detail: null, files: [], at };
  await give('/auth/session', { member: { id: ID, email: 'meena@example.com', fullName: 'Meena Joshi', role: 'STAFF', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: ['tickets.work'] } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give(`/tickets/${ID}`, { ...ticket, agreements: [], assigned: null, phone: '+91 98••••5678', email: 'ra•••@example.com', gone: false, screen: '/app/services', listing: null, errorCode: null, device: 'Chrome on Android, phone', appVersion: '1a2b3c4', stars: null, closesAt: null, others: 1, otherList: [{ id: ID.replace(/0$/, '7'), number: 1007, category: 'LOGIN', status: 'OPEN', at }], lead: false, list: [word, { ...word, id: ID.replace(/0$/, '2'), by: 'Raviraj Vyas', internal: true, words: 'He called twice' }] });
  await give(`/tickets/${ID}/number`, { phone: '+91 98123 45678' });
  await give(`/tickets/${ID}/answer`, { messageId: ID });
  await give('/tickets/numbers', { free: 1, mine: 0, all: 1, sent: 1, urgent: 1, late: 1, seesAll: true });
  await give('/tickets/replies', [{ id: ID, category: null, name: { en: 'We look into it', hi: 'हम देख रहे हैं', gu: 'અમે જોઈએ છીએ' }, words: { en: 'We look into it.', hi: 'हम देख रहे हैं।', gu: 'અમે જોઈએ છીએ.' } }]);
  await give('/tickets/person?*', { member });
  await page.route(/\/api\/v1\/tickets(\?.*)?$/, (r) => r.fulfill({ json: r.request().method() === 'POST' ? { id: ID, number: 1043 } : { items: [{ ...ticket, words: 'The photos of my property do not come up on my phone since yesterday evening', assigned: null }], total: 1, nextCursor: null } }));
  const main = page.getByRole('main');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    for (const path of ['/app/tickets', `/app/tickets/${ID}`]) {
      await page.goto(path);
      await expect(main.getByText('Rameshchandra Bhagvanjibhai Chudasama').filter({ visible: true }).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${lang} ${path}`).toBeLessThanOrEqual(0);
    }
  }
  await page.context().clearCookies();
  await page.goto('/app');
  await main.getByRole('link', { name: /^Tickets/ }).click();
  await main.getByRole('button', { name: 'Late', exact: true }).click();
  await main.getByRole('link', { name: /^View: / }).click();
  await expect(main.getByText('Only the team', { exact: true })).toBeVisible();
  await main.getByRole('button', { name: 'Show number' }).click();
  await expect(main.getByText('+91 98123 45678')).toBeVisible();
  await main.getByLabel('Ready replies').selectOption({ label: 'We look into it' });
  await main.getByRole('button', { name: 'Send answer' }).click();
  await expect(page.getByText('Answer sent')).toBeVisible();
  // Phase 9.4: sent on, a duplicate, search.
  await give(`/tickets/${ID}/send-on`, null);
  await give(`/tickets/${ID}/merge`, { id: ID });
  await main.getByRole('button', { name: 'Send on', exact: true }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('He asks for his money');
  await page.getByRole('dialog').getByRole('button', { name: 'Send on', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await main.getByRole('button', { name: 'Duplicate' }).click();
  await expect(page.getByRole('radio')).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('dialog').getByRole('button', { name: 'Put together' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto('/app/tickets');
  await main.getByRole('searchbox').fill('1042');
  await expect(main.getByRole('link', { name: /^View: / })).toBeVisible();
  await main.getByRole('button', { name: 'Add ticket' }).click();
  const card = page.getByRole('dialog');
  await card.getByLabel('Phone of the member').fill('9812345678');
  await expect(card.getByText('Rameshchandra Bhagvanjibhai Chudasama')).toBeVisible();
  await card.getByRole('button', { name: 'Property', exact: true }).click();
  await card.getByLabel('What does the member want?').fill('Cannot change the price');
  await card.getByRole('button', { name: 'Save ticket' }).click();
  await expect(page).toHaveURL(new RegExp(`/app/tickets/${ID}$`));
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});

test('News: routes 401; the bell, the list, what somebody chooses; 3 languages, light and dark; no console error', async ({ page, request, baseURL }) => {
  test.setTimeout(90_000);
  const w = watch(page, baseURL ?? '');
  for (const path of ['news', 'news/numbers', 'news/choices']) expect((await request.get(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  for (const path of ['news/read', 'news/choices', 'news/device', 'news/device/off']) expect((await request.post(`${baseURL}/api/v1/${path}`)).status(), path).toBe(401);
  // The worker of the website takes a message of the server and opens the app on a tap.
  const worker = await (await request.get(`${baseURL}/sw.js`)).text();
  for (const what of ["'push'", "'notificationclick'"]) expect(worker).toContain(what);
  expect((await request.get(`${baseURL}/icons/badge-96.png`)).status()).toBe(200);
  const give = (end: string, json: unknown) => page.route(`**/api/v1${end}`, (r) => r.fulfill({ json }));
  const item = { id: ID, kind: 'ENQUIRY.NEW', title: 'New enquiry', text: 'Somebody asked you. Answer soon.', link: '/app/notifications', createdAt: new Date().toISOString(), read: false };
  await give('/auth/session', { member: { id: ID, email: 'ramesh@example.com', fullName: 'Ramesh Patel', role: 'BROKER', status: 'ACTIVE', sessionKind: 'member', demo: null, rowsPerPage: 20 } });
  await give('/account/consent', { current: true, policyVersion: '1' });
  await page.route('**/api/v1/live', (r) => r.fulfill({ status: 204 }));
  await give('/news/numbers', { unread: 2, key: 'BA', device: null });
  await give('/news/choices', { off: ['SUPPORT'] });
  await page.route('**/api/v1/news/read', (r) => r.fulfill({ status: 204 }));
  await page.route(/\/api\/v1\/news(\?.*)?$/, (r) => r.fulfill({ json: { items: [item, { ...item, id: ID.replace(/0$/, '2'), kind: 'LISTING.LIVE', read: true }], total: 2, nextCursor: null } }));
  const main = page.getByRole('main');
  for (const [lang, theme] of [['en', 'light'], ['hi', 'dark'], ['gu', 'light']] as const) {
    await page.context().addCookies([{ name: 'aangan_lang', value: lang, url: baseURL ?? '' }, { name: 'aangan_theme', value: theme, url: baseURL ?? '' }]);
    for (const [path, shows] of [['/app/notifications', main.getByRole('listitem')], ['/app/notifications/choose', main.getByRole('switch')]] as const) {
      await page.goto(path);
      await expect(shows.first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${lang} ${path}`).toBeLessThanOrEqual(0);
    }
  }
  await page.context().clearCookies();
  await page.goto('/app/notifications');
  await expect(page.getByRole('link', { name: 'Notifications (2)', exact: true })).toBeVisible();
  await main.getByRole('button', { name: 'Mark all as read' }).click();
  await main.getByRole('link', { name: 'Choose notifications' }).click();
  await expect(main.getByRole('switch', { name: 'Support' })).toHaveAttribute('aria-checked', 'false');
  expect(w.api).toEqual([]);
  expect(w.errors).toEqual([]);
});
