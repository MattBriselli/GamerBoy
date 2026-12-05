-- Anonymous daily aggregates for AdMob ATT/UMP consent and banner fill health.
-- Zero PII, zero device IDs, zero user identifiers.

CREATE TABLE IF NOT EXISTS ad_events_daily (
  day_bucket TEXT NOT NULL,
  app_slug TEXT NOT NULL,
  platform TEXT NOT NULL,
  placement TEXT NOT NULL,
  event TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day_bucket, app_slug, platform, placement, event)
);
