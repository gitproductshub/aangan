import { expect, type Page, test } from '@playwright/test';
import { seedListing, seedMember } from './panel-helpers';

/**
 * Speed budget on CI (CLAUDE.md section 21 point 7, Phase 1.12): the public pages under Lighthouse's own phone
 * conditions (Slow 4G: 150 ms, 1.6 Mbps down / 750 Kbps up, CPU 4x slower), first visit with an empty cache.
 * Measured: the numbers Lighthouse's phone score is made of, against Lighthouse's "good" lines, plus page size.
 * A slower or heavier page fails CI and blocks the merge. (The lighthouse package itself is refused by our supply-chain
 * rule, DECISIONS.md 18 Dec, so the same conditions are set here directly.)
 */
const BUDGET = {
  fcpMs: 1800, // First Contentful Paint, Lighthouse "good"
  lcpMs: 2500, // Largest Contentful Paint, Lighthouse "good"
  tbtMs: 200, // Total Blocking Time, Lighthouse "good"
  cls: 0.1, // Cumulative Layout Shift, Lighthouse "good"
  totalKb: 600, // everything the first visit downloads (compressed)
  htmlKb: 35, // the page itself (compressed): without the texts of the panels (Phase 4.6)
  jsKb: 220, // our own JavaScript of the first visit (compressed)
};
/** `/property/`: a property that is put there for it. */
const PAGES = ['/', '/properties', '/property/', '/explore', '/about', '/login', '/register'];

interface Measured {
  fcpMs: number;
  lcpMs: number;
  tbtMs: number;
  cls: number;
  totalKb: number;
  jsKb: number;
  htmlKb: number;
}

async function measure(page: Page, path: string, origin: string): Promise<Measured> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const sizes = new Map<string, { bytes: number; js: boolean; html: boolean }>();
  cdp.on('Network.responseReceived', (e) => {
    // JavaScript budget = our own code (the captcha script is Cloudflare's; it still counts in the total size).
    sizes.set(e.requestId, { bytes: 0, html: e.type === 'Document' && new URL(e.response.url).origin === origin, js: e.type === 'Script' && new URL(e.response.url).origin === origin });
  });
  cdp.on('Network.loadingFinished', (e) => {
    const known = sizes.get(e.requestId);
    if (known) known.bytes = e.encodedDataLength;
  });
  await page.addInitScript(() => {
    const perf = { lcp: 0, cls: 0, longTasks: [] as { start: number; duration: number }[] };
    (window as unknown as { __perf: typeof perf }).__perf = perf;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) perf.lcp = e.startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
        if (!e.hadRecentInput) perf.cls += e.value;
      }
    }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) perf.longTasks.push({ start: e.startTime, duration: e.duration });
    }).observe({ type: 'longtask', buffered: true });
  });

  await page.goto(path, { waitUntil: 'load' });
  // Let the page settle (late requests, fonts, the captcha box) like Lighthouse does. Not "network idle": the captcha
  // box keeps talking to Cloudflare.
  await page.waitForTimeout(2500);

  const result = await page.evaluate(() => {
    const perf = (window as unknown as { __perf: { lcp: number; cls: number; longTasks: { start: number; duration: number }[] } }).__perf;
    const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0;
    // TBT: blocking part (over 50 ms) of every long task after the first paint.
    const tbt = perf.longTasks.filter((t) => t.start >= fcp).reduce((sum, t) => sum + Math.max(0, t.duration - 50), 0);
    return { fcpMs: fcp, lcpMs: perf.lcp, tbtMs: tbt, cls: perf.cls };
  });
  let total = 0;
  let js = 0;
  let html = 0;
  for (const { bytes, js: isJs, html: isHtml } of sizes.values()) {
    total += bytes;
    if (isJs) js += bytes;
    if (isHtml) html += bytes;
  }
  await cdp.detach();
  return { ...result, totalKb: Math.round(total / 1024), jsKb: Math.round(js / 1024), htmlKb: Math.round(html / 1024) };
}

for (const path of PAGES) {
  test(`speed budget ${path}: phone on Slow 4G`, { tag: '@pr' }, async ({ page, baseURL }, info) => {
    // Once per run is enough (phone conditions are set here); the desktop project skips it.
    test.skip(info.project.name !== 'phone', 'measured once, under phone conditions');
    test.setTimeout(60_000);
    const at = path === '/property/' ? path + (await seedListing(await seedMember('CUSTOMER', 'ACTIVE'), { status: 'LIVE', area: 'Speed Road' })) : path;
    const m = await measure(page, at, new URL(baseURL ?? 'http://localhost:3000').origin);
    info.annotations.push({ type: 'speed', description: `${path}: ${JSON.stringify(m)}` });
    expect.soft(m.fcpMs, 'First Contentful Paint (ms)').toBeLessThan(BUDGET.fcpMs);
    expect.soft(m.lcpMs, 'Largest Contentful Paint (ms)').toBeLessThan(BUDGET.lcpMs);
    expect.soft(m.tbtMs, 'Total Blocking Time (ms)').toBeLessThan(BUDGET.tbtMs);
    expect.soft(m.cls, 'Cumulative Layout Shift').toBeLessThan(BUDGET.cls);
    expect.soft(m.totalKb, 'first visit size (KB)').toBeLessThan(BUDGET.totalKb);
    expect.soft(m.htmlKb, 'page size (KB)').toBeLessThan(BUDGET.htmlKb);
    expect(m.jsKb, 'JavaScript size (KB)').toBeLessThan(BUDGET.jsKb);
  });
}
