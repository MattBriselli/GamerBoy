import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AppTheme,
  CHAMPION_BADGES,
  ChampionBadgeId,
  fetchLeaderboard,
  flushPendingHandleSync,
  flushPendingLeaderboardScores,
  getPendingLeaderboardScoreCount,
  LeaderboardPeriod,
  LeaderboardResponse,
  LeaderboardSort,
  loadCachedLeaderboard,
  PlayerIdentity,
} from '@gamerboy/core';
import { formatDuration } from '../components/TopHud';

const SORT_OPTIONS: { id: LeaderboardSort; label: string }[] = [
  { id: 'score', label: '🏆 Score' },
  { id: 'time', label: '⚡ Time' },
  { id: 'moves', label: '🎯 Moves' },
  { id: 'streak', label: '🔥 Streak' },
];

export interface LeaderboardModalProps {
  visible: boolean;
  theme: AppTheme;
  identity: PlayerIdentity | null;
  earnedBadges: string[];
  onClose: () => void;
  onRerollHandle: () => Promise<void> | void;
  onBadgesSynced?: (badges: ChampionBadgeId[]) => void;
}

function rankMedal(rank: number): string {
  if (rank === 1) return '🥇';
  if (rank === 2) return '🥈';
  if (rank === 3) return '🥉';
  return `#${rank}`;
}

function formatCachedAge(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'earlier';
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60_000));
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.round(diffHr / 24);
  return `${diffDays}d ago`;
}

export function LeaderboardModal({
  visible,
  theme,
  identity,
  earnedBadges,
  onClose,
  onRerollHandle,
  onBadgesSynced,
}: LeaderboardModalProps) {
  const [period, setPeriod] = useState<LeaderboardPeriod>('daily');
  const [sort, setSort] = useState<LeaderboardSort>('score');
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [isOfflineCache, setIsOfflineCache] = useState(false);
  const [pendingScoreCount, setPendingScoreCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rerolling, setRerolling] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const triggerRefresh = useCallback(() => {
    setLoading(true);
    setError(null);
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;

    const run = async () => {
      setLoading(true);
      setError(null);

      // 1. Hydrate from local cache immediately so offline opens feel instant
      const [cached, queuedBefore] = await Promise.all([
        loadCachedLeaderboard({ game: 'solitaire', period, sort }),
        getPendingLeaderboardScoreCount(),
      ]);
      if (cancelled) return;

      setPendingScoreCount(queuedBefore);
      if (cached) {
        setData(cached.data);
        setCachedAt(cached.cachedAt);
      } else {
        setData(null);
        setCachedAt(null);
      }

      // 2. Push any offline handle changes or queued wins before fetching fresh standings
      await flushPendingHandleSync();
      if (cancelled) return;

      const flushRes = await flushPendingLeaderboardScores({
        latestHandle: identity?.handle,
      });
      if (cancelled) return;
      setPendingScoreCount(flushRes.remaining);
      if (flushRes.badges.length > 0 && onBadgesSynced) {
        onBadgesSynced(flushRes.badges);
      }

      // 3. Always attempt read-only GET /leaderboard (write rate limits shouldn't hide live standings)
      const res = await fetchLeaderboard({
        game: 'solitaire',
        period,
        sort,
        playerId: identity?.playerId,
      });
      if (cancelled) return;

      if (!res) {
        if (cached) {
          setIsOfflineCache(true);
          setError(null);
        } else {
          setIsOfflineCache(false);
          setError(
            'Could not load leaderboard right now. Your offline wins are saved and will sync automatically when you reconnect.'
          );
        }
      } else {
        setError(null);
        setIsOfflineCache(false);
        setCachedAt(null);
        setData(res);
        if (res.badges?.length && onBadgesSynced) {
          onBadgesSynced(res.badges);
        }
      }
      setLoading(false);
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [visible, period, sort, refreshTick, identity?.playerId, identity?.handle, onBadgesSynced]);

  const handleSelectPeriod = (nextPeriod: LeaderboardPeriod) => {
    if (nextPeriod === period) return;
    setLoading(true);
    setError(null);
    setIsOfflineCache(false);
    setData(null);
    setCachedAt(null);
    setPeriod(nextPeriod);
  };

  const handleSelectSort = (nextSort: LeaderboardSort) => {
    if (nextSort === sort) return;
    setLoading(true);
    setError(null);
    setIsOfflineCache(false);
    setData(null);
    setCachedAt(null);
    setSort(nextSort);
  };

  const isLoadingView = loading || (visible && !data && !error);

  const handleRerollPress = async () => {
    if (rerolling) return;
    setRerolling(true);
    try {
      await onRerollHandle();
    } finally {
      setRerolling(false);
    }
  };

  const mergedBadgeSet = new Set<string>([
    ...earnedBadges,
    ...(data?.badges ?? []),
  ]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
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
                🌍 Global Leaderboard
              </Text>
              <Text
                style={[styles.headerSub, { color: theme.textMuted }]}
                numberOfLines={1}
              >
                GB Solitaire • Daily &amp; Weekly Champions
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

          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Studio Handle Identity Card */}
            {identity && (
              <View
                style={[
                  styles.identityCard,
                  {
                    backgroundColor: theme.surfaceElevated,
                    borderColor: theme.surfaceBorder,
                  },
                ]}
              >
                <View style={styles.identityRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.identityEyebrow, { color: theme.accent }]}>
                      YOUR STUDIO HANDLE
                    </Text>
                    <Text
                      style={[styles.identityHandle, { color: theme.textPrimary }]}
                      numberOfLines={1}
                    >
                      {identity.handle}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => void handleRerollPress()}
                    disabled={rerolling}
                    style={({ pressed }) => [
                      styles.rerollBtn,
                      {
                        backgroundColor: theme.accentSoft,
                        borderColor: theme.accent,
                        opacity: pressed || rerolling ? 0.65 : 1,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Reroll studio handle"
                  >
                    <Text style={[styles.rerollText, { color: theme.accent }]}>
                      {rerolling ? '...' : '🎲 Reroll'}
                    </Text>
                  </Pressable>
                </View>

                {mergedBadgeSet.size > 0 && (
                  <View style={styles.earnedChipsRow}>
                    {CHAMPION_BADGES.filter((b) => mergedBadgeSet.has(b.id)).map((badge) => (
                      <View
                        key={badge.id}
                        style={[
                          styles.earnedChip,
                          {
                            backgroundColor: theme.accentSoft,
                            borderColor: theme.accent,
                          },
                        ]}
                      >
                        <Text style={styles.earnedChipIcon}>{badge.icon}</Text>
                        <Text
                          style={[styles.earnedChipText, { color: theme.accent }]}
                        >
                          {badge.title}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            )}

            {/* Period Toggle + Meta */}
            <View style={styles.controlsRow}>
              <View
                style={[
                  styles.segmented,
                  {
                    backgroundColor: theme.slotBg,
                    borderColor: theme.surfaceBorder,
                  },
                ]}
              >
                {(['daily', 'weekly'] as LeaderboardPeriod[]).map((p) => {
                  const active = period === p;
                  return (
                    <Pressable
                      key={p}
                      onPress={() => handleSelectPeriod(p)}
                      style={[
                        styles.segBtn,
                        active && { backgroundColor: theme.accent },
                      ]}
                    >
                      <Text
                        style={[
                          styles.segText,
                          { color: active ? theme.accentText : theme.textSecondary },
                        ]}
                      >
                        {p === 'daily' ? 'Today' : 'This Week'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                onPress={triggerRefresh}
                disabled={loading}
                style={({ pressed }) => [
                  styles.refreshBtn,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.surfaceBorder,
                    opacity: pressed || loading ? 0.6 : 1,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Refresh leaderboard"
              >
                <Text style={[styles.refreshText, { color: theme.textSecondary }]}>
                  ↻ Refresh
                </Text>
              </Pressable>
            </View>

            {/* Sort Metric Pills */}
            <View style={styles.sortRow}>
              {SORT_OPTIONS.map((opt) => {
                const active = sort === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => handleSelectSort(opt.id)}
                    style={[
                      styles.sortChip,
                      {
                        backgroundColor: active ? theme.accent : theme.surface,
                        borderColor: active ? theme.accent : theme.surfaceBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.sortChipText,
                        { color: active ? theme.accentText : theme.textSecondary },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                      maxFontSizeMultiplier={1.15}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.periodMetaRow}>
              <Text
                style={[styles.periodMetaText, { color: theme.textMuted, flexShrink: 1 }]}
                numberOfLines={1}
              >
                {sort === 'time'
                  ? `Fastest win${data?.periodKey ? ` • ${data.periodKey}` : ''}`
                  : sort === 'moves'
                  ? `Fewest moves${data?.periodKey ? ` • ${data.periodKey}` : ''}`
                  : sort === 'streak'
                  ? `Best win streak${data?.periodKey ? ` • ${data.periodKey}` : ''}`
                  : period === 'daily'
                  ? `Best single-game score • ${data?.periodKey ?? 'Today (UTC)'}`
                  : `Total weekly score • ${data?.periodKey ?? 'This Week'}`}
              </Text>
              {data && (
                <Text
                  style={[styles.periodMetaText, { color: theme.textSecondary }]}
                  numberOfLines={1}
                >
                  {data.totalPlayers} {data.totalPlayers === 1 ? 'player' : 'players'}
                </Text>
              )}
            </View>

            {/* Offline Cached Banner */}
            {(isOfflineCache || pendingScoreCount > 0) && (
              <View
                style={[
                  styles.offlineBanner,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.surfaceBorder,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.offlineBannerText,
                    { color: theme.textSecondary },
                  ]}
                >
                  {isOfflineCache
                    ? `📡 Offline • Showing cached standings${
                        cachedAt ? ` (${formatCachedAge(cachedAt)})` : ''
                      }${
                        pendingScoreCount > 0
                          ? ` • ${pendingScoreCount} ${
                              pendingScoreCount === 1 ? 'win' : 'wins'
                            } queued to sync`
                          : ''
                      }`
                    : `⏳ ${pendingScoreCount} offline ${
                        pendingScoreCount === 1 ? 'win' : 'wins'
                      } waiting to sync`}
                </Text>
              </View>
            )}

            {/* Your Current Rank Pill */}
            {data?.me && (
              <View
                style={[
                  styles.myRankCard,
                  {
                    backgroundColor: theme.accentSoft,
                    borderColor: theme.accent,
                  },
                ]}
              >
                <Text style={[styles.myRankTitle, { color: theme.accent }]}>
                  Your Rank: #{data.me.rank} of {data.totalPlayers}
                </Text>
                <Text style={[styles.myRankSub, { color: theme.textPrimary }]}>
                  {sort === 'time'
                    ? `${formatDuration(data.me.timeSeconds)} • ${data.me.moves} moves`
                    : sort === 'moves'
                    ? `${data.me.moves} moves • ${formatDuration(data.me.timeSeconds)}`
                    : sort === 'streak'
                    ? `${data.me.bestStreak} best streak${
                        data.me.winRate !== null ? ` • ${data.me.winRate}% win` : ''
                      }`
                    : `${data.me.score} pts${
                        period === 'daily'
                          ? ` • ${formatDuration(data.me.timeSeconds)}`
                          : ` • ${data.me.wins} ${data.me.wins === 1 ? 'win' : 'wins'}`
                      }`}
                </Text>
              </View>
            )}

            {/* Standings List */}
            {isLoadingView && !data ? (
              <View style={styles.centerState}>
                <ActivityIndicator size="large" color={theme.accent} />
                <Text style={[styles.stateText, { color: theme.textMuted }]}>
                  Loading global standings...
                </Text>
              </View>
            ) : error ? (
              <View
                style={[
                  styles.emptyCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.surfaceBorder,
                  },
                ]}
              >
                <Text style={styles.emptyIcon}>📡</Text>
                <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
                  Offline or Unavailable
                </Text>
                <Text style={[styles.emptySub, { color: theme.textMuted }]}>
                  {error}
                </Text>
              </View>
            ) : data && data.entries.length === 0 ? (
              <View
                style={[
                  styles.emptyCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.surfaceBorder,
                  },
                ]}
              >
                <Text style={styles.emptyIcon}>👑</Text>
                <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
                  Claim the #1 Spot!
                </Text>
                <Text style={[styles.emptySub, { color: theme.textMuted }]}>
                  No scores posted for this {period === 'daily' ? 'day' : 'week'} yet. Win a game of Solitaire to set the pace!
                </Text>
              </View>
            ) : (
              <View
                style={[
                  styles.boardCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.surfaceBorder,
                  },
                ]}
              >
                {(data?.entries ?? []).map((entry, idx) => (
                  <View key={`${entry.rank}-${entry.handle}`}>
                    {idx > 0 && (
                      <View
                        style={[
                          styles.divider,
                          { backgroundColor: theme.surfaceBorder },
                        ]}
                      />
                    )}
                    <View
                      style={[
                        styles.entryRow,
                        entry.isMe && { backgroundColor: theme.accentSoft },
                      ]}
                    >
                      <View style={styles.rankCol}>
                        <Text
                          style={[
                            styles.rankText,
                            {
                              color:
                                entry.rank <= 3
                                  ? theme.accent
                                  : theme.textSecondary,
                            },
                          ]}
                        >
                          {rankMedal(entry.rank)}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={styles.handleLine}>
                          <Text
                            style={[
                              styles.entryHandle,
                              { color: theme.textPrimary },
                            ]}
                            numberOfLines={1}
                          >
                            {entry.handle}
                          </Text>
                          {entry.isMe && (
                            <View
                              style={[
                                styles.youPill,
                                { backgroundColor: theme.accent },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.youPillText,
                                  { color: theme.accentText },
                                ]}
                              >
                                YOU
                              </Text>
                            </View>
                          )}
                        </View>
                        <Text style={[styles.entryMeta, { color: theme.textMuted }]}>
                          {sort === 'streak'
                            ? `${
                                entry.winRate !== null ? `${entry.winRate}% win rate • ` : ''
                              }${entry.gamesWon || entry.wins} wins • current ${entry.currentStreak}`
                            : sort === 'time'
                            ? `${entry.moves} moves • ${entry.score} pts`
                            : sort === 'moves'
                            ? `${formatDuration(entry.timeSeconds)} • ${entry.score} pts`
                            : period === 'daily'
                            ? `${formatDuration(entry.timeSeconds)} • ${entry.moves} moves${
                                entry.winRate !== null ? ` • ${entry.winRate}% win` : ''
                              }`
                            : `${entry.wins} ${entry.wins === 1 ? 'win' : 'wins'} • best ${formatDuration(entry.timeSeconds)}${
                                entry.winRate !== null ? ` • ${entry.winRate}% win` : ''
                              }`}
                        </Text>
                      </View>
                      <View style={styles.scoreCol}>
                        <Text style={[styles.entryScore, { color: theme.textPrimary }]}>
                          {sort === 'time'
                            ? formatDuration(entry.timeSeconds)
                            : sort === 'moves'
                            ? String(entry.moves)
                            : sort === 'streak'
                            ? `${entry.bestStreak}🔥`
                            : String(entry.score)}
                        </Text>
                        <Text style={[styles.entryScoreUnit, { color: theme.textMuted }]}>
                          {sort === 'time'
                            ? 'time'
                            : sort === 'moves'
                            ? 'moves'
                            : sort === 'streak'
                            ? 'streak'
                            : 'pts'}
                        </Text>
                      </View>
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* Champion Badges Showcase */}
            <Text
              style={[
                styles.sectionHeader,
                { color: theme.accent, marginTop: 22 },
              ]}
            >
              GLOBAL CHAMPION BADGES
            </Text>
            <Text style={[styles.badgeIntro, { color: theme.textMuted }]}>
              Awarded permanently when a Daily or Weekly board closes with you in the Top 50, Top 10, or #1.
            </Text>
            <View style={styles.badgesGrid}>
              {CHAMPION_BADGES.map((badge) => {
                const earned = mergedBadgeSet.has(badge.id);
                return (
                  <View
                    key={badge.id}
                    style={[
                      styles.badgeTile,
                      {
                        backgroundColor: theme.surface,
                        borderColor: earned ? theme.accent : theme.surfaceBorder,
                        opacity: earned ? 1 : 0.6,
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
    fontWeight: '600',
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
  scrollContent: {
    padding: 18,
    paddingBottom: 32,
    maxWidth: 500,
    width: '100%',
    alignSelf: 'center',
  },
  identityCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  identityEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  identityHandle: {
    fontSize: 20,
    fontWeight: '900',
    marginTop: 2,
  },
  rerollBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  rerollText: {
    fontSize: 12,
    fontWeight: '800',
  },
  earnedChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  earnedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  earnedChipIcon: {
    fontSize: 12,
  },
  earnedChipText: {
    fontSize: 11,
    fontWeight: '800',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  segmented: {
    flex: 1,
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 3,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
  },
  segText: {
    fontSize: 13,
    fontWeight: '800',
  },
  refreshBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  refreshText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sortRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 10,
  },
  sortChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  sortChipText: {
    fontSize: 11,
    fontWeight: '800',
  },
  periodMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    marginBottom: 12,
  },
  periodMetaText: {
    fontSize: 11,
    fontWeight: '600',
  },
  offlineBanner: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12,
  },
  offlineBannerText: {
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 16,
  },
  myRankCard: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  myRankTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  myRankSub: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  centerState: {
    paddingVertical: 36,
    alignItems: 'center',
    gap: 10,
  },
  stateText: {
    fontSize: 13,
    fontWeight: '600',
  },
  emptyCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
  },
  emptyIcon: {
    fontSize: 32,
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  emptySub: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  boardCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 10,
  },
  rankCol: {
    width: 34,
    alignItems: 'center',
  },
  rankText: {
    fontSize: 14,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  handleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  entryHandle: {
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 1,
  },
  youPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  youPillText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  entryMeta: {
    fontSize: 11,
    marginTop: 2,
  },
  scoreCol: {
    alignItems: 'flex-end',
  },
  entryScore: {
    fontSize: 16,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  entryScoreUnit: {
    fontSize: 10,
    fontWeight: '700',
  },
  sectionHeader: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  badgeIntro: {
    fontSize: 12,
    marginBottom: 10,
    lineHeight: 17,
  },
  badgesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  badgeTile: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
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
    fontWeight: '900',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  badgeTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  badgeDesc: {
    fontSize: 11,
    marginTop: 2,
    lineHeight: 15,
  },
});
