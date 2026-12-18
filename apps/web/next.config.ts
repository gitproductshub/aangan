import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

// The browser talks only to this site; /api/v1/* is forwarded to the backend API. One origin means
// first-party cookies (login) and no cross-site requests. On the live server a reverse proxy does the same.
if (process.env.VERCEL && !process.env.API_ORIGIN) {
  throw new Error('API_ORIGIN must be set in the Vercel project Environment Variables');
}
const apiOrigin = (process.env.API_ORIGIN ?? 'http://localhost:4000').replace(/\/+$/, '');
if (!/^https?:\/\//.test(apiOrigin)) throw new Error('API_ORIGIN must start with http:// or https://');

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');

// Security headers for every response (V5-24). The pages' strict Content-Security-Policy (with a fresh nonce on every
// request) is set in src/proxy.ts; the static files below get a fixed one.
const securityHeaders = [
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), geolocation=(self), microphone=()' },
];

// This build's version (set by scripts/build.mjs), written into the code at build time (V5-19).
const appVersion = process.env.APP_VERSION ?? 'dev';
const appBuild = process.env.APP_BUILD ?? '0';

// The offline page is a static file kept by the service worker: its one inline script is allowed by its hash only.
const offlineHtml = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'public/offline.html'), 'utf8');
// Our own file has exactly one plain "<script>...</script>"; anything else stops the build (the hash would not match).
const scriptStart = offlineHtml.indexOf('<script>');
const scriptEnd = offlineHtml.indexOf('</script>');
if (scriptStart < 0 || scriptEnd < scriptStart || offlineHtml.toLowerCase().split('<script').length !== 2) {
  throw new Error('public/offline.html must have exactly one inline <script> without attributes');
}
const offlineScript = offlineHtml.slice(scriptStart + '<script>'.length, scriptEnd);
const offlineCsp = [
  "default-src 'self'",
  `script-src 'sha256-${createHash('sha256').update(offlineScript).digest('base64')}'`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');
// Files that are not pages (worker, version file, manifest) never run in a page: nothing is allowed to load.
const fileCsp = "default-src 'none'; frame-ancestors 'none'";

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: appVersion, NEXT_PUBLIC_APP_BUILD: appBuild },
  generateBuildId: () => appVersion,
  output: 'standalone',
  outputFileTracingRoot: root,
  poweredByHeader: false,
  reactStrictMode: true,
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // Pages are always fresh from the server (V5-19); only the hashed files under /_next/static live long.
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Security-Policy', value: fileCsp },
        ],
      },
      {
        source: '/app-version',
        headers: [
          { key: 'Cache-Control', value: 'no-store' },
          { key: 'Content-Security-Policy', value: fileCsp },
        ],
      },
      {
        source: '/offline.html',
        headers: [
          { key: 'Cache-Control', value: 'no-cache' },
          { key: 'Content-Security-Policy', value: offlineCsp },
        ],
      },
    ];
  },
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${apiOrigin}/api/v1/:path*` }];
  },
};

export default nextConfig;
