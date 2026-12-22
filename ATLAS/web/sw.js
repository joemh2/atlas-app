// Keeps the ATLAS app available offline. Your data and the AI are never cached here.
const V = 'atlas-4.10.0';
const SHELL = ['./', 'index.html', 'app.css', 'hud.css', 'holo.css', 'type.css', 'cinema.css', 'meridian.css', 'fonts/atlas-serif-400.woff', 'fonts/atlas-serif-400i.woff', 'fonts/atlas-serif-600.woff', 'fonts/atlas-sans-300.woff', 'fonts/atlas-sans-400.woff', 'fonts/atlas-sans-500.woff', 'fonts/atlas-code-400.woff', 'manifest.webmanifest',
  'js/app.js', 'js/api.js', 'js/brain.js', 'js/calc.js', 'js/core.js', 'js/food.js', 'js/boot.js', 'js/icons.js', 'js/palette.js', 'js/mods.js', 'js/bg.js', 'js/native.js', 'js/qr.js', 'js/remote.js', 'js/settings.js', 'js/skills.js', 'js/store.js', 'js/ui.js', 'js/util.js', 'js/views.js', 'js/voice.js', 'js/ambient.js', 'js/solo.js', 'js/money.js', 'js/sky.js', 'js/dots.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname === '/cert') return;
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(V).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(cs => (cs[0] ? cs[0].focus() : self.clients.openWindow('./'))));
});
