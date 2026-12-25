import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FeedbackCategory, submitFeedback } from './feedback';
import type { AppTheme } from './themes';

export interface FeedbackModalProps {
  visible: boolean;
  theme: AppTheme;
  appName: string;
  appVersion?: string;
  extraContext?: string;
  onClose: () => void;
}

const CATEGORIES: { id: FeedbackCategory; label: string; icon: string }[] = [
  { id: 'bug', label: 'Bug', icon: '🐛' },
  { id: 'idea', label: 'Idea', icon: '💡' },
  { id: 'praise', label: 'Love it', icon: '❤️' },
  { id: 'other', label: 'Other', icon: '💬' },
];

export function FeedbackModal({
  visible,
  theme,
  appName,
  appVersion,
  extraContext,
  onClose,
}: FeedbackModalProps) {
  const [category, setCategory] = useState<FeedbackCategory>('idea');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [sentQueued, setSentQueued] = useState(false);
  const sessionRef = useRef(0);
  const submittingRef = useRef(false);

  const handleClose = () => {
    sessionRef.current += 1;
    submittingRef.current = false;
    setSubmitting(false);
    setErrorMsg(null);
    if (sent) {
      setMessage('');
      setContact('');
      setSent(false);
      setSentQueued(false);
    }
    onClose();
  };

  const handleSubmit = async () => {
    if (submittingRef.current) return;
    const trimmed = message.trim();
    if (trimmed.length < 3) {
      setErrorMsg('Please write at least a few words before sending.');
      return;
    }

    const activeSession = sessionRef.current;
    submittingRef.current = true;
    setSubmitting(true);
    setErrorMsg(null);
    const result = await submitFeedback({
      app: appName,
      version: appVersion,
      category,
      message: trimmed,
      contact: contact.trim() || undefined,
      extra: extraContext,
    });
    submittingRef.current = false;
    if (activeSession !== sessionRef.current) return;
    setSubmitting(false);

    if (!result.ok) {
      setErrorMsg(result.error ?? 'Could not send feedback. Please try again.');
      return;
    }

    setSentQueued(Boolean(result.queued));
    setSent(true);
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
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
              Send Feedback
            </Text>
            <Pressable
              onPress={handleClose}
              style={[styles.closeBtn, { backgroundColor: theme.slotBg }]}
            >
              <Text style={[styles.closeBtnText, { color: theme.textPrimary }]}>
                {sent ? 'Done' : 'Cancel'}
              </Text>
            </Pressable>
          </View>

          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 56 : 0}
          >
            <ScrollView
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {sent ? (
                <View
                  style={[
                    styles.sentCard,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.accent,
                    },
                  ]}
                >
                  <Text style={styles.sentEmoji}>
                    {sentQueued ? '📥' : '🎉'}
                  </Text>
                  <Text
                    style={[styles.sentTitle, { color: theme.textPrimary }]}
                  >
                    {sentQueued ? 'Saved for Later' : 'Feedback Sent!'}
                  </Text>
                  <Text
                    style={[styles.sentSub, { color: theme.textSecondary }]}
                  >
                    {sentQueued
                      ? `We couldn't reach the server right now, so your note is saved on this device and will send automatically once you're connected.`
                      : `Thanks for helping make ${appName} better. Your note went straight into Matt's tracker.`}
                  </Text>
                  <Pressable
                    onPress={handleClose}
                    style={[
                      styles.submitBtn,
                      { backgroundColor: theme.accent, width: '100%' },
                    ]}
                  >
                    <Text
                      style={[
                        styles.submitBtnText,
                        { color: theme.accentText },
                      ]}
                    >
                      Back to {appName}
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  <Text
                    style={[styles.introText, { color: theme.textSecondary }]}
                  >
                    Spot a bug or have an idea for {appName}? Send it right from
                    here — no email app needed.
                  </Text>

                  {/* Category Pills */}
                  <Text style={[styles.label, { color: theme.accent }]}>
                    TOPIC
                  </Text>
                  <View style={styles.categoryRow}>
                    {CATEGORIES.map((cat) => {
                      const active = category === cat.id;
                      return (
                        <Pressable
                          key={cat.id}
                          onPress={() => setCategory(cat.id)}
                          style={[
                            styles.categoryPill,
                            {
                              backgroundColor: active
                                ? theme.accent
                                : theme.surface,
                              borderColor: active
                                ? theme.accent
                                : theme.surfaceBorder,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.categoryText,
                              {
                                color: active
                                  ? theme.accentText
                                  : theme.textPrimary,
                              },
                            ]}
                          >
                            {cat.icon} {cat.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* Message Input */}
                  <View style={styles.labelRow}>
                    <Text style={[styles.label, { color: theme.accent }]}>
                      MESSAGE
                    </Text>
                    <Text style={[styles.charCount, { color: theme.textMuted }]}>
                      {message.length}/2000
                    </Text>
                  </View>
                  <TextInput
                    value={message}
                    onChangeText={(t) => {
                      setMessage(t);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="Tell us what happened or what you'd love to see..."
                    placeholderTextColor={theme.textMuted}
                    multiline
                    maxLength={2000}
                    textAlignVertical="top"
                    style={[
                      styles.messageInput,
                      {
                        backgroundColor: theme.surface,
                        borderColor: theme.surfaceBorder,
                        color: theme.textPrimary,
                      },
                    ]}
                  />

                  {/* Optional Contact */}
                  <Text
                    style={[
                      styles.label,
                      { color: theme.accent, marginTop: 16 },
                    ]}
                  >
                    REPLY CONTACT (OPTIONAL)
                  </Text>
                  <TextInput
                    value={contact}
                    onChangeText={setContact}
                    placeholder="Email or handle if you'd like a reply"
                    placeholderTextColor={theme.textMuted}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    maxLength={120}
                    style={[
                      styles.contactInput,
                      {
                        backgroundColor: theme.surface,
                        borderColor: theme.surfaceBorder,
                        color: theme.textPrimary,
                      },
                    ]}
                  />

                  {errorMsg && (
                    <Text style={[styles.errorText, { color: theme.cardRed }]}>
                      {errorMsg}
                    </Text>
                  )}

                  <Pressable
                    onPress={() => void handleSubmit()}
                    disabled={submitting}
                    style={({ pressed }) => [
                      styles.submitBtn,
                      {
                        backgroundColor: theme.accent,
                        opacity: submitting || pressed ? 0.75 : 1,
                        marginTop: 20,
                      },
                    ]}
                  >
                    {submitting ? (
                      <ActivityIndicator color={theme.accentText} />
                    ) : (
                      <Text
                        style={[
                          styles.submitBtnText,
                          { color: theme.accentText },
                        ]}
                      >
                        Send Feedback
                      </Text>
                    )}
                  </Pressable>
                </>
              )}
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  flex: {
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
    fontWeight: '700',
  },
  scrollContent: {
    padding: 18,
    paddingBottom: 32,
    maxWidth: 500,
    width: '100%',
    alignSelf: 'center',
  },
  introText: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 18,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
    marginBottom: 8,
  },
  charCount: {
    fontSize: 11,
    marginBottom: 8,
  },
  categoryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  categoryText: {
    fontSize: 13,
    fontWeight: '700',
  },
  messageInput: {
    minHeight: 130,
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    fontSize: 15,
    lineHeight: 21,
  },
  contactInput: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
  errorText: {
    color: '#F87171',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 12,
  },
  submitBtn: {
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '900',
  },
  sentCard: {
    marginTop: 24,
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  sentEmoji: {
    fontSize: 44,
  },
  sentTitle: {
    fontSize: 22,
    fontWeight: '900',
  },
  sentSub: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 8,
  },
});
