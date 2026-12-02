// =============================================================
//  api/leaderboard.js — classifica ONLINE (funzione di Vercel).
//
//  Gira sul server di Vercel, non nel browser. I dati stanno in un
//  piccolo database Redis (Upstash), collegato al progetto da Vercel:
//  le variabili KV_REST_API_URL e KV_REST_API_TOKEN le aggiunge Vercel.
//
//  GET  /api/leaderboard?id=...  → i primi 50 + la tua posizione
//  POST /api/leaderboard          → { id, nick, score, placed, perfects }
//       salva il punteggio solo se è il TUO MIGLIORE.
// =============================================================

const TOP = 50;
const K = {
  board: 'fallivo:lb',        // classifica ordinata: giocatore → punteggio
  nick: 'fallivo:nick',       // giocatore → nickname
  meta: 'fallivo:meta',       // giocatore → { placed, perfects, date }
};
const MAX_POINTS_PER_PIECE = 8; // perfect (2) × moltiplicatore massimo (4)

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

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      const url = new URL(req.url, 'http://x');
      return res.status(200).json(await top(url.searchParams.get('id')));
    }

    if (req.method === 'POST') {
      const b = await readBody(req);
      const nick = cleanNick(b.nick);
      const score = int(b.score);
      const placed = int(b.placed);
      const perfects = int(b.perfects);
      if (!validId(b.id) || !nick) return res.status(400).json({ error: 'dati non validi' });
      // controlli di buon senso: niente punteggi impossibili
      if (score < 0 || placed < 0 || perfects < 0 || perfects > placed || placed > 5000
        || score > placed * MAX_POINTS_PER_PIECE) {
        return res.status(400).json({ error: 'punteggio non valido' });
      }

      // massimo una richiesta ogni 2 secondi per giocatore
      const [ok] = await redis([['SET', `fallivo:rl:${b.id}`, '1', 'NX', 'EX', 2]]);
      if (ok !== 'OK') return res.status(429).json({ error: 'troppe richieste' });

      const cmds = [['HSET', K.nick, b.id, nick]];
      if (score > 0) {
        // GT: aggiorna solo se il nuovo punteggio è più alto del precedente
        cmds.push(['ZADD', K.board, 'GT', score, b.id]);
        cmds.push(['HSET', K.meta, b.id, JSON.stringify({ placed, perfects, date: new Date().toISOString() })]);
      }
      await redis(cmds);
      return res.status(200).json(await top(b.id));
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'metodo non permesso' });
  } catch (err) {
    return res.status(503).json({ error: 'classifica non disponibile' });
  }
};
