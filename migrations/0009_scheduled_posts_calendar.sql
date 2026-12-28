-- 0009: Content Calendar & 30-Day Native/Reminder Video Scheduler
CREATE TABLE IF NOT EXISTS scheduled_posts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  tags_json TEXT DEFAULT '[]',
  thumbnail_name TEXT DEFAULT '',
  video_name TEXT DEFAULT '',
  scheduled_for TEXT NOT NULL,
  timezone TEXT DEFAULT 'UTC',
  status TEXT NOT NULL DEFAULT 'scheduled_native',
  remote_post_id TEXT DEFAULT '',
  remote_url TEXT DEFAULT '',
  options_json TEXT DEFAULT '{}',
  error_message TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scheduled_posts_user_for
  ON scheduled_posts(user_id, scheduled_for);

CREATE INDEX IF NOT EXISTS idx_scheduled_posts_user_status
  ON scheduled_posts(user_id, status);
