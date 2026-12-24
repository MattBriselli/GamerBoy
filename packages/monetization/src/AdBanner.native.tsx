import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { trackAdEvent, trackFeatureEvent } from '@gamerboy/core';
import {
  AdBannerPreview as FallbackBanner,
  AdBannerProps,
} from './AdBannerPreview';
import { resolveAdUnitId } from './config';
import {
  ensureAdsInitialized,
  GmaModule,
  isNativeAdMobAvailable,
} from './sdk.native';

export type { AdBannerProps };

const MAX_BANNER_RETRIES = 3;
const BANNER_RETRY_DELAY_MS = 30_000;

export function AdBanner({
  config,
  theme,
  appId = 'gb-solitaire',
  placement = 'menu',
  compact = false,
}: AdBannerProps) {
  const configuredUnitId = __DEV__ ? 'dev' : resolveAdUnitId('banner', config);

  const [sdkState, setSdkState] = useState<{
    ready: boolean;
    canRequestAds: boolean;
    personalized: boolean;
    gma: GmaModule | null;
    failed: boolean;
  }>({
    ready: false,
    canRequestAds: false,
    personalized: false,
    gma: null,
    failed: false,
  });
  const [retryCount, setRetryCount] = useState(0);
  const [temporarilyHidden, setTemporarilyHidden] = useState(false);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!isNativeAdMobAvailable || !configuredUnitId) return;
    let mounted = true;
    ensureAdsInitialized(appId)
      .then(({ personalized, canRequestAds, gma }) => {
        if (mounted) {
          setSdkState({
            ready: true,
            canRequestAds,
            personalized,
            gma,
            failed: false,
          });
        }
      })
      .catch(() => {
        if (mounted) {
          setSdkState({
            ready: false,
            canRequestAds: false,
            personalized: false,
            gma: null,
            failed: true,
          });
        }
      });
    return () => {
      mounted = false;
    };
  }, [appId, configuredUnitId]);

  if (!isNativeAdMobAvailable || sdkState.failed) {
    if (__DEV__) {
      return (
        <FallbackBanner theme={theme} placement={placement} compact={compact} />
      );
    }
    return null;
  }

  if (
    !sdkState.ready ||
    !sdkState.canRequestAds ||
    !sdkState.gma ||
    temporarilyHidden
  ) {
    return null;
  }

  const { BannerAd: NativeBannerAd, BannerAdSize, TestIds } = sdkState.gma;
  const unitId = __DEV__
    ? TestIds.ADAPTIVE_BANNER
    : resolveAdUnitId('banner', config);

  if (!unitId) {
    return null;
  }

  return (
    <View
      style={[
        styles.nativeContainer,
        { backgroundColor: theme.surface, borderTopColor: theme.surfaceBorder },
      ]}
    >
      <NativeBannerAd
        key={`banner-${retryCount}`}
        unitId={unitId}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        requestOptions={{
          requestNonPersonalizedAdsOnly: !sdkState.personalized,
        }}
        onAdLoaded={() => {
          if (!__DEV__) {
            trackAdEvent(appId, 'banner_loaded', placement);
          }
        }}
        onAdClicked={() => {
          if (!__DEV__) {
            trackAdEvent(appId, 'banner_clicked', placement);
          }
        }}
        onAdFailedToLoad={(error) => {
          if (!__DEV__) {
            trackAdEvent(appId, 'banner_failed', placement);
            const rawCode =
              (error as { code?: string | number } | undefined)?.code ??
              error?.message ??
              'unknown';
            trackFeatureEvent(appId, 'ad_error', String(rawCode).slice(0, 48));
          }
          // Collapse cleanly and retry after a backoff so offline/no-fill sessions recover
          setTemporarilyHidden(true);
          if (retryCount < MAX_BANNER_RETRIES) {
            if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
            retryTimerRef.current = setTimeout(() => {
              setRetryCount((c) => c + 1);
              setTemporarilyHidden(false);
            }, BANNER_RETRY_DELAY_MS * (retryCount + 1));
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  nativeContainer: {
    width: '100%',
    minHeight: 56,
    paddingTop: 8,
    paddingBottom: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
