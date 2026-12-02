// =============================================================
//  audio.js — suoni generati con la Web Audio API (nessun file audio).
//
//  Un suono si costruisce collegando dei "nodi":
//    oscillatore (genera l'onda) → gain (volume) → uscita
//  e programmando come cambiano frequenza e volume nel tempo.
//
//  Identità sonora: note morbide (onde sinusoidali e triangolari),
//  scala pentatonica (suona sempre "bene", rilassante) e una leggera
//  eco che dà spazio al suono.
//
//  Catena di uscita:  voci → master → altoparlanti
//                              ↘ eco (delay + filtro) ↗
// =============================================================
import { AUDIO } from './config.js';

let ctx = null;
let master = null;
let echoIn = null;
let noiseBuffer = null;
let enabled = true;

// Scala pentatonica maggiore (semitoni dalla nota base)
const PENTA = [0, 2, 4, 7, 9];
const BASE_HZ = 523.25; // Do5

// Frequenza del grado n della scala pentatonica (n può superare 4: sale di ottava)
function scaleHz(n) {
  const octave = Math.floor(n / PENTA.length);
  const step = PENTA[((n % PENTA.length) + PENTA.length) % PENTA.length];
  return BASE_HZ * Math.pow(2, octave + step / 12);
}

// Su iPhone l'audio può partire solo dopo un tocco dell'utente:
// questa funzione va chiamata dentro ai gestori dei tocchi/click.
export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return; // browser senza Web Audio: il gioco funziona muto
    // iPhone (iOS 17+): suona come un'app di giochi, anche con l'interruttore
    // laterale su silenzioso (altrimenti la Web Audio API resta muta)
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* ignora */ }
    ctx = new AC();
    buildChain();
  }
  // Su iPhone, dopo una chiamata, un'altra app o il telefono bloccato,
  // l'audio passa nello stato "interrupted" (non solo "suspended"):
  // va ripreso in entrambi i casi, altrimenti il gioco resta muto.
  if (ctx.state !== 'running') {
    ctx.resume().catch(() => {});
    // un suono vuoto dentro al tocco "sblocca" definitivamente l'audio su iOS
    const silent = ctx.createBufferSource();
    silent.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    silent.connect(ctx.destination);
    silent.start(0);
  }
}

// Quando l'app torna in primo piano l'audio va ripreso al prossimo tocco
export function suspendAudio() {
  if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
}

function buildChain() {
  master = ctx.createGain();
  master.gain.value = enabled ? AUDIO.volume : 0;
  master.connect(ctx.destination);

  // Eco morbida: ritardo con retroazione, filtrato per non essere metallico
  echoIn = ctx.createGain();
  echoIn.gain.value = AUDIO.echo;
  const delay = ctx.createDelay(1);
  delay.delayTime.value = 0.14;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.3;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 2200;
  echoIn.connect(delay);
  delay.connect(filter);
  filter.connect(feedback);
  feedback.connect(delay);
  filter.connect(master);

  // Rumore bianco (generato una sola volta) per il "tock" legnoso
  noiseBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.05), ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
}

// Audio on/off dalle impostazioni (dissolvenza breve per non fare "click")
export function setEnabled(value) {
  enabled = value;
  if (master) master.gain.setTargetAtTime(value ? AUDIO.volume : 0, ctx.currentTime, 0.03);
}

function ready() {
  return enabled && ctx && ctx.state === 'running';
}

// Una nota: frequenza da f0 a f1, volume con attacco morbido e coda.
// echo = quanto mandarla nell'eco (0..1)
function voice({ type = 'sine', f0, f1 = f0, volume, duration, delay = 0, attack = 0.01, echo = 0 }) {
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + duration);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume, t + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain);
  gain.connect(master);
  if (echo > 0) {
    const send = ctx.createGain();
    send.gain.value = echo;
    gain.connect(send);
    send.connect(echoIn);
  }
  osc.start(t);
  osc.stop(t + duration + 0.05);
}

// Breve soffio di rumore filtrato (la "consistenza" del legno)
function noiseClick(volume, freq) {
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = 1.2;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
  src.connect(filter).connect(gain).connect(master);
  src.start(t);
}

// ----------------- I suoni del gioco -----------------

// Rilascio: un "fiuu" morbido che scende
export function playRelease() {
  if (!ready()) return;
  voice({ f0: 620, f1: 380, volume: 0.05, duration: 0.16, attack: 0.02 });
}

// Impatto: "tock" di legno. strength 0..1 = forza; size 0..1 = grandezza
// (gli oggetti grandi suonano più bassi)
export function playImpact(strength, size) {
  if (!ready()) return;
  const pitch = 460 - 200 * size + Math.random() * 40;
  voice({ type: 'triangle', f0: pitch, f1: pitch * 0.5, volume: 0.06 + 0.18 * strength, duration: 0.11, attack: 0.003 });
  noiseClick(0.05 + 0.1 * strength, 900 + 600 * (1 - size));
}

// Perfect Drop: campanella che sale di una nota a ogni perfect di fila
export function playPerfect(combo) {
  if (!ready()) return;
  const n = Math.min(combo - 1, 9);
  const f = scaleHz(n);
  voice({ f0: f, volume: 0.08, duration: 0.45, attack: 0.005, echo: 0.6 });
  voice({ f0: f * 2, volume: 0.025, duration: 0.25, attack: 0.005 }); // armonico brillante
}

// Nuovo moltiplicatore della combo: tre note in salita
export function playCombo(multiplier) {
  if (!ready()) return;
  const start = 2 + multiplier;
  [0, 1, 2].forEach((i) => {
    voice({ type: 'triangle', f0: scaleHz(start + i), volume: 0.06, duration: 0.3, delay: 0.07 * i, echo: 0.5 });
  });
}

// Nuovo record: piccolo arpeggio festoso
export function playRecord() {
  if (!ready()) return;
  [0, 2, 4, 5, 7].forEach((n, i) => {
    voice({ f0: scaleHz(n), volume: 0.07, duration: 0.5, delay: 0.09 * i, echo: 0.7 });
    voice({ type: 'triangle', f0: scaleHz(n) / 2, volume: 0.03, duration: 0.4, delay: 0.09 * i });
  });
}

// Game over: due note basse e calde che scendono (triste ma non aggressivo)
export function playGameOver() {
  if (!ready()) return;
  voice({ f0: 220, f1: 165, volume: 0.16, duration: 0.7, attack: 0.02, echo: 0.4 });
  voice({ f0: 165, f1: 98, volume: 0.16, duration: 1.1, delay: 0.32, attack: 0.02, echo: 0.4 });
  voice({ type: 'triangle', f0: 82, f1: 55, volume: 0.1, duration: 1.2, delay: 0.32 });
}

// Tocco sui pulsanti dell'interfaccia
export function playClick() {
  if (!ready()) return;
  voice({ f0: 880, volume: 0.035, duration: 0.07, attack: 0.003 });
}
