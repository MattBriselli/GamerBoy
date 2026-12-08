-- Zero-ID active user pings (DAU / WAU / MAU) daily/weekly/monthly aggregate counters.
-- Each device sends at most one dau_ping/UTC-day, wau_ping/ISO-week, mau_ping/UTC-month
-- with zero user IDs, device IDs, or IPs stored.

CREATE TABLE IF NOT EXISTS active_user_pings (
  period_type TEXT NOT NULL,
  period_key TEXT NOT NULL,
  app_slug TEXT NOT NULL,
  platform TEXT NOT NULL,
  is_owner INTEGER NOT NULL DEFAULT 0,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (period_type, period_key, app_slug, platform, is_owner)
);
