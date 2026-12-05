import { Platform } from 'react-native';
import * as StoreReview from 'expo-store-review';

const REVIEW_MILESTONE_WINS = new Set([3, 10, 25]);

/**
 * Gently triggers the native iOS SKStoreReviewController / Android ReviewManager
 * prompt after milestone wins (3rd, 10th, 25th). No-ops on web and TestFlight
 * (where Apple disables SKStoreReviewController).
 */
export function maybeRequestStoreReview(totalGamesWon: number): void {
  if (Platform.OS === 'web') return;
  if (!REVIEW_MILESTONE_WINS.has(totalGamesWon)) return;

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
