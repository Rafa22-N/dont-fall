// =============================================================
//  render.js — tutto il disegno su canvas.
//  Legge lo stato del gioco ma non lo modifica mai.
// =============================================================
import { LOOK, FX, PLATFORM, PREVIEW, PALETTES, PARTICLES } from './config.js';

// Immagini delle piattaforme, caricate la prima volta che servono
// (finché non sono pronte la piattaforma viene disegnata a mano)
const images = new Map();
function getImage(src) {
  let img = images.get(src);
  if (!img) {
    img = new Image();
    img.src = src;
    images.set(src, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

// Con "Riduci animazioni" niente ingrandimenti pop/comparsa
let reducedMotion = false;

// -------------------------------------------------------------
// Scena principale
// -------------------------------------------------------------
// scene = { platform, pieces, current, floaters, particles, ambient, shake, reduced }
export function drawScene(ctx, view, scene) {
  const canvas = ctx.canvas;
  reducedMotion = scene.reduced;
  // Lo sfondo è in CSS: qui il canvas viene solo "pulito"
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Puntini dello sfondo (in pixel, prima della trasformazione del mondo)
  drawAmbient(ctx, view, scene.ambient, scene.theme.particles.ambient);

  // Shake: spostamento casuale (in pixel) che si riduce man mano
  let shakeX = 0, shakeY = 0;
  if (scene.shake > 0 && !scene.reduced) {
    const amount = FX.shakePx * (scene.shake / FX.shakeTime) * view.dpr;
    shakeX = (Math.random() * 2 - 1) * amount;
    shakeY = (Math.random() * 2 - 1) * amount;
  }

  // Trasformazione "mondo → schermo": da qui in poi disegniamo
  // direttamente in unità di mondo e il canvas le converte in pixel.
  //   pixel = (coordinata_mondo - bordo_vista) × scala × dpr
  const s = view.scale * view.dpr;
  ctx.setTransform(s, 0, 0, s, -view.left * s + shakeX, -view.top * s + shakeY);

  if (scene.current) drawAimLine(ctx, view, scene.current);

  // Prima TUTTE le ombre, poi gli oggetti: l'ombra di un oggetto
  // non finisce mai sopra un altro oggetto.
  // Disegniamo solo gli oggetti visibili: in una torre alta la parte
  // bassa è fuori dallo schermo e non serve disegnarla (meno lavoro, meno batteria)
  const top = view.top - 40, bottom = view.top + view.height + 40;
  const visible = scene.pieces.filter((b) => b.bounds.max.y > top && b.bounds.min.y < bottom);

  drawShadow(ctx, scene.platform);
  for (const b of visible) drawShadow(ctx, b);
  if (scene.current) drawShadow(ctx, scene.current);

  drawPlatform(ctx, scene.platform, scene.theme);
  for (const b of visible) drawPiece(ctx, b);
  if (scene.current) drawPiece(ctx, scene.current);

  drawParticles(ctx, scene.particles);
  for (const f of scene.floaters) drawFloater(ctx, f);
}

// -------------------------------------------------------------
// Particelle
// -------------------------------------------------------------
// Sfondo: puntini che salgono piano e "scorrono" un po' quando la
// telecamera sale (parallasse), così si percepisce l'altezza.
function drawAmbient(ctx, view, ambient, color) {
  if (!ambient || !ambient.length) return;
  const w = ctx.canvas.width, h = ctx.canvas.height;
  // spostamento dovuto alla telecamera, in frazioni dello schermo
  const shift = (-view.top * PARTICLES.ambient.parallax) / view.height;
  ctx.fillStyle = color;
  for (const a of ambient) {
    const y = ((a.y + shift) % 1 + 1) % 1;
    ctx.globalAlpha = a.alpha * (0.75 + 0.25 * Math.sin(a.phase * 1.3)); // leggero scintillio
    ctx.beginPath();
    ctx.arc(a.x * w, y * h, a.size * view.dpr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawParticles(ctx, list) {
  if (!list) return;
  for (const p of list) {
    const t = p.life / p.maxLife; // 1 → 0
    ctx.globalAlpha = Math.min(1, t * 1.6);
    ctx.fillStyle = p.color;
    const s = p.size * (p.kind === 'dot' ? t : 0.6 + 0.4 * t);
    if (p.kind === 'dot') {
      ctx.beginPath();
      ctx.arc(p.x, p.y, s, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'star') {
      drawStar(ctx, p.x, p.y, s, p.rot);
    } else {
      // coriandolo: rettangolino che ruota
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillRect(-s, -s * 0.45, s * 2, s * 0.9);
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
}

// Stellina a 4 punte (come quelle dello sfondo)
function drawStar(ctx, x, y, r, rot) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = rot + (i * Math.PI) / 4;
    const rr = i % 2 === 0 ? r : r * 0.32;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

// -------------------------------------------------------------
// Anteprima NEXT: stesso disegno, scala fissa (così si vede la
// dimensione relativa: un oggetto grande appare più grande)
// -------------------------------------------------------------
export function drawPreview(ctx, body, dpr) {
  const size = PREVIEW.cssSize;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (!body) return;

  // centro del rettangolo che contiene l'oggetto
  const cx = (body.bounds.min.x + body.bounds.max.x) / 2;
  const cy = (body.bounds.min.y + body.bounds.max.y) / 2;
  const s = (size / PREVIEW.unitsPerSide) * dpr;
  ctx.setTransform(s, 0, 0, s, (size / 2) * dpr - cx * s, (size / 2) * dpr - cy * s);
  drawPiece(ctx, body);
}

// -------------------------------------------------------------
// Forme
// -------------------------------------------------------------
// Il contorno di un corpo come Path2D: un percorso riutilizzabile che
// possiamo riempire, ritagliare e contornare più volte, anche dopo aver
// spostato il canvas con translate.
function bodyPath(body) {
  const path = new Path2D();
  // In un corpo composto parts[0] è il "genitore": le parti vere sono da parts[1]
  const parts = body.parts.length > 1 ? body.parts.slice(1) : body.parts;
  for (const part of parts) {
    const v = part.vertices;
    path.moveTo(v[0].x, v[0].y);
    for (let i = 1; i < v.length; i++) path.lineTo(v[i].x, v[i].y);
    path.closePath();
  }
  return path;
}

// Fattore di scala per le animazioni "pop" (atterraggio) e comparsa
function bodyScale(body) {
  if (!body.isPiece || reducedMotion) return 1;
  let k = 1;
  if (body.popT >= 0 && body.popT < FX.popTime) {
    // sale e scende come metà di un'onda: 1 → 1.1 → 1
    k *= 1 + 0.1 * Math.sin(Math.PI * body.popT / FX.popTime);
  }
  if (body.spawnT < FX.spawnTime) {
    // da 0.5 a 1 con un piccolo rimbalzo finale (easeOutBack)
    const t = body.spawnT / FX.spawnTime;
    const c = 1.7;
    const ease = 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
    k *= 0.5 + 0.5 * ease;
  }
  return k;
}

// Ingrandisce attorno al centro dell'oggetto: sposta l'origine sul
// centro, scala, e torna indietro
function applyBodyScale(ctx, body, offsetX = 0, offsetY = 0) {
  const k = bodyScale(body);
  const cx = body.position.x, cy = body.position.y;
  ctx.translate(cx + offsetX, cy + offsetY);
  ctx.scale(k, k);
  ctx.translate(-cx, -cy);
}

function drawShadow(ctx, body) {
  ctx.save();
  ctx.globalAlpha = body.fade ?? 1;
  applyBodyScale(ctx, body, LOOK.shadowOffset.x, LOOK.shadowOffset.y);
  ctx.fillStyle = LOOK.shadowColor;
  ctx.fill(bodyPath(body));
  ctx.restore();
}

// Stile "caramella", in strati sovrapposti:
//   1. contorno + forma intera nel colore scuro
//   2. colore principale sfumato, spostato un po' in su e ritagliato dentro
//      la forma → in basso resta una striscia scura: l'ombreggiatura inferiore
//   3. riflesso lucido in alto
// Il contorno va disegnato PER PRIMO: le linee interne tra le parti di una
// L o di una T vengono poi coperte dal colore e non si vedono giunture.
export function drawPiece(ctx, body) {
  const pal = body.palette;
  const path = bodyPath(body);
  const b = body.bounds;

  ctx.save();
  ctx.globalAlpha = body.fade ?? 1;
  applyBodyScale(ctx, body);

  // 1. contorno e base scura
  ctx.strokeStyle = pal.dark;
  ctx.lineWidth = LOOK.outline;
  ctx.lineJoin = 'round';
  ctx.stroke(path);
  ctx.fillStyle = pal.dark;
  ctx.fill(path);

  // 2. colore principale con sfumatura chiara in alto
  ctx.save();
  ctx.clip(path); // da qui si disegna solo DENTRO la forma
  const grad = ctx.createLinearGradient(0, b.min.y, 0, b.max.y);
  grad.addColorStop(0, pal.light);
  grad.addColorStop(0.5, pal.base);
  grad.addColorStop(1, pal.base);
  ctx.fillStyle = grad;
  ctx.translate(0, -LOOK.edge);
  ctx.fill(path);
  ctx.restore();

  // 3. riflesso
  drawGloss(ctx, body);
  ctx.restore();
}

// Il riflesso è un'ellisse bianca semitrasparente. La sua posizione locale
// (salvata in pieces.js) viene ruotata con l'angolo attuale del corpo.
function drawGloss(ctx, body) {
  const g = body.gloss;
  if (!g) return;
  const c = Math.cos(body.angle), s = Math.sin(body.angle);
  const x = g.part.position.x + g.x * c - g.y * s;
  const y = g.part.position.y + g.x * s + g.y * c;
  ctx.fillStyle = `rgba(255, 255, 255, ${LOOK.glossAlpha})`;
  ctx.beginPath();
  ctx.ellipse(x, y, g.size, g.size * 0.45, body.angle - 0.6, 0, Math.PI * 2);
  ctx.fill();
}

// La piattaforma usa l'immagine del tema; se manca (o non è ancora
// caricata) è disegnata con lo stesso stile degli oggetti.
function drawPlatform(ctx, platform, theme) {
  const b = platform.bounds;
  const img = theme.platform.image && getImage(theme.platform.image);
  if (img) {
    // un po' più alta per includere il bordo scuro in basso
    drawBar(ctx, img, b.min.x - 2, b.min.y - 1, PLATFORM.width + 4, PLATFORM.height + 3);
  } else {
    // Object.create: un "clone leggero" della piattaforma con un altro colore
    drawPiece(ctx, Object.assign(Object.create(platform), { palette: theme.platform.palette || PALETTES[4] }));
  }
}

// Disegna una barra arrotondata in "3 fette": le due estremità tonde
// mantengono le loro proporzioni, solo la parte centrale si allunga.
// Così immagini più sottili o più spesse non si deformano.
function drawBar(ctx, img, x, y, w, h) {
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const capSrc = Math.min(ih * 0.6, iw / 2);   // larghezza dell'estremità nell'immagine
  const capDst = Math.min(capSrc * (h / ih), w / 2); // ...e sullo schermo
  ctx.drawImage(img, 0, 0, capSrc, ih, x, y, capDst, h);
  ctx.drawImage(img, capSrc, 0, iw - 2 * capSrc, ih, x + capDst, y, w - 2 * capDst, h);
  ctx.drawImage(img, iw - capSrc, 0, capSrc, ih, x + w - capDst, y, capDst, h);
}

// Linea tratteggiata leggera sotto l'oggetto: aiuta a mirare
function drawAimLine(ctx, view, body) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 8]);
  ctx.beginPath();
  ctx.moveTo(body.position.x, body.bounds.max.y + 6);
  ctx.lineTo(body.position.x, view.top + view.height);
  ctx.stroke();
  ctx.restore();
}

// Testi che salgono e svaniscono ("+2 Perfect", "+1")
function drawFloater(ctx, f) {
  const t = f.t / FX.floaterTime;           // 0 → 1
  const alpha = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha);
  ctx.font = `700 ${f.size}px Fredoka, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(40, 30, 110, 0.55)';
  const y = f.y - 34 * t;                   // sale lentamente
  ctx.strokeText(f.text, f.x, y);
  ctx.fillStyle = f.color;
  ctx.fillText(f.text, f.x, y);
  ctx.restore();
}
