import { Linking, Platform } from 'react-native';

export const GAMERBOY_FEEDBACK_ENDPOINT =
  'https://gamerboy-feedback.mattbriselli.workers.dev/feedback';
export const GAMERBOY_SUPPORT_URL = 'https://mattbriselli.github.io/GamerBoy/';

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
  error?: string;
}

/**
 * Submits in-app player feedback directly to the shared GamerBoy Cloudflare
 * Worker, which creates a labeled GitHub Issue on MattBriselli/GamerBoy.
 * Never bounces the user out to an external Mail app.
 */
export async function submitFeedback(
  submission: FeedbackSubmission
): Promise<FeedbackResult> {
  try {
    const res = await fetch(GAMERBOY_FEEDBACK_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        app: submission.app,
        version: submission.version ?? '',
        category: submission.category,
        message: submission.message.trim(),
        contact: submission.contact?.trim() ?? '',
        platform: `${Platform.OS} ${String(Platform.Version)}`,
        extra: submission.extra ?? '',
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      issueNumber?: number;
      error?: string;
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error:
          data.error ||
          'Could not send feedback right now. Please try again in a moment.',
      };
    }

    return { ok: true, issueNumber: data.issueNumber };
  } catch {
    return {
      ok: false,
      error: 'No internet connection. Please check your connection and try again.',
    };
  }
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
    Platform.OS === 'android' && options.androidPackage
      ? `https://play.google.com/store/apps/details?id=${options.androidPackage}&showAllReviews=true`
      : options.iosAppId
        ? `https://apps.apple.com/app/apple-store/id${options.iosAppId}?action=write-review`
        : GAMERBOY_SUPPORT_URL;

  try {
    await Linking.openURL(url);
  } catch {
    // Non-fatal
  }
}
