import { Linking, Platform } from 'react-native';
import { loadRawJson, saveJson } from './storage';

export const GAMERBOY_FEEDBACK_ENDPOINT =
  'https://gamerboy-feedback.mattbriselli.workers.dev/feedback';
export const GAMERBOY_SUPPORT_URL = 'https://mattbriselli.github.io/GamerBoy/';

const PENDING_FEEDBACK_KEY = '@gamerboy_pending_feedback_v1';
const MAX_PENDING_FEEDBACK = 10;
const FEEDBACK_TIMEOUT_MS = 10_000;

export type FeedbackCategory = 'bug' | 'idea' | 'praise' | 'other';

export interface FeedbackSubmission {
  app: string;
  version?: string;
  category: FeedbackCategory;
  message: string;
  contact?: string;
  extra?: string;
}

export interface FeedbackResult {
  ok: boolean;
  issueNumber?: number;
  queued?: boolean;
  error?: string;
}

interface QueuedFeedbackItem {
  id: string;
  app: string;
  version: string;
  category: FeedbackCategory;
  message: string;
  contact: string;
  platform: string;
  extra: string;
  queuedAt: string;
}

async function postFeedbackPayload(
  body: Omit<QueuedFeedbackItem, 'id' | 'queuedAt'>
): Promise<
  | { kind: 'ok'; issueNumber?: number }
  | { kind: 'permanent_error'; error: string }
  | { kind: 'retryable_error' }
> {
  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), FEEDBACK_TIMEOUT_MS)
    : null;

  try {
    const res = await fetch(GAMERBOY_FEEDBACK_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      ...(controller ? { signal: controller.signal } : {}),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      issueNumber?: number;
      error?: string;
    };

    if (res.ok && data.ok) {
      return { kind: 'ok', issueNumber: data.issueNumber };
    }

    if (res.status >= 500) {
      return { kind: 'retryable_error' };
    }

    return {
      kind: 'permanent_error',
      error:
        data.error ||
        (res.status === 429
          ? 'Too many feedback notes sent recently. Please try again in a little while.'
          : 'Could not send feedback right now. Please try again in a moment.'),
    };
  } catch {
    return { kind: 'retryable_error' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

let feedbackQueueChain: Promise<void> = Promise.resolve();

function enqueuePendingFeedback(
  item: Omit<QueuedFeedbackItem, 'id'>
): Promise<boolean> {
  let saved = false;
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  feedbackQueueChain = feedbackQueueChain
    .then(async () => {
      const existing =
        (await loadRawJson<QueuedFeedbackItem[]>(PENDING_FEEDBACK_KEY)) ?? [];
      const list = Array.isArray(existing) ? existing : [];
      const next = [...list, { ...item, id }].slice(-MAX_PENDING_FEEDBACK);
      await saveJson(PENDING_FEEDBACK_KEY, next);
      saved = true;
    })
    .catch(() => {
      saved = false;
    });
  return feedbackQueueChain.then(() => saved);
}

function removeProcessedFeedback(processedIds: Set<string>): Promise<number> {
  let remainingCount = 0;
  feedbackQueueChain = feedbackQueueChain
    .then(async () => {
      const latest =
        (await loadRawJson<QueuedFeedbackItem[]>(PENDING_FEEDBACK_KEY)) ?? [];
      const list = Array.isArray(latest) ? latest : [];
      const remaining = list
        .filter((entry, idx) => {
          const key = entry?.id ?? `legacy-${idx}`;
          return !processedIds.has(key);
        })
        .slice(-MAX_PENDING_FEEDBACK);
      remainingCount = remaining.length;
      await saveJson(
        PENDING_FEEDBACK_KEY,
        remaining.length > 0 ? remaining : null
      );
    })
    .catch(() => {
      // Non-fatal storage error
    });
  return feedbackQueueChain.then(() => remainingCount);
}

let inFlightFeedbackFlush: Promise<{ flushed: number; remaining: number }> | null =
  null;

/**
 * Flushes any feedback submissions saved while offline.
 * Stops on the first transient network/server error and keeps remaining items queued.
 */
export async function flushPendingFeedback(): Promise<{
  flushed: number;
  remaining: number;
}> {
  if (typeof fetch !== 'function') {
    return { flushed: 0, remaining: 0 };
  }
  if (inFlightFeedbackFlush) return inFlightFeedbackFlush;

  inFlightFeedbackFlush = (async () => {
    try {
      await feedbackQueueChain;
      const existing =
        (await loadRawJson<QueuedFeedbackItem[]>(PENDING_FEEDBACK_KEY)) ?? [];
      if (!Array.isArray(existing) || existing.length === 0) {
        return { flushed: 0, remaining: 0 };
      }

      let flushed = 0;
      const processedIds = new Set<string>();

      for (let i = 0; i < existing.length; i++) {
        const item = existing[i];
        const key = item?.id ?? `legacy-${i}`;
        if (!item || typeof item.message !== 'string') {
          processedIds.add(key);
          continue;
        }

        const outcome = await postFeedbackPayload({
          app: item.app,
          version: item.version,
          category: item.category,
          message: item.message,
          contact: item.contact,
          platform: item.platform,
          extra: item.extra,
        });

        if (outcome.kind === 'ok') {
          flushed += 1;
          processedIds.add(key);
        } else if (outcome.kind === 'permanent_error') {
          processedIds.add(key);
        } else {
          break;
        }
      }

      const remaining =
        processedIds.size > 0
          ? await removeProcessedFeedback(processedIds)
          : existing.length;
      return { flushed, remaining };
    } catch {
      return { flushed: 0, remaining: 0 };
    } finally {
      inFlightFeedbackFlush = null;
    }
  })();

  return inFlightFeedbackFlush;
}

/**
 * Submits in-app player feedback directly to the shared GamerBoy Cloudflare
 * Worker, which creates a labeled GitHub Issue on MattBriselli/GamerBoy.
 * If the player is offline, queues the note locally and sends it automatically
 * the next time the app comes online.
 */
export async function submitFeedback(
  submission: FeedbackSubmission
): Promise<FeedbackResult> {
  const payload: Omit<QueuedFeedbackItem, 'id' | 'queuedAt'> = {
    app: submission.app,
    version: submission.version ?? '',
    category: submission.category,
    message: submission.message.trim(),
    contact: submission.contact?.trim() ?? '',
    platform: Platform.OS,
    extra: submission.extra ?? '',
  };

  const outcome = await postFeedbackPayload(payload);

  if (outcome.kind === 'ok') {
    void flushPendingFeedback();
    return { ok: true, issueNumber: outcome.issueNumber };
  }

  if (outcome.kind === 'permanent_error') {
    return { ok: false, error: outcome.error };
  }

  const saved = await enqueuePendingFeedback({
    ...payload,
    queuedAt: new Date().toISOString(),
  });

  if (saved) {
    return { ok: true, queued: true };
  }

  return {
    ok: false,
    error: 'No internet connection. Please check your connection and try again.',
  };
}

/**
 * Opens the App Store / Play Store "Write a Review" screen directly when the
 * user taps an explicit "Rate App" button.
 */
export async function openStoreReviewPage(options: {
  iosAppId?: string;
  androidPackage?: string;
}): Promise<void> {
  const url =
    Platform.OS === 'android'
      ? options.androidPackage
        ? `https://play.google.com/store/apps/details?id=${options.androidPackage}&showAllReviews=true`
        : GAMERBOY_SUPPORT_URL
      : options.iosAppId
        ? `https://apps.apple.com/app/apple-store/id${options.iosAppId}?action=write-review`
        : GAMERBOY_SUPPORT_URL;

  try {
    await Linking.openURL(url);
  } catch {
    // Non-fatal
  }
}
