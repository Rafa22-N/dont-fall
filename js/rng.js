// =============================================================
//  rng.js — generatore di numeri pseudocasuali con "seed".
//  Con lo stesso seed produce SEMPRE la stessa sequenza di numeri:
//  servirà per la Daily Challenge (stessi pezzi per tutti in un giorno).
// =============================================================

// mulberry32: un generatore piccolo e veloce, più che sufficiente per un gioco.
// Restituisce una funzione che a ogni chiamata dà un numero tra 0 (incluso) e 1 (escluso),
// come Math.random().
export function createRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Un seed casuale per la modalità classica
export function randomSeed() {
  return Math.floor(Math.random() * 2 ** 32);
}
