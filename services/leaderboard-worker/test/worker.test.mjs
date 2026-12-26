import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../src/index.js';

function createMockDb() {
  const scores = new Map();
  const submissions = new Set();
  const rateLimits = new Map();

  function scoreKey(game, periodType, periodKey, playerId) {
    return `${game}|${periodType}|${periodKey}|${playerId}`;
  }

  return {
    scores,
    submissions,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async run() {
              if (sql.includes('INSERT OR IGNORE INTO leaderboard_submissions')) {
                const [submissionId] = args;
                if (submissions.has(submissionId)) {
                  return { meta: { changes: 0 } };
                }
                submissions.add(submissionId);
                return { meta: { changes: 1 } };
              }
              if (sql.includes('DELETE FROM leaderboard_submissions')) {
                return { meta: { changes: 0 } };
              }
              if (sql.includes('DELETE FROM leaderboard_rate_limits')) {
                return { meta: { changes: 0 } };
              }
              if (sql.includes("VALUES (?, 'daily'")) {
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
                ] = args;
                const key = scoreKey(game, 'daily', dayKey, playerId);
                const prev = scores.get(key);
                if (!prev) {
                  scores.set(key, {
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
                  scores.set(key, {
                    ...prev,
                    handle,
                    wins: prev.wins + 1,
                    score: Math.max(prev.score, score),
                    time_seconds: Math.min(prev.time_seconds, timeSeconds),
                    moves: Math.min(prev.moves, moves),
                    current_streak: currentStreak,
                    best_streak: Math.max(prev.best_streak, bestStreak),
                    games_started: Math.max(prev.games_started, gamesStarted),
                    games_won: Math.max(prev.games_won, gamesWon),
                    updated_at: updatedAt,
                  });
                }
                return { meta: { changes: 1 } };
              }
              if (sql.includes("VALUES (?, 'weekly'")) {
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
                ] = args;
                const key = scoreKey(game, 'weekly', weekKey, playerId);
                const prev = scores.get(key);
                if (!prev) {
                  scores.set(key, {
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
                  scores.set(key, {
                    ...prev,
                    handle,
                    wins: prev.wins + 1,
                    score: prev.score + score,
                    time_seconds: Math.min(prev.time_seconds, timeSeconds),
                    moves: Math.min(prev.moves, moves),
                    current_streak: currentStreak,
                    best_streak: Math.max(prev.best_streak, bestStreak),
                    games_started: Math.max(prev.games_started, gamesStarted),
                    games_won: Math.max(prev.games_won, gamesWon),
                    updated_at: updatedAt,
                  });
                }
                return { meta: { changes: 1 } };
              }
              return { meta: { changes: 0 } };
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

test('deduplicates repeated weekly score submissions with the same submissionId', async () => {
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

  // A genuinely new win with a new submissionId accumulates weekly score
  const thirdRes = await worker.fetch(
    makeSubmitRequest({ ...payload, submissionId: 'sub_xyz98765_new', score: 910 }),
    env
  );
  assert.equal(thirdRes.status, 200);
  const updatedWeeklyRow = db.scores.get(`solitaire|weekly|${firstBody.weekKey}|player_test_001`);
  assert.equal(updatedWeeklyRow.score, 1750);
  assert.equal(updatedWeeklyRow.wins, 2);
});

test('supports non-solitaire game bounds while keeping solitaire strict bounds', async () => {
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
      moves: 10,
    }),
    env
  );
  assert.equal(badSolitaire.status, 400);

  // Future Game #2 can win in 8 moves with score 12500
  const goodGame2 = await worker.fetch(
    makeSubmitRequest({
      submissionId: 'sub_game2_ok1',
      game: 'pulse-grid',
      playerId: 'player_test_002',
      handle: 'VelvetAce42',
      score: 12500,
      timeSeconds: 45,
      moves: 8,
    }),
    env
  );
  assert.equal(goodGame2.status, 200);
  const body = await goodGame2.json();
  assert.equal(body.ok, true);
});
