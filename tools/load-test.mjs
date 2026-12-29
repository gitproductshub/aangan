/* eslint-disable no-console -- a command-line tool: its output is the report */
// Small staging load test (owner rule 16 Dec): many users behind ONE shared IP (CGNAT, like Jio / Airtel) must not be
// blocked. Sends TOTAL requests with CONCURRENCY at a time from this one machine to the public routes a login page
// uses, or (`site`) the pages and answers of the public website (Part 4), and reports status codes, 429 count and latency.
// Usage: node tools/load-test.mjs [baseUrl] [total] [concurrency] [login|site]
const base = process.argv[2] ?? 'https://aangans.duckdns.org:8443';
const total = Number(process.argv[3] ?? 2000);
const concurrency = Number(process.argv[4] ?? 50);
const SITE = ['/', '/properties?for=SELL', '/about', '/api/v1/site/home', '/api/v1/site/properties?purpose=SELL&sort=CHEAP', '/api/v1/site/properties?purpose=RENT', '/api/v1/site/map?purpose=SELL', '/api/v1/site/places', '/directory?show=vendors', '/api/v1/site/home-setup'];
const mix = process.argv[5] === 'site' ? SITE.map((path) => ({ method: 'GET', path })) : [
  ...Array(7).fill({ method: 'GET', path: '/api/v1/captcha/config' }),
  ...Array(2).fill({ method: 'GET', path: '/api/v1/auth/login-options' }),
  { method: 'POST', path: '/api/v1/otp/email/send', body: '{}' }, // empty body = 400, no email is sent
];
const codes = {};
const times = [];
let next = 0;
async function worker() {
  while (next < total) {
    const r = mix[next++ % mix.length];
    const t0 = performance.now();
    let code;
    try {
      const res = await fetch(base + r.path, {
        method: r.method,
        headers: r.body ? { 'content-type': 'application/json' } : undefined,
        body: r.body,
      });
      await res.arrayBuffer();
      code = res.status;
    } catch {
      code = 'network-error';
    }
    times.push(performance.now() - t0);
    codes[code] = (codes[code] ?? 0) + 1;
  }
}
const start = performance.now();
await Promise.all(Array.from({ length: concurrency }, worker));
const secs = (performance.now() - start) / 1000;
times.sort((a, b) => a - b);
const p = (q) => Math.round(times[Math.min(times.length - 1, Math.floor(q * times.length))]);
console.log(
  JSON.stringify(
    { base, total, concurrency, seconds: +secs.toFixed(1), perSecond: Math.round(total / secs), codes, blocked429: codes[429] ?? 0, p50ms: p(0.5), p95ms: p(0.95), p99ms: p(0.99) },
    null,
    2,
  ),
);
