import { Platform } from 'react-native';
import { openStoreReviewPage } from './feedback';

const DEFAULT_SILENT_MILESTONES = [10, 25];

interface ExpoStoreReviewModule {
  isAvailableAsync: () => Promise<boolean>;
  requestReview: () => Promise<void>;
}

/**
 * Gently triggers the native iOS SKStoreReviewController / Android ReviewManager
 * prompt after milestone wins (default: 10th and 25th). Returns a cancel function
 * so callers can abort if the player starts a new round before the delay fires.
 * No-ops on web and TestFlight.
 */
export function maybeRequestStoreReview(
  totalMilestoneCount: number,
  options?: {
    milestones?: number[];
    delayMs?: number;
  }
): () => void {
  if (Platform.OS === 'web') return () => {};
  const milestones = options?.milestones ?? DEFAULT_SILENT_MILESTONES;
  if (!milestones.includes(totalMilestoneCount)) return () => {};

  const delayMs = options?.delayMs ?? 900;
  let cancelled = false;
  const timer = setTimeout(() => {
    if (cancelled) return;
    void (async () => {
      try {
        const mod = (await import(
          'expo-store-review'
        )) as unknown as ExpoStoreReviewModule;
        if (
          !cancelled &&
          mod &&
          typeof mod.isAvailableAsync === 'function' &&
          (await mod.isAvailableAsync())
        ) {
          await mod.requestReview();
        }
      } catch {
        // Non-fatal: Apple/Google rate-limit or suppress review prompts silently
      }
    })();
  }, delayMs);

  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
}

/**
 * Opens the direct App Store / Play Store write-review page when the player
 * explicitly taps "Rate <App>" in the friendly pre-prompt (per Apple HIG so
 * explicit taps never silently no-op due to OS throttling).
 */
export async function triggerImmediateStoreReview(options: {
  iosAppId?: string;
  androidPackage?: string;
}): Promise<void> {
  await openStoreReviewPage(options);
}
