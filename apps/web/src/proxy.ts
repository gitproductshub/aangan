import { type NextRequest, NextResponse } from 'next/server';
import { buildCsp, reportOriginOf } from './lib/csp';

/**
 * Every page gets a fresh nonce and the strict CSP (V5-24). Next.js reads the nonce from the request's CSP header and
 * puts it on its own scripts. Pages already render per request (they read the language / theme cookie).
 */
export function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp({
    nonce,
    dev: process.env.NODE_ENV === 'development',
    reportOrigin: reportOriginOf(process.env.NEXT_PUBLIC_SENTRY_DSN),
  });
  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('Content-Security-Policy', csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', csp);
  // Google may list the website only from the launch on (SITE_INDEX=on in the live hosting); the panels never.
  if (process.env.SITE_INDEX !== 'on' || request.nextUrl.pathname.startsWith('/app')) response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return response;
}

export const config = {
  matcher: [
    {
      // Not the API (forwarded to the backend, which sets its own headers), hashed files, icons or static files.
      source: '/((?!api/|_next/static|_next/image|icons/|favicon.ico|icon.svg|sw.js|offline.html|offline.js|app-version|manifest.webmanifest).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
