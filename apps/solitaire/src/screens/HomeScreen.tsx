import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PlayingCard } from '@gamerboy/card-kit';
import {
  AppTheme,
  formatLocalDate,
} from '@gamerboy/core';
import { formatDuration } from '../components/TopHud';
import { ACHIEVEMENTS } from '../engine/achievements';
import { Card, DrawMode, GameState } from '../engine/types';
import { PlayerStats, UserSettings } from '../storage/persistence';

export interface HomeScreenProps {
  theme: AppTheme;
  settings: UserSettings;
  stats: PlayerStats;
  todayStr?: string;
  playerHandle?: string;
  savedGame: GameState | null;
  onResumeGame: () => void;
  onStartWinningDeal: () => void;
  onStartStandardDeal: () => void;
  onOpenDailyChallenge: () => void;
  onOpenLeaderboard: () => void;
  onOpenStyle: () => void;
  onOpenStats: () => void;
  onOpenSettings: () => void;
  onOpenFeedback: () => void;
  onChangeDrawMode: (mode: DrawMode) => void;
}

const HERO_BACK: Card = {
  id: 'hero-back',
  suit: 'clubs',
  rank: 1,
  color: 'black',
  faceUp: false,
};

const HERO_SPADE: Card = {
  id: 'hero-s1',
  suit: 'spades',
  rank: 1,
  color: 'black',
  faceUp: true,
};

const HERO_HEART: Card = {
  id: 'hero-h13',
  suit: 'hearts',
  rank: 13,
  color: 'red',
  faceUp: true,
};

export function HomeScreen({
  theme,
  settings,
  stats,
  todayStr: todayStrProp,
  playerHandle,
  savedGame,
  onResumeGame,
  onStartWinningDeal,
  onStartStandardDeal,
  onOpenDailyChallenge,
  onOpenLeaderboard,
  onOpenStyle,
  onOpenStats,
  onOpenSettings,
  onOpenFeedback,
  onChangeDrawMode,
}: HomeScreenProps) {
  const todayStr = todayStrProp ?? formatLocalDate();
  const isTodayCompleted = stats.completedDailyDates.includes(todayStr);

  return (
    <LinearGradient colors={theme.tableGradient} style={styles.gradient}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Top Utility Bar: Style & Settings */}
          <View style={styles.topUtilityRow}>
            <Pressable
              onPress={onOpenStyle}
              style={({ pressed }) => [
                styles.settingsChip,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.surfaceBorder,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Customize card faces, backs, and table felt"
            >
              <Text style={styles.settingsChipIcon}>🎨</Text>
              <Text style={[styles.settingsChipText, { color: theme.textPrimary }]}>
                Style
              </Text>
            </Pressable>
            <Pressable
              onPress={onOpenSettings}
              style={({ pressed }) => [
                styles.settingsChip,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.surfaceBorder,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Open Settings"
            >
              <Text style={styles.settingsChipIcon}>⚙️</Text>
              <Text style={[styles.settingsChipText, { color: theme.textPrimary }]}>
                Settings
              </Text>
            </Pressable>
          </View>

          {/* Brand Header & Hero Cards (tappable to customize Deck & Style) */}
          <View style={styles.heroSection}>
            <Pressable
              onPress={onOpenStyle}
              style={({ pressed }) => [
                styles.heroCardsCluster,
                { opacity: pressed ? 0.85 : 1 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Preview and customize card face and back"
            >
              <View style={{ transform: [{ rotate: '-15deg' }, { translateX: 14 }, { translateY: 4 }] }}>
                <PlayingCard card={HERO_BACK} width={50} height={70} theme={theme} />
              </View>
              <View style={{ transform: [{ rotate: '-2deg' }, { translateY: -2 }], zIndex: 2 }}>
                <PlayingCard card={HERO_SPADE} width={52} height={74} theme={theme} />
              </View>
              <View style={{ transform: [{ rotate: '12deg' }, { translateX: -14 }, { translateY: 4 }], zIndex: 3 }}>
                <PlayingCard card={HERO_HEART} width={52} height={74} theme={theme} />
              </View>
            </Pressable>

            <Text style={[styles.brandEyebrow, { color: theme.accent }]}>
              GAMERBOY STUDIO
            </Text>
            <Text style={[styles.brandTitle, { color: theme.textPrimary }]}>
              Solitaire
            </Text>
          </View>

          {/* Resume Active Game Card */}
          {savedGame && !savedGame.isWon && (
            <Pressable
              onPress={onResumeGame}
              style={({ pressed }) => [
                styles.resumeCard,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.accent,
                  opacity: pressed ? 0.9 : 1,
                },
              ]}
            >
              <View style={styles.resumeHeader}>
                <Text style={[styles.resumeBadge, { color: theme.accent }]}>
                  ● IN PROGRESS
                </Text>
                <Text style={[styles.resumeMeta, { color: theme.textSecondary }]}>
                  {savedGame.dealType === 'daily'
                    ? `DAILY • DRAW ${savedGame.drawMode}`
                    : savedGame.dealType === 'standard'
                    ? `RANDOM • DRAW ${savedGame.drawMode}`
                    : `DRAW ${savedGame.drawMode}`}
                </Text>
              </View>
              <View style={styles.resumeRow}>
                <View style={{ flex: 1, marginRight: 10 }}>
                  <Text style={[styles.resumeTitle, { color: theme.textPrimary }]}>
                    Continue Game
                  </Text>
                  <Text style={[styles.resumeSub, { color: theme.textMuted }]}>
                    Score {savedGame.score} • {savedGame.moves}{' '}
                    {savedGame.moves === 1 ? 'move' : 'moves'} •{' '}
                    {formatDuration(savedGame.elapsedSeconds)}
                  </Text>
                </View>
                <View
                  style={[styles.resumePlayPill, { backgroundColor: theme.accent }]}
                >
                  <Text style={[styles.resumePlayText, { color: theme.accentText }]}>
                    Resume ›
                  </Text>
                </View>
              </View>
            </Pressable>
          )}

          {/* Primary Play CTAs */}
          <View style={styles.actionsStack}>
            <Pressable
              onPress={onStartWinningDeal}
              style={({ pressed }) => [
                styles.primaryCta,
                {
                  backgroundColor: theme.accent,
                  opacity: pressed ? 0.9 : 1,
                },
              ]}
            >
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={[styles.primaryCtaTitle, { color: theme.accentText }]}>
                  ✦ New Game
                </Text>
                <Text
                  style={[
                    styles.primaryCtaSub,
                    { color: theme.accentText, opacity: 0.8 },
                  ]}
                >
                  Guaranteed solvable • Draw {settings.drawMode}
                </Text>
              </View>
              <Text style={[styles.ctaChevron, { color: theme.accentText }]}>›</Text>
            </Pressable>

            {/* Compact inline Draw Mode toggle */}
            <View
              style={[
                styles.drawModeBar,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.surfaceBorder,
                },
              ]}
            >
              <Text style={[styles.prefLabel, { color: theme.textSecondary }]}>
                Draw Mode
              </Text>
              <View
                style={[
                  styles.segmentedGroup,
                  { backgroundColor: theme.slotBg, borderColor: theme.surfaceBorder },
                ]}
              >
                {([1, 3] as DrawMode[]).map((mode) => {
                  const active = settings.drawMode === mode;
                  return (
                    <Pressable
                      key={mode}
                      onPress={() => onChangeDrawMode(mode)}
                      style={[
                        styles.segmentBtn,
                        active && { backgroundColor: theme.accent },
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentText,
                          { color: active ? theme.accentText : theme.textSecondary },
                        ]}
                      >
                        Draw {mode}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Daily Challenge Card */}
            <Pressable
              onPress={onOpenDailyChallenge}
              style={({ pressed }) => [
                styles.secondaryCard,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.surfaceBorder,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <View style={styles.cardLeftRow}>
                <View
                  style={[
                    styles.iconCircle,
                    { backgroundColor: theme.accentSoft },
                  ]}
                >
                  <Text style={{ fontSize: 20 }}>👑</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                    Daily Challenge
                  </Text>
                  <Text style={[styles.cardSubtitle, { color: theme.textSecondary }]}>
                    {isTodayCompleted
                      ? `Today's crown earned (${stats.completedDailyDates.length} total)`
                      : "Play today's board"}
                  </Text>
                </View>
                <View
                  style={[
                    styles.statusTag,
                    {
                      backgroundColor: isTodayCompleted
                        ? `${theme.success}25`
                        : theme.accentSoft,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusTagText,
                      { color: isTodayCompleted ? theme.success : theme.accent },
                    ]}
                  >
                    {isTodayCompleted ? 'CROWNED' : 'PLAY'}
                  </Text>
                </View>
              </View>
            </Pressable>

            {/* Global Leaderboard Card */}
            <Pressable
              onPress={onOpenLeaderboard}
              style={({ pressed }) => [
                styles.secondaryCard,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.surfaceBorder,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <View style={styles.cardLeftRow}>
                <View
                  style={[
                    styles.iconCircle,
                    { backgroundColor: theme.accentSoft },
                  ]}
                >
                  <Text style={{ fontSize: 20 }}>🌍</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                    Global Leaderboard
                  </Text>
                  <Text style={[styles.cardSubtitle, { color: theme.textSecondary }]}>
                    {playerHandle
                      ? `Playing as ${playerHandle}${
                          (stats.championBadges?.length ?? 0) > 0
                            ? ` • ${stats.championBadges.length} champion ${
                                stats.championBadges.length === 1 ? 'badge' : 'badges'
                              }`
                            : ''
                        }`
                      : 'Daily & Weekly Top 50 standings'}
                  </Text>
                </View>
                <View
                  style={[
                    styles.statusTag,
                    { backgroundColor: theme.accentSoft },
                  ]}
                >
                  <Text style={[styles.statusTagText, { color: theme.accent }]}>
                    RANKS
                  </Text>
                </View>
              </View>
            </Pressable>

            {/* Compact All-Time Bests Strip (shown once the player has at least 1 win) */}
            {stats.gamesWon > 0 && (
              <Pressable
                onPress={onOpenStats}
                style={({ pressed }) => [
                  styles.bestsStrip,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.surfaceBorder,
                    opacity: pressed ? 0.82 : 1,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="View all-time personal bests and statistics"
              >
                <View style={styles.bestsStripHeader}>
                  <Text style={[styles.bestsStripEyebrow, { color: theme.accent }]}>
                    ★ ALL-TIME BESTS
                  </Text>
                  <Text style={[styles.bestsStripLink, { color: theme.textMuted }]}>
                    Stats ›
                  </Text>
                </View>
                <View style={styles.bestsMetricsRow}>
                  <View style={styles.bestMetricCell}>
                    <Text
                      style={[styles.bestMetricVal, { color: theme.textPrimary }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                      maxFontSizeMultiplier={1.15}
                    >
                      {stats.highScore > 0 ? stats.highScore : '—'}
                    </Text>
                    <Text
                      style={[styles.bestMetricLabel, { color: theme.textMuted }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
                      maxFontSizeMultiplier={1.15}
                    >
                      HIGH SCORE
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.bestMetricDivider,
                      { backgroundColor: theme.surfaceBorder },
                    ]}
                  />
                  <View style={styles.bestMetricCell}>
                    <Text
                      style={[styles.bestMetricVal, { color: theme.textPrimary }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                      maxFontSizeMultiplier={1.15}
                    >
                      {stats.bestTimeSeconds !== null
                        ? formatDuration(stats.bestTimeSeconds)
                        : '—'}
                    </Text>
                    <Text
                      style={[styles.bestMetricLabel, { color: theme.textMuted }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
                      maxFontSizeMultiplier={1.15}
                    >
                      MIN TIME
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.bestMetricDivider,
                      { backgroundColor: theme.surfaceBorder },
                    ]}
                  />
                  <View style={styles.bestMetricCell}>
                    <Text
                      style={[styles.bestMetricVal, { color: theme.textPrimary }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                      maxFontSizeMultiplier={1.15}
                    >
                      {stats.fewestMoves !== null ? stats.fewestMoves : '—'}
                    </Text>
                    <Text
                      style={[styles.bestMetricLabel, { color: theme.textMuted }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
                      maxFontSizeMultiplier={1.15}
                    >
                      MIN MOVES
                    </Text>
                  </View>
                </View>
              </Pressable>
            )}

            {/* Classic Shuffle + Stats Row */}
            <View style={styles.splitRow}>
              <Pressable
                onPress={onStartStandardDeal}
                style={({ pressed }) => [
                  styles.halfCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.surfaceBorder,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text style={{ fontSize: 20 }}>🃏</Text>
                <Text style={[styles.halfCardTitle, { color: theme.textPrimary }]}>
                  Random Shuffle
                </Text>
                <Text style={[styles.halfCardSub, { color: theme.textMuted }]}>
                  True deck odds
                </Text>
              </Pressable>

              <Pressable
                onPress={onOpenStats}
                style={({ pressed }) => [
                  styles.halfCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.surfaceBorder,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text style={{ fontSize: 20 }}>🏆</Text>
                <Text style={[styles.halfCardTitle, { color: theme.textPrimary }]}>
                  Stats &amp; Badges
                </Text>
                <Text style={[styles.halfCardSub, { color: theme.textMuted }]}>
                  {stats.gamesWon} {stats.gamesWon === 1 ? 'win' : 'wins'} •{' '}
                  {stats.unlockedAchievements?.length ?? 0}/{ACHIEVEMENTS.length}{' '}
                  badges
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Subtle Feedback Footer */}
          <Pressable
            onPress={onOpenFeedback}
            style={({ pressed }) => [
              styles.feedbackFooter,
              { opacity: pressed ? 0.65 : 0.85 },
            ]}
          >
            <Text style={[styles.feedbackFooterText, { color: theme.textMuted }]}>
              💬 Send Feedback or Report a Bug
            </Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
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
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 20,
    maxWidth: 500,
    width: '100%',
    alignSelf: 'center',
  },
  topUtilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  settingsChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  settingsChipIcon: {
    fontSize: 14,
  },
  settingsChipText: {
    fontSize: 13,
    fontWeight: '700',
  },
  heroSection: {
    alignItems: 'center',
    marginBottom: 16,
  },
  heroCardsCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  brandEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
  },
  brandTitle: {
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: -0.8,
    marginTop: 1,
  },
  resumeCard: {
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 15,
    marginBottom: 14,
  },
  resumeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  resumeBadge: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  resumeMeta: {
    fontSize: 10,
    fontWeight: '700',
  },
  resumeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  resumeTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  resumeSub: {
    fontSize: 12,
    marginTop: 2,
  },
  resumePlayPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  resumePlayText: {
    fontSize: 13,
    fontWeight: '800',
  },
  actionsStack: {
    gap: 10,
  },
  primaryCta: {
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 5,
  },
  primaryCtaTitle: {
    fontSize: 18,
    fontWeight: '900',
  },
  primaryCtaSub: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  ctaChevron: {
    fontSize: 26,
    fontWeight: '700',
  },
  secondaryCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  cardLeftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  cardSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  statusTag: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  statusTagText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  splitRow: {
    flexDirection: 'row',
    gap: 12,
  },
  bestsStrip: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  bestsStripHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  bestsStripEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  bestsStripLink: {
    fontSize: 11,
    fontWeight: '700',
  },
  bestsMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  bestMetricCell: {
    flex: 1,
    alignItems: 'center',
  },
  bestMetricDivider: {
    width: StyleSheet.hairlineWidth,
    height: 24,
  },
  bestMetricVal: {
    fontSize: 16,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  bestMetricLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginTop: 2,
  },
  halfCard: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  halfCardTitle: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 8,
  },
  halfCardSub: {
    fontSize: 12,
    marginTop: 2,
  },
  drawModeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  prefLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  segmentedGroup: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    padding: 2,
  },
  segmentBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '800',
  },
  feedbackFooter: {
    marginTop: 14,
    paddingVertical: 8,
    alignItems: 'center',
  },
  feedbackFooterText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
