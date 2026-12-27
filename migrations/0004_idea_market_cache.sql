-- 12-hour YouTube Data API v3 market cache for Check Idea (/api/analyze)
CREATE TABLE IF NOT EXISTS idea_market_cache (
  cache_key TEXT PRIMARY KEY,
  query TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);
