// =============================================================
//  progress.js — cosa succede ai dati salvati alla fine di una partita:
//  statistiche, record (classico e giornaliero tenuti separati),
//  classifica locale, obiettivi e temi sbloccati.
// =============================================================
import { LEADERBOARD_SIZE, DAILY_KEEP_DAYS } from './storage.js';
import { unlockAchievements } from './achievements.js';
import { unlockThemes } from './themes.js';

// game = { mode: 'classic' | 'daily', dateKey, score, placed, perfects, bestCombo }
// Restituisce { isRecord, previousBest, newAchievements, newThemes }
export function recordGame(save, game) {
  const st = save.stats;
  st.gamesPlayed++;
  st.totalPlaced += game.placed;
  st.totalPerfects += game.perfects;
  st.bestCombo = Math.max(st.bestCombo, game.bestCombo);
  st.bestPlaced = Math.max(st.bestPlaced, game.placed);
  st.bestScore = Math.max(st.bestScore, game.score);

  let isRecord, previousBest;
  if (game.mode === 'daily') {
    const day = save.daily.results[game.dateKey] || (save.daily.results[game.dateKey] = { best: 0, attempts: 0 });
    previousBest = day.best;
    day.attempts++;
    if (day.attempts === 1) st.dailyCompleted++; // primo completamento di questo giorno
    isRecord = game.score > day.best;
    day.best = Math.max(day.best, game.score);
    pruneDaily(save, game.dateKey);
  } else {
    previousBest = save.best;
    isRecord = game.score > save.best;
    save.best = Math.max(save.best, game.score);
    addToLeaderboard(save, game);
  }

  const newAchievements = unlockAchievements(save);
  const newThemes = unlockThemes(save);
  return { isRecord, previousBest, newAchievements, newThemes };
}

// Classifica locale: le migliori partite classiche, dalla più alta
function addToLeaderboard(save, game) {
  if (game.score <= 0) return;
  save.leaderboard.push({
    score: game.score,
    placed: game.placed,
    perfects: game.perfects,
    date: new Date().toISOString(),
  });
  save.leaderboard.sort((a, b) => b.score - a.score);
  save.leaderboard.length = Math.min(save.leaderboard.length, LEADERBOARD_SIZE);
}

// Teniamo solo gli ultimi DAILY_KEEP_DAYS giorni (il contatore delle
// sfide completate resta nelle statistiche)
function pruneDaily(save, todayKey) {
  const limit = new Date(`${todayKey}T00:00:00Z`).getTime() - DAILY_KEEP_DAYS * 86400000;
  for (const day of Object.keys(save.daily.results)) {
    if (new Date(`${day}T00:00:00Z`).getTime() < limit) delete save.daily.results[day];
  }
}
