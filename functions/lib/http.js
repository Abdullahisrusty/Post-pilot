import { ensureD1Schema } from "./db.js";

export function jsonResponse(obj, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export async function parseJsonBody(request, maxBytes = 512 * 1024) {
  try {
    const contentLength = Number(request.headers.get("Content-Length") || 0);
    if (contentLength > maxBytes) return null;
    const raw = await request.text();
    if (!raw || raw.length > maxBytes) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function getClientIp(request) {
  const cf = request.headers.get("CF-Connecting-IP");
  if (cf) return cf;
  const xff = request.headers.get("X-Forwarded-For");
  if (xff) return xff.split(",")[0].trim();
  return "local";
}

export function parseCookies(request) {
  const raw = request.headers.get("Cookie") || "";
  const map = {};
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      map[k] = decodeURIComponent(v);
    } catch {
      map[k] = v;
    }
  }
  return map;
}

export function formatSessionCookie(name, value, { maxAge = 60 * 60 * 24 * 30, secure = false } = {}) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

/**
 * Atomic D1-backed sliding window rate limiter using single-statement upsert.
 * Eliminates SELECT+UPDATE race conditions under concurrent traffic.
 */
export async function checkRateLimit(env, bucketKey, maxRequests = 60, windowSeconds = 60) {
  if (!env?.DB) return { allowed: true };
  const nowSec = Math.floor(Date.now() / 1000);
  const nextReset = nowSec + windowSeconds;
  try {
    await ensureD1Schema(env);
    const row = await env.DB.prepare(
      `INSERT INTO rate_limits (rate_key, count, reset_at)
       VALUES (?, 1, ?)
       ON CONFLICT(rate_key) DO UPDATE SET
         count = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.count + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at <= ? THEN ? ELSE rate_limits.reset_at END
       RETURNING count, reset_at`
    )
      .bind(bucketKey, nextReset, nowSec, nowSec, nextReset)
      .first();

    const count = Number(row?.count || 1);
    const resetAt = Number(row?.reset_at || nextReset);
    if (count > maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        resetAt,
        retryAfterSec: Math.max(1, resetAt - nowSec),
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - count),
      resetAt,
    };
  } catch {
    return { allowed: true };
  }
}

export function rateLimitHeaders(rl) {
  if (!rl) return {};
  const headers = {};
  if (typeof rl.remaining === "number") {
    headers["X-RateLimit-Remaining"] = String(rl.remaining);
  }
  if (typeof rl.resetAt === "number") {
    headers["X-RateLimit-Reset"] = String(rl.resetAt);
  }
  if (!rl.allowed && typeof rl.retryAfterSec === "number") {
    headers["Retry-After"] = String(rl.retryAfterSec);
  }
  return headers;
}

/**
 * Removes expired sessions, OAuth states, and rate-limit buckets in one batch.
 */
export async function cleanupExpiredRows(env) {
  if (!env?.DB) return;
  const nowSec = Math.floor(Date.now() / 1000);
  try {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(nowSec),
      env.DB.prepare("DELETE FROM oauth_states WHERE expires_at <= ?").bind(nowSec),
      env.DB.prepare("DELETE FROM rate_limits WHERE reset_at <= ?").bind(nowSec),
    ]);
  } catch {
    // Non-fatal background cleanup.
  }
}
