import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  ChampionBadgeId,
  evaluatePersonalRecords,
  FeedbackModal,
  flushPendingFeedback,
  flushPendingGamerBoyTelemetry,
  flushPendingHandleSync,
  flushPendingLeaderboardScores,
  formatDurationImprovement,
  formatLocalDate,
  formatRecordDuration,
  type GamerBoyTelemetryEvent,
  loadOrCreatePlayerIdentity,
  type PersonalRecordHit,
  PlayerIdentity,
  randomSeed,
  rerollPlayerHandle,
  resolveTheme,
  ReviewPromptModal,
  sendGamerBoyActiveUserPings,
  sendGamerBoyTelemetry,
  setOwnerDevice,
  setTelemetryAppVersion,
  submitLeaderboardScore,
  syncPlayerHandle,
  THEMES,
  trackFeatureEvent,
  trackReviewPrompt,
} from '@gamerboy/core';
import { version as APP_VERSION } from './package.json';
import {
  AchievementDef,
  evaluateAchievements,
} from './src/engine/achievements';
import { findNextUncompletedDailyDate } from './src/engine/dailyStats';
import { dealKlondike } from './src/engine/klondike';
import { generateWinningSeed, getDailyWinningSeed } from './src/engine/solver';
import { DealType, DrawMode, GameState } from './src/engine/types';
import { DailyScreen } from './src/screens/DailyScreen';
import { GameScreen } from './src/screens/GameScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { LeaderboardModal } from './src/screens/LeaderboardModal';
import { StatsModal, StatsModalTab } from './src/screens/StatsModal';
import { StyleModal } from './src/screens/StyleModal';
import {
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  loadActiveGame,
  loadSettings,
  loadStats,
  PlayerStats,
  saveActiveGame,
  saveSettings,
  saveStats,
  UserSettings,
} from './src/storage/persistence';
import {
  configureDailyReminderHandler,
  hasDailyReminderPermission,
  syncDailyReminder,
} from './src/utils/dailyReminder';
import {
  maybeRequestStoreReview,
  triggerImmediateStoreReview,
} from './src/utils/storeReview';
import { releaseCardSounds, warmCardSounds } from './src/utils/soundEffects';

type ActiveRoute = 'home' | 'game' | 'daily';
type PendingModal = 'feedback' | 'leaderboard' | 'style' | null;

const RESOLVED_APP_VERSION = APP_VERSION || '1.0.0';
setTelemetryAppVersion(RESOLVED_APP_VERSION);

// Lightweight global JS error counter (reports error name only — zero PII/stack traces)
const globalAny = globalThis as unknown as {
  ErrorUtils?: {
    getGlobalHandler?: () => ((err: unknown, isFatal?: boolean) => void) | undefined;
    setGlobalHandler?: (fn: (err: unknown, isFatal?: boolean) => void) => void;
  };
  __gbErrorHandlerInstalled?: boolean;
};
if (
  !__DEV__ &&
  !globalAny.__gbErrorHandlerInstalled &&
  globalAny.ErrorUtils?.setGlobalHandler
) {
  globalAny.__gbErrorHandlerInstalled = true;
  const prevHandler = globalAny.ErrorUtils.getGlobalHandler?.();
  globalAny.ErrorUtils.setGlobalHandler((err: unknown, isFatal?: boolean) => {
    try {
      const name =
        err && typeof err === 'object' && 'name' in err
          ? String((err as { name?: unknown }).name || 'error')
          : 'error';
      trackFeatureEvent(
        'gb-solitaire',
        'js_error',
        `${isFatal ? 'fatal' : 'nonfatal'}-${name}`.slice(0, 48),
        RESOLVED_APP_VERSION
      );
    } catch {
      // Never interfere with default handler
    }
    prevHandler?.(err, isFatal);
  });
}

export default function App() {
  const [hydrated, setHydrated] = useState(false);
  const [route, setRoute] = useState<ActiveRoute>('home');
  const [todayStr, setTodayStr] = useState(() => formatLocalDate());
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [stats, setStats] = useState<PlayerStats>(DEFAULT_STATS);
  const [activeGame, setActiveGame] = useState<GameState | null>(null);
  const [identity, setIdentity] = useState<PlayerIdentity | null>(null);
  const [statsModalVisible, setStatsModalVisible] = useState(false);
  const [statsModalTab, setStatsModalTab] = useState<StatsModalTab>('stats');
  const [styleModalVisible, setStyleModalVisible] = useState(false);
  const [leaderboardModalVisible, setLeaderboardModalVisible] = useState(false);
  const [feedbackModalVisible, setFeedbackModalVisible] = useState(false);
  const [reviewPromptVisible, setReviewPromptVisible] = useState(false);
  const [hasPendingModal, setHasPendingModal] = useState(false);
  const [newlyUnlockedBadges, setNewlyUnlockedBadges] = useState<AchievementDef[]>([]);
  const [lastWinRecords, setLastWinRecords] = useState<PersonalRecordHit[]>([]);
  const [lastWinRank, setLastWinRank] = useState<{
    dailyRank: number;
    dailyTotal: number;
  } | null>(null);

  const settingsRef = useRef<UserSettings>(DEFAULT_SETTINGS);
  const statsRef = useRef<PlayerStats>(DEFAULT_STATS);
  const identityRef = useRef<PlayerIdentity | null>(null);
  const activeGameRef = useRef<GameState | null>(null);
  const routeRef = useRef<ActiveRoute>('home');
  const hydrationSucceededRef = useRef(false);
  const statsEpochRef = useRef(0);
  const dealSeqRef = useRef(0);
  const reminderReqIdRef = useRef(0);
  const rerollInFlightRef = useRef(false);
  const liveSecondsGetterRef = useRef<(() => number) | null>(null);
  const pendingModalRef = useRef<PendingModal>(null);
  const modalFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reviewPromptTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const storeReviewCancelRef = useRef<(() => void) | null>(null);
  const victoryLeaderboardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    activeGameRef.current = activeGame;
  }, [activeGame]);

  useEffect(() => {
    routeRef.current = route;
  }, [route]);

  const clearModalFallbackTimer = useCallback(() => {
    if (modalFallbackTimerRef.current) {
      clearTimeout(modalFallbackTimerRef.current);
      modalFallbackTimerRef.current = null;
    }
  }, []);

  const cancelPendingModal = useCallback(() => {
    clearModalFallbackTimer();
    pendingModalRef.current = null;
    setHasPendingModal(false);
  }, [clearModalFallbackTimer]);

  const cancelReviewPromptTimer = useCallback(() => {
    if (reviewPromptTimerRef.current) {
      clearTimeout(reviewPromptTimerRef.current);
      reviewPromptTimerRef.current = null;
    }
    if (storeReviewCancelRef.current) {
      storeReviewCancelRef.current();
      storeReviewCancelRef.current = null;
    }
    if (victoryLeaderboardTimerRef.current) {
      clearTimeout(victoryLeaderboardTimerRef.current);
      victoryLeaderboardTimerRef.current = null;
    }
    cancelPendingModal();
  }, [cancelPendingModal]);

  const flushPendingModal = useCallback(() => {
    clearModalFallbackTimer();
    const next = pendingModalRef.current;
    pendingModalRef.current = null;
    setHasPendingModal(false);
    if (!next) return;
    if (next === 'feedback') {
      setFeedbackModalVisible(true);
    } else if (next === 'leaderboard') {
      trackFeatureEvent('gb-solitaire', 'leaderboard_open');
      setLeaderboardModalVisible(true);
    } else if (next === 'style') {
      trackFeatureEvent('gb-solitaire', 'style_open');
      setStyleModalVisible(true);
    }
  }, [clearModalFallbackTimer]);

  const schedulePendingModal = useCallback(
    (target: Exclude<PendingModal, null>) => {
      cancelReviewPromptTimer();
      pendingModalRef.current = target;
      setHasPendingModal(true);
      clearModalFallbackTimer();
      // iOS fires Modal.onDismiss cleanly; Android unmounts synchronously (60ms); Web animates ~250ms (350ms fallback)
      if (Platform.OS === 'android') {
        modalFallbackTimerRef.current = setTimeout(flushPendingModal, 60);
      } else if (Platform.OS === 'web') {
        modalFallbackTimerRef.current = setTimeout(flushPendingModal, 350);
      }
    },
    [cancelReviewPromptTimer, clearModalFallbackTimer, flushPendingModal]
  );

  useEffect(() => {
    return () => {
      cancelReviewPromptTimer();
      clearModalFallbackTimer();
    };
  }, [cancelReviewPromptTimer, clearModalFallbackTimer]);

  // Synchronous stats mutation helper (avoids React 19 state-updater side effects & stale refs)
  const commitStats = useCallback(
    (compute: (prev: PlayerStats) => PlayerStats | null) => {
      if (!hydrationSucceededRef.current) return;
      const next = compute(statsRef.current);
      if (!next) return;
      statsRef.current = next;
      setStats(next);
      if (hydrationSucceededRef.current) {
        void saveStats(next);
      }
    },
    []
  );

  const handleOpenFeedbackFromModal = useCallback(() => {
    schedulePendingModal('feedback');
    setStatsModalVisible(false);
    setLeaderboardModalVisible(false);
    setReviewPromptVisible(false);
  }, [schedulePendingModal]);

  const handleOpenStyleFromStats = useCallback(() => {
    schedulePendingModal('style');
    setStatsModalVisible(false);
  }, [schedulePendingModal]);

  const openStatsModal = useCallback(
    (tab: StatsModalTab) => {
      cancelReviewPromptTimer();
      setStatsModalTab(tab);
      setStatsModalVisible(true);
      trackFeatureEvent('gb-solitaire', 'stats_open', tab);
    },
    [cancelReviewPromptTimer]
  );

  const handleOpenLeaderboardFromStats = useCallback(() => {
    schedulePendingModal('leaderboard');
    setStatsModalVisible(false);
  }, [schedulePendingModal]);

  const mergeChampionBadges = useCallback(
    (incoming: ChampionBadgeId[], expectedEpoch?: number) => {
      if (!incoming || incoming.length === 0) return;
      if (expectedEpoch !== undefined && expectedEpoch !== statsEpochRef.current) {
        return;
      }
      commitStats((prev) => {
        const existing = prev.championBadges ?? [];
        const merged = Array.from(new Set([...existing, ...incoming]));
        if (merged.length === existing.length) return null;
        return { ...prev, championBadges: merged };
      });
    },
    [commitStats]
  );

  const handleRerollHandle = useCallback(async () => {
    if (rerollInFlightRef.current) return;
    rerollInFlightRef.current = true;
    try {
      const next = await rerollPlayerHandle(identityRef.current ?? undefined);
      identityRef.current = next;
      setIdentity(next);
      trackFeatureEvent('gb-solitaire', 'handle_reroll');
      await syncPlayerHandle(next.playerId, next.handle);
    } finally {
      rerollInFlightRef.current = false;
    }
  }, []);

  const markReviewPromptHandled = useCallback(() => {
    setReviewPromptVisible(false);
    commitStats((prev) => {
      if (prev.reviewPromptHandled) return null;
      return { ...prev, reviewPromptHandled: true };
    });
  }, [commitStats]);

  const syncOfflineQueues = useCallback(() => {
    if (!hydrationSucceededRef.current) return;
    const epochAtSync = statsEpochRef.current;
    void sendGamerBoyActiveUserPings('gb-solitaire');
    void flushPendingGamerBoyTelemetry();
    void flushPendingFeedback();
    void flushPendingHandleSync()
      .then(() =>
        flushPendingLeaderboardScores({
          latestHandle: identityRef.current?.handle,
        })
      )
      .then((res) => {
        if (res.badges.length > 0) {
          mergeChampionBadges(res.badges, epochAtSync);
        }
      });
  }, [mergeChampionBadges]);

  // Deep link handler, midnight date refresh, foreground offline sync & immediate background flush
  useEffect(() => {
    let active = true;

    const handleOwnerDeepLink = async (url: string | null | undefined) => {
      if (!url || !url.includes('://owner')) return;
      const enabled = !url.includes('off=1') && !url.includes('enabled=0');
      await setOwnerDevice(enabled);
      if (active) {
        Alert.alert(
          enabled ? 'Owner Device Enabled' : 'Owner Device Disabled',
          enabled
            ? 'This phone is now tagged as an Owner Device and excluded from public user counts.'
            : 'Owner Device flag removed.'
        );
      }
    };

    void (async () => {
      try {
        const initialUrl = await Linking.getInitialURL();
        if (initialUrl) {
          await handleOwnerDeepLink(initialUrl);
        }
      } catch {
        // Ignore linking errors
      }
    })();

    const linkSub = Linking.addEventListener('url', ({ url }) => {
      void handleOwnerDeepLink(url);
    });

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        const freshToday = formatLocalDate();
        setTodayStr((prev) => (prev === freshToday ? prev : freshToday));
        syncOfflineQueues();
      } else if (hydrationSucceededRef.current) {
        // Synchronously merge live timer seconds before iOS suspends JS timers
        const cur = activeGameRef.current;
        const liveSecs = liveSecondsGetterRef.current?.();
        const toSave =
          cur && !cur.isWon && typeof liveSecs === 'number'
            ? { ...cur, elapsedSeconds: Math.max(cur.elapsedSeconds, liveSecs) }
            : cur;
        if (toSave && toSave !== cur) {
          activeGameRef.current = toSave;
        }
        void saveActiveGame(toSave);
      }
    });

    return () => {
      active = false;
      linkSub.remove();
      appStateSub.remove();
    };
  }, [syncOfflineQueues]);

  // Hydrate persisted state on cold boot
  useEffect(() => {
    configureDailyReminderHandler();
    Promise.all([
      loadSettings(),
      loadStats(),
      loadActiveGame(),
      loadOrCreatePlayerIdentity(),
    ])
      .then(async ([loadedSettings, loadedStats, loadedGame, loadedIdentity]) => {
        // Reconcile Daily Reminder switch if user revoked OS notification permission
        let reconciledSettings = loadedSettings;
        if (loadedSettings.dailyReminderEnabled && Platform.OS !== 'web') {
          const permitted = await hasDailyReminderPermission();
          if (!permitted) {
            reconciledSettings = { ...loadedSettings, dailyReminderEnabled: false };
            void saveSettings(reconciledSettings);
          }
        }

        // Backfill achievements & skip Deal #1 tip for returning players
        const { unlockedIds } = evaluateAchievements(loadedStats);
        const autoMarkTip =
          !loadedStats.hasSeenGestureTip && loadedStats.gamesStarted > 1;
        const reconciledStats: PlayerStats =
          unlockedIds.length !== loadedStats.unlockedAchievements.length ||
          autoMarkTip
            ? {
                ...loadedStats,
                unlockedAchievements: unlockedIds,
                hasSeenGestureTip: loadedStats.hasSeenGestureTip || autoMarkTip,
              }
            : loadedStats;
        if (reconciledStats !== loadedStats) {
          void saveStats(reconciledStats);
        }

        warmCardSounds(reconciledSettings.soundEnabled ?? true);

        hydrationSucceededRef.current = true;
        settingsRef.current = reconciledSettings;
        statsRef.current = reconciledStats;
        identityRef.current = loadedIdentity;
        activeGameRef.current = loadedGame;
        setSettings(reconciledSettings);
        setStats(reconciledStats);
        setActiveGame(loadedGame);
        setIdentity(loadedIdentity);

        // Flush offline queues strictly AFTER hydration so refs & storage are populated
        syncOfflineQueues();
      })
      .catch(() => {
        // Hydration failed — do not overwrite existing storage
      })
      .finally(() => setHydrated(true));
  }, [syncOfflineQueues]);

  // Persist active game whenever it changes (debounced 250ms, gated on successful hydration)
  useEffect(() => {
    if (!hydrated || !hydrationSucceededRef.current) return;
    const t = setTimeout(() => {
      void saveActiveGame(activeGame);
    }, 250);
    return () => clearTimeout(t);
  }, [activeGame, hydrated]);

  const theme = useMemo(
    () =>
      resolveTheme(
        settings.themeId,
        settings.cardBackId,
        settings.fourColorDeck ?? false,
        settings.cardFaceId ?? 'classic'
      ),
    [
      settings.themeId,
      settings.cardBackId,
      settings.fourColorDeck,
      settings.cardFaceId,
    ]
  );

  const updateSettings = useCallback((partial: Partial<UserSettings>) => {
    const prev = settingsRef.current;
    const next = { ...prev, ...partial };
    settingsRef.current = next;

    const settingEvents: GamerBoyTelemetryEvent[] = [];
    if (partial.fourColorDeck !== undefined && partial.fourColorDeck !== prev.fourColorDeck) {
      settingEvents.push({ type: 'setting', app: 'gb-solitaire', key: 'four_color_deck', value: partial.fourColorDeck ? 'on' : 'off' });
    }
    if (partial.leftHanded !== undefined && partial.leftHanded !== prev.leftHanded) {
      settingEvents.push({ type: 'setting', app: 'gb-solitaire', key: 'left_handed', value: partial.leftHanded ? 'on' : 'off' });
    }
    if (partial.showTimerAndScore !== undefined && partial.showTimerAndScore !== prev.showTimerAndScore) {
      settingEvents.push({ type: 'setting', app: 'gb-solitaire', key: 'zen_mode', value: partial.showTimerAndScore ? 'off' : 'on' });
    }
    if (partial.victoryCascadeEnabled !== undefined && partial.victoryCascadeEnabled !== prev.victoryCascadeEnabled) {
      settingEvents.push({ type: 'setting', app: 'gb-solitaire', key: 'victory_cascade', value: partial.victoryCascadeEnabled ? 'on' : 'off' });
    }
    if (partial.dailyReminderEnabled !== undefined && partial.dailyReminderEnabled !== prev.dailyReminderEnabled) {
      settingEvents.push({ type: 'setting', app: 'gb-solitaire', key: 'daily_reminder', value: partial.dailyReminderEnabled ? 'on' : 'off' });
    }
    if (partial.hapticsEnabled !== undefined && partial.hapticsEnabled !== prev.hapticsEnabled) {
      settingEvents.push({ type: 'setting', app: 'gb-solitaire', key: 'haptics', value: partial.hapticsEnabled ? 'on' : 'off' });
    }
    if (partial.soundEnabled !== undefined && partial.soundEnabled !== prev.soundEnabled) {
      settingEvents.push({ type: 'setting', app: 'gb-solitaire', key: 'sound', value: partial.soundEnabled ? 'on' : 'off' });
      if (partial.soundEnabled) {
        warmCardSounds(true);
      } else {
        releaseCardSounds();
      }
    }
    if (partial.autoFoundationEnabled !== undefined && partial.autoFoundationEnabled !== prev.autoFoundationEnabled) {
      settingEvents.push({ type: 'setting', app: 'gb-solitaire', key: 'auto_stack', value: partial.autoFoundationEnabled ? 'on' : 'off' });
    }
    if (partial.prettyStackEnabled !== undefined && partial.prettyStackEnabled !== prev.prettyStackEnabled) {
      settingEvents.push({ type: 'setting', app: 'gb-solitaire', key: 'pretty_stack', value: partial.prettyStackEnabled ? 'on' : 'off' });
    }
    if (partial.themeId !== undefined && partial.themeId !== prev.themeId) {
      settingEvents.push({ type: 'setting', app: 'gb-solitaire', key: 'theme', value: partial.themeId });
    }
    if (partial.cardBackId !== undefined && partial.cardBackId !== prev.cardBackId) {
      settingEvents.push({ type: 'setting', app: 'gb-solitaire', key: 'card_back', value: partial.cardBackId });
    }
    if (partial.cardFaceId !== undefined && partial.cardFaceId !== prev.cardFaceId) {
      settingEvents.push({ type: 'setting', app: 'gb-solitaire', key: 'card_face', value: partial.cardFaceId });
    }
    if (partial.drawMode !== undefined && partial.drawMode !== prev.drawMode) {
      settingEvents.push({ type: 'setting', app: 'gb-solitaire', key: 'draw_mode', value: partial.drawMode === 3 ? 'draw3' : 'draw1' });
    }
    if (settingEvents.length > 0) {
      sendGamerBoyTelemetry(settingEvents);
    }

    void saveSettings(next);
    setSettings(next);
  }, []);

  const handleToggleDailyReminder = useCallback(
    (enabled: boolean) => {
      const reqId = ++reminderReqIdRef.current;
      void (async () => {
        const result = await syncDailyReminder(enabled);
        if (reqId !== reminderReqIdRef.current) return;
        if (enabled && result.permissionDenied) {
          Alert.alert(
            'Notifications Disabled',
            'Enable notifications for GB Solitaire in your device Settings to receive Daily Challenge reminders.'
          );
        }
        updateSettings({ dailyReminderEnabled: result.enabled });
      })();
    },
    [updateSettings]
  );

  const recordNewDealStarted = useCallback(
    (seedUsed?: number, resetStreak: boolean = false) => {
      commitStats((prev) => {
        const recentSeeds = seedUsed
          ? [...prev.recentSeeds.filter((s) => s !== seedUsed), seedUsed].slice(-20)
          : prev.recentSeeds;
        return {
          ...prev,
          gamesStarted: prev.gamesStarted + 1,
          currentStreak: resetStreak ? 0 : prev.currentStreak,
          recentSeeds,
        };
      });
    },
    [commitStats]
  );

  const startDeal = useCallback(
    (
      dealType: DealType,
      customSeed?: number,
      dailyDate?: string,
      drawModeOverride?: DrawMode
    ): GameState => {
      cancelReviewPromptTimer();
      const prevGame = activeGameRef.current;
      const abandonedActiveGame = Boolean(
        prevGame && !prevGame.isWon && prevGame.moves > 0
      );
      const drawMode = drawModeOverride ?? settingsRef.current.drawMode;
      let seed = customSeed;
      if (seed === undefined) {
        if (dealType === 'daily' && dailyDate) {
          seed = getDailyWinningSeed(dailyDate, drawMode);
        } else if (dealType === 'winning') {
          seed = generateWinningSeed(drawMode, statsRef.current.recentSeeds);
        } else {
          seed = randomSeed();
        }
      }

      const freshGame = dealKlondike({
        seed,
        drawMode,
        dealType,
        dailyDate,
      });

      dealSeqRef.current += 1;
      setNewlyUnlockedBadges([]);
      setLastWinRecords([]);
      setLastWinRank(null);
      activeGameRef.current = freshGame;
      setActiveGame(freshGame);
      recordNewDealStarted(seed, abandonedActiveGame);

      const loopEvents: GamerBoyTelemetryEvent[] = [];
      if (abandonedActiveGame && prevGame) {
        loopEvents.push({
          type: 'game_loop',
          app: 'gb-solitaire',
          event: 'abandoned',
          drawMode: prevGame.drawMode === 3 ? 'draw3' : 'draw1',
          dealType: prevGame.dealType,
        });
      }
      loopEvents.push({
        type: 'game_loop',
        app: 'gb-solitaire',
        event: 'started',
        drawMode: drawMode === 3 ? 'draw3' : 'draw1',
        dealType:
          customSeed !== undefined && dealType === 'standard'
            ? 'custom_seed'
            : dealType,
      });
      sendGamerBoyTelemetry(loopEvents);

      setRoute('game');
      return freshGame;
    },
    [cancelReviewPromptTimer, recordNewDealStarted]
  );

  const handleUpdateGame = useCallback(
    (updater: (prev: GameState) => GameState) => {
      const prev = activeGameRef.current;
      if (!prev) return;
      const next = updater(prev);
      activeGameRef.current = next;
      setActiveGame(next);
    },
    []
  );

  const handleGameWon = useCallback(
    (finalGame: GameState) => {
      // Immediately clear persisted active game so force-closing cannot double-count this win
      if (hydrationSucceededRef.current) {
        void saveActiveGame(null);
      }

      const epochAtWin = statsEpochRef.current;
      const dealSeqAtWin = dealSeqRef.current;
      const prev = statsRef.current;
      const winDate = formatLocalDate();

      const nextGamesWon = prev.gamesWon + 1;
      const newStreak = prev.currentStreak + 1;

      const recordsBroken = evaluatePersonalRecords([
        {
          key: 'score',
          label: 'High Score',
          shortLabel: 'NEW BEST',
          icon: '★',
          direction: 'higher',
          previousBest: prev.highScore > 0 ? prev.highScore : null,
          currentValue: finalGame.score,
          minValid: 1,
          formatValue: (n) => String(n),
          formatDelta: (d) => `+${d} pts`,
        },
        {
          key: 'time',
          label: 'Fastest Time',
          shortLabel: 'FASTEST',
          icon: '⚡',
          direction: 'lower',
          previousBest: prev.bestTimeSeconds,
          currentValue: finalGame.elapsedSeconds,
          minValid: 0,
          formatValue: formatRecordDuration,
          formatDelta: formatDurationImprovement,
        },
        {
          key: 'moves',
          label: 'Fewest Moves',
          shortLabel: 'FEWEST',
          icon: '🎯',
          direction: 'lower',
          previousBest: prev.fewestMoves,
          currentValue: finalGame.moves,
          minValid: 1,
          formatValue: (n) => `${n} moves`,
          formatDelta: (d) => `${d} fewer`,
        },
        {
          key: 'streak',
          label: 'Best Streak',
          shortLabel: 'RECORD',
          icon: '🔥',
          direction: 'higher',
          previousBest: prev.bestStreak,
          currentValue: newStreak,
          minValid: 2,
          formatValue: (n) => `${n} in a row`,
          formatDelta: () => `${newStreak} in a row`,
        },
      ]);
      setLastWinRecords(recordsBroken);

      const brokenSet = new Set(recordsBroken.map((r) => r.key));
      const completedDailyDates =
        finalGame.dealType === 'daily' &&
        finalGame.dailyDate &&
        !prev.completedDailyDates.includes(finalGame.dailyDate)
          ? [...prev.completedDailyDates, finalGame.dailyDate].sort()
          : prev.completedDailyDates;

      const recentWinEntry = {
        date: winDate,
        score: finalGame.score,
        timeSeconds: finalGame.elapsedSeconds,
        moves: finalGame.moves,
        drawMode: finalGame.drawMode,
        dealType: finalGame.dealType,
        seed: finalGame.seed,
        recordsBroken: recordsBroken.map((r) => r.key),
      };

      const candidate: PlayerStats = {
        ...prev,
        gamesStarted: Math.max(prev.gamesStarted, nextGamesWon),
        gamesWon: nextGamesWon,
        draw3Wins:
          (prev.draw3Wins ?? 0) + (finalGame.drawMode === 3 ? 1 : 0),
        currentStreak: newStreak,
        bestStreak: Math.max(prev.bestStreak, newStreak),
        highScore: Math.max(prev.highScore, finalGame.score),
        bestTimeSeconds:
          prev.bestTimeSeconds === null
            ? finalGame.elapsedSeconds
            : Math.min(prev.bestTimeSeconds, finalGame.elapsedSeconds),
        fewestMoves:
          finalGame.moves >= 1
            ? prev.fewestMoves === null
              ? finalGame.moves
              : Math.min(prev.fewestMoves, finalGame.moves)
            : prev.fewestMoves,
        highScoreDate: brokenSet.has('score') ? winDate : (prev.highScoreDate ?? null),
        bestTimeDate: brokenSet.has('time') ? winDate : (prev.bestTimeDate ?? null),
        fewestMovesDate: brokenSet.has('moves') ? winDate : (prev.fewestMovesDate ?? null),
        bestStreakDate: brokenSet.has('streak') ? winDate : (prev.bestStreakDate ?? null),
        trackedWinsCount: (prev.trackedWinsCount ?? 0) + 1,
        totalWinScore: (prev.totalWinScore ?? 0) + Math.max(0, finalGame.score),
        totalWinSeconds: (prev.totalWinSeconds ?? 0) + Math.max(0, finalGame.elapsedSeconds),
        totalWinMoves: (prev.totalWinMoves ?? 0) + Math.max(0, finalGame.moves),
        recentWins: [recentWinEntry, ...(prev.recentWins ?? [])].slice(0, 8),
        completedDailyDates,
      };

      const { unlockedIds, newlyUnlocked } = evaluateAchievements(
        candidate,
        finalGame
      );
      if (newlyUnlocked.length > 0) {
        setNewlyUnlockedBadges(newlyUnlocked);
      }

      const next: PlayerStats = {
        ...candidate,
        unlockedAchievements: unlockedIds,
      };
      statsRef.current = next;
      setStats(next);
      if (hydrationSucceededRef.current) {
        void saveStats(next);
      }

      const winEvents: GamerBoyTelemetryEvent[] = [
        {
          type: 'game_loop',
          app: 'gb-solitaire',
          event: 'won',
          drawMode: finalGame.drawMode === 3 ? 'draw3' : 'draw1',
          dealType: finalGame.dealType,
        },
        ...recordsBroken.map(
          (rec): GamerBoyTelemetryEvent => ({
            type: 'feature_event',
            app: 'gb-solitaire',
            event: 'personal_best',
            detail: rec.key,
          })
        ),
        ...newlyUnlocked.map(
          (badge): GamerBoyTelemetryEvent => ({
            type: 'achievement',
            app: 'gb-solitaire',
            achievementId: badge.id,
          })
        ),
      ];
      sendGamerBoyTelemetry(winEvents);

      const activeIdentity = identityRef.current;
      if (activeIdentity && finalGame.score > 0) {
        // Omit client dayKey so server always files under current UTC day bucket
        void submitLeaderboardScore({
          game: 'solitaire',
          playerId: activeIdentity.playerId,
          handle: activeIdentity.handle,
          score: finalGame.score,
          timeSeconds: Math.max(8, finalGame.elapsedSeconds),
          moves: Math.max(52, finalGame.moves),
          currentStreak: next.currentStreak,
          bestStreak: next.bestStreak,
          gamesStarted: next.gamesStarted,
          gamesWon: next.gamesWon,
        }).then((res) => {
          if (res?.badges?.length) {
            mergeChampionBadges(res.badges, epochAtWin);
          }
          if (
            res?.dailyRank &&
            res?.dailyTotal &&
            epochAtWin === statsEpochRef.current &&
            dealSeqAtWin === dealSeqRef.current &&
            activeGameRef.current?.isWon
          ) {
            setLastWinRank({
              dailyRank: res.dailyRank,
              dailyTotal: res.dailyTotal,
            });
          }
        });
      }
    },
    [mergeChampionBadges]
  );

  const handleResetStats = useCallback(() => {
    statsEpochRef.current += 1;
    dealSeqRef.current += 1;
    setNewlyUnlockedBadges([]);
    setLastWinRecords([]);
    setLastWinRank(null);
    const prev = statsRef.current;
    const hasInProgressDeal = Boolean(
      activeGameRef.current && !activeGameRef.current.isWon
    );
    const freshStats: PlayerStats = {
      ...DEFAULT_STATS,
      gamesStarted: hasInProgressDeal ? 1 : 0,
      recentSeeds: prev.recentSeeds,
      reviewPromptHandled: prev.reviewPromptHandled,
      hasSeenGestureTip: prev.hasSeenGestureTip,
    };
    statsRef.current = freshStats;
    setStats(freshStats);
    void saveStats(freshStats);
  }, []);

  const handleDismissGestureTip = useCallback(() => {
    commitStats((prev) => {
      if (prev.hasSeenGestureTip) return null;
      return { ...prev, hasSeenGestureTip: true };
    });
  }, [commitStats]);

  const handleOpenLeaderboardFromVictory = useCallback(() => {
    cancelReviewPromptTimer();
    activeGameRef.current = null;
    setActiveGame(null);
    setLastWinRecords([]);
    setNewlyUnlockedBadges([]);
    setLastWinRank(null);
    if (hydrationSucceededRef.current) {
      void saveActiveGame(null);
    }
    setRoute('home');
    // Track timer and verify route & modal state so fast navigation never collides on iOS
    victoryLeaderboardTimerRef.current = setTimeout(() => {
      victoryLeaderboardTimerRef.current = null;
      if (routeRef.current !== 'home') return;
      trackFeatureEvent('gb-solitaire', 'leaderboard_open');
      setLeaderboardModalVisible(true);
    }, 360);
  }, [cancelReviewPromptTimer]);

  const nextMissedDailyDate = useMemo(
    () =>
      findNextUncompletedDailyDate(
        stats.completedDailyDates,
        todayStr,
        activeGame?.dailyDate
      ),
    [stats.completedDailyDates, todayStr, activeGame?.dailyDate]
  );

  if (!hydrated) {
    return (
      <View
        style={[
          styles.loadingScreen,
          { backgroundColor: THEMES.emerald.tableGradient[1] },
        ]}
      >
        <ActivityIndicator size="large" color={THEMES.emerald.accent} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />

      {route === 'home' && (
        <HomeScreen
          theme={theme}
          settings={settings}
          stats={stats}
          todayStr={todayStr}
          playerHandle={identity?.handle}
          savedGame={activeGame && !activeGame.isWon ? activeGame : null}
          onResumeGame={() => {
            cancelReviewPromptTimer();
            setRoute('game');
          }}
          onStartWinningDeal={() => startDeal('winning')}
          onStartStandardDeal={() => startDeal('standard')}
          onOpenDailyChallenge={() => {
            cancelReviewPromptTimer();
            trackFeatureEvent('gb-solitaire', 'daily_open');
            setRoute('daily');
          }}
          onOpenLeaderboard={() => {
            cancelReviewPromptTimer();
            trackFeatureEvent('gb-solitaire', 'leaderboard_open');
            setLeaderboardModalVisible(true);
          }}
          onOpenStyle={() => {
            cancelReviewPromptTimer();
            trackFeatureEvent('gb-solitaire', 'style_open');
            setStyleModalVisible(true);
          }}
          onOpenStats={() => openStatsModal('stats')}
          onOpenSettings={() => openStatsModal('settings')}
          onOpenFeedback={() => {
            cancelReviewPromptTimer();
            setFeedbackModalVisible(true);
          }}
          onChangeDrawMode={(drawMode: DrawMode) => updateSettings({ drawMode })}
        />
      )}

      {route === 'daily' && (
        <DailyScreen
          theme={theme}
          drawMode={settings.drawMode}
          stats={stats}
          todayStr={todayStr}
          onBack={() => setRoute('home')}
          onPlayDailyDate={(dateStr: string) =>
            startDeal('daily', undefined, dateStr)
          }
        />
      )}

      {route === 'game' && activeGame && (
        <GameScreen
          game={activeGame}
          theme={theme}
          hapticsEnabled={settings.hapticsEnabled}
          soundEnabled={settings.soundEnabled ?? true}
          autoFoundationEnabled={settings.autoFoundationEnabled ?? true}
          prettyStackEnabled={settings.prettyStackEnabled ?? false}
          victoryCascadeEnabled={settings.victoryCascadeEnabled ?? true}
          showTimerAndScore={settings.showTimerAndScore ?? true}
          leftHanded={settings.leftHanded ?? false}
          personalRecords={lastWinRecords}
          allTimeBests={{
            highScore: stats.highScore,
            bestTimeSeconds: stats.bestTimeSeconds,
            fewestMoves: stats.fewestMoves,
          }}
          newlyUnlockedBadges={newlyUnlockedBadges}
          lastWinRank={lastWinRank}
          nextMissedDailyDate={nextMissedDailyDate}
          showGestureTip={!stats.hasSeenGestureTip}
          isPaused={
            statsModalVisible ||
            styleModalVisible ||
            leaderboardModalVisible ||
            feedbackModalVisible ||
            reviewPromptVisible ||
            hasPendingModal
          }
          onUpdateGame={handleUpdateGame}
          onGameWon={handleGameWon}
          onNewWinningDeal={() => startDeal('winning')}
          onNewStandardDeal={() => startDeal('standard')}
          onPlayCustomSeed={(seed: number) => startDeal('standard', seed)}
          onPlayDailyDate={(dateStr: string) =>
            startDeal('daily', undefined, dateStr)
          }
          onReplayCurrentSeed={() =>
            startDeal(
              activeGame.dealType,
              activeGame.seed,
              activeGame.dailyDate,
              activeGame.drawMode
            )
          }
          onBackToMenu={() => {
            const justWon = Boolean(activeGame.isWon);
            if (justWon) {
              activeGameRef.current = null;
              setActiveGame(null);
              setLastWinRecords([]);
              setNewlyUnlockedBadges([]);
              setLastWinRank(null);
              if (hydrationSucceededRef.current) {
                void saveActiveGame(null);
              }
            }
            setRoute('home');
            const currentStats = statsRef.current;
            if (justWon && currentStats.gamesWon >= 3 && !currentStats.reviewPromptHandled) {
              cancelReviewPromptTimer();
              reviewPromptTimerRef.current = setTimeout(() => {
                reviewPromptTimerRef.current = null;
                if (routeRef.current === 'home') {
                  setReviewPromptVisible(true);
                  trackReviewPrompt('gb-solitaire', 'shown');
                }
              }, 350);
            } else if (justWon) {
              storeReviewCancelRef.current?.();
              storeReviewCancelRef.current = maybeRequestStoreReview(
                currentStats.gamesWon
              );
            }
          }}
          onOpenStyle={() => {
            trackFeatureEvent('gb-solitaire', 'style_open');
            setStyleModalVisible(true);
          }}
          onOpenStats={() => openStatsModal('stats')}
          onOpenSettings={() => openStatsModal('settings')}
          onOpenLeaderboardFromVictory={handleOpenLeaderboardFromVictory}
          onDismissGestureTip={handleDismissGestureTip}
          liveSecondsGetterRef={liveSecondsGetterRef}
        />
      )}

      <StyleModal
        visible={styleModalVisible}
        theme={theme}
        settings={settings}
        onClose={() => setStyleModalVisible(false)}
        onUpdateSettings={updateSettings}
      />

      <StatsModal
        visible={statsModalVisible}
        activeTab={statsModalTab}
        onChangeTab={setStatsModalTab}
        theme={theme}
        settings={settings}
        stats={stats}
        todayStr={todayStr}
        identity={identity}
        appVersion={RESOLVED_APP_VERSION}
        onClose={() => {
          cancelPendingModal();
          setStatsModalVisible(false);
        }}
        onDismiss={flushPendingModal}
        onOpenStyle={handleOpenStyleFromStats}
        onOpenLeaderboard={handleOpenLeaderboardFromStats}
        onRerollHandle={() => void handleRerollHandle()}
        onOpenFeedback={handleOpenFeedbackFromModal}
        onToggleDailyReminder={handleToggleDailyReminder}
        onUpdateSettings={updateSettings}
        onResetStats={handleResetStats}
      />

      <LeaderboardModal
        visible={leaderboardModalVisible}
        theme={theme}
        identity={identity}
        earnedBadges={stats.championBadges ?? []}
        onClose={() => setLeaderboardModalVisible(false)}
        onRerollHandle={handleRerollHandle}
        onBadgesSynced={mergeChampionBadges}
      />

      <ReviewPromptModal
        visible={reviewPromptVisible}
        theme={theme}
        appName="GB Solitaire"
        emoji="♠️"
        subtitle={`You've won ${stats.gamesWon} deals! A quick rating helps other players discover GB Solitaire — or tell Matt what to build next.`}
        onRateApp={() => {
          trackReviewPrompt('gb-solitaire', 'tapped_rate');
          markReviewPromptHandled();
          void triggerImmediateStoreReview();
        }}
        onSendFeedback={() => {
          trackReviewPrompt('gb-solitaire', 'tapped_feedback');
          markReviewPromptHandled();
          handleOpenFeedbackFromModal();
        }}
        onDismiss={() => {
          trackReviewPrompt('gb-solitaire', 'dismissed');
          markReviewPromptHandled();
        }}
        onModalDismiss={flushPendingModal}
      />

      <FeedbackModal
        visible={feedbackModalVisible}
        theme={theme}
        appName="GB Solitaire"
        appVersion={RESOLVED_APP_VERSION}
        extraContext={`Wins: ${stats.gamesWon} • Draw ${settings.drawMode}${activeGame ? ` • Seed #${activeGame.seed}` : ''}`}
        onClose={() => setFeedbackModalVisible(false)}
      />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
