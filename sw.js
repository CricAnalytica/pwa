// CricAnalytica phone app: keeps the app's files for offline use. It still shows any push the desktop app sends as a
// notification (and keeps it in db.js), though the desktop app stopped sending pushes in version 2.0.
importScripts('db.js');

// Change this with VERSION in app.js on every release: a phone only knows there's a new version when this file changes.
const CACHE = 'cricanalytica-2.7.1';
const SHELL = ['./', 'index.html', 'app.js', 'predict.js', 'predict-test.js', 'engine.js', 'model.json', 'facts.json', 'blind.json', 'odi.json', 'odi-blind.json', 'tests.json', 'pair.js', 'sync.js', 'db.js', 'style.css', 'manifest.webmanifest', 'fonts/barlow-400.woff2', 'fonts/barlow-500.woff2', 'fonts/barlow-600.woff2', 'fonts/barlow-700.woff2', 'fonts/barlow-condensed-700.woff2', 'icons/icon-192.png', 'icons/apple-touch-icon.png', 'icons/badge-96.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// The app's own files: fresh from the network when there is one, the saved copy when not. Nothing else is touched.
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // no-cache: ask the server each time, or old and new files can be mixed for ten minutes after a release
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});

// Every push must show a notification (iPhone stops delivering to apps that don't).
self.addEventListener('push', (e) => {
  let a;
  try { a = e.data.json(); } catch (_) { a = { title: 'CricAnalytica', body: e.data ? e.data.text() : '' }; }
  a.id = a.id || String(Date.now());
  a.at = a.at || Date.now();
  e.waitUntil(Promise.all([
    CricDB.add(a).catch(() => undefined),
    self.registration.showNotification(a.title || 'CricAnalytica', {
      body: a.body || '', tag: a.id, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', data: { id: a.id }, timestamp: a.at
    }),
    self.clients.matchAll({ type: 'window' }).then((cs) => cs.forEach((c) => c.postMessage({ type: 'new', id: a.id })))
  ]));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const id = (e.notification.data && e.notification.data.id) || '';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs[0];
    if (c) { c.postMessage({ type: 'open', id }); return c.focus(); }
    return self.clients.openWindow('./?a=' + encodeURIComponent(id));
  }));
});
