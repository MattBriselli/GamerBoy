import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../src/index.js';

function createMockDb({ failNextBatch = false } = {}) {
  const scores = new Map();
  const submissions = new Set();
  const rateLimits = new Map();
  let shouldFailBatch = failNextBatch;

  function scoreKey(game, periodType, periodKey, playerId) {
    return `${game}|${periodType}|${periodKey}|${playerId}`;
  }

  function subKey(game, playerId, submissionId) {
    return `${game}|${playerId}|${submissionId}`;
  }

  function executeStatement(sql, args, targetScores, targetSubmissions) {
    if (sql.includes('INSERT OR IGNORE INTO leaderboard_submissions')) {
      const [game, playerId, submissionId] = args;
      const k = subKey(game, playerId, submissionId);
      if (targetSubmissions.has(k)) {
        return { meta: { changes: 0 } };
      }
      targetSubmissions.add(k);
      return { meta: { changes: 1 } };
    }
    if (sql.includes('DELETE FROM leaderboard_submissions')) {
      return { meta: { changes: 0 } };
    }
    if (sql.includes('DELETE FROM leaderboard_rate_limits')) {
      return { meta: { changes: 0 } };
    }
    if (sql.includes("'daily'") && sql.includes('INSERT INTO leaderboard_scores')) {
      const [
        game,
        dayKey,
        playerId,
        handle,
        score,
        timeSeconds,
        moves,
        currentStreak,
        bestStreak,
        gamesStarted,
        gamesWon,
        updatedAt,
        subGame,
        subPlayer,
        subId,
      ] = args;
      if (sql.includes('WHERE NOT EXISTS') && targetSubmissions.has(subKey(subGame, subPlayer, subId))) {
        return { meta: { changes: 0 } };
      }
      const key = scoreKey(game, 'daily', dayKey, playerId);
      const prev = targetScores.get(key);
      if (!prev) {
        targetScores.set(key, {
          game,
          period_type: 'daily',
          period_key: dayKey,
          player_id: playerId,
          handle,
          score,
          time_seconds: timeSeconds,
          moves,
          wins: 1,
          current_streak: currentStreak,
          best_streak: bestStreak,
          games_started: gamesStarted,
          games_won: gamesWon,
          updated_at: updatedAt,
        });
      } else {
        targetScores.set(key, {
          ...prev,
          handle,
          wins: prev.wins + 1,
          score: Math.max(prev.score, score),
          time_seconds: Math.min(prev.time_seconds, timeSeconds),
          moves: Math.min(prev.moves, moves),
          current_streak: gamesWon >= prev.games_won ? currentStreak : prev.current_streak,
          best_streak: Math.max(prev.best_streak, bestStreak),
          games_started: Math.max(prev.games_started, gamesStarted),
          games_won: Math.max(prev.games_won, gamesWon),
          updated_at: updatedAt,
        });
      }
      return { meta: { changes: 1 } };
    }
    if (sql.includes("'weekly'") && sql.includes('INSERT INTO leaderboard_scores')) {
      const [
        game,
        weekKey,
        playerId,
        handle,
        score,
        timeSeconds,
        moves,
        currentStreak,
        bestStreak,
        gamesStarted,
        gamesWon,
        updatedAt,
        subGame,
        subPlayer,
        subId,
      ] = args;
      if (sql.includes('WHERE NOT EXISTS') && targetSubmissions.has(subKey(subGame, subPlayer, subId))) {
        return { meta: { changes: 0 } };
      }
      const key = scoreKey(game, 'weekly', weekKey, playerId);
      const prev = targetScores.get(key);
      if (!prev) {
        targetScores.set(key, {
          game,
          period_type: 'weekly',
          period_key: weekKey,
          player_id: playerId,
          handle,
          score,
          time_seconds: timeSeconds,
          moves,
          wins: 1,
          current_streak: currentStreak,
          best_streak: bestStreak,
          games_started: gamesStarted,
          games_won: gamesWon,
          updated_at: updatedAt,
        });
      } else {
        targetScores.set(key, {
          ...prev,
          handle,
          wins: prev.wins + 1,
          score: prev.score + score,
          time_seconds: Math.min(prev.time_seconds, timeSeconds),
          moves: Math.min(prev.moves, moves),
          current_streak: gamesWon >= prev.games_won ? currentStreak : prev.current_streak,
          best_streak: Math.max(prev.best_streak, bestStreak),
          games_started: Math.max(prev.games_started, gamesStarted),
          games_won: Math.max(prev.games_won, gamesWon),
          updated_at: updatedAt,
        });
      }
      return { meta: { changes: 1 } };
    }
    return { meta: { changes: 0 } };
  }

  return {
    scores,
    submissions,
    setFailNextBatch(val) {
      shouldFailBatch = val;
    },
    async batch(statements) {
      if (shouldFailBatch) {
        shouldFailBatch = false;
        throw new Error('D1 transient write timeout');
      }
      // Atomic transaction simulation: stage into clones, commit only if all succeed
      const stagedScores = new Map(scores);
      const stagedSubmissions = new Set(submissions);
      const results = statements.map((stmt) =>
        executeStatement(stmt._sql, stmt._args, stagedScores, stagedSubmissions)
      );
      scores.clear();
      for (const [k, v] of stagedScores) scores.set(k, v);
      submissions.clear();
      for (const s of stagedSubmissions) submissions.add(s);
      return results;
    },
    prepare(sql) {
      return {
        bind(...args) {
          return {
            _sql: sql,
            _args: args,
            async run() {
              return executeStatement(sql, args, scores, submissions);
            },
            async first() {
              if (sql.includes('INSERT INTO leaderboard_rate_limits')) {
                const [hourBucket, ipHash] = args;
                const k = `${hourBucket}|${ipHash}`;
                const next = (rateLimits.get(k) || 0) + 1;
                rateLimits.set(k, next);
                return { count: next };
              }
              if (sql.includes('SELECT score, time_seconds, moves, wins, handle')) {
                const [game, periodType, periodKey, playerId] = args;
                return scores.get(scoreKey(game, periodType, periodKey, playerId)) || null;
              }
              if (sql.includes('SELECT COUNT(*) AS total')) {
                const [game, periodType, periodKey] = args;
                let total = 0;
                for (const row of scores.values()) {
                  if (
                    row.game === game &&
                    row.period_type === periodType &&
                    row.period_key === periodKey
                  ) {
                    total += 1;
                  }
                }
                return { total };
              }
              if (sql.includes('SELECT COUNT(*) AS ahead')) {
                return { ahead: 0 };
              }
              return null;
            },
            async all() {
              return { results: [] };
            },
          };
        },
      };
    },
  };
}

function makeSubmitRequest(body) {
  return new Request('https://gamerboy-leaderboards.mattbriselli.workers.dev/leaderboard/submit', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'GBSolitaire/1.1.0 (iOS)',
      'CF-Connecting-IP': '198.51.100.42',
    },
    body: JSON.stringify(body),
  });
}

test('deduplicates repeated weekly score submissions atomically with the same submissionId', async () => {
  const db = createMockDb();
  const env = { DB: db };
  const payload = {
    submissionId: 'sub_abc12345_retry',
    game: 'solitaire',
    playerId: 'player_test_001',
    handle: 'VelvetAce42',
    score: 840,
    timeSeconds: 120,
    moves: 95,
    currentStreak: 3,
    bestStreak: 5,
    gamesStarted: 10,
    gamesWon: 8,
  };

  const firstRes = await worker.fetch(makeSubmitRequest(payload), env);
  assert.equal(firstRes.status, 200);
  const firstBody = await firstRes.json();
  assert.equal(firstBody.ok, true);
  assert.equal(firstBody.duplicate, undefined);

  // Retry with same submissionId must not double-add weekly score or wins
  const secondRes = await worker.fetch(makeSubmitRequest(payload), env);
  assert.equal(secondRes.status, 200);
  const secondBody = await secondRes.json();
  assert.equal(secondBody.ok, true);
  assert.equal(secondBody.duplicate, true);

  const weeklyRow = db.scores.get(`solitaire|weekly|${firstBody.weekKey}|player_test_001`);
  assert.equal(weeklyRow.score, 840);
  assert.equal(weeklyRow.wins, 1);

  // Same submissionId from a different player is scoped and NOT blocked
  const otherPlayerRes = await worker.fetch(
    makeSubmitRequest({ ...payload, playerId: 'player_test_002', handle: 'AmberFox19' }),
    env
  );
  assert.equal(otherPlayerRes.status, 200);
  const otherBody = await otherPlayerRes.json();
  assert.equal(otherBody.duplicate, undefined);

  // A genuinely new win with a new submissionId accumulates weekly score
  const thirdRes = await worker.fetch(
    makeSubmitRequest({ ...payload, submissionId: 'sub_xyz98765_new', score: 910, gamesWon: 9 }),
    env
  );
  assert.equal(thirdRes.status, 200);
  const updatedWeeklyRow = db.scores.get(`solitaire|weekly|${firstBody.weekKey}|player_test_001`);
  assert.equal(updatedWeeklyRow.score, 1750);
  assert.equal(updatedWeeklyRow.wins, 2);
});

test('transient D1 batch failure rolls back cleanly so retry records score', async () => {
  const db = createMockDb({ failNextBatch: true });
  const env = { DB: db };
  const payload = {
    submissionId: 'sub_transient_001',
    game: 'solitaire',
    playerId: 'player_test_009',
    handle: 'VelvetAce42',
    score: 775,
    timeSeconds: 110,
    moves: 88,
    currentStreak: 2,
    bestStreak: 2,
    gamesStarted: 2,
    gamesWon: 2,
  };

  const failedRes = await worker.fetch(makeSubmitRequest(payload), env);
  assert.equal(failedRes.status, 500);
  assert.equal(db.submissions.size, 0);
  assert.equal(db.scores.size, 0);

  const retryRes = await worker.fetch(makeSubmitRequest(payload), env);
  assert.equal(retryRes.status, 200);
  const retryBody = await retryRes.json();
  assert.equal(retryBody.ok, true);
  assert.equal(retryBody.duplicate, undefined);
  assert.equal(
    db.scores.get(`solitaire|weekly|${retryBody.weekKey}|player_test_009`).score,
    775
  );
});

test('out-of-order offline flush does not regress current_streak', async () => {
  const db = createMockDb();
  const env = { DB: db };

  // Newer online win arrives first (gamesWon: 6, currentStreak: 2)
  const newerRes = await worker.fetch(
    makeSubmitRequest({
      submissionId: 'sub_win_newer_006',
      game: 'solitaire',
      playerId: 'player_streak_01',
      handle: 'VelvetAce42',
      score: 900,
      timeSeconds: 100,
      moves: 82,
      currentStreak: 2,
      bestStreak: 2,
      gamesStarted: 6,
      gamesWon: 6,
    }),
    env
  );
  const newerBody = await newerRes.json();
  assert.equal(newerRes.status, 200);

  // Older queued offline win flushes second (gamesWon: 5, currentStreak: 1)
  const olderRes = await worker.fetch(
    makeSubmitRequest({
      submissionId: 'sub_win_older_005',
      game: 'solitaire',
      playerId: 'player_streak_01',
      handle: 'VelvetAce42',
      score: 800,
      timeSeconds: 120,
      moves: 90,
      currentStreak: 1,
      bestStreak: 1,
      gamesStarted: 5,
      gamesWon: 5,
    }),
    env
  );
  assert.equal(olderRes.status, 200);

  const dailyRow = db.scores.get(`solitaire|daily|${newerBody.dayKey}|player_streak_01`);
  const weeklyRow = db.scores.get(`solitaire|weekly|${newerBody.weekKey}|player_streak_01`);
  assert.equal(dailyRow.current_streak, 2);
  assert.equal(weeklyRow.current_streak, 2);
  assert.equal(weeklyRow.score, 1700);
});

test('supports non-solitaire game bounds and rejects non-numeric type coercion', async () => {
  const db = createMockDb();
  const env = { DB: db };

  // Solitaire rejects < 52 moves
  const badSolitaire = await worker.fetch(
    makeSubmitRequest({
      submissionId: 'sub_sol_bad1',
      game: 'solitaire',
      playerId: 'player_test_002',
      handle: 'VelvetAce42',
      score: 500,
      timeSeconds: 40,
      moves: 12,
    }),
    env
  );
  assert.equal(badSolitaire.status, 400);

  // Non-numeric score/time/moves coercion (null/boolean/empty string) MUST be rejected
  const coercedPayload = await worker.fetch(
    makeSubmitRequest({
      submissionId: 'sub_coerce_bad1',
      game: 'pulse-grid',
      playerId: 'player_test_002',
      handle: 'VelvetAce42',
      score: null,
      timeSeconds: true,
      moves: '',
    }),
    env
  );
  assert.equal(coercedPayload.status, 400);

  // Future original game accepts high score & low move counts
  const goodGame2 = await worker.fetch(
    makeSubmitRequest({
      submissionId: 'sub_game2_ok1',
      game: 'pulse-grid',
      playerId: 'player_test_002',
      handle: 'VelvetAce42',
      score: 48250,
      timeSeconds: 45,
      moves: 18,
      currentStreak: 2,
      bestStreak: 2,
      gamesStarted: 3,
      gamesWon: 2,
    }),
    env
  );
  assert.equal(goodGame2.status, 200);
  const body = await goodGame2.json();
  assert.equal(body.ok, true);
  assert.equal(db.scores.get(`pulse-grid|weekly|${body.weekKey}|player_test_002`).score, 48250);
});
