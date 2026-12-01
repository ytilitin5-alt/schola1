const VERSION = 'v9.0.0';
const CACHE_APP = `schedule-7v-app-${VERSION}`;
const CACHE_RUNTIME = `schedule-7v-rt-${VERSION}`;
const APP_ASSETS = ['./', './index.html', './manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_APP);
    await Promise.all(APP_ASSETS.map(async (url) => {
      try { await cache.add(new Request(url, { cache: 'reload' })); } catch (_) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => (k === CACHE_APP || k === CACHE_RUNTIME) ? null : caches.delete(k)));
    if (self.registration.navigationPreload) {
      try { await self.registration.navigationPreload.enable(); } catch (_) {}
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // ЖЕСТКАЯ БЛОКИРОВКА: пропускаем только запросы к нашему домену
  if (url.origin !== self.location.origin) {
    // Если пытаемся пойти во внешний интернет — просто отдаем пустой ответ (или ошибку)
    if (req.mode === 'navigate') {
       event.respondWith(new Response('Нет доступа к интернету', { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' }}));
    }
    return; 
  }

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_APP);
      const cached = (await cache.match('./index.html')) || (await cache.match('./'));
      const network = fetch(req).then(async (res) => {
        if (res && res.ok) {
          const copy = res.clone();
          cache.put('./index.html', copy).catch(() => {});
        }
        return res;
      }).catch(() => null);
      if (cached) { event.waitUntil(network); return cached; }
      const fresh = await network;
      return fresh || new Response('Офлайн', { status: 503 });
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(req);
    if (cached) return cached;
    try {
      const res = await fetch(req);
      if (res && res.ok && res.type === 'basic') {
        const cache = await caches.open(CACHE_RUNTIME);
        cache.put(req, res.clone()).catch(() => {});
      }
      return res;
    } catch (_) {
      return new Response('', { status: 504 });
    }
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});