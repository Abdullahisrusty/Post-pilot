import { invalidateUserCaches } from "../lib/cache.js";
import { ensureD1Schema } from "../lib/db.js";
import { getUserPlanPolicy } from "../lib/entitlements.js";
import {
  SESSION_COOKIE_NAME,
  createUserSession,
  destroyUserSession,
  getSessionUser,
  hashPassword,
  isSecureRequest,
  verifyPassword,
} from "../lib/auth.js";
import {
  checkBurstAndRateLimit,
  cleanupExpiredRows,
  formatSessionCookie,
  getClientIp,
  jsonResponse,
  normalizeText,
  parseJsonBody,
  rateLimitHeaders,
} from "../lib/http.js";
import { logSecurityEvent } from "../lib/logger.js";

function normalizeEmail(raw) {
  return String(raw || "").trim().toLowerCase();
}

export async function onRequestGet({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({
      authenticated: false,
      user: null,
      planPolicy: getUserPlanPolicy(null, env),
      dbReady: false,
    });
  }
  await ensureD1Schema(env);
  const user = await getSessionUser(request, env);
  return jsonResponse({
    authenticated: Boolean(user),
    user,
    planPolicy: getUserPlanPolicy(user, env),
    dbReady: true,
  });
}

export async function onRequestPost({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({ error: "Database binding (DB) is not configured." }, 503);
  }
  await ensureD1Schema(env);

  const ip = getClientIp(request, env);
  const rl = await checkBurstAndRateLimit(env, `auth:${ip}`, {
    maxRequests: 30,
    windowSeconds: 60,
    burstMax: 8,
    burstSeconds: 10,
  });
  if (!rl.allowed) {
    await logSecurityEvent(env, {
      request,
      eventType: "rate_limit_hit",
      ip,
      route: "/api/auth",
      outcome: "blocked",
    });
    return jsonResponse(
      { error: "Too many auth attempts. Wait a minute." },
      429,
      rateLimitHeaders(rl)
    );
  }

  // Opportunistic cleanup of expired sessions, OAuth states, and rate-limit buckets
  await cleanupExpiredRows(env);

  const body = await parseJsonBody(request, 256 * 1024);
  if (!body) return jsonResponse({ error: "Invalid JSON body." }, 400);

  const action = String(body.action || "").toLowerCase();

  if (action === "logout") {
    const sessionUser = await getSessionUser(request, env);
    if (sessionUser?.id) {
      await invalidateUserCaches(env, sessionUser.id);
    }
    const expiredCookie = await destroyUserSession(request, env);
    return jsonResponse(
      { authenticated: false, user: null },
      200,
      { "Set-Cookie": expiredCookie }
    );
  }

  if (action === "logout_all") {
    const sessionUser = await getSessionUser(request, env);
    if (!sessionUser) {
      return jsonResponse({ error: "Sign in required." }, 401);
    }
    await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(sessionUser.id).run();
    await invalidateUserCaches(env, sessionUser.id);
    const expiredCookie = formatSessionCookie(SESSION_COOKIE_NAME, "", {
      maxAge: 0,
      secure: isSecureRequest(request),
    });
    return jsonResponse(
      { authenticated: false, user: null, revokedAll: true },
      200,
      { "Set-Cookie": expiredCookie }
    );
  }

  if (action === "delete_account") {
    const sessionUser = await getSessionUser(request, env);
    if (!sessionUser) {
      return jsonResponse({ error: "Sign in required." }, 401);
    }
    await env.DB.batch([
      env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(sessionUser.id),
      env.DB.prepare("DELETE FROM password_reset_tokens WHERE user_id = ?").bind(sessionUser.id),
      env.DB.prepare("DELETE FROM oauth_states WHERE user_id = ?").bind(sessionUser.id),
      env.DB.prepare("DELETE FROM workspace_state WHERE user_id = ?").bind(sessionUser.id),
      env.DB.prepare("DELETE FROM projects WHERE user_id = ?").bind(sessionUser.id),
      env.DB.prepare("DELETE FROM analysis_history WHERE user_id = ?").bind(sessionUser.id),
      env.DB.prepare("DELETE FROM platform_connections WHERE user_id = ?").bind(sessionUser.id),
      env.DB.prepare("DELETE FROM publish_logs WHERE user_id = ?").bind(sessionUser.id),
      env.DB.prepare("DELETE FROM ai_usage WHERE user_id = ?").bind(sessionUser.id),
      env.DB.prepare("DELETE FROM video_reviews WHERE user_id = ?").bind(sessionUser.id),
      env.DB.prepare("DELETE FROM channel_notes WHERE user_id = ?").bind(sessionUser.id),
      env.DB.prepare("DELETE FROM billing_events WHERE user_id = ?").bind(sessionUser.id),
      env.DB.prepare("DELETE FROM users WHERE id = ?").bind(sessionUser.id),
    ]);
    await invalidateUserCaches(env, sessionUser.id);
    await logSecurityEvent(env, {
      request,
      eventType: "account_deleted",
      userId: sessionUser.id,
      ip,
      route: "/api/auth",
      outcome: "success",
    });
    const expiredCookie = formatSessionCookie(SESSION_COOKIE_NAME, "", {
      maxAge: 0,
      secure: isSecureRequest(request),
    });
    return jsonResponse(
      { authenticated: false, user: null, deleted: true },
      200,
      { "Set-Cookie": expiredCookie }
    );
  }

  const email = normalizeEmail(body.email);
  const password = String(body.password || "");

  if (!email || !email.includes("@") || email.length > 160) {
    return jsonResponse({ error: "Enter a valid email address." }, 400);
  }
  if (password.length < 6 || password.length > 256) {
    return jsonResponse({ error: "Password must be 6 to 256 characters." }, 400);
  }

  // Per-account brute-force protection in addition to IP rate limit
  const acctRl = await checkBurstAndRateLimit(env, `auth_email:${email}`, {
    maxRequests: 8,
    windowSeconds: 600,
    burstMax: 3,
    burstSeconds: 30,
  });
  if (!acctRl.allowed) {
    await logSecurityEvent(env, {
      request,
      eventType: "rate_limit_hit",
      ip,
      route: "/api/auth",
      outcome: "blocked",
      meta: { reason: "account_throttle" },
    });
    return jsonResponse(
      { error: "Too many attempts for this account. Wait a few minutes." },
      429,
      rateLimitHeaders(acctRl)
    );
  }

  if (action === "register") {
    const name = normalizeText(body.name || email.split("@")[0] || "Creator", 60) || "Creator";
    const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?")
      .bind(email)
      .first();
    if (existing) {
      return jsonResponse({ error: "An account with this email already exists." }, 409);
    }

    const userId = `usr_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const passHash = await hashPassword(password);
    const ageConfirmed = body.confirm18Plus === true ? 1 : 0;
    const consentVer = ageConfirmed ? normalizeText(body.consentVersion || "2026-12-27", 40) : null;
    const consentedAt = ageConfirmed ? now : null;

    const seed = body.seedWorkspace || {};
    const seedStmts = [
      env.DB.prepare(
        `INSERT INTO users
         (id, email, name, password_hash, age_confirmed_18_plus, consent_version, consented_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(userId, email, name, passHash, ageConfirmed, consentVer, consentedAt, now),
      env.DB.prepare(
        `INSERT INTO workspace_state (user_id, settings_json, ig_profile_json, connected_platforms_json, updated_at)
         VALUES (?, ?, ?, ?, ?)`
      ).bind(
        userId,
        JSON.stringify(seed.settings || {}),
        seed.igProfile ? JSON.stringify(seed.igProfile) : null,
        JSON.stringify(Array.isArray(seed.connectedPlatforms) ? seed.connectedPlatforms : []),
        now
      ),
    ];

    if (Array.isArray(seed.projects)) {
      for (const p of seed.projects.slice(0, 50)) {
        if (!p?.id) continue;
        seedStmts.push(
          env.DB.prepare(
            `INSERT OR IGNORE INTO projects (id, user_id, title, status, scheduled_date, data_json, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          ).bind(
            normalizeText(p.id, 80),
            userId,
            normalizeText(p.title || "Untitled", 160),
            normalizeText(p.status || "idea", 32),
            normalizeText(p.scheduledDate || "", 32),
            JSON.stringify(p),
            String(p.createdAt || now).slice(0, 40),
            String(p.updatedAt || now).slice(0, 40)
          )
        );
      }
    }

    if (Array.isArray(seed.history)) {
      for (const h of seed.history.slice(0, 12)) {
        if (!h?.id) continue;
        seedStmts.push(
          env.DB.prepare(
            "INSERT OR IGNORE INTO analysis_history (id, user_id, data_json, created_at) VALUES (?, ?, ?, ?)"
          ).bind(normalizeText(h.id, 80), userId, JSON.stringify(h), now)
        );
      }
    }

    await env.DB.batch(seedStmts);

    await logSecurityEvent(env, {
      request,
      eventType: "register_success",
      userId,
      ip,
      route: "/api/auth",
      outcome: "success",
    });

    const cookie = await createUserSession(env, userId, request);
    return jsonResponse(
      {
        authenticated: true,
        user: {
          id: userId,
          email,
          name,
          ageConfirmed18Plus: Boolean(ageConfirmed),
          consentVersion: consentVer,
          consentedAt,
          createdAt: now,
        },
      },
      201,
      { "Set-Cookie": cookie }
    );
  }

  if (action === "login") {
    const row = await env.DB.prepare(
      `SELECT id, email, name, password_hash, plan, plan_status, age_confirmed_18_plus, consent_version, consented_at, created_at
       FROM users WHERE email = ?`
    )
      .bind(email)
      .first();

    if (!row || !(await verifyPassword(password, row.password_hash))) {
      await logSecurityEvent(env, {
        request,
        eventType: "login_failed",
        userId: row?.id || "",
        ip,
        route: "/api/auth",
        outcome: "failed",
      });
      return jsonResponse({ error: "Invalid email or password." }, 401);
    }

    await logSecurityEvent(env, {
      request,
      eventType: "login_success",
      userId: row.id,
      ip,
      route: "/api/auth",
      outcome: "success",
    });

    const cookie = await createUserSession(env, row.id, request);
    return jsonResponse(
      {
        authenticated: true,
        user: {
          id: row.id,
          email: row.email,
          name: row.name,
          plan: row.plan || "free",
          planStatus: row.plan_status || "active",
          ageConfirmed18Plus: Boolean(row.age_confirmed_18_plus),
          consentVersion: row.consent_version || null,
          consentedAt: row.consented_at || null,
          createdAt: row.created_at,
        },
      },
      200,
      { "Set-Cookie": cookie }
    );
  }

  return jsonResponse({ error: "Unknown auth action." }, 400);
}
