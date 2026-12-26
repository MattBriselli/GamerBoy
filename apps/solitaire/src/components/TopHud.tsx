import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { AppTheme } from '@gamerboy/core';
import { DealType, DrawMode } from '../engine/types';

export interface TopHudProps {
  theme: AppTheme;
  score: number;
  moves: number;
  elapsedSeconds: number;
  dealType: DealType;
  drawMode: DrawMode;
  showTimerAndScore?: boolean;
  canPause?: boolean;
  isPaused?: boolean;
  onTogglePause?: () => void;
  onBackToMenu: () => void;
  onOpenStats: () => void;
  onOpenSettings?: () => void;
}

export function formatDuration(totalSeconds: number): string {
  const safe =
    Number.isFinite(totalSeconds) && totalSeconds > 0
      ? Math.floor(totalSeconds)
      : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function TopHud({
  theme,
  score,
  moves,
  elapsedSeconds,
  dealType,
  drawMode,
  showTimerAndScore = true,
  canPause = false,
  isPaused = false,
  onTogglePause,
  onBackToMenu,
  onOpenStats,
  onOpenSettings,
}: TopHudProps) {
  const badgeLabel =
    dealType === 'daily'
      ? `Daily • Draw ${drawMode}`
      : `Draw ${drawMode}`;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.surface,
          borderBottomColor: theme.surfaceBorder,
        },
      ]}
    >
      <View style={styles.leftGroup}>
        <Pressable
          onPress={onBackToMenu}
          style={({ pressed }) => [
            styles.menuButton,
            {
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.surfaceBorder,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Back to main menu"
        >
          <Text
            style={[styles.menuButtonText, { color: theme.textPrimary }]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.15}
          >
            ‹ Menu
          </Text>
        </Pressable>

        <View
          style={[
            styles.modeBadge,
            { backgroundColor: theme.accentSoft, borderColor: theme.surfaceBorder },
          ]}
        >
          <Text
            style={[styles.modeBadgeText, { color: theme.accent }]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.15}
          >
            {badgeLabel}
          </Text>
        </View>
      </View>

      <View style={styles.rightGroup}>
        {showTimerAndScore ? (
          <Pressable
            onPress={onOpenStats}
            style={styles.statsGroup}
            accessibilityRole="button"
            accessibilityLabel="View player statistics"
          >
            <View style={styles.metricCol}>
              <Text
                style={[styles.metricLabel, { color: theme.textMuted }]}
                maxFontSizeMultiplier={1.15}
              >
                SCORE
              </Text>
              <Text
                style={[styles.metricValue, { color: theme.textPrimary }]}
                maxFontSizeMultiplier={1.15}
              >
                {score}
              </Text>
            </View>
            <View style={styles.metricCol}>
              <Text
                style={[styles.metricLabel, { color: theme.textMuted }]}
                maxFontSizeMultiplier={1.15}
              >
                TIME
              </Text>
              <Text
                style={[styles.metricValue, { color: theme.textPrimary }]}
                maxFontSizeMultiplier={1.15}
              >
                {formatDuration(elapsedSeconds)}
              </Text>
            </View>
            <View style={styles.metricCol}>
              <Text
                style={[styles.metricLabel, { color: theme.textMuted }]}
                maxFontSizeMultiplier={1.15}
              >
                MOVES
              </Text>
              <Text
                style={[styles.metricValue, { color: theme.textPrimary }]}
                maxFontSizeMultiplier={1.15}
              >
                {moves}
              </Text>
            </View>
          </Pressable>
        ) : (
          <Pressable
            onPress={onOpenSettings ?? onOpenStats}
            style={[
              styles.zenBadge,
              { backgroundColor: theme.slotBg, borderColor: theme.surfaceBorder },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Zen mode active — open settings"
          >
            <Text
              style={[styles.zenText, { color: theme.textSecondary }]}
              maxFontSizeMultiplier={1.15}
            >
              ✦ ZEN
            </Text>
          </Pressable>
        )}

        {canPause && onTogglePause && (
          <Pressable
            onPress={onTogglePause}
            style={({ pressed }) => [
              styles.pauseBtn,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.surfaceBorder,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel={isPaused ? 'Resume game' : 'Pause game'}
          >
            <Text
              style={[styles.pauseText, { color: theme.textPrimary }]}
              maxFontSizeMultiplier={1.15}
            >
              {isPaused ? '▶' : '⏸'}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  leftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  rightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  menuButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  menuButtonText: {
    fontSize: 13,
    fontWeight: '700',
  },
  modeBadge: {
    flexShrink: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
  },
  modeBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  statsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flexShrink: 0,
  },
  metricCol: {
    alignItems: 'flex-end',
  },
  metricLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  metricValue: {
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  zenBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  zenText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  pauseBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pauseText: {
    fontSize: 12,
    fontWeight: '800',
  },
});
