import {
  CardBackId,
  CardFaceId,
  loadJson,
  loadRawJson,
  saveJson,
  ThemeId,
} from '@gamerboy/core';
import { DealType, DrawMode, GameState } from '../engine/types';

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
  soundEnabled: boolean;
  autoFoundationEnabled: boolean;
  prettyStackEnabled: boolean;
  victoryCascadeEnabled: boolean;
  showTimerAndScore: boolean;
  dailyReminderEnabled: boolean;
  leftHanded: boolean;
  fourColorDeck: boolean;
}

export interface RecentWinEntry {
  date: string;
  score: number;
  timeSeconds: number;
  moves: number;
  drawMode: DrawMode;
  dealType: DealType;
  seed: number;
  recordsBroken?: string[];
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
  highScoreDate: string | null;
  bestTimeDate: string | null;
  fewestMovesDate: string | null;
  bestStreakDate: string | null;
  trackedWinsCount: number;
  totalWinScore: number;
  totalWinSeconds: number;
  totalWinMoves: number;
  recentWins: RecentWinEntry[];
  completedDailyDates: string[];
  recentSeeds: number[];
  unlockedAchievements: string[];
  championBadges: string[];
  reviewPromptHandled: boolean;
  hasSeenGestureTip: boolean;
}

export const DEFAULT_SETTINGS: UserSettings = {
  drawMode: 1,
  themeId: 'emerald',
  cardBackId: 'match',
  cardFaceId: 'classic',
  hapticsEnabled: true,
  soundEnabled: true,
  autoFoundationEnabled: true,
  prettyStackEnabled: false,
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
  highScoreDate: null,
  bestTimeDate: null,
  fewestMovesDate: null,
  bestStreakDate: null,
  trackedWinsCount: 0,
  totalWinScore: 0,
  totalWinSeconds: 0,
  totalWinMoves: 0,
  recentWins: [],
  completedDailyDates: [],
  recentSeeds: [],
  unlockedAchievements: [],
  championBadges: [],
  reviewPromptHandled: false,
  hasSeenGestureTip: false,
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

const VALID_SUITS = new Set(['spades', 'hearts', 'clubs', 'diamonds']);
const VALID_COLORS = new Set(['red', 'black']);
const VALID_DEAL_TYPES = new Set(['standard', 'winning', 'daily']);
const PERSISTED_UNDO_LIMIT = 50;

let statsWriteChain: Promise<void> = Promise.resolve();
let statsWriteSeq = 0;
let activeGameWriteChain: Promise<void> = Promise.resolve();
let activeGameWriteSeq = 0;

export function saveStats(stats: PlayerStats): Promise<void> {
  const seq = ++statsWriteSeq;
  statsWriteChain = statsWriteChain
    .then(() => {
      if (seq !== statsWriteSeq) return;
      return saveJson(KEYS.STATS, stats);
    })
    .catch(() => {
      // Non-fatal storage error
    });
  return statsWriteChain;
}

function isValidCard(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const c = raw as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    c.id.length > 0 &&
    typeof c.suit === 'string' &&
    VALID_SUITS.has(c.suit) &&
    typeof c.color === 'string' &&
    VALID_COLORS.has(c.color) &&
    typeof c.rank === 'number' &&
    Number.isInteger(c.rank) &&
    c.rank >= 1 &&
    c.rank <= 13 &&
    typeof c.faceUp === 'boolean'
  );
}

function isValidDeckSnapshot(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Record<string, unknown>;
  if (
    !Array.isArray(s.stock) ||
    !Array.isArray(s.waste) ||
    !Array.isArray(s.foundations) ||
    s.foundations.length !== 4 ||
    !s.foundations.every(Array.isArray) ||
    !Array.isArray(s.tableau) ||
    s.tableau.length !== 7 ||
    !s.tableau.every(Array.isArray)
  ) {
    return false;
  }
  const allCards = [
    ...s.stock,
    ...s.waste,
    ...(s.foundations as unknown[][]).flat(),
    ...(s.tableau as unknown[][]).flat(),
  ];
  if (allCards.length !== 52 || !allCards.every(isValidCard)) {
    return false;
  }
  const uniqueIds = new Set(
    allCards.map((c) => (c as { id: string }).id)
  );
  return uniqueIds.size === 52;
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
    (parsed.drawMode !== 1 && parsed.drawMode !== 3) ||
    typeof parsed.dealType !== 'string' ||
    !VALID_DEAL_TYPES.has(parsed.dealType) ||
    !isValidDeckSnapshot(parsed)
  ) {
    return null;
  }

  const validHistory = Array.isArray(parsed.history)
    ? parsed.history
        .slice(-PERSISTED_UNDO_LIMIT)
        .filter((snap) => isValidDeckSnapshot(snap))
        .map((snap) => ({
          ...snap,
          score: clampNonNegInt(snap.score),
          moves: clampNonNegInt(snap.moves),
          recycleCount: clampNonNegInt(snap.recycleCount),
        }))
    : [];

  return {
    ...parsed,
    seed: clampNonNegInt(parsed.seed) || 1,
    score: clampNonNegInt(parsed.score),
    moves: clampNonNegInt(parsed.moves),
    recycleCount: clampNonNegInt(parsed.recycleCount),
    elapsedSeconds: clampNonNegInt(parsed.elapsedSeconds),
    isWon: false,
    history: validHistory,
  };
}

export function saveActiveGame(game: GameState | null): Promise<void> {
  const seq = ++activeGameWriteSeq;
  activeGameWriteChain = activeGameWriteChain
    .then(() => {
      if (seq !== activeGameWriteSeq) return;
      if (!game || game.isWon) {
        return saveJson(KEYS.ACTIVE_GAME, null);
      }
      const compact: GameState = {
        ...game,
        history: game.history.slice(-PERSISTED_UNDO_LIMIT),
      };
      return saveJson(KEYS.ACTIVE_GAME, compact);
    })
    .catch(() => {
      // Non-fatal storage error
    });
  return activeGameWriteChain;
}
