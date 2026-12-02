// =============================================================
//  storage.js — salvataggio in localStorage con schema versionato.
//
//  Tutti i dati stanno in UN oggetto con un numero di versione.
//  Quando si aggiungono campi si alza SAVE_VERSION e si aggiunge un
//  passo in migrate(): i salvataggi vecchi vengono aggiornati senza
//  perdere nulla. sanitize() poi controlla ogni campo, così dati
//  mancanti o corrotti non possono bloccare il gioco.
// =============================================================
import { STORAGE_KEYS, DEFAULT_SETTINGS } from './config.js';

export const SAVE_VERSION = 2;
export const LEADERBOARD_SIZE = 10;
export const DAILY_KEEP_DAYS = 60; // risultati giornalieri conservati

export function defaults() {
  return {
    version: SAVE_VERSION,
    best: 0,                       // record della modalità classica
    settings: { ...DEFAULT_SETTINGS },
    stats: {
      gamesPlayed: 0,
      totalPlaced: 0,              // oggetti impilati in tutte le partite
      totalPerfects: 0,
      bestCombo: 0,
      bestPlaced: 0,               // più oggetti in una sola partita
      bestScore: 0,                // miglior punteggio in qualunque modalità
      dailyCompleted: 0,           // giorni diversi in cui hai completato la sfida
    },
    achievements: {},              // id → data di sblocco (millisecondi)
    themes: { unlocked: ['dreamy'], selected: 'dreamy' },
    seen: { themes: ['dreamy'], achievements: [] }, // per il puntino "novità" nel menu
    daily: { results: {} },        // 'AAAA-MM-GG' → { best, attempts }
    leaderboard: [],               // migliori partite classiche: { score, placed, perfects, date }
    // classifica online: id anonimo del giocatore, nickname, miglior punteggio già inviato,
    // partita record ancora da inviare { score, placed, perfects, ticket } (es. eri offline)
    profile: { id: '', nick: '', sent: 0, pending: null },
  };
}

// localStorage può mancare o lanciare errori (navigazione privata,
// spazio pieno, cookie bloccati): ogni accesso è protetto da try/catch.
function readRaw(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function loadSave() {
  let data = null;
  const raw = readRaw(STORAGE_KEYS.save);
  if (raw) {
    try { data = JSON.parse(raw); } catch { data = null; } // dati corrotti → ripartiamo dai default
  }
  data = sanitize(migrate(data));

  // Record delle prime versioni del gioco (chiave separata): lo conserviamo
  const legacy = parseInt(readRaw(STORAGE_KEYS.legacyBest), 10);
  if (Number.isFinite(legacy) && legacy > data.best) data.best = legacy;
  data.stats.bestScore = Math.max(data.stats.bestScore, data.best);
  return data;
}

export function persist(data) {
  try {
    localStorage.setItem(STORAGE_KEYS.save, JSON.stringify(data));
    // teniamo aggiornata anche la vecchia chiave, per sicurezza
    localStorage.setItem(STORAGE_KEYS.legacyBest, String(data.best));
    return true;
  } catch {
    return false;
  }
}

// Porta un salvataggio di qualunque versione a quella attuale
export function migrate(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return defaults();
  const version = Number(data.version) || 1;
  if (version < 2) {
    // v1 → v2: arrivano statistiche, obiettivi, temi, sfida del giorno,
    // classifica. Il record e le impostazioni restano come sono.
    const d = defaults();
    data = { ...d, best: data.best, settings: data.settings };
    data.stats.bestScore = toCount(data.best);
  }
  data.version = SAVE_VERSION;
  return data;
}

// Controlla ogni campo: se manca o è di tipo sbagliato usa il valore di default
export function sanitize(data) {
  const clean = defaults();
  if (!data || typeof data !== 'object') return clean;

  clean.best = toCount(data.best);

  const s = isObject(data.settings) ? data.settings : {};
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (typeof s[key] === typeof DEFAULT_SETTINGS[key]) clean.settings[key] = s[key];
  }

  const st = isObject(data.stats) ? data.stats : {};
  for (const key of Object.keys(clean.stats)) clean.stats[key] = toCount(st[key]);

  if (isObject(data.achievements)) {
    for (const [id, when] of Object.entries(data.achievements)) {
      if (typeof id === 'string' && Number.isFinite(Number(when))) clean.achievements[id] = Number(when);
    }
  }

  const th = isObject(data.themes) ? data.themes : {};
  if (Array.isArray(th.unlocked)) {
    clean.themes.unlocked = unique(['dreamy', ...th.unlocked.filter((x) => typeof x === 'string')]);
  }
  if (typeof th.selected === 'string' && clean.themes.unlocked.includes(th.selected)) {
    clean.themes.selected = th.selected;
  }

  const seen = isObject(data.seen) ? data.seen : {};
  for (const key of ['themes', 'achievements']) {
    if (Array.isArray(seen[key])) clean.seen[key] = unique(seen[key].filter((x) => typeof x === 'string'));
  }

  const results = isObject(data.daily) && isObject(data.daily.results) ? data.daily.results : {};
  for (const [day, r] of Object.entries(results)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(day) && isObject(r)) {
      clean.daily.results[day] = { best: toCount(r.best), attempts: toCount(r.attempts) };
    }
  }

  if (Array.isArray(data.leaderboard)) {
    clean.leaderboard = data.leaderboard
      .filter(isObject)
      .map((e) => ({
        score: toCount(e.score),
        placed: toCount(e.placed),
        perfects: toCount(e.perfects),
        date: typeof e.date === 'string' ? e.date : '',
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, LEADERBOARD_SIZE);
  }

  const pr = isObject(data.profile) ? data.profile : {};
  clean.profile.id = typeof pr.id === 'string' && /^[a-z0-9]{16,40}$/.test(pr.id) ? pr.id : newPlayerId();
  clean.profile.nick = typeof pr.nick === 'string' ? pr.nick.slice(0, 16) : '';
  clean.profile.sent = toCount(pr.sent);
  const pe = pr.pending;
  if (isObject(pe) && typeof pe.ticket === 'string' && /^[a-f0-9]{32}$/.test(pe.ticket)) {
    clean.profile.pending = { score: toCount(pe.score), placed: toCount(pe.placed), perfects: toCount(pe.perfects), ticket: pe.ticket };
  }
  return clean;
}

// Id anonimo e casuale del giocatore (serve solo alla classifica online)
export function newPlayerId() {
  const bytes = new Uint8Array(12);
  try { crypto.getRandomValues(bytes); } catch { for (let i = 0; i < 12; i++) bytes[i] = Math.random() * 256; }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// Un numero intero ≥ 0 (altrimenti 0)
export function toCount(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function unique(arr) {
  return [...new Set(arr)];
}
