// =============================================================
//  main.js — il "regista" del gioco.
//  Collega gli altri moduli: flusso della partita, telecamera,
//  input, interfaccia HTML ed effetti, ciclo principale.
//
//  Gli altri file:
//   config.js     impostazioni e bilanciamento
//   rng.js        numeri casuali con seed
//   pieces.js     generatore e costruzione degli oggetti
//   physics.js    mondo fisico (Matter.js)
//   scoring.js    punteggio, Perfect Drop, combo
//   render.js     disegno su canvas
//   particles.js  particelle decorative
//   audio.js      suoni
//   haptics.js    vibrazioni
//   storage.js    salvataggio
//   progress.js   statistiche, record, classifica a fine partita
//   themes.js     temi sbloccabili
//   achievements.js obiettivi
//   daily.js      sfida del giorno
//   ui.js         aiuti per l'interfaccia HTML
// =============================================================
import { WORLD, PLATFORM, FALL_LIMIT, CAMERA, PHYSICS, TURN, FX, PREVIEW, SHARE, QUALITY } from './config.js';
import { THEMES, getTheme, unlockThemes, applyThemeToPage, themeGradient } from './themes.js';
import { ACHIEVEMENTS, unlockAchievements } from './achievements.js';
import { utcDateKey, dailySeed, msUntilNextDaily, formatCountdown, formatDay } from './daily.js';
import { recordGame } from './progress.js';
import * as online from './online.js';
import * as native from './native.js';
import { t, t as tr, setLang, locale } from './i18n.js'; // tr: dove "t" è già un tema
import { createRng, randomSeed } from './rng.js';
import { createGenerator, buildPiece, speedFor, tierFor } from './pieces.js';
import { createPhysics } from './physics.js';
import { createScore, registerPlacement, evaluatePerfect } from './scoring.js';
import { drawScene, drawPreview } from './render.js';
import { createParticles } from './particles.js';
import * as audio from './audio.js';
import * as haptics from './haptics.js';
import { loadSave, persist } from './storage.js';
import * as ui from './ui.js';

const { Body } = Matter;

// -------------------------------------------------------------
// Riferimenti HTML
// -------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');
const nextCanvas = $('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const hud = $('hud');
const scoreEl = $('score');
const comboEl = $('combo');
const screens = {
  start: $('screen-start'),
  pause: $('screen-pause'),
  over: $('screen-over'),
};

// -------------------------------------------------------------
// Stato
// -------------------------------------------------------------
// "view" descrive quale parte del mondo vediamo e con che zoom
const view = {
  dpr: 1,      // devicePixelRatio: pixel fisici per pixel CSS (3 su iPhone 16 Pro)
  cssW: 0, cssH: 0,
  scale: 1,    // quanti pixel CSS vale 1 unità di mondo
  left: 0,     // coordinate di mondo dei bordi sinistro/alto dello schermo
  top: 0,
  width: 0,    // quante unità di mondo stanno nello schermo
  height: 0,
};

const save = loadSave();  // record e impostazioni salvati
const particles = createParticles();

let state = 'menu';      // 'menu' | 'playing' | 'paused' | 'over'
let mode = 'classic';    // 'classic' | 'daily'
let dateKey = '';        // giorno UTC della sfida in corso ('AAAA-MM-GG')
let spawnIndex = 0;      // quanti oggetti sono stati generati in questa partita
let theme = getTheme(save.themes.selected);
let lastResult = null;   // ricompense dell'ultima partita
let physics = null;      // mondo fisico della partita in corso
let score = createScore();
let rng = null;          // generatore casuale della partita (direzione iniziale ecc.)
let generator = null;    // decide i prossimi oggetti
let nextSpec = null;     // descrizione del prossimo oggetto (anteprima NEXT)
let current = null;      // l'oggetto che oscilla in cima (non ancora nel mondo fisico)
let moveDir = 1;         // +1 destra, -1 sinistra
let lastDropped = null;
let waitTimer = 0;       // secondi dall'ultimo lancio
let shakeTimer = 0;
let overTimer = 0;       // conto alla rovescia prima della schermata di game over
let floaters = [];       // testi "+2 Perfect" che salgono
let bestAtStart = 0;     // record all'inizio della partita
let recordCelebrated = false;
let reduced = false;     // "Riduci animazioni" attivo?

// -------------------------------------------------------------
// Impostazioni: audio, vibrazione, animazioni
// -------------------------------------------------------------
const systemReduced = window.matchMedia('(prefers-reduced-motion: reduce)');

function applySettings() {
  const s = save.settings;
  setLang(s.lang);
  $('set-lang').value = s.lang;
  audio.setEnabled(s.sound);
  haptics.setEnabled(s.vibration);
  // Di base seguiamo l'impostazione del telefono ("Riduci movimento"), ma
  // se il giocatore ha scelto lui (motionChosen) vale la sua scelta
  reduced = s.motionChosen ? s.reduceMotion : (systemReduced.matches || s.reduceMotion);
  particles.setReduced(reduced);
  document.documentElement.classList.toggle('reduce-motion', reduced);

  // pannello impostazioni
  $('nick-input').value = save.profile.nick;
  $('set-sound').checked = s.sound;
  $('set-vibration').checked = s.vibration && haptics.supported;
  $('set-vibration').disabled = !haptics.supported;
  $('vibration-note').textContent = !haptics.supported ? t('settings.vibrationNo')
    : haptics.limitedSupport ? t('settings.vibrationIos') : '';
  $('set-motion').checked = reduced;
  $('motion-note').textContent = systemReduced.matches && !s.motionChosen
    ? t('settings.motionSystem') : '';
}

function bindSettings() {
  $('set-sound').addEventListener('change', (e) => {
    save.settings.sound = e.target.checked;
    applySettings();
    persist(save);
    audio.playClick();
  });
  $('set-vibration').addEventListener('change', (e) => {
    save.settings.vibration = e.target.checked;
    applySettings();
    persist(save);
  });
  $('set-motion').addEventListener('change', (e) => {
    save.settings.reduceMotion = e.target.checked;
    save.settings.motionChosen = true; // da ora decide il giocatore, non il telefono
    applySettings();
    persist(save);
  });
  $('set-lang').addEventListener('change', (e) => {
    save.settings.lang = e.target.value;
    applySettings();
    persist(save);
  });
  bindNickForm('nick-form', 'nick-input');
  // se l'utente cambia l'impostazione di sistema mentre gioca
  systemReduced.addEventListener('change', applySettings);
}

// -------------------------------------------------------------
// Canvas a tutto schermo + devicePixelRatio
// -------------------------------------------------------------
// Il canvas interno ha dpr volte i pixel CSS: su iPhone (dpr 3)
// l'immagine resta nitida.
function resize() {
  // tetto al dpr secondo la qualità attuale (3 su iPhone = nitidezza piena)
  view.dpr = Math.min(window.devicePixelRatio || 1, QUALITY.levels[qualityLevel].dprMax);
  view.cssW = window.innerWidth;
  view.cssH = window.innerHeight;
  canvas.width = Math.round(view.cssW * view.dpr);
  canvas.height = Math.round(view.cssH * view.dpr);

  // Stanno SEMPRE almeno 400 × 700 unità: su telefono comanda la
  // larghezza, su PC l'altezza.
  view.scale = Math.min(view.cssW / WORLD.width, view.cssH / WORLD.height);
  view.width = view.cssW / view.scale;
  view.height = view.cssH / view.scale;
  view.left = -view.width / 2;
  view.top = cameraTarget();

  // anche il riquadro NEXT segue il dpr
  nextCanvas.width = Math.round(PREVIEW.cssSize * view.dpr);
  nextCanvas.height = Math.round(PREVIEW.cssSize * view.dpr);
  updatePreview();
}

// -------------------------------------------------------------
// Telecamera
// -------------------------------------------------------------
function baseCameraTop() {
  const y = state === 'menu' ? CAMERA.menuPlatformScreenY : CAMERA.platformScreenY;
  return PLATFORM.top - view.height * y;
}

// Cima della torre = punto più alto degli oggetti già posati
function towerTop() {
  let top = PLATFORM.top;
  if (physics) {
    for (const b of physics.pieces) {
      if (b.counted && b.position.y < PLATFORM.top) top = Math.min(top, b.bounds.min.y);
    }
  }
  return top;
}

// La cima della torre a metà schermo, mai più in basso della posizione
// di partenza (y più piccola = più in alto, quindi Math.min)
function cameraTarget() {
  return Math.min(baseCameraTop(), towerTop() - view.height * CAMERA.towerScreenY);
}

// Movimento morbido che non dipende dagli FPS
function updateCamera(dt) {
  const t = 1 - Math.exp(-CAMERA.smooth * dt);
  view.top += (cameraTarget() - view.top) * t;
}

function hangY() {
  return view.top + view.height * CAMERA.hangScreenY;
}

// -------------------------------------------------------------
// Schermate e HUD
// -------------------------------------------------------------
function setScreen(name) {
  ui.showScreen(screens, name);
  hud.classList.toggle('visible', state === 'playing' || state === 'paused');
}

function updateHud() {
  ui.countTo(scoreEl, score.score, FX.scoreCountTime, reduced);
  $('hud-best-label').textContent = mode === 'daily' ? t('hud.dailyBest') : t('hud.best');
  $('hud-best').textContent = Math.max(bestAtStart, score.score);
  // la combo si vede solo quando è attiva (almeno 2 Perfect di fila)
  if (score.combo >= 2) {
    comboEl.textContent = score.multiplier > 1
      ? `Combo ${score.combo} · x${score.multiplier}`
      : `Combo ${score.combo}`;
    comboEl.dataset.mult = score.multiplier;
    comboEl.classList.remove('hidden');
  } else {
    comboEl.classList.add('hidden');
  }
}

// L'anteprima NEXT costruisce un corpo "finto" dalla stessa spec
// (non entra nel mondo fisico) e lo disegna in piccolo
function updatePreview() {
  if (!nextSpec || state === 'menu') { drawPreview(nextCtx, null, view.dpr); return; }
  const body = buildPiece(nextSpec, 0, 0, theme.palettes);
  body.spawnT = FX.spawnTime; // nessuna animazione di comparsa nell'anteprima
  drawPreview(nextCtx, body, view.dpr);
}

// -------------------------------------------------------------
// Flusso della partita
// -------------------------------------------------------------
function newWorld() {
  if (physics) physics.destroy();
  physics = createPhysics({ onLand });
  current = null;
  lastDropped = null;
  floaters = [];
  particles.clearEffects();
  shakeTimer = 0;
  overTimer = 0;
  view.top = baseCameraTop();
}

// newMode: 'classic' oppure 'daily' (senza argomento: rigioca la stessa modalità)
function startGame(newMode = mode) {
  audio.unlockAudio();
  ui.closeModal();
  mode = newMode;
  state = 'playing'; // prima di newWorld: la telecamera usa la posizione di gioco
  newWorld();

  score = createScore();
  // Classica: seed casuale. Sfida del giorno: seed dalla data UTC, così
  // tutti ricevono la stessa sequenza di oggetti.
  let seed;
  if (mode === 'daily') {
    dateKey = utcDateKey();
    seed = dailySeed(dateKey);
    bestAtStart = save.daily.results[dateKey]?.best || 0;
  } else {
    seed = randomSeed();
    bestAtStart = save.best;
  }
  // Due generatori separati: uno SOLO per gli oggetti (la sequenza non
  // cambia mai) e uno per il resto (es. direzione iniziale)
  generator = createGenerator(createRng(seed));
  rng = createRng((seed ^ 0x5bd1e995) >>> 0);
  spawnIndex = 0;
  askTicket();
  nextSpec = nextFromGenerator();
  waitTimer = 0;
  recordCelebrated = false;

  state = 'playing';
  ui.setNumber(scoreEl, 0);
  $('hud-record').classList.remove('show');
  updateHud();
  setScreen(null);
  spawnObject();
}

// Nella sfida del giorno il livello di difficoltà dipende dal NUMERO
// dell'oggetto (1°, 2°, 3°...), non da quanti ne hai posati: così la
// sequenza è identica per tutti, qualunque cosa succeda in partita.
function nextFromGenerator() {
  const level = mode === 'daily' ? spawnIndex : score.placed;
  spawnIndex++;
  return generator.next(level);
}

function goToMenu() {
  ui.closeModal();
  state = 'menu';
  newWorld();
  nextSpec = null;
  updatePreview();
  $('start-best').textContent = save.best;
  updateDots();
  setScreen('start');
  // nuova versione arrivata durante la partita: ora è il momento giusto
  if (reloadWhenInMenu) location.reload();
}

function pauseGame() {
  if (state !== 'playing') return;
  state = 'paused';
  setScreen('pause');
}

function resumeGame() {
  if (state !== 'paused') return;
  ui.closeModal();
  state = 'playing';
  setScreen(null);
}

// Crollo: la fisica continua (si vede la torre cadere), poi dopo
// FX.overDelay secondi appare la schermata di game over
function gameOver() {
  state = 'over';
  current = null;
  shakeTimer = FX.shakeTime;
  overTimer = FX.overDelay;
  audio.playGameOver();
  haptics.gameOver();
  hud.classList.remove('visible');

  // statistiche, record, classifica, obiettivi e temi
  lastResult = recordGame(save, {
    mode, dateKey,
    score: score.score, placed: score.placed,
    perfects: score.perfects, bestCombo: score.bestCombo,
  });
  keepForWorld();
  native.countGame();
  persist(save);
  const isRecord = lastResult.isRecord && score.score > 0;

  $('new-record').classList.toggle('hidden', !isRecord);
  $('over-mode').classList.toggle('hidden', mode !== 'daily');
  $('over-mode').textContent = mode === 'daily' ? t('over.dailyMode', { day: formatDay(dateKey) }) : '';
  $('over-best').textContent = mode === 'daily' ? save.daily.results[dateKey].best : save.best;
  $('over-best-label').textContent = mode === 'daily' ? t('over.recordToday') : t('over.record');
  $('over-placed').textContent = score.placed;
  $('over-perfects').textContent = score.perfects;
  $('over-combo').textContent = score.bestCombo;
  ui.setNumber($('over-score'), 0);
  renderRewards(lastResult);
  showOnlineOver();
}

// Ricompense ottenute in questa partita (obiettivi e temi nuovi)
function renderRewards(result) {
  const box = $('over-rewards');
  box.replaceChildren();
  for (const a of result.newAchievements) box.append(chip(t('reward.achievement', { name: a.name }), 'reward'));
  for (const th of result.newThemes) box.append(chip(t('reward.theme', { name: th.name }), 'reward theme'));
  box.classList.toggle('hidden', box.children.length === 0);
}

function chip(text, cls) {
  const el = document.createElement('span');
  el.className = cls;
  el.textContent = text;
  return el;
}

// Chiamata quando il conto alla rovescia del crollo finisce
function showGameOver() {
  setScreen('over');
  ui.countTo($('over-score'), score.score, 0.6, reduced);
  if (lastResult && lastResult.isRecord && score.score > 0) {
    audio.playRecord();
    // coriandoli dall'alto dello schermo
    particles.burst(0, view.top + view.height * 0.2, theme.palettes.map((p) => p.base));
  }
}

// -------------------------------------------------------------
// L'oggetto in cima: comparsa, oscillazione, caduta
// -------------------------------------------------------------
// Il nuovo oggetto compare da un LATO a caso (mai al centro) e parte
// verso l'interno: così non si può fare punti toccando subito appena
// compare, bisogna aspettare il momento giusto.
function spawnObject() {
  current = buildPiece(nextSpec, 0, hangY(), theme.palettes);
  const halfW = (current.bounds.max.x - current.bounds.min.x) / 2;
  const limit = WORLD.width / 2 - halfW - TURN.edgeMargin;
  const side = rng() < 0.5 ? -1 : 1;
  const x = side * limit * (TURN.spawnSideMin + (1 - TURN.spawnSideMin) * rng());
  Body.setPosition(current, { x, y: hangY() });
  moveDir = -side; // si muove verso il centro
  // il prossimo è deciso subito, così l'anteprima è già pronta
  nextSpec = nextFromGenerator();
  updatePreview();
}

// Avanti e indietro. Non è nel mondo fisico: la gravità non lo tocca,
// lo spostiamo noi (e segue la telecamera)
function moveCurrent(dt) {
  const halfW = (current.bounds.max.x - current.bounds.min.x) / 2;
  const limit = WORLD.width / 2 - halfW - TURN.edgeMargin;
  let x = current.position.x + moveDir * speedFor(score.placed) * dt;
  if (x > limit) { x = limit; moveDir = -1; }
  if (x < -limit) { x = -limit; moveDir = 1; }
  Body.setPosition(current, { x, y: hangY() });
  current.spawnT += dt;
}

function dropCurrent() {
  if (state !== 'playing' || !current) return;
  // tocchi troppo veloci (mentre l'oggetto sta ancora comparendo) non contano
  if (current.spawnT < TURN.minDropDelay) return;
  current.spawnT = Math.max(current.spawnT, FX.spawnTime); // chiude l'animazione di comparsa
  physics.addPiece(current);
  audio.playRelease();
  haptics.drop(); // su iPhone è l'unico momento in cui il "tap" funziona
  lastDropped = current;
  current = null;
  waitTimer = 0;
}

// Primo contatto di un oggetto (chiamata da physics.js, che ha già
// gestito atterraggio morbido, rotazione e risveglio della torre)
function onLand(body) {
  if (state === 'menu') return;
  body.popT = 0; // animazione "pop"
  const strength = Math.min(1, (body.impactSpeed || 0) / PHYSICS.maxFallSpeed);
  const size = Math.min(1, body.area / 3200); // oggetti grandi → suono più basso
  audio.playImpact(strength, size);
  haptics.impact(strength);
  const width = body.bounds.max.x - body.bounds.min.x;
  particles.impact(body.position.x, body.bounds.max.y, width, body.palette.light, strength);
}

// -------------------------------------------------------------
// Controlli sugli oggetti caduti
// -------------------------------------------------------------
function checkPieces(dt) {
  for (const body of physics.pieces) {
    // sotto la piattaforma → fine partita
    if (body.position.y > FALL_LIMIT) {
      gameOver();
      return;
    }
    if (body.counted || !body.landed) continue;

    // "Fermo" davvero: dorme, oppure velocità quasi nulla
    const still = body.isSleeping ||
      (Body.getSpeed(body) < TURN.stillSpeed && Body.getAngularSpeed(body) < TURN.stillAngular);
    body.stillTime = still ? body.stillTime + dt : 0;

    if (body.stillTime > TURN.settleTime && body.position.y < PLATFORM.top) {
      body.counted = true; // da qui non darà mai più punti
      placePiece(body);
    }
  }
  physics.applyFreeze();
}

function placePiece(body) {
  const evaluation = evaluatePerfect(body);
  body.evaluation = evaluation; // utile per il debug
  const previousMultiplier = score.multiplier;
  const result = registerPlacement(score, evaluation.perfect);
  const width = body.bounds.max.x - body.bounds.min.x;

  if (result.isPerfect) {
    addFloater(body, `Perfect +${result.points}`, '#fff6b0', 17);
    particles.sparkle(body.position.x, body.bounds.min.y, width, theme.particles.sparkle);
    audio.playPerfect(result.combo);
    haptics.perfect();
    // nuovo moltiplicatore raggiunto
    if (result.multiplier > previousMultiplier) {
      addFloater(body, `x${result.multiplier}!`, '#ffd1e6', 22, -26);
      audio.playCombo(result.multiplier);
    }
  } else {
    addFloater(body, `+${result.points}`, '#ffffff', 15);
  }

  updateHud();
  ui.restartAnimation(scoreEl, 'bump');
  if (result.combo >= 2) ui.restartAnimation(comboEl, 'bump');
  checkLiveRecord(body);
}

// Nuovo record durante la partita: festeggiamo una volta sola
function checkLiveRecord(body) {
  if (recordCelebrated || bestAtStart === 0 || score.score <= bestAtStart) return;
  recordCelebrated = true;
  ui.restartAnimation($('hud-record'), 'show');
  audio.playRecord();
  particles.burst(body.position.x, body.bounds.min.y - 20, theme.palettes.map((p) => p.base));
}

function addFloater(body, text, color, size, offsetY = 0) {
  floaters.push({ x: body.position.x, y: body.bounds.min.y - 14 + offsetY, text, color, size, t: 0 });
}

// Il prossimo oggetto arriva quando il precedente si è fermato
// (ha dato i suoi punti) oppure dopo TURN.maxWait secondi
function updateSpawn(dt) {
  if (current) return;
  waitTimer += dt;
  if ((lastDropped && lastDropped.counted && waitTimer > TURN.minWait) || waitTimer >= TURN.maxWait) {
    spawnObject();
  }
}

// Gli oggetti caduti sotto la piattaforma svaniscono poco a poco
// e poi escono dal mondo fisico (memoria e calcoli)
function fadeFallen() {
  for (const body of [...physics.pieces]) {
    const below = body.position.y - FALL_LIMIT;
    if (below <= 0) continue;
    body.fade = Math.max(0, 1 - below / FX.fallenFade);
    if (body.fade === 0) physics.removePiece(body);
  }
}

// -------------------------------------------------------------
// Ciclo principale
// -------------------------------------------------------------
// requestAnimationFrame chiama frame() a ogni aggiornamento dello schermo
// (60 o 120 volte al secondo). La fisica invece avanza a passi FISSI:
// "accumulator" tiene il tempo non ancora simulato.
let lastTime = performance.now();
let accumulator = 0;

function frame(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.1);
  lastTime = now;

  if (state !== 'paused') {
    if (state === 'playing') {
      if (current) moveCurrent(dt);
      updateSpawn(dt);
    }

    accumulator += dt * 1000;
    let steps = 0;
    while (accumulator >= PHYSICS.stepMs && steps < PHYSICS.maxStepsPerFrame) {
      physics.step();
      accumulator -= PHYSICS.stepMs;
      steps++;
    }
    if (steps === PHYSICS.maxStepsPerFrame) accumulator = 0; // dispositivo in affanno: non accumulare ritardo

    if (state === 'playing') {
      checkPieces(dt);
      updateCamera(dt);
    }
    fadeFallen();

    if (state === 'over' && overTimer > 0) {
      overTimer -= dt;
      if (overTimer <= 0) showGameOver();
    }

    // timer delle animazioni
    for (const b of physics.pieces) if (b.popT >= 0) b.popT += dt;
    for (const f of floaters) f.t += dt;
    floaters = floaters.filter((f) => f.t < FX.floaterTime);
    shakeTimer = Math.max(0, shakeTimer - dt);
  } else {
    accumulator = 0;
  }
  particles.update(state === 'paused' ? 0 : dt, view.cssH); // in pausa si ferma tutto
  measureQuality(now - frameStart(now));

  // In pausa la scena è ferma: la disegniamo una volta sola e poi
  // smettiamo di ridisegnarla (risparmio di batteria)
  if (state !== 'paused' || !pausedFrameDrawn) {
    drawScene(ctx, view, {
      platform: physics.platform,
      pieces: physics.pieces,
      current,
      floaters,
      particles: particles.effects,
      ambient: QUALITY.levels[qualityLevel].ambient ? particles.ambient : null,
      shake: shakeTimer,
      reduced,
      theme,
    });
    pausedFrameDrawn = state === 'paused';
  }
  requestAnimationFrame(frame);
}

// -------------------------------------------------------------
// Qualità adattiva (degradazione controllata sui dispositivi lenti)
// -------------------------------------------------------------
let pausedFrameDrawn = false;
let qualityLevel = 0;
let slowTime = 0;       // da quanti secondi i frame sono lenti
let avgFrameMs = 16.7;  // media "mobile" della durata dei frame
let lastFrameStamp = 0;

// durata tra un frame e il precedente
function frameStart(now) {
  const prev = lastFrameStamp || now;
  lastFrameStamp = now;
  return prev;
}

function measureQuality(frameMs) {
  // misuriamo solo durante la partita e con la pagina visibile
  // (le schede in background rallentano apposta e falserebbero la misura)
  if (state !== 'playing' || document.hidden || frameMs > 200) return;
  avgFrameMs += (frameMs - avgFrameMs) * 0.05;
  if (avgFrameMs > QUALITY.slowFrameMs) slowTime += frameMs / 1000;
  else slowTime = 0;
  if (slowTime > QUALITY.checkSeconds && qualityLevel < QUALITY.levels.length - 1) {
    setQuality(qualityLevel + 1);
    slowTime = 0;
  }
}

function setQuality(level) {
  qualityLevel = level;
  particles.setQuality(QUALITY.levels[level].particles);
  resize(); // nuovo limite al devicePixelRatio
}

// -------------------------------------------------------------
// Input
// -------------------------------------------------------------
// "pointerdown" funziona con dito e mouse. I pulsanti HTML stanno
// sopra al canvas: toccarli NON fa cadere l'oggetto.
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.unlockAudio();
  if (!ui.isModalOpen()) dropCurrent();
});

// Tastiera su PC: spazio = lascia cadere, P/Esc = pausa
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && ui.isModalOpen()) { ui.closeModal(); return; }
  if (e.code === 'Space' && !e.repeat && state === 'playing') {
    e.preventDefault();
    audio.unlockAudio();
    dropCurrent();
  }
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (state === 'playing') pauseGame();
    else if (state === 'paused') resumeGame();
  }
});

// Suono leggero su ogni pulsante (e sblocco dell'audio al primo tocco)
document.addEventListener('click', (e) => {
  if (e.target.closest('button')) {
    audio.unlockAudio();
    audio.playClick();
  }
});

// Su iPhone l'audio si può sbloccare solo con eventi di "fine tocco"
// (touchend / pointerup), non con pointerdown: li ascoltiamo su tutta la pagina
document.addEventListener('touchend', audio.unlockAudio, { passive: true });
document.addEventListener('pointerup', audio.unlockAudio, { passive: true });

$('btn-play').addEventListener('click', () => startGame('classic'));
// tra una partita e l'altra, nell'app Android, ogni tanto c'è un annuncio
$('btn-retry').addEventListener('click', () => native.betweenGames(() => startGame())); // stessa modalità, un solo tocco
$('btn-daily-play').addEventListener('click', () => startGame('daily'));
$('btn-pause').addEventListener('click', pauseGame);
$('btn-resume').addEventListener('click', resumeGame);
$('btn-menu').addEventListener('click', goToMenu);
$('btn-home').addEventListener('click', () => native.betweenGames(goToMenu));
$('btn-share').addEventListener('click', async () => {
  const url = native.isNative ? native.SITE_URL : location.origin + location.pathname;
  const base = t('share.text', { score: score.score, placed: score.placed });
  const text = mode === 'daily' ? `${base} ${t('share.daily', { day: dateKey })}` : base;
  const result = await ui.shareScore({ title: SHARE.title, text, url });
  if (result === 'copied') {
    ui.toast(t('share.copied'));
  } else if (result === 'failed') {
    // ultima alternativa: mostriamo il testo, da selezionare e copiare a mano
    $('soon-title').textContent = t('share.title');
    $('soon-text').textContent = `${text} ${url}`;
    $('soon-text').classList.add('selectable');
    ui.openModal('panel-soon');
  }
});

// -------------------------------------------------------------
// Temi
// -------------------------------------------------------------
function applyTheme() {
  applyThemeToPage(theme);
  particles.initAmbient(theme.particles.ambientFactor);
  updatePreview();
}

function renderThemes() {
  const list = $('themes-list');
  list.replaceChildren();
  for (const t of THEMES) {
    const unlocked = save.themes.unlocked.includes(t.id);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'theme-card' + (unlocked ? '' : ' locked') + (t.id === theme.id ? ' selected' : '');
    card.setAttribute('aria-pressed', String(t.id === theme.id));

    // anteprima: sfondo del tema, piattaforma e tre blocchi nei suoi colori
    const preview = document.createElement('div');
    preview.className = 'theme-preview';
    preview.style.background = themeGradient(t);
    const blocks = [
      { w: 64, bottom: 10, color: t.platform.palette.base },
      { w: 30, bottom: 26, color: t.palettes[0].base },
      { w: 46, bottom: 42, color: t.palettes[1].base },
      { w: 22, bottom: 58, color: t.palettes[2].base },
    ];
    for (const b of blocks) {
      const el = document.createElement('span');
      el.className = 'blk';
      el.style.width = b.w + 'px';
      el.style.marginLeft = -b.w / 2 + 'px';
      el.style.bottom = b.bottom + 'px';
      el.style.background = b.color;
      preview.append(el);
    }

    const name = document.createElement('span');
    name.className = 'theme-name';
    name.textContent = t.name;
    const status = document.createElement('span');
    status.className = 'theme-status';
    status.textContent = t.id === theme.id ? tr('themes.inUse') : unlocked ? tr('themes.tap') : tr('themes.locked', { text: tr(`unlock.${t.id}`) });
    card.append(preview, name, status);

    card.addEventListener('click', () => {
      if (!unlocked) { ui.toast(tr('themes.unlockToast', { text: tr(`unlock.${t.id}`).toLowerCase() })); return; }
      theme = t;
      save.themes.selected = t.id;
      persist(save);
      applyTheme();
      renderThemes();
    });
    list.append(card);
  }
}

// -------------------------------------------------------------
// Obiettivi, statistiche, classifica
// -------------------------------------------------------------
let achTab = 'achievements';

function listItem({ icon, img, title, sub, value, done = true }) {
  const li = document.createElement('li');
  if (done) li.className = 'done';
  if (img) {
    const pic = document.createElement('img');
    pic.className = 'badge-img';
    pic.src = img;
    pic.alt = '';
    li.append(pic);
  } else if (icon !== undefined) {
    const i = document.createElement('span');
    i.className = 'icon';
    i.textContent = icon;
    li.append(i);
  }
  const main = document.createElement('div');
  main.className = 'main';
  const strong = document.createElement('strong');
  strong.textContent = title;
  main.append(strong);
  if (sub) {
    const span = document.createElement('span');
    span.textContent = sub;
    main.append(span);
  }
  li.append(main);
  if (value !== undefined) {
    const v = document.createElement('span');
    v.className = 'value';
    v.textContent = value;
    li.append(v);
  }
  return li;
}

function renderAchievements() {
  document.querySelectorAll('#panel-achievements .tab').forEach((tab) => {
    tab.setAttribute('aria-selected', String(tab.dataset.tab === achTab));
  });
  const body = $('ach-body');
  body.replaceChildren();
  const ul = document.createElement('ul');
  ul.className = 'list';
  const st = save.stats;

  if (achTab === 'achievements') {
    for (const a of ACHIEVEMENTS) {
      const when = save.achievements[a.id];
      ul.append(listItem({
        // medaglia colorata se sbloccato, lucchetto grigio se no
        img: `assets/badges/${when ? a.id : 'locked'}.webp`,
        title: a.name,
        sub: when ? `${t(`ach.${a.id}`)} · ${new Date(when).toLocaleDateString(locale())}` : t(`ach.${a.id}`),
        done: Boolean(when),
      }));
    }
  } else if (achTab === 'stats') {
    ul.classList.add('plain');
    const rows = [
      [t('stats.games'), st.gamesPlayed],
      [t('stats.best'), save.best],
      [t('stats.totalPlaced'), st.totalPlaced],
      [t('stats.bestPlaced'), st.bestPlaced],
      [t('stats.totalPerfects'), st.totalPerfects],
      [t('stats.bestCombo'), st.bestCombo],
      [t('stats.daily'), st.dailyCompleted],
      [t('stats.achievements'), `${Object.keys(save.achievements).length}/${ACHIEVEMENTS.length}`],
      [t('stats.themes'), `${save.themes.unlocked.length}/${THEMES.length}`],
    ];
    for (const [title, value] of rows) ul.append(listItem({ title, value }));
  } else {
    ul.classList.add('plain');
    renderWorldBoard(body);
    body.append(sectionTitle(t('board.mine')));
    if (save.leaderboard.length === 0) {
      const p = document.createElement('p');
      p.className = 'empty';
      p.textContent = t('board.noGames');
      body.append(p);
      return;
    }
    save.leaderboard.forEach((e, i) => {
      const date = e.date ? new Date(e.date).toLocaleDateString(locale()) : '';
      ul.append(listItem({ icon: i + 1, title: t('board.points', { n: e.score }), sub: t('board.row', { placed: e.placed, perfects: e.perfects, date }) }));
    });
  }
  body.append(ul);
}

function sectionTitle(text) {
  const h = document.createElement('h3');
  h.className = 'list-title';
  h.textContent = text;
  return h;
}

// -------------------------------------------------------------
// Classifica mondiale (online)
// -------------------------------------------------------------
// Il punteggio inviato è sempre il RECORD della modalità classica.
// Se l'invio fallisce (offline) si riprova alla prossima occasione.
let worldCache = null;     // ultima classifica scaricata
let sending = null;        // invio in corso

// Anti-trucchi: ogni partita classica ha un biglietto del server (vedi
// api/leaderboard.js). Senza biglietto (offline all'inizio) la partita
// vale per il record sul telefono ma non per la classifica mondiale.
let ticket = null;
let gameSeq = 0;

function askTicket() {
  ticket = null;
  if (mode !== 'classic') return;
  const seq = ++gameSeq;
  online.startTicket(save.profile.id).then((tk) => { if (seq === gameSeq) ticket = tk; });
}

// A fine partita: se è il miglior punteggio non ancora inviato, lo teniamo da parte
function keepForWorld() {
  const pr = save.profile;
  if (mode !== 'classic' || !ticket || score.score <= Math.max(pr.sent, pr.pending ? pr.pending.score : 0)) return;
  pr.pending = { score: score.score, placed: score.placed, perfects: score.perfects, ticket };
  ticket = null;
  gameSeq++; // un biglietto vale una volta sola
}

function syncBest() {
  const pr = save.profile;
  if (!pr.nick || !pr.pending) return Promise.resolve(null);
  if (sending) return sending;
  const p = pr.pending;
  sending = online.submitScore({ id: pr.id, nick: pr.nick, ...p }).then((data) => {
    pr.sent = Math.max(pr.sent, p.score);
    pr.pending = null;
    persist(save);
    worldCache = data;
    return data;
  }).catch((err) => {
    // rifiutato dal server (biglietto scaduto o non valido): non riproviamo
    if (err && err.status === 400) { pr.pending = null; persist(save); }
    return null;
  }).finally(() => { sending = null; });
  return sending;
}

// Salva il nickname e lo manda al server
async function setNick(nick) {
  save.profile.nick = nick;
  persist(save);
  $('nick-input').value = nick;
  if (save.profile.pending) return syncBest();
  return online.submitScore({ id: save.profile.id, nick }).then((d) => { worldCache = d; return d; }).catch(() => null);
}

function bindNickForm(formId, inputId) {
  const form = $(formId);
  const input = $(inputId);
  input.addEventListener('input', () => input.classList.remove('invalid'));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nick = online.cleanNick(input.value);
    if (!nick) {
      input.classList.add('invalid');
      ui.toast(t('nick.invalid'), 2600);
      return;
    }
    input.blur();
    ui.toast(t('nick.saved'));
    await setNick(nick);
    if (formId === 'over-nick') showOnlineOver();
  });
}

// Parte "classifica mondiale" della schermata di game over
async function showOnlineOver() {
  const form = $('over-nick');
  const rank = $('over-rank');
  form.classList.add('hidden');
  rank.classList.add('hidden');
  if (mode !== 'classic' || save.best <= 0) return;
  if (!save.profile.nick) {
    $('over-nick-input').value = '';
    form.classList.remove('hidden');
    return;
  }
  rank.classList.remove('hidden');
  rank.textContent = t('over.rankLoading');
  const data = (await syncBest()) || (await online.fetchTop(save.profile.id).catch(() => null));
  if (data) worldCache = data;
  if (data && data.me) {
    rank.replaceChildren(t('over.rank'), Object.assign(document.createElement('strong'), { textContent: `#${data.me.rank}` }));
  } else {
    rank.textContent = t('over.rankOffline');
  }
}

// Elenco dei primi 50 dentro il pannello Obiettivi → Classifica
function renderWorldBoard(body) {
  const box = document.createElement('div');
  body.append(sectionTitle(t('board.world')), box);
  if (!save.profile.nick) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = t('board.noNick');
    box.append(p);
  }
  const draw = (data) => {
    box.querySelectorAll('ul, .loading').forEach((el) => el.remove());
    if (!data) {
      const p = document.createElement('p');
      p.className = 'empty loading';
      p.textContent = t('board.offline');
      box.append(p);
      return;
    }
    if (data.entries.length === 0) {
      const p = document.createElement('p');
      p.className = 'empty loading';
      p.textContent = t('board.empty');
      box.append(p);
      return;
    }
    const ul = document.createElement('ul');
    ul.className = 'list plain';
    for (const e of data.entries) {
      const li = listItem({ icon: e.rank, title: e.nick, value: e.score });
      if (e.me) li.classList.add('me');
      ul.append(li);
    }
    if (data.me && data.me.rank > data.entries.length) {
      const li = listItem({ icon: data.me.rank, title: t('board.you', { nick: save.profile.nick }), value: data.me.score });
      li.classList.add('me');
      ul.append(li);
    }
    box.append(ul);
  };
  if (worldCache) draw(worldCache);
  else {
    const p = document.createElement('p');
    p.className = 'empty loading';
    p.textContent = t('board.loading');
    box.append(p);
  }
  syncBest()
    .then((d) => d || online.fetchTop(save.profile.id))
    .then((d) => { worldCache = d; draw(d); })
    .catch(() => { if (!worldCache) draw(null); });
}

bindNickForm('over-nick', 'over-nick-input');

document.querySelectorAll('#panel-achievements .tab').forEach((tab) => {
  tab.addEventListener('click', () => { achTab = tab.dataset.tab; renderAchievements(); });
});

// Puntino "novità" su Temi e Obiettivi
function updateDots() {
  const newThemes = save.themes.unlocked.some((id) => !save.seen.themes.includes(id));
  const newAch = Object.keys(save.achievements).some((id) => !save.seen.achievements.includes(id));
  $('dot-themes').classList.toggle('hidden', !newThemes);
  $('dot-achievements').classList.toggle('hidden', !newAch);
}

function markSeen(kind) {
  save.seen[kind] = kind === 'themes' ? [...save.themes.unlocked] : Object.keys(save.achievements);
  persist(save);
  updateDots();
}

// -------------------------------------------------------------
// Sfida del giorno
// -------------------------------------------------------------
let countdownTimer = 0;
let dailyShownFor = ''; // giorno mostrato nel pannello

function renderDaily() {
  const today = utcDateKey();
  dailyShownFor = today;
  const result = save.daily.results[today];
  $('daily-date').textContent = formatDay(today);
  $('daily-best').textContent = result ? result.best : 0;
  $('daily-attempts').textContent = result ? result.attempts : 0;
  $('btn-daily-play').textContent = result ? t('daily.retry') : t('daily.play');

  // ultimi giorni giocati
  const history = $('daily-history');
  history.replaceChildren();
  Object.keys(save.daily.results).sort().reverse().filter((d) => d !== today).slice(0, 6).forEach((d) => {
    history.append(chip(`${formatDay(d)}: ${save.daily.results[d].best}`, ''));
  });
  updateCountdown();
}

function updateCountdown() {
  if (!$('panel-daily').classList.contains('visible')) { clearInterval(countdownTimer); return; }
  // è iniziato un nuovo giorno UTC mentre il pannello era aperto
  if (utcDateKey() !== dailyShownFor) { renderDaily(); return; }
  $('daily-countdown').textContent = formatCountdown(msUntilNextDaily());
}

// -------------------------------------------------------------
// Pulsanti che aprono un pannello (data-panel="...")
// -------------------------------------------------------------
document.querySelectorAll('[data-panel]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const panel = btn.dataset.panel;
    if (panel === 'settings') {
      ui.openModal('panel-settings');
    } else if (panel === 'themes') {
      renderThemes();
      ui.openModal('panel-themes');
      markSeen('themes');
    } else if (panel === 'achievements') {
      renderAchievements();
      ui.openModal('panel-achievements');
      markSeen('achievements');
    } else if (panel === 'daily') {
      ui.openModal('panel-daily');
      renderDaily();
      clearInterval(countdownTimer);
      countdownTimer = setInterval(updateCountdown, 1000);
    }
  });
});

// App in background (notifica, cambio app) → pausa
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });

// Safari iOS: niente pinch-zoom, scroll o zoom col doppio tap.
// Eccezione: dentro i pannelli con elenchi (.scrollable) il dito deve poter scorrere.
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => {
  if (!e.target.closest('.scrollable')) e.preventDefault();
}, { passive: false });
document.addEventListener('dblclick', (e) => e.preventDefault());

// Ridimensionamento e rotazione dello schermo: raggruppati in un solo
// ricalcolo per frame (alcuni browser inviano molti eventi di fila)
let resizeQueued = false;
function queueResize() {
  if (resizeQueued) return;
  resizeQueued = true;
  requestAnimationFrame(() => { resizeQueued = false; resize(); pausedFrameDrawn = false; });
}
window.addEventListener('resize', queueResize);
window.addEventListener('orientationchange', () => setTimeout(queueResize, 150));
if (window.visualViewport) window.visualViewport.addEventListener('resize', queueResize);

// -------------------------------------------------------------
// PWA: service worker (funzionamento offline e aggiornamenti)
// -------------------------------------------------------------
let reloadWhenInMenu = false; // nuova versione attiva: ricarica appena sei nel menu

// Ricarica la pagina per usare la nuova versione, ma MAI a metà partita
function reloadForUpdate() {
  if (state === 'playing' || state === 'paused' || state === 'over') {
    reloadWhenInMenu = true; // lo faremo al ritorno nel menu
    return;
  }
  location.reload();
}

// In sviluppo (localhost) il service worker è disattivato: terrebbe
// in cache i file vecchi mentre li modifichi. Per provarlo in locale
// apri http://localhost:8000/?sw=1
function setupServiceWorker() {
  if (!('serviceWorker' in navigator) || native.isNative) return; // l'app Android ha già i file dentro
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (isLocal && !new URLSearchParams(location.search).has('sw')) {
    // togliamo eventuali service worker e cache rimasti da una prova con ?sw=1
    navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => r.unregister()));
    if (window.caches) caches.keys().then((keys) => keys.filter((k) => k.startsWith('dontfall-')).forEach((k) => caches.delete(k)));
    return;
  }

  // Gli aggiornamenti sono automatici: la nuova versione si installa da
  // sola (sw.js), poi la pagina si ricarica quando sei nel menu.
  // Nessun pulsante da toccare.
  navigator.serviceWorker.register('sw.js').catch(() => {
    /* senza service worker il gioco funziona lo stesso, solo online */
  });

  // Alla PRIMA installazione non c'era una versione precedente: niente ricarica
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) reloadForUpdate();
  });
}

// -------------------------------------------------------------
// Avvio
// -------------------------------------------------------------
// Obiettivi e temi già meritati con i dati salvati (es. un record
// fatto con una versione precedente del gioco)
if (unlockAchievements(save).length + unlockThemes(save).length > 0) persist(save);

ui.setupModals();
bindSettings();
applySettings();
persist(save);   // salva subito l'id anonimo del giocatore
syncBest();      // record non ancora inviato (es. eri offline)
applyTheme();
goToMenu();
resize();
requestAnimationFrame(frame);
setupServiceWorker();

// -------------------------------------------------------------
// App Android: pubblicità, tasto Indietro, app in background
// -------------------------------------------------------------
native.setupAds({
  onAdStart: () => audio.suspendAudio(),
  onAdEnd: () => audio.unlockAudio(),
  onPrivacyRequired: () => $('set-adprivacy').classList.remove('hidden'),
});
$('set-adprivacy').addEventListener('click', native.showAdPrivacy);
// Indietro: chiude la tastiera, poi il pannello aperto, poi mette in pausa,
// poi torna al menu; dal menu esce dall'app
native.setupAppEvents({
  onBack(exit) {
    const el = document.activeElement;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT')) { el.blur(); return; }
    if (ui.isModalOpen()) { ui.closeModal(); return; }
    if (state === 'playing') { pauseGame(); return; }
    if (state === 'paused') { goToMenu(); return; }
    if (state === 'over') { native.betweenGames(goToMenu); return; }
    exit();
  },
  onPause() { pauseGame(); persist(save); },
});

// Accesso di debug dalla console del browser (es. dontFall.score).
// Non serve al gioco: è comodo per i test.
window.dontFall = {
  get state() { return state; },
  get mode() { return mode; },
  get score() { return score; },
  get physics() { return physics; },
  get current() { return current; },
  get nextSpec() { return nextSpec; },
  get view() { return view; },
  get save() { return save; },
  get theme() { return theme; },
  get particles() { return particles; },
  get quality() { return { level: qualityLevel, avgFrameMs, dpr: view.dpr }; },
  setQuality,
  drop: dropCurrent,
  start: startGame,
  tierFor,
  speedFor,
};

