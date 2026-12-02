// =============================================================
//  online.js — classifica mondiale (parla con api/leaderboard.js).
//  Se manca la connessione il gioco funziona lo stesso: il punteggio
//  viene inviato la prossima volta che si è online.
// =============================================================

// Nell'app Android il gioco è dentro l'app (non su fallivo.vercel.app):
// lì serve l'indirizzo completo del server
const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const API = NATIVE ? 'https://fallivo.vercel.app/api/leaderboard' : 'api/leaderboard';
const TIMEOUT = 6000;

async function call(options = {}, query = '') {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const res = await fetch(API + query, { ...options, signal: ctrl.signal, cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || `errore ${res.status}`), { status: res.status });
    return data;
  } finally {
    clearTimeout(timer);
  }
}

// I primi 50 e la posizione del giocatore → { entries, me }
export function fetchTop(id) {
  return call({}, `?id=${encodeURIComponent(id)}`);
}

function post(body) {
  return call({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

// Inizio partita: il server dà un biglietto (anti-trucchi) → stringa o null se offline
export function startTicket(id) {
  return post({ action: 'start', id }).then((d) => d.ticket || null).catch(() => null);
}

// Invia il punteggio di una partita con il suo biglietto
// (il server tiene solo il più alto). Senza score cambia solo il nickname.
export function submitScore({ id, nick, ticket, score, placed, perfects }) {
  return post(score === undefined ? { id, nick } : { id, nick, ticket, score, placed, perfects });
}

// Nickname valido? 2-16 caratteri: lettere, numeri, spazio, _ - .
export function cleanNick(text) {
  const n = String(text || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (n.length < 2 || n.length > 16) return null;
  return /^[\p{L}\p{N} _.\-]+$/u.test(n) ? n : null;
}
