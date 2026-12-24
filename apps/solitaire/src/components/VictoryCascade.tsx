import React, { useEffect, useMemo, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { PlayingCard } from '@gamerboy/card-kit';
import type { AppTheme } from '@gamerboy/core';
import { Card, Suit } from '../engine/types';

export interface VictoryCascadeProps {
  visible: boolean;
  theme: AppTheme;
}

const USE_NATIVE_DRIVER = Platform.OS !== 'web';
const SUITS: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];
const RANKS = [13, 12, 11, 1] as const;

interface CascadeParticle {
  card: Card;
  startXRatio: number;
  endXOffset: number;
  peakLift: number;
  spinDeg: number;
  delayMs: number;
  durationMs: number;
}

function buildParticles(): CascadeParticle[] {
  const list: CascadeParticle[] = [];
  let idx = 0;
  for (const rank of RANKS) {
    for (let s = 0; s < SUITS.length; s++) {
      const suit = SUITS[s];
      const color = suit === 'hearts' || suit === 'diamonds' ? 'red' : 'black';
      const direction = idx % 2 === 0 ? -1 : 1;
      const spread = 60 + ((idx * 37) % 150);
      list.push({
        card: {
          id: `cascade-${suit}-${rank}`,
          suit,
          rank,
          color,
          faceUp: true,
        },
        startXRatio: 0.28 + s * 0.17,
        endXOffset: direction * spread,
        peakLift: 24 + ((idx * 19) % 46),
        spinDeg: direction * (160 + ((idx * 43) % 200)),
        delayMs: idx * 140,
        durationMs: 1450 + ((idx * 113) % 450),
      });
      idx++;
    }
  }
  return list;
}

export function VictoryCascade({ visible, theme }: VictoryCascadeProps) {
  const particles = useMemo(() => buildParticles(), []);
  const { width, height } = useWindowDimensions();
  const cardWidth = Math.max(46, Math.min(62, Math.round(width * 0.14)));
  const cardHeight = Math.round(cardWidth * 1.42);

  const [progressValues] = useState(() =>
    particles.map(() => new Animated.Value(0))
  );

  useEffect(() => {
    if (!visible) {
      progressValues.forEach((v) => v.setValue(0));
      return;
    }

    const loops = particles.map((p, i) => {
      const val = progressValues[i];
      val.setValue(0);
      return Animated.loop(
        Animated.sequence([
          Animated.delay(p.delayMs),
          Animated.timing(val, {
            toValue: 1,
            duration: p.durationMs,
            easing: Easing.in(Easing.quad),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(val, {
            toValue: 0,
            duration: 0,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.delay(350),
        ])
      );
    });

    loops.forEach((anim) => anim.start());
    return () => {
      loops.forEach((anim) => anim.stop());
    };
  }, [visible, particles, progressValues]);

  if (!visible) return null;

  const fallDistance = height + cardHeight;

  return (
    <View style={styles.container} pointerEvents="none">
      {particles.map((p, i) => {
        const val = progressValues[i];
        const startX = Math.round(width * p.startXRatio) - cardWidth / 2;

        const translateX = val.interpolate({
          inputRange: [0, 1],
          outputRange: [startX, startX + p.endXOffset],
        });

        const translateY = val.interpolate({
          inputRange: [0, 0.18, 1],
          outputRange: [48, 48 - p.peakLift, fallDistance],
        });

        const rotate = val.interpolate({
          inputRange: [0, 1],
          outputRange: ['0deg', `${p.spinDeg}deg`],
        });

        const opacity = val.interpolate({
          inputRange: [0, 0.06, 0.85, 1],
          outputRange: [0, 0.95, 0.9, 0],
        });

        return (
          <Animated.View
            key={p.card.id}
            shouldRasterizeIOS
            renderToHardwareTextureAndroid
            style={[
              styles.cardWrap,
              {
                opacity,
                transform: [{ translateX }, { translateY }, { rotate }],
              },
            ]}
          >
            <PlayingCard
              card={p.card}
              width={cardWidth}
              height={cardHeight}
              theme={theme}
            />
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
  cardWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
});
