import {
  SESSION_COOKIE_NAME,
  getSessionUser,
  isSecureRequest,
} from "../lib/auth.js";
import { decryptSecret } from "../lib/crypto.js";
import { invalidateUserCaches } from "../lib/cache.js";
import { ensureD1Schema } from "../lib/db.js";
import {
  checkBurstAndRateLimit,
  formatSessionCookie,
  getClientIp,
  isTrustedOrigin,
  jsonResponse,
  normalizeText,
  parseJsonBody,
  rateLimitHeaders,
} from "../lib/http.js";
import { logSecurityEvent } from "../lib/logger.js";

async function revokePlatformConnectionTokens(env, conn) {
  const platform = String(conn?.platform || "").toLowerCase();
  const accessToken = await decryptSecret(env, conn?.oauth_access_token);
  const refreshToken = await decryptSecret(env, conn?.oauth_refresh_token);

  if (platform === "youtube") {
    const tokenToRevoke = refreshToken || accessToken;
    if (!tokenToRevoke) return;
    await fetch(
      `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tokenToRevoke)}`,
      { method: "POST" }
    );
    return;
  }

  if (platform === "facebook" || platform === "instagram") {
    if (!accessToken) return;
    await fetch(
      `https://graph.facebook.com/v21.0/me/permissions?access_token=${encodeURIComponent(accessToken)}`,
      { method: "DELETE" }
    );
  }
}

/**
 * POST /api/account — Records 18+ DPDP age confirmation / consent metadata for the signed-in user.
 */
export async function onRequestPost({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({ error: "Database binding (DB) is not configured." }, 503);
  }
  await ensureD1Schema(env);

  if (!isTrustedOrigin(request, env)) {
    return jsonResponse({ error: "Origin check failed.", code: "csrf_rejected" }, 403);
  }

  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse({ error: "Sign in required.", code: "auth_required" }, 401);
  }

  const rl = await checkBurstAndRateLimit(env, `account:${user.id}:${getClientIp(request, env)}`, {
    maxRequests: 25,
    windowSeconds: 60,
    burstMax: 6,
    burstSeconds: 10,
  });
  if (!rl.allowed) {
    await logSecurityEvent(env, {
      request,
      eventType: "rate_limit_hit",
      userId: user.id,
      route: "/api/account",
      outcome: "blocked",
    });
    return jsonResponse(
      { error: "Too many account updates. Please wait a moment." },
      429,
      rateLimitHeaders(rl)
    );
  }

  const body = await parseJsonBody(request, 32 * 1024);
  if (!body) return jsonResponse({ error: "Invalid JSON payload." }, 400);

  const action = String(body.action || "").toLowerCase();

  if (action === "confirm_age") {
    if (body.confirm18Plus !== true) {
      return jsonResponse({ error: "Confirm you are 18 or older to continue." }, 400);
    }
    const consentVersion = normalizeText(body.consentVersion || "2026-12-27", 40) || "2026-12-27";
    const nowIso = new Date().toISOString();

    await env.DB.prepare(
      `UPDATE users
       SET age_confirmed_18_plus = 1, consent_version = ?, consented_at = ?
       WHERE id = ?`
    )
      .bind(consentVersion, nowIso, user.id)
      .run();

    await logSecurityEvent(env, {
      request,
      eventType: "consent_recorded",
      userId: user.id,
      route: "/api/account",
      outcome: "success",
      meta: { consentVersion },
    });

    return jsonResponse({
      ok: true,
      user: {
        ...user,
        ageConfirmed18Plus: true,
        consentVersion,
        consentedAt: nowIso,
      },
    });
  }

  if (action === "under_18") {
    await logSecurityEvent(env, {
      request,
      eventType: "under_18_blocked",
      userId: user.id,
      route: "/api/account",
      outcome: "blocked",
    });
    return jsonResponse({
      ok: false,
      code: "parental_consent_required",
      error: "Under India's DPDP Act, users under 18 require verifiable parental consent before account processing.",
    }, 403);
  }

  return jsonResponse({ error: "Unknown account action." }, 400);
}

/**
 * DELETE /api/account — Right to Erasure:
 * Revokes stored Google/Meta OAuth tokens (best-effort), deletes all D1 personal rows
 * scoped to session.userId, records a single non-PII audit row in security_logs, and clears cookies.
 */
export async function onRequestDelete({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({ error: "Database binding (DB) is not configured." }, 503);
  }
  await ensureD1Schema(env);

  if (!isTrustedOrigin(request, env)) {
    return jsonResponse({ error: "Origin check failed.", code: "csrf_rejected" }, 403);
  }

  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse({ error: "Sign in required.", code: "auth_required" }, 401);
  }

  const rl = await checkBurstAndRateLimit(env, `account_del:${user.id}`, {
    maxRequests: 8,
    windowSeconds: 300,
    burstMax: 3,
    burstSeconds: 10,
  });
  if (!rl.allowed) {
    return jsonResponse(
      { error: "Too many account deletion requests. Wait a minute and try again." },
      429,
      rateLimitHeaders(rl)
    );
  }

  const body = await parseJsonBody(request, 16 * 1024);
  if (!body || body.confirm !== "DELETE") {
    return jsonResponse({ error: 'Confirmation required: send { "confirm": "DELETE" }.' }, 400);
  }

  // 1. Best-effort upstream token revocation (never blocks account deletion if provider fails)
  const connRows = await env.DB.prepare(
    `SELECT platform, oauth_access_token, oauth_refresh_token
     FROM platform_connections WHERE user_id = ?`
  )
    .bind(user.id)
    .all();

  if (Array.isArray(connRows?.results) && connRows.results.length > 0) {
    await Promise.allSettled(
      connRows.results.map((conn) => revokePlatformConnectionTokens(env, conn))
    );
  }

  // 2. Delete all user-owned personal records from D1
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM password_reset_tokens WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM oauth_states WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM workspace_state WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM projects WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM analysis_history WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM platform_connections WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM publish_logs WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM ai_usage WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM video_reviews WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM channel_notes WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM billing_events WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM scheduled_posts WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM users WHERE id = ?").bind(user.id),
  ]);

  await invalidateUserCaches(env, user.id);

  // 3. Record minimal non-PII erasure audit row (hashed actor ID, timestamp — zero PII)
  await logSecurityEvent(env, {
    request,
    eventType: "account_deleted",
    userId: user.id,
    route: "/api/account",
    outcome: "success",
  });

  // 4. Clear session cookie
  const expiredCookie = formatSessionCookie(SESSION_COOKIE_NAME, "", {
    maxAge: 0,
    secure: isSecureRequest(request),
  });

  return jsonResponse(
    { ok: true, deleted: true, authenticated: false, user: null },
    200,
    { "Set-Cookie": expiredCookie }
  );
}
