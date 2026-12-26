-- Idempotency table for leaderboard score submissions so timeout retries never double-count weekly scores or wins
CREATE TABLE IF NOT EXISTS leaderboard_submissions (
  submission_id TEXT PRIMARY KEY,
  game TEXT NOT NULL,
  player_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_submissions_created
  ON leaderboard_submissions (created_at);
