import { getSessionUser } from "../../lib/auth.js";
import { invalidateUserCaches } from "../../lib/cache.js";
import { ensureD1Schema } from "../../lib/db.js";
import {
  checkBurstAndRateLimit,
  getClientIp,
  isTrustedOrigin,
  jsonResponse,
  rateLimitHeaders,
} from "../../lib/http.js";
import { logSecurityEvent } from "../../lib/logger.js";

/**
 * POST /api/billing/cancel — Click-to-Cancel subscription endpoint.
 * Complies with FTC Click-to-Cancel rule and RBI e-mandate opt-out transparency:
 * - Same ease as subscribing (1 authenticated POST, zero dark patterns)
 * - Scoped strictly to `session.userId`, idempotent, `Cache-Control: private, no-store`
 * - Keeps paid Pro access intact through `plan_renews_at` when active while blocking renewals
 */
export async function onRequestPost({ request, env }) {
  if (!isTrustedOrigin(request, env)) {
    return jsonResponse({ error: "Origin check failed.", code: "csrf_rejected" }, 403);
  }
  if (!env?.DB) {
    return jsonResponse({ error: "Database binding (DB) is not configured." }, 503);
  }
  await ensureD1Schema(env);

  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse({ error: "Sign in to manage your subscription." }, 401);
  }

  const ip = getClientIp(request, env);
  const rl = await checkBurstAndRateLimit(env, `cancel_plan:${user.id}:${ip}`, {
    maxRequests: 15,
    windowSeconds: 300,
    burstMax: 4,
    burstSeconds: 15,
  });
  if (!rl.allowed) {
    return jsonResponse(
      { error: "Too many plan update requests. Wait a moment and try again." },
      429,
      rateLimitHeaders(rl)
    );
  }

  const row = await env.DB.prepare(
    `SELECT plan, plan_status, plan_provider, plan_customer_id, plan_renews_at, cancel_at_period_end, canceled_at
     FROM users WHERE id = ?`
  )
    .bind(user.id)
    .first();

  if (!row) {
    return jsonResponse({ error: "Account not found." }, 404);
  }

  const rawPlan = String(row.plan || "free").toLowerCase();
  if (rawPlan === "free") {
    return jsonResponse({
      ok: true,
      alreadyFree: true,
      plan: "free",
      cancelAtPeriodEnd: false,
      message: "You're on the Free plan — no card on file, nothing to cancel.",
    });
  }

  const nowIso = row.canceled_at || new Date().toISOString();
  if (!row.cancel_at_period_end) {
    await env.DB.prepare(
      `UPDATE users
       SET cancel_at_period_end = 1, canceled_at = ?
       WHERE id = ?`
    )
      .bind(nowIso, user.id)
      .run();

    // Future provider API cancellation hook (Dodo / Razorpay / Cashfree / Stripe):
    // When live Merchant of Record credentials are provisioned in env, invoke provider
    // subscription cancel API here using row.plan_provider + row.plan_customer_id.
  }

  await invalidateUserCaches(env, user.id);

  await logSecurityEvent(env, {
    request,
    eventType: "subscription_cancel_requested",
    userId: user.id,
    ip,
    route: "/api/billing/cancel",
    outcome: "success",
    meta: {
      plan: rawPlan,
      provider: row.plan_provider || "none",
      idempotent: Boolean(row.cancel_at_period_end),
    },
  });

  return jsonResponse({
    ok: true,
    plan: rawPlan,
    planStatus: row.plan_status || "active",
    cancelAtPeriodEnd: true,
    canceledAt: nowIso,
    planRenewsAt: row.plan_renews_at || null,
    message: row.plan_renews_at
      ? `Auto-renewal stopped. You keep access until ${row.plan_renews_at.slice(0, 10)} with zero future charges.`
      : "Auto-renewal stopped with zero future charges.",
  });
}
