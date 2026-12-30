import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { PersonalRecordHit } from './records';
import type { AppTheme } from './themes';

export interface PersonalRecordPillsProps {
  records: PersonalRecordHit[];
  theme: AppTheme;
}

/**
 * Shared victory-screen Personal Best celebration pills for all GamerBoy games.
 *
 * - When the player beats 1+ existing all-time records (e.g. Fastest Time,
 *   Fewest Moves, High Score, Best Streak), renders a dedicated accent pill
 *   for each record broken alongside the improvement delta.
 * - On a player's very first win (when every record is `isFirstRecord`),
 *   collapses them into one clean "ALL-TIME BESTS SET" pill to avoid clutter.
 */
export function PersonalRecordPills({
  records,
  theme,
}: PersonalRecordPillsProps) {
  if (records.length === 0) return null;

  const beatenRecords = records.filter((r) => !r.isFirstRecord);
  const allFirstRecords = beatenRecords.length === 0 && records.length >= 2;

  if (allFirstRecords) {
    return (
      <View style={styles.wrap}>
        <View
          style={[
            styles.pill,
            {
              backgroundColor: theme.accentSoft,
              borderColor: theme.accent,
            },
          ]}
        >
          <Text
            style={[styles.pillText, { color: theme.accent }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.82}
            maxFontSizeMultiplier={1.15}
          >
            ★ ALL-TIME BESTS SET
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      {records.map((rec) => (
        <View
          key={rec.key}
          style={[
            styles.pill,
            {
              backgroundColor: theme.accentSoft,
              borderColor: theme.accent,
            },
          ]}
        >
          <Text
            style={[styles.pillText, { color: theme.accent }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.82}
            maxFontSizeMultiplier={1.15}
          >
            {rec.deltaLabel
              ? `${rec.icon} ${rec.label.toUpperCase()} · ${rec.deltaLabel}`
              : `${rec.icon} NEW ${rec.label.toUpperCase()}`}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  pill: {
    maxWidth: '100%',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.3,
    textAlign: 'center',
  },
});
