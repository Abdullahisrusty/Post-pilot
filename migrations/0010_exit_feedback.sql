CREATE TABLE IF NOT EXISTS exit_feedback (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  reason TEXT DEFAULT '',
  comment TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_exit_feedback_event_created
  ON exit_feedback(event_type, created_at DESC);
