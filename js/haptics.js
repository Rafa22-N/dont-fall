// =============================================================
//  haptics.js — vibrazioni leggere.
//
//  - Android (Chrome): usa navigator.vibrate.
//  - iPhone: Safari NON supporta navigator.vibrate. Da iOS 18 però un
//    interruttore HTML (<input type="checkbox" switch>) produce un piccolo
//    "tap" del Taptic Engine quando cambia stato: usiamo un interruttore
//    nascosto. Funziona solo se il "tap" avviene durante un tocco
//    dell'utente: per questo su iPhone la vibrazione si sente quando lasci
//    cadere un oggetto, ma non quando atterra o fai un Perfect Drop.
//  I browser accettano le vibrazioni solo dopo che l'utente ha
//  toccato la pagina almeno una volta.
// =============================================================
import { HAPTICS } from './config.js';

const canVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPad recenti

export const supported = canVibrate || isIOS;
export const limitedSupport = !canVibrate && isIOS; // iPhone: solo durante il tocco

let enabled = true;
let last = 0;
let iosLabel = null;

// Interruttore nascosto per il "tap" su iPhone
function iosTap() {
  if (!iosLabel) {
    iosLabel = document.createElement('label');
    iosLabel.setAttribute('aria-hidden', 'true');
    iosLabel.style.cssText = 'position:fixed;left:-100px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    iosLabel.append(input);
    document.body.append(iosLabel);
  }
  iosLabel.click();
}

export function setEnabled(value) {
  enabled = value;
  if (!value && canVibrate) {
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
  try {
    if (canVibrate) navigator.vibrate(pattern);
    else iosTap();
  } catch { /* ignora */ }
}

export function impact(strength) {
  if (strength >= HAPTICS.impactMinStrength) vibrate(HAPTICS.impact);
}
export const perfect = () => vibrate(HAPTICS.perfect);
export const gameOver = () => vibrate(HAPTICS.gameOver);
export const drop = () => vibrate(HAPTICS.impact); // al tocco (l'unica che funziona su iPhone)
