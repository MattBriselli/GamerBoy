import {
  maybeRequestStoreReview as coreMaybeRequestStoreReview,
  triggerImmediateStoreReview as coreTriggerImmediateStoreReview,
} from '@gamerboy/core';

const SOLITAIRE_STORE_IDS = {
  iosAppId: '6843199668',
  androidPackage: 'com.gamerboy.solitaire',
};

export function maybeRequestStoreReview(totalGamesWon: number): () => void {
  return coreMaybeRequestStoreReview(totalGamesWon, { milestones: [10, 25] });
}

export async function triggerImmediateStoreReview(): Promise<void> {
  await coreTriggerImmediateStoreReview(SOLITAIRE_STORE_IDS);
}
