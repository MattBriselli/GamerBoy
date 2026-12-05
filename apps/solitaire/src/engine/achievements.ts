import { GameState } from './types';

export interface AchievementStats {
  gamesWon: number;
  draw3Wins?: number;
  bestStreak: number;
  highScore: number;
  bestTimeSeconds: number | null;
  fewestMoves: number | null;
  completedDailyDates: string[];
  unlockedAchievements?: string[];
}

export type AchievementId =
  | 'first_win'
  | 'streak_3'
  | 'streak_7'
  | 'speed_demon'
  | 'clean_sweep'
  | 'draw3_shark'
  | 'daily_first'
  | 'daily_7'
  | 'veteran_10'
  | 'high_roller';

export interface AchievementDef {
  id: AchievementId;
  title: string;
  description: string;
  icon: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_win',
    title: 'First Victory',
    description: 'Win your first game of Klondike',
    icon: '🏆',
  },
  {
    id: 'streak_3',
    title: 'Hot Hand',
    description: 'Win 3 deals in a row',
    icon: '🔥',
  },
  {
    id: 'streak_7',
    title: 'Unstoppable',
    description: 'Win 7 deals in a row',
    icon: '⚡',
  },
  {
    id: 'speed_demon',
    title: 'Speed Demon',
    description: 'Win a deal in under 2 minutes',
    icon: '⏱️',
  },
  {
    id: 'clean_sweep',
    title: 'Clean Sweep',
    description: 'Win a deal in 100 moves or fewer',
    icon: '🎯',
  },
  {
    id: 'draw3_shark',
    title: 'Card Shark',
    description: 'Win a Draw 3 deal',
    icon: '🦈',
  },
  {
    id: 'daily_first',
    title: 'Crown Collector',
    description: 'Complete a Daily Challenge',
    icon: '👑',
  },
  {
    id: 'daily_7',
    title: 'Weekly Monarch',
    description: 'Earn 7 Daily Challenge crowns',
    icon: '🗓️',
  },
  {
    id: 'veteran_10',
    title: 'Club Regular',
    description: 'Win 10 lifetime games',
    icon: '♠️',
  },
  {
    id: 'high_roller',
    title: 'High Roller',
    description: 'Score 600+ points in one deal',
    icon: '💎',
  },
];

export const ACHIEVEMENT_MAP: Record<AchievementId, AchievementDef> =
  ACHIEVEMENTS.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<AchievementId, AchievementDef>
  );

export interface AchievementEvalResult {
  unlockedIds: AchievementId[];
  newlyUnlocked: AchievementDef[];
}

/**
 * Evaluates all achievements against updated PlayerStats and (optionally)
 * the just-completed winning GameState. Preserves previously unlocked badges
 * and returns any newly earned achievements for celebration UI.
 */
export function evaluateAchievements(
  stats: AchievementStats,
  wonGame?: GameState
): AchievementEvalResult {
  const existing = new Set<string>(stats.unlockedAchievements ?? []);
  const newlyUnlocked: AchievementDef[] = [];

  const check = (id: AchievementId, condition: boolean) => {
    if (condition && !existing.has(id)) {
      existing.add(id);
      newlyUnlocked.push(ACHIEVEMENT_MAP[id]);
    }
  };

  check('first_win', stats.gamesWon >= 1);
  check('streak_3', stats.bestStreak >= 3);
  check('streak_7', stats.bestStreak >= 7);
  check(
    'speed_demon',
    (stats.bestTimeSeconds !== null && stats.bestTimeSeconds < 120) ||
      Boolean(wonGame && wonGame.isWon && wonGame.elapsedSeconds < 120)
  );
  check(
    'clean_sweep',
    (stats.fewestMoves !== null && stats.fewestMoves <= 100) ||
      Boolean(wonGame && wonGame.isWon && wonGame.moves <= 100)
  );
  check(
    'draw3_shark',
    (stats.draw3Wins ?? 0) >= 1 ||
      Boolean(wonGame && wonGame.isWon && wonGame.drawMode === 3)
  );
  check('daily_first', stats.completedDailyDates.length >= 1);
  check('daily_7', stats.completedDailyDates.length >= 7);
  check('veteran_10', stats.gamesWon >= 10);
  check(
    'high_roller',
    stats.highScore >= 600 ||
      Boolean(wonGame && wonGame.isWon && wonGame.score >= 600)
  );

  const unlockedIds = ACHIEVEMENTS.map((a) => a.id).filter((id) =>
    existing.has(id)
  );

  return { unlockedIds, newlyUnlocked };
}
