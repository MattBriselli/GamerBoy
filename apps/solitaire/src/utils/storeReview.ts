import { Platform } from 'react-native';
import * as StoreReview from 'expo-store-review';
import { openStoreReviewPage } from '@gamerboy/core';

const SILENT_MILESTONE_WINS = new Set([10, 25]);

/**
 * Gently triggers the native iOS SKStoreReviewController / Android ReviewManager
 * prompt after later milestone wins (10th, 25th). No-ops on web and TestFlight.
 */
export function maybeRequestStoreReview(totalGamesWon: number): void {
  if (Platform.OS === 'web') return;
  if (!SILENT_MILESTONE_WINS.has(totalGamesWon)) return;

  setTimeout(() => {
    void (async () => {
      try {
        const available = await StoreReview.isAvailableAsync();
        if (available) {
          await StoreReview.requestReview();
        }
      } catch {
        // Non-fatal: Apple/Google rate-limit or suppress review prompts silently
      }
    })();
  }, 900);
}

/**
 * Triggered when the player taps "Rate GB Solitaire" in our friendly pre-prompt.
 * Uses native in-app review when available, otherwise opens the App Store / Play Store review page.
 */
export async function triggerImmediateStoreReview(): Promise<void> {
  if (Platform.OS !== 'web') {
    try {
      const available = await StoreReview.isAvailableAsync();
      if (available) {
        await StoreReview.requestReview();
        return;
      }
    } catch {
      // Fall back to direct store review URL
    }
  }

  await openStoreReviewPage({
    iosAppId: '6843199668',
    androidPackage: 'com.gamerboy.solitaire',
  });
}
