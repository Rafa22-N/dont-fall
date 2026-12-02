// =============================================================
//  online.js — classifica mondiale (parla con api/leaderboard.js).
//  Se manca la connessione il gioco funziona lo stesso: il punteggio
//  viene inviato la prossima volta che si è online.
// =============================================================

const API = 'api/leaderboard';
const TIMEOUT = 6000;

async function call(options = {}, query = '') {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const res = await fetch(API + query, { ...options, signal: ctrl.signal, cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `errore ${res.status}`);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

// I primi 50 e la posizione del giocatore → { entries, me }
export function fetchTop(id) {
  return call({}, `?id=${encodeURIComponent(id)}`);
}

// Invia il miglior punteggio (il server tiene solo il più alto)
export function submitScore({ id, nick, score, placed, perfects }) {
  return call({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, nick, score, placed, perfects }),
  });
}

// Nickname valido? 2-16 caratteri: lettere, numeri, spazio, _ - .
export function cleanNick(text) {
  const n = String(text || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (n.length < 2 || n.length > 16) return null;
  return /^[\p{L}\p{N} _.\-]+$/u.test(n) ? n : null;
}
