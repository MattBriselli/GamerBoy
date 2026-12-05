import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FeedbackModal, randomSeed, resolveTheme, THEMES, ThemeId } from '@gamerboy/core';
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
  const [statsModalVisible, setStatsModalVisible] = useState(false);
  const [feedbackModalVisible, setFeedbackModalVisible] = useState(false);
  const [reviewPromptVisible, setReviewPromptVisible] = useState(false);
  const [newlyUnlockedBadges, setNewlyUnlockedBadges] = useState<AchievementDef[]>([]);

  const handleOpenFeedback = useCallback(() => {
    setStatsModalVisible(false);
    setReviewPromptVisible(false);
    // Slight delay when transitioning from another modal so iOS doesn't drop presentation
    setTimeout(() => setFeedbackModalVisible(true), 180);
  }, []);

  const markReviewPromptHandled = useCallback(() => {
    setReviewPromptVisible(false);
    setStats((prev) => {
      if (prev.reviewPromptHandled) return prev;
      const next: PlayerStats = { ...prev, reviewPromptHandled: true };
      saveStats(next);
      return next;
    });
  }, []);

  // Hydrate persisted state on cold boot
  useEffect(() => {
    configureDailyReminderHandler();
    Promise.all([loadSettings(), loadStats(), loadActiveGame()])
      .then(([loadedSettings, loadedStats, loadedGame]) => {
        // Backfill achievements for returning players with existing stats
        const { unlockedIds } = evaluateAchievements(loadedStats);
        const reconciledStats: PlayerStats =
          unlockedIds.length !== loadedStats.unlockedAchievements.length
            ? { ...loadedStats, unlockedAchievements: unlockedIds }
            : loadedStats;
        if (reconciledStats !== loadedStats) {
          saveStats(reconciledStats);
        }
        setSettings(loadedSettings);
        setStats(reconciledStats);
        setActiveGame(loadedGame);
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
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      saveSettings(next);
      return next;
    });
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
    setStats((prev) => {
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
      saveStats(next);
      maybeRequestStoreReview(next.gamesWon);
      return next;
    });
  }, []);

  const handleResetStats = useCallback(() => {
    setNewlyUnlockedBadges([]);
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
          savedGame={activeGame && !activeGame.isWon ? activeGame : null}
          onResumeGame={() => setRoute('game')}
          onStartWinningDeal={() => startDeal('winning')}
          onStartStandardDeal={() => startDeal('standard')}
          onOpenDailyChallenge={() => setRoute('daily')}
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
          isPaused={statsModalVisible || feedbackModalVisible}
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
              setTimeout(() => setReviewPromptVisible(true), 350);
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
        onClose={() => setStatsModalVisible(false)}
        onOpenFeedback={handleOpenFeedback}
        onToggleDailyReminder={handleToggleDailyReminder}
        onUpdateSettings={updateSettings}
        onResetStats={handleResetStats}
      />

      <ReviewPromptModal
        visible={reviewPromptVisible}
        theme={theme}
        gamesWon={stats.gamesWon}
        onRateApp={() => {
          markReviewPromptHandled();
          void triggerImmediateStoreReview();
        }}
        onSendFeedback={() => {
          markReviewPromptHandled();
          handleOpenFeedback();
        }}
        onDismiss={markReviewPromptHandled}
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
