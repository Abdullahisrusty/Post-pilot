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
  checkRateLimit,
  cleanupExpiredRows,
  formatSessionCookie,
  getClientIp,
  jsonResponse,
  parseJsonBody,
  rateLimitHeaders,
} from "../lib/http.js";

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

  const ip = getClientIp(request);
  const rl = await checkRateLimit(env, `auth:${ip}`, 30, 60);
  if (!rl.allowed) {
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
      env.DB.prepare("DELETE FROM workspace_state WHERE user_id = ?").bind(sessionUser.id),
      env.DB.prepare("DELETE FROM projects WHERE user_id = ?").bind(sessionUser.id),
      env.DB.prepare("DELETE FROM analysis_history WHERE user_id = ?").bind(sessionUser.id),
      env.DB.prepare("DELETE FROM platform_connections WHERE user_id = ?").bind(sessionUser.id),
      env.DB.prepare("DELETE FROM publish_logs WHERE user_id = ?").bind(sessionUser.id),
      env.DB.prepare("DELETE FROM users WHERE id = ?").bind(sessionUser.id),
    ]);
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
  if (password.length < 6) {
    return jsonResponse({ error: "Password must be at least 6 characters." }, 400);
  }

  // Per-account brute-force protection in addition to IP rate limit
  const acctRl = await checkRateLimit(env, `auth_email:${email}`, 12, 300);
  if (!acctRl.allowed) {
    return jsonResponse(
      { error: "Too many attempts for this account. Wait a few minutes." },
      429,
      rateLimitHeaders(acctRl)
    );
  }

  if (action === "register") {
    const name = String(body.name || email.split("@")[0] || "Creator").trim().slice(0, 60);
    const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?")
      .bind(email)
      .first();
    if (existing) {
      return jsonResponse({ error: "An account with this email already exists." }, 409);
    }

    const userId = `usr_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const passHash = await hashPassword(password);

    const seed = body.seedWorkspace || {};
    const seedStmts = [
      env.DB.prepare(
        "INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)"
      ).bind(userId, email, name, passHash, now),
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
            String(p.id),
            userId,
            String(p.title || "Untitled"),
            String(p.status || "idea"),
            String(p.scheduledDate || ""),
            JSON.stringify(p),
            String(p.createdAt || now),
            String(p.updatedAt || now)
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
          ).bind(String(h.id), userId, JSON.stringify(h), now)
        );
      }
    }

    await env.DB.batch(seedStmts);

    const cookie = await createUserSession(env, userId, request);
    return jsonResponse(
      {
        authenticated: true,
        user: { id: userId, email, name, createdAt: now },
      },
      201,
      { "Set-Cookie": cookie }
    );
  }

  if (action === "login") {
    const row = await env.DB.prepare(
      "SELECT id, email, name, password_hash, created_at FROM users WHERE email = ?"
    )
      .bind(email)
      .first();

    if (!row || !(await verifyPassword(password, row.password_hash))) {
      return jsonResponse({ error: "Invalid email or password." }, 401);
    }

    const cookie = await createUserSession(env, row.id, request);
    return jsonResponse(
      {
        authenticated: true,
        user: {
          id: row.id,
          email: row.email,
          name: row.name,
          createdAt: row.created_at,
        },
      },
      200,
      { "Set-Cookie": cookie }
    );
  }

  return jsonResponse({ error: "Unknown auth action." }, 400);
}
