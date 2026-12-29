// Changer ce numéro à chaque mise à jour des fichiers.
const CACHE = 'cocon-v10';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'timer.js', 'stats.js', 'sounds.js', 'links.js', 'rooms.js', 'habits.js', 'merge.js', 'account.js', 'group.js', 'groupview.js', 'clock.woff2', 'display.woff2', 'text.woff2', 'collines.svg', 'manifest.json', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
// Le préfixe compte : tous tes sites github.io partagent les mêmes caches.
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('cocon-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
