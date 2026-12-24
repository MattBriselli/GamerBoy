export const isNativeAdMobAvailable = false;

export function isAdPrivacyOptionsRequired(): boolean {
  return false;
}

export async function showAdPrivacyOptionsForm(): Promise<boolean> {
  return false;
}

export async function ensureAdsInitialized(_appId?: string): Promise<{
  personalized: boolean;
  canRequestAds: boolean;
  privacyOptionsRequired: boolean;
}> {
  return {
    personalized: false,
    canRequestAds: false,
    privacyOptionsRequired: false,
  };
}
