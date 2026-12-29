let schemaInitialized = false;
let schemaPromise = null;

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT NOT NULL, plan TEXT NOT NULL DEFAULT 'free', plan_status TEXT NOT NULL DEFAULT 'active', plan_provider TEXT, plan_customer_id TEXT, plan_renews_at TEXT, cancel_at_period_end INTEGER NOT NULL DEFAULT 0, canceled_at TEXT, age_confirmed_18_plus INTEGER DEFAULT 0, consent_version TEXT, consented_at TEXT, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at)`,
  `CREATE TABLE IF NOT EXISTS workspace_state (user_id TEXT PRIMARY KEY, settings_json TEXT NOT NULL DEFAULT '{}', ig_profile_json TEXT, connected_platforms_json TEXT NOT NULL DEFAULT '[]', updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'idea', scheduled_date TEXT DEFAULT '', data_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_projects_user_updated ON projects(user_id, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS analysis_history (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, data_json TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_history_user_created ON analysis_history(user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS platform_connections (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, platform TEXT NOT NULL, handle TEXT DEFAULT '', display_name TEXT DEFAULT '', account_url TEXT DEFAULT '', mode TEXT NOT NULL DEFAULT 'manual', page_id TEXT DEFAULT '', page_access_token TEXT DEFAULT '', ig_user_id TEXT DEFAULT '', oauth_access_token TEXT DEFAULT '', oauth_refresh_token TEXT DEFAULT '', oauth_expires_at INTEGER DEFAULT 0, connected_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_connections_user ON platform_connections(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_connections_user_platform ON platform_connections(user_id, platform)`,
  `CREATE TABLE IF NOT EXISTS oauth_states (state TEXT PRIMARY KEY, user_id TEXT NOT NULL, platform TEXT NOT NULL, redirect_origin TEXT NOT NULL, expires_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_oauth_states_expires ON oauth_states(expires_at)`,
  `CREATE TABLE IF NOT EXISTS rate_limits (rate_key TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0, reset_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_rate_limits_reset ON rate_limits(reset_at)`,
  `CREATE TABLE IF NOT EXISTS publish_logs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, caption TEXT DEFAULT '', results_json TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_publish_logs_user ON publish_logs(user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_publish_logs_created ON publish_logs(created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS ai_usage (usage_key TEXT PRIMARY KEY, user_id TEXT NOT NULL, feature TEXT NOT NULL, period TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_ai_usage_user_period ON ai_usage(user_id, period)`,
  `CREATE TABLE IF NOT EXISTS idea_market_cache (cache_key TEXT PRIMARY KEY, query TEXT NOT NULL, payload_json TEXT NOT NULL, fetched_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_idea_market_cache_fetched ON idea_market_cache(fetched_at)`,
  `CREATE TABLE IF NOT EXISTS security_logs (id TEXT PRIMARY KEY, event_type TEXT NOT NULL, actor_hash TEXT DEFAULT '', ip_hash TEXT DEFAULT '', route TEXT NOT NULL, outcome TEXT NOT NULL, meta_json TEXT DEFAULT '{}', created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_security_logs_created ON security_logs(created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_security_logs_event_created ON security_logs(event_type, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS password_reset_tokens (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, expires_at INTEGER NOT NULL, used_at INTEGER, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_password_reset_token_hash ON password_reset_tokens(token_hash)`,
  `CREATE INDEX IF NOT EXISTS idx_password_reset_user ON password_reset_tokens(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_password_reset_expires ON password_reset_tokens(expires_at)`,
  `CREATE TABLE IF NOT EXISTS video_reviews (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, platform TEXT NOT NULL, video_id TEXT NOT NULL, title TEXT DEFAULT '', metrics_json TEXT DEFAULT '{}', review_json TEXT NOT NULL, model TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(user_id, platform, video_id))`,
  `CREATE INDEX IF NOT EXISTS idx_video_reviews_user_platform_updated ON video_reviews(user_id, platform, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS channel_notes (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, platform TEXT NOT NULL, note_text TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL, UNIQUE(user_id, platform))`,
  `CREATE TABLE IF NOT EXISTS billing_events (id TEXT PRIMARY KEY, provider TEXT NOT NULL, event_id TEXT NOT NULL, user_id TEXT DEFAULT '', event_type TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(provider, event_id))`,
  `CREATE INDEX IF NOT EXISTS idx_billing_events_user_created ON billing_events(user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS scheduled_posts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, platform TEXT NOT NULL, title TEXT NOT NULL, description TEXT DEFAULT '', tags_json TEXT DEFAULT '[]', thumbnail_name TEXT DEFAULT '', video_name TEXT DEFAULT '', scheduled_for TEXT NOT NULL, timezone TEXT DEFAULT 'UTC', status TEXT NOT NULL DEFAULT 'scheduled_native', remote_post_id TEXT DEFAULT '', remote_url TEXT DEFAULT '', options_json TEXT DEFAULT '{}', error_message TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_scheduled_posts_user_for ON scheduled_posts(user_id, scheduled_for)`,
  `CREATE INDEX IF NOT EXISTS idx_scheduled_posts_user_status ON scheduled_posts(user_id, status)`,
  `CREATE TABLE IF NOT EXISTS exit_feedback (id TEXT PRIMARY KEY, event_type TEXT NOT NULL, reason TEXT DEFAULT '', comment TEXT DEFAULT '', created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_exit_feedback_event_created ON exit_feedback(event_type, created_at DESC)`,
];

async function ensureColumnsExist(env, tableName, columnSpecs) {
  const info = await env.DB.prepare(`PRAGMA table_info(${tableName})`).all();
  const existing = new Set((info?.results || []).map((col) => String(col.name || "").toLowerCase()));
  for (const spec of columnSpecs) {
    if (!existing.has(spec.name.toLowerCase())) {
      await env.DB.prepare(`ALTER TABLE ${tableName} ADD COLUMN ${spec.sql}`).run();
    }
  }
}

/**
 * Ensures all GritReach D1 tables and columns exist across fresh or migrated databases.
 * Stays in sync with migrations/0001 through 0010.
 */
export async function ensureD1Schema(env) {
  if (!env?.DB || schemaInitialized) return;
  if (!schemaPromise) {
    schemaPromise = (async () => {
      for (const sql of SCHEMA_STATEMENTS) {
        await env.DB.prepare(sql).run();
      }
      await ensureColumnsExist(env, "platform_connections", [
        { name: "page_id", sql: "page_id TEXT DEFAULT ''" },
        { name: "page_access_token", sql: "page_access_token TEXT DEFAULT ''" },
        { name: "ig_user_id", sql: "ig_user_id TEXT DEFAULT ''" },
      ]);
      await ensureColumnsExist(env, "users", [
        { name: "plan", sql: "plan TEXT NOT NULL DEFAULT 'free'" },
        { name: "plan_status", sql: "plan_status TEXT NOT NULL DEFAULT 'active'" },
        { name: "plan_provider", sql: "plan_provider TEXT" },
        { name: "plan_customer_id", sql: "plan_customer_id TEXT" },
        { name: "plan_renews_at", sql: "plan_renews_at TEXT" },
        { name: "cancel_at_period_end", sql: "cancel_at_period_end INTEGER NOT NULL DEFAULT 0" },
        { name: "canceled_at", sql: "canceled_at TEXT" },
        { name: "age_confirmed_18_plus", sql: "age_confirmed_18_plus INTEGER DEFAULT 0" },
        { name: "consent_version", sql: "consent_version TEXT" },
        { name: "consented_at", sql: "consented_at TEXT" },
      ]);
      schemaInitialized = true;
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  await schemaPromise;
}
