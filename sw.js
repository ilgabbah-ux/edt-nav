// EDT Nav: app sempre disponibile offline + mappe già viste salvate sul telefono
const APP = 'edt-nav-app-v88';
const TILES = 'edt-nav-tiles-v1';
const MUSIC = 'edt-nav-musica-v1'; // canzoni: memoria a parte, mai cancellate per far posto alle mappe
const MAX_TILES = 8000; // mappe vettoriali e rilievo: qualche centinaio di MB al massimo
const SHELL = ['./', './index.html', './mappa.js?v=23', './difficolta.js?v=24', './percorso.js?v=26', './musica.js?v=9', './profili/moto-off-facile.brf', './profili/moto-off-medio.brf', './profili/moto-off-hard.brf', './manifest.json', './icon-192.png', './icon-512.png',
  'https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/4.7.1/maplibre-gl.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/4.7.1/maplibre-gl.min.css'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
// sposto le canzoni già salvate dalla memoria delle mappe a quella della musica
async function moveMusic() {
  const t = await caches.open(TILES), m = await caches.open(MUSIC);
  for (const k of await t.keys()) if (/\/musica\//.test(k.url)) { const r = await t.match(k); if (r) await m.put(k.url, r); await t.delete(k); }
}
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('edt-nav-app') && k !== APP).map(k => caches.delete(k))))
    .then(() => moveMusic().catch(() => {})).then(() => self.clients.claim())));

// tasselli mappa: cache prima, poi rete (funzionano anche senza campo una volta visti)
const isMusic = u => /edt-nav\/musica\//.test(u);
const isTile = u => /edt-nav\/grade\/|openfreemap\.org\/planet\/.+\.pbf|openfreemap\.org\/fonts|elevation-tiles-prod|opentopomap\.org|tile\.openstreetmap\.org|arcgisonline\.com|tile-cyclosm|waymarkedtrails/.test(u);

async function trim() {
  const c = await caches.open(TILES);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await c.delete(keys[i]);
}
let trimT = null, puts = 0;
const tileCache = caches.open(TILES), musicCache = caches.open(MUSIC);

self.addEventListener('fetch', e => {
  const u = e.request.url;
  if (e.request.method !== 'GET') return;
  if (u.includes('/radio-edt/')) return;   // Radio EDT in diretta: la gestisce il browser (serve il salto al punto giusto del pezzo, niente copie)
  if (isMusic(u) || isTile(u)) {
    e.respondWith((isMusic(u) ? musicCache : tileCache).then(async c => {
      const hit = await c.match(u);
      if (hit) return hit;
      try {
        // le canzoni le scarico intere (non a pezzi) così restano sul telefono
        const r = await fetch(/\/musica\//.test(u) ? u : e.request);
        if (r.ok && r.status === 200) { c.put(u, r.clone()); if (!isMusic(u) && ++puts % 300 === 0) { clearTimeout(trimT); trimT = setTimeout(trim, 20000); } }
        return r;
      } catch (err) { return new Response('', { status: 504 }); }
    }));
    return;
  }
  // app e elenco tasselli (planet): rete se risponde in fretta, altrimenti copia salvata.
  // Col campo debole in montagna non aspetto più di 3 s: apro la copia e la versione nuova si salva quando arriva.
  const same = u.startsWith(self.location.origin);
  const keep = same || u.includes('cdnjs') || u.includes('fonts.g') || u.endsWith('openfreemap.org/planet');
  const nav = e.request.mode === 'navigate';
  const net = fetch(same ? new Request(u, { cache: 'no-cache', credentials: 'same-origin' }) : e.request).then(r => {
    if (r.ok && keep) { const cp = r.clone(); caches.open(APP).then(c => c.put(e.request, cp)); }
    return r;
  });
  if (!keep) { e.respondWith(net.catch(() => Response.error())); return; } // servizi esterni (server, ricerca, meteo...): l'errore arriva all'app come errore di rete
  const saved = () => caches.match(e.request, { ignoreSearch: nav }).then(r => r || (nav ? caches.match('./index.html') : null));
  e.respondWith(new Promise(resolve => {
    let done = false;
    const give = r => { if (!done && r) { done = true; resolve(r); } };
    const t = setTimeout(() => saved().then(give), 3000);
    net.then(r => { clearTimeout(t); give(r); })
      .catch(() => { clearTimeout(t); saved().then(r => { if (r) give(r); else if (!done) { done = true; resolve(Response.error()); } }); });
  }));
  e.waitUntil(net.catch(() => {}));
});

// tocco sull'avviso del giro: apro (o porto davanti) EDT Nav
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    const c = cs.find(x => x.url.startsWith(self.registration.scope));
    return c ? c.focus() : self.clients.openWindow(self.registration.scope);
  }));
});
