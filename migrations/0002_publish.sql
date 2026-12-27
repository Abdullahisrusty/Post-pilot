-- Add publishing columns to platform_connections & publish audit logs
ALTER TABLE platform_connections ADD COLUMN page_id TEXT DEFAULT '';
ALTER TABLE platform_connections ADD COLUMN page_access_token TEXT DEFAULT '';
ALTER TABLE platform_connections ADD COLUMN ig_user_id TEXT DEFAULT '';

CREATE TABLE IF NOT EXISTS publish_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  caption TEXT DEFAULT '',
  results_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_publish_logs_user ON publish_logs(user_id, created_at DESC);
