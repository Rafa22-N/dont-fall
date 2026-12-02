// =============================================================
//  physics.js — il mondo fisico (Matter.js).
//
//  Si occupa di:
//   - creare motore e piattaforma
//   - far avanzare la simulazione a passo fisso (con sotto-passi)
//   - limitare la velocità di caduta (niente "tunneling")
//   - registrare per ogni oggetto la sua zona d'appoggio reale
//     (punti di contatto sotto di lui): serve per il Perfect Drop
//   - accorgersi del primo contatto di ogni oggetto (atterraggio)
// =============================================================
import { PHYSICS, PLATFORM, PERFECT } from './config.js';

const { Engine, Composite, Bodies, Body, Events, Sleeping } = Matter;

// Quanti sotto-passi di contatti uniamo per ricostruire la zona d'appoggio
const SUPPORT_HISTORY_STEPS = 12;

// onLand(body) viene chiamata al PRIMO contatto di ogni oggetto
export function createPhysics({ onLand }) {
  const engine = Engine.create({
    enableSleeping: PHYSICS.enableSleeping,
    positionIterations: PHYSICS.positionIterations,
    velocityIterations: PHYSICS.velocityIterations,
    gravity: { x: 0, y: PHYSICS.gravity, scale: 0.001 },
  });

  // La piattaforma è statica: non si muove mai, qualunque peso riceva
  const platform = Bodies.rectangle(
    0, PLATFORM.top + PLATFORM.height / 2, PLATFORM.width, PLATFORM.height,
    {
      isStatic: true,
      friction: PLATFORM.friction,
      frictionStatic: PLATFORM.frictionStatic,
      chamfer: { radius: PLATFORM.chamfer },
    }
  );
  Composite.add(engine.world, platform);

  const pieces = [];               // tutti gli oggetti lasciati cadere
  const subDt = PHYSICS.stepMs / PHYSICS.substeps;
  const stepSeconds = subDt / 1000; // durata di un sotto-passo in secondi

  // --- Prima di ogni sotto-passo ---
  Events.on(engine, 'beforeUpdate', () => {
    for (const b of pieces) {
      // azzeriamo la zona d'appoggio di questo passo: la ricostruiscono
      // gli eventi di collisione qui sotto
      if (!b.counted) b.stepSupport = null;

      // velocità massima di caduta prima del primo contatto
      if (!b.landed && !b.isStatic) {
        const v = Body.getVelocity(b);
        const speed = Math.hypot(v.x, v.y);
        if (speed > PHYSICS.maxFallSpeed) {
          const f = PHYSICS.maxFallSpeed / speed;
          Body.setVelocity(b, { x: v.x * f, y: v.y * f });
        }
      }
    }
  });

  // --- Collisioni ---
  // collisionStart = coppie che iniziano a toccarsi in questo passo
  // collisionActive = coppie che si stavano già toccando
  const onPairs = (event) => {
    for (const pair of event.pairs) {
      const c = pair.collision;
      // nei corpi composti la collisione riguarda una "parte":
      // con .parent risaliamo al corpo intero
      const a = pair.bodyA.parent, b = pair.bodyB.parent;
      handleContact(a, c);
      handleContact(b, c);
    }
  };
  Events.on(engine, 'collisionStart', onPairs);
  Events.on(engine, 'collisionActive', onPairs);

  function handleContact(body, collision) {
    if (!body.isPiece) return;
    if (!body.landed) {
      body.landed = true;
      // Il solutore di Matter.js gestisce male gli impatti veloci: un oggetto
      // che arriva di colpo può ricevere una rotazione "inventata" e cadere
      // anche se è in equilibrio. Al primo contatto riduciamo quindi la sua
      // velocità (atterraggio morbido): il peso resta tutto, sparisce solo
      // la parte di urto che la simulazione non riesce a gestire bene.
      const v = Body.getVelocity(body);
      const k = PHYSICS.landingDamping;
      Body.setVelocity(body, { x: v.x * k, y: v.y * k });
      body.impactSpeed = Math.hypot(v.x, v.y); // per il volume del suono
      releaseSpin(body);
      if (PHYSICS.wakeTowerOnImpact) wakeAll();
      onLand(body);
    }
    if (body.counted) return;

    // Contano come "appoggio" solo i contatti con una superficie non verticale
    // e che stanno SOTTO il baricentro dell'oggetto
    const ny = Math.abs(collision.normal.y);
    if (ny < 0.5) return;
    const s = body.stepSupport || (body.stepSupport = { xs: [], minNy: 1 });
    for (const p of collision.supports) {
      if (p && p.y > body.position.y) s.xs.push(p.x);
    }
    s.minNy = Math.min(s.minNy, ny);
  }

  // --- Dopo ogni sotto-passo ---
  Events.on(engine, 'afterUpdate', () => {
    // velocità massima dei pezzi già posati (serve a capire se la torre
    // si sta muovendo mentre il nuovo pezzo si posa)
    let towerMotion = 0;
    for (const b of pieces) {
      if (b.counted && !b.isStatic && !b.isSleeping) {
        towerMotion = Math.max(towerMotion, Body.getSpeed(b));
      }
    }

    for (const b of pieces) {
      if (b.counted || !b.landed) continue;
      b.sinceLand += stepSeconds;
      // In un singolo passo Matter può riportare un solo punto di contatto
      // anche se l'oggetto poggia per tutta la sua larghezza: uniamo quindi
      // i contatti degli ultimi passi (circa 0,1 s).
      // La zona resta salvata anche quando l'oggetto si addormenta
      // (i corpi addormentati non generano collisioni).
      if (b.stepSupport && b.stepSupport.xs.length) {
        const h = b.supportHistory || (b.supportHistory = []);
        h.push(b.stepSupport);
        if (h.length > SUPPORT_HISTORY_STEPS) h.shift();
        b.support = {
          xs: h.flatMap((s) => s.xs),
          minNy: Math.min(...h.map((s) => s.minNy)),
        };
      }
      // ignoriamo il "colpo" iniziale dell'impatto: conta lo squilibrio che resta
      if (b.sinceLand > PERFECT.disturbanceGrace) {
        b.disturbance = Math.max(b.disturbance, towerMotion);
      }
    }
  });

  // Fa avanzare la simulazione di un passo fisso (PHYSICS.stepMs)
  function step() {
    for (let i = 0; i < PHYSICS.substeps; i++) Engine.update(engine, subDt);
  }

  // Un oggetto lasciato cadere entra nel mondo fisico
  function addPiece(body) {
    if (PHYSICS.noSpinWhileFalling) {
      // inerzia infinita = impossibile da far ruotare: scende dritto.
      // Salviamo quella vera per ridargliela al primo contatto.
      body.realInertia = body.inertia;
      Body.setInertia(body, Infinity);
    }
    Body.setVelocity(body, { x: 0, y: 0 });
    Body.setAngularVelocity(body, 0);
    Composite.add(engine.world, body);
    pieces.push(body);
  }

  // Ridà all'oggetto la sua inerzia vera (chiamata all'atterraggio)
  function releaseSpin(body) {
    if (body.realInertia) {
      Body.setInertia(body, body.realInertia);
      body.realInertia = null;
    }
  }

  // Sveglia la parte alta della torre: il peso del nuovo oggetto si
  // trasmette ai pezzi sotto di lui. Svegliamo solo gli ultimi
  // PHYSICS.wakeDepth pezzi: svegliare TUTTA la torre a ogni impatto fa
  // accumulare piccoli errori numerici ("creep") e la fa inclinare da
  // sola. I pezzi più in basso si svegliano comunque da soli (Matter.js)
  // se quelli sopra si muovono davvero.
  function wakeAll() {
    const depth = PHYSICS.wakeDepth ?? Infinity;
    let woken = 0;
    for (let i = pieces.length - 1; i >= 0 && woken < depth; i--) {
      const b = pieces[i];
      if (b.isStatic) continue;
      if (b.isSleeping) Sleeping.set(b, false);
      woken++;
    }
  }

  // Compromesso prestazionale (disattivato di default): rende statici
  // gli oggetti con almeno PHYSICS.freezeDepth pezzi posati sopra.
  function applyFreeze() {
    const depth = PHYSICS.freezeDepth;
    if (depth == null) return;
    let above = 0;
    for (let i = pieces.length - 1; i >= 0; i--) {
      const b = pieces[i];
      if (!b.counted) continue;
      if (above >= depth && !b.isStatic && (b.isSleeping || Body.getSpeed(b) < 0.05)) {
        Body.setStatic(b, true);
      }
      above++;
    }
  }

  // Toglie un oggetto dal mondo (es. caduto molto in basso)
  function removePiece(body) {
    Composite.remove(engine.world, body);
    const i = pieces.indexOf(body);
    if (i !== -1) pieces.splice(i, 1);
  }

  function destroy() {
    Events.off(engine);
    Composite.clear(engine.world, false);
    Engine.clear(engine);
    pieces.length = 0;
  }

  return { engine, platform, pieces, step, addPiece, releaseSpin, wakeAll, applyFreeze, removePiece, destroy };
}
