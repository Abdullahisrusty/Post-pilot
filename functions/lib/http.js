import { buildAllowedOriginsSet } from "./brand.js";
import { checkRateLimitRedis } from "./cache.js";
import { ensureD1Schema } from "./db.js";
import { pruneOldSecurityLogs } from "./logger.js";

const BLOCKED_COOKIE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function jsonResponse(obj, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Cache-Control": "private, no-store",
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

export function normalizeText(value, maxLen = 400) {
  const nfkc = String(value ?? "").normalize("NFKC");
  let clean = "";
  for (let i = 0; i < nfkc.length; i += 1) {
    const code = nfkc.charCodeAt(i);
    clean += code < 32 || code === 127 ? " " : nfkc[i];
  }
  return clean.replace(/\s+/g, " ").trim().slice(0, maxLen);
}

export function sanitizeUrl(rawUrl, maxLen = 400) {
  const clean = String(rawUrl ?? "").trim().slice(0, maxLen);
  if (!clean) return "";
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

/**
 * Allows ONLY relative same-origin paths starting with "/" (blocks //evil.com, https:, /\, control chars).
 */
export function sanitizeInternalRedirect(rawPath, fallback = "/") {
  const val = String(rawPath ?? "").trim();
  if (!val || !val.startsWith("/")) return fallback;
  if (val.startsWith("//") || val.startsWith("/\\") || val.includes("\\")) return fallback;
  for (let i = 0; i < val.length; i += 1) {
    const code = val.charCodeAt(i);
    if (code <= 31 || code === 127) return fallback;
  }
  try {
    const parsed = new URL(val, "https://post-pilot-3vm.pages.dev");
    if (parsed.origin !== "https://post-pilot-3vm.pages.dev") return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

export function getClientIp(request, env = null) {
  const cf = String(request.headers.get("CF-Connecting-IP") || "").trim();
  if (cf) return cf;

  let isLocalHost = false;
  try {
    const host = new URL(request.url).hostname.toLowerCase();
    isLocalHost = host === "localhost" || host === "127.0.0.1";
  } catch {
    isLocalHost = false;
  }

  // Never trust client-supplied X-Forwarded-For in production Cloudflare Pages;
  // allow fallback strictly in local dev environments.
  const isPagesProd =
    env?.CF_PAGES === "1" &&
    !String(env?.CF_PAGES_URL || "").includes("localhost") &&
    !String(env?.CF_PAGES_URL || "").includes("127.0.0.1");

  if (!isPagesProd && isLocalHost) {
    const xff = request.headers.get("X-Forwarded-For");
    if (xff) return xff.split(",")[0].trim() || "127.0.0.1";
    return "127.0.0.1";
  }

  return "unknown";
}

export function isTrustedOrigin(request, env = null) {
  const secFetchSite = String(request.headers.get("Sec-Fetch-Site") || "").toLowerCase();
  if (secFetchSite === "cross-site") return false;

  const url = new URL(request.url);
  const allowedOrigins = buildAllowedOriginsSet(url, env);

  const origin = request.headers.get("Origin");
  if (origin) {
    return allowedOrigins.has(origin);
  }

  const referer = request.headers.get("Referer");
  if (referer) {
    try {
      return allowedOrigins.has(new URL(referer).origin);
    } catch {
      return false;
    }
  }

  // Non-browser same-origin / server calls without Origin or Referer are permitted only if not cross-site
  return secFetchSite !== "cross-site";
}

export function parseCookies(request) {
  const raw = request.headers.get("Cookie") || "";
  const map = Object.create(null);
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    if (!k || BLOCKED_COOKIE_KEYS.has(k)) continue;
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
  const redisHit = await checkRateLimitRedis(env, bucketKey, maxRequests, windowSeconds);
  if (redisHit) return redisHit;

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
 * Enforces both short-window burst throttling and wider-window rate limiting via D1.
 */
export async function checkBurstAndRateLimit(
  env,
  bucketKey,
  { maxRequests = 60, windowSeconds = 60, burstMax = 12, burstSeconds = 10 } = {}
) {
  if (burstMax > 0 && burstSeconds > 0) {
    const burst = await checkRateLimit(env, `burst:${bucketKey}`, burstMax, burstSeconds);
    if (!burst.allowed) return burst;
  }
  return checkRateLimit(env, bucketKey, maxRequests, windowSeconds);
}

/**
 * Removes expired sessions, OAuth states, rate-limit buckets, and 365+ day old security logs.
 */
export async function cleanupExpiredRows(env) {
  if (!env?.DB) return;
  const nowSec = Math.floor(Date.now() / 1000);
  try {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(nowSec),
      env.DB.prepare("DELETE FROM oauth_states WHERE expires_at <= ?").bind(nowSec),
      env.DB.prepare("DELETE FROM rate_limits WHERE reset_at <= ?").bind(nowSec),
      env.DB.prepare("DELETE FROM password_reset_tokens WHERE expires_at <= ? OR used_at IS NOT NULL").bind(nowSec),
    ]);
    await pruneOldSecurityLogs(env);
  } catch {
    // Non-fatal background cleanup.
  }
}
