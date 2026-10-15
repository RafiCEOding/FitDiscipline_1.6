/* FitDiscipline - Service Worker
 *
 * TUJUAN (sesuai BLUEPRINT-PWA.md §9):
 *  1. Cache app shell + model + WASM -> app jalan offline & inferensi on-device.
 *  2. Register Background Sync -> kirim sesi ke Laragon saat online.
 *  3. TIDAK ada push notification, TIDAK ada alarm, TIDAK ada scheduling background.
 *     (§5: in-app reminder murni UI, kartu pengingat di Home)
 *
 * Catatan penting: file ini di-root (public/sw.js) supaya path-nya '/' stabil
 * dan tidak ikut di-bundle oleh Vite.
 */

const VERSION = 'v1';
const SHELL_CACHE = `fit-shell-${VERSION}`;
const ASSET_CACHE = `fit-assets-${VERSION}`;
const SYNC_TAG = 'fit-sync-sessions';

/**
 * BASE didapat dari scope registrasi (hosting Laragon = '/fitdiscipline-app/',
 * dev/preview root = '/'). Dengan begitu file ini bekerja di semua lokasi
 * tanpa perlu diedit ulang saat pindah hosting.
 */
function scopeBase() {
  try {
    const p = new URL(self.registration.scope).pathname.replace(/\/$/, '');
    return p === '' ? '' : p;
  } catch {
    return '';
  }
}
const BASE = scopeBase();

/** App shell minimum supaya app bisa dibuka tanpa jaringan. */
const SHELL_ASSETS = [
  `${BASE}/`,
  `${BASE}/index.html`,
  `${BASE}/manifest.webmanifest`,
  `${BASE}/icons/icon-192.png`,
  `${BASE}/icons/icon-512.png`,
];

/** Aset berat: hanya di-cache setelah berhasil dimuat (strategy: cache-first). */
const HEAVY_ASSETS = [
  `${BASE}/models/pose_landmarker_lite.task`,
  `${BASE}/mediapipe/wasm/vision_wasm_internal.js`,
  `${BASE}/mediapipe/wasm/vision_wasm_internal.wasm`,
  `${BASE}/mediapipe/wasm/vision_wasm_module_internal.js`,
  `${BASE}/mediapipe/wasm/vision_wasm_module_internal.wasm`,
  `${BASE}/mediapipe/wasm/vision_wasm_nosimd_internal.js`,
  `${BASE}/mediapipe/wasm/vision_wasm_nosimd_internal.wasm`,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL_CACHE);
      await shell.addAll(SHELL_ASSETS);
      // Aset berat di-cache best-effort: jangan gagalkan install kalau salah satu gagal.
      const assets = await caches.open(ASSET_CACHE);
      await Promise.allSettled(HEAVY_ASSETS.map((url) => assets.add(url)));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL_CACHE, ASSET_CACHE]);
      const names = await caches.keys();
      await Promise.all(names.filter((n) => !keep.has(n)).map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Aset berat (model + WASM): cache-first, supaya offline & hemat bandwidth.
  if (HEAVY_ASSETS.includes(url.pathname)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // Navigasi: network-first dengan fallback ke app shell (off-friendly).
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstWithShell(request));
    return;
  }

  // Aset lain (JS/CSS/img): stale-while-revalidate.
  event.respondWith(staleWhileRevalidate(request));
});

/* ------------------------------------------------------------------ */
/* Background Sync: kirim sesi pending dari IndexedDB ke Laragon        */
/* Sinkronisasi baca/tulis IndexedDB dilakukan oleh halaman (index.html) */
/* via postMessage, agar tidak perlu Dexie di worker.                    */
/* ------------------------------------------------------------------ */
self.addEventListener('sync', (event) => {
  if (event.tag === SYNC_TAG) {
    event.waitUntil(notifyClients({ type: 'RUN_SYNC' }));
  }
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (data.type === 'REGISTER_SYNC') {
    event.waitUntil(registerSync());
  }
});

async function registerSync() {
  try {
    const reg = await self.registration;
    if ('sync' in reg) {
      await reg.sync.register(SYNC_TAG);
    }
  } catch (err) {
    // Sync API tidak tersedia (mis. Firefox/iOS) -> halaman akan fallback
    // sync manual saat app dibuka. Tidak fatal.
    console.warn('[sw] background sync tidak terdaftar:', err);
  }
}

async function notifyClients(message) {
  const clients = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
  for (const client of clients) {
    client.postMessage(message);
  }
}

/* ---------------------------- strategies ---------------------------- */

async function cacheFirst(request) {
  const cache = await caches.open(ASSET_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

async function networkFirstWithShell(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(`${BASE}/index.html`, res.clone());
    return res;
  } catch {
    const shell = await cache.match(`${BASE}/index.html`);
    if (shell) return shell;
    return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(SHELL_CACHE);
  const hit = await cache.match(request);
  const network = fetch(request)
    .then((res) => {
      if (res.ok) cache.put(request, res.clone());
      return res;
    })
    .catch(() => hit ?? Response.error());
  return hit ?? network;
}
