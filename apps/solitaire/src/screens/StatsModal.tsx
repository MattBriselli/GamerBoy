import React, { useRef, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, PlayingCard } from '@gamerboy/card-kit';
import {
  AppTheme,
  CARD_BACK_LIST,
  CARD_FACE_LIST,
  CardBackId,
  CardFaceId,
  CHAMPION_BADGES,
  openStoreReviewPage,
  PlayerIdentity,
  resolveTheme,
  THEME_LIST,
  ThemeId,
  trackFeatureEvent,
} from '@gamerboy/core';
import {
  isAdPrivacyOptionsRequired,
  showAdPrivacyOptionsForm,
} from '@gamerboy/monetization';
import { formatDuration } from '../components/TopHud';
import { ACHIEVEMENTS } from '../engine/achievements';
import { DrawMode } from '../engine/types';
import { PlayerStats, UserSettings } from '../storage/persistence';

const SAMPLE_BACK_CARD: Card = {
  id: 'settings-sample-back',
  suit: 'spades',
  rank: 1,
  color: 'black',
  faceUp: false,
};

const SAMPLE_FACE_CARD: Card = {
  id: 'settings-sample-face',
  suit: 'hearts',
  rank: 12,
  color: 'red',
  faceUp: true,
};

export interface StatsModalProps {
  visible: boolean;
  theme: AppTheme;
  settings: UserSettings;
  stats: PlayerStats;
  identity: PlayerIdentity | null;
  appVersion?: string;
  onClose: () => void;
  onDismiss?: () => void;
  onOpenLeaderboard: () => void;
  onRerollHandle: () => void;
  onOpenFeedback: () => void;
  onToggleDailyReminder: (enabled: boolean) => void;
  onUpdateSettings: (partial: Partial<UserSettings>) => void;
  onResetStats: () => void;
}

export function StatsModal({
  visible,
  theme,
  settings,
  stats,
  identity,
  appVersion = '1.0.0',
  onClose,
  onDismiss,
  onOpenLeaderboard,
  onRerollHandle,
  onOpenFeedback,
  onToggleDailyReminder,
  onUpdateSettings,
  onResetStats,
}: StatsModalProps) {
  const winRate =
    stats.gamesStarted > 0
      ? `${Math.round((stats.gamesWon / stats.gamesStarted) * 100)}%`
      : '—';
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
              styles.header,
              {
                backgroundColor: theme.surface,
                borderBottomColor: theme.surfaceBorder,
              },
            ]}
          >
            <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>
              Stats &amp; Settings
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

          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Studio Handle & Global Leaderboard Identity */}
            {identity && (
              <>
                <Text style={[styles.sectionHeader, { color: theme.accent }]}>
                  GAMERBOY STUDIO HANDLE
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
                        Anonymous leaderboard name • No account needed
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

            {/* Lifetime Statistics Grid */}
            <Text style={[styles.sectionHeader, { color: theme.accent }]}>
              LIFETIME PERFORMANCE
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
                sub={`Streak ${stats.currentStreak}`}
                theme={theme}
              />
              <StatTile
                label="High Score"
                value={stats.highScore > 0 ? String(stats.highScore) : '—'}
                sub={`Best streak ${stats.bestStreak}`}
                theme={theme}
              />
              <StatTile
                label="Fastest Win"
                value={
                  stats.bestTimeSeconds !== null
                    ? formatDuration(stats.bestTimeSeconds)
                    : '—'
                }
                sub={
                  stats.fewestMoves !== null
                    ? `${stats.fewestMoves} fewest moves`
                    : 'No wins yet'
                }
                theme={theme}
              />
            </View>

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

            {/* Table Appearance */}
            <Text
              style={[
                styles.sectionHeader,
                { color: theme.accent, marginTop: 22 },
              ]}
            >
              TABLE FELT
            </Text>
            <View style={styles.themeStack}>
              {THEME_LIST.map((item) => {
                const active = settings.themeId === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => onUpdateSettings({ themeId: item.id as ThemeId })}
                    style={[
                      styles.themeOption,
                      {
                        backgroundColor: theme.surface,
                        borderColor: active ? theme.accent : theme.surfaceBorder,
                        borderWidth: active ? 2 : 1,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.themePreviewDot,
                        {
                          backgroundColor: item.tableGradient[0],
                          borderColor: item.accent,
                        },
                      ]}
                    />
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.themeName, { color: theme.textPrimary }]}
                      >
                        {item.name}
                      </Text>
                      <Text
                        style={[styles.themeSub, { color: theme.textMuted }]}
                      >
                        {item.subtitle}
                      </Text>
                    </View>
                    {active && (
                      <Text style={{ color: theme.accent, fontWeight: '900' }}>
                        ✓
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </View>

            {/* Card Face Selector */}
            <SwipeableStyleRail
              title="CARD FACE"
              itemCount={CARD_FACE_LIST.length}
              theme={theme}
            >
              {CARD_FACE_LIST.map((face) => {
                const active = (settings.cardFaceId ?? 'classic') === face.id;
                const facePreviewTheme = resolveTheme(
                  settings.themeId,
                  settings.cardBackId ?? 'match',
                  settings.fourColorDeck ?? false,
                  face.id
                );

                return (
                  <Pressable
                    key={face.id}
                    onPress={() =>
                      onUpdateSettings({ cardFaceId: face.id as CardFaceId })
                    }
                    style={[
                      styles.cardBackTile,
                      {
                        backgroundColor: theme.surface,
                        borderColor: active ? theme.accent : theme.surfaceBorder,
                        borderWidth: active ? 2 : 1,
                      },
                    ]}
                  >
                    <PlayingCard
                      card={SAMPLE_FACE_CARD}
                      width={46}
                      height={64}
                      theme={facePreviewTheme}
                    />
                    <Text
                      style={[
                        styles.cardBackLabel,
                        { color: active ? theme.accent : theme.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      {face.name}
                    </Text>
                  </Pressable>
                );
              })}
            </SwipeableStyleRail>

            {/* Card Back Selector */}
            <SwipeableStyleRail
              title="CARD BACK"
              itemCount={CARD_BACK_LIST.length}
              theme={theme}
            >
              {CARD_BACK_LIST.map((back) => {
                const active = (settings.cardBackId ?? 'match') === back.id;
                const backPreviewTheme = resolveTheme(
                  settings.themeId,
                  back.id,
                  settings.fourColorDeck ?? false,
                  settings.cardFaceId ?? 'classic'
                );

                return (
                  <Pressable
                    key={back.id}
                    onPress={() =>
                      onUpdateSettings({ cardBackId: back.id as CardBackId })
                    }
                    style={[
                      styles.cardBackTile,
                      {
                        backgroundColor: theme.surface,
                        borderColor: active ? theme.accent : theme.surfaceBorder,
                        borderWidth: active ? 2 : 1,
                      },
                    ]}
                  >
                    <PlayingCard
                      card={SAMPLE_BACK_CARD}
                      width={46}
                      height={64}
                      theme={backPreviewTheme}
                    />
                    <Text
                      style={[
                        styles.cardBackLabel,
                        { color: active ? theme.accent : theme.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      {back.name}
                    </Text>
                  </Pressable>
                );
              })}
            </SwipeableStyleRail>

            {/* Gameplay Preferences */}
            <Text
              style={[
                styles.sectionHeader,
                { color: theme.accent, marginTop: 22 },
              ]}
            >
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
                    4-Color Deck
                  </Text>
                  <Text
                    style={[styles.settingSub, { color: theme.textMuted }]}
                  >
                    ♠ Black · ♥ Red · ♦ Blue · ♣ Green for instant suit clarity
                  </Text>
                </View>
                <Switch
                  value={settings.fourColorDeck ?? false}
                  onValueChange={(val) =>
                    onUpdateSettings({ fourColorDeck: val })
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
              FEEDBACK & SUPPORT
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

            {/* Reset Stats */}
            {stats.gamesStarted > 0 && (
              <Pressable onPress={handleConfirmReset} style={styles.resetBtn}>
                <Text style={[styles.resetText, { color: theme.textMuted }]}>
                  Reset Lifetime Statistics
                </Text>
              </Pressable>
            )}

            <View style={styles.versionFooter}>
              <Text style={[styles.versionText, { color: theme.textMuted }]}>
                GB Solitaire v{appVersion}
              </Text>
            </View>
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

function SwipeableStyleRail({
  title,
  itemCount,
  theme,
  children,
}: {
  title: string;
  itemCount: number;
  theme: AppTheme;
  children: React.ReactNode;
}) {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [scrollX, setScrollX] = useState(0);
  const [layoutW, setLayoutW] = useState(0);
  const [contentW, setContentW] = useState(0);

  const hasOverflow = contentW > layoutW + 6;
  const canScrollRight = hasOverflow && scrollX + layoutW < contentW - 10;

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setScrollX(e.nativeEvent.contentOffset.x);
  };

  const handleNudgeRight = () => {
    const nextX = Math.min(Math.max(0, contentW - layoutW), scrollX + 184);
    scrollRef.current?.scrollTo({ x: nextX, animated: true });
  };

  return (
    <>
      <View style={styles.sectionHeaderRow}>
        <Text
          style={[
            styles.sectionHeader,
            { color: theme.accent, marginBottom: 0 },
          ]}
        >
          {title}
        </Text>
        <Text style={[styles.sectionCounter, { color: theme.textSecondary }]}>
          {itemCount} styles{canScrollRight ? ' · Swipe →' : ''}
        </Text>
      </View>
      <View style={styles.railWrapper}>
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator
          indicatorStyle={theme.isDark ? 'white' : 'black'}
          scrollEventThrottle={16}
          onScroll={handleScroll}
          onLayout={(e) => setLayoutW(e.nativeEvent.layout.width)}
          onContentSizeChange={(w) => setContentW(w)}
          contentContainerStyle={styles.cardBackRow}
        >
          {children}
        </ScrollView>

        {canScrollRight && (
          <LinearGradient
            colors={['transparent', theme.tableGradient[1]]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            pointerEvents="none"
            style={styles.railRightFade}
          />
        )}

        {canScrollRight && (
          <Pressable
            onPress={handleNudgeRight}
            hitSlop={10}
            style={({ pressed }) => [
              styles.railNextBtn,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.accent,
                opacity: pressed ? 0.75 : 0.96,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel={`See more ${title.toLowerCase()} options`}
          >
            <Text style={[styles.railNextText, { color: theme.accent }]}>›</Text>
          </Pressable>
        )}
      </View>
    </>
  );
}

function StatTile({
  label,
  value,
  sub,
  theme,
}: {
  label: string;
  value: string;
  sub: string;
  theme: AppTheme;
}) {
  return (
    <View
      style={[
        styles.statTile,
        { backgroundColor: theme.surface, borderColor: theme.surfaceBorder },
      ]}
    >
      <Text style={[styles.statLabel, { color: theme.textMuted }]}>{label}</Text>
      <Text style={[styles.statValue, { color: theme.textPrimary }]}>{value}</Text>
      <Text style={[styles.statSub, { color: theme.textSecondary }]}>{sub}</Text>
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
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
  railWrapper: {
    position: 'relative',
  },
  railRightFade: {
    position: 'absolute',
    top: 0,
    bottom: 8,
    right: 0,
    width: 40,
  },
  railNextBtn: {
    position: 'absolute',
    right: 2,
    top: '50%',
    marginTop: -18,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.28,
    shadowRadius: 4,
    elevation: 4,
  },
  railNextText: {
    fontSize: 18,
    fontWeight: '900',
    lineHeight: 20,
    marginTop: -1,
  },
  cardBackRow: {
    gap: 10,
    paddingTop: 2,
    paddingBottom: 10,
    paddingRight: 32,
  },
  cardBackTile: {
    width: 82,
    borderRadius: 12,
    padding: 8,
    alignItems: 'center',
    gap: 6,
  },
  cardBackLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  themeStack: {
    gap: 8,
  },
  themeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    gap: 12,
  },
  themePreviewDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
  },
  themeName: {
    fontSize: 14,
    fontWeight: '800',
  },
  themeSub: {
    fontSize: 12,
    marginTop: 1,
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
