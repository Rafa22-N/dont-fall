// =============================================================
//  native.js — solo per l'app Android (Capacitor).
//  Nel browser e su iPhone non fa nulla: isNative è false.
//
//  - Pubblicità Google AdMob: un annuncio a schermo intero ogni tanto,
//    SOLO tra una partita e l'altra (mai durante il gioco).
//  - Consenso privacy (GDPR) per chi è in Europa.
// =============================================================

export const isNative = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
export const SITE_URL = 'https://fallivo.vercel.app/';

// ID AdMob. Ora sono quelli di PROVA di Google (annunci finti "Test Ad").
// Quando crei l'app Fallivo in AdMob, metti qui il tuo ID dell'annuncio
// interstitial e imposta ADMOB_LIVE = true (vedi android-app/GUIDA-AAB.md).
const ADMOB = { inter: 'ca-app-pub-3940256099942544/1033173712' };
const ADMOB_LIVE = false;

// Quanto spesso: al massimo un annuncio ogni EVERY partite e mai prima di GAP secondi dal precedente
const EVERY = 3;
const GAP_MS = 120000;

const Ad = isNative && window.Capacitor.Plugins && window.Capacitor.Plugins.AdMob;
let ready = false;
let pending = null;          // funzione da chiamare quando l'annuncio si chiude
let gamesSinceAd = 0;
let lastAdAt = Date.now();   // niente annunci nei primi 2 minuti
let hooks = { onAdStart() {}, onAdEnd() {} };

function load() {
  Ad.prepareInterstitial({ adId: ADMOB.inter, isTesting: !ADMOB_LIVE })
    .then(() => { ready = true; }, () => { ready = false; setTimeout(load, 60000); });
}

function finish() {
  ready = false;
  hooks.onAdEnd();
  const p = pending;
  pending = null;
  if (p) p();
  load();
}

// options: { onAdStart, onAdEnd, onPrivacyRequired }
export function setupAds(options) {
  hooks = { ...hooks, ...options };
  if (!Ad) return;
  Ad.addListener('interstitialAdDismissed', finish);
  Ad.addListener('interstitialAdFailedToShow', finish);
  (async () => {
    try {
      await Ad.initialize({});
      // consenso GDPR (UMP): il modulo appare solo dove è obbligatorio
      let info = await Ad.requestConsentInfo();
      if (info.isConsentFormAvailable && info.status === 'REQUIRED') info = await Ad.showConsentForm();
      if (info.privacyOptionsRequirementStatus === 'REQUIRED' && options.onPrivacyRequired) options.onPrivacyRequired();
      if (info.canRequestAds) load();
    } catch { /* senza pubblicità il gioco funziona lo stesso */ }
  })();
}

// Chi è in Europa deve poter cambiare il consenso: pulsante nelle Impostazioni
export function showAdPrivacy() {
  if (Ad) Ad.showPrivacyOptionsForm().catch(() => {});
}

// Da chiamare a ogni fine partita
export function countGame() {
  gamesSinceAd++;
}

// Tra una partita e l'altra: forse un annuncio, poi next()
export function betweenGames(next) {
  if (!Ad || !ready || pending || gamesSinceAd < EVERY || Date.now() - lastAdAt < GAP_MS) { next(); return; }
  gamesSinceAd = 0;
  lastAdAt = Date.now();
  pending = next;
  hooks.onAdStart();
  Ad.showInterstitial().catch(finish);
}

// Tasto Indietro di Android e app in background
export function setupAppEvents({ onBack, onPause }) {
  const CapApp = isNative && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  if (!CapApp) return;
  CapApp.addListener('backButton', () => { if (!pending) onBack(() => CapApp.exitApp()); });
  CapApp.addListener('pause', onPause);
}
