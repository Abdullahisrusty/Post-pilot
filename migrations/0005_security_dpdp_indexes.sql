-- Security logs (DPDP Rules 2025: 1-year minimum retention), 18+ consent columns, and hot D1 indexes
ALTER TABLE users ADD COLUMN age_confirmed_18_plus INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN consent_version TEXT;
ALTER TABLE users ADD COLUMN consented_at TEXT;

CREATE TABLE IF NOT EXISTS security_logs (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  actor_hash TEXT DEFAULT '',
  ip_hash TEXT DEFAULT '',
  route TEXT NOT NULL,
  outcome TEXT NOT NULL,
  meta_json TEXT DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_security_logs_created ON security_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_logs_event_created ON security_logs(event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_oauth_states_expires ON oauth_states(expires_at);
CREATE INDEX IF NOT EXISTS idx_rate_limits_reset ON rate_limits(reset_at);
CREATE INDEX IF NOT EXISTS idx_connections_user_platform ON platform_connections(user_id, platform);
CREATE INDEX IF NOT EXISTS idx_publish_logs_created ON publish_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_idea_market_cache_fetched ON idea_market_cache(fetched_at);
