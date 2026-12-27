import { ensureD1Schema } from "./db.js";
import { getSessionUser } from "./auth.js";
import { getClientIp, jsonResponse } from "./http.js";

/**
 * Centralized daily AI feature limits by plan tier.
 * Payment gateways can simply update users.plan ('free' | 'pro' | 'studio') and users.plan_status.
 */
export const FEATURE_LIMITS = {
  analyze: { anon: 3, free: 25, pro: 250, studio: 1000 },
  assistant: { anon: 8, free: 40, pro: 300, studio: 1000 },
  transcribe: { anon: 0, free: 6, pro: 60, studio: 250 },
  editor_ai: { anon: 0, free: 15, pro: 150, studio: 600 },
  script_writer: { anon: 0, free: 10, pro: 100, studio: 400 },
  video_metadata: { anon: 0, free: 10, pro: 100, studio: 400 },
  clip_moments: { anon: 0, free: 6, pro: 60, studio: 250 },
};

function getUtcDayPeriodAndReset() {
  const now = new Date();
  const period = now.toISOString().slice(0, 10); // YYYY-MM-DD
  const nextMidnight = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0)
  );
  return { period, resetAt: nextMidnight.toISOString() };
}

/**
 * Checks authentication (when requireAuth is true) and atomically increments D1 ai_usage
 * against the user's plan (or anonymous IP limit).
 *
 * Returns { ok: true, user, plan, used, limit, resetAt } or { ok: false, response }.
 */
export async function checkAiEntitlement(request, env, { feature, requireAuth = true }) {
  const cfg = FEATURE_LIMITS[feature] || { anon: 0, free: 10, pro: 100, studio: 400 };
  const betaUnlimited = String(env?.BETA_UNLIMITED_MODE || "").trim().toLowerCase() === "true";

  await ensureD1Schema(env);
  const user = await getSessionUser(request, env);

  if (requireAuth && !user) {
    return {
      ok: false,
      response: jsonResponse(
        {
          error: "Sign in free to use this AI feature.",
          code: "auth_required",
          feature,
        },
        401
      ),
    };
  }

  if (betaUnlimited || !env?.DB) {
    return { ok: true, user, plan: user?.plan || "free", used: 0, limit: 999999, resetAt: null };
  }

  const effectivePlan =
    user && user.planStatus === "active" && (user.plan === "pro" || user.plan === "studio")
      ? user.plan
      : user
        ? "free"
        : "anon";

  const limit = Number(cfg[effectivePlan] ?? 0);
  const { period, resetAt } = getUtcDayPeriodAndReset();
  const actorId = user ? user.id : `anon:${getClientIp(request)}`;
  const usageKey = `${actorId}:${feature}:${period}`;
  const nowIso = new Date().toISOString();

  if (limit <= 0) {
    return {
      ok: false,
      response: jsonResponse(
        {
          error: "Sign in free to use this AI feature.",
          code: "auth_required",
          feature,
          limit: 0,
          used: 0,
          resetAt,
        },
        401
      ),
    };
  }

  // Check current usage before incrementing so blocked calls don't inflate count
  const existing = await env.DB.prepare("SELECT count FROM ai_usage WHERE usage_key = ?")
    .bind(usageKey)
    .first();
  const currentCount = Number(existing?.count || 0);

  if (currentCount >= limit) {
    if (!user) {
      return {
        ok: false,
        response: jsonResponse(
          {
            error:
              feature === "analyze"
                ? "Sign in free to keep analyzing ideas."
                : "Sign in free to keep chatting with the Post Pilot Assistant.",
            code: "auth_required",
            feature,
            limit,
            used: currentCount,
            resetAt,
          },
          401
        ),
      };
    }

    if (effectivePlan === "free") {
      return {
        ok: false,
        response: jsonResponse(
          {
            error: `You've used all ${limit} free daily runs for this tool. Upgrade to Creator Pro for higher daily limits.`,
            code: "upgrade_required",
            feature,
            limit,
            used: currentCount,
            resetAt,
          },
          402
        ),
      };
    }

    return {
      ok: false,
      response: jsonResponse(
        {
          error: `Daily quota (${limit}) reached for this feature. Resets at midnight UTC.`,
          code: "quota_reached",
          feature,
          limit,
          used: currentCount,
          resetAt,
        },
        429
      ),
    };
  }

  const row = await env.DB.prepare(
    `INSERT INTO ai_usage (usage_key, user_id, feature, period, count, updated_at)
     VALUES (?, ?, ?, ?, 1, ?)
     ON CONFLICT(usage_key) DO UPDATE SET
       count = ai_usage.count + 1,
       updated_at = excluded.updated_at
     RETURNING count`
  )
    .bind(usageKey, actorId, feature, period, nowIso)
    .first();

  return {
    ok: true,
    user,
    plan: effectivePlan,
    used: Number(row?.count || currentCount + 1),
    limit,
    resetAt,
  };
}
