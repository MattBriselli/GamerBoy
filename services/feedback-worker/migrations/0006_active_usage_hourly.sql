-- Hourly rollup for GamerBoy active users (dau_ping) and deals started (game_started)
-- Powers the 24hr Overview chart in God Mode alongside JustExplore & Jeremy Renner.
CREATE TABLE IF NOT EXISTS active_usage_hourly (
  hour_bucket TEXT NOT NULL,
  app_slug TEXT NOT NULL,
  platform TEXT NOT NULL,
  is_owner INTEGER NOT NULL DEFAULT 0,
  event_type TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (hour_bucket, app_slug, platform, is_owner, event_type)
);

CREATE INDEX IF NOT EXISTS idx_active_usage_hourly_hour
  ON active_usage_hourly (hour_bucket);
