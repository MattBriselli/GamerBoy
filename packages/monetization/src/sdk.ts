export const isNativeAdMobAvailable = false;

export async function ensureAdsInitialized(_appId?: string): Promise<{
  personalized: boolean;
}> {
  return { personalized: false };
}
