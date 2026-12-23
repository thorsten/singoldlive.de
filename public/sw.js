/*
 * Service Worker von SingoldLive: macht die Seite installierbar und hält die Stadt offline bereit
 * (Vorlage: public/sw.js von Singoldtakt, neu ist der Cache für /city).
 * Liegt bewusst außerhalb von Vite in public/, damit sein Scope die ganze Seite ist.
 *
 * - Seiten: erst Netz, offline die zuletzt geladene Fassung (sonst die Startseite; React routet per Pfad)
 * - /favicon.svg: erst Netz, offline aus dem Cache (sonst fehlt das Symbol im Tab)
 * - /build/*: Dateinamen tragen Hashes, also erst Cache
 * - /api/*: erst Netz, offline die letzte Antwort. Wie alt sie ist, sagt generatedAt in der Antwort; die Seite
 *   kennzeichnet sie dann als alten Stand (frontend/src/lib/freshness.ts)
 * - /city/*.json (Manifest, Adressen): erst Netz, offline aus dem Cache. Meldet das Manifest eine neue dataVersion,
 *   wird der Cache der Stadt geleert: Die Kacheln tragen keine Version im Namen
 * - /city/* sonst (Kacheln, Höhenraster terrain/*.dat, Wasserläufe, Standbild): erst Cache
 * - Nachricht { type: 'cache-assets', urls } von der Seite: Programmdateien unter /build, die sie schon geladen hat,
 *   bevor der Service Worker lief. So ist die Seite schon nach dem ersten Besuch ohne Netz zu öffnen
 * - Nachricht { type: 'cache-city' } von der installierten App: alle Dateien aus dem Manifest in den Cache
 * - alles andere (/api/internal/*, fremde Hosts, Bilder und Icons in public/) läuft am Service Worker vorbei
 */
const VERSION = 'v1';
const PAGES = `pages-${VERSION}`;
const ASSETS = `assets-${VERSION}`;
const DATA = `data-${VERSION}`;
const CITY = `city-${VERSION}`;
const CURRENT = [PAGES, ASSETS, DATA, CITY];
const MAX_ASSETS = 80;
const CITY_MANIFEST = '/city/manifest.json';
/** So viele Dateien der Stadt lädt „cache-city“ gleichzeitig */
const CITY_PARALLEL = 4;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(PAGES)
      .then((cache) => cache.addAll(['/', '/favicon.svg']))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => !CURRENT.includes(key)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request, cacheName, fallbackUrl) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = (await cache.match(request)) ?? (fallbackUrl ? await cache.match(fallbackUrl) : undefined);
    if (cached) {
      return cached;
    }
    throw error;
  }
}

async function trim(cache) {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((key) => cache.delete(key)));
}

/** limit: Der Cache der Programmdateien wächst mit jedem Build und wird gekürzt, der Cache der Stadt nicht */
async function cacheFirst(request, cacheName, limit) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) {
    return cached;
  }
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
    if (limit) {
      await trim(cache);
    }
  }
  return response;
}

async function dataVersion(response) {
  if (!response) {
    return null;
  }
  try {
    return (await response.clone().json()).dataVersion ?? null;
  } catch {
    return null;
  }
}

/** Das Manifest der Stadt: erst Netz. Eine neue dataVersion leert den Cache, bevor die Seite die Kacheln holt */
async function cityManifest(request) {
  const cache = await caches.open(CITY);
  try {
    const response = await fetch(request);
    if (response.ok) {
      const before = await dataVersion(await cache.match(CITY_MANIFEST));
      if (before !== null && before !== (await dataVersion(response))) {
        const keys = await cache.keys();
        await Promise.all(keys.map((key) => cache.delete(key)));
      }
      await cache.put(CITY_MANIFEST, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await cache.match(CITY_MANIFEST);
    if (cached) {
      return cached;
    }
    throw error;
  }
}

/** Die ganze Stadt in den Cache: alle Dateien aus dem Manifest, die noch fehlen. Fehler bleiben still, es zählt der nächste Versuch */
async function cacheCity() {
  const cache = await caches.open(CITY);
  let manifest;
  try {
    manifest = await (await cityManifest(new Request(CITY_MANIFEST))).clone().json();
  } catch {
    return;
  }
  const paths = Array.isArray(manifest.files) ? manifest.files.map((file) => `/city/${file.path}`) : [];
  const missing = [];
  for (const path of paths) {
    if (!(await cache.match(path))) {
      missing.push(path);
    }
  }
  const next = async () => {
    for (let path = missing.shift(); path !== undefined; path = missing.shift()) {
      try {
        const response = await fetch(path);
        if (response.ok) {
          await cache.put(path, response);
        }
      } catch {
        return;
      }
    }
  };
  await Promise.all(Array.from({ length: CITY_PARALLEL }, next));
}

/** Programmdateien des ersten Besuchs nachtragen; der Browser hat sie im HTTP-Cache, übertragen wird nichts */
async function cacheAssets(urls) {
  const cache = await caches.open(ASSETS);
  const paths = urls
    .map((url) => new URL(url, self.location.origin))
    .filter((url) => url.origin === self.location.origin && url.pathname.startsWith('/build/'))
    .map((url) => url.pathname);
  for (const path of new Set(paths)) {
    if (!(await cache.match(path))) {
      await cache.add(path).catch(() => undefined);
    }
  }
}

self.addEventListener('message', (event) => {
  const data = event.data ?? {};
  if (data.type === 'cache-city') {
    event.waitUntil(cacheCity());
  } else if (data.type === 'cache-assets' && Array.isArray(data.urls)) {
    event.waitUntil(cacheAssets(data.urls.filter((url) => typeof url === 'string')));
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/internal/')) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, PAGES, '/'));
  } else if (url.pathname === '/favicon.svg') {
    event.respondWith(networkFirst(request, PAGES));
  } else if (url.pathname.startsWith('/build/')) {
    event.respondWith(cacheFirst(request, ASSETS, true));
  } else if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirst(request, DATA));
  } else if (url.pathname === CITY_MANIFEST) {
    event.respondWith(cityManifest(request));
  } else if (url.pathname.startsWith('/city/')) {
    event.respondWith(url.pathname.endsWith('.json') ? networkFirst(request, CITY) : cacheFirst(request, CITY, false));
  }
});
