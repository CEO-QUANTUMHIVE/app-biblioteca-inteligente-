/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkOnly } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();

// Precache only public shell & static assets; never cache private API responses
precacheAndRoute(self.__WB_MANIFEST || []);

// Private API endpoints must always hit network directly (never cached)
registerRoute(
  ({ url }) => url.pathname.startsWith('/api/'),
  new NetworkOnly()
);

// Cache Google Fonts stylesheets & static font files
registerRoute(
  ({ url }) =>
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'biblioteca-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 12,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
    ],
  })
);

// SPA Navigation fallback for public shell routes when offline
registerRoute(
  new NavigationRoute(
    async ({ request }) => {
      try {
        return await fetch(request);
      } catch {
        // Workbox guarda index.html con una clave que incluye su revisión.
        const cached = await matchPrecache('/index.html');
        return cached || Response.error();
      }
    },
    {
      denylist: [/^\/api\//, /^\/share-target$/],
    }
  )
);

function buildAbsoluteRedirectUrl(pathname: string, params?: URLSearchParams): string {
  const url = new URL(pathname, self.location.origin);
  if (params) {
    url.search = params.toString();
  }
  return url.toString();
}

// Web Share Target POST /share-target handler:
// Online: forwards directly to backend so session cookie creates durable ingestion & 303 redirect.
// Offline: reads formData and builds a valid absolute 303 redirect URL to /recibir for local queueing.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === 'POST' && url.pathname === '/share-target') {
    event.respondWith(
      (async () => {
        const cloned = event.request.clone();
        try {
          return await fetch(event.request);
        } catch {
          try {
            const formData = await cloned.formData();
            const title = String(formData.get('title') || '');
            const text = String(formData.get('text') || '');
            const sharedUrl = String(formData.get('url') || '');
            const params = new URLSearchParams();
            if (title) params.set('title', title);
            if (text) params.set('text', text);
            if (sharedUrl) params.set('url', sharedUrl);
            params.set('queued', '1');
            return Response.redirect(buildAbsoluteRedirectUrl('/recibir', params), 303);
          } catch {
            const params = new URLSearchParams({ queued: '1' });
            return Response.redirect(buildAbsoluteRedirectUrl('/recibir', params), 303);
          }
        }
      })()
    );
  }
});
