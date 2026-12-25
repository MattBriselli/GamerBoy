import { Platform } from 'react-native';
import { isOwnerDevice } from './activeUserPings';

export const GAMERBOY_TELEMETRY_ENDPOINT =
  'https://gamerboy-feedback.mattbriselli.workers.dev/telemetry/app';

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

/**
 * Sends one or more strictly anonymous, daily-aggregated gameplay counters.
 * Excludes owner devices, dev builds, bots, and localhost; never blocks or throws.
 */
export function sendGamerBoyTelemetry(
  input: GamerBoyTelemetryEvent | GamerBoyTelemetryEvent[]
): void {
  if (shouldSkipTelemetry()) return;
  const list = Array.isArray(input) ? input : [input];
  if (list.length === 0) return;

  const platform = Platform.OS;
  const events = list.slice(0, 20).map((ev) => ({
    ...ev,
    platform: ev.platform ?? platform,
    ...(ev.type === 'feature_event'
      ? { appVersion: ev.appVersion ?? defaultAppVersion }
      : {}),
  }));

  void (async () => {
    try {
      if (await isOwnerDevice()) return;
      const body = JSON.stringify(events.length === 1 ? events[0] : { events });
      await fetch(GAMERBOY_TELEMETRY_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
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
