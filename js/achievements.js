// =============================================================
//  achievements.js — obiettivi.
//  Ogni obiettivo ha una funzione test(save, game) che dice se è
//  raggiunto: "save" contiene le statistiche totali, "game" il
//  riepilogo della partita appena finita.
// =============================================================

export const ACHIEVEMENTS = [
  { id: 'first-tower', name: 'First Tower', desc: 'Completa la prima partita',
    test: (s) => s.stats.gamesPlayed >= 1 },
  { id: 'getting-higher', name: 'Getting Higher', desc: 'Impila 10 oggetti in una partita',
    test: (s) => s.stats.bestPlaced >= 10 },
  { id: 'sky-builder', name: 'Sky Builder', desc: 'Impila 25 oggetti in una partita',
    test: (s) => s.stats.bestPlaced >= 25 },
  { id: 'tower-master', name: 'Tower Master', desc: 'Impila 50 oggetti in una partita',
    test: (s) => s.stats.bestPlaced >= 50 },
  { id: 'legendary-builder', name: 'Legendary Builder', desc: 'Impila 100 oggetti in una partita',
    test: (s) => s.stats.bestPlaced >= 100 },
  { id: 'perfectionist', name: 'Perfectionist', desc: 'Fai 5 Perfect Drop consecutivi',
    test: (s) => s.stats.bestCombo >= 5 },
  { id: 'combo-master', name: 'Combo Master', desc: 'Fai 10 Perfect Drop consecutivi',
    test: (s) => s.stats.bestCombo >= 10 },
  { id: 'daily-player', name: 'Daily Player', desc: 'Completa 7 sfide del giorno',
    test: (s) => s.stats.dailyCompleted >= 7 },
  { id: 'persistent', name: 'Persistent', desc: 'Completa 50 partite',
    test: (s) => s.stats.gamesPlayed >= 50 },
];

// Segna come sbloccati gli obiettivi raggiunti e restituisce quelli nuovi
export function unlockAchievements(save) {
  const fresh = [];
  for (const a of ACHIEVEMENTS) {
    if (!save.achievements[a.id] && a.test(save)) {
      save.achievements[a.id] = Date.now();
      fresh.push(a);
    }
  }
  return fresh;
}
