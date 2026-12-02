// =============================================================
//  themes.js — temi sbloccabili.
//
//  Un tema cambia SOLO l'aspetto: sfondo, colori degli oggetti,
//  piattaforma, colori dell'interfaccia e particelle. Non tocca mai
//  la fisica: forme, dimensioni e masse sono identiche in ogni tema
//  (il generatore sceglie un "indice di colore", il tema decide
//  quale colore corrisponde a quell'indice).
// =============================================================
import { PALETTES, PARTICLES } from './config.js';

// Da un colore base ricava le versioni chiara e scura
function mix(hex, target, amount) {
  const a = parseInt(hex.slice(1), 16), b = parseInt(target.slice(1), 16);
  const ch = (v, shift) => (v >> shift) & 255;
  const m = (shift) => Math.round(ch(a, shift) + (ch(b, shift) - ch(a, shift)) * amount);
  return '#' + ((1 << 24) | (m(16) << 16) | (m(8) << 8) | m(0)).toString(16).slice(1);
}
function makePalette(base) {
  return { base, light: mix(base, '#ffffff', 0.45), dark: mix(base, '#2a1f5c', 0.28) };
}
const palettes = (colors) => colors.map(makePalette);

// unlock.test(save) riceve il salvataggio e dice se il tema è sbloccato
export const THEMES = [
  {
    id: 'dreamy',
    name: 'Dreamy Night',
    unlock: { text: 'Tema iniziale', test: () => true },
    background: { image: 'assets/background.webp', top: '#2c2e93', mid: '#6a5ee0', bottom: '#c9a3f7' },
    palettes: PALETTES,
    platform: { image: 'assets/platform.webp', palette: makePalette('#f7a7c1') },
    ui: { accent: '#c9b0ff', accentDark: '#9a83d6' },
    particles: { sparkle: PARTICLES.sparkleColors, ambient: '#ffffff', ambientFactor: 1 },
  },
  {
    id: 'cotton',
    name: 'Cotton Candy',
    unlock: { text: 'Fai 25 punti in una partita', test: (s) => s.stats.bestScore >= 25 },
    background: { image: 'assets/themes/cotton/background.webp', top: '#5d8fe0', mid: '#b49be8', bottom: '#f7a8cf' },
    palettes: palettes(['#ffb3d1', '#a9d8ff', '#ffd1e8', '#8ec5ff', '#f7a1c4', '#c7e6ff', '#e8b8ff', '#ffc9de']),
    platform: { image: 'assets/themes/cotton/platform.webp', palette: makePalette('#fbe3f0') },
    ui: { accent: '#ffc9e2', accentDark: '#e49bbf' },
    particles: { sparkle: ['#ffffff', '#ffd1e8', '#c7e6ff', '#ffe9f4'], ambient: '#fff4fa', ambientFactor: 1 },
  },
  {
    id: 'mint',
    name: 'Mint Garden',
    unlock: { text: 'Impila 20 oggetti in una partita', test: (s) => s.stats.bestPlaced >= 20 },
    background: { image: 'assets/themes/mint/background.webp', top: '#2f7d72', mid: '#6fbf9f', bottom: '#e8f3d6' },
    palettes: palettes(['#9de7c2', '#fff1c9', '#b8f0d8', '#f6e6b4', '#7fd8b4', '#fdf6dc', '#c8eebc', '#ffe0b8']),
    platform: { image: 'assets/themes/mint/platform.webp', palette: makePalette('#fff1c9') },
    ui: { accent: '#b8f0d8', accentDark: '#7fc6a6' },
    particles: { sparkle: ['#ffffff', '#fff1c9', '#b8f0d8', '#fdf6dc'], ambient: '#fffbe8', ambientFactor: 0.8 },
  },
  {
    id: 'sunset',
    name: 'Sunset',
    unlock: { text: 'Completa 3 sfide del giorno', test: (s) => s.stats.dailyCompleted >= 3 },
    background: { image: 'assets/themes/sunset/background.webp', top: '#4b3488', mid: '#d9709a', bottom: '#ffb48a' },
    palettes: palettes(['#ffb38a', '#ff9aa8', '#ffd0a1', '#f98b74', '#ffc4d6', '#ffa36c', '#f7b2c4', '#ffdcb0']),
    platform: { image: 'assets/themes/sunset/platform.webp', palette: makePalette('#ffd9c2') },
    ui: { accent: '#ffc9a8', accentDark: '#e59a72' },
    particles: { sparkle: ['#ffffff', '#ffe0b0', '#ffc4d6', '#fff3d6'], ambient: '#ffe9d6', ambientFactor: 0.9 },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    unlock: { text: 'Fai 50 Perfect Drop in totale', test: (s) => s.stats.totalPerfects >= 50 },
    background: { image: 'assets/themes/ocean/background.webp', top: '#0f3a75', mid: '#2f78c4', bottom: '#7fd0f0' },
    palettes: palettes(['#8dd6f7', '#5fa8f0', '#b8ecff', '#7cc3ff', '#4f8fe0', '#a6e3f5', '#6fd0e0', '#c9e4ff']),
    platform: { image: 'assets/themes/ocean/platform.webp', palette: makePalette('#bfe9ff') },
    ui: { accent: '#a9dcff', accentDark: '#6aa6d8' },
    particles: { sparkle: ['#ffffff', '#c9f3ff', '#a6e3f5', '#e6f8ff'], ambient: '#e6f8ff', ambientFactor: 1.2 },
  },
  {
    id: 'galaxy',
    name: 'Galaxy',
    unlock: { text: 'Fai 120 punti in una partita', test: (s) => s.stats.bestScore >= 120 },
    background: { image: 'assets/themes/galaxy/background.webp', top: '#0b0b2e', mid: '#25195e', bottom: '#4a2a8a' },
    palettes: palettes(['#b9a6f6', '#7d6bf0', '#d9a6ff', '#6f8cff', '#a77bf3', '#c9b8ff', '#8f7cff', '#e0b3ff']),
    platform: { image: 'assets/themes/galaxy/platform.webp', palette: makePalette('#c9b0ff') },
    ui: { accent: '#c9b8ff', accentDark: '#8f7cd8' },
    particles: { sparkle: ['#ffffff', '#d9ccff', '#c9e4ff', '#ffd1f0'], ambient: '#ffffff', ambientFactor: 1.8 },
  },
];

export function getTheme(id) {
  return THEMES.find((t) => t.id === id) || THEMES[0];
}

// Sblocca i temi di cui il giocatore ha raggiunto la condizione.
// Restituisce i temi appena sbloccati.
export function unlockThemes(save) {
  const fresh = [];
  for (const theme of THEMES) {
    if (!save.themes.unlocked.includes(theme.id) && theme.unlock.test(save)) {
      save.themes.unlocked.push(theme.id);
      fresh.push(theme);
    }
  }
  return fresh;
}

// Applica i colori del tema all'interfaccia HTML (variabili CSS e sfondo)
export function applyThemeToPage(theme) {
  const root = document.documentElement.style;
  const bg = theme.background;
  root.setProperty('--night', bg.top);
  root.setProperty('--lilac', bg.bottom);
  root.setProperty('--violet', theme.ui.accent);
  root.setProperty('--violet-dark', theme.ui.accentDark);
  const gradient = `linear-gradient(180deg, ${bg.top} 0%, ${bg.mid} 50%, ${bg.bottom} 100%)`;
  // Lo sfondo sta su un elemento a parte (#bg) alto quanto TUTTO lo schermo
  const layer = document.getElementById('bg');
  layer.style.backgroundImage = bg.image ? `url("${bg.image}"), ${gradient}` : gradient;
  // dietro a tutto, il colore del fondo dell'immagine: se resta una
  // striscia scoperta (es. sotto la barra Home dell'iPhone) non si nota
  document.documentElement.style.backgroundColor = bg.bottom;
  document.body.style.backgroundColor = bg.bottom;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', bg.top);
}

// Sfondo in miniatura per l'anteprima dei temi
export function themeGradient(theme) {
  const bg = theme.background;
  const gradient = `linear-gradient(180deg, ${bg.top}, ${bg.mid}, ${bg.bottom})`;
  return bg.image ? `url("${bg.image}") center / cover no-repeat, ${gradient}` : gradient;
}
