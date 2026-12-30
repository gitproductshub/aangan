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

// News on the phone (V4-11, Phase 10.1). The words come from our server, sealed; nothing private stands in them.
self.addEventListener('push', (event) => {
  let news = {};
  try {
    news = event.data.json();
  } catch {
    return;
  }
  if (!news.title) return;
  event.waitUntil(
    self.registration.showNotification(news.title, {
      body: news.text,
      icon: news.icon || '/icons/icon-192.png',
      // The small white house in the bar of the phone is ours; with an icon of its own the phone takes its bell.
      badge: news.icon ? undefined : '/icons/badge-96.png',
      // The same thing again takes the place of the older one.
      tag: news.link,
      renotify: true,
      data: { link: news.link },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const link = (event.notification.data || {}).link || '/app';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      // Open already: the page opens in there, and work that is not finished is asked about first.
      const app = windows.find((w) => /^\\/app(\\/|$)/.test(new URL(w.url).pathname));
      if (!app) return self.clients.openWindow(link);
      app.postMessage({ type: 'aangan:open', link });
      return app.focus();
    }),
  );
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
