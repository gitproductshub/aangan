import { OWN_VERSION } from '../../lib/app-version';

export const dynamic = 'force-dynamic';

/**
 * The service worker (V5-19). Its text changes with every build, so the phone sees a new worker at once.
 * It keeps only the files that never change (hashed JS / CSS / fonts / icons) and the offline page with its script.
 * Pages and API answers are never kept: they hold private data and must always be fresh from the server.
 * A new version deletes the old caches; the properties a customer keeps for "no internet" (lib/kept.ts) stay.
 */
const SCRIPT = `
const VERSION = ${JSON.stringify(OWN_VERSION.version)};
const CACHE = 'aangan-static-' + VERSION;
const OFFLINE = '/offline.html';
const OFFLINE_FILES = [OFFLINE, '/offline.js'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(OFFLINE_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE && key.startsWith('aangan-static-')).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

const isStatic = (url) => url.origin === self.location.origin && (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/'));

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE).then((page) => page || Response.error())));
    return;
  }
  if (url.origin === self.location.origin && url.pathname === '/offline.js') {
    event.respondWith(fetch(request).catch(() => caches.match(request).then((file) => file || Response.error())));
    return;
  }
  if (isStatic(url)) {
    event.respondWith(
      caches.open(CACHE).then((cache) =>
        cache.match(request).then((hit) => hit || fetch(request).then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        })),
      ),
    );
  }
});
`;

export function GET() {
  return new Response(SCRIPT, {
    headers: {
      'Content-Type': 'text/javascript; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Service-Worker-Allowed': '/',
    },
  });
}
