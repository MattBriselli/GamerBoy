import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import type { AppTheme } from './themes';

export interface ReviewPromptModalProps {
  visible: boolean;
  theme: AppTheme;
  appName: string;
  emoji?: string;
  title?: string;
  subtitle: string;
  primaryButtonLabel?: string;
  secondaryButtonLabel?: string;
  dismissLabel?: string;
  onRateApp: () => void;
  onSendFeedback: () => void;
  onDismiss: () => void;
  onModalDismiss?: () => void;
}

export function ReviewPromptModal({
  visible,
  theme,
  appName,
  emoji = '🎮',
  title,
  subtitle,
  primaryButtonLabel,
  secondaryButtonLabel = '💬 Send Feedback or Ideas',
  dismissLabel = 'Not Now',
  onRateApp,
  onSendFeedback,
  onDismiss,
  onModalDismiss,
}: ReviewPromptModalProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onDismiss}
      onDismiss={onModalDismiss}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.accent,
            },
          ]}
        >
          <Text style={styles.emoji}>{emoji}</Text>
          <Text style={[styles.title, { color: theme.textPrimary }]}>
            {title ?? `Enjoying ${appName}?`}
          </Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            {subtitle}
          </Text>

          <Pressable
            onPress={onRateApp}
            style={({ pressed }) => [
              styles.primaryBtn,
              { backgroundColor: theme.accent, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Text style={[styles.primaryText, { color: theme.accentText }]}>
              {primaryButtonLabel ?? `★ Love It — Rate ${appName}`}
            </Text>
          </Pressable>

          <Pressable
            onPress={onSendFeedback}
            style={({ pressed }) => [
              styles.secondaryBtn,
              {
                backgroundColor: theme.surface,
                borderColor: theme.surfaceBorder,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Text style={[styles.secondaryText, { color: theme.textPrimary }]}>
              {secondaryButtonLabel}
            </Text>
          </Pressable>

          <Pressable onPress={onDismiss} style={styles.dismissBtn}>
            <Text style={[styles.dismissText, { color: theme.textMuted }]}>
              {dismissLabel}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 22,
    borderWidth: 1.5,
    padding: 22,
    alignItems: 'center',
    gap: 10,
  },
  emoji: {
    fontSize: 40,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 6,
  },
  primaryBtn: {
    width: '100%',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryText: {
    fontSize: 15,
    fontWeight: '900',
  },
  secondaryBtn: {
    width: '100%',
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  secondaryText: {
    fontSize: 14,
    fontWeight: '700',
  },
  dismissBtn: {
    paddingVertical: 8,
    alignItems: 'center',
  },
  dismissText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
