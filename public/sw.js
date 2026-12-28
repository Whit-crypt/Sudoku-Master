/* Versioned, same-origin app-shell cache. Bump CACHE_VERSION for every release. */
const CACHE_VERSION = 'sudoku-master-shell-v5';
const APP_SHELL = ['/', '/index.html', '/offline.html', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-maskable-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    await cache.addAll(APP_SHELL);
    // Pre-cache the hashed production JS/CSS and any self-hosted font URLs referenced by CSS.
    const html = await fetch('/index.html', { cache: 'no-store' });
    if (html.ok) {
      const markup = await html.text();
      const paths = [...markup.matchAll(/(?:src|href)=[\"'](\/[^\"']+)[\"']/g)].map((m) => m[1]);
      for (const path of paths) {
        try {
          const response = await fetch(path, { cache: 'no-store' });
          if (!response.ok || response.type !== 'basic') continue;
          await cache.put(path, response.clone());
          if (path.endsWith('.css')) {
            const css = await response.text();
            const fonts = [...css.matchAll(/url\([\"']?(\/[^)\"']+)[\"']?\)/g)].map((m) => m[1]);
            await Promise.all(fonts.map(async (font) => {
              try { const asset = await fetch(font, { cache: 'no-store' }); if (asset.ok && asset.type === 'basic') await cache.put(font, asset); } catch { /* Optional asset. */ }
            }));
          }
        } catch { /* A missing optional shell asset should not prevent installation. */ }
      }
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith('sudoku-master-') && name !== CACHE_VERSION).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request);
        const cache = await caches.open(CACHE_VERSION);
        cache.put('/index.html', fresh.clone()).catch(() => {});
        return fresh;
      } catch {
        return (await caches.match(request)) || (await caches.match('/index.html')) || (await caches.match('/offline.html'));
      }
    })());
    return;
  }

  // Cache only the static app shell/assets. Never cache arbitrary future API or user data.
  const isStaticAsset = url.pathname.startsWith('/assets/') ||
    /\.(?:css|js|mjs|woff2?|ttf|png|svg|ico|webmanifest|html)$/.test(url.pathname);
  if (!isStaticAsset) return;

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && response.type === 'basic') {
        const cache = await caches.open(CACHE_VERSION);
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch {
      return new Response('', { status: 503, statusText: 'Offline' });
    }
  })());
});
