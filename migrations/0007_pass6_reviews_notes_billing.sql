-- Migration 0007: Video AI Reviews cache, Analytics Channel Notes, and Billing Webhook Ledger

CREATE TABLE IF NOT EXISTS video_reviews (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  video_id TEXT NOT NULL,
  title TEXT DEFAULT '',
  metrics_json TEXT DEFAULT '{}',
  review_json TEXT NOT NULL,
  model TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, platform, video_id)
);

CREATE INDEX IF NOT EXISTS idx_video_reviews_user_platform_updated
  ON video_reviews(user_id, platform, updated_at DESC);

CREATE TABLE IF NOT EXISTS channel_notes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  note_text TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, platform)
);

CREATE TABLE IF NOT EXISTS billing_events (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  user_id TEXT DEFAULT '',
  event_type TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(provider, event_id)
);

CREATE INDEX IF NOT EXISTS idx_billing_events_user_created
  ON billing_events(user_id, created_at DESC);

ALTER TABLE users ADD COLUMN plan_provider TEXT;
ALTER TABLE users ADD COLUMN plan_customer_id TEXT;
ALTER TABLE users ADD COLUMN plan_renews_at TEXT;
