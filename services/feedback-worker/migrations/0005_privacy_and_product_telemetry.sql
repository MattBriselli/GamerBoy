-- Private storage for optional player reply contacts (never exposed on public GitHub Issues)
CREATE TABLE IF NOT EXISTS feedback_contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  app_slug TEXT NOT NULL,
  category TEXT NOT NULL,
  platform TEXT NOT NULL,
  issue_number INTEGER,
  contact TEXT NOT NULL,
  message_preview TEXT NOT NULL
);

-- Daily aggregated in-app product/feature telemetry, ad error codes, and lightweight JS error counters
CREATE TABLE IF NOT EXISTS feature_events_daily (
  day_bucket TEXT NOT NULL,
  app_slug TEXT NOT NULL,
  platform TEXT NOT NULL,
  app_version TEXT NOT NULL DEFAULT 'unknown',
  event TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT 'default',
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day_bucket, app_slug, platform, app_version, event, detail)
);

-- Hourly IP-hash rate limits for leaderboard write endpoints
CREATE TABLE IF NOT EXISTS leaderboard_rate_limits (
  hour_bucket TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (hour_bucket, ip_hash)
);

-- Index for fast handle renames by player_id
CREATE INDEX IF NOT EXISTS idx_leaderboard_scores_player
  ON leaderboard_scores (player_id);
