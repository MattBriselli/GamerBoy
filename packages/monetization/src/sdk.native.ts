import { Platform, TurboModuleRegistry } from 'react-native';
import * as TrackingTransparency from 'expo-tracking-transparency';
import { trackAdEvent } from '@gamerboy/core';

export type GmaModule = typeof import('react-native-google-mobile-ads');

// True in EAS / Native Dev Client builds; false in stock Expo Go
export const isNativeAdMobAvailable = Boolean(
  TurboModuleRegistry.get('RNGoogleMobileAdsModule')
);

let initializationPromise: Promise<{
  personalized: boolean;
  gma: GmaModule;
}> | null = null;

export async function ensureAdsInitialized(appId = 'gb-solitaire'): Promise<{
  personalized: boolean;
  gma: GmaModule;
}> {
  if (initializationPromise) return initializationPromise;

  initializationPromise = (async () => {
    try {
      let personalized = true;

      // 1. Request iOS App Tracking Transparency (ATT) BEFORE initializing AdMob
      if (Platform.OS === 'ios') {
        try {
          const current = await TrackingTransparency.getTrackingPermissionsAsync();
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

      // 2. Dynamically load & initialize Google Mobile Ads v17 SDK
      const gma = await import('react-native-google-mobile-ads');
      const mobileAds = gma.default;

      try {
        await gma.AdsConsent.gatherConsent();
      } catch {
        // UMP form not configured yet; safe to proceed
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

      return { personalized, gma };
    } catch (err) {
      if (!__DEV__) {
        trackAdEvent(appId, 'sdk_failed', 'sdk');
      }
      throw err;
    }
  })();

  return initializationPromise;
}
