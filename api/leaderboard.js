// =============================================================
//  api/leaderboard.js — classifica ONLINE (funzione di Vercel).
//
//  Gira sul server di Vercel, non nel browser. I dati stanno in un
//  piccolo database Redis (Upstash), collegato al progetto da Vercel:
//  le variabili KV_REST_API_URL e KV_REST_API_TOKEN le aggiunge Vercel.
//
//  GET  /api/leaderboard?id=...              → i primi 50 + la tua posizione
//  POST { action:'start', id }               → biglietto per una nuova partita
//  POST { id, nick }                         → cambia solo il nickname
//  POST { id, nick, ticket, score, placed, perfects }
//       → salva il punteggio di QUELLA partita, solo se è il TUO MIGLIORE.
//
//  Anti-trucchi: ogni partita classica chiede un biglietto all'inizio.
//  Il server segna l'ora di partenza con il SUO orologio (quello del
//  telefono si può truccare). A fine partita il punteggio è accettato
//  solo con il biglietto (valido una volta sola) e solo se è possibile
//  nel tempo passato: ogni oggetto ha bisogno di un minimo di tempo per
//  comparire, essere lasciato e posarsi.
// =============================================================

const TOP = 50;
const K = {
  board: 'fallivo:lb',        // classifica ordinata: giocatore → punteggio
  nick: 'fallivo:nick',       // giocatore → nickname
  meta: 'fallivo:meta',       // giocatore → { placed, perfects, date }
  game: 'fallivo:game:',      // biglietto → { id, t } (ora di inizio in ms)
};
const LIMITS = {
  POINTS_PER_PIECE: 8,        // perfect (2) × moltiplicatore massimo (4)
  SEC_PER_PIECE: 0.6,         // un oggetto non si può posare più in fretta di così (in media)
  FREE_PIECES: 3,             // margine per i primi oggetti
  MAX_PLACED: 5000,
  GAME_DAYS: 14,              // una partita si può inviare fino a 2 settimane dopo (es. eri offline)
};

// Le app (Android) chiamano da un'altra origine: servono gli header CORS
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

// Un comando Redis tramite l'API REST di Upstash (più comandi insieme = pipeline)
async function redis(commands) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error('database non configurato');
  const res = await fetch(`${url}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  if (!res.ok) throw new Error(`redis ${res.status}`);
  const out = await res.json();
  return out.map((r) => r.result);
}

function validId(id) {
  return typeof id === 'string' && /^[a-z0-9]{16,40}$/.test(id);
}

// Nickname: 2-16 caratteri, lettere (anche accentate), numeri, spazio, _ - .
function cleanNick(nick) {
  if (typeof nick !== 'string') return null;
  const n = nick.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (n.length < 2 || n.length > 16) return null;
  if (!/^[\p{L}\p{N} _.\-]+$/u.test(n)) return null;
  return n;
}

function int(v) {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : -1;
}

function newTicket() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return JSON.parse(raw || '{}');
}

async function top(id) {
  const cmds = [['ZREVRANGE', K.board, 0, TOP - 1, 'WITHSCORES']];
  if (validId(id)) cmds.push(['ZREVRANK', K.board, id], ['ZSCORE', K.board, id]);
  const [flat, rank, myScore] = await redis(cmds);
  const ids = [];
  for (let i = 0; i < flat.length; i += 2) ids.push({ id: flat[i], score: Number(flat[i + 1]) });
  let names = [];
  if (ids.length) [names] = await redis([['HMGET', K.nick, ...ids.map((e) => e.id)]]);
  const entries = ids.map((e, i) => ({
    rank: i + 1,
    nick: names[i] || '???',
    score: e.score,
    me: e.id === id,
  }));
  const me = rank === null || rank === undefined ? null : { rank: rank + 1, score: Number(myScore) };
  return { entries, me };
}

// Inizio partita: biglietto con l'ora del server
async function start(b, res) {
  if (!validId(b.id)) return res.status(400).json({ error: 'dati non validi' });
  const [ok] = await redis([['SET', `fallivo:rls:${b.id}`, '1', 'NX', 'EX', 1]]);
  if (ok !== 'OK') return res.status(429).json({ error: 'troppe richieste' });
  const ticket = newTicket();
  await redis([['SET', K.game + ticket, JSON.stringify({ id: b.id, t: Date.now() }), 'EX', LIMITS.GAME_DAYS * 86400]]);
  return res.status(200).json({ ticket });
}

// Il punteggio è possibile nel tempo passato dall'inizio della partita?
function plausible(game, score, placed, perfects) {
  if (score < 0 || placed < 0 || perfects < 0 || perfects > placed || placed > LIMITS.MAX_PLACED) return false;
  if (score > placed * LIMITS.POINTS_PER_PIECE) return false;
  const seconds = (Date.now() - game.t) / 1000;
  return placed <= LIMITS.FREE_PIECES + seconds / LIMITS.SEC_PER_PIECE;
}

async function submit(b, res) {
  const nick = cleanNick(b.nick);
  if (!validId(b.id) || !nick) return res.status(400).json({ error: 'dati non validi' });

  // massimo una richiesta ogni 2 secondi per giocatore
  const [ok] = await redis([['SET', `fallivo:rl:${b.id}`, '1', 'NX', 'EX', 2]]);
  if (ok !== 'OK') return res.status(429).json({ error: 'troppe richieste' });

  const cmds = [['HSET', K.nick, b.id, nick]];
  if (b.score !== undefined) {
    const score = int(b.score);
    const placed = int(b.placed);
    const perfects = int(b.perfects);
    if (typeof b.ticket !== 'string' || !/^[a-f0-9]{32}$/.test(b.ticket)) {
      return res.status(400).json({ error: 'partita non valida' });
    }
    // GETDEL: il biglietto vale una volta sola
    const [raw] = await redis([['GETDEL', K.game + b.ticket]]);
    let game = null;
    try { game = JSON.parse(raw); } catch { game = null; }
    if (!game || game.id !== b.id) return res.status(400).json({ error: 'partita non valida' });
    if (!plausible(game, score, placed, perfects)) return res.status(400).json({ error: 'punteggio non valido' });
    if (score > 0) {
      // GT: aggiorna solo se il nuovo punteggio è più alto del precedente
      cmds.push(['ZADD', K.board, 'GT', score, b.id]);
      cmds.push(['HSET', K.meta, b.id, JSON.stringify({ placed, perfects, date: new Date().toISOString() })]);
    }
  }
  await redis(cmds);
  return res.status(200).json(await top(b.id));
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
  try {
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method === 'GET') {
      const url = new URL(req.url, 'http://x');
      return res.status(200).json(await top(url.searchParams.get('id')));
    }
    if (req.method === 'POST') {
      const b = await readBody(req);
      if (b && b.action === 'start') return await start(b, res);
      return await submit(b || {}, res);
    }
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return res.status(405).json({ error: 'metodo non permesso' });
  } catch (err) {
    return res.status(503).json({ error: 'classifica non disponibile' });
  }
};
