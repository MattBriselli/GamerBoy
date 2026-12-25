import React, { memo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { AppTheme, CardBackPattern, CardFaceId } from '@gamerboy/core';
import { Card, RANK_LABEL, SUIT_SYMBOL } from './types';

export interface PlayingCardProps {
  card: Card;
  width: number;
  height: number;
  theme: AppTheme;
  highlighted?: boolean;
  selected?: boolean;
  /** Skips inner gradients/patterns/typography for completely occluded buried cards to cut GPU overdraw. */
  simplified?: boolean;
}

const COURT_CROWN: Record<number, string> = {
  11: '⚔',
  12: '♛',
  13: '♚',
};

const SERIF_FONT = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'Georgia',
});

const MONO_FONT = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

function renderCardBackPattern(
  pattern: CardBackPattern,
  width: number,
  height: number,
  trim: string,
  accent: string,
  glyph: string
) {
  const glyphSize = Math.max(9, Math.round(width * 0.24));
  const dotSize = Math.max(3, Math.round(width * 0.065));

  switch (pattern) {
    case 'diamond': {
      const diamondSide = Math.max(16, Math.round(width * 0.44));
      return (
        <>
          <View
            style={[
              styles.backDiamondOuter,
              {
                width: diamondSide,
                height: diamondSide,
                borderColor: trim,
                backgroundColor: `${trim}16`,
              },
            ]}
          />
          <View
            style={[
              styles.backDiamondInner,
              {
                width: Math.max(11, Math.round(diamondSide * 0.72)),
                height: Math.max(11, Math.round(diamondSide * 0.72)),
                borderColor: `${trim}99`,
              },
            ]}
          />
          <Text
            style={[styles.backGlyph, { color: trim, fontSize: glyphSize }]}
            allowFontScaling={false}
          >
            {glyph}
          </Text>
        </>
      );
    }

    case 'lattice': {
      return (
        <>
          <View
            style={[
              styles.latticeBarV,
              { left: '28%', backgroundColor: `${trim}38` },
            ]}
          />
          <View
            style={[
              styles.latticeBarV,
              { right: '28%', backgroundColor: `${trim}38` },
            ]}
          />
          <View
            style={[
              styles.latticeBarH,
              { top: '26%', backgroundColor: `${trim}38` },
            ]}
          />
          <View
            style={[
              styles.latticeBarH,
              { bottom: '26%', backgroundColor: `${trim}38` },
            ]}
          />
          <View
            style={[
              styles.backMedallion,
              {
                borderColor: trim,
                backgroundColor: `${trim}18`,
              },
            ]}
          >
            <Text
              style={[styles.backGlyph, { color: trim, fontSize: glyphSize }]}
              allowFontScaling={false}
            >
              {glyph}
            </Text>
          </View>
        </>
      );
    }

    case 'deco': {
      return (
        <>
          <View
            style={[
              styles.decoSideLine,
              { left: 3, backgroundColor: `${trim}66` },
            ]}
          />
          <View
            style={[
              styles.decoSideLine,
              { right: 3, backgroundColor: `${trim}66` },
            ]}
          />
          <View
            style={[
              styles.decoCapBar,
              { top: 4, width: '58%', backgroundColor: `${trim}88` },
            ]}
          />
          <View
            style={[
              styles.decoCapBar,
              { bottom: 4, width: '58%', backgroundColor: `${trim}88` },
            ]}
          />
          <View
            style={[
              styles.decoCrest,
              {
                borderColor: trim,
                width: Math.max(18, Math.round(width * 0.48)),
                height: Math.max(22, Math.round(height * 0.34)),
              },
            ]}
          >
            <Text
              style={[styles.backGlyph, { color: trim, fontSize: glyphSize }]}
              allowFontScaling={false}
            >
              {glyph}
            </Text>
          </View>
        </>
      );
    }

    case 'stripes': {
      const bandH = Math.max(3, Math.round(height * 0.065));
      return (
        <>
          <View
            style={[
              styles.stripeBand,
              { top: '14%', height: bandH, backgroundColor: `${accent}36` },
            ]}
          />
          <View
            style={[
              styles.stripeBand,
              { top: '28%', height: Math.max(2, bandH - 1), backgroundColor: `${trim}26` },
            ]}
          />
          <View
            style={[
              styles.stripeBand,
              { bottom: '28%', height: Math.max(2, bandH - 1), backgroundColor: `${trim}26` },
            ]}
          />
          <View
            style={[
              styles.stripeBand,
              { bottom: '14%', height: bandH, backgroundColor: `${accent}36` },
            ]}
          />
          <View
            style={[
              styles.backMedallion,
              {
                borderColor: trim,
                backgroundColor: `${accent}24`,
              },
            ]}
          >
            <Text
              style={[styles.backGlyph, { color: trim, fontSize: glyphSize }]}
              allowFontScaling={false}
            >
              {glyph}
            </Text>
          </View>
        </>
      );
    }

    case 'constellation': {
      const starFont = Math.max(6, Math.round(width * 0.13));
      return (
        <>
          <Text
            style={[styles.cornerStar, { top: 2, left: 3, color: trim, fontSize: starFont }]}
            allowFontScaling={false}
          >
            ✦
          </Text>
          <Text
            style={[styles.cornerStar, { top: 2, right: 3, color: trim, fontSize: starFont }]}
            allowFontScaling={false}
          >
            ✦
          </Text>
          <Text
            style={[styles.cornerStar, { bottom: 2, left: 3, color: trim, fontSize: starFont }]}
            allowFontScaling={false}
          >
            ✦
          </Text>
          <Text
            style={[styles.cornerStar, { bottom: 2, right: 3, color: trim, fontSize: starFont }]}
            allowFontScaling={false}
          >
            ✦
          </Text>
          <View
            style={[
              styles.orbitOuter,
              {
                width: Math.max(22, Math.round(width * 0.62)),
                height: Math.max(22, Math.round(width * 0.62)),
                borderColor: `${accent}70`,
              },
            ]}
          >
            <View
              style={[
                styles.orbitInner,
                {
                  width: Math.max(15, Math.round(width * 0.42)),
                  height: Math.max(15, Math.round(width * 0.42)),
                  borderColor: trim,
                },
              ]}
            >
              <Text
                style={[styles.backGlyph, { color: trim, fontSize: glyphSize }]}
                allowFontScaling={false}
              >
                {glyph}
              </Text>
            </View>
          </View>
        </>
      );
    }

    case 'pixel': {
      const block = Math.max(3, Math.round(width * 0.08));
      return (
        <>
          <View style={[styles.pixelCorner, { top: 2, left: 2, width: block, height: block, backgroundColor: accent }]} />
          <View style={[styles.pixelCorner, { top: 2, right: 2, width: block, height: block, backgroundColor: accent }]} />
          <View style={[styles.pixelCorner, { bottom: 2, left: 2, width: block, height: block, backgroundColor: accent }]} />
          <View style={[styles.pixelCorner, { bottom: 2, right: 2, width: block, height: block, backgroundColor: accent }]} />
          <View
            style={[
              styles.pixelInnerBox,
              {
                borderColor: `${accent}AA`,
                width: '74%',
                height: '64%',
              },
            ]}
          >
            <Text
              style={[styles.backGlyph, { color: trim, fontSize: Math.max(10, Math.round(width * 0.28)) }]}
              allowFontScaling={false}
            >
              {glyph}
            </Text>
          </View>
        </>
      );
    }

    case 'tattersall': {
      return (
        <>
          <View
            style={[
              styles.latticeBarV,
              { left: '22%', backgroundColor: `${trim}26` },
            ]}
          />
          <View
            style={[
              styles.latticeBarV,
              { right: '22%', backgroundColor: `${trim}26` },
            ]}
          />
          <View
            style={[
              styles.latticeBarH,
              { top: '22%', backgroundColor: `${accent}30` },
            ]}
          />
          <View
            style={[
              styles.latticeBarH,
              { bottom: '22%', backgroundColor: `${accent}30` },
            ]}
          />
          <View
            style={[
              styles.tattersallFrame,
              { borderColor: `${accent}99` },
            ]}
          >
            <Text
              style={[styles.backGlyph, { color: trim, fontSize: glyphSize }]}
              allowFontScaling={false}
            >
              {glyph}
            </Text>
          </View>
        </>
      );
    }

    case 'medallion':
    default: {
      return (
        <>
          <View style={[styles.cornerDot, { top: 3, left: 3, width: dotSize, height: dotSize, borderRadius: dotSize / 2, backgroundColor: `${trim}99` }]} />
          <View style={[styles.cornerDot, { top: 3, right: 3, width: dotSize, height: dotSize, borderRadius: dotSize / 2, backgroundColor: `${trim}99` }]} />
          <View style={[styles.cornerDot, { bottom: 3, left: 3, width: dotSize, height: dotSize, borderRadius: dotSize / 2, backgroundColor: `${trim}99` }]} />
          <View style={[styles.cornerDot, { bottom: 3, right: 3, width: dotSize, height: dotSize, borderRadius: dotSize / 2, backgroundColor: `${trim}99` }]} />
          <View
            style={[
              styles.backMedallion,
              { borderColor: trim },
            ]}
          >
            <Text
              style={[
                styles.backGlyph,
                { color: trim, fontSize: glyphSize },
              ]}
              allowFontScaling={false}
            >
              {glyph}
            </Text>
          </View>
        </>
      );
    }
  }
}

export const PlayingCard = memo(function PlayingCard({
  card,
  width,
  height,
  theme,
  highlighted = false,
  selected = false,
  simplified = false,
}: PlayingCardProps) {
  const borderRadius = Math.max(6, Math.round(width * 0.12));

  // Completely occluded cards (buried in Stock/Waste/Foundations) skip heavy gradients & patterns
  if (simplified && !highlighted && !selected) {
    return (
      <View
        style={{
          width,
          height,
          borderRadius,
          backgroundColor: card.faceUp ? theme.cardFace : theme.cardBackPrimary,
        }}
      />
    );
  }

  if (!card.faceUp) {
    const pattern: CardBackPattern = theme.cardBackPattern ?? 'medallion';
    const isLightBack = pattern === 'tattersall';
    const trim = theme.cardBackTrim;
    const accent = theme.cardBackAccent ?? trim;
    const glyph = theme.cardBackGlyph ?? '✦';

    return (
      <View
        style={[
          styles.cardShadow,
          {
            width,
            height,
            borderRadius,
            borderColor: highlighted
              ? theme.hintGlow
              : isLightBack
              ? 'rgba(30, 58, 95, 0.34)'
              : 'rgba(255,255,255,0.28)',
            borderWidth: highlighted ? 2 : 1,
          },
        ]}
      >
        <LinearGradient
          colors={[theme.cardBackPrimary, theme.cardBackSecondary]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.backFill, { borderRadius: borderRadius - 1 }]}
        >
          <View
            style={[
              styles.backInnerFrame,
              {
                borderColor: trim,
                borderRadius: Math.max(3, borderRadius - 4),
              },
            ]}
          >
            {renderCardBackPattern(pattern, width, height, trim, accent, glyph)}
          </View>
        </LinearGradient>
      </View>
    );
  }

  const faceId: CardFaceId = theme.cardFaceId ?? 'classic';
  const isJumbo = faceId === 'jumbo';
  const isVintage = faceId === 'vintage';
  const isMinimal = faceId === 'minimal';
  const isArcade = faceId === 'arcade';
  const isDarkFace = Boolean(theme.cardFaceIsDark);

  const inkColor = theme.fourColorDeck
    ? card.suit === 'hearts'
      ? theme.cardRed
      : card.suit === 'diamonds'
      ? theme.cardBlue ?? '#1D4ED8'
      : card.suit === 'clubs'
      ? theme.cardGreen ?? '#15803D'
      : theme.cardBlack
    : card.color === 'red'
    ? theme.cardRed
    : theme.cardBlack;

  const rankStr = RANK_LABEL[card.rank];
  const suitStr = SUIT_SYMBOL[card.suit];
  const isCourt = card.rank >= 11;
  const isAce = card.rank === 1;

  const rankFontFamily = isVintage
    ? SERIF_FONT
    : isArcade
    ? MONO_FONT
    : undefined;

  const rankFontSize = isJumbo
    ? Math.max(13, Math.min(22, Math.round(width * 0.35)))
    : isMinimal
    ? Math.max(10, Math.min(16, Math.round(width * 0.26)))
    : Math.max(11, Math.min(18, Math.round(width * 0.29)));

  const topSuitSize = isJumbo
    ? Math.max(11, Math.min(18, Math.round(width * 0.28)))
    : isMinimal
    ? Math.max(9, Math.min(14, Math.round(width * 0.22)))
    : Math.max(10, Math.min(15, Math.round(width * 0.24)));

  const centerFontSize = isJumbo
    ? Math.max(20, Math.min(40, Math.round(width * (isAce ? 0.62 : isCourt ? 0.45 : 0.54))))
    : isMinimal
    ? Math.max(20, Math.min(38, Math.round(width * (isAce ? 0.58 : 0.5))))
    : Math.max(
        18,
        Math.min(36, Math.round(width * (isAce ? 0.56 : isCourt ? 0.44 : 0.46)))
      );

  const courtBorderAlpha = isDarkFace ? '4A' : '2A';
  const courtBgAlpha = isDarkFace ? '1A' : '0A';

  return (
    <View
      style={[
        styles.cardShadow,
        selected && styles.draggedShadow,
        {
          width,
          height,
          borderRadius,
          backgroundColor: theme.cardFace,
        },
      ]}
    >
      <View
        style={[
          styles.faceContainer,
          {
            flex: 1,
            borderRadius,
            paddingHorizontal: isJumbo ? 3 : 4,
            paddingVertical: isJumbo ? 2 : 3,
            backgroundColor: theme.cardFace,
            borderColor:
              highlighted || selected ? theme.hintGlow : theme.cardBorder,
            borderWidth: highlighted || selected ? 2.2 : isArcade ? 1.25 : 1,
          },
        ]}
      >
      {/* Optional decorative inner border for Heritage, Midnight, and GamerBoy faces */}
      {theme.cardFaceInnerBorder && (
        <View
          pointerEvents="none"
          style={[
            styles.faceInnerBorder,
            {
              borderColor: theme.cardFaceInnerBorder,
              borderRadius: Math.max(3, borderRadius - 3),
            },
          ]}
        />
      )}

      {/* Top index row — always visible even when stacked in tableau */}
      <View
        style={[
          styles.topRow,
          isMinimal && styles.topRowMinimal,
        ]}
      >
        <Text
          style={[
            styles.rankText,
            {
              color: inkColor,
              fontSize: rankFontSize,
              lineHeight: rankFontSize + 2,
              fontWeight: isJumbo ? '900' : isMinimal ? '700' : '800',
              letterSpacing: isJumbo && rankStr.length > 1 ? -1.2 : -0.5,
              fontFamily: rankFontFamily,
            },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.78}
          allowFontScaling={false}
        >
          {rankStr}
        </Text>
        <Text
          style={[
            styles.topSuitText,
            {
              color: inkColor,
              fontSize: topSuitSize,
              lineHeight: topSuitSize + 2,
            },
          ]}
          allowFontScaling={false}
        >
          {suitStr}
        </Text>
      </View>

      {/* Center motif */}
      <View style={styles.centerBox} pointerEvents="none">
        {isCourt ? (
          isMinimal ? (
            <View style={styles.minimalCourtWrap}>
              <Text
                style={[
                  styles.courtLetter,
                  {
                    color: inkColor,
                    fontSize: Math.round(centerFontSize * 0.92),
                    fontWeight: '300',
                    marginTop: 6,
                  },
                ]}
                allowFontScaling={false}
              >
                {rankStr}
              </Text>
              <Text
                style={{
                  color: inkColor,
                  fontSize: Math.max(9, Math.round(width * 0.2)),
                  opacity: 0.72,
                  marginTop: -2,
                }}
                allowFontScaling={false}
              >
                {COURT_CROWN[card.rank]}
              </Text>
            </View>
          ) : (
            <View
              style={[
                styles.courtFrame,
                {
                  borderColor: `${inkColor}${courtBorderAlpha}`,
                  backgroundColor: `${inkColor}${courtBgAlpha}`,
                  borderWidth: isVintage || isArcade ? 1.2 : 1,
                  borderRadius: isArcade ? 3 : 5,
                  width: Math.round(width * (isJumbo ? 0.78 : 0.72)),
                  height: Math.round(height * (isJumbo ? 0.52 : 0.48)),
                  marginTop: isJumbo ? 10 : 4,
                },
              ]}
            >
              <Text
                style={{
                  color: inkColor,
                  fontSize: Math.max(9, Math.round(width * (isJumbo ? 0.21 : 0.22))),
                  opacity: 0.9,
                }}
                allowFontScaling={false}
              >
                {COURT_CROWN[card.rank]}
              </Text>
              <Text
                style={[
                  styles.courtLetter,
                  {
                    color: inkColor,
                    fontSize: Math.round(centerFontSize * (isJumbo ? 0.86 : 0.82)),
                    fontFamily: rankFontFamily,
                  },
                ]}
                allowFontScaling={false}
              >
                {rankStr}
              </Text>
            </View>
          )
        ) : isJumbo ? (
          <View style={styles.jumboCenterWrap}>
            <Text
              style={[
                styles.centerSuit,
                {
                  color: inkColor,
                  fontSize: centerFontSize,
                  opacity: 0.94,
                  marginTop: 8,
                },
              ]}
              allowFontScaling={false}
            >
              {suitStr}
            </Text>
          </View>
        ) : isVintage && isAce ? (
          <View
            style={[
              styles.vintageAceRing,
              {
                borderColor: `${inkColor}44`,
                width: Math.round(width * 0.64),
                height: Math.round(width * 0.64),
              },
            ]}
          >
            <Text
              style={[
                styles.centerSuit,
                {
                  color: inkColor,
                  fontSize: Math.round(centerFontSize * 0.88),
                  marginTop: 0,
                },
              ]}
              allowFontScaling={false}
            >
              {suitStr}
            </Text>
          </View>
        ) : (
          <Text
            style={[
              styles.centerSuit,
              {
                color: inkColor,
                fontSize: centerFontSize,
                opacity: isMinimal ? 0.88 : isAce ? 0.96 : 0.86,
              },
            ]}
            allowFontScaling={false}
          >
            {suitStr}
          </Text>
        )}
      </View>

      {/* Bottom mirrored index (omitted on Modern/Minimal and Large Print for clean visual focus) */}
      {!isMinimal && !isJumbo ? (
        <View style={styles.bottomRow} pointerEvents="none">
          <Text
            style={[
              styles.bottomIndex,
              {
                color: inkColor,
                fontSize: Math.max(9, rankFontSize - 3),
                fontFamily: rankFontFamily,
              },
            ]}
            allowFontScaling={false}
          >
            {rankStr}
            {suitStr}
          </Text>
        </View>
      ) : (
        <View style={styles.bottomSpacer} pointerEvents="none" />
      )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  cardShadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.24,
    shadowRadius: 3.5,
    elevation: 3,
    userSelect: 'none',
  },
  backFill: {
    flex: 1,
    padding: 3,
  },
  backInnerFrame: {
    flex: 1,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  backMedallion: {
    width: '54%',
    aspectRatio: 1,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.9,
  },
  backDiamondOuter: {
    position: 'absolute',
    borderWidth: 1.2,
    transform: [{ rotate: '45deg' }],
    borderRadius: 2,
  },
  backDiamondInner: {
    position: 'absolute',
    borderWidth: 1,
    transform: [{ rotate: '45deg' }],
    borderRadius: 1,
  },
  latticeBarV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
  },
  latticeBarH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
  },
  decoSideLine: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    width: 1,
  },
  decoCapBar: {
    position: 'absolute',
    height: 1.5,
    borderRadius: 1,
  },
  decoCrest: {
    borderWidth: 1.1,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stripeBand: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  cornerDot: {
    position: 'absolute',
  },
  cornerStar: {
    position: 'absolute',
    opacity: 0.72,
    fontWeight: '700',
  },
  orbitOuter: {
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbitInner: {
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pixelCorner: {
    position: 'absolute',
  },
  pixelInnerBox: {
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tattersallFrame: {
    width: '58%',
    height: '46%',
    borderWidth: 1.2,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 252, 245, 0.78)',
  },
  backGlyph: {
    fontWeight: '700',
  },
  faceContainer: {
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  faceInnerBorder: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderWidth: 1,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 1,
  },
  topRowMinimal: {
    justifyContent: 'flex-start',
    gap: 3,
  },
  rankText: {
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  topSuitText: {
    fontWeight: '700',
  },
  centerBox: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerSuit: {
    fontWeight: '700',
    marginTop: 4,
  },
  jumboCenterWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  vintageAceRing: {
    borderRadius: 999,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  minimalCourtWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  courtFrame: {
    borderWidth: 1,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  courtLetter: {
    fontWeight: '900',
    marginTop: -2,
  },
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 1,
  },
  bottomIndex: {
    fontWeight: '700',
    opacity: 0.72,
    transform: [{ rotate: '180deg' }],
  },
  bottomSpacer: {
    height: 2,
  },
  draggedShadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.42,
    shadowRadius: 10,
    elevation: 10,
  },
});
