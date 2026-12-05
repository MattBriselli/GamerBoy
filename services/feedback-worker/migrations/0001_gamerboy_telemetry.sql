-- Cloudflare D1 Schema for GamerBoy Studio Shared Telemetry & Feedback Ops (Zero PII, 1 row per day/key)

-- 1. Feedback worker operational counters (submitted, honeypot_blocked, rate_limited, github_error)
CREATE TABLE IF NOT EXISTS feedback_events_daily (
  day_bucket TEXT NOT NULL,
  app_slug TEXT NOT NULL,
  category TEXT NOT NULL,
  platform TEXT NOT NULL,
  outcome TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day_bucket, app_slug, category, platform, outcome)
);

CREATE INDEX IF NOT EXISTS idx_feedback_events_day
  ON feedback_events_daily (day_bucket DESC);

-- 2. Ephemeral hourly IP-hash rate limiter for /feedback (raw IP is never stored)
CREATE TABLE IF NOT EXISTS feedback_rate_limits (
  hour_bucket TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (hour_bucket, ip_hash)
);

-- 3. Web landing page (docs/index.html) views & CTA clicks (bot-filtered)
CREATE TABLE IF NOT EXISTS landing_events_daily (
  day_bucket TEXT NOT NULL,
  event TEXT NOT NULL,
  source TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day_bucket, event, source)
);

CREATE INDEX IF NOT EXISTS idx_landing_events_day
  ON landing_events_daily (day_bucket DESC);

-- 4. Review Pre-Prompt funnel (ReviewPromptModal: shown, tapped_rate, tapped_feedback, dismissed)
CREATE TABLE IF NOT EXISTS review_prompt_daily (
  day_bucket TEXT NOT NULL,
  app_slug TEXT NOT NULL,
  platform TEXT NOT NULL,
  action TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day_bucket, app_slug, platform, action)
);

CREATE INDEX IF NOT EXISTS idx_review_prompt_day
  ON review_prompt_daily (day_bucket DESC);

-- 5. Core gameplay loop & modes (started, won, abandoned x draw_mode x deal_type)
CREATE TABLE IF NOT EXISTS game_loop_daily (
  day_bucket TEXT NOT NULL,
  app_slug TEXT NOT NULL,
  platform TEXT NOT NULL,
  event TEXT NOT NULL,
  draw_mode TEXT NOT NULL,
  deal_type TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day_bucket, app_slug, platform, event, draw_mode, deal_type)
);

CREATE INDEX IF NOT EXISTS idx_game_loop_day
  ON game_loop_daily (day_bucket DESC);

-- 6. Settings & toggles adoption (four_color_deck, left_handed, zen_mode, victory_cascade, daily_reminder, theme, card_back, draw_mode, haptics)
CREATE TABLE IF NOT EXISTS settings_toggles_daily (
  day_bucket TEXT NOT NULL,
  app_slug TEXT NOT NULL,
  platform TEXT NOT NULL,
  setting_key TEXT NOT NULL,
  setting_value TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day_bucket, app_slug, platform, setting_key, setting_value)
);

CREATE INDEX IF NOT EXISTS idx_settings_toggles_day
  ON settings_toggles_daily (day_bucket DESC);

-- 7. Achievement badge unlocks
CREATE TABLE IF NOT EXISTS achievements_daily (
  day_bucket TEXT NOT NULL,
  app_slug TEXT NOT NULL,
  platform TEXT NOT NULL,
  achievement_id TEXT NOT NULL,
  unlocks INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day_bucket, app_slug, platform, achievement_id)
);

CREATE INDEX IF NOT EXISTS idx_achievements_day
  ON achievements_daily (day_bucket DESC);

-- 8. Cross-promo shelf impressions & clicks (ready for Week 2+ multi-game studio)
CREATE TABLE IF NOT EXISTS cross_promo_daily (
  day_bucket TEXT NOT NULL,
  source_app TEXT NOT NULL,
  target_app TEXT NOT NULL,
  platform TEXT NOT NULL,
  event TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day_bucket, source_app, target_app, platform, event)
);

CREATE INDEX IF NOT EXISTS idx_cross_promo_day
  ON cross_promo_daily (day_bucket DESC);
