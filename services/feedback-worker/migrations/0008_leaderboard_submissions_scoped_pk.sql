-- Scope leaderboard_submissions primary key by (game, player_id, submission_id)
-- so one player or game can never collide with or block another's submission_id.
CREATE TABLE IF NOT EXISTS leaderboard_submissions_v2 (
  game TEXT NOT NULL,
  player_id TEXT NOT NULL,
  submission_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (game, player_id, submission_id)
);

INSERT OR IGNORE INTO leaderboard_submissions_v2 (game, player_id, submission_id, created_at)
SELECT game, player_id, submission_id, created_at
  FROM leaderboard_submissions;

DROP TABLE leaderboard_submissions;

ALTER TABLE leaderboard_submissions_v2 RENAME TO leaderboard_submissions;

CREATE INDEX IF NOT EXISTS idx_leaderboard_submissions_created
  ON leaderboard_submissions (created_at);
