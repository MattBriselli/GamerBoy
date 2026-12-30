import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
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
  formatCompactDurationImprovement,
  formatPersonalRecordsShareLine,
  type PersonalRecordHit,
  PersonalRecordPills,
  trackFeatureEvent,
  triggerLightHaptic,
  triggerMediumHaptic,
  triggerSuccessHaptic,
  triggerWarningHaptic,
} from '@gamerboy/core';
import {
  BoardOverlayControls,
  BottomToolbar,
} from '../components/BottomToolbar';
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
  findSafeAutoFoundationMove,
  findSmartMoveForLocation,
  getMovingCards,
  hasConstructiveMoves,
  HintSuggestion,
  shouldArmAutoFoundationCascade,
  stepAutoComplete,
  undoMove,
} from '../engine/klondike';
import { GameState, PileLocation } from '../engine/types';
import { playCardSound } from '../utils/soundEffects';

const APP_STORE_URL = 'https://apps.apple.com/app/id6843199668';

export interface GameScreenProps {
  game: GameState;
  theme: AppTheme;
  hapticsEnabled: boolean;
  soundEnabled?: boolean;
  autoFoundationEnabled?: boolean;
  prettyStackEnabled?: boolean;
  victoryCascadeEnabled?: boolean;
  showTimerAndScore?: boolean;
  leftHanded?: boolean;
  personalRecords?: PersonalRecordHit[];
  allTimeBests?: {
    highScore: number;
    bestTimeSeconds: number | null;
    fewestMoves: number | null;
  };
  newlyUnlockedBadges?: AchievementDef[];
  lastWinRank?: { dailyRank: number; dailyTotal: number } | null;
  nextMissedDailyDate?: string | null;
  showGestureTip?: boolean;
  isPaused?: boolean;
  onUpdateGame: (updater: (prev: GameState) => GameState) => void;
  onGameWon: (finalGame: GameState) => void;
  onNewWinningDeal: () => GameState;
  onNewStandardDeal: () => GameState;
  onPlayCustomSeed: (seed: number) => GameState;
  onPlayDailyDate?: (dateStr: string) => GameState;
  onReplayCurrentSeed: () => GameState;
  onBackToMenu: () => void;
  onOpenStyle: () => void;
  onOpenStats: () => void;
  onOpenSettings: () => void;
  onOpenLeaderboardFromVictory?: () => void;
  onDismissGestureTip?: () => void;
  liveSecondsGetterRef?: React.MutableRefObject<(() => number) | null>;
}

const EMPTY_SET: ReadonlySet<string> = new Set();

export function GameScreen({
  game,
  theme,
  hapticsEnabled,
  soundEnabled = true,
  autoFoundationEnabled = true,
  prettyStackEnabled = false,
  victoryCascadeEnabled = true,
  showTimerAndScore = true,
  leftHanded = false,
  personalRecords = [],
  allTimeBests,
  newlyUnlockedBadges = [],
  lastWinRank = null,
  nextMissedDailyDate = null,
  showGestureTip = false,
  isPaused = false,
  onUpdateGame,
  onGameWon,
  onNewWinningDeal,
  onNewStandardDeal,
  onPlayCustomSeed,
  onPlayDailyDate,
  onReplayCurrentSeed,
  onBackToMenu,
  onOpenStyle,
  onOpenStats,
  onOpenSettings,
  onOpenLeaderboardFromVictory,
  onDismissGestureTip,
  liveSecondsGetterRef,
}: GameScreenProps) {
  const [activeHint, setActiveHint] = useState<HintSuggestion | null>(null);
  const [isAutoCompleting, setIsAutoCompleting] = useState(false);
  const [dealMenuVisible, setDealMenuVisible] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [pauseOpeningSettings, setPauseOpeningSettings] = useState(false);
  const [seedInput, setSeedInput] = useState('');
  const [shareFeedback, setShareFeedback] = useState(false);
  const [elevatedIds, setElevatedIds] = useState<ReadonlySet<string>>(EMPTY_SET);
  const [shakeEvent, setShakeEvent] = useState<{ cardIds: string[]; tick: number } | null>(null);
  const [dismissedStuckKey, setDismissedStuckKey] = useState<string | null>(null);
  const [winReadyKey, setWinReadyKey] = useState<string | null>(null);
  const [liveSeconds, setLiveSeconds] = useState(game.elapsedSeconds);
  const [isAppActive, setIsAppActive] = useState(AppState.currentState === 'active');
  const [touchResumeTick, setTouchResumeTick] = useState(0);

  const wonReportedSeedRef = useRef<string | null>(null);
  const latestGameRef = useRef(game);
  const liveSecondsRef = useRef(liveSeconds);
  const isAutoCompletingRef = useRef(false);
  const autoCompleteStallRef = useRef(0);
  const autoCompleteStepRef = useRef(0);
  const autoCompleteTrackedSeedRef = useRef<number | null>(null);
  const deadlockTrackedSeedRef = useRef<number | null>(null);
  const isBoardTouchActiveRef = useRef(false);
  const autoStackDeferredByTouchRef = useRef(false);
  const autoStackArmedRef = useRef(false);
  const attachAutoStackToLastUndoRef = useRef(false);
  const autoStackChainingRef = useRef(false);
  const prevAutoFoundationSettingRef = useRef(autoFoundationEnabled);
  const prevStuckRef = useRef(false);
  const pendingPauseOpenSettingsRef = useRef(false);
  const elevatedExpiryRef = useRef<Map<string, number>>(new Map());
  const elevatedPruneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    latestGameRef.current = game;
  }, [game]);

  const commitGameState = useCallback(
    (next: GameState) => {
      latestGameRef.current = next;
      onUpdateGame(() => next);
    },
    [onUpdateGame]
  );

  // Synchronous touch guard — avoids re-rendering GameScreen on every tap and only nudges
  // the auto-stack effect on touch-end when an auto-stack was actually deferred during touch.
  const handleBoardTouchActiveChange = useCallback((active: boolean) => {
    isBoardTouchActiveRef.current = active;
    if (!active && autoStackDeferredByTouchRef.current) {
      autoStackDeferredByTouchRef.current = false;
      setTouchResumeTick((t) => t + 1);
    }
  }, []);

  // Reset auto-stack cascade state cleanly when the user toggles the setting
  useEffect(() => {
    if (prevAutoFoundationSettingRef.current !== autoFoundationEnabled) {
      prevAutoFoundationSettingRef.current = autoFoundationEnabled;
      autoStackArmedRef.current = false;
      autoStackDeferredByTouchRef.current = false;
      attachAutoStackToLastUndoRef.current = false;
      autoStackChainingRef.current = false;
    }
  }, [autoFoundationEnabled]);

  const effectivelyPaused =
    isPaused || userPaused || pauseOpeningSettings || dealMenuVisible || !isAppActive;

  // Defensively clear touch guard & disarmed cascade whenever gameplay pauses, backgrounds, or finishes
  useEffect(() => {
    if (effectivelyPaused || game.isWon) {
      isBoardTouchActiveRef.current = false;
      autoStackDeferredByTouchRef.current = false;
      autoStackArmedRef.current = false;
      attachAutoStackToLastUndoRef.current = false;
      autoStackChainingRef.current = false;
    }
  }, [effectivelyPaused, game.isWon]);

  useEffect(() => {
    liveSecondsRef.current = liveSeconds;
  }, [liveSeconds]);

  // Expose live seconds getter so App.tsx can synchronously persist exact clock on iOS suspend
  useEffect(() => {
    if (!liveSecondsGetterRef) return;
    liveSecondsGetterRef.current = () => liveSecondsRef.current;
    return () => {
      liveSecondsGetterRef.current = null;
    };
  }, [liveSecondsGetterRef]);

  const scheduleElevatedPrune = useCallback(() => {
    const runSchedule = () => {
      if (elevatedPruneTimerRef.current) {
        clearTimeout(elevatedPruneTimerRef.current);
        elevatedPruneTimerRef.current = null;
      }
      const map = elevatedExpiryRef.current;
      if (map.size === 0) return;

      const now = Date.now();
      let earliest = Infinity;
      for (const [id, exp] of map.entries()) {
        if (exp <= now) {
          map.delete(id);
        } else if (exp < earliest) {
          earliest = exp;
        }
      }

      if (map.size === 0) {
        setElevatedIds(EMPTY_SET);
        return;
      }

      elevatedPruneTimerRef.current = setTimeout(() => {
        elevatedPruneTimerRef.current = null;
        const tNow = Date.now();
        let changed = false;
        for (const [id, exp] of elevatedExpiryRef.current.entries()) {
          if (exp <= tNow) {
            elevatedExpiryRef.current.delete(id);
            changed = true;
          }
        }
        if (changed) {
          setElevatedIds(
            elevatedExpiryRef.current.size > 0
              ? new Set(elevatedExpiryRef.current.keys())
              : EMPTY_SET
          );
        }
        if (elevatedExpiryRef.current.size > 0) {
          runSchedule();
        }
      }, Math.max(16, earliest - now));
    };

    runSchedule();
  }, []);

  const elevateCards = useCallback(
    (ids: string[], durationMs = 280) => {
      if (ids.length === 0) return;
      const exp = Date.now() + durationMs;
      for (const id of ids) {
        elevatedExpiryRef.current.set(id, exp);
      }
      setElevatedIds(new Set(elevatedExpiryRef.current.keys()));
      scheduleElevatedPrune();
    },
    [scheduleElevatedPrune]
  );

  const clearElevatedCards = useCallback(() => {
    if (elevatedPruneTimerRef.current) {
      clearTimeout(elevatedPruneTimerRef.current);
      elevatedPruneTimerRef.current = null;
    }
    elevatedExpiryRef.current.clear();
    setElevatedIds(EMPTY_SET);
  }, []);

  useEffect(() => {
    return () => {
      if (elevatedPruneTimerRef.current) {
        clearTimeout(elevatedPruneTimerRef.current);
        elevatedPruneTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    isAutoCompletingRef.current = isAutoCompleting;
    if (!isAutoCompleting) {
      autoCompleteStallRef.current = 0;
      autoCompleteStepRef.current = 0;
    }
  }, [isAutoCompleting]);

  // Auto-dismiss first-deal gesture tip once player completes 2 moves
  useEffect(() => {
    if (showGestureTip && game.moves >= 2 && onDismissGestureTip) {
      onDismissGestureTip();
    }
  }, [showGestureTip, game.moves, onDismissGestureTip]);

  const currentWinKey = `${game.seed}:${game.moves}`;

  // Report win once per completed deal; gate Victory modal reveal on winReadyKey so
  // personalRecords / badges / allTimeBests are already populated on the very first frame.
  useEffect(() => {
    if (game.isWon && wonReportedSeedRef.current !== currentWinKey) {
      wonReportedSeedRef.current = currentWinKey;
      setIsAutoCompleting(false);
      setUserPaused(false);
      setDealMenuVisible(false);
      setShareFeedback(false);
      triggerSuccessHaptic(hapticsEnabled);
      playCardSound('victory', soundEnabled);
      onGameWon({ ...game, elapsedSeconds: liveSecondsRef.current });
      setWinReadyKey(currentWinKey);
    }
  }, [game.isWon, currentWinKey, game, hapticsEnabled, soundEnabled, onGameWon]);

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

  const autoCompleteReady = useMemo(
    () => (isAutoCompleting ? false : canAutoComplete(game)),
    [game, isAutoCompleting]
  );

  // Stop the clock as soon as auto-win triggers (both the brief flip-settle lead-in and
  // the cascading sweep) so players aren't penalized while watching cards fly to foundations.
  const isClockStopped =
    game.isWon ||
    !hasMoves ||
    effectivelyPaused ||
    isAutoCompleting ||
    autoCompleteReady;

  // Lightweight local 1-second clock — updates TopHud ONLY without re-rendering GameBoard!
  useEffect(() => {
    if (isClockStopped) {
      return;
    }
    const timer = setInterval(() => {
      setLiveSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isClockStopped]);

  // Auto-clear hint highlight after 3.2s
  useEffect(() => {
    if (!activeHint) return;
    const t = setTimeout(() => setActiveHint(null), 3200);
    return () => clearTimeout(t);
  }, [activeHint]);

  // Cascading Auto-Complete stepper (pauses with modals/background and aborts on no-progress cycles)
  useEffect(() => {
    if (!isAutoCompleting || game.isWon || effectivelyPaused) {
      return;
    }
    const stepTimer = setTimeout(() => {
      const current = latestGameRef.current;
      const next = stepAutoComplete(current, prettyStackEnabled);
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
        elevateCards(newlyPlaced, 280);
        playCardSound('foundation', soundEnabled);
      } else {
        const prevWasteTop = current.waste[current.waste.length - 1]?.id;
        const nextWasteTop = next.waste[next.waste.length - 1]?.id;
        if (nextWasteTop && nextWasteTop !== prevWasteTop) {
          elevateCards([nextWasteTop], 220);
        }
        playCardSound('slide', soundEnabled);
      }
      autoCompleteStepRef.current += 1;
      triggerLightHaptic(hapticsEnabled);
      commitGameState({
        ...next,
        elapsedSeconds: liveSecondsRef.current,
      });
    }, Math.max(54, 78 - autoCompleteStepRef.current * 2));
    return () => clearTimeout(stepTimer);
  }, [
    isAutoCompleting,
    game,
    effectivelyPaused,
    hapticsEnabled,
    soundEnabled,
    prettyStackEnabled,
    elevateCards,
    commitGameState,
  ]);

  // Safe Auto-Foundation: waits for the player to send a card to a Foundation, then
  // immediately cascades any remaining Aces, 2s, and mathematically safe cards
  // (rank <= oppMin + 1, or rank <= oppMin + 2 with partner >= rank - 3) without
  // overstacking or firing unexpectedly on stock draws / tableau flips.
  useEffect(() => {
    if (
      !autoFoundationEnabled ||
      !autoStackArmedRef.current ||
      isAutoCompleting ||
      autoCompleteReady ||
      game.isWon ||
      game.moves === 0 ||
      effectivelyPaused
    ) {
      autoStackArmedRef.current = false;
      autoStackDeferredByTouchRef.current = false;
      attachAutoStackToLastUndoRef.current = false;
      autoStackChainingRef.current = false;
      return;
    }

    const safeMove = findSafeAutoFoundationMove(game, prettyStackEnabled);
    if (!safeMove) {
      autoStackArmedRef.current = false;
      autoStackDeferredByTouchRef.current = false;
      attachAutoStackToLastUndoRef.current = false;
      autoStackChainingRef.current = false;
      return;
    }

    if (isBoardTouchActiveRef.current) {
      autoStackDeferredByTouchRef.current = true;
      autoStackChainingRef.current = false;
      return;
    }

    const delayMs = autoStackChainingRef.current ? 105 : 140;
    const timer = setTimeout(() => {
      if (isBoardTouchActiveRef.current) {
        autoStackDeferredByTouchRef.current = true;
        autoStackChainingRef.current = false;
        return;
      }
      const cur = latestGameRef.current;
      if (
        cur.isWon ||
        isAutoCompletingRef.current ||
        !autoStackArmedRef.current
      ) {
        autoStackArmedRef.current = false;
        attachAutoStackToLastUndoRef.current = false;
        autoStackChainingRef.current = false;
        return;
      }
      const nextMove = findSafeAutoFoundationMove(cur, prettyStackEnabled);
      if (!nextMove) {
        autoStackArmedRef.current = false;
        attachAutoStackToLastUndoRef.current = false;
        autoStackChainingRef.current = false;
        return;
      }
      const next = executeMove(cur, nextMove.from, nextMove.to);
      if (!next) {
        autoStackArmedRef.current = false;
        attachAutoStackToLastUndoRef.current = false;
        autoStackChainingRef.current = false;
        return;
      }

      const history = attachAutoStackToLastUndoRef.current
        ? cur.history
        : next.history;
      attachAutoStackToLastUndoRef.current = true;
      autoStackChainingRef.current = true;

      setActiveHint(null);
      elevateCards([nextMove.card.id], 280);
      triggerLightHaptic(hapticsEnabled);
      playCardSound('foundation', soundEnabled);
      commitGameState({
        ...next,
        history,
        elapsedSeconds: liveSecondsRef.current,
      });
    }, delayMs);

    return () => clearTimeout(timer);
  }, [
    autoFoundationEnabled,
    prettyStackEnabled,
    touchResumeTick,
    isAutoCompleting,
    autoCompleteReady,
    game,
    effectivelyPaused,
    hapticsEnabled,
    soundEnabled,
    elevateCards,
    commitGameState,
  ]);

  // Automatically sweep remaining cards to Foundations as soon as all tableau cards are flipped
  // and the deal is guaranteed auto-completable (after a brief pause for the final card flip).
  useEffect(() => {
    if (!autoCompleteReady || isAutoCompleting || game.isWon || effectivelyPaused) {
      return;
    }
    if (isBoardTouchActiveRef.current) {
      autoStackDeferredByTouchRef.current = true;
      return;
    }
    const triggerTimer = setTimeout(() => {
      if (isBoardTouchActiveRef.current) {
        autoStackDeferredByTouchRef.current = true;
        return;
      }
      setActiveHint(null);
      if (autoCompleteTrackedSeedRef.current !== latestGameRef.current.seed) {
        autoCompleteTrackedSeedRef.current = latestGameRef.current.seed;
        trackFeatureEvent('gb-solitaire', 'auto_complete');
      }
      setIsAutoCompleting(true);
    }, 240);
    return () => clearTimeout(triggerTimer);
  }, [
    autoCompleteReady,
    touchResumeTick,
    isAutoCompleting,
    game.isWon,
    effectivelyPaused,
  ]);

  const isStuck = useMemo(
    () =>
      !game.isWon &&
      !isAutoCompleting &&
      !autoCompleteReady &&
      !hasConstructiveMoves(game),
    [game, isAutoCompleting, autoCompleteReady]
  );

  const stuckKey = `${game.seed}:${game.moves}`;
  const showNoMovesBanner = isStuck && dismissedStuckKey !== stuckKey;

  useEffect(() => {
    if (isStuck && !prevStuckRef.current) {
      triggerWarningHaptic(hapticsEnabled);
      playCardSound('invalid', soundEnabled);
      if (deadlockTrackedSeedRef.current !== game.seed) {
        deadlockTrackedSeedRef.current = game.seed;
        trackFeatureEvent('gb-solitaire', 'deadlock_detected', 'shown');
      }
    }
    prevStuckRef.current = isStuck;
  }, [isStuck, game.seed, hapticsEnabled, soundEnabled]);

  const triggerFreshDeal = (dealFactory: () => GameState) => {
    wonReportedSeedRef.current = null;
    autoCompleteTrackedSeedRef.current = null;
    deadlockTrackedSeedRef.current = null;
    isBoardTouchActiveRef.current = false;
    autoStackDeferredByTouchRef.current = false;
    autoStackArmedRef.current = false;
    attachAutoStackToLastUndoRef.current = false;
    autoStackChainingRef.current = false;
    pendingPauseOpenSettingsRef.current = false;
    setDealMenuVisible(false);
    setSeedInput('');
    setUserPaused(false);
    setPauseOpeningSettings(false);
    setIsAutoCompleting(false);
    setActiveHint(null);
    setShakeEvent(null);
    setDismissedStuckKey(null);
    setWinReadyKey(null);
    clearElevatedCards();
    playCardSound('deal', soundEnabled);
    const fresh = dealFactory();
    latestGameRef.current = fresh;
    liveSecondsRef.current = fresh.elapsedSeconds;
    setLiveSeconds(fresh.elapsedSeconds);
  };

  const handleElevateIds = useCallback(
    (ids: string[]) => {
      if (ids.length > 0) {
        elevateCards(ids, 280);
      }
    },
    [elevateCards]
  );

  const handleStockPress = useCallback(() => {
    const cur = latestGameRef.current;
    if (cur.isWon || isAutoCompletingRef.current) return;
    setActiveHint(null);

    const visibleSlice = Math.max(2, cur.drawMode);
    const movedIds =
      cur.stock.length > 0
        ? cur.stock.slice(-cur.drawMode).map((c) => c.id)
        : cur.waste.slice(-visibleSlice).map((c) => c.id);

    const next = drawOrRecycleStock(cur);
    if (next !== cur) {
      autoStackArmedRef.current = false;
      autoStackDeferredByTouchRef.current = false;
      attachAutoStackToLastUndoRef.current = false;
      autoStackChainingRef.current = false;
      elevateCards(movedIds, 280);
      triggerLightHaptic(hapticsEnabled);
      playCardSound(cur.stock.length > 0 ? 'slide' : 'flip', soundEnabled);
      commitGameState({
        ...next,
        elapsedSeconds: liveSecondsRef.current,
      });
    }
  }, [elevateCards, hapticsEnabled, soundEnabled, commitGameState]);

  const handleSmartTap = useCallback(
    (from: PileLocation, expectedCardId?: string) => {
      const cur = latestGameRef.current;
      if (cur.isWon || isAutoCompletingRef.current) return;
      const moving = getMovingCards(cur, from) ?? [];
      if (moving.length === 0) return;
      if (expectedCardId && moving[0].id !== expectedCardId) return;
      setActiveHint(null);

      const target = findSmartMoveForLocation(cur, from, prettyStackEnabled);
      if (!target) {
        triggerWarningHaptic(hapticsEnabled);
        playCardSound('invalid', soundEnabled);
        if (moving.length > 0) {
          setShakeEvent({ cardIds: moving.map((c) => c.id), tick: Date.now() });
        }
        return;
      }

      const next = executeMove(cur, from, target);
      if (next) {
        const armCascade = shouldArmAutoFoundationCascade(from, target);
        autoStackArmedRef.current = armCascade;
        autoStackDeferredByTouchRef.current = false;
        attachAutoStackToLastUndoRef.current = armCascade;
        autoStackChainingRef.current = false;
        elevateCards(
          moving.map((c) => c.id),
          280
        );
        const flippedFaceDown =
          from.zone === 'tableau' &&
          from.index !== undefined &&
          cur.tableau[from.index].some((c) => !c.faceUp) &&
          cur.tableau[from.index].filter((c) => !c.faceUp).length >
            next.tableau[from.index].filter((c) => !c.faceUp).length;
        if (target.zone === 'foundation') {
          triggerMediumHaptic(hapticsEnabled);
          playCardSound('foundation', soundEnabled);
        } else {
          triggerLightHaptic(hapticsEnabled);
          playCardSound(flippedFaceDown ? 'flip' : 'slide', soundEnabled);
        }
        commitGameState({
          ...next,
          elapsedSeconds: liveSecondsRef.current,
        });
      }
    },
    [elevateCards, hapticsEnabled, soundEnabled, prettyStackEnabled, commitGameState]
  );

  const handleDropMove = useCallback(
    (from: PileLocation, to: PileLocation, expectedCardId?: string) => {
      const cur = latestGameRef.current;
      if (cur.isWon || isAutoCompletingRef.current) return;
      const moving = getMovingCards(cur, from) ?? [];
      if (moving.length === 0) return;
      if (expectedCardId && moving[0].id !== expectedCardId) return;
      setActiveHint(null);

      const next = executeMove(cur, from, to);
      if (next) {
        const armCascade = shouldArmAutoFoundationCascade(from, to);
        autoStackArmedRef.current = armCascade;
        autoStackDeferredByTouchRef.current = false;
        attachAutoStackToLastUndoRef.current = armCascade;
        autoStackChainingRef.current = false;
        elevateCards(
          moving.map((c) => c.id),
          280
        );
        const flippedFaceDown =
          from.zone === 'tableau' &&
          from.index !== undefined &&
          cur.tableau[from.index].filter((c) => !c.faceUp).length >
            next.tableau[from.index].filter((c) => !c.faceUp).length;
        if (to.zone === 'foundation') {
          triggerMediumHaptic(hapticsEnabled);
          playCardSound('foundation', soundEnabled);
        } else {
          triggerLightHaptic(hapticsEnabled);
          playCardSound(flippedFaceDown ? 'flip' : 'slide', soundEnabled);
        }
        commitGameState({
          ...next,
          elapsedSeconds: liveSecondsRef.current,
        });
      } else {
        triggerWarningHaptic(hapticsEnabled);
        playCardSound('invalid', soundEnabled);
      }
    },
    [elevateCards, hapticsEnabled, soundEnabled, commitGameState]
  );

  const handleUndo = () => {
    const cur = latestGameRef.current;
    if (cur.isWon || isAutoCompletingRef.current || cur.history.length === 0) return;
    autoStackArmedRef.current = false;
    autoStackDeferredByTouchRef.current = false;
    attachAutoStackToLastUndoRef.current = false;
    autoStackChainingRef.current = false;
    setActiveHint(null);
    const next = undoMove(cur);

    // Elevate cards whose zone/column changed during undo so they fly cleanly above piles
    const prevZoneOf = new Map<string, string>();
    cur.stock.forEach((c) => prevZoneOf.set(c.id, 's'));
    cur.waste.forEach((c) => prevZoneOf.set(c.id, 'w'));
    cur.foundations.forEach((p, i) => p.forEach((c) => prevZoneOf.set(c.id, `f${i}`)));
    cur.tableau.forEach((p, i) => p.forEach((c) => prevZoneOf.set(c.id, `t${i}`)));

    const visibleSlice = Math.max(2, cur.drawMode);
    const movedBack: string[] = [];
    next.stock.slice(-visibleSlice).forEach((c) => {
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
    elevateCards(movedBack, 280);

    trackFeatureEvent('gb-solitaire', 'undo');
    triggerLightHaptic(hapticsEnabled);
    playCardSound('flip', soundEnabled);
    commitGameState({
      ...next,
      elapsedSeconds: liveSecondsRef.current,
    });
  };

  const handleHint = () => {
    const cur = latestGameRef.current;
    if (isAutoCompletingRef.current || cur.isWon) return;
    trackFeatureEvent('gb-solitaire', 'hint');
    const suggestion = findHint(cur, prettyStackEnabled);
    if (suggestion) {
      triggerLightHaptic(hapticsEnabled);
      setActiveHint(suggestion);
    } else {
      triggerWarningHaptic(hapticsEnabled);
      playCardSound('invalid', soundEnabled);
      if (isStuck) {
        setDismissedStuckKey(null);
        setActiveHint(null);
      } else {
        setActiveHint({
          description: 'No constructive moves left — try Undo or a New Game',
        });
      }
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
    const recordLine = formatPersonalRecordsShareLine(personalRecords);
    const message = [
      `🃏 GamerBoy Solitaire — ${label} (Draw ${game.drawMode})`,
      `🏆 Score: ${game.score} • ⏱ ${formatDuration(liveSeconds)} • ${game.moves} moves`,
      ...(recordLine ? [recordLine] : []),
      `Can you beat my time on Deal #${game.seed}? Enter it under Play a Friend's Deal!`,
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
          onOpenSettings={onOpenSettings}
        />

        <View style={styles.boardStage}>
          <GameBoard
            game={game}
            theme={theme}
            leftHanded={leftHanded}
            disabled={isAutoCompleting || game.isWon}
            activeHint={activeHint}
            elevatedIds={elevatedIds}
            shakeEvent={shakeEvent}
            onElevateIds={handleElevateIds}
            onTouchActiveChange={handleBoardTouchActiveChange}
            onStockPress={handleStockPress}
            onSmartTap={handleSmartTap}
            onDropMove={handleDropMove}
          />

          <BoardOverlayControls
            theme={theme}
            canUndo={game.history.length > 0}
            showAutoComplete={false}
            isAutoCompleting={isAutoCompleting && !game.isWon}
            showNoMovesBanner={showNoMovesBanner}
            showGestureTip={showGestureTip && !game.isWon}
            hintMessage={activeHint?.description ?? null}
            onNewDealPress={() => {
              if (showNoMovesBanner) {
                trackFeatureEvent('gb-solitaire', 'deadlock_detected', 'new_deal');
              }
              setDealMenuVisible(true);
            }}
            onUndoPress={() => {
              if (showNoMovesBanner) {
                trackFeatureEvent('gb-solitaire', 'deadlock_detected', 'undo');
              }
              handleUndo();
            }}
            onRestartDealPress={() => {
              if (showNoMovesBanner) {
                trackFeatureEvent('gb-solitaire', 'deadlock_detected', 'restart');
              }
              triggerFreshDeal(onReplayCurrentSeed);
            }}
            onDismissNoMoves={() => setDismissedStuckKey(stuckKey)}
            onDismissGestureTip={onDismissGestureTip}
            onAutoCompletePress={() => {
              trackFeatureEvent('gb-solitaire', 'auto_complete');
              setIsAutoCompleting(true);
            }}
          />
        </View>

        <BottomToolbar
          theme={theme}
          canUndo={game.history.length > 0}
          undoCount={game.history.length}
          isAutoCompleting={isAutoCompleting && !game.isWon}
          onNewDealPress={() => setDealMenuVisible(true)}
          onSettingsPress={onOpenStyle}
          onHintPress={handleHint}
          onUndoPress={handleUndo}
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
        onRequestClose={() => {
          pendingPauseOpenSettingsRef.current = false;
          setPauseOpeningSettings(false);
          setUserPaused(false);
        }}
        onDismiss={() => {
          setPauseOpeningSettings(false);
          if (pendingPauseOpenSettingsRef.current) {
            pendingPauseOpenSettingsRef.current = false;
            onOpenSettings();
          }
        }}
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
                ? `Time ${formatDuration(liveSeconds)} • Score ${game.score} • ${game.moves} ${game.moves === 1 ? 'move' : 'moves'}`
                : `Deal #${game.seed} • Draw ${game.drawMode}`}
            </Text>

            <Pressable
              disabled={pauseOpeningSettings}
              onPress={() => {
                pendingPauseOpenSettingsRef.current = false;
                setPauseOpeningSettings(false);
                setUserPaused(false);
              }}
              style={[styles.sheetPrimaryBtn, { backgroundColor: theme.accent }]}
            >
              <Text style={[styles.sheetPrimaryText, { color: theme.accentText }]}>
                ▶ Resume Game
              </Text>
            </Pressable>

            <Pressable
              disabled={pauseOpeningSettings}
              onPress={() => {
                if (Platform.OS === 'ios') {
                  pendingPauseOpenSettingsRef.current = true;
                  setPauseOpeningSettings(true);
                  setUserPaused(false);
                } else {
                  setUserPaused(false);
                  onOpenSettings();
                }
              }}
              style={[
                styles.sheetOptionBtn,
                { backgroundColor: theme.surface, borderColor: theme.surfaceBorder },
              ]}
            >
              <Text style={[styles.sheetOptionText, { color: theme.textPrimary }]}>
                ⚙️ Settings
              </Text>
            </Pressable>

            <Pressable
              disabled={pauseOpeningSettings}
              onPress={() => {
                pendingPauseOpenSettingsRef.current = false;
                setPauseOpeningSettings(false);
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
            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.modalScrollContent}
              keyboardShouldPersistTaps="handled"
              bounces={false}
              showsVerticalScrollIndicator={false}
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
                  Deal #{game.seed} • Draw {game.drawMode}
                </Text>

              <Pressable
                onPress={() => triggerFreshDeal(onNewWinningDeal)}
                style={[styles.sheetPrimaryBtn, { backgroundColor: theme.accent }]}
              >
                <Text style={[styles.sheetPrimaryText, { color: theme.accentText }]}>
                  ✦ New Game
                </Text>
                <Text
                  style={[
                    styles.sheetBtnSub,
                    { color: theme.accentText, opacity: 0.8 },
                  ]}
                >
                  Guaranteed solvable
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
                  🃏 Random Shuffle
                </Text>
                <Text style={[styles.sheetBtnSub, { color: theme.textMuted }]}>
                  True deck odds — not always solvable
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
                  ↻ Restart This Game
                </Text>
              </Pressable>

              {/* Play a Friend's Deal — play the exact same board by Deal # */}
              <View style={styles.seedSection}>
                <Text style={[styles.seedSectionLabel, { color: theme.textMuted }]}>
                  Play a Friend&apos;s Deal
                </Text>
                <View style={styles.seedRow}>
                  <TextInput
                    value={seedInput}
                    onChangeText={(t) => setSeedInput(t.replace(/[^0-9]/g, '').slice(0, 9))}
                    placeholder="Enter Deal # (e.g. 10027)"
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
            </ScrollView>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      {/* Victory Summary Modal */}
      <Modal
        visible={game.isWon && winReadyKey === currentWinKey && !dealMenuVisible && !isPaused}
        transparent
        animationType="fade"
        onRequestClose={handleLeaveToMenu}
      >
        <View style={styles.backdrop}>
          <VictoryCascade
            visible={game.isWon && victoryCascadeEnabled}
            theme={theme}
          />
          <SafeAreaView style={styles.modalSafeWrap} edges={['top', 'bottom']}>
            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.modalScrollContent}
              bounces={false}
              showsVerticalScrollIndicator={false}
            >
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
            <PersonalRecordPills records={personalRecords} theme={theme} />

            {lastWinRank && (
              <Pressable
                onPress={onOpenLeaderboardFromVictory}
                disabled={!onOpenLeaderboardFromVictory}
                style={({ pressed }) => [
                  styles.highScorePill,
                  {
                    backgroundColor: theme.accentSoft,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Open Global Leaderboard"
              >
                <Text style={[styles.highScoreText, { color: theme.accent }]}>
                  🌍 Ranked #{lastWinRank.dailyRank} of {lastWinRank.dailyTotal}{' '}
                  Today{onOpenLeaderboardFromVictory ? ' ›' : ''}
                </Text>
              </Pressable>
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

            {(() => {
              const recordMap = new Map(personalRecords.map((r) => [r.key, r]));
              const scoreRec = recordMap.get('score');
              const timeRec = recordMap.get('time');
              const movesRec = recordMap.get('moves');
              const compactTimeDelta =
                timeRec && timeRec.improvement !== null && timeRec.improvement > 0
                  ? formatCompactDurationImprovement(timeRec.improvement) || null
                  : null;
              const statCards = [
                {
                  key: 'score',
                  label: 'SCORE',
                  value: String(game.score),
                  rec: scoreRec,
                  compactDelta: scoreRec?.deltaLabel ?? null,
                  bestSub:
                    allTimeBests && allTimeBests.highScore > 0
                      ? `Best ${allTimeBests.highScore}`
                      : null,
                },
                {
                  key: 'time',
                  label: 'TIME',
                  value: formatDuration(liveSeconds),
                  rec: timeRec,
                  compactDelta: compactTimeDelta,
                  bestSub:
                    allTimeBests && allTimeBests.bestTimeSeconds !== null
                      ? `Best ${formatDuration(allTimeBests.bestTimeSeconds)}`
                      : null,
                },
                {
                  key: 'moves',
                  label: 'MOVES',
                  value: String(game.moves),
                  rec: movesRec,
                  compactDelta: movesRec?.deltaLabel ?? null,
                  bestSub:
                    allTimeBests && allTimeBests.fewestMoves !== null
                      ? `Best ${allTimeBests.fewestMoves}`
                      : null,
                },
              ];
              return (
                <View style={styles.victoryStatsRow}>
                  {statCards.map((item) => {
                    const isRecord = Boolean(item.rec);
                    const subText = item.rec ? item.compactDelta : item.bestSub;
                    return (
                      <View
                        key={item.key}
                        style={[
                          styles.victoryStatCard,
                          {
                            backgroundColor: isRecord
                              ? theme.accentSoft
                              : theme.surface,
                            borderColor: isRecord
                              ? theme.accent
                              : theme.surfaceBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.victoryStatLabel,
                            { color: isRecord ? theme.accent : theme.textMuted },
                          ]}
                          numberOfLines={1}
                          maxFontSizeMultiplier={1.15}
                        >
                          {item.label}
                        </Text>
                        <Text
                          style={[
                            styles.victoryStatVal,
                            { color: theme.textPrimary },
                          ]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.8}
                          maxFontSizeMultiplier={1.15}
                        >
                          {item.value}
                        </Text>
                        {isRecord && item.rec && (
                          <Text
                            style={[
                              styles.victoryRecordTag,
                              { color: theme.accent },
                            ]}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.8}
                            maxFontSizeMultiplier={1.15}
                          >
                            {item.rec.icon} {item.rec.shortLabel}
                          </Text>
                        )}
                        {subText && (
                          <Text
                            style={[
                              styles.victoryStatSub,
                              {
                                color: isRecord
                                  ? theme.textSecondary
                                  : theme.textMuted,
                              },
                            ]}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.8}
                            maxFontSizeMultiplier={1.15}
                          >
                            {subText}
                          </Text>
                        )}
                      </View>
                    );
                  })}
                </View>
              );
            })()}

            {game.dealType === 'daily' &&
              nextMissedDailyDate &&
              onPlayDailyDate && (
                <Pressable
                  onPress={() =>
                    triggerFreshDeal(() => onPlayDailyDate(nextMissedDailyDate))
                  }
                  style={[
                    styles.sheetPrimaryBtn,
                    { backgroundColor: theme.accent, width: '100%' },
                  ]}
                >
                  <Text
                    style={[
                      styles.sheetPrimaryText,
                      { color: theme.accentText },
                    ]}
                  >
                    👑 Play {nextMissedDailyDate} Daily
                  </Text>
                </Pressable>
              )}

            <Pressable
              onPress={() => triggerFreshDeal(onNewWinningDeal)}
              style={[
                game.dealType === 'daily' &&
                nextMissedDailyDate &&
                onPlayDailyDate
                  ? styles.sheetOptionBtn
                  : styles.sheetPrimaryBtn,
                game.dealType === 'daily' &&
                nextMissedDailyDate &&
                onPlayDailyDate
                  ? {
                      backgroundColor: theme.surface,
                      borderColor: theme.surfaceBorder,
                      width: '100%',
                    }
                  : { backgroundColor: theme.accent, width: '100%' },
              ]}
            >
              <Text
                style={[
                  game.dealType === 'daily' &&
                  nextMissedDailyDate &&
                  onPlayDailyDate
                    ? styles.sheetOptionText
                    : styles.sheetPrimaryText,
                  {
                    color:
                      game.dealType === 'daily' &&
                      nextMissedDailyDate &&
                      onPlayDailyDate
                        ? theme.textPrimary
                        : theme.accentText,
                  },
                ]}
              >
                ✦ Play Next Game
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
                  : `↗ Share Deal #${game.seed}`}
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
            </ScrollView>
          </SafeAreaView>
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
  boardStage: {
    flex: 1,
    position: 'relative',
  },
  modalSafeWrap: {
    flex: 1,
    width: '100%',
  },
  modalScroll: {
    width: '100%',
  },
  modalScrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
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
  sheetBtnSub: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 2,
  },
  seedSection: {
    marginTop: 4,
    gap: 5,
  },
  seedSectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    paddingLeft: 2,
  },
  seedRow: {
    flexDirection: 'row',
    gap: 8,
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
    textAlign: 'center',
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
    gap: 6,
    marginVertical: 6,
  },
  victoryStatCard: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingVertical: 11,
    paddingHorizontal: 4,
    borderRadius: 14,
    borderWidth: 1,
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
  victoryRecordTag: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.4,
    marginTop: 3,
  },
  victoryStatSub: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
});
