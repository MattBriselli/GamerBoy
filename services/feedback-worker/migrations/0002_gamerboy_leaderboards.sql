-- Global Daily & Weekly Leaderboards for all GamerBoy Studio games
CREATE TABLE IF NOT EXISTS leaderboard_scores (
  game TEXT NOT NULL,
  period_type TEXT NOT NULL, -- 'daily' | 'weekly'
  period_key TEXT NOT NULL,  -- 'YYYY-MM-DD' or 'YYYY-Www'
  player_id TEXT NOT NULL,
  handle TEXT NOT NULL,
  score INTEGER NOT NULL,
  time_seconds INTEGER NOT NULL,
  moves INTEGER NOT NULL,
  wins INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (game, period_type, period_key, player_id)
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_rank
  ON leaderboard_scores (game, period_type, period_key, score DESC, time_seconds ASC, moves ASC);

CREATE INDEX IF NOT EXISTS idx_leaderboard_player
  ON leaderboard_scores (game, player_id, period_type, period_key);
