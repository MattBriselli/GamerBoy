import {
  CardBackId,
  CardFaceId,
  loadJson,
  loadRawJson,
  saveJson,
  ThemeId,
} from '@gamerboy/core';
import { DrawMode, GameState } from '../engine/types';

const KEYS = {
  SETTINGS: '@gamerboy_solitaire_settings_v1',
  STATS: '@gamerboy_solitaire_stats_v1',
  ACTIVE_GAME: '@gamerboy_solitaire_active_game_v1',
};

export interface UserSettings {
  drawMode: DrawMode;
  themeId: ThemeId;
  cardBackId: CardBackId;
  cardFaceId: CardFaceId;
  hapticsEnabled: boolean;
  victoryCascadeEnabled: boolean;
  showTimerAndScore: boolean;
  dailyReminderEnabled: boolean;
  leftHanded: boolean;
  fourColorDeck: boolean;
}

export interface PlayerStats {
  gamesStarted: number;
  gamesWon: number;
  draw3Wins: number;
  currentStreak: number;
  bestStreak: number;
  highScore: number;
  bestTimeSeconds: number | null;
  fewestMoves: number | null;
  completedDailyDates: string[];
  recentSeeds: number[];
  unlockedAchievements: string[];
  championBadges: string[];
  reviewPromptHandled: boolean;
}

export const DEFAULT_SETTINGS: UserSettings = {
  drawMode: 1,
  themeId: 'emerald',
  cardBackId: 'match',
  cardFaceId: 'classic',
  hapticsEnabled: true,
  victoryCascadeEnabled: true,
  showTimerAndScore: true,
  dailyReminderEnabled: false,
  leftHanded: false,
  fourColorDeck: false,
};

export const DEFAULT_STATS: PlayerStats = {
  gamesStarted: 0,
  gamesWon: 0,
  draw3Wins: 0,
  currentStreak: 0,
  bestStreak: 0,
  highScore: 0,
  bestTimeSeconds: null,
  fewestMoves: null,
  completedDailyDates: [],
  recentSeeds: [],
  unlockedAchievements: [],
  championBadges: [],
  reviewPromptHandled: false,
};

export function loadSettings(): Promise<UserSettings> {
  return loadJson(KEYS.SETTINGS, DEFAULT_SETTINGS);
}

export function saveSettings(settings: UserSettings): Promise<void> {
  return saveJson(KEYS.SETTINGS, settings);
}

export function loadStats(): Promise<PlayerStats> {
  return loadJson(KEYS.STATS, DEFAULT_STATS);
}

export function saveStats(stats: PlayerStats): Promise<void> {
  return saveJson(KEYS.STATS, stats);
}

function isValidCard(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const c = raw as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    typeof c.suit === 'string' &&
    typeof c.rank === 'number' &&
    c.rank >= 1 &&
    c.rank <= 13 &&
    typeof c.faceUp === 'boolean'
  );
}

function clampNonNegInt(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export async function loadActiveGame(): Promise<GameState | null> {
  const parsed = await loadRawJson<GameState>(KEYS.ACTIVE_GAME);
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    parsed.isWon ||
    !Array.isArray(parsed.stock) ||
    !Array.isArray(parsed.waste) ||
    !Array.isArray(parsed.foundations) ||
    parsed.foundations.length !== 4 ||
    !parsed.foundations.every(Array.isArray) ||
    !Array.isArray(parsed.tableau) ||
    parsed.tableau.length !== 7 ||
    !parsed.tableau.every(Array.isArray) ||
    (parsed.drawMode !== 1 && parsed.drawMode !== 3)
  ) {
    return null;
  }

  const allCards = [
    ...parsed.stock,
    ...parsed.waste,
    ...parsed.foundations.flat(),
    ...parsed.tableau.flat(),
  ];
  if (allCards.length !== 52 || !allCards.every(isValidCard)) {
    return null;
  }

  return {
    ...parsed,
    seed: clampNonNegInt(parsed.seed) || 1,
    score: clampNonNegInt(parsed.score),
    moves: clampNonNegInt(parsed.moves),
    recycleCount: clampNonNegInt(parsed.recycleCount),
    elapsedSeconds: clampNonNegInt(parsed.elapsedSeconds),
    isWon: false,
    history: Array.isArray(parsed.history) ? parsed.history.slice(-80) : [],
  };
}

export function saveActiveGame(game: GameState | null): Promise<void> {
  if (!game || game.isWon) {
    return saveJson(KEYS.ACTIVE_GAME, null);
  }
  const compact: GameState = {
    ...game,
    history: game.history.slice(-80),
  };
  return saveJson(KEYS.ACTIVE_GAME, compact);
}
