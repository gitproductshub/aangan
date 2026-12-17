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

// Basic security headers for every page (V5-24). A strict Content-Security-Policy is added in Phase 1.12.
const securityHeaders = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), geolocation=(self), microphone=()' },
];

// This build's version (set by scripts/build.mjs), written into the code at build time (V5-19).
const appVersion = process.env.APP_VERSION ?? 'dev';
const appBuild = process.env.APP_BUILD ?? '0';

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
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }] },
      { source: '/app-version', headers: [{ key: 'Cache-Control', value: 'no-store' }] },
      { source: '/offline.html', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
    ];
  },
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${apiOrigin}/api/v1/:path*` }];
  },
};

export default nextConfig;
