import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppTheme, formatLocalDate } from '@gamerboy/core';
import {
  computeDailyChallengeStreak,
  getMonthlyMedal,
} from '../engine/dailyStats';
import { DrawMode } from '../engine/types';
import { PlayerStats } from '../storage/persistence';

export interface DailyScreenProps {
  theme: AppTheme;
  drawMode: DrawMode;
  stats: PlayerStats;
  todayStr?: string;
  onBack: () => void;
  onPlayDailyDate: (dateStr: string) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function DailyScreen({
  theme,
  drawMode,
  stats,
  todayStr: todayStrProp,
  onBack,
  onPlayDailyDate,
}: DailyScreenProps) {
  const todayStr = todayStrProp ?? formatLocalDate();
  const [todayYear, todayMonth] = useMemo(() => {
    const parts = todayStr.split('-').map(Number);
    return [parts[0] || new Date().getFullYear(), (parts[1] || 1) - 1];
  }, [todayStr]);

  const [viewYear, setViewYear] = useState(todayYear);
  const [viewMonth, setViewMonth] = useState(todayMonth); // 0..11
  const [selectedDate, setSelectedDate] = useState(todayStr);

  const completedSet = useMemo(
    () => new Set(stats.completedDailyDates),
    [stats.completedDailyDates]
  );

  const calendarCells = useMemo(() => {
    const firstDayWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: ({ day: number; dateStr: string; isFuture: boolean } | null)[] = [];

    for (let i = 0; i < firstDayWeekday; i++) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(
        day
      ).padStart(2, '0')}`;
      cells.push({
        day,
        dateStr,
        isFuture: dateStr > todayStr,
      });
    }
    while (cells.length % 7 !== 0) {
      cells.push(null);
    }
    const weeks: (typeof cells)[] = [];
    for (let i = 0; i < cells.length; i += 7) {
      weeks.push(cells.slice(i, i + 7));
    }
    return { weeks, daysInMonth };
  }, [viewYear, viewMonth, todayStr]);

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
  const monthlyCompletedCount = useMemo(
    () => stats.completedDailyDates.filter((d) => d.startsWith(monthPrefix)).length,
    [stats.completedDailyDates, monthPrefix]
  );

  const dailyStreak = useMemo(
    () => computeDailyChallengeStreak(stats.completedDailyDates, todayStr),
    [stats.completedDailyDates, todayStr]
  );

  const monthlyMedal = useMemo(
    () => getMonthlyMedal(monthlyCompletedCount, calendarCells.daysInMonth),
    [monthlyCompletedCount, calendarCells.daysInMonth]
  );

  const canGoPrevMonth = viewYear > 2024 || (viewYear === 2024 && viewMonth > 0);
  const canGoNextMonth =
    viewYear < todayYear ||
    (viewYear === todayYear && viewMonth < todayMonth);

  const handlePrevMonth = () => {
    if (!canGoPrevMonth) return;
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (!canGoNextMonth) return;
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const isSelectedDone = completedSet.has(selectedDate);

  return (
    <LinearGradient colors={theme.tableGradient} style={styles.gradient}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
        {/* Top Bar */}
        <View
          style={[
            styles.topBar,
            { backgroundColor: theme.surface, borderBottomColor: theme.surfaceBorder },
          ]}
        >
          <Pressable
            onPress={onBack}
            hitSlop={8}
            style={[
              styles.backBtn,
              { backgroundColor: theme.surfaceElevated, borderColor: theme.surfaceBorder },
            ]}
          >
            <Text style={[styles.backBtnText, { color: theme.textPrimary }]}>
              ‹ Back
            </Text>
          </Pressable>
          <Text style={[styles.screenTitle, { color: theme.textPrimary }]}>
            Daily Challenge
          </Text>
          <View style={styles.crownPill}>
            <Text style={[styles.crownCountText, { color: theme.accent }]}>
              👑 {stats.completedDailyDates.length}
            </Text>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Monthly Trophy Card */}
          <View
            style={[
              styles.progressCard,
              { backgroundColor: theme.surface, borderColor: theme.surfaceBorder },
            ]}
          >
            <View style={styles.progressHeader}>
              <Text style={[styles.progressTitle, { color: theme.textPrimary }]}>
                {MONTH_NAMES[viewMonth]} Crowns
              </Text>
              <Text style={[styles.progressCount, { color: theme.accent }]}>
                {monthlyCompletedCount} / {calendarCells.daysInMonth}
              </Text>
            </View>
            <View style={[styles.progressTrack, { backgroundColor: theme.slotBg }]}>
              <View
                style={[
                  styles.progressFill,
                  {
                    backgroundColor: theme.accent,
                    width: `${Math.min(
                      100,
                      Math.round((monthlyCompletedCount / calendarCells.daysInMonth) * 100)
                    )}%`,
                  },
                ]}
              />
            </View>

            {/* Daily Streak + Monthly Medal Row */}
            <View style={styles.metaBadgesRow}>
              <View
                style={[
                  styles.metaPill,
                  {
                    backgroundColor: theme.accentSoft,
                    borderColor: theme.surfaceBorder,
                  },
                ]}
              >
                <Text style={[styles.metaPillText, { color: theme.accent }]}>
                  🔥 {dailyStreak.current}-Day Streak
                  {dailyStreak.best > dailyStreak.current
                    ? ` • Best ${dailyStreak.best}`
                    : ''}
                </Text>
              </View>

              <View
                style={[
                  styles.metaPill,
                  {
                    backgroundColor:
                      monthlyMedal.tier !== 'none'
                        ? theme.accentSoft
                        : theme.slotBg,
                    borderColor:
                      monthlyMedal.tier !== 'none'
                        ? theme.accent
                        : theme.surfaceBorder,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.metaPillText,
                    {
                      color:
                        monthlyMedal.tier !== 'none'
                          ? theme.accent
                          : theme.textSecondary,
                    },
                  ]}
                >
                  {monthlyMedal.icon}{' '}
                  {monthlyMedal.tier !== 'none'
                    ? monthlyMedal.label
                    : `${Math.max(0, (monthlyMedal.nextTarget ?? 10) - monthlyCompletedCount)} to Bronze`}
                  {monthlyMedal.tier !== 'none' &&
                  monthlyMedal.nextTarget !== null &&
                  monthlyMedal.nextLabel
                    ? ` • ${Math.max(0, monthlyMedal.nextTarget - monthlyCompletedCount)} to ${monthlyMedal.nextLabel}`
                    : ''}
                </Text>
              </View>
            </View>

            <Text style={[styles.progressHint, { color: theme.textMuted }]}>
              Every player receives the exact same solvable deal for each date.
            </Text>
          </View>

          {/* Calendar Grid Card */}
          <View
            style={[
              styles.calendarCard,
              { backgroundColor: theme.surface, borderColor: theme.surfaceBorder },
            ]}
          >
            {/* Month Switcher */}
            <View style={styles.monthNav}>
              <Pressable
                onPress={handlePrevMonth}
                disabled={!canGoPrevMonth}
                hitSlop={8}
                style={[styles.monthArrow, !canGoPrevMonth && { opacity: 0.25 }]}
              >
                <Text style={[styles.monthArrowText, { color: theme.textPrimary }]}>
                  ‹
                </Text>
              </Pressable>
              <Text style={[styles.monthLabel, { color: theme.textPrimary }]}>
                {MONTH_NAMES[viewMonth]} {viewYear}
              </Text>
              <Pressable
                onPress={handleNextMonth}
                disabled={!canGoNextMonth}
                hitSlop={8}
                style={[styles.monthArrow, !canGoNextMonth && { opacity: 0.25 }]}
              >
                <Text style={[styles.monthArrowText, { color: theme.textPrimary }]}>
                  ›
                </Text>
              </Pressable>
            </View>

            {/* Weekday Header */}
            <View style={styles.weekRow}>
              {WEEKDAYS.map((w) => (
                <Text
                  key={w}
                  style={[styles.weekdayLabel, { color: theme.textMuted }]}
                >
                  {w}
                </Text>
              ))}
            </View>

            {/* Days Grid — explicit 7-column week rows prevent subpixel wrap on iPhones */}
            <View style={styles.daysGrid}>
              {calendarCells.weeks.map((week, weekIdx) => (
                <View key={`week-${weekIdx}`} style={styles.calendarWeekRow}>
                  {week.map((cell, idx) => {
                    if (!cell) {
                      return (
                        <View
                          key={`empty-${weekIdx}-${idx}`}
                          style={styles.dayCellWrapper}
                        />
                      );
                    }
                    const isSelected = cell.dateStr === selectedDate;
                    const isToday = cell.dateStr === todayStr;
                    const isDone = completedSet.has(cell.dateStr);

                    return (
                      <View key={cell.dateStr} style={styles.dayCellWrapper}>
                        <Pressable
                          disabled={cell.isFuture}
                          onPress={() => setSelectedDate(cell.dateStr)}
                          style={[
                            styles.dayCell,
                            {
                              backgroundColor: isSelected
                                ? theme.accent
                                : isDone
                                ? theme.accentSoft
                                : 'transparent',
                              borderColor: isToday ? theme.accent : 'transparent',
                              borderWidth: isToday && !isSelected ? 1.5 : 0,
                              opacity: cell.isFuture ? 0.28 : 1,
                            },
                          ]}
                        >
                          {isDone ? (
                            <>
                              <Text style={{ fontSize: 12, lineHeight: 14 }} allowFontScaling={false}>
                                👑
                              </Text>
                              <Text
                                style={[
                                  styles.doneDayNumber,
                                  {
                                    color: isSelected
                                      ? theme.accentText
                                      : theme.accent,
                                  },
                                ]}
                                allowFontScaling={false}
                              >
                                {cell.day}
                              </Text>
                            </>
                          ) : (
                            <Text
                              style={[
                                styles.dayNumber,
                                {
                                  color: isSelected
                                    ? theme.accentText
                                    : theme.textPrimary,
                                },
                              ]}
                              allowFontScaling={false}
                            >
                              {cell.day}
                            </Text>
                          )}
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              ))}
            </View>
          </View>

          {/* Selected Date Play CTA */}
          <Pressable
            onPress={() => onPlayDailyDate(selectedDate)}
            style={({ pressed }) => [
              styles.playDailyBtn,
              {
                backgroundColor: theme.accent,
                opacity: pressed ? 0.88 : 1,
              },
            ]}
          >
            <Text style={[styles.playDailyTitle, { color: theme.accentText }]}>
              {isSelectedDone
                ? `Replay ${selectedDate} Challenge`
                : `Play ${selectedDate} Challenge`}
            </Text>
            <Text
              style={[
                styles.playDailySub,
                { color: theme.accentText, opacity: 0.82 },
              ]}
            >
              Verified Solvable Seed • Draw {drawMode}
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  backBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  screenTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  crownPill: {
    minWidth: 54,
    alignItems: 'flex-end',
  },
  crownCountText: {
    fontSize: 14,
    fontWeight: '800',
  },
  scrollContent: {
    padding: 16,
    gap: 14,
    maxWidth: 500,
    width: '100%',
    alignSelf: 'center',
  },
  progressCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 15,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  progressTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  progressCount: {
    fontSize: 14,
    fontWeight: '800',
  },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  metaBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  metaPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  metaPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  progressHint: {
    fontSize: 11,
    marginTop: 8,
  },
  calendarCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  monthArrow: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthArrowText: {
    fontSize: 24,
    fontWeight: '700',
  },
  monthLabel: {
    fontSize: 16,
    fontWeight: '800',
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekdayLabel: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
  },
  daysGrid: {
    width: '100%',
  },
  calendarWeekRow: {
    flexDirection: 'row',
    width: '100%',
  },
  dayCellWrapper: {
    flex: 1,
    aspectRatio: 1,
    padding: 3,
  },
  dayCell: {
    flex: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumber: {
    fontSize: 13,
    fontWeight: '700',
  },
  doneDayNumber: {
    fontSize: 9,
    fontWeight: '800',
    lineHeight: 11,
  },
  playDailyBtn: {
    borderRadius: 16,
    paddingVertical: 15,
    paddingHorizontal: 18,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 4,
  },
  playDailyTitle: {
    fontSize: 16,
    fontWeight: '900',
  },
  playDailySub: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
});
