// =============================================================
//  pieces.js — generazione degli oggetti.
//
//  Due passaggi separati:
//   1. il GENERATORE decide in anticipo il prossimo oggetto e lo descrive
//      con una "spec" (tipo, dimensione, colore, inclinazione...).
//      È questa spec che mostriamo nell'anteprima NEXT.
//   2. buildPiece() trasforma una spec nel corpo fisico vero e proprio.
//  Così l'anteprima corrisponde ESATTAMENTE all'oggetto che arriverà.
// =============================================================
import { SHAPES, CORNERS, DIFFICULTY, PHYSICS, PALETTES } from './config.js';

// Raggio degli angoli per un lato di lunghezza "side"
const corner = (side) => Math.min(side * CORNERS.ratio, CORNERS.max);

const { Bodies, Body } = Matter;

// -------------------------------------------------------------
// Difficoltà
// -------------------------------------------------------------
// Il livello di difficoltà attivo per un certo numero di oggetti posati
export function tierFor(placed) {
  let tier = DIFFICULTY.tiers[0];
  for (const t of DIFFICULTY.tiers) if (placed >= t.from) tier = t;
  return tier;
}

// Velocità orizzontale dell'oggetto in cima (unità al secondo)
export function speedFor(placed) {
  const tiers = DIFFICULTY.tiers;
  const tier = tierFor(placed);
  let speed = tier.speed;
  // oltre l'ultimo livello la velocità cresce piano, fino al tetto massimo
  if (tier === tiers[tiers.length - 1]) {
    speed += (placed - tier.from) * DIFFICULTY.speedGrowthAfterLast;
  }
  return Math.min(speed, DIFFICULTY.speedMax);
}

// -------------------------------------------------------------
// 1. Generatore (usa SOLO rng, mai Math.random: così con lo stesso
//    seed la sequenza è identica — serve per la Daily Challenge)
// -------------------------------------------------------------
export function createGenerator(rng) {
  const history = [];   // tipi degli ultimi oggetti generati
  let lastPalette = -1;

  function next(placed) {
    const tier = tierFor(placed);
    const last = history[history.length - 1];

    // Pesi di questo livello, corretti dalle regole anti-frustrazione
    const weights = {};
    for (const [type, baseWeight] of Object.entries(tier.weights)) {
      let w = baseWeight;
      // la stessa forma due volte di fila è meno probabile
      if (type === last) w *= DIFFICULTY.repeatPenalty;
      // alcune forme devono avere almeno N pezzi di distanza tra loro
      const gap = DIFFICULTY.minGap[type];
      if (gap) {
        const i = history.lastIndexOf(type);
        if (i !== -1 && history.length - 1 - i < gap) w = 0;
      }
      // dopo una forma "difficile" (triangolo) arriva SEMPRE una forma
      // piatta e larga, la più facile da appoggiare sul suo ripiano
      if (last && SHAPES[last].hard) w = SHAPES[type].flat ? w * DIFFICULTY.afterHardFlatBoost : 0;
      weights[type] = w;
    }

    const type = weightedPick(rng, weights) || 'square';
    const [minK, maxK] = tier.size;
    const k = minK + rng() * (maxK - minK);

    // Colore diverso dal precedente
    let palette = Math.floor(rng() * PALETTES.length);
    if (palette === lastPalette) palette = (palette + 1 + Math.floor(rng() * (PALETTES.length - 1))) % PALETTES.length;
    lastPalette = palette;

    // Inclinazione iniziale (solo nei livelli avanzati)
    const tilt = rng() < tier.tiltChance ? (rng() * 2 - 1) * tier.tiltMax : 0;
    const mirror = rng() < 0.5; // L normale o specchiata

    history.push(type);
    if (history.length > 20) history.shift();
    return { type, k, palette, tilt, mirror };
  }

  return { next };
}

// Sceglie una chiave con probabilità proporzionale al suo peso
function weightedPick(rng, weights) {
  let total = 0;
  for (const w of Object.values(weights)) total += w;
  if (total <= 0) return null;
  let r = rng() * total;
  for (const [key, w] of Object.entries(weights)) {
    r -= w;
    if (r < 0) return key;
  }
  return Object.keys(weights)[0];
}

// -------------------------------------------------------------
// 2. Costruzione del corpo fisico a partire dalla spec
// -------------------------------------------------------------
const material = () => ({ ...PHYSICS.material });

// Opzioni con angoli arrotondati. radius può essere un numero oppure
// un array con un raggio per ogni vertice (in ordine: in alto a sinistra,
// in alto a destra, in basso a destra, in basso a sinistra).
const withCorners = (radius) => ({ ...material(), chamfer: { radius } });

// palettes = colori del tema attivo (cambiano solo l'aspetto, mai la fisica)
export function buildPiece(spec, x, y, palettes = PALETTES) {
  const S = SHAPES[spec.type];
  const k = spec.k;
  let body;

  // Per ogni forma decidiamo anche dove va il riflesso lucido (setGloss):
  // su quale parte e in che punto, in frazioni della sua larghezza/altezza.
  switch (spec.type) {
    case 'long':
    case 'rect':
    case 'square': {
      const w = S.w * k, h = S.h * k;
      body = Bodies.rectangle(x, y, w, h, withCorners(corner(Math.min(w, h))));
      setGloss(body, body, -0.5 + Math.min(0.14, 12 / w), -0.22);
      break;
    }

    case 'triangle': {
      // Triangolo con la punta "smussata": in cima resta un piccolo
      // ripiano piatto, così il pezzo dopo si può ancora appoggiare
      // (con una punta vera cadrebbe sempre). È un trapezio molto stretto
      // in alto: la forma disegnata resta quella fisica.
      const w = S.w * k, h = S.h * k;
      // raggi degli angoli: in basso a sinistra, in alto a sinistra,
      // in alto a destra, in basso a destra (punta poco arrotondata)
      const rb = h * CORNERS.triangle, rt = 2;
      body = Bodies.trapezoid(x, y, w, h, S.slope, withCorners([rb, rt, rt, rb]));
      setGloss(body, body, -0.08, -0.12);
      break;
    }

    case 'trapezoid': {
      // slope = di quanto si restringe il lato superiore (da ogni lato)
      const w = S.w * k, h = S.h * k;
      body = Bodies.trapezoid(x, y, w, h, S.slope, withCorners(corner(h)));
      setGloss(body, body, -0.16, -0.2);
      break;
    }

    case 'octagon': {
      // un ottagono di Matter.js ha già un lato piatto in basso
      const r = S.r * k;
      body = Bodies.polygon(x, y, 8, r, withCorners(r * CORNERS.octagon));
      setGloss(body, body, -0.2, -0.24);
      break;
    }

    case 'L':
      body = buildL(x, y, S, k, spec.mirror);
      break;

    case 'T':
      body = buildT(x, y, S, k);
      break;
  }

  // Inclinazione iniziale (dopo setGloss: il riflesso ruota con l'oggetto)
  if (spec.tilt) Body.setAngle(body, body.angle + spec.tilt);

  body.sleepThreshold = PHYSICS.sleepThreshold;

  // Dati nostri sul corpo (Matter li ignora)
  Object.assign(body, {
    spec,
    palette: palettes[spec.palette % palettes.length],
    isPiece: true,     // è uno degli oggetti del giocatore
    landed: false,     // ha già toccato qualcosa?
    counted: false,    // ha già dato i suoi punti? (una volta sola!)
    stillTime: 0,      // da quanti secondi è fermo
    sinceLand: 0,      // secondi dal primo contatto
    support: null,     // ultima zona d'appoggio registrata (vedi physics.js)
    disturbance: 0,    // quanto si sono mossi gli altri pezzi mentre si posava
    popT: -1,          // timer animazione "pop" (-1 = spenta)
    spawnT: 0,         // timer animazione di comparsa
    fade: 1,           // opacità (per la dissolvenza)
  });
  return body;
}

// Le forme concave (L e T) non si possono rappresentare con un solo
// poligono convesso: Matter.js gestisce bene solo forme convesse.
// Le costruiamo quindi come "corpo composto" da due rettangoli che si
// toccano SENZA sovrapporsi: così la massa è esatta (nessuna zona contata
// due volte) e le collisioni seguono esattamente la forma disegnata.
// Gli angoli che stanno sulla giunzione restano vivi (raggio 0),
// altrimenti si vedrebbe una tacca tra le due parti.
function buildL(x, y, S, k, mirror) {
  const t = S.t * k, len = S.len * k, h = S.h * k;
  const r = corner(t);
  const side = mirror ? 1 : -1; // braccio a sinistra (-1) o a destra (+1)

  // base orizzontale: l'angolo sotto il braccio è vivo
  const baseRadius = side < 0 ? [0, r, r, r] : [r, 0, r, r];
  const base = Bodies.rectangle(x, y, len, t, withCorners(baseRadius));

  // braccio verticale appoggiato sopra la base, all'estremità
  const armH = h - t;
  const arm = Bodies.rectangle(
    x + side * (len / 2 - t / 2),
    y - t / 2 - armH / 2,
    t, armH, withCorners([r, r, 0, 0])
  );

  const body = Body.create({ parts: [base, arm], ...material() });
  setGloss(body, arm, -0.15, -0.34); // riflesso in cima al braccio
  return body;
}

function buildT(x, y, S, k) {
  const t = S.t * k, len = S.len * k, h = S.h * k;
  const r = corner(t);

  // barra in alto e gambo sotto, che si toccano senza sovrapporsi
  const bar = Bodies.rectangle(x, y - h / 2 + t / 2, len, t, withCorners(r));
  const stemH = h - t;
  const stem = Bodies.rectangle(x, y + t / 2, t, stemH, withCorners([0, 0, r, r]));

  const body = Body.create({ parts: [bar, stem], ...material() });
  setGloss(body, bar, -0.34, -0.2); // riflesso a sinistra sulla barra
  return body;
}

// Il riflesso lucido deve muoversi e ruotare INSIEME all'oggetto.
// Lo salviamo nel "sistema locale" del corpo: posizione relativa alla
// parte scelta, "annullando" l'angolo che ha adesso. Al momento del
// disegno si fa l'operazione inversa (vedi drawGloss in render.js).
function setGloss(body, part, fx, fy) {
  const w = part.bounds.max.x - part.bounds.min.x;
  const h = part.bounds.max.y - part.bounds.min.y;
  const dx = w * fx, dy = h * fy;
  const c = Math.cos(-body.angle), s = Math.sin(-body.angle);
  body.gloss = {
    part,
    x: dx * c - dy * s,
    y: dx * s + dy * c,
    size: Math.max(3, Math.min(8, Math.min(w, h) * 0.17)),
  };
}
