import { ensureD1Schema } from "./db.js";
import { getSessionUser } from "./auth.js";
import { getClientIp, jsonResponse } from "./http.js";
import { logSecurityEvent } from "./logger.js";

/**
 * Centralized Free vs. Pro vs. Max quotas and platform policies.
 * Payment gateways (Razorpay / Merchant of Record) only need to update users.plan
 * ('free' | 'pro' | 'max') and users.plan_status ('active').
 */
export const FEATURE_LIMITS = {
  analyze: { period: "day", anon: 3, free: 5, pro: 100, max: null },
  assistant: { period: "day", anon: 5, free: 5, pro: 100, max: null },
  editor_ai: { period: "day", anon: 0, free: 5, pro: 50, max: null },
  ai_edit_plan: { period: "month", anon: 0, free: 3, pro: 30, max: null }, // 30 AI Edits / month on Pro
  transcribe: { period: "month", anon: 0, free: 10, pro: 100, max: null }, // 100 min / month on Pro
  clip_moments: { period: "month", anon: 0, free: 2, pro: 30, max: null },
  script_writer: { period: "month", anon: 0, free: 3, pro: 50, max: null }, // 50 scripts / month on Pro
  script_edit: { period: "day", anon: 0, free: 15, pro: 150, max: null },
  video_metadata: { period: "month", anon: 0, free: 3, pro: 50, max: null },
  video_review: { period: "day", anon: 0, free: 5, pro: 30, max: null },
  publish: { period: "month", anon: 0, free: 3, pro: 30, max: null }, // 30 total videos / month (any duration) on Pro
};

export const PLAN_POLICIES = {
  free: {
    plan: "free",
    maxConnectedPlatforms: 1,
    maxExportResolution: "1080p",
    watermark: false,
    fullChannelAnalytics: false,
    fullAccountControl: false,
  },
  pro: {
    plan: "pro",
    maxConnectedPlatforms: 3,
    maxExportResolution: "4k",
    watermark: false,
    fullChannelAnalytics: false,
    fullAccountControl: false,
  },
  max: {
    plan: "max",
    maxConnectedPlatforms: 3,
    maxExportResolution: "4k",
    watermark: false,
    fullChannelAnalytics: true,
    fullAccountControl: true,
    priorityQueue: true,
  },
};

/**
 * Pro & Max plan features stay hard-locked server-side until a real payment gateway
 * webhook secret is configured AND PRO_PLAN_ENABLED="true".
 */
export function isProBillingLive(env) {
  const hasWebhookSecret = Boolean(String(env?.BILLING_WEBHOOK_SECRET || "").trim());
  const proEnabled = String(env?.PRO_PLAN_ENABLED || "").trim().toLowerCase() === "true";
  return hasWebhookSecret && proEnabled;
}

export function resolveEffectivePlan(user, env) {
  const betaUnlimited = String(env?.BETA_UNLIMITED_MODE || "").trim().toLowerCase() === "true";
  if (betaUnlimited) return "max";
  if (!user) return "anon";
  if (!isProBillingLive(env)) return "free";
  if (user.planStatus === "active") {
    if (user.plan === "max") return "max";
    if (user.plan === "pro" || user.plan === "studio") return "pro";
  }
  return "free";
}

export function getUserPlanPolicy(user, env) {
  const effective = resolveEffectivePlan(user, env);
  const betaUnlimited = String(env?.BETA_UNLIMITED_MODE || "").trim().toLowerCase() === "true";
  const billingLive = isProBillingLive(env);
  const base =
    effective === "max"
      ? PLAN_POLICIES.max
      : effective === "pro"
        ? PLAN_POLICIES.pro
        : PLAN_POLICIES.free;
  return {
    ...base,
    effectivePlan: effective,
    betaUnlimited,
    proLocked: !billingLive && !betaUnlimited,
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
                : "Sign in free to continue using GritReach.",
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
      const lockedSuffix = policy.proLocked
        ? " Pro upgrades are locked until payments launch soon."
        : " Upgrade to Pro for higher limits.";
      return {
        ok: false,
        response: jsonResponse(
          {
            error: `Free plan limit (${limit}${unitNote}/${cfg.period}) reached for this feature.${lockedSuffix}`,
            code: "upgrade_required",
            proLocked: Boolean(policy.proLocked),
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

/**
 * Normalizes a D1 users row into canonical billing/entitlement state.
 */
export function normalizePlanState(userRow) {
  const rawPlan = String(userRow?.plan || "free").trim().toLowerCase();
  const plan = rawPlan === "pro" || rawPlan === "studio" ? "pro" : "free";
  const rawStatus = String(userRow?.plan_status ?? userRow?.planStatus ?? "active")
    .trim()
    .toLowerCase();
  const allowedStatuses = new Set(["active", "trialing", "past_due", "canceled", "inactive"]);
  const planStatus = allowedStatuses.has(rawStatus) ? rawStatus : "inactive";
  const isProActive = plan === "pro" && (planStatus === "active" || planStatus === "trialing");

  return {
    plan,
    planStatus,
    effectivePlan: isProActive ? "pro" : "free",
    isProActive,
    planProvider: String(userRow?.plan_provider ?? userRow?.planProvider ?? ""),
    planCustomerId: String(userRow?.plan_customer_id ?? userRow?.planCustomerId ?? ""),
    planRenewsAt: String(userRow?.plan_renews_at ?? userRow?.planRenewsAt ?? ""),
    cancelAtPeriodEnd: Boolean(userRow?.cancel_at_period_end ?? userRow?.cancelAtPeriodEnd ?? false),
    canceledAt: String(userRow?.canceled_at ?? userRow?.canceledAt ?? ""),
  };
}

/**
 * Provider-agnostic, idempotent subscription state updater.
 * Deduplicates webhook deliveries via billing_events(provider, event_id).
 */
export async function applySubscriptionEvent(
  env,
  { provider, eventId, userId, plan = "free", status = "active", customerId = "", renewsAt = "", eventType = "subscription.updated" }
) {
  if (!env?.DB) {
    return { ok: false, error: "Database unavailable." };
  }
  const cleanProvider = String(provider || "").trim().toLowerCase().slice(0, 40);
  const cleanEventId = String(eventId || "").trim().slice(0, 140);
  const cleanUserId = String(userId || "").trim().slice(0, 120);
  const cleanEventType = String(eventType || "subscription.updated").trim().slice(0, 80);

  if (!cleanProvider || !cleanEventId || !cleanUserId) {
    return { ok: false, error: "provider, eventId, and userId are required." };
  }

  await ensureD1Schema(env);

  const normalized = normalizePlanState({
    plan,
    plan_status: status,
    plan_provider: cleanProvider,
    plan_customer_id: customerId,
    plan_renews_at: renewsAt,
  });

  const nowIso = new Date().toISOString();
  const insertRes = await env.DB.prepare(
    `INSERT OR IGNORE INTO billing_events (id, provider, event_id, user_id, event_type, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      crypto.randomUUID(),
      cleanProvider,
      cleanEventId,
      cleanUserId,
      cleanEventType,
      normalized.planStatus,
      nowIso
    )
    .run();

  if (Number(insertRes?.meta?.changes || 0) === 0) {
    return { ok: true, idempotentReplay: true, updated: false };
  }

  const updateRes = await env.DB.prepare(
    `UPDATE users
        SET plan = ?,
            plan_status = ?,
            plan_provider = ?,
            plan_customer_id = ?,
            plan_renews_at = ?
      WHERE id = ?`
  )
    .bind(
      normalized.plan,
      normalized.planStatus,
      normalized.planProvider || null,
      normalized.planCustomerId || null,
      normalized.planRenewsAt || null,
      cleanUserId
    )
    .run();

  await logSecurityEvent(env, {
    eventType: "billing_event_applied",
    userId: cleanUserId,
    route: "/api/billing/webhook",
    outcome: Number(updateRes?.meta?.changes || 0) > 0 ? "success" : "user_not_found",
    meta: {
      provider: cleanProvider,
      eventType: cleanEventType,
      plan: normalized.plan,
      status: normalized.planStatus,
    },
  });

  return {
    ok: true,
    idempotentReplay: false,
    updated: Number(updateRes?.meta?.changes || 0) > 0,
    plan: normalized.plan,
    status: normalized.planStatus,
  };
}
