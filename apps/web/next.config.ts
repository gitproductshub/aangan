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

// The offline page is a static file kept by the service worker: its script is its own file (public/offline.js), so
// nothing inline runs.
const offlineCsp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');
// Files that are not pages (version file, offline script) never run as a page: nothing is allowed to load.
const fileCsp = "default-src 'none'; frame-ancestors 'none'";
// The service worker's CSP also rules the worker itself: it may fetch only from our own site (offline page, pages, files).
const workerCsp = "default-src 'none'; connect-src 'self'; frame-ancestors 'none'";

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
          { key: 'Content-Security-Policy', value: workerCsp },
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
        source: '/offline.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache' },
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
