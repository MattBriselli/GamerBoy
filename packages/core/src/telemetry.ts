import { Platform } from 'react-native';
import { isOwnerDevice } from './activeUserPings';
import { loadRawJson, saveJson } from './storage';

export const GAMERBOY_TELEMETRY_ENDPOINT =
  'https://gamerboy-feedback.mattbriselli.workers.dev/telemetry/app';

const PENDING_TELEMETRY_KEY = '@gamerboy_pending_telemetry_v1';
const MAX_PENDING_TELEMETRY = 50;
const TELEMETRY_BATCH_SIZE = 20;
const TELEMETRY_TIMEOUT_MS = 8_000;

export type ReviewPromptAction =
  | 'shown'
  | 'tapped_rate'
  | 'tapped_feedback'
  | 'dismissed';

export type GameLoopEvent = 'started' | 'won' | 'abandoned';
export type TelemetryDrawMode = 'draw1' | 'draw3' | 'default';
export type TelemetryDealType =
  | 'winning'
  | 'standard'
  | 'daily'
  | 'custom_seed'
  | 'default';

export type TelemetrySettingKey =
  | 'four_color_deck'
  | 'left_handed'
  | 'zen_mode'
  | 'victory_cascade'
  | 'daily_reminder'
  | 'haptics'
  | 'sound'
  | 'auto_stack'
  | 'pretty_stack'
  | 'theme'
  | 'card_back'
  | 'card_face'
  | 'draw_mode';

export type CrossPromoEvent = 'impression' | 'click';
export type AdTelemetryEventName =
  | 'att_personalized'
  | 'att_non_personalized'
  | 'banner_loaded'
  | 'banner_failed'
  | 'banner_clicked'
  | 'sdk_failed'
  | 'ump_consent_required'
  | 'ump_consent_obtained'
  | 'ump_blocked';

export type FeatureTelemetryEventName =
  | 'undo'
  | 'hint'
  | 'auto_complete'
  | 'pause'
  | 'share_seed'
  | 'daily_open'
  | 'leaderboard_open'
  | 'style_open'
  | 'stats_open'
  | 'personal_best'
  | 'deadlock_detected'
  | 'handle_reroll'
  | 'privacy_options'
  | 'ad_error'
  | 'js_error';

export type GamerBoyTelemetryEvent =
  | {
      type: 'review_prompt';
      app: string;
      platform?: string;
      action: ReviewPromptAction;
    }
  | {
      type: 'game_loop';
      app: string;
      platform?: string;
      event: GameLoopEvent;
      drawMode?: TelemetryDrawMode;
      dealType?: TelemetryDealType;
    }
  | {
      type: 'setting';
      app: string;
      platform?: string;
      key: TelemetrySettingKey;
      value: string;
    }
  | {
      type: 'achievement';
      app: string;
      platform?: string;
      achievementId: string;
    }
  | {
      type: 'cross_promo';
      sourceApp: string;
      targetApp: string;
      platform?: string;
      event: CrossPromoEvent;
    }
  | {
      type: 'ad_event';
      app: string;
      platform?: string;
      placement?: string;
      event: AdTelemetryEventName;
    }
  | {
      type: 'feature_event';
      app: string;
      platform?: string;
      appVersion?: string;
      event: FeatureTelemetryEventName;
      detail?: string;
    };

let defaultAppVersion = 'unknown';

export function setTelemetryAppVersion(version: string | undefined): void {
  if (version && version.trim()) {
    defaultAppVersion = version.trim().slice(0, 24);
  }
}

export function isNonProductionWebHost(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  try {
    const host = window.location?.hostname?.toLowerCase() ?? '';
    const proto = window.location?.protocol ?? '';
    if (
      proto === 'file:' ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local')
    ) {
      return true;
    }
    if (window.location?.search) {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get('ignore_analytics') === '1') {
        try {
          window.localStorage?.setItem('ignore_analytics', '1');
        } catch {
          // Ignore storage restrictions
        }
        return true;
      }
    }
    if (window.localStorage?.getItem('ignore_analytics') === '1') {
      return true;
    }
  } catch {
    // Ignore storage/location access errors
  }
  return false;
}

function shouldSkipTelemetry(): boolean {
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

interface QueuedTelemetryEntry {
  id: string;
  event: GamerBoyTelemetryEvent;
}

let telemetryQueueChain: Promise<void> = Promise.resolve();
let inFlightTelemetryFlush: Promise<number> | null = null;

async function postTelemetryBatch(
  events: GamerBoyTelemetryEvent[]
): Promise<'ok' | 'permanent_error' | 'retryable_error'> {
  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), TELEMETRY_TIMEOUT_MS)
    : null;
  try {
    const body = JSON.stringify(events.length === 1 ? events[0] : { events });
    const res = await fetch(GAMERBOY_TELEMETRY_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (res.ok) return 'ok';
    if (res.status === 429 || res.status >= 500) return 'retryable_error';
    return 'permanent_error';
  } catch {
    return 'retryable_error';
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function normalizeStoredTelemetry(raw: unknown): QueuedTelemetryEntry[] {
  if (!Array.isArray(raw)) return [];
  const result: QueuedTelemetryEntry[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    if ('id' in item && 'event' in item) {
      const typed = item as QueuedTelemetryEntry;
      if (typeof typed.id === 'string' && typed.event && typeof typed.event === 'object') {
        result.push(typed);
      }
    } else if ('type' in item) {
      result.push({ id: `legacy-${i}`, event: item as GamerBoyTelemetryEvent });
    }
  }
  return result;
}

function enqueueTelemetryEvents(events: GamerBoyTelemetryEvent[]): Promise<void> {
  const stamped: QueuedTelemetryEntry[] = events.map((event, idx) => ({
    id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
    event,
  }));
  telemetryQueueChain = telemetryQueueChain
    .then(async () => {
      const existing = normalizeStoredTelemetry(
        await loadRawJson<unknown>(PENDING_TELEMETRY_KEY)
      );
      const next = [...existing, ...stamped].slice(-MAX_PENDING_TELEMETRY);
      await saveJson(PENDING_TELEMETRY_KEY, next);
    })
    .catch(() => {
      // Non-fatal storage error
    });
  return telemetryQueueChain;
}

function removeProcessedTelemetry(processedIds: Set<string>): Promise<void> {
  telemetryQueueChain = telemetryQueueChain
    .then(async () => {
      const latest = normalizeStoredTelemetry(
        await loadRawJson<unknown>(PENDING_TELEMETRY_KEY)
      );
      const remaining = latest
        .filter((entry) => !processedIds.has(entry.id))
        .slice(-MAX_PENDING_TELEMETRY);
      await saveJson(
        PENDING_TELEMETRY_KEY,
        remaining.length > 0 ? remaining : null
      );
    })
    .catch(() => {
      // Non-fatal storage error
    });
  return telemetryQueueChain;
}

/**
 * Flushes any gameplay/feature telemetry events buffered while offline.
 * Sends in batches of up to 20 events and stops cleanly if still offline.
 */
export async function flushPendingGamerBoyTelemetry(): Promise<number> {
  if (shouldSkipTelemetry()) return 0;
  if (inFlightTelemetryFlush) return inFlightTelemetryFlush;

  inFlightTelemetryFlush = (async () => {
    try {
      if (await isOwnerDevice()) {
        await saveJson(PENDING_TELEMETRY_KEY, null);
        return 0;
      }

      // Wait for any in-progress queue writes to finish before draining
      await telemetryQueueChain;

      const existing = normalizeStoredTelemetry(
        await loadRawJson<unknown>(PENDING_TELEMETRY_KEY)
      );
      if (existing.length === 0) return 0;

      let flushed = 0;
      const processedIds = new Set<string>();

      for (let offset = 0; offset < existing.length; offset += TELEMETRY_BATCH_SIZE) {
        const batchEntries = existing.slice(offset, offset + TELEMETRY_BATCH_SIZE);
        const outcome = await postTelemetryBatch(
          batchEntries.map((e) => e.event)
        );
        if (outcome === 'ok') {
          flushed += batchEntries.length;
          for (const e of batchEntries) processedIds.add(e.id);
        } else if (outcome === 'permanent_error') {
          for (const e of batchEntries) processedIds.add(e.id);
        } else {
          break;
        }
      }

      if (processedIds.size > 0) {
        await removeProcessedTelemetry(processedIds);
      }

      return flushed;
    } catch {
      return 0;
    } finally {
      inFlightTelemetryFlush = null;
    }
  })();

  return inFlightTelemetryFlush;
}

/**
 * Sends one or more strictly anonymous, daily-aggregated gameplay counters.
 * Excludes owner devices, dev builds, bots, and localhost; buffers offline
 * events in local storage so flight/offline sessions sync once back online.
 */
export function sendGamerBoyTelemetry(
  input: GamerBoyTelemetryEvent | GamerBoyTelemetryEvent[]
): void {
  if (shouldSkipTelemetry()) return;
  const list = Array.isArray(input) ? input : [input];
  if (list.length === 0) return;

  const platform = Platform.OS;
  const events = list.slice(0, TELEMETRY_BATCH_SIZE).map((ev) => ({
    ...ev,
    platform: ev.platform ?? platform,
    ...(ev.type === 'feature_event'
      ? { appVersion: ev.appVersion ?? defaultAppVersion }
      : {}),
  }));

  void (async () => {
    try {
      if (await isOwnerDevice()) return;
      const outcome = await postTelemetryBatch(events);
      if (outcome === 'ok') {
        void flushPendingGamerBoyTelemetry();
      } else if (outcome === 'retryable_error') {
        await enqueueTelemetryEvents(events);
      }
    } catch {
      // Non-blocking, offline-safe telemetry
    }
  })();
}

export function trackReviewPrompt(app: string, action: ReviewPromptAction): void {
  sendGamerBoyTelemetry({ type: 'review_prompt', app, action });
}

export function trackGameLoop(
  app: string,
  params: {
    event: GameLoopEvent;
    drawMode?: TelemetryDrawMode;
    dealType?: TelemetryDealType;
  }
): void {
  sendGamerBoyTelemetry({
    type: 'game_loop',
    app,
    event: params.event,
    drawMode: params.drawMode ?? 'default',
    dealType: params.dealType ?? 'default',
  });
}

export function trackSettingChange(
  app: string,
  key: TelemetrySettingKey,
  value: string
): void {
  sendGamerBoyTelemetry({ type: 'setting', app, key, value });
}

export function trackAchievementUnlocked(
  app: string,
  achievementId: string
): void {
  sendGamerBoyTelemetry({ type: 'achievement', app, achievementId });
}

export function trackCrossPromo(
  sourceApp: string,
  targetApp: string,
  event: CrossPromoEvent
): void {
  sendGamerBoyTelemetry({ type: 'cross_promo', sourceApp, targetApp, event });
}

export function trackAdEvent(
  app: string,
  event: AdTelemetryEventName,
  placement = 'default'
): void {
  sendGamerBoyTelemetry({ type: 'ad_event', app, placement, event });
}

export function trackFeatureEvent(
  app: string,
  event: FeatureTelemetryEventName,
  detail = 'default',
  appVersion?: string
): void {
  sendGamerBoyTelemetry({
    type: 'feature_event',
    app,
    event,
    detail,
    appVersion,
  });
}
