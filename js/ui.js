// =============================================================
//  ui.js — piccoli aiuti per l'interfaccia HTML:
//  schermate con dissolvenza, pannelli, messaggi brevi,
//  numeri che "contano" e condivisione del punteggio.
// =============================================================

const $ = (id) => document.getElementById(id);

// -------------------------------------------------------------
// Schermate: ne è visibile una sola (o nessuna)
// -------------------------------------------------------------
export function showScreen(screens, name) {
  for (const key in screens) screens[key].classList.toggle('visible', key === name);
  // sposta il focus sul primo pulsante (utile da tastiera)
  if (name) {
    const first = screens[name].querySelector('button');
    if (first) first.focus({ preventScroll: true });
  }
}

// -------------------------------------------------------------
// Pannelli (finestre sopra le schermate)
// -------------------------------------------------------------
let openPanel = null;
let returnFocus = null;

export function openModal(id) {
  closeModal();
  const el = $(id);
  returnFocus = document.activeElement;
  el.classList.add('visible');
  openPanel = el;
  const btn = el.querySelector('input, button');
  if (btn) btn.focus({ preventScroll: true });
}

export function closeModal() {
  if (!openPanel) return;
  openPanel.classList.remove('visible');
  openPanel = null;
  if (returnFocus && returnFocus.focus) returnFocus.focus({ preventScroll: true });
}

export function isModalOpen() {
  return openPanel !== null;
}

// Chiusura con i pulsanti [data-close], toccando fuori, o con Esc
export function setupModals() {
  document.querySelectorAll('.modal').forEach((modal) => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal || e.target.closest('[data-close]')) closeModal();
    });
  });
}

// -------------------------------------------------------------
// Messaggio breve in basso
// -------------------------------------------------------------
let toastTimer = 0;
export function toast(text, ms = 2000) {
  const el = $('toast');
  el.textContent = text;
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), ms);
}

// -------------------------------------------------------------
// Numero che sale fino al valore finale
// -------------------------------------------------------------
const counters = new WeakMap();
export function countTo(el, to, duration, reduced) {
  const from = Number(el.dataset.value || el.textContent) || 0;
  el.dataset.value = to;
  cancelAnimationFrame(counters.get(el));
  if (reduced || duration <= 0 || from === to) { el.textContent = to; return; }
  const start = performance.now();
  const tick = (now) => {
    const t = Math.min(1, (now - start) / (duration * 1000));
    const eased = 1 - Math.pow(1 - t, 3); // rallenta alla fine
    el.textContent = Math.round(from + (to - from) * eased);
    if (t < 1) counters.set(el, requestAnimationFrame(tick));
  };
  counters.set(el, requestAnimationFrame(tick));
}

export function setNumber(el, value) {
  cancelAnimationFrame(counters.get(el));
  el.dataset.value = value;
  el.textContent = value;
}

// Riavvia un'animazione CSS: togli la classe, forza un ricalcolo, rimettila
export function restartAnimation(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

// -------------------------------------------------------------
// Condivisione del punteggio
// -------------------------------------------------------------
// 1. Web Share API (iPhone, Android): apre il menu di condivisione del sistema
// 2. altrimenti copia il testo negli appunti
// 3. altrimenti usa il vecchio metodo con un campo di testo nascosto
// Restituisce 'shared' | 'copied' | 'cancelled' | 'failed'
export async function shareScore({ title, text, url }) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return 'shared';
    } catch (err) {
      if (err && err.name === 'AbortError') return 'cancelled'; // l'utente ha chiuso il menu
      // altri errori: proviamo a copiare
    }
  }
  const full = `${text} ${url}`;
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(full);
      return 'copied';
    } catch { /* proviamo il metodo successivo */ }
  }
  try {
    const area = document.createElement('textarea');
    area.value = full;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok ? 'copied' : 'failed';
  } catch {
    return 'failed';
  }
}
