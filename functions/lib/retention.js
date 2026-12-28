/**
 * Automated Data-Minimization & Retention Enforcement (`functions/lib/retention.js`).
 *
 * Retention windows (documented transparently in LegalPage.tsx):
 * - `sessions`: purged immediately once `expires_at <= now`
 * - `oauth_states`: purged immediately once `expires_at <= now`
 * - `rate_limits`: purged immediately once `reset_at <= now`
 * - `password_reset_tokens`: purged once expired OR >24h after consumption
 * - `security_logs`: kept for 365-day statutory minimum under India DPDP Rules 2025,
 *   then automatically purged past 370 days to prevent indefinite hoarding
 */

const PRUNE_THROTTLE_MS = 10 * 60 * 1000;
let lastPruneEpochMs = 0;

export async function pruneExpiredRecords(env, { force = false } = {}) {
  if (!env?.DB) return { ok: false, skipped: true };

  const nowMs = Date.now();
  if (!force && nowMs - lastPruneEpochMs < PRUNE_THROTTLE_MS) {
    return { ok: true, throttled: true };
  }
  lastPruneEpochMs = nowMs;

  const nowSec = Math.floor(nowMs / 1000);
  const usedResetCutoffSec = nowSec - 86400; // Purge consumed reset tokens after 24h
  const securityLogCutoffIso = new Date(nowMs - 370 * 24 * 60 * 60 * 1000).toISOString();

  try {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(nowSec),
      env.DB.prepare("DELETE FROM oauth_states WHERE expires_at <= ?").bind(nowSec),
      env.DB.prepare("DELETE FROM rate_limits WHERE reset_at <= ?").bind(nowSec),
      env.DB.prepare(
        "DELETE FROM password_reset_tokens WHERE expires_at <= ? OR (used_at IS NOT NULL AND used_at <= ?)"
      ).bind(nowSec, usedResetCutoffSec),
      env.DB.prepare("DELETE FROM security_logs WHERE created_at < ?").bind(securityLogCutoffIso),
    ]);
    return { ok: true, pruned: true };
  } catch {
    return { ok: false };
  }
}
