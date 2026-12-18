import { expect, test } from '@playwright/test';

// Phase 1.12 (V5-24, CLAUDE.md section 20 point 7): strict Content-Security-Policy on every page, a fresh nonce per
// request on every script, and the pages (captcha included) work under it without a single CSP warning.
test('strict CSP: nonce per request, no inline script without it, login + captcha work with no CSP warning', { tag: '@pr' }, async ({ page, request }) => {
  const one = await request.get('/login');
  const two = await request.get('/login');
  const csp = one.headers()['content-security-policy'] ?? '';
  expect(csp).toContain("script-src 'self' 'nonce-");
  expect(csp).toContain("'strict-dynamic'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).not.toContain('unsafe-eval');
  const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
  expect(nonce).toBeTruthy();
  expect(two.headers()['content-security-policy']).not.toContain(nonce as string);
  // Every script tag of the page carries this request's nonce.
  const html = await one.text();
  const scripts = html.match(/<script\b[^>]*>/gi) ?? [];
  expect(scripts.length).toBeGreaterThan(0);
  for (const tag of scripts) expect(tag).toContain(`nonce="${nonce}"`);

  const warnings: string[] = [];
  page.on('console', (m) => {
    if (/Content.Security.Policy|Refused to/i.test(m.text())) warnings.push(m.text());
  });
  await page.goto('/login');
  // The captcha (Cloudflare Turnstile test keys) loads and passes under the CSP.
  await expect.poll(() => page.frames().some((f) => f.url().startsWith('https://') && new URL(f.url()).hostname === 'challenges.cloudflare.com'), { timeout: 15_000 }).toBe(true);
  await expect(page.getByRole('button', { name: 'Send OTP' })).toBeVisible();
  await page.goto('/register');
  await page.goto('/');
  expect(warnings).toEqual([]);
});

test('API answers carry a request ID; static files have their own strict CSP', { tag: '@pr' }, async ({ request }) => {
  const api = await request.get('/api/v1/health');
  expect(api.headers()['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  const offline = await request.get('/offline.html');
  expect(offline.headers()['content-security-policy']).toContain("script-src 'self'");
  expect(await offline.text()).not.toMatch(/<script>/i);
  const sw = await request.get('/sw.js');
  expect(sw.headers()['content-security-policy']).toBe("default-src 'none'; connect-src 'self'; frame-ancestors 'none'");
});
