import { Platform } from 'react-native';
import { isOwnerDevice } from './activeUserPings';
import { isNonProductionWebHost } from './telemetry';

export const DEFAULT_LEADERBOARD_BASE_URL =
  'https://gamerboy-leaderboards.mattbriselli.workers.dev';

export type LeaderboardPeriod = 'daily' | 'weekly';
export type LeaderboardSort = 'score' | 'time' | 'moves' | 'streak';

export type ChampionBadgeId =
  | 'daily_1'
  | 'daily_10'
  | 'daily_50'
  | 'weekly_1'
  | 'weekly_10';

export interface ChampionBadgeDef {
  id: ChampionBadgeId;
  icon: string;
  title: string;
  description: string;
}

export const CHAMPION_BADGES: ChampionBadgeDef[] = [
  {
    id: 'daily_1',
    icon: '🥇',
    title: 'Daily Champion',
    description: 'Finished #1 on a Global Daily Leaderboard',
  },
  {
    id: 'daily_10',
    icon: '🔥',
    title: 'Daily Top 10',
    description: 'Finished in the Top 10 on a Daily Leaderboard',
  },
  {
    id: 'daily_50',
    icon: '⭐',
    title: 'Daily Top 50',
    description: 'Finished in the Top 50 on a Daily Leaderboard',
  },
  {
    id: 'weekly_1',
    icon: '🏆',
    title: 'Weekly Legend',
    description: 'Finished #1 on a Global Weekly Leaderboard',
  },
  {
    id: 'weekly_10',
    icon: '💎',
    title: 'Weekly Top 10',
    description: 'Finished in the Top 10 on a Weekly Leaderboard',
  },
];

export interface LeaderboardEntry {
  rank: number;
  handle: string;
  score: number;
  timeSeconds: number;
  moves: number;
  wins: number;
  currentStreak: number;
  bestStreak: number;
  gamesStarted: number;
  gamesWon: number;
  winRate: number | null;
  isMe: boolean;
}

export interface LeaderboardMe {
  rank: number;
  handle: string;
  score: number;
  timeSeconds: number;
  moves: number;
  wins: number;
  currentStreak: number;
  bestStreak: number;
  gamesStarted: number;
  gamesWon: number;
  winRate: number | null;
}

export interface LeaderboardResponse {
  ok: boolean;
  game: string;
  period: LeaderboardPeriod;
  sort?: LeaderboardSort;
  periodKey: string;
  totalPlayers: number;
  entries: LeaderboardEntry[];
  me: LeaderboardMe | null;
  badges: ChampionBadgeId[];
}

export interface SubmitScorePayload {
  game: string;
  playerId: string;
  handle: string;
  score: number;
  timeSeconds: number;
  moves: number;
  currentStreak?: number;
  bestStreak?: number;
  gamesStarted?: number;
  gamesWon?: number;
  dayKey?: string;
}

export interface SubmitScoreResult {
  ok: boolean;
  dayKey?: string;
  weekKey?: string;
  dailyRank?: number | null;
  dailyTotal?: number;
  weeklyRank?: number | null;
  weeklyTotal?: number;
  badges?: ChampionBadgeId[];
  error?: string;
}

export async function fetchLeaderboard(params: {
  game: string;
  period: LeaderboardPeriod;
  sort?: LeaderboardSort;
  playerId?: string;
  key?: string;
  baseUrl?: string;
}): Promise<LeaderboardResponse | null> {
  const baseUrl = params.baseUrl || DEFAULT_LEADERBOARD_BASE_URL;
  const search = new URLSearchParams({
    game: params.game,
    period: params.period,
  });
  if (params.sort) search.set('sort', params.sort);
  if (params.playerId) search.set('playerId', params.playerId);
  if (params.key) search.set('key', params.key);

  try {
    const res = await fetch(`${baseUrl}/leaderboard?${search.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as LeaderboardResponse;
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

function shouldSkipLeaderboardWrite(): boolean {
  if (typeof fetch !== 'function') return true;
  if (typeof __DEV__ !== 'undefined' && __DEV__) return true;
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
    return true;
  }
  if (
    Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    navigator.webdriver === true
  ) {
    return true;
  }
  if (isNonProductionWebHost()) return true;
  return false;
}

export async function submitLeaderboardScore(
  payload: SubmitScorePayload,
  baseUrl: string = DEFAULT_LEADERBOARD_BASE_URL
): Promise<SubmitScoreResult | null> {
  if (shouldSkipLeaderboardWrite()) return null;
  if (await isOwnerDevice()) return null;
  try {
    const res = await fetch(`${baseUrl}/leaderboard/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as SubmitScoreResult;
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

export async function syncPlayerHandle(
  playerId: string,
  handle: string,
  baseUrl: string = DEFAULT_LEADERBOARD_BASE_URL
): Promise<boolean> {
  try {
    const res = await fetch(`${baseUrl}/leaderboard/handle`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ playerId, handle }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
