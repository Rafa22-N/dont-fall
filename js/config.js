// =============================================================
//  config.js — TUTTE le impostazioni del gioco in un posto solo.
//  Per bilanciare il gioco si modifica (quasi) solo questo file.
// =============================================================

// -------------------------------------------------------------
// Mondo e telecamera
// -------------------------------------------------------------
// Non lavoriamo in pixel ma in "unità di mondo". Il mondo visibile è
// almeno 400 × 700 unità, poi lo scaliamo per riempire lo schermo.
// Sistema di coordinate di Matter.js: x = 0 al centro, y cresce VERSO IL BASSO.
export const WORLD = {
  width: 400,
  height: 700,
};

export const PLATFORM = {
  width: 220,
  height: 30,       // stesse proporzioni dell'immagine assets/platform.webp
  top: 0,           // la superficie della piattaforma è a y = 0
  chamfer: 14,      // estremità arrotondate
  friction: 1,
  frictionStatic: 1.5,
};

// Un oggetto più in basso di così (sotto la piattaforma) è "caduto" → game over
export const FALL_LIMIT = PLATFORM.top + 60;

export const CAMERA = {
  platformScreenY: 0.78, // a inizio partita la piattaforma sta al 78% dell'altezza
  menuPlatformScreenY: 0.95, // nel menu più in basso, per non finire sotto i pulsanti
  towerScreenY: 0.5,     // quando la torre cresce, la cima resta a metà schermo
  hangScreenY: 0.2,      // l'oggetto che oscilla sta al 20% dell'altezza
  smooth: 2.5,           // più alto = telecamera più rapida
};

// -------------------------------------------------------------
// Fisica
// -------------------------------------------------------------
export const PHYSICS = {
  stepMs: 1000 / 60,   // passo fisso: la fisica avanza sempre di 1/60 s...
  substeps: 3,         // ...diviso in 3 sotto-passi da 1/180 s: pile più stabili,
                       //    meno compenetrazioni negli impatti veloci
  maxStepsPerFrame: 4, // se un frame arriva molto in ritardo non "recuperiamo" all'infinito

  gravity: 1,          // gravità standard di Matter.js
  positionIterations: 12, // quante volte per passo si correggono le sovrapposizioni
  velocityIterations: 10, // quante volte per passo si risolvono gli urti

  // Sleeping: i corpi fermi "dormono" (niente micro-tremolii e meno calcoli).
  // Si risvegliano da soli quando un corpo in movimento li urta; in più,
  // quando un nuovo pezzo atterra svegliamo la parte alta della torre
  // (wakeTowerOnImpact) così il suo peso viene "sentito" dai pezzi sotto.
  // I test mostrano che svegliare TUTTA la torre a ogni impatto la fa
  // inclinare da sola dopo ~30 pezzi (errori numerici che si accumulano):
  // con wakeDepth = 10 torri di 90 pezzi restano dritte, e i pezzi più
  // bassi si svegliano comunque se quelli sopra si muovono davvero.
  enableSleeping: true,
  sleepThreshold: 135,     // aggiornamenti consecutivi da fermo prima di dormire (≈ 0,75 s con 3 sotto-passi)
  wakeTowerOnImpact: true,
  wakeDepth: 10,           // quanti pezzi (dall'alto) svegliare a ogni atterraggio; null = tutti

  // Materiale degli oggetti
  material: {
    density: 0.0015,   // massa = densità × area: oggetti grandi pesano di più
    friction: 0.9,     // attrito quando scivolano
    frictionStatic: 1.3, // attrito "di partenza": serve più forza per far partire lo scivolamento
    frictionAir: 0.004,  // pochissima resistenza dell'aria
    restitution: 0,    // nessun rimbalzo
    slop: 0.03,        // tolleranza di sovrapposizione ammessa (più bassa = meno compenetrazione)
  },

  // Durante la caduta l'oggetto non ruota: scende dritto (o con l'inclinazione
  // iniziale) e inizia a ruotare solo dopo il primo contatto.
  noSpinWhileFalling: true,
  maxFallSpeed: 10,    // velocità massima di caduta (unità per 1/60 s): evita "tunneling"
  // Al primo contatto la velocità viene moltiplicata per questo valore
  // (atterraggio morbido). 1 = nessuna correzione: con 1 i test mostrano
  // oggetti in equilibrio che si ribaltano per errore della simulazione.
  landingDamping: 0.25,

  // Quanti pezzi devono stare sopra un oggetto perché diventi fisso.
  // null = torre completamente dinamica (consigliato).
  // Un numero (es. 8) = compromesso per dispositivi lenti.
  freezeDepth: null,
};

// -------------------------------------------------------------
// Turno di gioco
// -------------------------------------------------------------
export const TURN = {
  maxWait: 2,          // secondi massimi prima del prossimo oggetto
  minWait: 0.2,        // attesa minima dopo che il precedente si è fermato
  settleTime: 0.35,    // secondi da "fermo" prima di considerare l'oggetto posato
  stillSpeed: 0.05,    // sotto questa velocità (unità per 1/60 s) è "fermo"
  stillAngular: 0.004, // sotto questa velocità angolare (rad per 1/60 s) è "fermo"
  edgeMargin: 8,       // distanza minima dal bordo del mondo durante l'oscillazione
  spawnSideMin: 0.7,   // il nuovo oggetto compare tra il 70% e il 100% della corsa, su un lato a caso
  minDropDelay: 0.25,  // secondi dopo la comparsa prima che un tocco lo faccia cadere
};

// -------------------------------------------------------------
// Forme
// -------------------------------------------------------------
// Dimensioni di base (unità di mondo) prima del fattore di scala.
// "flat" = ha una superficie superiore piana: buona base per il pezzo dopo.
// "hard" = lascia una cima difficile (punta o superficie stretta).
export const SHAPES = {
  long:      { w: 110, h: 24, flat: true },
  rect:      { w: 66, h: 38, flat: true },          // rettangolo corto
  square:    { w: 48, h: 48, flat: true },
  // Triangolo con la punta smussata. In Matter.js il ripiano in cima è
  // largo (1 - slope) × base: con 0.66 resta circa il 34% (≈ 30 unità).
  // I test: sopra ci stanno rettangoli e quadrati spostati fino a ~9 unità.
  triangle:  { w: 86, h: 46, slope: 0.66, hard: true },
  trapezoid: { w: 86, h: 38, slope: 0.22, flat: true },
  L:         { len: 80, h: 62, t: 22 },
  T:         { len: 86, h: 60, t: 22, flat: true },
  octagon:   { r: 28 },
};

// Angoli arrotondati. ATTENZIONE: valgono anche per la fisica (la forma
// disegnata è la forma fisica). Angoli troppo tondi rendono la cima dei
// pezzi "a cuscino" e la torre instabile in modo poco realistico.
export const CORNERS = {
  ratio: 0.15,      // raggio = frazione del lato più corto (rettangoli, trapezi, L, T)
  max: 7,           // raggio massimo in unità di mondo
  triangle: 0.16,   // frazione del raggio del triangolo
  octagon: 0.12,    // frazione del raggio dell'ottagono
};

// -------------------------------------------------------------
// Difficoltà: dipende dal numero di oggetti POSATI (non dai punti)
// -------------------------------------------------------------
// Ogni livello vale da "from" oggetti posati in poi.
//  - speed:      velocità orizzontale (unità al secondo)
//  - weights:    probabilità relativa di ogni forma (0 o assente = mai)
//  - size:       [min, max] del fattore di scala
//  - tiltChance: probabilità che l'oggetto compaia già inclinato
//  - tiltMax:    inclinazione massima (radianti, 0.35 ≈ 20°)
export const DIFFICULTY = {
  tiers: [
    { from: 0, speed: 80, size: [1.0, 1.15], tiltChance: 0, tiltMax: 0,
      weights: { long: 3, rect: 3, square: 2.5 } },
    { from: 11, speed: 95, size: [0.9, 1.2], tiltChance: 0, tiltMax: 0,
      weights: { long: 3, rect: 3, square: 2.5, trapezoid: 1.5, triangle: 0.8 } },
    { from: 26, speed: 112, size: [0.88, 1.2], tiltChance: 0, tiltMax: 0,
      weights: { long: 2.5, rect: 2.5, square: 2, trapezoid: 1.5, triangle: 0.8, L: 1.2, T: 1.2, octagon: 0.8 } },
    { from: 51, speed: 128, size: [0.82, 1.22], tiltChance: 0.25, tiltMax: 0.3,
      weights: { long: 2.2, rect: 2.2, square: 2, trapezoid: 1.5, triangle: 0.9, L: 1.4, T: 1.4, octagon: 1 } },
    { from: 76, speed: 142, size: [0.72, 1.0], tiltChance: 0.3, tiltMax: 0.35,
      weights: { long: 2, rect: 2, square: 1.8, trapezoid: 1.6, triangle: 1, L: 1.5, T: 1.5, octagon: 1.2 } },
    { from: 101, speed: 155, size: [0.7, 1.05], tiltChance: 0.35, tiltMax: 0.4,
      weights: { long: 2, rect: 2, square: 1.8, trapezoid: 1.6, triangle: 1.1, L: 1.6, T: 1.6, octagon: 1.3 } },
  ],
  speedGrowthAfterLast: 0.4, // oltre l'ultimo livello: +0,4 unità/s per ogni oggetto posato
  speedMax: 200,             // tetto alla velocità: oltre è ingiocabile

  // Regole "anti-frustrazione" del generatore
  repeatPenalty: 0.4,        // la stessa forma due volte di fila è meno probabile
  // Pezzi minimi tra due forme uguali di questo tipo. Il triangolo lascia
  // una punta in cima: va messo "di lato" sulla torre, quindi è raro.
  minGap: { triangle: 6, octagon: 2 },
  afterHardFlatBoost: 2.5,   // dopo una forma "hard", le forme piatte sono più probabili
};

// -------------------------------------------------------------
// Punteggio, Perfect Drop e combo
// -------------------------------------------------------------
export const SCORING = {
  normalPoints: 1,
  perfectPoints: 2,
  // Moltiplicatore in base ai Perfect Drop consecutivi (dal più alto al più basso)
  multipliers: [
    { combo: 10, mult: 4 },
    { combo: 5, mult: 3 },
    { combo: 3, mult: 2 },
  ],
  maxMultiplier: 4,
};

// Quando un posizionamento è "perfetto". Si guarda la superficie di appoggio
// REALE (i punti di contatto sotto l'oggetto), non la distanza dal centro.
export const PERFECT = {
  minNormalY: 0.94,      // la superficie d'appoggio dev'essere quasi orizzontale
  maxOffsetRatio: 0.35,  // baricentro entro il 35% centrale della zona d'appoggio
  minSupportRatio: 0.3,  // zona d'appoggio larga almeno il 30% dell'oggetto...
  minSupportWidth: 20,   // ...e almeno 20 unità
  maxDisturbance: 0.6,   // gli altri pezzi non devono muoversi troppo mentre si posa
  disturbanceGrace: 0.3, // secondi dopo l'impatto ignorati (il "colpo" iniziale è normale)
};

// -------------------------------------------------------------
// Aspetto
// -------------------------------------------------------------
// Colori pastello. Ogni colore ha 3 tonalità:
//  - base:  il colore principale
//  - light: più chiaro, per la sfumatura in alto
//  - dark:  più scuro, per il contorno e il bordo in basso (effetto "spessore")
export const PALETTES = [
  { base: '#b9a6f6', light: '#d6cbfc', dark: '#8f79da' }, // viola
  { base: '#8dd6f7', light: '#c0ebff', dark: '#5fb2dc' }, // azzurro
  { base: '#f6e17c', light: '#fcf1b8', dark: '#d6b64a' }, // giallo
  { base: '#9de7c2', light: '#cbf5df', dark: '#6cc39a' }, // verde menta
  { base: '#f7a7c1', light: '#fcd2e0', dark: '#d97b9b' }, // rosa
  { base: '#94b6fa', light: '#c4d6ff', dark: '#6a8fe0' }, // blu pervinca
  { base: '#e3a8f2', light: '#f2d0fa', dark: '#bf7cd3' }, // orchidea
  { base: '#f9c58e', light: '#fde1c0', dark: '#e09a5b' }, // arancio
];

export const LOOK = {
  shadowColor: 'rgba(16, 12, 60, 0.3)',
  shadowOffset: { x: 3, y: 6 },
  edge: 3,            // spessore del bordo scuro in basso
  outline: 3,         // spessore del contorno (metà resta fuori dalla forma)
  glossAlpha: 0.6,    // opacità del riflesso
};

export const FX = {
  popTime: 0.28,      // animazione "pop" all'atterraggio
  spawnTime: 0.22,    // animazione di comparsa
  shakeTime: 0.5,     // shake durante il crollo
  shakePx: 8,
  floaterTime: 1.0,   // durata dei testi "+2 Perfect"
  scoreCountTime: 0.35, // il punteggio "conta" fino al nuovo valore
  fallenFade: 350,    // unità di caduta sotto la piattaforma per sparire del tutto
  overDelay: 0.85,    // secondi tra il crollo e la schermata di game over
};

// Particelle: poche e leggere. "max" è il tetto assoluto (memoria e batteria).
// Con "Riduci animazioni" le quantità vengono moltiplicate per reducedFactor.
export const PARTICLES = {
  max: 140,
  reducedFactor: 0.35,
  impact:  { count: 7, speed: [25, 85], life: [0.3, 0.55], size: [1.8, 4], gravity: 160 },
  sparkle: { count: 12, speed: [50, 130], life: [0.55, 0.95], size: [3, 6.5], gravity: 40 },
  record:  { count: 36, speed: [80, 220], life: [0.9, 1.5], size: [3, 7], gravity: 140 },
  ambient: { count: 22, speed: [3, 10], size: [0.8, 2.4], alpha: [0.12, 0.42], parallax: 0.08 },
  sparkleColors: ['#ffffff', '#fff6b0', '#ffd1e6', '#c9f3ff', '#d9ccff'],
};

// Qualità adattiva: se il dispositivo fatica (frame troppo lenti per un
// po' di secondi) si scende di un livello. Non si risale durante la
// sessione, per evitare che la qualità "balli" su e giù.
export const QUALITY = {
  levels: [
    { dprMax: 3,   particles: 1,   ambient: true },  // pieno
    { dprMax: 2,   particles: 0.6, ambient: true },  // ridotto
    { dprMax: 1.5, particles: 0.3, ambient: false }, // minimo
  ],
  slowFrameMs: 24,   // media dei frame sopra questo valore = dispositivo in affanno
  checkSeconds: 3,   // per quanti secondi di fila prima di scendere di livello
};

// Vibrazioni (millisecondi). Funzionano solo dove il browser supporta
// navigator.vibrate (Android); Safari su iPhone NON le supporta.
export const HAPTICS = {
  impact: 8,
  impactMinStrength: 0.35,  // urti più deboli non vibrano
  perfect: [12, 50, 18],
  gameOver: [40, 70, 90],
  minInterval: 70,          // pausa minima tra due vibrazioni
};

export const AUDIO = {
  volume: 0.8,
  echo: 0.16,               // quanto "riverbero" (eco morbida) aggiungere
};

// Impostazioni del giocatore (valori iniziali)
export const DEFAULT_SETTINGS = {
  sound: true,
  vibration: true,
  reduceMotion: false,      // "Riduci animazioni"
  motionChosen: false,
  lang: 'auto',             // 'auto' = lingua del telefono, oppure 'it' / 'en'      // true = l'ha scelto il giocatore (vale più dell'impostazione del telefono)
};

export const PREVIEW = {
  cssSize: 56,        // lato del riquadro NEXT in pixel CSS
  unitsPerSide: 140,  // quante unità di mondo stanno nel riquadro (scala fissa → dimensione relativa)
};

export const STORAGE_KEYS = {
  save: 'dontfall-save',    // salvataggio attuale (schema versionato)
  legacyBest: 'dontfall-best', // record salvato dalle prime versioni: viene conservato
};

// Testo e link per "Condividi"
export const SHARE = {
  title: 'Fallivo',
  text: (score, placed) => `Ho fatto ${score} punti a Fallivo impilando ${placed} oggetti! Riesci a fare meglio?`,
};
