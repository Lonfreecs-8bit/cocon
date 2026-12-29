// Changer ce numéro à chaque mise à jour des fichiers.
const CACHE = 'cocon-v14';
const PHOTOS = 'cocon-fonds'; // les photos ne sont gardées qu'une fois vues, et survivent aux mises à jour
const FILES = ['./', 'index.html', 'ailleurs.html', 'style.css', 'app.js', 'timer.js', 'stats.js', 'sounds.js', 'links.js', 'rooms.js', 'habits.js', 'merge.js', 'account.js', 'group.js', 'groupview.js', 'face.js', 'themes.js', 'music.js', 'paper.js', 'polices/doux.woff2', 'polices/bulle.woff2', 'polices/serif.woff2', 'polices/fin.woff2', 'polices/sport.woff2', 'polices/large.woff2', 'polices/digital.woff2', 'polices/main.woff2', 'clock.woff2', 'cocon-evasee.woff2', 'text.woff2', 'collines.svg', 'manifest.json', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
// Le préfixe compte : tous tes sites github.io partagent les mêmes caches.
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('cocon-') && k !== CACHE && k !== PHOTOS).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const photo = e.request.url.startsWith(new URL('fonds/', self.registration.scope).href);
  e.respondWith(caches.open(photo ? PHOTOS : CACHE).then(async c => {
    const known = await c.match(e.request, { ignoreSearch: true });
    if (known) return known;
    const fresh = await fetch(e.request);
    if (photo && fresh.ok) e.waitUntil(c.put(e.request, fresh.clone()).catch(() => {}));
    return fresh;
  }));
});
