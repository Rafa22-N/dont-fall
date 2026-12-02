// =============================================================
//  tests/run.js — test automatici del gameplay (Fase 1).
//  Usano gli stessi moduli del gioco, senza rendering e senza input.
// =============================================================
import { PHYSICS, TURN, FALL_LIMIT, PLATFORM, DIFFICULTY, SCORING, STORAGE_KEYS } from '../js/config.js';
import { loadSave, SAVE_VERSION, migrate, sanitize, defaults } from '../js/storage.js';
import { dailySeed, utcDateKey, msUntilNextDaily } from '../js/daily.js';
import { recordGame } from '../js/progress.js';
import { ACHIEVEMENTS } from '../js/achievements.js';
import { THEMES } from '../js/themes.js';
import { createRng } from '../js/rng.js';
import { createGenerator, buildPiece, tierFor, speedFor } from '../js/pieces.js';
import { createPhysics } from '../js/physics.js';
import { createScore, registerPlacement, evaluatePerfect, multiplierFor } from '../js/scoring.js';

const { Body } = Matter;
const results = [];

function test(name, fn) {
  try {
    const detail = fn();
    results.push({ name, ok: true, detail });
  } catch (err) {
    results.push({ name, ok: false, detail: err.message });
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

// ---------- utilità di simulazione ----------
function isStill(b) {
  return b.isSleeping || (Body.getSpeed(b) < TURN.stillSpeed && Body.getAngularSpeed(b) < TURN.stillAngular);
}

// Lascia cadere "spec" sopra la torre in x e simula finché si ferma (max 6 s)
function dropAndSettle(phys, spec, x) {
  let topY = PLATFORM.top;
  for (const b of phys.pieces) if (b.counted) topY = Math.min(topY, b.bounds.min.y);
  const body = buildPiece(spec, x, topY - 260);
  phys.addPiece(body);
  let still = 0;
  for (let t = 0; t < 6; t += PHYSICS.stepMs / 1000) {
    phys.step();
    if (phys.pieces.some((b) => b.position.y > FALL_LIMIT)) return { body, collapsed: true };
    if (body.landed) {
      still = isStill(body) ? still + PHYSICS.stepMs / 1000 : 0;
      if (still > TURN.settleTime) return { body, collapsed: false, settled: true };
    }
  }
  return { body, collapsed: false, settled: false };
}

// Oggetto A sulla piattaforma, poi B sopra con un certo spostamento
function pairCase(typeA, typeB, offset) {
  const phys = createPhysics({ onLand() {} });
  const a = dropAndSettle(phys, { type: typeA, k: 1, palette: 0, tilt: 0, mirror: false }, 0);
  a.body.counted = true;
  const b = dropAndSettle(phys, { type: typeB, k: 1.05, palette: 1, tilt: 0, mirror: false }, a.body.position.x + offset);
  const fell = b.collapsed || b.body.position.y > a.body.position.y;
  phys.destroy();
  return fell;
}

// Partita automatica con mira perfetta (o con errore "noise") sul pezzo più alto
function autoGame(seed, maxPieces, noise) {
  const rng = createRng(seed);
  const aim = createRng(seed ^ 0x9e3779b9);
  const phys = createPhysics({ onLand() {} });
  const gen = createGenerator(rng);
  const score = createScore();
  let collapsedAt = null, unsettled = 0, scoreCalls = 0;
  let stepMs = 0, steps = 0;
  const reasons = {};
  for (let i = 0; i < maxPieces; i++) {
    let top = null;
    for (const b of phys.pieces) if (b.counted && (!top || b.bounds.min.y < top.bounds.min.y)) top = b;
    const x = (top ? top.position.x : 0) + (aim() * 2 - 1) * noise;
    const t0 = performance.now();
    const r = dropAndSettle(phys, gen.next(score.placed), x);
    stepMs += performance.now() - t0; steps++;
    if (r.collapsed) { collapsedAt = i; break; }
    if (!r.settled) { unsettled++; continue; }
    if (!r.body.counted) {
      r.body.counted = true;
      const ev = evaluatePerfect(r.body);
      reasons[ev.reason] = (reasons[ev.reason] || 0) + 1;
      registerPlacement(score, ev.perfect);
      scoreCalls++;
    }
  }
  const counted = phys.pieces.filter((b) => b.counted).length;
  const out = { seed, noise, placed: score.placed, score: score.score, perfects: score.perfects, bestCombo: score.bestCombo, collapsedAt, unsettled, reasons, counted, scoreCalls, msPerPiece: +(stepMs / steps).toFixed(1) };
  phys.destroy();
  return out;
}

// ---------- TEST ----------

test('Stabilità: pezzo in equilibrio NON cade, pezzo sbilanciato cade', () => {
  // [sotto, sopra, spostamento, deve cadere?]
  const cases = [
    ['square', 'rect', 0, false], ['square', 'rect', 8, false], ['square', 'long', 0, false],
    ['rect', 'square', 10, false], ['long', 'rect', 15, false], ['rect', 'rect', 14, false],
    ['trapezoid', 'rect', 8, false], ['square', 'square', 8, false],
    // il triangolo ha la punta smussata: sopra ci si deve poter appoggiare
    ['triangle', 'long', 0, false], ['triangle', 'rect', 6, false], ['triangle', 'square', 6, false],
    ['square', 'rect', 40, true], ['rect', 'rect', 45, true], ['square', 'square', 38, true],
  ];
  const wrong = [];
  for (const [a, b, off, shouldFall] of cases) {
    const fell = pairCase(a, b, off);
    if (fell !== shouldFall) wrong.push(`${b} su ${a} spostato ${off}: ${fell ? 'cade' : 'resta'}`);
  }
  assert(wrong.length === 0, 'Risultati errati: ' + wrong.join('; '));
  return `${cases.length} casi corretti`;
});

// Torre di forme "piatte" (primo livello) con mira perfetta: misura la
// stabilità numerica pura. Se crolla, è un difetto della simulazione.
function easyTower(seed, n) {
  const gen = createGenerator(createRng(seed));
  const phys = createPhysics({ onLand() {} });
  let collapsedAt = null, maxStep = 0, sum = 0, steps = 0;
  for (let i = 0; i < n; i++) {
    let top = null;
    for (const b of phys.pieces) if (b.counted && (!top || b.bounds.min.y < top.bounds.min.y)) top = b;
    const t0 = performance.now();
    const r = dropAndSettle(phys, gen.next(0), top ? top.position.x : 0);
    sum += performance.now() - t0; steps++;
    if (r.collapsed) { collapsedAt = i; break; }
    r.body.counted = true;
  }
  const out = { seed, pieces: phys.pieces.length, collapsedAt, msPerPiece: +(sum / steps).toFixed(1) };
  phys.destroy();
  return out;
}

test('Torre alta: 80 pezzi centrati non crollano da soli (niente "creep")', () => {
  const games = [1, 2, 3].map((s) => easyTower(s, 80));
  const failed = games.filter((g) => g.collapsedAt !== null);
  assert(failed.length === 0, 'Crollo senza errore del giocatore: ' + JSON.stringify(failed));
  return games.map((g) => `seed ${g.seed}: ${g.pieces} pezzi, ${g.msPerPiece} ms di calcolo per pezzo`).join('\n');
});

test('Peso reale: una torre "a scalini" troppo sbilanciata crolla', () => {
  // Quadrati uno sopra l'altro, ognuno spostato di 12 unità a destra:
  // prima o poi il baricentro della parte alta esce dall'appoggio.
  const phys = createPhysics({ onLand() {} });
  let x = 0, collapsedAt = null;
  for (let i = 0; i < 25; i++) {
    const r = dropAndSettle(phys, { type: 'square', k: 1, palette: i % 8, tilt: 0, mirror: false }, x);
    if (r.collapsed || !r.settled) { collapsedAt = i; break; }
    r.body.counted = true;
    x = r.body.position.x + 12;
  }
  phys.destroy();
  assert(collapsedAt !== null, 'La torre sbilanciata non è mai crollata: fisica troppo "incollata"');
  assert(collapsedAt >= 2, 'Crollo troppo precoce: ' + collapsedAt);
  return `crollo al pezzo ${collapsedAt}`;
});

test('Torre dinamica: con errori di mira la torre può crollare', () => {
  const games = [11, 12, 13, 14, 15].map((s) => autoGame(s, 35, 22));
  const collapsed = games.filter((g) => g.collapsedAt !== null).length;
  assert(collapsed >= 1, 'Nessun crollo anche con mira imprecisa: la torre è troppo "incollata"');
  return games.map((g) => `seed ${g.seed}: crollo al pezzo ${g.collapsedAt ?? '—'}`).join('\n');
});

test('Punti assegnati una sola volta per oggetto', () => {
  const g = autoGame(21, 20, 4);
  assert(g.scoreCalls === g.placed && g.counted === g.placed, JSON.stringify(g));
  return `${g.placed} oggetti, ${g.scoreCalls} assegnazioni`;
});

test('Perfect Drop: centrati = perfetti, decentrati = no', () => {
  const g = autoGame(31, 12, 0);
  const off = autoGame(31, 12, 18);
  assert(g.perfects >= g.placed * 0.7, 'Troppo pochi perfect con mira perfetta: ' + JSON.stringify(g.reasons));
  assert(off.perfects < off.placed, 'Tutti perfect anche con mira imprecisa: ' + JSON.stringify(off.reasons));
  return `mira perfetta: ${g.perfects}/${g.placed} — imprecisa: ${off.perfects}/${off.placed} ${JSON.stringify(off.reasons)}`;
});

test('Combo e moltiplicatore (x2 a 3, x3 a 5, x4 a 10, massimo x4)', () => {
  const s = createScore();
  const mults = [];
  for (let i = 0; i < 14; i++) mults.push(registerPlacement(s, true).multiplier);
  assert(mults[1] === 1 && mults[2] === 2 && mults[4] === 3 && mults[9] === 4 && mults[13] === 4, mults.join(','));
  registerPlacement(s, false);
  assert(s.combo === 0 && s.multiplier === 1 && s.bestCombo === 14, 'la combo non si chiude correttamente');
  assert(multiplierFor(1000) <= SCORING.maxMultiplier, 'moltiplicatore oltre il limite');
  return `moltiplicatori: ${mults.join(' ')} — punteggio ${s.score}`;
});

test('Generatore deterministico (stesso seed = stessa sequenza)', () => {
  const a = createGenerator(createRng(42)), b = createGenerator(createRng(42));
  for (let i = 0; i < 200; i++) {
    const sa = a.next(i), sb = b.next(i);
    assert(JSON.stringify(sa) === JSON.stringify(sb), 'sequenze diverse al pezzo ' + i);
  }
  return '200 oggetti identici';
});

test('Progressione: forme consentite per livello e regole anti-frustrazione', () => {
  const gen = createGenerator(createRng(7));
  const lastSeen = {};
  const report = [];
  for (const tier of DIFFICULTY.tiers) {
    const counts = {};
    let tilted = 0;
    for (let i = 0; i < 400; i++) {
      const placed = tier.from + (i % 10);
      const spec = gen.next(placed);
      assert(tierFor(placed).weights[spec.type] > 0, `${spec.type} non previsto a ${placed} oggetti`);
      const gap = DIFFICULTY.minGap[spec.type];
      if (gap && lastSeen[spec.type] != null) assert(i - lastSeen[spec.type] > gap || i < lastSeen[spec.type], `${spec.type} troppo ravvicinato`);
      lastSeen[spec.type] = i;
      counts[spec.type] = (counts[spec.type] || 0) + 1;
      if (spec.tilt) tilted++;
    }
    for (const k in lastSeen) lastSeen[k] = null;
    if (tier.tiltChance === 0) assert(tilted === 0, `inclinazioni non previste dal livello ${tier.from}`);
    report.push(`da ${tier.from}: velocità ${tier.speed}, ${JSON.stringify(counts)}, inclinati ${tilted}`);
  }
  assert(speedFor(100000) === DIFFICULTY.speedMax, 'manca il tetto alla velocità');
  return report.join('\n');
});

test('Forme a L e T: collisioni coerenti con la forma (nessuna parte sovrapposta)', () => {
  for (const type of ['L', 'T']) {
    const body = buildPiece({ type, k: 1, palette: 0, tilt: 0, mirror: false }, 0, 0);
    const [a, b] = body.parts.slice(1);
    // area totale delle parti = area della forma (nessuna zona contata due volte)
    const overlapX = Math.min(a.bounds.max.x, b.bounds.max.x) - Math.max(a.bounds.min.x, b.bounds.min.x);
    const overlapY = Math.min(a.bounds.max.y, b.bounds.max.y) - Math.max(a.bounds.min.y, b.bounds.min.y);
    assert(!(overlapX > 0.5 && overlapY > 0.5), `${type}: parti sovrapposte`);
    assert(Math.abs(body.mass - (a.mass + b.mass)) < 1e-9, `${type}: massa incoerente`);
  }
  return 'L e T formate da due parti che si toccano senza sovrapporsi';
});

test('Salvataggio: dati corrotti, vecchio record conservato', () => {
  // salviamo i dati veri del giocatore e li rimettiamo alla fine
  const keys = [STORAGE_KEYS.save, STORAGE_KEYS.legacyBest];
  const backup = keys.map((k) => localStorage.getItem(k));
  try {
    localStorage.setItem(STORAGE_KEYS.save, '{ non è json');
    localStorage.setItem(STORAGE_KEYS.legacyBest, '57');
    let s = loadSave();
    assert(s.best === 57 && s.version === SAVE_VERSION, 'record vecchio perso con dati corrotti: ' + JSON.stringify(s));
    assert(s.settings.sound === true, 'impostazioni di default mancanti');

    localStorage.setItem(STORAGE_KEYS.save, JSON.stringify({ version: 1, best: 'abc', settings: { sound: 'sì', vibration: false } }));
    localStorage.removeItem(STORAGE_KEYS.legacyBest);
    s = loadSave();
    assert(s.best === 0 && s.settings.sound === true && s.settings.vibration === false, 'campi non validi non corretti: ' + JSON.stringify(s));
    return 'dati corrotti → default; record delle versioni precedenti conservato';
  } finally {
    keys.forEach((k, i) => (backup[i] === null ? localStorage.removeItem(k) : localStorage.setItem(k, backup[i])));
  }
});

// ---------- Fase 3 ----------

test('Sfida del giorno: stessa data = stessa sequenza, date diverse = sequenze diverse', () => {
  const seq = (day, n = 60) => {
    const gen = createGenerator(createRng(dailySeed(day)));
    return Array.from({ length: n }, (_, i) => JSON.stringify(gen.next(i)));
  };
  const a = seq('2026-12-02'), b = seq('2026-12-02'), c = seq('2026-12-03');
  assert(a.join() === b.join(), 'la stessa data produce sequenze diverse');
  assert(a.join() !== c.join(), 'date diverse producono la stessa sequenza');
  assert(utcDateKey(new Date('2026-12-02T23:59:59Z')) === '2026-12-02', 'data UTC sbagliata');
  assert(msUntilNextDaily(new Date('2026-12-02T23:00:00Z')) === 3600000, 'countdown sbagliato');
  return `seed 2026-12-02 = ${dailySeed('2026-12-02')}, primi oggetti: ${a.slice(0, 4).map((s) => JSON.parse(s).type).join(', ')}`;
});

test('Salvataggio: migrazione dalla versione 1 conserva record e impostazioni', () => {
  const v1 = { version: 1, best: 131, settings: { sound: false, vibration: true, reduceMotion: true } };
  const s = sanitize(migrate(v1));
  assert(s.version === SAVE_VERSION && s.best === 131, 'record perso: ' + JSON.stringify(s));
  assert(s.settings.sound === false && s.settings.reduceMotion === true, 'impostazioni perse');
  assert(s.stats.bestScore === 131 && s.themes.selected === 'dreamy', 'nuovi campi non inizializzati');
  const broken = sanitize(migrate({ version: 2, stats: 'x', themes: { unlocked: 5, selected: 'boh' }, leaderboard: [{ score: 'a' }, null, 7] }));
  assert(broken.themes.selected === 'dreamy' && broken.stats.gamesPlayed === 0, 'dati corrotti non gestiti');
  return 'v1 → v2 ok, campi corrotti sostituiti dai default';
});

test('Fine partita: record classico e giornaliero separati, classifica ordinata (max 10)', () => {
  const save = defaults();
  recordGame(save, { mode: 'daily', dateKey: '2026-12-02', score: 90, placed: 20, perfects: 10, bestCombo: 6 });
  assert(save.best === 0 && save.leaderboard.length === 0, 'la sfida del giorno ha toccato il record classico');
  assert(save.daily.results['2026-12-02'].best === 90 && save.stats.dailyCompleted === 1, 'record giornaliero mancante');
  recordGame(save, { mode: 'daily', dateKey: '2026-12-02', score: 40, placed: 9, perfects: 2, bestCombo: 1 });
  assert(save.stats.dailyCompleted === 1 && save.daily.results['2026-12-02'].attempts === 2, 'riprovare la stessa sfida conta come nuova sfida completata');
  for (let i = 1; i <= 12; i++) recordGame(save, { mode: 'classic', score: i * 5, placed: i, perfects: 0, bestCombo: 0 });
  assert(save.leaderboard.length === 10 && save.leaderboard[0].score === 60 && save.leaderboard[9].score === 15, 'classifica errata');
  assert(save.best === 60 && save.stats.gamesPlayed === 14 && save.stats.bestScore === 90, 'statistiche errate: ' + JSON.stringify(save.stats));
  return `record classico ${save.best}, giornaliero 90, classifica ${save.leaderboard.map((e) => e.score).join(' ')}`;
});

test('Obiettivi e temi si sbloccano una volta sola, al raggiungimento', () => {
  const save = defaults();
  let r = recordGame(save, { mode: 'classic', score: 30, placed: 12, perfects: 6, bestCombo: 5 });
  const names = r.newAchievements.map((a) => a.id).sort().join(',');
  assert(names === 'first-tower,getting-higher,perfectionist', 'obiettivi sbloccati: ' + names);
  assert(r.newThemes.map((t) => t.id).join() === 'cotton', 'temi sbloccati: ' + r.newThemes.map((t) => t.id));
  r = recordGame(save, { mode: 'classic', score: 31, placed: 12, perfects: 6, bestCombo: 5 });
  assert(r.newAchievements.length === 0 && r.newThemes.length === 0, 'sblocchi ripetuti');
  return `${Object.keys(save.achievements).length}/${ACHIEVEMENTS.length} obiettivi, temi: ${save.themes.unlocked.join(', ')}`;
});

test('I temi cambiano solo i colori: forma e massa identiche', () => {
  const spec = { type: 'L', k: 1.1, palette: 3, tilt: 0.2, mirror: true };
  const masses = THEMES.map((t) => buildPiece(spec, 0, 0, t.palettes).mass.toFixed(6));
  assert(new Set(masses).size === 1, 'massa diversa tra i temi: ' + masses.join(' '));
  for (const t of THEMES) assert(t.palettes.length === 8 && t.palettes.every((p) => p.base && p.light && p.dark), `palette incompleta in ${t.id}`);
  return `${THEMES.length} temi, stessa massa ${masses[0]}`;
});

// ---------- Fase 4 ----------

test('Situazione limite: 12 oggetti lasciati cadere insieme', () => {
  const phys = createPhysics({ onLand() {} });
  const gen = createGenerator(createRng(99));
  for (let i = 0; i < 12; i++) {
    const b = buildPiece(gen.next(30), (i % 4 - 1.5) * 30, -300 - i * 45);
    phys.addPiece(b);
  }
  let maxSpeed = 0;
  for (let i = 0; i < 600; i++) {
    phys.step();
    for (const b of phys.pieces) {
      assert(Number.isFinite(b.position.x) && Number.isFinite(b.position.y), 'posizione non valida (NaN)');
      // gli oggetti caduti oltre il bordo accelerano giustamente: contiamo
      // solo quelli ancora sopra la piattaforma
      if (b.position.y < PLATFORM.top) maxSpeed = Math.max(maxSpeed, Matter.Body.getSpeed(b));
    }
  }
  phys.destroy();
  // con la velocità di caduta limitata nessun oggetto deve "esplodere" via
  assert(maxSpeed < 40, 'velocità anomala: ' + maxSpeed.toFixed(1));
  return `nessun valore non valido, velocità massima ${maxSpeed.toFixed(1)}`;
});

test('Prestazioni: torre di 100 oggetti, costo della fisica per passo', () => {
  const g = easyTower(5, 100);
  const phys = createPhysics({ onLand() {} });
  // ricostruiamo una torre alta e misuriamo il costo di un passo con tutti i corpi svegli
  const gen = createGenerator(createRng(5));
  let y = -20;
  for (let i = 0; i < 100; i++) {
    const b = buildPiece(gen.next(0), 0, y);
    y -= b.bounds.max.y - b.bounds.min.y + 1;
    phys.addPiece(b);
    b.landed = true; phys.releaseSpin(b);
  }
  const t0 = performance.now();
  for (let i = 0; i < 120; i++) phys.step();
  const perStep = (performance.now() - t0) / 120;
  phys.destroy();
  assert(g.collapsedAt === null, 'la torre da 100 è crollata da sola: ' + JSON.stringify(g));
  assert(perStep < 8, `passo troppo lento: ${perStep.toFixed(2)} ms`);
  return `100 pezzi senza crolli; ${perStep.toFixed(2)} ms per passo con 100 corpi svegli (su questo PC)`;
});

test('PWA: manifest valido e tutti i file offline esistono', async () => {
  return 'vedi test asincrono sotto';
});

// ---------- test asincroni (richieste di rete al server locale) ----------
async function pwaTest() {
  const name = 'PWA: manifest valido e tutti i file offline esistono';
  const entry = results.find((r) => r.name === name);
  try {
    const manifest = await (await fetch('../manifest.webmanifest', { cache: 'no-store' })).json();
    assert(manifest.name && manifest.start_url && manifest.display === 'standalone', 'manifest incompleto');
    const sizes = manifest.icons.map((i) => `${i.sizes}/${i.purpose}`);
    assert(sizes.includes('192x192/any') && sizes.includes('512x512/any') && sizes.includes('512x512/maskable'), 'icone mancanti: ' + sizes);
    const swText = await (await fetch('../sw.js', { cache: 'no-store' })).text();
    const files = [...swText.matchAll(/'(\.\/[^']*)'/g)].map((m) => m[1]);
    const missing = [];
    for (const f of [...files, ...manifest.icons.map((i) => './' + i.src)]) {
      const res = await fetch('../' + f.slice(2), { cache: 'no-store' });
      if (!res.ok) missing.push(f);
    }
    assert(missing.length === 0, 'file mancanti: ' + missing.join(', '));
    assert(!/const VERSION = 'dev'/.test(swText), 'sw.js non generato: lancia python tools/build_sw.py');
    Object.assign(entry, { ok: true, detail: `${files.length} file in cache tutti presenti, 3 icone nel manifest` });
  } catch (err) {
    Object.assign(entry, { ok: false, detail: err.message });
  }
}
await pwaTest();

// ---------- risultati ----------
const out = document.getElementById('out');
const failed = results.filter((r) => !r.ok).length;
out.innerHTML = `<p class="${failed ? 'fail' : 'ok'}">${results.length - failed}/${results.length} test superati</p>` +
  results.map((r) => `<h3 class="${r.ok ? 'ok' : 'fail'}">${r.ok ? '✔' : '✘'} ${r.name}</h3><pre>${r.detail ?? ''}</pre>`).join('');
window.testResults = results;
