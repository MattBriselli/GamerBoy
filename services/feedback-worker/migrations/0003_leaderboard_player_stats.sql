-- Add compact per-player streak and win-rate stats to leaderboard_scores
-- Zero new rows: adds 4 integer columns (~16 bytes/row) to existing daily/weekly rows.
ALTER TABLE leaderboard_scores ADD COLUMN current_streak INTEGER NOT NULL DEFAULT 0;
ALTER TABLE leaderboard_scores ADD COLUMN best_streak INTEGER NOT NULL DEFAULT 0;
ALTER TABLE leaderboard_scores ADD COLUMN games_started INTEGER NOT NULL DEFAULT 0;
ALTER TABLE leaderboard_scores ADD COLUMN games_won INTEGER NOT NULL DEFAULT 0;
