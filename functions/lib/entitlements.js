import { ensureD1Schema } from "./db.js";
import { getSessionUser } from "./auth.js";
import { getClientIp, jsonResponse } from "./http.js";

/**
 * Centralized Free vs. Pro quotas and platform policies.
 * Payment gateways (Merchant of Record) only need to update users.plan ('free' | 'pro')
 * and users.plan_status ('active').
 */
export const FEATURE_LIMITS = {
  analyze: { period: "day", anon: 3, free: 10, pro: 100 },
  assistant: { period: "day", anon: 8, free: 10, pro: 150 },
  editor_ai: { period: "day", anon: 0, free: 10, pro: 150 },
  ai_edit_plan: { period: "day", anon: 0, free: 12, pro: 150 },
  transcribe: { period: "month", anon: 0, free: 15, pro: 300 }, // minutes/month
  clip_moments: { period: "month", anon: 0, free: 3, pro: 30 },
  script_writer: { period: "month", anon: 0, free: 5, pro: 100 }, // blueprints/month
  script_edit: { period: "day", anon: 0, free: 25, pro: 250 }, // lightweight hooks_only & rewrite_beat edits
  video_metadata: { period: "month", anon: 0, free: 5, pro: 100 },
  publish: { period: "month", anon: 0, free: 5, pro: null }, // null = unlimited
};

export const PLAN_POLICIES = {
  free: {
    plan: "free",
    maxConnectedPlatforms: 1,
    maxExportResolution: "1080p",
    watermark: false,
  },
  pro: {
    plan: "pro",
    maxConnectedPlatforms: 3,
    maxExportResolution: "4k",
    watermark: false,
  },
};

export function resolveEffectivePlan(user, env) {
  const betaUnlimited = String(env?.BETA_UNLIMITED_MODE || "").trim().toLowerCase() === "true";
  if (betaUnlimited) return "pro";
  if (!user) return "anon";
  if (
    user.planStatus === "active" &&
    (user.plan === "pro" || user.plan === "studio")
  ) {
    return "pro";
  }
  return "free";
}

export function getUserPlanPolicy(user, env) {
  const effective = resolveEffectivePlan(user, env);
  const betaUnlimited = String(env?.BETA_UNLIMITED_MODE || "").trim().toLowerCase() === "true";
  const base = effective === "pro" ? PLAN_POLICIES.pro : PLAN_POLICIES.free;
  return {
    ...base,
    effectivePlan: effective,
    betaUnlimited,
  };
}

function getPeriodAndReset(periodKind = "day") {
  const now = new Date();
  if (periodKind === "month") {
    const period = now.toISOString().slice(0, 7); // YYYY-MM
    const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0));
    return { period, resetAt: nextMonth.toISOString(), resetLabel: "next month" };
  }
  const period = now.toISOString().slice(0, 10); // YYYY-MM-DD
  const nextMidnight = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0)
  );
  return { period, resetAt: nextMidnight.toISOString(), resetLabel: "midnight UTC" };
}

/**
 * Checks authentication (when requireAuth is true) and atomically increments D1 ai_usage
 * against the user's Free/Pro quota (daily or monthly) or anonymous IP limit.
 *
 * Returns { ok: true, user, plan, policy, used, limit, resetAt } or { ok: false, response }.
 */
export async function checkAiEntitlement(request, env, { feature, requireAuth = true, units = 1 }) {
  const cfg = FEATURE_LIMITS[feature] || { period: "day", anon: 0, free: 10, pro: 100 };
  const betaUnlimited = String(env?.BETA_UNLIMITED_MODE || "").trim().toLowerCase() === "true";
  const chargeUnits = Math.max(1, Math.round(Number(units) || 1));

  await ensureD1Schema(env);
  const user = await getSessionUser(request, env);
  const policy = getUserPlanPolicy(user, env);

  if (requireAuth && !user) {
    return {
      ok: false,
      response: jsonResponse(
        {
          error: "Sign in free to use this studio feature.",
          code: "auth_required",
          feature,
        },
        401
      ),
    };
  }

  if (betaUnlimited || !env?.DB) {
    return { ok: true, user, plan: policy.effectivePlan, policy, used: 0, limit: null, resetAt: null };
  }

  const effectivePlan = policy.effectivePlan;
  const rawLimit = cfg[effectivePlan];
  const { period, resetAt, resetLabel } = getPeriodAndReset(cfg.period);

  // null = unlimited on Pro
  if (rawLimit === null) {
    return { ok: true, user, plan: effectivePlan, policy, used: 0, limit: null, resetAt };
  }

  const limit = Number(rawLimit ?? 0);
  const actorId = user ? user.id : `anon:${getClientIp(request, env)}`;
  const usageKey = `${actorId}:${feature}:${period}`;
  const nowIso = new Date().toISOString();

  if (limit <= 0) {
    return {
      ok: false,
      response: jsonResponse(
        {
          error: "Sign in free to use this studio feature.",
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

  const existing = await env.DB.prepare("SELECT count FROM ai_usage WHERE usage_key = ?")
    .bind(usageKey)
    .first();
  const currentCount = Number(existing?.count || 0);

  if (currentCount + chargeUnits > limit) {
    if (!user) {
      return {
        ok: false,
        response: jsonResponse(
          {
            error:
              feature === "analyze"
                ? "Sign in free for 10 daily idea checks."
                : "Sign in free to continue using Post Pilot.",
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
      const unitNote = feature === "transcribe" ? " min" : "";
      return {
        ok: false,
        response: jsonResponse(
          {
            error: `Free plan limit (${limit}${unitNote}/${cfg.period}) reached for this feature. Upgrade to Pro for higher limits.`,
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
          error: `Pro fair-use quota (${limit}/${cfg.period}) reached. Resets at ${resetLabel}.`,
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
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(usage_key) DO UPDATE SET
       count = ai_usage.count + excluded.count,
       updated_at = excluded.updated_at
     RETURNING count`
  )
    .bind(usageKey, actorId, feature, period, chargeUnits, nowIso)
    .first();

  return {
    ok: true,
    user,
    plan: effectivePlan,
    policy,
    used: Number(row?.count || currentCount + chargeUnits),
    limit,
    resetAt,
  };
}

/**
 * Enforces maxConnectedPlatforms (1 on Free, 3 on Pro) when adding a new platform connection.
 * Reconnecting or updating an already-connected platform is always allowed.
 */
export async function checkPlatformConnectionQuota(env, user, platformToConnect) {
  const policy = getUserPlanPolicy(user, env);
  if (policy.betaUnlimited || policy.maxConnectedPlatforms >= 3 || !env?.DB || !user?.id) {
    return { ok: true, policy };
  }

  const rows = await env.DB.prepare("SELECT platform FROM platform_connections WHERE user_id = ?")
    .bind(user.id)
    .all();
  const existingPlatforms = new Set((rows?.results || []).map((r) => String(r.platform || "").toLowerCase()));

  if (existingPlatforms.has(String(platformToConnect || "").toLowerCase())) {
    return { ok: true, policy };
  }

  if (existingPlatforms.size >= policy.maxConnectedPlatforms) {
    return {
      ok: false,
      response: jsonResponse(
        {
          error:
            "Free plan supports 1 connected platform. Upgrade to Pro for unlimited Flip-Publish across YouTube, Instagram, and Facebook.",
          code: "upgrade_required",
          feature: "connect_platform",
          limit: policy.maxConnectedPlatforms,
          used: existingPlatforms.size,
        },
        402
      ),
    };
  }

  return { ok: true, policy };
}
