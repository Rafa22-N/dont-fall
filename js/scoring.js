// =============================================================
//  scoring.js — punteggio, Perfect Drop e combo.
//  Nessun disegno e nessuna fisica qui: solo regole e numeri,
//  così sono facili da leggere e da modificare.
// =============================================================
import { SCORING, PERFECT } from './config.js';

// Tutti i contatori di una partita, tenuti separati
export function createScore() {
  return {
    score: 0,        // punteggio totale
    placed: 0,       // oggetti posati (guida la difficoltà, NON i punti)
    perfects: 0,     // Perfect Drop totali
    combo: 0,        // Perfect Drop consecutivi in corso
    bestCombo: 0,    // combo più lunga della partita
    multiplier: 1,   // moltiplicatore attuale
  };
}

// Moltiplicatore per una certa combo (limitato a maxMultiplier)
export function multiplierFor(combo) {
  for (const step of SCORING.multipliers) {
    if (combo >= step.combo) return Math.min(step.mult, SCORING.maxMultiplier);
  }
  return 1;
}

// Registra un oggetto posato e restituisce cosa è successo.
// Va chiamata UNA SOLA VOLTA per oggetto (main.js usa body.counted).
export function registerPlacement(state, isPerfect) {
  state.placed++;
  let points;
  if (isPerfect) {
    state.perfects++;
    state.combo++;
    state.bestCombo = Math.max(state.bestCombo, state.combo);
    state.multiplier = multiplierFor(state.combo);
    points = SCORING.perfectPoints * state.multiplier;
  } else {
    // un posizionamento non perfetto chiude la combo
    state.combo = 0;
    state.multiplier = 1;
    points = SCORING.normalPoints;
  }
  state.score += points;
  return { points, isPerfect, combo: state.combo, multiplier: state.multiplier };
}

// -------------------------------------------------------------
// Perfect Drop
// -------------------------------------------------------------
// Usa la zona d'appoggio REALE registrata da physics.js: i punti di
// contatto sotto l'oggetto. Un posizionamento è perfetto se:
//  1. poggia su una superficie quasi orizzontale
//  2. la zona d'appoggio è abbastanza larga
//  3. il baricentro cade bene dentro la zona d'appoggio (equilibrio)
//  4. mentre si posava, il resto della torre è rimasto quasi fermo
// Restituisce anche il motivo, utile per capire e bilanciare.
export function evaluatePerfect(body) {
  const s = body.support;
  if (!s || s.xs.length === 0) return { perfect: false, reason: 'nessun appoggio' };

  const minX = Math.min(...s.xs);
  const maxX = Math.max(...s.xs);
  const supportWidth = maxX - minX;
  const bodyWidth = body.bounds.max.x - body.bounds.min.x;
  const middle = (minX + maxX) / 2;
  // 0 = baricentro esattamente al centro dell'appoggio, 1 = sul bordo
  const offsetRatio = supportWidth > 0 ? Math.abs(body.position.x - middle) / (supportWidth / 2) : Infinity;

  const result = { perfect: false, supportWidth, offsetRatio, disturbance: body.disturbance };

  if (s.minNy < PERFECT.minNormalY) return { ...result, reason: 'superficie inclinata' };
  if (supportWidth < PERFECT.minSupportWidth || supportWidth < bodyWidth * PERFECT.minSupportRatio) {
    return { ...result, reason: 'appoggio troppo stretto' };
  }
  if (offsetRatio > PERFECT.maxOffsetRatio) return { ...result, reason: 'fuori equilibrio' };
  if (body.disturbance > PERFECT.maxDisturbance) return { ...result, reason: 'torre sbilanciata' };

  return { ...result, perfect: true, reason: 'perfetto' };
}
