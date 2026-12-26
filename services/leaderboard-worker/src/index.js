const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const VALID_HANDLE_REGEX = /^[A-Z][a-z]{2,14}[A-Z][a-z]{2,14}\d{2}$/;
const VALID_PLAYER_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const VALID_SUBMISSION_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const VALID_DAY_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_WEEK_KEY_REGEX = /^\d{4}-W\d{2}$/;
const VALID_SORTS = new Set(['score', 'time', 'moves', 'streak']);

function getGameScoreBounds(game) {
  if (game === 'solitaire') {
    return {
      minScore: 1,
      maxScore: 2000,
      minTimeSeconds: 8,
      maxTimeSeconds: 86400,
      minMoves: 52,
      maxMoves: 2000,
    };
  }
  return {
    minScore: 0,
    maxScore: 1_000_000,
    minTimeSeconds: 1,
    maxTimeSeconds: 86400,
    minMoves: 0,
    maxMoves: 100_000,
  };
}
const BOT_UA_REGEX =
  /bot|crawl|spider|slurp|mediapartners-google|adsbot-google|apis-google|google-read-aloud|google-inspectiontool|google-extended|chatgpt-user|perplexity-user|claude-user|meta-externalagent|anthropic-ai|headlesschrome|playwright|puppeteer|lighthouse|gtmetrix|pingdom|uptimerobot/i;
const LEADERBOARD_WRITE_MAX_PER_HOUR = 45;

function isBotRequest(request) {
  const ua = (request.headers.get('User-Agent') || '').trim();
  if (!ua) return true;
  return BOT_UA_REGEX.test(ua);
}

function utcHourBucket(now = new Date()) {
  const d = new Date(now);
  d.setUTCMinutes(0, 0, 0);
  return d.toISOString().replace('.000Z', 'Z');
}

async function sha256Hex(input) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
}

async function checkWriteRateLimit(request, env, ctx, bucketPrefix) {
  if (!env?.DB) return false;
  try {
    const ip = request.headers.get('CF-Connecting-IP') || '0.0.0.0';
    const hourBucket = utcHourBucket();
    const salt = env.IP_HASH_SALT || 'gamerboy-lb';
    const ipHash = await sha256Hex(`${salt}:${bucketPrefix}:${hourBucket}:${ip}`);
    const row = await env.DB.prepare(
      `INSERT INTO leaderboard_rate_limits (hour_bucket, ip_hash, count)
       VALUES (?, ?, 1)
       ON CONFLICT(hour_bucket, ip_hash) DO UPDATE SET
         count = leaderboard_rate_limits.count + 1
       RETURNING count`
    )
      .bind(hourBucket, ipHash)
      .first();
    if (Number(row?.count || 0) === 1) {
      const pruneCutoff = utcHourBucket(new Date(Date.now() - 24 * 3600_000));
      const prunePromise = env.DB.prepare(
        `DELETE FROM leaderboard_rate_limits WHERE hour_bucket < ?`
      )
        .bind(pruneCutoff)
        .run()
        .catch(() => {});
      if (ctx?.waitUntil) {
        ctx.waitUntil(prunePromise);
      }
    }
    return Number(row?.count || 0) > LEADERBOARD_WRITE_MAX_PER_HOUR;
  } catch {
    return false;
  }
}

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

function normalizeSort(raw) {
  const s = String(raw || 'score').trim().toLowerCase();
  return VALID_SORTS.has(s) ? s : 'score';
}

function clampStat(raw, max = 100000) {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, max);
}

function computeWinRate(gamesWon, gamesStarted) {
  if (!gamesStarted || gamesStarted <= 0) return null;
  const clampedWon = Math.min(gamesWon, gamesStarted);
  return Math.round((clampedWon / gamesStarted) * 100);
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

function orderClauseForSort(sort) {
  switch (sort) {
    case 'time':
      return 'ORDER BY time_seconds ASC, moves ASC, score DESC';
    case 'moves':
      return 'ORDER BY moves ASC, time_seconds ASC, score DESC';
    case 'streak':
      return 'ORDER BY best_streak DESC, current_streak DESC, games_won DESC, score DESC';
    case 'score':
    default:
      return 'ORDER BY score DESC, time_seconds ASC, moves ASC';
  }
}

async function computePlayerRank(db, game, periodType, periodKey, playerId, sort = 'score') {
  const row = await db
    .prepare(
      `SELECT score, time_seconds, moves, wins, handle,
              current_streak, best_streak, games_started, games_won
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

  let aheadQuery;
  let aheadBindings;
  if (sort === 'time') {
    aheadQuery = `SELECT COUNT(*) AS ahead FROM leaderboard_scores
       WHERE game = ? AND period_type = ? AND period_key = ?
         AND (
           time_seconds < ?
           OR (time_seconds = ? AND moves < ?)
           OR (time_seconds = ? AND moves = ? AND score > ?)
         )`;
    aheadBindings = [
      game, periodType, periodKey,
      row.time_seconds,
      row.time_seconds, row.moves,
      row.time_seconds, row.moves, row.score,
    ];
  } else if (sort === 'moves') {
    aheadQuery = `SELECT COUNT(*) AS ahead FROM leaderboard_scores
       WHERE game = ? AND period_type = ? AND period_key = ?
         AND (
           moves < ?
           OR (moves = ? AND time_seconds < ?)
           OR (moves = ? AND time_seconds = ? AND score > ?)
         )`;
    aheadBindings = [
      game, periodType, periodKey,
      row.moves,
      row.moves, row.time_seconds,
      row.moves, row.time_seconds, row.score,
    ];
  } else if (sort === 'streak') {
    aheadQuery = `SELECT COUNT(*) AS ahead FROM leaderboard_scores
       WHERE game = ? AND period_type = ? AND period_key = ?
         AND (
           best_streak > ?
           OR (best_streak = ? AND current_streak > ?)
           OR (best_streak = ? AND current_streak = ? AND games_won > ?)
           OR (best_streak = ? AND current_streak = ? AND games_won = ? AND score > ?)
         )`;
    aheadBindings = [
      game, periodType, periodKey,
      row.best_streak,
      row.best_streak, row.current_streak,
      row.best_streak, row.current_streak, row.games_won,
      row.best_streak, row.current_streak, row.games_won, row.score,
    ];
  } else {
    aheadQuery = `SELECT COUNT(*) AS ahead FROM leaderboard_scores
       WHERE game = ? AND period_type = ? AND period_key = ?
         AND (
           score > ?
           OR (score = ? AND time_seconds < ?)
           OR (score = ? AND time_seconds = ? AND moves < ?)
         )`;
    aheadBindings = [
      game, periodType, periodKey,
      row.score,
      row.score, row.time_seconds,
      row.score, row.time_seconds, row.moves,
    ];
  }

  const aheadRow = await db.prepare(aheadQuery).bind(...aheadBindings).first();
  const gamesStarted = Number(row.games_started || 0);
  const gamesWon = Number(row.games_won || 0);

  return {
    rank: Number(aheadRow?.ahead || 0) + 1,
    totalPlayers,
    entry: {
      handle: row.handle,
      score: Number(row.score),
      timeSeconds: Number(row.time_seconds),
      moves: Number(row.moves),
      wins: Number(row.wins || 1),
      currentStreak: Number(row.current_streak || 0),
      bestStreak: Number(row.best_streak || 0),
      gamesStarted,
      gamesWon,
      winRate: computeWinRate(gamesWon, gamesStarted),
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
  async fetch(request, env, ctx) {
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
      const sort = normalizeSort(url.searchParams.get('sort'));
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

      const orderClause = orderClauseForSort(sort);
      const topRes = await env.DB.prepare(
        `SELECT player_id, handle, score, time_seconds, moves, wins,
                current_streak, best_streak, games_started, games_won
           FROM leaderboard_scores
          WHERE game = ? AND period_type = ? AND period_key = ?
          ${orderClause}
          LIMIT 50`
      )
        .bind(game, period, periodKey)
        .all();

      const entries = (topRes?.results || []).map((r, idx) => {
        const gamesStarted = Number(r.games_started || 0);
        const gamesWon = Number(r.games_won || 0);
        return {
          rank: idx + 1,
          handle: r.handle,
          score: Number(r.score),
          timeSeconds: Number(r.time_seconds),
          moves: Number(r.moves),
          wins: Number(r.wins || 1),
          currentStreak: Number(r.current_streak || 0),
          bestStreak: Number(r.best_streak || 0),
          gamesStarted,
          gamesWon,
          winRate: computeWinRate(gamesWon, gamesStarted),
          isMe: Boolean(playerId && r.player_id === playerId),
        };
      });

      const [me, badges] = await Promise.all([
        VALID_PLAYER_ID_REGEX.test(playerId)
          ? computePlayerRank(env.DB, game, period, periodKey, playerId, sort)
          : env.DB.prepare(
              `SELECT COUNT(*) AS total
                 FROM leaderboard_scores
                WHERE game = ? AND period_type = ? AND period_key = ?`
            )
              .bind(game, period, periodKey)
              .first()
              .then((r) => ({ rank: null, totalPlayers: Number(r?.total || entries.length), entry: null })),
        VALID_PLAYER_ID_REGEX.test(playerId)
          ? computePlayerChampionBadges(env.DB, game, playerId, todayKey, currentWeekKey)
          : Promise.resolve([]),
      ]);

      return jsonResponse({
        ok: true,
        game,
        period,
        sort,
        periodKey,
        totalPlayers: me.totalPlayers,
        entries,
        me: me.rank ? { rank: me.rank, ...me.entry } : null,
        badges,
      });
    }

    if (url.pathname === '/leaderboard/submit' && request.method === 'POST') {
      if (isBotRequest(request)) {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }
      if (await checkWriteRateLimit(request, env, ctx, 'submit')) {
        return jsonResponse({ ok: false, error: 'Too many submissions. Please try again later.' }, 429);
      }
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
      const rawSubmissionId =
        typeof payload?.submissionId === 'string' ? payload.submissionId.trim() : '';
      const submissionId = rawSubmissionId || null;
      const rawScore = payload?.score;
      const rawTimeSeconds = payload?.timeSeconds;
      const rawMoves = payload?.moves;
      const score =
        typeof rawScore === 'number' && Number.isFinite(rawScore)
          ? Math.round(rawScore)
          : NaN;
      const timeSeconds =
        typeof rawTimeSeconds === 'number' && Number.isFinite(rawTimeSeconds)
          ? Math.round(rawTimeSeconds)
          : NaN;
      const moves =
        typeof rawMoves === 'number' && Number.isFinite(rawMoves)
          ? Math.round(rawMoves)
          : NaN;
      const currentStreak = clampStat(payload?.currentStreak, 10000);
      const bestStreak = Math.max(currentStreak, clampStat(payload?.bestStreak, 10000));
      const gamesWon = clampStat(payload?.gamesWon, 100000);
      const gamesStarted = Math.max(gamesWon, clampStat(payload?.gamesStarted, 100000));
      const bounds = getGameScoreBounds(game);

      if (!VALID_PLAYER_ID_REGEX.test(playerId)) {
        return jsonResponse({ ok: false, error: 'Invalid playerId' }, 400);
      }
      if (!VALID_HANDLE_REGEX.test(handle)) {
        return jsonResponse({ ok: false, error: 'Invalid studio handle format' }, 400);
      }
      if (submissionId && !VALID_SUBMISSION_ID_REGEX.test(submissionId)) {
        return jsonResponse({ ok: false, error: 'Invalid submissionId' }, 400);
      }
      if (!Number.isFinite(score) || score < bounds.minScore || score > bounds.maxScore) {
        return jsonResponse({ ok: false, error: 'Invalid score range' }, 400);
      }
      if (
        !Number.isFinite(timeSeconds) ||
        timeSeconds < bounds.minTimeSeconds ||
        timeSeconds > bounds.maxTimeSeconds
      ) {
        return jsonResponse({ ok: false, error: 'Invalid time range' }, 400);
      }
      if (!Number.isFinite(moves) || moves < bounds.minMoves || moves > bounds.maxMoves) {
        return jsonResponse({ ok: false, error: 'Invalid moves range' }, 400);
      }

      const now = new Date();
      const todayKey = utcDayBucket(now);
      const weekKey = isoWeekBucket(now);
      // Always file under current UTC day to prevent past-date #1 badge exploits and local/UTC mismatches
      const dayKey = todayKey;
      const nowIso = now.toISOString();

      let duplicate = false;
      try {
        if (submissionId) {
          const dailyStmt = env.DB.prepare(
            `INSERT INTO leaderboard_scores
               (game, period_type, period_key, player_id, handle, score, time_seconds, moves, wins,
                current_streak, best_streak, games_started, games_won, updated_at)
             SELECT ?, 'daily', ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?
              WHERE NOT EXISTS (
                SELECT 1 FROM leaderboard_submissions
                 WHERE game = ? AND player_id = ? AND submission_id = ?
              )
             ON CONFLICT(game, period_type, period_key, player_id) DO UPDATE SET
               handle = excluded.handle,
               wins = leaderboard_scores.wins + 1,
               score = MAX(leaderboard_scores.score, excluded.score),
               time_seconds = MIN(leaderboard_scores.time_seconds, excluded.time_seconds),
               moves = MIN(leaderboard_scores.moves, excluded.moves),
               current_streak = CASE
                 WHEN excluded.games_won >= leaderboard_scores.games_won THEN excluded.current_streak
                 ELSE leaderboard_scores.current_streak
               END,
               best_streak = MAX(leaderboard_scores.best_streak, excluded.best_streak),
               games_started = MAX(leaderboard_scores.games_started, excluded.games_started),
               games_won = MAX(leaderboard_scores.games_won, excluded.games_won),
               updated_at = excluded.updated_at`
          ).bind(
            game, dayKey, playerId, handle, score, timeSeconds, moves,
            currentStreak, bestStreak, gamesStarted, gamesWon, nowIso,
            game, playerId, submissionId
          );

          const weeklyStmt = env.DB.prepare(
            `INSERT INTO leaderboard_scores
               (game, period_type, period_key, player_id, handle, score, time_seconds, moves, wins,
                current_streak, best_streak, games_started, games_won, updated_at)
             SELECT ?, 'weekly', ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?
              WHERE NOT EXISTS (
                SELECT 1 FROM leaderboard_submissions
                 WHERE game = ? AND player_id = ? AND submission_id = ?
              )
             ON CONFLICT(game, period_type, period_key, player_id) DO UPDATE SET
               handle = excluded.handle,
               score = leaderboard_scores.score + excluded.score,
               wins = leaderboard_scores.wins + 1,
               time_seconds = MIN(leaderboard_scores.time_seconds, excluded.time_seconds),
               moves = MIN(leaderboard_scores.moves, excluded.moves),
               current_streak = CASE
                 WHEN excluded.games_won >= leaderboard_scores.games_won THEN excluded.current_streak
                 ELSE leaderboard_scores.current_streak
               END,
               best_streak = MAX(leaderboard_scores.best_streak, excluded.best_streak),
               games_started = MAX(leaderboard_scores.games_started, excluded.games_started),
               games_won = MAX(leaderboard_scores.games_won, excluded.games_won),
               updated_at = excluded.updated_at`
          ).bind(
            game, weekKey, playerId, handle, score, timeSeconds, moves,
            currentStreak, bestStreak, gamesStarted, gamesWon, nowIso,
            game, playerId, submissionId
          );

          const dedupeStmt = env.DB.prepare(
            `INSERT OR IGNORE INTO leaderboard_submissions
               (game, player_id, submission_id, created_at)
             VALUES (?, ?, ?, ?)`
          ).bind(game, playerId, submissionId, nowIso);

          const batchRes = await env.DB.batch([dailyStmt, weeklyStmt, dedupeStmt]);
          duplicate = Number(batchRes?.[2]?.meta?.changes ?? 1) === 0;

          if (!duplicate && Math.random() < 0.05) {
            const pruneCutoff = new Date(now.getTime() - 14 * 86400_000).toISOString();
            const prunePromise = env.DB.prepare(
              `DELETE FROM leaderboard_submissions WHERE created_at < ?`
            )
              .bind(pruneCutoff)
              .run()
              .catch(() => {});
            if (ctx?.waitUntil) {
              ctx.waitUntil(prunePromise);
            }
          }
        } else {
          const dailyStmt = env.DB.prepare(
            `INSERT INTO leaderboard_scores
               (game, period_type, period_key, player_id, handle, score, time_seconds, moves, wins,
                current_streak, best_streak, games_started, games_won, updated_at)
             VALUES (?, 'daily', ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
             ON CONFLICT(game, period_type, period_key, player_id) DO UPDATE SET
               handle = excluded.handle,
               wins = leaderboard_scores.wins + 1,
               score = MAX(leaderboard_scores.score, excluded.score),
               time_seconds = MIN(leaderboard_scores.time_seconds, excluded.time_seconds),
               moves = MIN(leaderboard_scores.moves, excluded.moves),
               current_streak = CASE
                 WHEN excluded.games_won >= leaderboard_scores.games_won THEN excluded.current_streak
                 ELSE leaderboard_scores.current_streak
               END,
               best_streak = MAX(leaderboard_scores.best_streak, excluded.best_streak),
               games_started = MAX(leaderboard_scores.games_started, excluded.games_started),
               games_won = MAX(leaderboard_scores.games_won, excluded.games_won),
               updated_at = excluded.updated_at`
          ).bind(
            game, dayKey, playerId, handle, score, timeSeconds, moves,
            currentStreak, bestStreak, gamesStarted, gamesWon, nowIso
          );

          const weeklyStmt = env.DB.prepare(
            `INSERT INTO leaderboard_scores
               (game, period_type, period_key, player_id, handle, score, time_seconds, moves, wins,
                current_streak, best_streak, games_started, games_won, updated_at)
             VALUES (?, 'weekly', ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
             ON CONFLICT(game, period_type, period_key, player_id) DO UPDATE SET
               handle = excluded.handle,
               score = leaderboard_scores.score + excluded.score,
               wins = leaderboard_scores.wins + 1,
               time_seconds = MIN(leaderboard_scores.time_seconds, excluded.time_seconds),
               moves = MIN(leaderboard_scores.moves, excluded.moves),
               current_streak = CASE
                 WHEN excluded.games_won >= leaderboard_scores.games_won THEN excluded.current_streak
                 ELSE leaderboard_scores.current_streak
               END,
               best_streak = MAX(leaderboard_scores.best_streak, excluded.best_streak),
               games_started = MAX(leaderboard_scores.games_started, excluded.games_started),
               games_won = MAX(leaderboard_scores.games_won, excluded.games_won),
               updated_at = excluded.updated_at`
          ).bind(
            game, weekKey, playerId, handle, score, timeSeconds, moves,
            currentStreak, bestStreak, gamesStarted, gamesWon, nowIso
          );

          await env.DB.batch([dailyStmt, weeklyStmt]);
        }
      } catch (err) {
        console.error(
          JSON.stringify({
            event: 'leaderboard_submit_batch_error',
            detail: String(err).slice(0, 200),
          })
        );
        return jsonResponse({ ok: false, error: 'Failed to record score. Please retry.' }, 500);
      }

      const [daily, weekly, badges] = await Promise.all([
        computePlayerRank(env.DB, game, 'daily', dayKey, playerId, 'score'),
        computePlayerRank(env.DB, game, 'weekly', weekKey, playerId, 'score'),
        computePlayerChampionBadges(env.DB, game, playerId, todayKey, weekKey),
      ]);

      return jsonResponse({
        ok: true,
        ...(duplicate ? { duplicate: true } : {}),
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
      if (isBotRequest(request)) {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }
      if (await checkWriteRateLimit(request, env, ctx, 'handle')) {
        return jsonResponse({ ok: false, error: 'Too many handle updates. Please try again later.' }, 429);
      }
      let payload;
      try {
        const text = await request.text();
        if (text.length > 1024) return jsonResponse({ ok: false, error: 'Payload too large' }, 413);
        payload = JSON.parse(text);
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
