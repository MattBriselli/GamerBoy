import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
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
  retryTrigger,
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
  const [mountNonce, setMountNonce] = useState(0);
  const [recoveryEpoch, setRecoveryEpoch] = useState(0);
  const [temporarilyHidden, setTemporarilyHidden] = useState(false);

  const retryCountRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sdkFailedRef = useRef(false);
  const canRequestAdsRef = useRef(false);
  const temporarilyHiddenRef = useRef(false);
  const prevRetryTriggerRef = useRef<string | number | undefined>(retryTrigger);

  useEffect(() => {
    sdkFailedRef.current = sdkState.failed;
    canRequestAdsRef.current = sdkState.canRequestAds;
  }, [sdkState.failed, sdkState.canRequestAds]);

  useEffect(() => {
    temporarilyHiddenRef.current = temporarilyHidden;
  }, [temporarilyHidden]);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const triggerOfflineRecovery = useCallback(() => {
    if (
      !sdkFailedRef.current &&
      !temporarilyHiddenRef.current &&
      canRequestAdsRef.current
    ) {
      return;
    }
    clearRetryTimer();
    retryCountRef.current = 0;
    setTemporarilyHidden(false);
    setMountNonce((n) => n + 1);
    setRecoveryEpoch((e) => e + 1);
  }, [clearRetryTimer]);

  useEffect(() => {
    return () => {
      clearRetryTimer();
    };
  }, [clearRetryTimer]);

  // Recover collapsed/failed banners immediately when returning to the foreground
  useEffect(() => {
    if (!isNativeAdMobAvailable || !configuredUnitId) return;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        triggerOfflineRecovery();
      }
    });
    return () => sub.remove();
  }, [configuredUnitId, triggerOfflineRecovery]);

  // Recover collapsed/failed banners when starting a new deal (without thrashing a loaded ad)
  useEffect(() => {
    if (prevRetryTriggerRef.current === retryTrigger) return;
    prevRetryTriggerRef.current = retryTrigger;
    triggerOfflineRecovery();
  }, [retryTrigger, triggerOfflineRecovery]);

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
  }, [appId, configuredUnitId, recoveryEpoch]);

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
        key={`banner-${recoveryEpoch}-${mountNonce}`}
        unitId={unitId}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        requestOptions={{
          requestNonPersonalizedAdsOnly: !sdkState.personalized,
        }}
        onAdLoaded={() => {
          retryCountRef.current = 0;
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
          const attempt = retryCountRef.current;
          if (attempt < MAX_BANNER_RETRIES) {
            clearRetryTimer();
            retryTimerRef.current = setTimeout(() => {
              retryCountRef.current = attempt + 1;
              setMountNonce((n) => n + 1);
              setTemporarilyHidden(false);
            }, BANNER_RETRY_DELAY_MS * (attempt + 1));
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
