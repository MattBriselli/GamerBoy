import { Platform, TurboModuleRegistry } from 'react-native';
import * as TrackingTransparency from 'expo-tracking-transparency';
import { trackAdEvent } from '@gamerboy/core';

export type GmaModule = typeof import('react-native-google-mobile-ads');

// True in EAS / Native Dev Client builds; false in stock Expo Go
export const isNativeAdMobAvailable = Boolean(
  TurboModuleRegistry.get('RNGoogleMobileAdsModule')
);

export interface AdsInitResult {
  personalized: boolean;
  canRequestAds: boolean;
  privacyOptionsRequired: boolean;
  gma: GmaModule;
}

let initializationPromise: Promise<AdsInitResult> | null = null;
let cachedPrivacyOptionsRequired = false;
let cachedGma: GmaModule | null = null;

export function isAdPrivacyOptionsRequired(): boolean {
  return cachedPrivacyOptionsRequired;
}

export async function showAdPrivacyOptionsForm(): Promise<boolean> {
  if (!isNativeAdMobAvailable) return false;
  try {
    const gma = cachedGma ?? (await import('react-native-google-mobile-ads'));
    cachedGma = gma;
    const info = await gma.AdsConsent.showPrivacyOptionsForm();
    cachedPrivacyOptionsRequired =
      info?.privacyOptionsRequirementStatus ===
      gma.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED;
    return true;
  } catch {
    return false;
  }
}

export async function ensureAdsInitialized(
  appId = 'gb-solitaire'
): Promise<AdsInitResult> {
  if (initializationPromise) return initializationPromise;

  initializationPromise = (async () => {
    try {
      // 1. Dynamically load Google Mobile Ads v17 SDK
      const gma = await import('react-native-google-mobile-ads');
      cachedGma = gma;
      const mobileAds = gma.default;

      // 2. Run UMP/GDPR consent first (Google recommends UMP before ATT in EEA/UK)
      let canRequestAds = true;
      let privacyOptionsRequired = false;
      try {
        const consentInfo = await gma.AdsConsent.gatherConsent();
        if (consentInfo) {
          canRequestAds = consentInfo.canRequestAds !== false;
          privacyOptionsRequired =
            consentInfo.privacyOptionsRequirementStatus ===
            gma.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED;
          cachedPrivacyOptionsRequired = privacyOptionsRequired;
          if (!__DEV__) {
            if (!canRequestAds) {
              trackAdEvent(appId, 'ump_blocked', 'sdk');
            } else if (privacyOptionsRequired) {
              trackAdEvent(appId, 'ump_consent_required', 'sdk');
            } else {
              trackAdEvent(appId, 'ump_consent_obtained', 'sdk');
            }
          }
        }
      } catch {
        // UMP form not configured or network unreachable; proceed safely
      }

      // 3. Request iOS App Tracking Transparency (ATT)
      let personalized = true;
      if (Platform.OS === 'ios') {
        try {
          const current =
            await TrackingTransparency.getTrackingPermissionsAsync();
          if (current.status === 'undetermined') {
            const requested =
              await TrackingTransparency.requestTrackingPermissionsAsync();
            personalized = requested.status === 'granted';
          } else {
            personalized = current.status === 'granted';
          }
        } catch {
          personalized = false;
        }
      }

      if (!canRequestAds) {
        return {
          personalized: false,
          canRequestAds: false,
          privacyOptionsRequired,
          gma,
        };
      }

      await mobileAds().setRequestConfiguration({
        maxAdContentRating: gma.MaxAdContentRating.PG,
        tagForChildDirectedTreatment: false,
        tagForUnderAgeOfConsent: false,
      });

      await mobileAds().initialize();

      // Never interrupt background music, podcasts, or Picture-in-Picture video in any GamerBoy game
      try {
        mobileAds().setAppMuted(true);
        mobileAds().setAppVolume(0);
        mobileAds().setAudioSessionIsApplicationManaged(true);
      } catch {
        // Non-fatal on older native runtimes
      }

      if (!__DEV__) {
        trackAdEvent(
          appId,
          personalized ? 'att_personalized' : 'att_non_personalized',
          'sdk'
        );
      }

      return {
        personalized,
        canRequestAds: true,
        privacyOptionsRequired,
        gma,
      };
    } catch (err) {
      // Reset cached promise so transient failures can recover on next mount
      initializationPromise = null;
      if (!__DEV__) {
        trackAdEvent(appId, 'sdk_failed', 'sdk');
      }
      throw err;
    }
  })();

  return initializationPromise;
}
