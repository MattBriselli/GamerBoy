import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { AppTheme } from '@gamerboy/core';

export interface BoardOverlayControlsProps {
  theme: AppTheme;
  canUndo: boolean;
  showAutoComplete: boolean;
  isAutoCompleting: boolean;
  showNoMovesBanner?: boolean;
  showGestureTip?: boolean;
  hintMessage: string | null;
  onNewDealPress: () => void;
  onUndoPress: () => void;
  onRestartDealPress?: () => void;
  onDismissNoMoves?: () => void;
  onDismissGestureTip?: () => void;
  onAutoCompletePress: () => void;
}

/**
 * Floating action pills / recovery banners rendered INSIDE the GameBoard container
 * bounds (with pointerEvents="box-none" / "none") so touches register reliably on
 * both iOS and Android without ever intercepting card taps outside the pill.
 */
export function BoardOverlayControls({
  theme,
  canUndo,
  showAutoComplete,
  isAutoCompleting,
  showNoMovesBanner = false,
  showGestureTip = false,
  hintMessage,
  onNewDealPress,
  onUndoPress,
  onRestartDealPress,
  onDismissNoMoves,
  onDismissGestureTip,
  onAutoCompletePress,
}: BoardOverlayControlsProps) {
  if (showAutoComplete && !isAutoCompleting) {
    return (
      <View pointerEvents="box-none" style={styles.floatingCtaRow}>
        <Pressable
          onPress={onAutoCompletePress}
          style={({ pressed }) => [
            styles.autoCompleteBtn,
            {
              backgroundColor: theme.accent,
              opacity: pressed ? 0.88 : 1,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Auto-complete remaining cards"
        >
          <Text style={[styles.autoCompleteText, { color: theme.accentText }]}>
            ✦ Auto-Complete Deal
          </Text>
        </Pressable>
      </View>
    );
  }

  if (showNoMovesBanner && !isAutoCompleting) {
    return (
      <View pointerEvents="box-none" style={styles.floatingCtaRow}>
        <View
          style={[
            styles.noMovesCard,
            {
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.accent,
            },
          ]}
        >
          <View style={styles.noMovesHeader}>
            <Text style={[styles.noMovesTitle, { color: theme.textPrimary }]}>
              No Winning Moves Left
            </Text>
            {onDismissNoMoves && (
              <Pressable
                onPress={onDismissNoMoves}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Dismiss no moves banner"
              >
                <Text style={[styles.noMovesDismiss, { color: theme.textMuted }]}>
                  ✕
                </Text>
              </Pressable>
            )}
          </View>
          <View style={styles.noMovesActions}>
            {canUndo && (
              <Pressable
                onPress={onUndoPress}
                hitSlop={4}
                style={({ pressed }) => [
                  styles.noMovesBtn,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.surfaceBorder,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <Text
                  style={[styles.noMovesBtnText, { color: theme.textPrimary }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  maxFontSizeMultiplier={1.15}
                >
                  ↶ Undo
                </Text>
              </Pressable>
            )}
            {onRestartDealPress && (
              <Pressable
                onPress={onRestartDealPress}
                hitSlop={4}
                style={({ pressed }) => [
                  styles.noMovesBtn,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.surfaceBorder,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <Text
                  style={[styles.noMovesBtnText, { color: theme.textPrimary }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  maxFontSizeMultiplier={1.15}
                >
                  ↻ Restart
                </Text>
              </Pressable>
            )}
            <Pressable
              onPress={onNewDealPress}
              hitSlop={4}
              style={({ pressed }) => [
                styles.noMovesBtn,
                {
                  backgroundColor: theme.accent,
                  borderColor: theme.accent,
                  opacity: pressed ? 0.82 : 1,
                },
              ]}
            >
              <Text
                style={[styles.noMovesBtnText, { color: theme.accentText }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                maxFontSizeMultiplier={1.15}
              >
                ✦ New Game
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  if (hintMessage) {
    return (
      <View pointerEvents="none" style={styles.floatingCtaRow}>
        <View
          style={[
            styles.hintPill,
            {
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.hintGlow,
            },
          ]}
        >
          <Text style={[styles.hintText, { color: theme.textPrimary }]}>
            💡 {hintMessage}
          </Text>
        </View>
      </View>
    );
  }

  if (showGestureTip) {
    return (
      <View pointerEvents="box-none" style={styles.floatingCtaRow}>
        <Pressable
          onPress={onDismissGestureTip}
          style={({ pressed }) => [
            styles.hintPill,
            {
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.surfaceBorder,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Dismiss gameplay tip"
        >
          <Text style={[styles.hintText, { color: theme.textSecondary }]}>
            ✨ Tip: Tap any card to auto-move, or drag stacks
          </Text>
        </Pressable>
      </View>
    );
  }

  return null;
}

export interface BottomToolbarProps {
  theme: AppTheme;
  canUndo: boolean;
  undoCount: number;
  isAutoCompleting: boolean;
  onNewDealPress: () => void;
  onSettingsPress: () => void;
  onHintPress: () => void;
  onUndoPress: () => void;
}

export function BottomToolbar({
  theme,
  canUndo,
  undoCount,
  isAutoCompleting,
  onNewDealPress,
  onSettingsPress,
  onHintPress,
  onUndoPress,
}: BottomToolbarProps) {
  return (
    <View style={styles.wrapper}>
      <View
        style={[
          styles.bar,
          {
            backgroundColor: theme.surface,
            borderTopColor: theme.surfaceBorder,
          },
        ]}
      >
        <ToolbarButton
          icon="🃏"
          label="Deals"
          theme={theme}
          onPress={onNewDealPress}
        />
        <ToolbarButton
          icon="🎨"
          label="Style"
          theme={theme}
          onPress={onSettingsPress}
        />
        <ToolbarButton
          icon="💡"
          label="Hint"
          theme={theme}
          onPress={onHintPress}
        />
        <ToolbarButton
          icon="↶"
          label={undoCount > 0 ? `Undo (${undoCount})` : 'Undo'}
          theme={theme}
          disabled={!canUndo || isAutoCompleting}
          onPress={onUndoPress}
        />
      </View>
    </View>
  );
}

function ToolbarButton({
  icon,
  label,
  theme,
  disabled = false,
  onPress,
}: {
  icon: string;
  label: string;
  theme: AppTheme;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.actionBtn,
        {
          opacity: disabled ? 0.38 : pressed ? 0.7 : 1,
        },
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={[styles.actionIcon, { color: theme.textPrimary }]}>{icon}</Text>
      <Text
        style={[styles.actionLabel, { color: theme.textSecondary }]}
        numberOfLines={1}
        maxFontSizeMultiplier={1.15}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    zIndex: 20,
  },
  floatingCtaRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 10,
    alignItems: 'center',
    paddingHorizontal: 16,
    zIndex: 30,
  },
  autoCompleteBtn: {
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 6,
  },
  autoCompleteText: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  hintPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  hintText: {
    fontSize: 12,
    fontWeight: '600',
  },
  noMovesCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 14,
    borderWidth: 1.2,
    paddingHorizontal: 12,
    paddingVertical: 9,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 6,
  },
  noMovesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  noMovesTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  noMovesDismiss: {
    fontSize: 13,
    fontWeight: '700',
    paddingHorizontal: 4,
  },
  noMovesActions: {
    flexDirection: 'row',
    gap: 8,
  },
  noMovesBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
  },
  noMovesBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  bar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  actionBtn: {
    minWidth: 68,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    borderRadius: 10,
  },
  actionIcon: {
    fontSize: 18,
    lineHeight: 22,
  },
  actionLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
  },
});
