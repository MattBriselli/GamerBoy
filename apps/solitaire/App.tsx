import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Linking, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  ChampionBadgeId,
  FeedbackModal,
  type GamerBoyTelemetryEvent,
  isOwnerDevice,
  loadOrCreatePlayerIdentity,
  PlayerIdentity,
  randomSeed,
  rerollPlayerHandle,
  resolveTheme,
  sendGamerBoyActiveUserPings,
  sendGamerBoyTelemetry,
  setOwnerDevice,
  submitLeaderboardScore,
  syncPlayerHandle,
  THEMES,
  ThemeId,
  trackReviewPrompt,
} from '@gamerboy/core';
import {
  AchievementDef,
  evaluateAchievements,
} from './src/engine/achievements';
import { dealKlondike } from './src/engine/klondike';
import { generateWinningSeed, getDailyWinningSeed } from './src/engine/solver';
import { DealType, DrawMode, GameState } from './src/engine/types';
import { DailyScreen } from './src/screens/DailyScreen';
import { GameScreen } from './src/screens/GameScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { LeaderboardModal } from './src/screens/LeaderboardModal';
import { StatsModal } from './src/screens/StatsModal';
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
import { ReviewPromptModal } from './src/components/ReviewPromptModal';
import {
  configureDailyReminderHandler,
  syncDailyReminder,
} from './src/utils/dailyReminder';
import {
  maybeRequestStoreReview,
  triggerImmediateStoreReview,
} from './src/utils/storeReview';

type ActiveRoute = 'home' | 'game' | 'daily';

export default function App() {
  const [hydrated, setHydrated] = useState(false);
  const [route, setRoute] = useState<ActiveRoute>('home');
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [stats, setStats] = useState<PlayerStats>(DEFAULT_STATS);
  const [activeGame, setActiveGame] = useState<GameState | null>(null);
  const [identity, setIdentity] = useState<PlayerIdentity | null>(null);
  const [statsModalVisible, setStatsModalVisible] = useState(false);
  const [leaderboardModalVisible, setLeaderboardModalVisible] = useState(false);
  const [feedbackModalVisible, setFeedbackModalVisible] = useState(false);
  const [reviewPromptVisible, setReviewPromptVisible] = useState(false);
  const [ownerDevice, setOwnerDeviceState] = useState(false);
  const [newlyUnlockedBadges, setNewlyUnlockedBadges] = useState<AchievementDef[]>([]);
  const settingsRef = useRef<UserSettings>(DEFAULT_SETTINGS);
  const statsRef = useRef<PlayerStats>(DEFAULT_STATS);
  const identityRef = useRef<PlayerIdentity | null>(null);

  const handleOpenFeedback = useCallback(() => {
    setStatsModalVisible(false);
    setLeaderboardModalVisible(false);
    setReviewPromptVisible(false);
    // Slight delay when transitioning from another modal so iOS doesn't drop presentation
    setTimeout(() => setFeedbackModalVisible(true), 180);
  }, []);

  const handleOpenLeaderboardFromStats = useCallback(() => {
    setStatsModalVisible(false);
    setTimeout(() => setLeaderboardModalVisible(true), 180);
  }, []);

  const mergeChampionBadges = useCallback((incoming: ChampionBadgeId[]) => {
    if (!incoming || incoming.length === 0) return;
    setStats((prev) => {
      const existing = prev.championBadges ?? [];
      const merged = Array.from(new Set([...existing, ...incoming]));
      if (merged.length === existing.length) return prev;
      const next: PlayerStats = { ...prev, championBadges: merged };
      statsRef.current = next;
      saveStats(next);
      return next;
    });
  }, []);

  const handleRerollHandle = useCallback(async () => {
    const next = await rerollPlayerHandle(identityRef.current ?? undefined);
    identityRef.current = next;
    setIdentity(next);
    void syncPlayerHandle(next.playerId, next.handle);
  }, []);

  const markReviewPromptHandled = useCallback(() => {
    setReviewPromptVisible(false);
    setStats((prev) => {
      if (prev.reviewPromptHandled) return prev;
      const next: PlayerStats = { ...prev, reviewPromptHandled: true };
      statsRef.current = next;
      saveStats(next);
      return next;
    });
  }, []);

  const handleToggleOwnerDevice = useCallback((enabled: boolean) => {
    setOwnerDeviceState(enabled);
    void setOwnerDevice(enabled);
  }, []);

  // Zero-ID active user pings (startup + foreground) & gamerboy://owner deep link
  useEffect(() => {
    let active = true;

    const handleOwnerDeepLink = async (url: string | null | undefined) => {
      if (!url || !url.includes('://owner')) return;
      const enabled = !url.includes('off=1') && !url.includes('enabled=0');
      await setOwnerDevice(enabled);
      if (active) {
        setOwnerDeviceState(enabled);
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
      const owner = await isOwnerDevice();
      if (active) setOwnerDeviceState(owner);
      void sendGamerBoyActiveUserPings('gb-solitaire');
    })();

    const linkSub = Linking.addEventListener('url', ({ url }) => {
      void handleOwnerDeepLink(url);
    });

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void sendGamerBoyActiveUserPings('gb-solitaire');
      }
    });

    return () => {
      active = false;
      linkSub.remove();
      appStateSub.remove();
    };
  }, []);

  // Hydrate persisted state on cold boot
  useEffect(() => {
    configureDailyReminderHandler();
    Promise.all([
      loadSettings(),
      loadStats(),
      loadActiveGame(),
      loadOrCreatePlayerIdentity(),
    ])
      .then(([loadedSettings, loadedStats, loadedGame, loadedIdentity]) => {
        // Backfill achievements for returning players with existing stats
        const { unlockedIds } = evaluateAchievements(loadedStats);
        const reconciledStats: PlayerStats =
          unlockedIds.length !== loadedStats.unlockedAchievements.length
            ? { ...loadedStats, unlockedAchievements: unlockedIds }
            : loadedStats;
        if (reconciledStats !== loadedStats) {
          saveStats(reconciledStats);
        }
        settingsRef.current = loadedSettings;
        statsRef.current = reconciledStats;
        identityRef.current = loadedIdentity;
        setSettings(loadedSettings);
        setStats(reconciledStats);
        setActiveGame(loadedGame);
        setIdentity(loadedIdentity);
      })
      .finally(() => setHydrated(true));
  }, []);

  // Persist active game whenever it changes (debounced 250ms)
  useEffect(() => {
    if (!hydrated) return;
    const t = setTimeout(() => {
      saveActiveGame(activeGame);
    }, 250);
    return () => clearTimeout(t);
  }, [activeGame, hydrated]);

  const theme = useMemo(
    () =>
      resolveTheme(
        settings.themeId,
        settings.cardBackId,
        settings.fourColorDeck ?? false
      ),
    [settings.themeId, settings.cardBackId, settings.fourColorDeck]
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
    if (partial.themeId !== undefined && partial.themeId !== prev.themeId) {
      settingEvents.push({ type: 'setting', app: 'gb-solitaire', key: 'theme', value: partial.themeId });
    }
    if (partial.cardBackId !== undefined && partial.cardBackId !== prev.cardBackId) {
      settingEvents.push({ type: 'setting', app: 'gb-solitaire', key: 'card_back', value: partial.cardBackId });
    }
    if (partial.drawMode !== undefined && partial.drawMode !== prev.drawMode) {
      settingEvents.push({ type: 'setting', app: 'gb-solitaire', key: 'draw_mode', value: partial.drawMode === 3 ? 'draw3' : 'draw1' });
    }
    if (settingEvents.length > 0) {
      sendGamerBoyTelemetry(settingEvents);
    }

    saveSettings(next);
    setSettings(next);
  }, []);

  const handleToggleDailyReminder = useCallback(
    (enabled: boolean) => {
      void (async () => {
        const result = await syncDailyReminder(enabled);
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
      setStats((prev) => {
        const recentSeeds = seedUsed
          ? [...prev.recentSeeds.filter((s) => s !== seedUsed), seedUsed].slice(-20)
          : prev.recentSeeds;
        const next: PlayerStats = {
          ...prev,
          gamesStarted: prev.gamesStarted + 1,
          currentStreak: resetStreak ? 0 : prev.currentStreak,
          recentSeeds,
        };
        statsRef.current = next;
        saveStats(next);
        return next;
      });
    },
    []
  );

  const startDeal = useCallback(
    (dealType: DealType, customSeed?: number, dailyDate?: string): GameState => {
      const abandonedActiveGame = Boolean(
        activeGame && !activeGame.isWon && activeGame.moves > 0
      );
      const drawMode = settings.drawMode;
      let seed = customSeed;
      if (seed === undefined) {
        if (dealType === 'daily' && dailyDate) {
          seed = getDailyWinningSeed(dailyDate, drawMode);
        } else if (dealType === 'winning') {
          seed = generateWinningSeed(drawMode, stats.recentSeeds);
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

      setNewlyUnlockedBadges([]);
      setActiveGame(freshGame);
      recordNewDealStarted(seed, abandonedActiveGame);

      const loopEvents: GamerBoyTelemetryEvent[] = [];
      if (abandonedActiveGame && activeGame) {
        loopEvents.push({
          type: 'game_loop',
          app: 'gb-solitaire',
          event: 'abandoned',
          drawMode: activeGame.drawMode === 3 ? 'draw3' : 'draw1',
          dealType: activeGame.dealType,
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
    [activeGame, settings.drawMode, stats.recentSeeds, recordNewDealStarted]
  );

  const handleUpdateGame = useCallback(
    (updater: (prev: GameState) => GameState) => {
      setActiveGame((prev) => (prev ? updater(prev) : null));
    },
    []
  );

  const handleGameWon = useCallback((finalGame: GameState) => {
    const prev = statsRef.current;
    const newStreak = prev.currentStreak + 1;
    const completedDailyDates =
      finalGame.dealType === 'daily' &&
      finalGame.dailyDate &&
      !prev.completedDailyDates.includes(finalGame.dailyDate)
        ? [...prev.completedDailyDates, finalGame.dailyDate].sort()
        : prev.completedDailyDates;

    const candidate: PlayerStats = {
      ...prev,
      gamesWon: prev.gamesWon + 1,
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
        prev.fewestMoves === null
          ? finalGame.moves
          : Math.min(prev.fewestMoves, finalGame.moves),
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
    saveStats(next);
    maybeRequestStoreReview(next.gamesWon);

    const winEvents: GamerBoyTelemetryEvent[] = [
      {
        type: 'game_loop',
        app: 'gb-solitaire',
        event: 'won',
        drawMode: finalGame.drawMode === 3 ? 'draw3' : 'draw1',
        dealType: finalGame.dealType,
      },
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
        dayKey: finalGame.dailyDate,
      }).then((res) => {
        if (res?.badges?.length) {
          mergeChampionBadges(res.badges);
        }
      });
    }
  }, [mergeChampionBadges]);

  const handleResetStats = useCallback(() => {
    setNewlyUnlockedBadges([]);
    statsRef.current = DEFAULT_STATS;
    setStats(DEFAULT_STATS);
    saveStats(DEFAULT_STATS);
  }, []);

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
          playerHandle={identity?.handle}
          savedGame={activeGame && !activeGame.isWon ? activeGame : null}
          onResumeGame={() => setRoute('game')}
          onStartWinningDeal={() => startDeal('winning')}
          onStartStandardDeal={() => startDeal('standard')}
          onOpenDailyChallenge={() => setRoute('daily')}
          onOpenLeaderboard={() => setLeaderboardModalVisible(true)}
          onOpenStats={() => setStatsModalVisible(true)}
          onOpenFeedback={() => setFeedbackModalVisible(true)}
          onChangeDrawMode={(drawMode: DrawMode) => updateSettings({ drawMode })}
          onChangeTheme={(themeId: ThemeId) => updateSettings({ themeId })}
        />
      )}

      {route === 'daily' && (
        <DailyScreen
          theme={theme}
          drawMode={settings.drawMode}
          stats={stats}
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
          victoryCascadeEnabled={settings.victoryCascadeEnabled ?? true}
          showTimerAndScore={settings.showTimerAndScore ?? true}
          leftHanded={settings.leftHanded ?? false}
          highScore={stats.highScore}
          newlyUnlockedBadges={newlyUnlockedBadges}
          isPaused={
            statsModalVisible ||
            leaderboardModalVisible ||
            feedbackModalVisible
          }
          onUpdateGame={handleUpdateGame}
          onGameWon={handleGameWon}
          onNewWinningDeal={() => startDeal('winning')}
          onNewStandardDeal={() => startDeal('standard')}
          onPlayCustomSeed={(seed: number) => startDeal('standard', seed)}
          onReplayCurrentSeed={() =>
            startDeal(activeGame.dealType, activeGame.seed, activeGame.dailyDate)
          }
          onBackToMenu={() => {
            const justWon = Boolean(activeGame.isWon);
            if (justWon) {
              setActiveGame(null);
            }
            setRoute('home');
            if (justWon && stats.gamesWon >= 3 && !stats.reviewPromptHandled) {
              setTimeout(() => {
                setReviewPromptVisible(true);
                trackReviewPrompt('gb-solitaire', 'shown');
              }, 350);
            }
          }}
          onOpenStats={() => setStatsModalVisible(true)}
        />
      )}

      <StatsModal
        visible={statsModalVisible}
        theme={theme}
        settings={settings}
        stats={stats}
        identity={identity}
        onClose={() => setStatsModalVisible(false)}
        onOpenLeaderboard={handleOpenLeaderboardFromStats}
        onRerollHandle={() => void handleRerollHandle()}
        onOpenFeedback={handleOpenFeedback}
        onToggleDailyReminder={handleToggleDailyReminder}
        onUpdateSettings={updateSettings}
        onResetStats={handleResetStats}
        isOwnerDevice={ownerDevice}
        onToggleOwnerDevice={handleToggleOwnerDevice}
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
        gamesWon={stats.gamesWon}
        onRateApp={() => {
          trackReviewPrompt('gb-solitaire', 'tapped_rate');
          markReviewPromptHandled();
          void triggerImmediateStoreReview();
        }}
        onSendFeedback={() => {
          trackReviewPrompt('gb-solitaire', 'tapped_feedback');
          markReviewPromptHandled();
          handleOpenFeedback();
        }}
        onDismiss={() => {
          trackReviewPrompt('gb-solitaire', 'dismissed');
          markReviewPromptHandled();
        }}
      />

      <FeedbackModal
        visible={feedbackModalVisible}
        theme={theme}
        appName="GB Solitaire"
        appVersion="1.0.0"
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
