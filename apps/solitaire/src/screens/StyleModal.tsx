import React from 'react';
import {
  Modal,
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
  resolveTheme,
  THEME_LIST,
  ThemeId,
  triggerLightHaptic,
} from '@gamerboy/core';
import { UserSettings } from '../storage/persistence';

export interface StyleModalProps {
  visible: boolean;
  theme: AppTheme;
  settings: UserSettings;
  onClose: () => void;
  onDismiss?: () => void;
  onUpdateSettings: (partial: Partial<UserSettings>) => void;
}

const PREVIEW_BACK: Card = {
  id: 'preview-back',
  suit: 'spades',
  rank: 1,
  color: 'black',
  faceUp: false,
};

const PREVIEW_ACE_SPADE: Card = {
  id: 'preview-as',
  suit: 'spades',
  rank: 1,
  color: 'black',
  faceUp: true,
};

const PREVIEW_QUEEN_HEART: Card = {
  id: 'preview-qh',
  suit: 'hearts',
  rank: 12,
  color: 'red',
  faceUp: true,
};

const PREVIEW_TEN_DIAMOND: Card = {
  id: 'preview-10d',
  suit: 'diamonds',
  rank: 10,
  color: 'red',
  faceUp: true,
};

const PREVIEW_SEVEN_CLUB: Card = {
  id: 'preview-7c',
  suit: 'clubs',
  rank: 7,
  color: 'black',
  faceUp: true,
};

export function StyleModal({
  visible,
  theme,
  settings,
  onClose,
  onDismiss,
  onUpdateSettings,
}: StyleModalProps) {
  const activeFaceId: CardFaceId = settings.cardFaceId ?? 'classic';
  const activeBackId: CardBackId = settings.cardBackId ?? 'match';
  const fourColor = settings.fourColorDeck ?? false;

  const selectSetting = (partial: Partial<UserSettings>) => {
    triggerLightHaptic(settings.hapticsEnabled);
    onUpdateSettings(partial);
  };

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
            <View style={{ flex: 1, marginRight: 10 }}>
              <Text
                style={[styles.headerTitle, { color: theme.textPrimary }]}
                numberOfLines={1}
              >
                Deck &amp; Table Style
              </Text>
              <Text
                style={[styles.headerSub, { color: theme.textMuted }]}
                numberOfLines={1}
              >
                Customize card faces, backs &amp; felt
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              style={[styles.closeBtn, { backgroundColor: theme.accent }]}
            >
              <Text style={[styles.closeBtnText, { color: theme.accentText }]}>
                Done
              </Text>
            </Pressable>
          </View>

          {/* Sticky Live Felt Preview Stage */}
          <LinearGradient
            colors={theme.tableGradient}
            style={[
              styles.previewStage,
              { borderBottomColor: theme.surfaceBorder },
            ]}
          >
            <View style={styles.previewCardsRow}>
              <View style={{ transform: [{ rotate: '-6deg' }, { translateY: 3 }] }}>
                <PlayingCard
                  card={PREVIEW_BACK}
                  width={54}
                  height={76}
                  theme={theme}
                />
              </View>
              <View style={{ marginLeft: -6, transform: [{ rotate: '-2deg' }] }}>
                <PlayingCard
                  card={PREVIEW_ACE_SPADE}
                  width={54}
                  height={76}
                  theme={theme}
                />
              </View>
              <View style={{ marginLeft: -6, transform: [{ translateY: -3 }] }}>
                <PlayingCard
                  card={PREVIEW_QUEEN_HEART}
                  width={54}
                  height={76}
                  theme={theme}
                />
              </View>
              <View style={{ marginLeft: -6, transform: [{ rotate: '2deg' }] }}>
                <PlayingCard
                  card={PREVIEW_TEN_DIAMOND}
                  width={54}
                  height={76}
                  theme={theme}
                />
              </View>
              <View style={{ marginLeft: -6, transform: [{ rotate: '6deg' }, { translateY: 3 }] }}>
                <PlayingCard
                  card={PREVIEW_SEVEN_CLUB}
                  width={54}
                  height={76}
                  theme={theme}
                />
              </View>
            </View>
          </LinearGradient>

          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator
            indicatorStyle={theme.isDark ? 'white' : 'black'}
          >
            {/* Card Face Grid */}
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionHeader, { color: theme.accent, marginBottom: 0 }]}>
                CARD FACE
              </Text>
              <Text style={[styles.sectionCounter, { color: theme.textSecondary }]}>
                {CARD_FACE_LIST.length} styles
              </Text>
            </View>
            <View style={styles.threeColGrid}>
              {CARD_FACE_LIST.map((face) => {
                const active = activeFaceId === face.id;
                const facePreviewTheme = resolveTheme(
                  settings.themeId,
                  activeBackId,
                  fourColor,
                  face.id
                );
                return (
                  <Pressable
                    key={face.id}
                    onPress={() => selectSetting({ cardFaceId: face.id })}
                    style={({ pressed }) => [
                      styles.styleTile,
                      {
                        backgroundColor: theme.surface,
                        borderColor: active ? theme.accent : theme.surfaceBorder,
                        borderWidth: active ? 2 : 1,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Card face ${face.name}`}
                    accessibilityState={{ selected: active }}
                  >
                    <View style={styles.faceThumbPair}>
                      <View style={{ transform: [{ rotate: '-7deg' }] }}>
                        <PlayingCard
                          card={PREVIEW_ACE_SPADE}
                          width={38}
                          height={54}
                          theme={facePreviewTheme}
                        />
                      </View>
                      <View style={{ marginLeft: -12, transform: [{ rotate: '7deg' }] }}>
                        <PlayingCard
                          card={PREVIEW_QUEEN_HEART}
                          width={38}
                          height={54}
                          theme={facePreviewTheme}
                        />
                      </View>
                    </View>
                    <Text
                      style={[
                        styles.tileLabel,
                        { color: active ? theme.accent : theme.textPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      {face.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Quick 4-Color Deck Toggle */}
            <View
              style={[
                styles.inlineSwitchCard,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.surfaceBorder,
                },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.switchTitle, { color: theme.textPrimary }]}>
                  4-Color Suits
                </Text>
                <Text style={[styles.switchSub, { color: theme.textMuted }]}>
                  Distinct colors for ♠ ♥ ♦ ♣ on any card face
                </Text>
              </View>
              <Switch
                value={fourColor}
                onValueChange={(val) => selectSetting({ fourColorDeck: val })}
                trackColor={{ false: '#64748B', true: theme.accent }}
              />
            </View>

            {/* Card Back Grid */}
            <View style={[styles.sectionHeaderRow, { marginTop: 22 }]}>
              <Text style={[styles.sectionHeader, { color: theme.accent, marginBottom: 0 }]}>
                CARD BACK
              </Text>
              <Text style={[styles.sectionCounter, { color: theme.textSecondary }]}>
                {CARD_BACK_LIST.length} patterns
              </Text>
            </View>
            <View style={styles.threeColGrid}>
              {CARD_BACK_LIST.map((back) => {
                const active = activeBackId === back.id;
                const backPreviewTheme = resolveTheme(
                  settings.themeId,
                  back.id,
                  fourColor,
                  activeFaceId
                );
                return (
                  <Pressable
                    key={back.id}
                    onPress={() => selectSetting({ cardBackId: back.id })}
                    style={({ pressed }) => [
                      styles.styleTile,
                      {
                        backgroundColor: theme.surface,
                        borderColor: active ? theme.accent : theme.surfaceBorder,
                        borderWidth: active ? 2 : 1,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Card back ${back.name}`}
                    accessibilityState={{ selected: active }}
                  >
                    <PlayingCard
                      card={PREVIEW_BACK}
                      width={44}
                      height={62}
                      theme={backPreviewTheme}
                    />
                    <Text
                      style={[
                        styles.tileLabel,
                        { color: active ? theme.accent : theme.textPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      {back.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Table Felt Grid */}
            <View style={[styles.sectionHeaderRow, { marginTop: 22 }]}>
              <Text style={[styles.sectionHeader, { color: theme.accent, marginBottom: 0 }]}>
                TABLE FELT
              </Text>
              <Text style={[styles.sectionCounter, { color: theme.textSecondary }]}>
                {THEME_LIST.length} felts
              </Text>
            </View>
            <View style={styles.twoColGrid}>
              {THEME_LIST.map((item) => {
                const active = settings.themeId === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() =>
                      selectSetting({ themeId: item.id as ThemeId })
                    }
                    style={({ pressed }) => [
                      styles.feltTile,
                      {
                        backgroundColor: theme.surface,
                        borderColor: active ? theme.accent : theme.surfaceBorder,
                        borderWidth: active ? 2 : 1,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Table felt ${item.name}`}
                    accessibilityState={{ selected: active }}
                  >
                    <LinearGradient
                      colors={item.tableGradient}
                      style={[
                        styles.feltSwatch,
                        { borderColor: item.accent },
                      ]}
                    />
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.feltName,
                          { color: active ? theme.accent : theme.textPrimary },
                        ]}
                        numberOfLines={1}
                      >
                        {item.name}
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
          </ScrollView>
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
  headerSub: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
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
  previewStage: {
    paddingVertical: 16,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  previewCardsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: 18,
    paddingBottom: 32,
    maxWidth: 500,
    width: '100%',
    alignSelf: 'center',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionHeader: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 10,
  },
  sectionCounter: {
    fontSize: 11,
    fontWeight: '700',
  },
  threeColGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
  },
  styleTile: {
    width: '31%',
    minWidth: 84,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 8,
  },
  faceThumbPair: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 62,
  },
  tileLabel: {
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
  },
  inlineSwitchCard: {
    marginTop: 12,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  switchTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  switchSub: {
    fontSize: 11,
    marginTop: 1,
  },
  twoColGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  feltTile: {
    width: '48%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 11,
    borderRadius: 12,
    gap: 10,
  },
  feltSwatch: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
  },
  feltName: {
    fontSize: 13,
    fontWeight: '800',
  },
});
