// =============================================================
//  daily.js — Sfida del giorno.
//
//  Il seed (il "numero di partenza" del generatore casuale) si ricava
//  dalla data UTC: in tutto il mondo, nello stesso giorno UTC, il
//  generatore produce la stessa sequenza di oggetti (forme, dimensioni,
//  colori, inclinazioni).
//  NB: la FISICA può comunque dare risultati leggermente diversi su
//  dispositivi diversi (calcoli in virgola mobile, frame rate): uguali
//  sono gli oggetti, non necessariamente come cadono.
// =============================================================

// Data UTC come testo 'AAAA-MM-GG'
export function utcDateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

// Hash FNV-1a a 32 bit: trasforma un testo in un numero "mescolato"
export function hashString(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function dailySeed(dateKey) {
  return hashString(`dont-fall-daily-${dateKey}`);
}

// Millisecondi alla prossima mezzanotte UTC (= prossima sfida)
export function msUntilNextDaily(now = new Date()) {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return next - now.getTime();
}

export function formatCountdown(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

// 'AAAA-MM-GG' → data leggibile in italiano (es. "2 dic 2026")
export function formatDay(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(document.documentElement.lang === 'en' ? 'en-US' : 'it-IT', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
