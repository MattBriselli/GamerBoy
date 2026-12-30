import React, { useEffect, useRef } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AppTheme,
  CHAMPION_BADGES,
  formatLocalDate,
  formatShortRecordDate,
  openStoreReviewPage,
  PlayerIdentity,
  trackFeatureEvent,
} from '@gamerboy/core';
import {
  isAdPrivacyOptionsRequired,
  showAdPrivacyOptionsForm,
} from '@gamerboy/monetization';
import { formatDuration } from '../components/TopHud';
import { ACHIEVEMENTS } from '../engine/achievements';
import { computeDailyChallengeStreak } from '../engine/dailyStats';
import { DrawMode } from '../engine/types';
import { PlayerStats, UserSettings } from '../storage/persistence';

export type StatsModalTab = 'stats' | 'settings';

export interface StatsModalProps {
  visible: boolean;
  activeTab: StatsModalTab;
  onChangeTab: (tab: StatsModalTab) => void;
  theme: AppTheme;
  settings: UserSettings;
  stats: PlayerStats;
  todayStr?: string;
  identity: PlayerIdentity | null;
  appVersion?: string;
  onClose: () => void;
  onDismiss?: () => void;
  onOpenStyle: () => void;
  onOpenLeaderboard: () => void;
  onRerollHandle: () => void;
  onOpenFeedback: () => void;
  onToggleDailyReminder: (enabled: boolean) => void;
  onUpdateSettings: (partial: Partial<UserSettings>) => void;
  onResetStats: () => void;
}

export function StatsModal({
  visible,
  activeTab,
  onChangeTab,
  theme,
  settings,
  stats,
  todayStr,
  identity,
  appVersion = '1.0.0',
  onClose,
  onDismiss,
  onOpenStyle,
  onOpenLeaderboard,
  onRerollHandle,
  onOpenFeedback,
  onToggleDailyReminder,
  onUpdateSettings,
  onResetStats,
}: StatsModalProps) {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    if (visible) {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [visible, activeTab]);

  const handleSelectTab = (tab: StatsModalTab) => {
    if (tab === activeTab) return;
    onChangeTab(tab);
  };
  const winRate =
    stats.gamesStarted > 0
      ? `${Math.round((stats.gamesWon / stats.gamesStarted) * 100)}%`
      : '—';
  const draw3Wins = stats.draw3Wins ?? 0;
  const draw1Wins = Math.max(0, stats.gamesWon - draw3Wins);
  const dailyStreak = computeDailyChallengeStreak(
    stats.completedDailyDates ?? [],
    todayStr ?? formatLocalDate()
  );
  const trackedWins = stats.trackedWinsCount ?? 0;
  const avgScore =
    trackedWins > 0 ? Math.round((stats.totalWinScore ?? 0) / trackedWins) : null;
  const avgTimeSeconds =
    trackedWins > 0
      ? Math.round((stats.totalWinSeconds ?? 0) / trackedWins)
      : null;
  const avgMoves =
    trackedWins > 0 ? Math.round((stats.totalWinMoves ?? 0) / trackedWins) : null;
  const recentWins = (stats.recentWins ?? []).slice(0, 5);
  const highScoreDate = formatShortRecordDate(stats.highScoreDate);
  const bestTimeDate = formatShortRecordDate(stats.bestTimeDate);
  const fewestMovesDate = formatShortRecordDate(stats.fewestMovesDate);
  const bestStreakDate = formatShortRecordDate(stats.bestStreakDate);
  const unlockedSet = new Set(stats.unlockedAchievements ?? []);
  const championSet = new Set(stats.championBadges ?? []);

  const handleConfirmReset = () => {
    if (Platform.OS === 'web') {
      const ok =
        typeof window !== 'undefined'
          ? window.confirm(
              'Reset all lifetime statistics, streaks, achievements, and Daily Challenge crowns?'
            )
          : true;
      if (ok) onResetStats();
      return;
    }
    Alert.alert(
      'Reset Statistics?',
      'This will permanently clear your wins, streaks, achievements, best times, and Daily Challenge crowns.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Reset', style: 'destructive', onPress: onResetStats },
      ]
    );
  };

  const showPrivacyOptions = isAdPrivacyOptionsRequired();

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
      onDismiss={onDismiss}
    >
      <View
        style={[
          styles.modalRoot,
          { backgroundColor: theme.tableGradient[1] },
        ]}
      >
        <SafeAreaView
          style={styles.safeArea}
          edges={
            Platform.OS === 'ios'
              ? ['left', 'right', 'bottom']
              : ['top', 'left', 'right', 'bottom']
          }
        >
          {/* Header */}
          <View
            style={[
              styles.headerWrap,
              {
                backgroundColor: theme.surface,
              },
            ]}
          >
            <View style={styles.header}>
              <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>
                {activeTab === 'stats' ? 'Stats & Badges' : 'Settings'}
              </Text>
              <Pressable
                onPress={onClose}
                hitSlop={8}
                style={[
                  styles.closeBtn,
                  { backgroundColor: theme.accent },
                ]}
              >
                <Text style={[styles.closeBtnText, { color: theme.accentText }]}>
                  Done
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Segmented Tab Switcher */}
          <View
            style={[
              styles.tabBarWrap,
              {
                backgroundColor: theme.surface,
                borderBottomColor: theme.surfaceBorder,
              },
            ]}
          >
            <View
              style={[
                styles.tabSegmented,
                { backgroundColor: theme.slotBg, borderColor: theme.surfaceBorder },
              ]}
            >
              {(
                [
                  { id: 'stats', label: '🏆 Stats & Badges' },
                  { id: 'settings', label: '⚙️ Settings' },
                ] as const
              ).map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <Pressable
                    key={tab.id}
                    onPress={() => handleSelectTab(tab.id)}
                    style={[
                      styles.tabBtn,
                      selected && { backgroundColor: theme.accent },
                    ]}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                  >
                    <Text
                      style={[
                        styles.tabBtnText,
                        { color: selected ? theme.accentText : theme.textSecondary },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
                      maxFontSizeMultiplier={1.15}
                    >
                      {tab.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {activeTab === 'stats' ? (
              <>
                {/* Studio Handle & Global Leaderboard Identity */}
                {identity && (
                  <>
                    <Text style={[styles.sectionHeader, { color: theme.accent }]}>
                      PLAYER PROFILE
                    </Text>
                    <View
                      style={[
                        styles.settingsCard,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.surfaceBorder,
                          marginBottom: 20,
                        },
                      ]}
                    >
                      <View style={styles.settingRow}>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[styles.settingTitle, { color: theme.textPrimary }]}
                            numberOfLines={1}
                          >
                            {identity.handle}
                          </Text>
                          <Text
                            style={[styles.settingSub, { color: theme.textMuted }]}
                          >
                            Anonymous leaderboard handle • No account needed
                          </Text>
                        </View>
                        <Pressable
                          onPress={onRerollHandle}
                          hitSlop={8}
                          style={({ pressed }) => [
                            styles.rerollPill,
                            {
                              backgroundColor: theme.accentSoft,
                              borderColor: theme.accent,
                              opacity: pressed ? 0.7 : 1,
                            },
                          ]}
                        >
                          <Text style={[styles.rerollPillText, { color: theme.accent }]}>
                            🎲 Reroll
                          </Text>
                        </Pressable>
                      </View>

                      <View
                        style={[
                          styles.divider,
                          { backgroundColor: theme.surfaceBorder },
                        ]}
                      />

                      <Pressable
                        onPress={onOpenLeaderboard}
                        style={({ pressed }) => [
                          styles.settingRow,
                          { opacity: pressed ? 0.7 : 1 },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[styles.settingTitle, { color: theme.textPrimary }]}
                          >
                            🌍 View Global Leaderboard
                          </Text>
                          <Text
                            style={[styles.settingSub, { color: theme.textMuted }]}
                          >
                            Daily &amp; Weekly Top 50 rankings and Champion badges
                          </Text>
                        </View>
                        <Text style={{ color: theme.accent, fontSize: 18, fontWeight: '700' }}>
                          ›
                        </Text>
                      </Pressable>
                    </View>
                  </>
                )}

                {/* All-Time Personal Bests */}
                <Text style={[styles.sectionHeader, { color: theme.accent }]}>
                  ALL-TIME RECORDS
                </Text>
                <View style={styles.statsGrid}>
                  <StatTile
                    icon="★"
                    label="High Score"
                    value={stats.highScore > 0 ? String(stats.highScore) : '—'}
                    sub={
                      stats.highScore > 0
                        ? highScoreDate
                          ? `Record • ${highScoreDate}`
                          : 'All-time best'
                        : 'Win a deal to set'
                    }
                    highlighted={stats.highScore > 0}
                    theme={theme}
                  />
                  <StatTile
                    icon="⚡"
                    label="Fastest Win"
                    value={
                      stats.bestTimeSeconds !== null
                        ? formatDuration(stats.bestTimeSeconds)
                        : '—'
                    }
                    sub={
                      stats.bestTimeSeconds !== null
                        ? bestTimeDate
                          ? `Min time • ${bestTimeDate}`
                          : 'All-time min time'
                        : 'No wins yet'
                    }
                    highlighted={stats.bestTimeSeconds !== null}
                    theme={theme}
                  />
                  <StatTile
                    icon="🎯"
                    label="Fewest Moves"
                    value={
                      stats.fewestMoves !== null ? String(stats.fewestMoves) : '—'
                    }
                    sub={
                      stats.fewestMoves !== null
                        ? fewestMovesDate
                          ? `Min moves • ${fewestMovesDate}`
                          : 'All-time min moves'
                        : 'No wins yet'
                    }
                    highlighted={stats.fewestMoves !== null}
                    theme={theme}
                  />
                  <StatTile
                    icon="🔥"
                    label="Best Streak"
                    value={stats.bestStreak > 0 ? String(stats.bestStreak) : '—'}
                    sub={
                      stats.bestStreak >= 2
                        ? stats.currentStreak === stats.bestStreak
                          ? 'Active all-time best!'
                          : bestStreakDate
                          ? `Current ${stats.currentStreak} • ${bestStreakDate}`
                          : `Current streak ${stats.currentStreak}`
                        : stats.bestStreak === 1
                        ? stats.currentStreak === 1
                          ? '1 win — win again!'
                          : 'Current streak 0'
                        : 'No streak yet'
                    }
                    highlighted={stats.bestStreak >= 2}
                    theme={theme}
                  />
                </View>

                {/* Lifetime Performance Breakdown */}
                <Text
                  style={[
                    styles.sectionHeader,
                    { color: theme.accent, marginTop: 22 },
                  ]}
                >
                  LIFETIME STATS
                </Text>
                <View style={styles.statsGrid}>
                  <StatTile
                    label="Games Won"
                    value={String(stats.gamesWon)}
                    sub={`${stats.gamesStarted} started`}
                    theme={theme}
                  />
                  <StatTile
                    label="Win Rate"
                    value={winRate}
                    sub={`Current streak ${stats.currentStreak}`}
                    theme={theme}
                  />
                  <StatTile
                    label="Daily Crowns"
                    value={String(stats.completedDailyDates.length)}
                    sub={
                      dailyStreak.current > 0
                        ? dailyStreak.best > dailyStreak.current
                          ? `${dailyStreak.current}d streak • Best ${dailyStreak.best}d`
                          : `${dailyStreak.current}-day streak`
                        : dailyStreak.best > 0
                        ? `Best ${dailyStreak.best}-day streak`
                        : 'No crowns yet'
                    }
                    theme={theme}
                  />
                  <StatTile
                    label="Draw Modes"
                    value={stats.gamesWon > 0 ? `${draw1Wins} / ${draw3Wins}` : '—'}
                    sub={
                      stats.gamesWon > 0
                        ? 'Draw 1 / Draw 3 wins'
                        : 'Draw 1 & Draw 3'
                    }
                    theme={theme}
                  />
                </View>

                {/* Win Averages (tracked from recent & future wins) */}
                {trackedWins > 0 && (
                  <>
                    <View style={styles.sectionHeaderRow}>
                      <Text
                        style={[
                          styles.sectionHeader,
                          { color: theme.accent, marginBottom: 0 },
                        ]}
                      >
                        WIN AVERAGES
                      </Text>
                      <Text
                        style={[
                          styles.sectionCounter,
                          { color: theme.textSecondary },
                        ]}
                      >
                        {trackedWins} tracked {trackedWins === 1 ? 'win' : 'wins'}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.avgStrip,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.surfaceBorder,
                        },
                      ]}
                    >
                      <View style={styles.avgCol}>
                        <Text
                          style={[styles.avgLabel, { color: theme.textMuted }]}
                        >
                          AVG SCORE
                        </Text>
                        <Text
                          style={[styles.avgVal, { color: theme.textPrimary }]}
                        >
                          {avgScore ?? '—'}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.avgDivider,
                          { backgroundColor: theme.surfaceBorder },
                        ]}
                      />
                      <View style={styles.avgCol}>
                        <Text
                          style={[styles.avgLabel, { color: theme.textMuted }]}
                        >
                          AVG TIME
                        </Text>
                        <Text
                          style={[styles.avgVal, { color: theme.textPrimary }]}
                        >
                          {avgTimeSeconds !== null
                            ? formatDuration(avgTimeSeconds)
                            : '—'}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.avgDivider,
                          { backgroundColor: theme.surfaceBorder },
                        ]}
                      />
                      <View style={styles.avgCol}>
                        <Text
                          style={[styles.avgLabel, { color: theme.textMuted }]}
                        >
                          AVG MOVES
                        </Text>
                        <Text
                          style={[styles.avgVal, { color: theme.textPrimary }]}
                        >
                          {avgMoves ?? '—'}
                        </Text>
                      </View>
                    </View>
                  </>
                )}

                {/* Recent Wins History */}
                {recentWins.length > 0 && (
                  <>
                    <View style={styles.sectionHeaderRow}>
                      <Text
                        style={[
                          styles.sectionHeader,
                          { color: theme.accent, marginBottom: 0 },
                        ]}
                      >
                        RECENT WINS
                      </Text>
                      <Text
                        style={[
                          styles.sectionCounter,
                          { color: theme.textSecondary },
                        ]}
                      >
                        Last {recentWins.length}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.settingsCard,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.surfaceBorder,
                        },
                      ]}
                    >
                      {recentWins.map((entry, idx) => {
                        const dateLabel =
                          formatShortRecordDate(entry.date) ?? entry.date;
                        const modeLabel =
                          entry.dealType === 'daily'
                            ? `👑 Daily · D${entry.drawMode}`
                            : `Draw ${entry.drawMode}`;
                        const brokenKeys = entry.recordsBroken ?? [];
                        const hasRecord = brokenKeys.length > 0;
                        const recordIcons = brokenKeys
                          .map((k) =>
                            k === 'score'
                              ? '★'
                              : k === 'time'
                              ? '⚡'
                              : k === 'moves'
                              ? '🎯'
                              : k === 'streak'
                              ? '🔥'
                              : '★'
                          )
                          .join('');
                        return (
                          <React.Fragment
                            key={`${entry.date}-${entry.seed}-${idx}`}
                          >
                            {idx > 0 && (
                              <View
                                style={[
                                  styles.divider,
                                  { backgroundColor: theme.surfaceBorder },
                                ]}
                              />
                            )}
                            <View style={styles.recentWinRow}>
                              <View style={{ flex: 1 }}>
                                <View style={styles.recentWinTop}>
                                  <Text
                                    style={[
                                      styles.recentWinMode,
                                      { color: theme.textPrimary },
                                    ]}
                                  >
                                    {modeLabel}
                                  </Text>
                                  <Text
                                    style={[
                                      styles.recentWinDate,
                                      { color: theme.textMuted },
                                    ]}
                                  >
                                    {dateLabel}
                                  </Text>
                                  {hasRecord && (
                                    <View
                                      style={[
                                        styles.pbMiniTag,
                                        { backgroundColor: theme.accentSoft },
                                      ]}
                                    >
                                      <Text
                                        style={[
                                          styles.pbMiniTagText,
                                          { color: theme.accent },
                                        ]}
                                      >
                                        {recordIcons || '★'} BEST
                                      </Text>
                                    </View>
                                  )}
                                </View>
                                <Text
                                  style={[
                                    styles.recentWinMetrics,
                                    { color: theme.textSecondary },
                                  ]}
                                >
                                  {entry.score} pts •{' '}
                                  {formatDuration(entry.timeSeconds)} •{' '}
                                  {entry.moves} moves
                                </Text>
                              </View>
                            </View>
                          </React.Fragment>
                        );
                      })}
                    </View>
                  </>
                )}

                {/* Achievements & Win-Streak Badges */}
                <View style={styles.sectionHeaderRow}>
                  <Text
                    style={[
                      styles.sectionHeader,
                      { color: theme.accent, marginBottom: 0 },
                    ]}
                  >
                    ACHIEVEMENTS
                  </Text>
                  <Text style={[styles.sectionCounter, { color: theme.textSecondary }]}>
                    {unlockedSet.size} / {ACHIEVEMENTS.length} Unlocked
                  </Text>
                </View>
                <View style={styles.badgesGrid}>
                  {ACHIEVEMENTS.map((badge) => {
                    const earned = unlockedSet.has(badge.id);
                    return (
                      <View
                        key={badge.id}
                        style={[
                          styles.badgeTile,
                          {
                            backgroundColor: theme.surface,
                            borderColor: earned ? theme.accent : theme.surfaceBorder,
                            opacity: earned ? 1 : 0.56,
                          },
                        ]}
                      >
                        <View style={styles.badgeTopRow}>
                          <Text style={styles.badgeIcon}>
                            {earned ? badge.icon : '🔒'}
                          </Text>
                          {earned && (
                            <Text
                              style={[
                                styles.badgeEarnedTag,
                                {
                                  color: theme.accent,
                                  backgroundColor: theme.accentSoft,
                                },
                              ]}
                            >
                              EARNED
                            </Text>
                          )}
                        </View>
                        <Text
                          style={[styles.badgeTitle, { color: theme.textPrimary }]}
                          numberOfLines={1}
                        >
                          {badge.title}
                        </Text>
                        <Text
                          style={[styles.badgeDesc, { color: theme.textMuted }]}
                          numberOfLines={2}
                        >
                          {badge.description}
                        </Text>
                      </View>
                    );
                  })}
                </View>

                {/* Global Champion Badges */}
                <View style={styles.sectionHeaderRow}>
                  <Text
                    style={[
                      styles.sectionHeader,
                      { color: theme.accent, marginBottom: 0 },
                    ]}
                  >
                    GLOBAL CHAMPION BADGES
                  </Text>
                  <Text style={[styles.sectionCounter, { color: theme.textSecondary }]}>
                    {championSet.size} / {CHAMPION_BADGES.length} Earned
                  </Text>
                </View>
                <View style={styles.badgesGrid}>
                  {CHAMPION_BADGES.map((badge) => {
                    const earned = championSet.has(badge.id);
                    return (
                      <View
                        key={badge.id}
                        style={[
                          styles.badgeTile,
                          {
                            backgroundColor: theme.surface,
                            borderColor: earned ? theme.accent : theme.surfaceBorder,
                            opacity: earned ? 1 : 0.56,
                          },
                        ]}
                      >
                        <View style={styles.badgeTopRow}>
                          <Text style={styles.badgeIcon}>
                            {earned ? badge.icon : '🔒'}
                          </Text>
                          {earned && (
                            <Text
                              style={[
                                styles.badgeEarnedTag,
                                {
                                  color: theme.accent,
                                  backgroundColor: theme.accentSoft,
                                },
                              ]}
                            >
                              EARNED
                            </Text>
                          )}
                        </View>
                        <Text
                          style={[styles.badgeTitle, { color: theme.textPrimary }]}
                          numberOfLines={1}
                        >
                          {badge.title}
                        </Text>
                        <Text
                          style={[styles.badgeDesc, { color: theme.textMuted }]}
                          numberOfLines={2}
                        >
                          {badge.description}
                        </Text>
                      </View>
                    );
                  })}
                </View>

                {/* Reset Stats */}
                {stats.gamesStarted > 0 && (
                  <Pressable onPress={handleConfirmReset} style={styles.resetBtn}>
                    <Text style={[styles.resetText, { color: theme.textMuted }]}>
                      Reset Lifetime Statistics
                    </Text>
                  </Pressable>
                )}
              </>
            ) : (
              <>
                {/* Appearance Shortcut (lives cleanly in StyleModal) */}
                <Text style={[styles.sectionHeader, { color: theme.accent }]}>
                  APPEARANCE
                </Text>
                <View
                  style={[
                    styles.settingsCard,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.surfaceBorder,
                      marginBottom: 20,
                    },
                  ]}
                >
                  <Pressable
                    onPress={onOpenStyle}
                    style={({ pressed }) => [
                      styles.settingRow,
                      { opacity: pressed ? 0.7 : 1 },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.settingTitle, { color: theme.textPrimary }]}
                      >
                        🎨 Deck &amp; Table Style
                      </Text>
                      <Text
                        style={[styles.settingSub, { color: theme.textMuted }]}
                      >
                        Card faces, backs, 4-color suits &amp; table felt
                      </Text>
                    </View>
                    <Text style={{ color: theme.accent, fontSize: 18, fontWeight: '700' }}>
                      ›
                    </Text>
                  </Pressable>
                </View>

                {/* Gameplay Preferences */}
                <Text style={[styles.sectionHeader, { color: theme.accent }]}>
                  GAMEPLAY RULES
                </Text>
                <View
                  style={[
                    styles.settingsCard,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.surfaceBorder,
                    },
                  ]}
                >
                  <View style={styles.settingRow}>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.settingTitle, { color: theme.textPrimary }]}
                      >
                        Default Draw Mode
                      </Text>
                      <Text
                        style={[styles.settingSub, { color: theme.textMuted }]}
                      >
                        Applies when starting your next deal
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.segmented,
                        {
                          backgroundColor: theme.slotBg,
                          borderColor: theme.surfaceBorder,
                        },
                      ]}
                    >
                      {([1, 3] as DrawMode[]).map((m) => {
                        const selected = settings.drawMode === m;
                        return (
                          <Pressable
                            key={m}
                            onPress={() => onUpdateSettings({ drawMode: m })}
                            style={[
                              styles.segOption,
                              selected && { backgroundColor: theme.accent },
                            ]}
                          >
                            <Text
                              style={[
                                styles.segText,
                                {
                                  color: selected
                                    ? theme.accentText
                                    : theme.textSecondary,
                                },
                              ]}
                            >
                              Draw {m}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>

                  <View
                    style={[
                      styles.divider,
                      { backgroundColor: theme.surfaceBorder },
                    ]}
                  />

                  <View style={styles.settingRow}>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.settingTitle, { color: theme.textPrimary }]}
                      >
                        Left-Handed Layout
                      </Text>
                      <Text
                        style={[styles.settingSub, { color: theme.textMuted }]}
                      >
                        Moves Stock &amp; Waste to the right, Foundations to the left
                      </Text>
                    </View>
                    <Switch
                      value={settings.leftHanded ?? false}
                      onValueChange={(val) =>
                        onUpdateSettings({ leftHanded: val })
                      }
                      trackColor={{ false: '#64748B', true: theme.accent }}
                    />
                  </View>

                  <View
                    style={[
                      styles.divider,
                      { backgroundColor: theme.surfaceBorder },
                    ]}
                  />

                  <View style={styles.settingRow}>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.settingTitle, { color: theme.textPrimary }]}
                      >
                        Show Score &amp; Timer
                      </Text>
                      <Text
                        style={[styles.settingSub, { color: theme.textMuted }]}
                      >
                        Turn off for relaxed Zen Mode
                      </Text>
                    </View>
                    <Switch
                      value={settings.showTimerAndScore ?? true}
                      onValueChange={(val) =>
                        onUpdateSettings({ showTimerAndScore: val })
                      }
                      trackColor={{ false: '#64748B', true: theme.accent }}
                    />
                  </View>

                  <View
                    style={[
                      styles.divider,
                      { backgroundColor: theme.surfaceBorder },
                    ]}
                  />

                  <View style={styles.settingRow}>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.settingTitle, { color: theme.textPrimary }]}
                      >
                        Auto-Stack Safe Cards
                      </Text>
                      <Text
                        style={[styles.settingSub, { color: theme.textMuted }]}
                      >
                        After you send a card to a Foundation, auto-stack other safe cards
                      </Text>
                    </View>
                    <Switch
                      value={settings.autoFoundationEnabled ?? true}
                      onValueChange={(val) =>
                        onUpdateSettings({ autoFoundationEnabled: val })
                      }
                      trackColor={{ false: '#64748B', true: theme.accent }}
                    />
                  </View>

                  <View
                    style={[
                      styles.divider,
                      { backgroundColor: theme.surfaceBorder },
                    ]}
                  />

                  <View style={styles.settingRow}>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.settingTitle, { color: theme.textPrimary }]}
                      >
                        Pretty Stack
                      </Text>
                      <Text
                        style={[styles.settingSub, { color: theme.textMuted }]}
                      >
                        Alternate Foundation piles Red · Black · Red · Black
                      </Text>
                    </View>
                    <Switch
                      value={settings.prettyStackEnabled ?? false}
                      onValueChange={(val) =>
                        onUpdateSettings({ prettyStackEnabled: val })
                      }
                      trackColor={{ false: '#64748B', true: theme.accent }}
                    />
                  </View>

                  <View
                    style={[
                      styles.divider,
                      { backgroundColor: theme.surfaceBorder },
                    ]}
                  />

                  <View style={styles.settingRow}>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.settingTitle, { color: theme.textPrimary }]}
                      >
                        Victory Card Cascade
                      </Text>
                      <Text
                        style={[styles.settingSub, { color: theme.textMuted }]}
                      >
                        Classic falling card celebration when you win
                      </Text>
                    </View>
                    <Switch
                      value={settings.victoryCascadeEnabled ?? true}
                      onValueChange={(val) =>
                        onUpdateSettings({ victoryCascadeEnabled: val })
                      }
                      trackColor={{ false: '#64748B', true: theme.accent }}
                    />
                  </View>

                  {Platform.OS !== 'web' && (
                    <>
                      <View
                        style={[
                          styles.divider,
                          { backgroundColor: theme.surfaceBorder },
                        ]}
                      />

                      <View style={styles.settingRow}>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[styles.settingTitle, { color: theme.textPrimary }]}
                          >
                            Daily Streak Reminder
                          </Text>
                          <Text
                            style={[styles.settingSub, { color: theme.textMuted }]}
                          >
                            Gentle 7:00 PM local reminder for the Daily Challenge
                          </Text>
                        </View>
                        <Switch
                          value={settings.dailyReminderEnabled ?? false}
                          onValueChange={onToggleDailyReminder}
                          trackColor={{ false: '#64748B', true: theme.accent }}
                        />
                      </View>
                    </>
                  )}

                  <View
                    style={[
                      styles.divider,
                      { backgroundColor: theme.surfaceBorder },
                    ]}
                  />

                  <View style={styles.settingRow}>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.settingTitle, { color: theme.textPrimary }]}
                      >
                        Tactile Haptics
                      </Text>
                      <Text
                        style={[styles.settingSub, { color: theme.textMuted }]}
                      >
                        Subtle vibration when snapping cards
                      </Text>
                    </View>
                    <Switch
                      value={settings.hapticsEnabled}
                      onValueChange={(val) =>
                        onUpdateSettings({ hapticsEnabled: val })
                      }
                      trackColor={{ false: '#64748B', true: theme.accent }}
                    />
                  </View>

                  {Platform.OS !== 'web' && (
                    <>
                      <View
                        style={[
                          styles.divider,
                          { backgroundColor: theme.surfaceBorder },
                        ]}
                      />

                      <View style={styles.settingRow}>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[styles.settingTitle, { color: theme.textPrimary }]}
                          >
                            Card Sound Effects
                          </Text>
                          <Text
                            style={[styles.settingSub, { color: theme.textMuted }]}
                          >
                            Soft tactile audio — respects Silent Switch &amp; music
                          </Text>
                        </View>
                        <Switch
                          value={settings.soundEnabled ?? true}
                          onValueChange={(val) =>
                            onUpdateSettings({ soundEnabled: val })
                          }
                          trackColor={{ false: '#64748B', true: theme.accent }}
                        />
                      </View>
                    </>
                  )}
                </View>

                {/* Feedback & Support */}
                <Text
                  style={[
                    styles.sectionHeader,
                    { color: theme.accent, marginTop: 22 },
                  ]}
                >
                  FEEDBACK &amp; SUPPORT
                </Text>
                <View
                  style={[
                    styles.settingsCard,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.surfaceBorder,
                    },
                  ]}
                >
                  <Pressable
                    onPress={onOpenFeedback}
                    style={({ pressed }) => [
                      styles.settingRow,
                      { opacity: pressed ? 0.7 : 1 },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.settingTitle, { color: theme.textPrimary }]}
                      >
                        💬 Send Feedback or Report a Bug
                      </Text>
                      <Text
                        style={[styles.settingSub, { color: theme.textMuted }]}
                      >
                        Ideas, bugs, or requests — sent right inside the app
                      </Text>
                    </View>
                    <Text style={{ color: theme.accent, fontSize: 18, fontWeight: '700' }}>
                      ›
                    </Text>
                  </Pressable>

                  <View
                    style={[
                      styles.divider,
                      { backgroundColor: theme.surfaceBorder },
                    ]}
                  />

                  <Pressable
                    onPress={() =>
                      void openStoreReviewPage({
                        iosAppId: '6843199668',
                        androidPackage: 'com.gamerboy.solitaire',
                      })
                    }
                    style={({ pressed }) => [
                      styles.settingRow,
                      { opacity: pressed ? 0.7 : 1 },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.settingTitle, { color: theme.textPrimary }]}
                      >
                        ★ Rate GB Solitaire
                      </Text>
                      <Text
                        style={[styles.settingSub, { color: theme.textMuted }]}
                      >
                        Reviews help other players discover GB Solitaire
                      </Text>
                    </View>
                    <Text style={{ color: theme.accent, fontSize: 18, fontWeight: '700' }}>
                      ›
                    </Text>
                  </Pressable>

                  {showPrivacyOptions && (
                    <>
                      <View
                        style={[
                          styles.divider,
                          { backgroundColor: theme.surfaceBorder },
                        ]}
                      />
                      <Pressable
                        onPress={() => {
                          trackFeatureEvent('gb-solitaire', 'privacy_options');
                          void showAdPrivacyOptionsForm();
                        }}
                        style={({ pressed }) => [
                          styles.settingRow,
                          { opacity: pressed ? 0.7 : 1 },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[styles.settingTitle, { color: theme.textPrimary }]}
                          >
                            🛡️ Ad Privacy Options
                          </Text>
                          <Text
                            style={[styles.settingSub, { color: theme.textMuted }]}
                          >
                            Manage your consent preferences for banner ads
                          </Text>
                        </View>
                        <Text style={{ color: theme.accent, fontSize: 18, fontWeight: '700' }}>
                          ›
                        </Text>
                      </Pressable>
                    </>
                  )}

                  <View
                    style={[
                      styles.divider,
                      { backgroundColor: theme.surfaceBorder },
                    ]}
                  />

                  <Pressable
                    onPress={() =>
                      void Linking.openURL(
                        'https://mattbriselli.github.io/GamerBoy/privacy-policy.html'
                      )
                    }
                    style={({ pressed }) => [
                      styles.settingRow,
                      { opacity: pressed ? 0.7 : 1 },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.settingTitle, { color: theme.textPrimary }]}
                      >
                        📄 Privacy Policy
                      </Text>
                      <Text
                        style={[styles.settingSub, { color: theme.textMuted }]}
                      >
                        How leaderboards, feedback, and ads handle data
                      </Text>
                    </View>
                    <Text style={{ color: theme.accent, fontSize: 18, fontWeight: '700' }}>
                      ›
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.versionFooter}>
                  <Text style={[styles.versionText, { color: theme.textMuted }]}>
                    GB Solitaire v{appVersion}
                  </Text>
                </View>
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

function StatTile({
  icon,
  label,
  value,
  sub,
  highlighted = false,
  theme,
}: {
  icon?: string;
  label: string;
  value: string;
  sub: string;
  highlighted?: boolean;
  theme: AppTheme;
}) {
  return (
    <View
      style={[
        styles.statTile,
        {
          backgroundColor: theme.surface,
          borderColor: highlighted ? theme.accent : theme.surfaceBorder,
        },
      ]}
    >
      <View style={styles.statLabelRow}>
        <Text
          style={[
            styles.statLabel,
            { color: highlighted ? theme.accent : theme.textMuted },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.85}
          maxFontSizeMultiplier={1.2}
        >
          {icon ? `${icon} ` : ''}
          {label}
        </Text>
      </View>
      <Text
        style={[styles.statValue, { color: theme.textPrimary }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        maxFontSizeMultiplier={1.2}
      >
        {value}
      </Text>
      <Text
        style={[styles.statSub, { color: theme.textSecondary }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
        maxFontSizeMultiplier={1.2}
      >
        {sub}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  headerWrap: {
    width: '100%',
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    maxWidth: 500,
    width: '100%',
    alignSelf: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  closeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  closeBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  tabBarWrap: {
    paddingHorizontal: 18,
    paddingTop: 4,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabSegmented: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 3,
    maxWidth: 500,
    width: '100%',
    alignSelf: 'center',
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 9,
  },
  tabBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  scrollContent: {
    padding: 18,
    paddingBottom: 28,
    maxWidth: 500,
    width: '100%',
    alignSelf: 'center',
  },
  sectionHeader: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 10,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  statTile: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
  },
  statLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  statValue: {
    fontSize: 24,
    fontWeight: '900',
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  statSub: {
    fontSize: 11,
    marginTop: 2,
  },
  avgStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  avgCol: {
    flex: 1,
    alignItems: 'center',
  },
  avgDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
  },
  avgLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  avgVal: {
    fontSize: 17,
    fontWeight: '900',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  recentWinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  recentWinTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 7,
  },
  recentWinMode: {
    fontSize: 13,
    fontWeight: '800',
  },
  recentWinDate: {
    fontSize: 11,
    fontWeight: '600',
  },
  pbMiniTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  pbMiniTagText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  recentWinMetrics: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 3,
    fontVariant: ['tabular-nums'],
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 22,
    marginBottom: 10,
  },
  sectionCounter: {
    fontSize: 11,
    fontWeight: '700',
  },
  badgesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  badgeTile: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 12,
    borderWidth: 1,
    padding: 11,
  },
  badgeTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  badgeIcon: {
    fontSize: 20,
  },
  badgeEarnedTag: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
  },
  badgeTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  badgeDesc: {
    fontSize: 11,
    marginTop: 2,
    lineHeight: 14,
  },
  settingsCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  settingTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  settingSub: {
    fontSize: 11,
    marginTop: 2,
  },
  segmented: {
    flexDirection: 'row',
    borderRadius: 8,
    borderWidth: 1,
    padding: 2,
  },
  segOption: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 6,
  },
  segText: {
    fontSize: 12,
    fontWeight: '800',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 12,
  },
  resetBtn: {
    marginTop: 22,
    alignItems: 'center',
    paddingVertical: 10,
  },
  resetText: {
    fontSize: 12,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  rerollPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
  },
  rerollPillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  versionFooter: {
    alignItems: 'center',
    marginTop: 18,
    marginBottom: 8,
    paddingVertical: 6,
  },
  versionText: {
    fontSize: 11,
    fontWeight: '600',
    opacity: 0.65,
  },
});
