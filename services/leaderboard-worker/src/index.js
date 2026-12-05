const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const VALID_HANDLE_REGEX = /^[A-Z][a-z]{2,14}[A-Z][a-z]{2,14}\d{2}$/;
const VALID_PLAYER_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const VALID_DAY_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_WEEK_KEY_REGEX = /^\d{4}-W\d{2}$/;

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      ...CORS_HEADERS,
    },
  });
}

function slugifyGame(raw) {
  const cleaned = String(raw || 'solitaire')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return cleaned || 'solitaire';
}

function utcDayBucket(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

function isoWeekBucket(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

async function computePlayerRank(db, game, periodType, periodKey, playerId) {
  const row = await db
    .prepare(
      `SELECT score, time_seconds, moves, wins, handle
         FROM leaderboard_scores
        WHERE game = ? AND period_type = ? AND period_key = ? AND player_id = ?`
    )
    .bind(game, periodType, periodKey, playerId)
    .first();

  const totalRow = await db
    .prepare(
      `SELECT COUNT(*) AS total
         FROM leaderboard_scores
        WHERE game = ? AND period_type = ? AND period_key = ?`
    )
    .bind(game, periodType, periodKey)
    .first();

  const totalPlayers = Number(totalRow?.total || 0);
  if (!row) {
    return { rank: null, totalPlayers, entry: null };
  }

  const aheadRow = await db
    .prepare(
      `SELECT COUNT(*) AS ahead
         FROM leaderboard_scores
        WHERE game = ? AND period_type = ? AND period_key = ?
          AND (
            score > ?
            OR (score = ? AND time_seconds < ?)
            OR (score = ? AND time_seconds = ? AND moves < ?)
          )`
    )
    .bind(
      game,
      periodType,
      periodKey,
      row.score,
      row.score,
      row.time_seconds,
      row.score,
      row.time_seconds,
      row.moves
    )
    .first();

  return {
    rank: Number(aheadRow?.ahead || 0) + 1,
    totalPlayers,
    entry: {
      handle: row.handle,
      score: Number(row.score),
      timeSeconds: Number(row.time_seconds),
      moves: Number(row.moves),
      wins: Number(row.wins || 1),
    },
  };
}

async function computePlayerChampionBadges(db, game, playerId, todayKey, currentWeekKey) {
  if (!playerId) return [];
  const badges = new Set();

  try {
    const dailyRows = await db
      .prepare(
        `SELECT s.period_key,
                1 + (
                  SELECT COUNT(*) FROM leaderboard_scores o
                   WHERE o.game = s.game
                     AND o.period_type = s.period_type
                     AND o.period_key = s.period_key
                     AND (
                       o.score > s.score
                       OR (o.score = s.score AND o.time_seconds < s.time_seconds)
                       OR (o.score = s.score AND o.time_seconds = s.time_seconds AND o.moves < s.moves)
                     )
                ) AS finish_rank
           FROM leaderboard_scores s
          WHERE s.game = ? AND s.period_type = 'daily' AND s.player_id = ? AND s.period_key < ?
          LIMIT 60`
      )
      .bind(game, playerId, todayKey)
      .all();

    for (const r of dailyRows?.results || []) {
      const rank = Number(r.finish_rank);
      if (rank === 1) badges.add('daily_1');
      if (rank <= 10) badges.add('daily_10');
      if (rank <= 50) badges.add('daily_50');
    }

    const weeklyRows = await db
      .prepare(
        `SELECT s.period_key,
                1 + (
                  SELECT COUNT(*) FROM leaderboard_scores o
                   WHERE o.game = s.game
                     AND o.period_type = s.period_type
                     AND o.period_key = s.period_key
                     AND (
                       o.score > s.score
                       OR (o.score = s.score AND o.time_seconds < s.time_seconds)
                       OR (o.score = s.score AND o.time_seconds = s.time_seconds AND o.moves < s.moves)
                     )
                ) AS finish_rank
           FROM leaderboard_scores s
          WHERE s.game = ? AND s.period_type = 'weekly' AND s.player_id = ? AND s.period_key < ?
          LIMIT 30`
      )
      .bind(game, playerId, currentWeekKey)
      .all();

    for (const r of weeklyRows?.results || []) {
      const rank = Number(r.finish_rank);
      if (rank === 1) badges.add('weekly_1');
      if (rank <= 10) badges.add('weekly_10');
    }
  } catch (err) {
    console.error(JSON.stringify({ event: 'leaderboard_badges_error', detail: String(err).slice(0, 200) }));
  }

  return Array.from(badges);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      return jsonResponse({
        ok: true,
        service: 'gamerboy-leaderboards',
        d1Bound: Boolean(env?.DB),
      });
    }

    if (!env?.DB) {
      return jsonResponse({ ok: false, error: 'Database not configured' }, 503);
    }

    if (url.pathname === '/leaderboard' && request.method === 'GET') {
      const game = slugifyGame(url.searchParams.get('game'));
      const period = url.searchParams.get('period') === 'weekly' ? 'weekly' : 'daily';
      const now = new Date();
      const todayKey = utcDayBucket(now);
      const currentWeekKey = isoWeekBucket(now);
      const rawKey = url.searchParams.get('key') || '';
      const periodKey =
        period === 'daily'
          ? VALID_DAY_KEY_REGEX.test(rawKey)
            ? rawKey
            : todayKey
          : VALID_WEEK_KEY_REGEX.test(rawKey)
          ? rawKey
          : currentWeekKey;
      const playerId = (url.searchParams.get('playerId') || '').trim();

      const topRes = await env.DB.prepare(
        `SELECT player_id, handle, score, time_seconds, moves, wins
           FROM leaderboard_scores
          WHERE game = ? AND period_type = ? AND period_key = ?
          ORDER BY score DESC, time_seconds ASC, moves ASC
          LIMIT 50`
      )
        .bind(game, period, periodKey)
        .all();

      const entries = (topRes?.results || []).map((r, idx) => ({
        rank: idx + 1,
        handle: r.handle,
        score: Number(r.score),
        timeSeconds: Number(r.time_seconds),
        moves: Number(r.moves),
        wins: Number(r.wins || 1),
        isMe: Boolean(playerId && r.player_id === playerId),
      }));

      const [me, badges] = await Promise.all([
        VALID_PLAYER_ID_REGEX.test(playerId)
          ? computePlayerRank(env.DB, game, period, periodKey, playerId)
          : Promise.resolve({ rank: null, totalPlayers: entries.length, entry: null }),
        VALID_PLAYER_ID_REGEX.test(playerId)
          ? computePlayerChampionBadges(env.DB, game, playerId, todayKey, currentWeekKey)
          : Promise.resolve([]),
      ]);

      return jsonResponse({
        ok: true,
        game,
        period,
        periodKey,
        totalPlayers: me.totalPlayers,
        entries,
        me: me.rank ? { rank: me.rank, ...me.entry } : null,
        badges,
      });
    }

    if (url.pathname === '/leaderboard/submit' && request.method === 'POST') {
      let payload;
      try {
        const text = await request.text();
        if (text.length > 2048) return jsonResponse({ ok: false, error: 'Payload too large' }, 413);
        payload = JSON.parse(text);
      } catch {
        return jsonResponse({ ok: false, error: 'Invalid JSON body' }, 400);
      }

      const game = slugifyGame(payload?.game);
      const playerId = typeof payload?.playerId === 'string' ? payload.playerId.trim() : '';
      const handle = typeof payload?.handle === 'string' ? payload.handle.trim() : '';
      const score = Math.round(Number(payload?.score));
      const timeSeconds = Math.round(Number(payload?.timeSeconds));
      const moves = Math.round(Number(payload?.moves));

      if (!VALID_PLAYER_ID_REGEX.test(playerId)) {
        return jsonResponse({ ok: false, error: 'Invalid playerId' }, 400);
      }
      if (!VALID_HANDLE_REGEX.test(handle)) {
        return jsonResponse({ ok: false, error: 'Invalid studio handle format' }, 400);
      }
      if (!Number.isFinite(score) || score < 1 || score > 2000) {
        return jsonResponse({ ok: false, error: 'Invalid score range' }, 400);
      }
      if (!Number.isFinite(timeSeconds) || timeSeconds < 8 || timeSeconds > 86400) {
        return jsonResponse({ ok: false, error: 'Invalid time range' }, 400);
      }
      if (!Number.isFinite(moves) || moves < 52 || moves > 2000) {
        return jsonResponse({ ok: false, error: 'Invalid moves range' }, 400);
      }

      const now = new Date();
      const todayKey = utcDayBucket(now);
      const weekKey = isoWeekBucket(now);
      const dayKey =
        typeof payload?.dayKey === 'string' && VALID_DAY_KEY_REGEX.test(payload.dayKey)
          ? payload.dayKey
          : todayKey;
      const nowIso = now.toISOString();

      await env.DB.prepare(
        `INSERT INTO leaderboard_scores
           (game, period_type, period_key, player_id, handle, score, time_seconds, moves, wins, updated_at)
         VALUES (?, 'daily', ?, ?, ?, ?, ?, ?, 1, ?)
         ON CONFLICT(game, period_type, period_key, player_id) DO UPDATE SET
           handle = excluded.handle,
           wins = leaderboard_scores.wins + 1,
           score = CASE WHEN excluded.score > leaderboard_scores.score THEN excluded.score ELSE leaderboard_scores.score END,
           time_seconds = CASE
             WHEN excluded.score > leaderboard_scores.score THEN excluded.time_seconds
             WHEN excluded.score = leaderboard_scores.score AND excluded.time_seconds < leaderboard_scores.time_seconds THEN excluded.time_seconds
             ELSE leaderboard_scores.time_seconds
           END,
           moves = CASE
             WHEN excluded.score > leaderboard_scores.score THEN excluded.moves
             WHEN excluded.score = leaderboard_scores.score AND excluded.time_seconds < leaderboard_scores.time_seconds THEN excluded.moves
             WHEN excluded.score = leaderboard_scores.score AND excluded.time_seconds = leaderboard_scores.time_seconds AND excluded.moves < leaderboard_scores.moves THEN excluded.moves
             ELSE leaderboard_scores.moves
           END,
           updated_at = excluded.updated_at`
      )
        .bind(game, dayKey, playerId, handle, score, timeSeconds, moves, nowIso)
        .run();

      await env.DB.prepare(
        `INSERT INTO leaderboard_scores
           (game, period_type, period_key, player_id, handle, score, time_seconds, moves, wins, updated_at)
         VALUES (?, 'weekly', ?, ?, ?, ?, ?, ?, 1, ?)
         ON CONFLICT(game, period_type, period_key, player_id) DO UPDATE SET
           handle = excluded.handle,
           score = leaderboard_scores.score + excluded.score,
           wins = leaderboard_scores.wins + 1,
           time_seconds = MIN(leaderboard_scores.time_seconds, excluded.time_seconds),
           moves = MIN(leaderboard_scores.moves, excluded.moves),
           updated_at = excluded.updated_at`
      )
        .bind(game, weekKey, playerId, handle, score, timeSeconds, moves, nowIso)
        .run();

      const [daily, weekly, badges] = await Promise.all([
        computePlayerRank(env.DB, game, 'daily', dayKey, playerId),
        computePlayerRank(env.DB, game, 'weekly', weekKey, playerId),
        computePlayerChampionBadges(env.DB, game, playerId, todayKey, weekKey),
      ]);

      return jsonResponse({
        ok: true,
        dayKey,
        weekKey,
        dailyRank: daily.rank,
        dailyTotal: daily.totalPlayers,
        weeklyRank: weekly.rank,
        weeklyTotal: weekly.totalPlayers,
        badges,
      });
    }

    if (url.pathname === '/leaderboard/handle' && request.method === 'POST') {
      let payload;
      try {
        payload = await request.json();
      } catch {
        return jsonResponse({ ok: false, error: 'Invalid JSON body' }, 400);
      }

      const playerId = typeof payload?.playerId === 'string' ? payload.playerId.trim() : '';
      const handle = typeof payload?.handle === 'string' ? payload.handle.trim() : '';

      if (!VALID_PLAYER_ID_REGEX.test(playerId) || !VALID_HANDLE_REGEX.test(handle)) {
        return jsonResponse({ ok: false, error: 'Invalid playerId or handle' }, 400);
      }

      await env.DB.prepare(`UPDATE leaderboard_scores SET handle = ? WHERE player_id = ?`)
        .bind(handle, playerId)
        .run();

      return jsonResponse({ ok: true, handle });
    }

    return jsonResponse({ ok: false, error: 'Not found' }, 404);
  },
};
