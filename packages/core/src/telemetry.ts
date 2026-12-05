import { Platform } from 'react-native';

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
  | 'draw_mode';

export type CrossPromoEvent = 'impression' | 'click';
export type AdTelemetryEventName =
  | 'att_personalized'
  | 'att_non_personalized'
  | 'banner_loaded'
  | 'banner_failed'
  | 'sdk_failed';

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
    };

function shouldSkipTelemetry(): boolean {
  if (typeof fetch !== 'function') return true;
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
  return false;
}

/**
 * Sends one or more strictly anonymous, daily-aggregated gameplay counters.
 * Contains zero user IDs, device IDs, or personal data; never blocks or throws.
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
  }));

  const body = JSON.stringify(events.length === 1 ? events[0] : { events });
  fetch(GAMERBOY_TELEMETRY_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  }).catch(() => {
    // Non-blocking, offline-safe telemetry
  });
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
