// =============================================================
//  haptics.js — vibrazioni leggere.
//
//  Usa navigator.vibrate, supportato da Chrome su Android.
//  Safari su iPhone NON supporta le vibrazioni dal web: lì le
//  chiamate semplicemente non fanno nulla (niente errori).
//  I browser accettano le vibrazioni solo dopo che l'utente ha
//  toccato la pagina almeno una volta.
// =============================================================
import { HAPTICS } from './config.js';

export const supported = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

let enabled = true;
let last = 0;

export function setEnabled(value) {
  enabled = value;
  if (!value && supported) {
    try { navigator.vibrate(0); } catch { /* ignora */ } // ferma vibrazioni in corso
  }
}

function vibrate(pattern) {
  if (!enabled || !supported) return;
  // Il browser rifiuta le vibrazioni finché l'utente non ha toccato la pagina
  // (e scrive un errore in console): in quel caso non proviamo nemmeno.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  const now = performance.now();
  if (now - last < HAPTICS.minInterval) return; // niente raffiche di vibrazioni
  last = now;
  try { navigator.vibrate(pattern); } catch { /* ignora */ }
}

export function impact(strength) {
  if (strength >= HAPTICS.impactMinStrength) vibrate(HAPTICS.impact);
}
export const perfect = () => vibrate(HAPTICS.perfect);
export const gameOver = () => vibrate(HAPTICS.gameOver);
