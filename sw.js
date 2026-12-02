// =============================================================
//  sw.js — Service Worker: fa funzionare il gioco OFFLINE.
//
//  Un service worker è uno script che il browser tiene "in mezzo"
//  tra la pagina e la rete. Alla prima visita salva nella cache tutti
//  i file del gioco; dalle volte successive li prende dalla cache,
//  quindi il gioco si apre anche senza connessione.
//
//  VERSIONE e ELENCO FILE qui sotto li scrive tools/build_sw.py:
//  dopo aver modificato il gioco lancia  python tools/build_sw.py
//  così la versione cambia e i giocatori ricevono l'aggiornamento.
// =============================================================

// >>> GENERATO DA tools/build_sw.py — NON MODIFICARE A MANO
const VERSION = '96fd63e6eb';
const FILES = [
  './',
  './assets/background.webp',
  './assets/badges/combo-master.webp',
  './assets/badges/daily-player.webp',
  './assets/badges/first-tower.webp',
  './assets/badges/getting-higher.webp',
  './assets/badges/legendary-builder.webp',
  './assets/badges/locked.webp',
  './assets/badges/perfectionist.webp',
  './assets/badges/persistent.webp',
  './assets/badges/sky-builder.webp',
  './assets/badges/tower-master.webp',
  './assets/icons-app/apple-touch-icon.png',
  './assets/icons-app/favicon-32.png',
  './assets/icons-app/icon-192.png',
  './assets/icons-app/icon-512.png',
  './assets/icons-app/icon-maskable-512.png',
  './assets/icons/achievements.webp',
  './assets/icons/daily.webp',
  './assets/icons/home.webp',
  './assets/icons/lock.webp',
  './assets/icons/motion.webp',
  './assets/icons/pause.webp',
  './assets/icons/play.webp',
  './assets/icons/record.webp',
  './assets/icons/retry.webp',
  './assets/icons/settings.webp',
  './assets/icons/share.webp',
  './assets/icons/sound.webp',
  './assets/icons/themes.webp',
  './assets/icons/vibration.webp',
  './assets/logo.webp',
  './assets/platform.webp',
  './assets/themes/cotton/background.webp',
  './assets/themes/cotton/platform.webp',
  './assets/themes/galaxy/background.webp',
  './assets/themes/galaxy/platform.webp',
  './assets/themes/mint/background.webp',
  './assets/themes/mint/platform.webp',
  './assets/themes/ocean/background.webp',
  './assets/themes/ocean/platform.webp',
  './assets/themes/sunset/background.webp',
  './assets/themes/sunset/platform.webp',
  './index.html',
  './js/achievements.js',
  './js/audio.js',
  './js/config.js',
  './js/daily.js',
  './js/haptics.js',
  './js/i18n.js',
  './js/main.js',
  './js/native.js',
  './js/online.js',
  './js/particles.js',
  './js/physics.js',
  './js/pieces.js',
  './js/progress.js',
  './js/render.js',
  './js/rng.js',
  './js/scoring.js',
  './js/storage.js',
  './js/themes.js',
  './js/ui.js',
  './manifest.webmanifest',
  './style.css',
  './vendor/fonts/fredoka-latin.woff2',
  './vendor/matter.min.js',
];
// <<< FINE PARTE GENERATA

const CACHE = `dontfall-${VERSION}`;

// 1. Installazione: scarica e salva tutti i file della nuova versione
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
  // Si attiva subito, senza aspettare: la pagina poi si ricarica da sola
  // quando il giocatore è nel menu (vedi main.js), mai a metà partita
  self.skipWaiting();
});

// 2. Attivazione: cancella le cache delle versioni precedenti
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('dontfall-') && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// La pagina chiede di attivare subito la versione in attesa
self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

// 3. Ogni richiesta: prima la cache, poi la rete
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // risorse esterne: decide il browser
  if (url.pathname.includes('/api/')) return;       // classifica online: sempre dalla rete

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // ignoreSearch: "index.html?v=2" usa la stessa copia di "index.html"
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const response = await fetch(req);
      if (response.ok && response.type === 'basic') cache.put(req, response.clone());
      return response;
    } catch (err) {
      // offline e file non in cache: per le pagine mostriamo comunque il gioco
      if (req.mode === 'navigate') {
        const shell = await cache.match('./');
        if (shell) return shell;
      }
      throw err;
    }
  })());
});
