import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AppTheme,
  trackFeatureEvent,
  triggerLightHaptic,
  triggerMediumHaptic,
  triggerSuccessHaptic,
  triggerWarningHaptic,
} from '@gamerboy/core';
import { BottomToolbar } from '../components/BottomToolbar';
import { GameBoard } from '../components/GameBoard';
import { formatDuration, TopHud } from '../components/TopHud';
import { VictoryCascade } from '../components/VictoryCascade';
import { SOLITAIRE_AD_UNITS } from '../config/ads';
import { AchievementDef } from '../engine/achievements';
import { AdBanner } from '@gamerboy/monetization';
import {
  canAutoComplete,
  drawOrRecycleStock,
  executeMove,
  findHint,
  findSmartMoveForLocation,
  getMovingCards,
  HintSuggestion,
  stepAutoComplete,
  undoMove,
} from '../engine/klondike';
import { GameState, PileLocation } from '../engine/types';

const APP_STORE_URL = 'https://apps.apple.com/app/id6843199668';

export interface GameScreenProps {
  game: GameState;
  theme: AppTheme;
  hapticsEnabled: boolean;
  victoryCascadeEnabled?: boolean;
  showTimerAndScore?: boolean;
  leftHanded?: boolean;
  isNewHighScore?: boolean;
  newlyUnlockedBadges?: AchievementDef[];
  isPaused?: boolean;
  onUpdateGame: (updater: (prev: GameState) => GameState) => void;
  onGameWon: (finalGame: GameState) => void;
  onNewWinningDeal: () => GameState;
  onNewStandardDeal: () => GameState;
  onPlayCustomSeed: (seed: number) => GameState;
  onReplayCurrentSeed: () => GameState;
  onBackToMenu: () => void;
  onOpenStyle: () => void;
  onOpenStats: () => void;
}

const EMPTY_SET: ReadonlySet<string> = new Set();

export function GameScreen({
  game,
  theme,
  hapticsEnabled,
  victoryCascadeEnabled = true,
  showTimerAndScore = true,
  leftHanded = false,
  isNewHighScore = false,
  newlyUnlockedBadges = [],
  isPaused = false,
  onUpdateGame,
  onGameWon,
  onNewWinningDeal,
  onNewStandardDeal,
  onPlayCustomSeed,
  onReplayCurrentSeed,
  onBackToMenu,
  onOpenStyle,
  onOpenStats,
}: GameScreenProps) {
  const [activeHint, setActiveHint] = useState<HintSuggestion | null>(null);
  const [isAutoCompleting, setIsAutoCompleting] = useState(false);
  const [dealMenuVisible, setDealMenuVisible] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [seedInput, setSeedInput] = useState('');
  const [shareFeedback, setShareFeedback] = useState(false);
  const [elevatedIds, setElevatedIds] = useState<ReadonlySet<string>>(EMPTY_SET);
  const [liveSeconds, setLiveSeconds] = useState(game.elapsedSeconds);
  const [isAppActive, setIsAppActive] = useState(AppState.currentState === 'active');

  const wonReportedSeedRef = useRef<string | null>(null);
  const latestGameRef = useRef(game);
  const liveSecondsRef = useRef(liveSeconds);
  const isAutoCompletingRef = useRef(false);
  const autoCompleteStallRef = useRef(0);

  useEffect(() => {
    latestGameRef.current = game;
  }, [game]);

  useEffect(() => {
    liveSecondsRef.current = liveSeconds;
  }, [liveSeconds]);

  useEffect(() => {
    isAutoCompletingRef.current = isAutoCompleting;
    if (!isAutoCompleting) {
      autoCompleteStallRef.current = 0;
    }
  }, [isAutoCompleting]);

  // Clear elevated z-index boost once card flight finishes so stock count badge stays visible
  useEffect(() => {
    if (elevatedIds.size === 0) return;
    const t = setTimeout(() => setElevatedIds(EMPTY_SET), 280);
    return () => clearTimeout(t);
  }, [elevatedIds]);

  // Report win once per completed deal
  useEffect(() => {
    const winKey = `${game.seed}:${game.moves}`;
    if (game.isWon && wonReportedSeedRef.current !== winKey) {
      wonReportedSeedRef.current = winKey;
      setIsAutoCompleting(false);
      setUserPaused(false);
      setShareFeedback(false);
      triggerSuccessHaptic(hapticsEnabled);
      onGameWon({ ...game, elapsedSeconds: liveSecondsRef.current });
    }
  }, [game.isWon, game, hapticsEnabled, onGameWon]);

  // Pause timer and flush elapsed seconds when app backgrounds
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const active = nextState === 'active';
      setIsAppActive(active);
      if (!active) {
        const cur = latestGameRef.current;
        if (!cur.isWon && liveSecondsRef.current !== cur.elapsedSeconds) {
          onUpdateGame((prev) => ({
            ...prev,
            elapsedSeconds: liveSecondsRef.current,
          }));
        }
      }
    });
    return () => sub.remove();
  }, [onUpdateGame]);

  const hasMoves = game.moves > 0;

  // Lightweight local 1-second clock — updates TopHud ONLY without re-rendering GameBoard!
  useEffect(() => {
    if (
      game.isWon ||
      !hasMoves ||
      dealMenuVisible ||
      isPaused ||
      userPaused ||
      !isAppActive
    ) {
      return;
    }
    const timer = setInterval(() => {
      setLiveSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [game.isWon, hasMoves, dealMenuVisible, isPaused, userPaused, isAppActive]);

  // Auto-clear hint highlight after 3.2s
  useEffect(() => {
    if (!activeHint) return;
    const t = setTimeout(() => setActiveHint(null), 3200);
    return () => clearTimeout(t);
  }, [activeHint]);

  // Cascading Auto-Complete stepper (pauses with modals/background and aborts on no-progress cycles)
  useEffect(() => {
    if (
      !isAutoCompleting ||
      game.isWon ||
      isPaused ||
      userPaused ||
      dealMenuVisible ||
      !isAppActive
    ) {
      return;
    }
    const stepTimer = setTimeout(() => {
      const current = latestGameRef.current;
      const next = stepAutoComplete(current);
      if (!next) {
        setIsAutoCompleting(false);
        return;
      }
      const prevFoundationCount = current.foundations.reduce(
        (sum, p) => sum + p.length,
        0
      );
      const nextFoundationCount = next.foundations.reduce(
        (sum, p) => sum + p.length,
        0
      );
      if (nextFoundationCount > prevFoundationCount) {
        autoCompleteStallRef.current = 0;
      } else {
        autoCompleteStallRef.current += 1;
        const maxCycleSteps = current.stock.length + current.waste.length + 2;
        if (autoCompleteStallRef.current > maxCycleSteps) {
          setIsAutoCompleting(false);
          return;
        }
      }

      // Find which card just landed on a foundation so it stays elevated during flight
      const prevFoundationIds = new Set(
        current.foundations.flatMap((p) => p.map((c) => c.id))
      );
      const newlyPlaced = next.foundations
        .flatMap((p) => p.map((c) => c.id))
        .filter((id) => !prevFoundationIds.has(id));

      if (newlyPlaced.length > 0) {
        setElevatedIds(new Set(newlyPlaced));
      }
      triggerLightHaptic(hapticsEnabled);
      onUpdateGame(() => ({
        ...next,
        elapsedSeconds: liveSecondsRef.current,
      }));
    }, 105);
    return () => clearTimeout(stepTimer);
  }, [
    isAutoCompleting,
    game,
    isPaused,
    userPaused,
    dealMenuVisible,
    isAppActive,
    hapticsEnabled,
    onUpdateGame,
  ]);

  const autoCompleteReady = useMemo(
    () => (isAutoCompleting ? false : canAutoComplete(game)),
    [game, isAutoCompleting]
  );

  const triggerFreshDeal = (dealFactory: () => GameState) => {
    wonReportedSeedRef.current = null;
    setDealMenuVisible(false);
    setSeedInput('');
    setUserPaused(false);
    setIsAutoCompleting(false);
    setActiveHint(null);
    setElevatedIds(EMPTY_SET);
    const fresh = dealFactory();
    liveSecondsRef.current = fresh.elapsedSeconds;
    setLiveSeconds(fresh.elapsedSeconds);
  };

  const handleElevateIds = useCallback((ids: string[]) => {
    setElevatedIds(ids.length > 0 ? new Set(ids) : EMPTY_SET);
  }, []);

  const handleStockPress = useCallback(() => {
    const cur = latestGameRef.current;
    if (cur.isWon || isAutoCompletingRef.current) return;
    setActiveHint(null);

    const movedIds =
      cur.stock.length > 0
        ? cur.stock.slice(-cur.drawMode).map((c) => c.id)
        : cur.waste.slice(-2).map((c) => c.id);

    const next = drawOrRecycleStock(cur);
    if (next !== cur) {
      setElevatedIds(new Set(movedIds));
      triggerLightHaptic(hapticsEnabled);
      onUpdateGame(() => ({
        ...next,
        elapsedSeconds: liveSecondsRef.current,
      }));
    }
  }, [hapticsEnabled, onUpdateGame]);

  const handleSmartTap = useCallback(
    (from: PileLocation) => {
      const cur = latestGameRef.current;
      if (cur.isWon || isAutoCompletingRef.current) return;
      setActiveHint(null);

      const target = findSmartMoveForLocation(cur, from);
      if (!target) {
        triggerWarningHaptic(hapticsEnabled);
        return;
      }

      const moving = getMovingCards(cur, from) ?? [];
      const next = executeMove(cur, from, target);
      if (next) {
        setElevatedIds(new Set(moving.map((c) => c.id)));
        if (target.zone === 'foundation') {
          triggerMediumHaptic(hapticsEnabled);
        } else {
          triggerLightHaptic(hapticsEnabled);
        }
        onUpdateGame(() => ({
          ...next,
          elapsedSeconds: liveSecondsRef.current,
        }));
      }
    },
    [hapticsEnabled, onUpdateGame]
  );

  const handleDropMove = useCallback(
    (from: PileLocation, to: PileLocation) => {
      const cur = latestGameRef.current;
      if (cur.isWon || isAutoCompletingRef.current) return;
      setActiveHint(null);

      const moving = getMovingCards(cur, from) ?? [];
      const next = executeMove(cur, from, to);
      if (next) {
        setElevatedIds(new Set(moving.map((c) => c.id)));
        if (to.zone === 'foundation') {
          triggerMediumHaptic(hapticsEnabled);
        } else {
          triggerLightHaptic(hapticsEnabled);
        }
        onUpdateGame(() => ({
          ...next,
          elapsedSeconds: liveSecondsRef.current,
        }));
      } else {
        triggerWarningHaptic(hapticsEnabled);
      }
    },
    [hapticsEnabled, onUpdateGame]
  );

  const handleUndo = () => {
    if (isAutoCompleting || game.history.length === 0) return;
    setActiveHint(null);
    const next = undoMove(game);

    // Elevate cards whose zone/column changed during undo so they fly cleanly above piles
    const prevZoneOf = new Map<string, string>();
    game.stock.forEach((c) => prevZoneOf.set(c.id, 's'));
    game.waste.forEach((c) => prevZoneOf.set(c.id, 'w'));
    game.foundations.forEach((p, i) => p.forEach((c) => prevZoneOf.set(c.id, `f${i}`)));
    game.tableau.forEach((p, i) => p.forEach((c) => prevZoneOf.set(c.id, `t${i}`)));

    const movedBack: string[] = [];
    next.stock.slice(-2).forEach((c) => {
      if (prevZoneOf.get(c.id) !== 's') movedBack.push(c.id);
    });
    next.waste.slice(-3).forEach((c) => {
      if (prevZoneOf.get(c.id) !== 'w') movedBack.push(c.id);
    });
    next.foundations.forEach((p, i) =>
      p.forEach((c) => {
        if (prevZoneOf.get(c.id) !== `f${i}`) movedBack.push(c.id);
      })
    );
    next.tableau.forEach((p, i) =>
      p.forEach((c) => {
        if (prevZoneOf.get(c.id) !== `t${i}`) movedBack.push(c.id);
      })
    );
    setElevatedIds(movedBack.length > 0 ? new Set(movedBack) : EMPTY_SET);

    trackFeatureEvent('gb-solitaire', 'undo');
    triggerLightHaptic(hapticsEnabled);
    onUpdateGame(() => ({
      ...next,
      elapsedSeconds: liveSecondsRef.current,
    }));
  };

  const handleHint = () => {
    if (isAutoCompleting || game.isWon) return;
    trackFeatureEvent('gb-solitaire', 'hint');
    const suggestion = findHint(game);
    if (suggestion) {
      triggerLightHaptic(hapticsEnabled);
      setActiveHint(suggestion);
    } else {
      triggerWarningHaptic(hapticsEnabled);
      setActiveHint({
        from: { zone: 'stock' },
        description: 'No constructive moves left — try Undo or a New Deal',
      });
    }
  };

  const handleLeaveToMenu = () => {
    if (!game.isWon && liveSecondsRef.current !== game.elapsedSeconds) {
      onUpdateGame((prev) => ({
        ...prev,
        elapsedSeconds: liveSecondsRef.current,
      }));
    }
    onBackToMenu();
  };

  const handlePlayCustomSeedSubmit = () => {
    const parsed = parseInt(seedInput.replace(/[^0-9]/g, '').slice(0, 9), 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    setSeedInput('');
    triggerFreshDeal(() => onPlayCustomSeed(parsed >>> 0));
  };

  const handleShareResult = async () => {
    trackFeatureEvent('gb-solitaire', 'share_seed');
    const label =
      game.dealType === 'daily' && game.dailyDate
        ? `Daily Challenge ${game.dailyDate}`
        : `Deal #${game.seed}`;
    const message = [
      `🃏 GamerBoy Solitaire — ${label} (Draw ${game.drawMode})`,
      `🏆 Score: ${game.score} • ⏱ ${formatDuration(liveSeconds)} • ${game.moves} moves`,
      `Can you beat my time on Seed #${game.seed}?`,
      APP_STORE_URL,
    ].join('\n');

    try {
      if (
        Platform.OS === 'web' &&
        typeof navigator !== 'undefined' &&
        navigator.clipboard
      ) {
        await navigator.clipboard.writeText(message);
        setShareFeedback(true);
        return;
      }
      await Share.share({ message });
    } catch {
      // User dismissed share sheet or clipboard unavailable
    }
  };

  return (
    <LinearGradient colors={theme.tableGradient} style={styles.gradient}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <TopHud
          theme={theme}
          score={game.score}
          moves={game.moves}
          elapsedSeconds={liveSeconds}
          dealType={game.dealType}
          drawMode={game.drawMode}
          dailyDate={game.dailyDate}
          showTimerAndScore={showTimerAndScore}
          canPause={hasMoves && !game.isWon}
          isPaused={userPaused}
          onTogglePause={() =>
            setUserPaused((p) => {
              if (!p) trackFeatureEvent('gb-solitaire', 'pause');
              return !p;
            })
          }
          onBackToMenu={handleLeaveToMenu}
          onOpenStats={onOpenStats}
        />

        <GameBoard
          game={game}
          theme={theme}
          leftHanded={leftHanded}
          activeHint={activeHint}
          elevatedIds={elevatedIds}
          onElevateIds={handleElevateIds}
          onStockPress={handleStockPress}
          onSmartTap={handleSmartTap}
          onDropMove={handleDropMove}
        />

        <BottomToolbar
          theme={theme}
          canUndo={game.history.length > 0}
          undoCount={game.history.length}
          showAutoComplete={autoCompleteReady && !game.isWon}
          isAutoCompleting={isAutoCompleting && !game.isWon}
          hintMessage={activeHint?.description ?? null}
          onNewDealPress={() => setDealMenuVisible(true)}
          onSettingsPress={onOpenStyle}
          onHintPress={handleHint}
          onUndoPress={handleUndo}
          onAutoCompletePress={() => {
            trackFeatureEvent('gb-solitaire', 'auto_complete');
            setIsAutoCompleting(true);
          }}
        />

        <SafeAreaView edges={['bottom']} style={{ backgroundColor: theme.surface }}>
          <AdBanner
            config={SOLITAIRE_AD_UNITS}
            theme={theme}
            appId="gb-solitaire"
            placement="game"
            compact
            retryTrigger={game.seed}
          />
        </SafeAreaView>
      </SafeAreaView>

      {/* Pause Overlay — obscures cards while the timer is frozen */}
      <Modal
        visible={userPaused && !game.isWon}
        transparent
        animationType="fade"
        onRequestClose={() => setUserPaused(false)}
      >
        <View
          style={[
            styles.pauseBackdrop,
            { backgroundColor: theme.tableGradient[2] },
          ]}
        >
          <View
            style={[
              styles.sheetCard,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.accent,
              },
            ]}
          >
            <Text style={styles.victoryTrophy}>⏸️</Text>
            <Text style={[styles.sheetTitle, { color: theme.textPrimary }]}>
              Game Paused
            </Text>
            <Text style={[styles.sheetSub, { color: theme.textMuted }]}>
              {showTimerAndScore
                ? `Time ${formatDuration(liveSeconds)} • Score ${game.score} • ${game.moves} moves`
                : `Seed #${game.seed} • Draw ${game.drawMode}`}
            </Text>

            <Pressable
              onPress={() => setUserPaused(false)}
              style={[styles.sheetPrimaryBtn, { backgroundColor: theme.accent }]}
            >
              <Text style={[styles.sheetPrimaryText, { color: theme.accentText }]}>
                ▶ Resume Game
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setUserPaused(false);
                handleLeaveToMenu();
              }}
              style={[
                styles.sheetOptionBtn,
                { backgroundColor: theme.surface, borderColor: theme.surfaceBorder },
              ]}
            >
              <Text style={[styles.sheetOptionText, { color: theme.textPrimary }]}>
                Back to Main Menu
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* New Deal Action Sheet */}
      <Modal
        visible={dealMenuVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setDealMenuVisible(false)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable
            style={styles.backdrop}
            onPress={() => setDealMenuVisible(false)}
          >
            <Pressable
              style={[
                styles.sheetCard,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.surfaceBorder,
                },
              ]}
              onPress={(e) => e.stopPropagation()}
            >
              <Text style={[styles.sheetTitle, { color: theme.textPrimary }]}>
                Deal Options
              </Text>
              <Text style={[styles.sheetSub, { color: theme.textMuted }]}>
                Seed #{game.seed} • Draw {game.drawMode}
              </Text>

              <Pressable
                onPress={() => triggerFreshDeal(onNewWinningDeal)}
                style={[styles.sheetPrimaryBtn, { backgroundColor: theme.accent }]}
              >
                <Text style={[styles.sheetPrimaryText, { color: theme.accentText }]}>
                  ✦ New Winning Deal
                </Text>
              </Pressable>

              <Pressable
                onPress={() => triggerFreshDeal(onNewStandardDeal)}
                style={[
                  styles.sheetOptionBtn,
                  { backgroundColor: theme.surface, borderColor: theme.surfaceBorder },
                ]}
              >
                <Text style={[styles.sheetOptionText, { color: theme.textPrimary }]}>
                  🃏 Classic Random Deal
                </Text>
              </Pressable>

              <Pressable
                onPress={() => triggerFreshDeal(onReplayCurrentSeed)}
                style={[
                  styles.sheetOptionBtn,
                  { backgroundColor: theme.surface, borderColor: theme.surfaceBorder },
                ]}
              >
                <Text style={[styles.sheetOptionText, { color: theme.textPrimary }]}>
                  ↻ Restart Current Board
                </Text>
              </Pressable>

              {/* Race a Friend's Seed # */}
              <View style={styles.seedRow}>
                <TextInput
                  value={seedInput}
                  onChangeText={(t) => setSeedInput(t.replace(/[^0-9]/g, '').slice(0, 9))}
                  placeholder="Enter Seed # (e.g. 10027)"
                  placeholderTextColor={theme.textMuted}
                  keyboardType="numbers-and-punctuation"
                  returnKeyType="go"
                  maxLength={9}
                  onSubmitEditing={handlePlayCustomSeedSubmit}
                  style={[
                    styles.seedInput,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.surfaceBorder,
                      color: theme.textPrimary,
                    },
                  ]}
                />
                <Pressable
                  onPress={handlePlayCustomSeedSubmit}
                  disabled={!(parseInt(seedInput.replace(/[^0-9]/g, ''), 10) > 0)}
                  style={[
                    styles.seedGoBtn,
                    {
                      backgroundColor: theme.accentSoft,
                      borderColor: theme.accent,
                      opacity:
                        parseInt(seedInput.replace(/[^0-9]/g, ''), 10) > 0
                          ? 1
                          : 0.4,
                    },
                  ]}
                >
                  <Text style={[styles.seedGoText, { color: theme.accent }]}>
                    Play
                  </Text>
                </Pressable>
              </View>

              <Pressable
                onPress={() => {
                  setSeedInput('');
                  setDealMenuVisible(false);
                }}
                style={styles.sheetCancelBtn}
              >
                <Text style={[styles.sheetCancelText, { color: theme.textMuted }]}>
                  Cancel
                </Text>
              </Pressable>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      {/* Victory Summary Modal */}
      <Modal
        visible={game.isWon}
        transparent
        animationType="fade"
        onRequestClose={handleLeaveToMenu}
      >
        <View style={styles.backdrop}>
          <VictoryCascade
            visible={game.isWon && victoryCascadeEnabled}
            theme={theme}
          />
          <View
            style={[
              styles.victoryCard,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.accent,
              },
            ]}
          >
            <Text style={styles.victoryTrophy}>
              {game.dealType === 'daily' ? '👑' : '🏆'}
            </Text>
            <Text style={[styles.victoryTitle, { color: theme.textPrimary }]}>
              {game.dealType === 'daily' ? 'Daily Crown Earned!' : 'You Won!'}
            </Text>
            {isNewHighScore && (
              <View
                style={[styles.highScorePill, { backgroundColor: theme.accentSoft }]}
              >
                <Text style={[styles.highScoreText, { color: theme.accent }]}>
                  ★ NEW HIGH SCORE
                </Text>
              </View>
            )}

            {newlyUnlockedBadges.length > 0 && (
              <View style={styles.unlockedWrap}>
                {newlyUnlockedBadges.map((badge) => (
                  <View
                    key={badge.id}
                    style={[
                      styles.unlockedPill,
                      {
                        backgroundColor: theme.accentSoft,
                        borderColor: theme.accent,
                      },
                    ]}
                  >
                    <Text style={[styles.unlockedText, { color: theme.accent }]}>
                      {badge.icon} {badge.title} Unlocked!
                    </Text>
                  </View>
                ))}
              </View>
            )}

            <View
              style={[
                styles.victoryStatsRow,
                { backgroundColor: theme.surface, borderColor: theme.surfaceBorder },
              ]}
            >
              <View style={styles.victoryStatCol}>
                <Text style={[styles.victoryStatLabel, { color: theme.textMuted }]}>
                  SCORE
                </Text>
                <Text style={[styles.victoryStatVal, { color: theme.textPrimary }]}>
                  {game.score}
                </Text>
              </View>
              <View style={styles.victoryStatCol}>
                <Text style={[styles.victoryStatLabel, { color: theme.textMuted }]}>
                  TIME
                </Text>
                <Text style={[styles.victoryStatVal, { color: theme.textPrimary }]}>
                  {formatDuration(liveSeconds)}
                </Text>
              </View>
              <View style={styles.victoryStatCol}>
                <Text style={[styles.victoryStatLabel, { color: theme.textMuted }]}>
                  MOVES
                </Text>
                <Text style={[styles.victoryStatVal, { color: theme.textPrimary }]}>
                  {game.moves}
                </Text>
              </View>
            </View>

            <Pressable
              onPress={() => triggerFreshDeal(onNewWinningDeal)}
              style={[
                styles.sheetPrimaryBtn,
                { backgroundColor: theme.accent, width: '100%' },
              ]}
            >
              <Text style={[styles.sheetPrimaryText, { color: theme.accentText }]}>
                ✦ Play Next Winning Deal
              </Text>
            </Pressable>

            <Pressable
              onPress={handleShareResult}
              style={[
                styles.sheetOptionBtn,
                {
                  backgroundColor: theme.accentSoft,
                  borderColor: theme.accent,
                  width: '100%',
                },
              ]}
            >
              <Text style={[styles.sheetOptionText, { color: theme.accent }]}>
                {shareFeedback
                  ? '✓ Result Copied to Clipboard!'
                  : `↗ Share Seed #${game.seed} Challenge`}
              </Text>
            </Pressable>

            <Pressable
              onPress={handleLeaveToMenu}
              style={[
                styles.sheetOptionBtn,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.surfaceBorder,
                  width: '100%',
                },
              ]}
            >
              <Text style={[styles.sheetOptionText, { color: theme.textPrimary }]}>
                Back to Main Menu
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  gradient: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  pauseBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  sheetCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 10,
  },
  sheetTitle: {
    fontSize: 19,
    fontWeight: '900',
    textAlign: 'center',
  },
  sheetSub: {
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 6,
  },
  sheetPrimaryBtn: {
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  sheetPrimaryText: {
    fontSize: 15,
    fontWeight: '900',
  },
  sheetOptionBtn: {
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  sheetOptionText: {
    fontSize: 14,
    fontWeight: '700',
  },
  seedRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  seedInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontWeight: '600',
  },
  seedGoBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seedGoText: {
    fontSize: 13,
    fontWeight: '800',
  },
  sheetCancelBtn: {
    paddingVertical: 8,
    alignItems: 'center',
  },
  sheetCancelText: {
    fontSize: 13,
    fontWeight: '700',
  },
  victoryCard: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 22,
    borderWidth: 1.5,
    padding: 20,
    alignItems: 'center',
    gap: 10,
  },
  victoryTrophy: {
    fontSize: 44,
  },
  victoryTitle: {
    fontSize: 26,
    fontWeight: '900',
  },
  highScorePill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
  },
  highScoreText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  unlockedWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  unlockedPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  unlockedText: {
    fontSize: 11,
    fontWeight: '800',
  },
  victoryStatsRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginVertical: 6,
  },
  victoryStatCol: {
    alignItems: 'center',
  },
  victoryStatLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  victoryStatVal: {
    fontSize: 18,
    fontWeight: '900',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
});
