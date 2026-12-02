// =============================================================
//  particles.js — piccole particelle decorative.
//  Non toccano MAI la fisica: sono solo disegno.
//
//  Due gruppi:
//   - "effects": nel mondo di gioco (polvere all'impatto, scintille, coriandoli)
//   - "ambient": puntini sullo sfondo, in coordinate dello schermo (0..1)
// =============================================================
import { PARTICLES } from './config.js';

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function createParticles() {
  const effects = [];
  const ambient = [];
  let reduced = false;
  let quality = 1; // abbassato dalla qualità adattiva sui dispositivi lenti

  // Quante particelle generare, tenendo conto di "Riduci animazioni" e qualità
  const amount = (n) => Math.max(1, Math.round(n * quality * (reduced ? PARTICLES.reducedFactor : 1)));

  function add(p) {
    // tetto massimo: se siamo pieni togliamo la più vecchia
    if (effects.length >= PARTICLES.max) effects.shift();
    effects.push(p);
  }

  // Una particella che parte da (x, y) in una direzione casuale dentro [a0, a1]
  function emit(cfg, x, y, a0, a1, color, kind) {
    const angle = rand(a0, a1);
    const speed = rand(...cfg.speed);
    const life = rand(...cfg.life);
    add({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life, maxLife: life,
      size: rand(...cfg.size),
      gravity: cfg.gravity,
      color, kind,
      rot: rand(0, Math.PI), spin: rand(-4, 4),
    });
  }

  return {
    effects,
    ambient,

    setReduced(value) { reduced = value; },
    setQuality(value) { quality = value; },

    // Polvere sotto l'oggetto che atterra: va verso i lati e un po' in alto
    impact(x, y, width, color, strength) {
      const cfg = PARTICLES.impact;
      const n = amount(Math.round(cfg.count * (0.4 + 0.6 * strength)));
      for (let i = 0; i < n; i++) {
        const side = i % 2 ? 1 : -1;
        const px = x + side * rand(0.1, 0.5) * width;
        // angoli verso l'alto (in Matter y cresce verso il basso → angoli negativi)
        emit(cfg, px, y, side > 0 ? -0.9 : -Math.PI + 0.2, side > 0 ? -0.2 : -Math.PI + 0.9, color, 'dot');
      }
    },

    // Scintille pastello per il Perfect Drop (colori del tema)
    sparkle(x, y, width, colors = PARTICLES.sparkleColors) {
      const cfg = PARTICLES.sparkle;
      const n = amount(cfg.count);
      for (let i = 0; i < n; i++) {
        emit(cfg, x + rand(-0.5, 0.5) * width, y, -Math.PI, 0, pick(colors), 'star');
      }
    },

    // Coriandoli per il nuovo record
    burst(x, y, colors) {
      const cfg = PARTICLES.record;
      const n = amount(cfg.count);
      for (let i = 0; i < n; i++) emit(cfg, x, y, -Math.PI * 0.95, -Math.PI * 0.05, pick(colors), i % 3 ? 'confetti' : 'star');
    },

    // Puntini sullo sfondo (posizioni in frazioni dello schermo)
    // factor: alcuni temi (es. Galaxy) hanno più puntini
    initAmbient(factor = 1) {
      ambient.length = 0;
      const cfg = PARTICLES.ambient;
      const count = Math.round(cfg.count * factor);
      for (let i = 0; i < count; i++) {
        ambient.push({
          x: Math.random(), y: Math.random(),
          vy: rand(...cfg.speed),        // pixel al secondo verso l'alto
          size: rand(...cfg.size),
          alpha: rand(...cfg.alpha),
          phase: Math.random() * Math.PI * 2,
        });
      }
    },

    update(dt, screenH) {
      // effetti: muovi, applica gravità e un po' di attrito, togli i "morti"
      for (let i = effects.length - 1; i >= 0; i--) {
        const p = effects[i];
        p.life -= dt;
        if (p.life <= 0) { effects.splice(i, 1); continue; }
        p.vy += p.gravity * dt;
        p.vx *= 1 - 1.5 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.spin * dt;
      }
      // sfondo: salgono lentamente; con "Riduci animazioni" restano fermi
      if (!reduced && screenH > 0) {
        for (const a of ambient) {
          a.y -= (a.vy * dt) / screenH;
          if (a.y < -0.05) { a.y = 1.05; a.x = Math.random(); }
          a.phase += dt;
        }
      }
    },

    clearEffects() { effects.length = 0; },
  };
}
