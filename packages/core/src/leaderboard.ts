import { Platform } from 'react-native';
import { isOwnerDevice } from './activeUserPings';
import { loadRawJson, saveJson } from './storage';
import { isNonProductionWebHost } from './telemetry';

export const DEFAULT_LEADERBOARD_BASE_URL =
  'https://gamerboy-leaderboards.mattbriselli.workers.dev';

const LEADERBOARD_CACHE_PREFIX = '@gamerboy_leaderboard_cache_v1';
const PENDING_SCORES_KEY = '@gamerboy_pending_scores_v1';
const PENDING_HANDLE_SYNC_KEY = '@gamerboy_pending_handle_sync_v1';
const MAX_PENDING_SCORES = 25;
const REQUEST_TIMEOUT_MS = 8_000;

export type LeaderboardPeriod = 'daily' | 'weekly';
export type LeaderboardSort = 'score' | 'time' | 'moves' | 'streak';

export interface CachedLeaderboardSnapshot {
  data: LeaderboardResponse;
  cachedAt: string;
}

interface PendingScoreEntry {
  id: string;
  payload: SubmitScorePayload;
  queuedAt: string;
}

interface PendingHandleSync {
  playerId: string;
  handle: string;
  queuedAt: string;
}

function leaderboardCacheKey(
  game: string,
  period: LeaderboardPeriod,
  sort: LeaderboardSort
): string {
  return `${LEADERBOARD_CACHE_PREFIX}:${game}:${period}:${sort}`;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  if (typeof AbortController === 'undefined') {
    return fetch(url, init);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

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
  submissionId?: string;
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
  duplicate?: boolean;
  dayKey?: string;
  weekKey?: string;
  dailyRank?: number | null;
  dailyTotal?: number;
  weeklyRank?: number | null;
  weeklyTotal?: number;
  badges?: ChampionBadgeId[];
  error?: string;
}

function generateSubmissionId(): string {
  const ts = Date.now().toString(36);
  const randA = Math.random().toString(36).slice(2, 10);
  const randB = Math.random().toString(36).slice(2, 8);
  return `sub_${ts}_${randA}${randB}`.slice(0, 40);
}

export async function loadCachedLeaderboard(params: {
  game: string;
  period: LeaderboardPeriod;
  sort?: LeaderboardSort;
}): Promise<CachedLeaderboardSnapshot | null> {
  const sort = params.sort ?? 'score';
  const snapshot = await loadRawJson<CachedLeaderboardSnapshot>(
    leaderboardCacheKey(params.game, params.period, sort)
  );
  if (
    snapshot &&
    snapshot.data &&
    snapshot.data.ok &&
    Array.isArray(snapshot.data.entries) &&
    typeof snapshot.cachedAt === 'string'
  ) {
    return snapshot;
  }
  return null;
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
  const sort = params.sort ?? 'score';
  const search = new URLSearchParams({
    game: params.game,
    period: params.period,
  });
  if (params.sort) search.set('sort', params.sort);
  if (params.playerId) search.set('playerId', params.playerId);
  if (params.key) search.set('key', params.key);

  try {
    const res = await fetchWithTimeout(`${baseUrl}/leaderboard?${search.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as LeaderboardResponse;
    if (!data?.ok) return null;

    // Cache latest live snapshot for offline viewing (only default current period queries)
    if (!params.key) {
      void saveJson<CachedLeaderboardSnapshot>(
        leaderboardCacheKey(params.game, params.period, sort),
        { data, cachedAt: new Date().toISOString() }
      );
    }
    return data;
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

async function postScoreSubmission(
  payload: SubmitScorePayload,
  baseUrl: string
): Promise<
  | { kind: 'ok'; data: SubmitScoreResult }
  | { kind: 'permanent_error' }
  | { kind: 'retryable_error' }
> {
  try {
    const res = await fetchWithTimeout(`${baseUrl}/leaderboard/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      if (res.status === 204) {
        return { kind: 'permanent_error' };
      }
      let data: SubmitScoreResult | null = null;
      try {
        data = (await res.json()) as SubmitScoreResult | null;
      } catch {
        // Mid-body network drop/truncation — retryable since submissionId is idempotent
        return { kind: 'retryable_error' };
      }
      if (data?.ok) {
        return { kind: 'ok', data };
      }
      return { kind: 'permanent_error' };
    }
    return isRetryableStatus(res.status)
      ? { kind: 'retryable_error' }
      : { kind: 'permanent_error' };
  } catch {
    return { kind: 'retryable_error' };
  }
}

let scoreQueueChain: Promise<void> = Promise.resolve();
let inFlightScoreFlush: Promise<{
  flushed: number;
  remaining: number;
  badges: ChampionBadgeId[];
}> | null = null;

function enqueuePendingScore(payload: SubmitScorePayload): Promise<void> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  scoreQueueChain = scoreQueueChain
    .then(async () => {
      const existing =
        (await loadRawJson<PendingScoreEntry[]>(PENDING_SCORES_KEY)) ?? [];
      const list = Array.isArray(existing) ? existing : [];
      const next = [
        ...list,
        { id, payload, queuedAt: new Date().toISOString() },
      ].slice(-MAX_PENDING_SCORES);
      await saveJson(PENDING_SCORES_KEY, next);
    })
    .catch(() => {
      // Non-fatal storage error
    });
  return scoreQueueChain;
}

function removeProcessedScores(processedIds: Set<string>): Promise<number> {
  let remainingCount = 0;
  scoreQueueChain = scoreQueueChain
    .then(async () => {
      const latest =
        (await loadRawJson<PendingScoreEntry[]>(PENDING_SCORES_KEY)) ?? [];
      const list = Array.isArray(latest) ? latest : [];
      const remaining = list
        .filter((entry, idx) => {
          const key = entry?.id ?? `legacy-${idx}`;
          return !processedIds.has(key);
        })
        .slice(-MAX_PENDING_SCORES);
      remainingCount = remaining.length;
      await saveJson(
        PENDING_SCORES_KEY,
        remaining.length > 0 ? remaining : null
      );
    })
    .catch(() => {
      // Non-fatal storage error
    });
  return scoreQueueChain.then(() => remainingCount);
}

export async function getPendingLeaderboardScoreCount(): Promise<number> {
  await scoreQueueChain;
  const existing =
    (await loadRawJson<PendingScoreEntry[]>(PENDING_SCORES_KEY)) ?? [];
  return Array.isArray(existing) ? existing.length : 0;
}

export async function flushPendingLeaderboardScores(options?: {
  baseUrl?: string;
  latestHandle?: string;
}): Promise<{
  flushed: number;
  remaining: number;
  badges: ChampionBadgeId[];
}> {
  if (shouldSkipLeaderboardWrite()) {
    return { flushed: 0, remaining: 0, badges: [] };
  }
  if (inFlightScoreFlush) return inFlightScoreFlush;

  const baseUrl = options?.baseUrl || DEFAULT_LEADERBOARD_BASE_URL;
  const latestHandle = options?.latestHandle;

  inFlightScoreFlush = (async () => {
    try {
      if (await isOwnerDevice()) {
        await saveJson(PENDING_SCORES_KEY, null);
        return { flushed: 0, remaining: 0, badges: [] };
      }

      await scoreQueueChain;
      const existing =
        (await loadRawJson<PendingScoreEntry[]>(PENDING_SCORES_KEY)) ?? [];
      if (!Array.isArray(existing) || existing.length === 0) {
        return { flushed: 0, remaining: 0, badges: [] };
      }

      let flushed = 0;
      const processedIds = new Set<string>();
      const badgeSet = new Set<ChampionBadgeId>();

      for (let i = 0; i < existing.length; i++) {
        const entry = existing[i];
        const entryKey = entry?.id ?? `legacy-${i}`;
        if (!entry || !entry.payload) {
          processedIds.add(entryKey);
          continue;
        }
        const payloadWithId: SubmitScorePayload = entry.payload.submissionId
          ? entry.payload
          : { ...entry.payload, submissionId: `sub_q_${entryKey}`.slice(0, 48) };
        const payload = latestHandle
          ? { ...payloadWithId, handle: latestHandle }
          : payloadWithId;
        const outcome = await postScoreSubmission(payload, baseUrl);
        if (outcome.kind === 'ok') {
          flushed += 1;
          processedIds.add(entryKey);
          for (const b of outcome.data.badges ?? []) {
            badgeSet.add(b);
          }
        } else if (outcome.kind === 'permanent_error') {
          processedIds.add(entryKey);
        } else {
          break;
        }
      }

      const remaining =
        processedIds.size > 0
          ? await removeProcessedScores(processedIds)
          : await getPendingLeaderboardScoreCount();

      return {
        flushed,
        remaining,
        badges: Array.from(badgeSet),
      };
    } catch {
      return { flushed: 0, remaining: 0, badges: [] };
    } finally {
      inFlightScoreFlush = null;
    }
  })();

  return inFlightScoreFlush;
}

export async function submitLeaderboardScore(
  payload: SubmitScorePayload,
  baseUrl: string = DEFAULT_LEADERBOARD_BASE_URL
): Promise<SubmitScoreResult | null> {
  if (shouldSkipLeaderboardWrite()) return null;
  if (await isOwnerDevice()) return null;

  const payloadWithId: SubmitScorePayload = payload.submissionId
    ? payload
    : { ...payload, submissionId: generateSubmissionId() };

  const outcome = await postScoreSubmission(payloadWithId, baseUrl);
  if (outcome.kind === 'ok') {
    // Also drain any earlier offline wins now that connectivity is confirmed
    void flushPendingLeaderboardScores({
      baseUrl,
      latestHandle: payloadWithId.handle,
    });
    return outcome.data;
  }

  if (outcome.kind === 'retryable_error') {
    await enqueuePendingScore(payloadWithId);
  }
  return null;
}

async function postHandleSync(
  playerId: string,
  handle: string,
  baseUrl: string
): Promise<'ok' | 'permanent_error' | 'retryable_error'> {
  try {
    const res = await fetchWithTimeout(`${baseUrl}/leaderboard/handle`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ playerId, handle }),
    });
    if (res.ok) return 'ok';
    return isRetryableStatus(res.status) ? 'retryable_error' : 'permanent_error';
  } catch {
    return 'retryable_error';
  }
}

let inFlightHandleFlush: Promise<boolean> | null = null;

export async function flushPendingHandleSync(
  baseUrl: string = DEFAULT_LEADERBOARD_BASE_URL
): Promise<boolean> {
  if (shouldSkipLeaderboardWrite()) return true;
  if (inFlightHandleFlush) return inFlightHandleFlush;

  inFlightHandleFlush = (async () => {
    try {
      if (await isOwnerDevice()) {
        await saveJson(PENDING_HANDLE_SYNC_KEY, null);
        return true;
      }

      const pending = await loadRawJson<PendingHandleSync>(
        PENDING_HANDLE_SYNC_KEY
      );
      if (!pending || !pending.playerId || !pending.handle) return true;

      const outcome = await postHandleSync(
        pending.playerId,
        pending.handle,
        baseUrl
      );
      if (outcome === 'ok' || outcome === 'permanent_error') {
        // Only clear if another reroll hasn't overwritten it while in flight
        const current = await loadRawJson<PendingHandleSync>(
          PENDING_HANDLE_SYNC_KEY
        );
        if (
          current &&
          current.playerId === pending.playerId &&
          current.handle === pending.handle
        ) {
          await saveJson(PENDING_HANDLE_SYNC_KEY, null);
        }
        return outcome === 'ok';
      }
      return false;
    } catch {
      return false;
    } finally {
      inFlightHandleFlush = null;
    }
  })();

  return inFlightHandleFlush;
}

export async function syncPlayerHandle(
  playerId: string,
  handle: string,
  baseUrl: string = DEFAULT_LEADERBOARD_BASE_URL
): Promise<boolean> {
  if (shouldSkipLeaderboardWrite()) return false;
  if (await isOwnerDevice()) return false;
  const outcome = await postHandleSync(playerId, handle, baseUrl);
  if (outcome === 'ok') {
    const current = await loadRawJson<PendingHandleSync>(
      PENDING_HANDLE_SYNC_KEY
    );
    if (current && current.playerId === playerId && current.handle === handle) {
      await saveJson(PENDING_HANDLE_SYNC_KEY, null);
    }
    return true;
  }

  if (outcome === 'retryable_error') {
    await saveJson<PendingHandleSync>(PENDING_HANDLE_SYNC_KEY, {
      playerId,
      handle,
      queuedAt: new Date().toISOString(),
    });
  }
  return false;
}
