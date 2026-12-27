let schemaInitialized = false;
let schemaPromise = null;

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS workspace_state (user_id TEXT PRIMARY KEY, settings_json TEXT NOT NULL DEFAULT '{}', ig_profile_json TEXT, connected_platforms_json TEXT NOT NULL DEFAULT '[]', updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'idea', scheduled_date TEXT DEFAULT '', data_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_projects_user_updated ON projects(user_id, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS analysis_history (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, data_json TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_history_user_created ON analysis_history(user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS platform_connections (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, platform TEXT NOT NULL, handle TEXT DEFAULT '', display_name TEXT DEFAULT '', account_url TEXT DEFAULT '', mode TEXT NOT NULL DEFAULT 'manual', page_id TEXT DEFAULT '', page_access_token TEXT DEFAULT '', ig_user_id TEXT DEFAULT '', oauth_access_token TEXT DEFAULT '', oauth_refresh_token TEXT DEFAULT '', oauth_expires_at INTEGER DEFAULT 0, connected_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_connections_user ON platform_connections(user_id)`,
  `CREATE TABLE IF NOT EXISTS oauth_states (state TEXT PRIMARY KEY, user_id TEXT NOT NULL, platform TEXT NOT NULL, redirect_origin TEXT NOT NULL, expires_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS rate_limits (rate_key TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0, reset_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS publish_logs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, caption TEXT DEFAULT '', results_json TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_publish_logs_user ON publish_logs(user_id, created_at DESC)`,
];

const COMPAT_ALTERS = [
  `ALTER TABLE platform_connections ADD COLUMN page_id TEXT DEFAULT ''`,
  `ALTER TABLE platform_connections ADD COLUMN page_access_token TEXT DEFAULT ''`,
  `ALTER TABLE platform_connections ADD COLUMN ig_user_id TEXT DEFAULT ''`,
];

/**
 * Ensures all PostPilot D1 tables and columns exist across fresh or migrated databases.
 */
export async function ensureD1Schema(env) {
  if (!env?.DB || schemaInitialized) return;
  if (!schemaPromise) {
    schemaPromise = (async () => {
      for (const sql of SCHEMA_STATEMENTS) {
        await env.DB.prepare(sql).run();
      }
      for (const alter of COMPAT_ALTERS) {
        try {
          await env.DB.prepare(alter).run();
        } catch {
          // Column already exists.
        }
      }
      schemaInitialized = true;
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  await schemaPromise;
}
