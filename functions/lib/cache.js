/**
 * 3-Tier Backend Caching & Rate-Limit Acceleration for GritReach (100k-ready):
 *
 * Tier 1: Optional Upstash Redis HTTP REST via `fetch` (400ms timeout) when
 *         `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are bound.
 *         Private keys MUST use `userCacheKey(userId, suffix)` and never store OAuth secrets.
 * Tier 2: Cloudflare Edge Cache (`caches.default`) ONLY for strictly public, non-PII
 *         lookups (e.g., public YouTube oEmbed metadata). NEVER caches personalized /api/*.
 * Tier 3: Automatic silent fallback to Cloudflare D1 if Redis env vars are unset or time out.
 */

const REDIS_TIMEOUT_MS = 400;

export function isRedisConfigured(env) {
  return Boolean(
    String(env?.UPSTASH_REDIS_REST_URL || "").trim() &&
      String(env?.UPSTASH_REDIS_REST_TOKEN || "").trim()
  );
}

export function userCacheKey(userId, suffix) {
  const cleanUser = String(userId || "").trim().slice(0, 80);
  const cleanSuffix = String(suffix || "").trim().slice(0, 80);
  return `v1:u:${cleanUser}:${cleanSuffix}`;
}

async function redisFetchJson(env, path, { method = "POST", body = null } = {}) {
  if (!isRedisConfigured(env)) return null;
  const baseUrl = String(env.UPSTASH_REDIS_REST_URL).trim().replace(/\/+$/, "");
  const token = String(env.UPSTASH_REDIS_REST_TOKEN).trim();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REDIS_TIMEOUT_MS);
  try {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: body !== null ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function cacheGetJson(env, key) {
  if (!key || !isRedisConfigured(env)) return null;
  const data = await redisFetchJson(env, `/get/${encodeURIComponent(key)}`, { method: "GET" });
  if (!data || data.result === null || data.result === undefined) return null;
  try {
    return typeof data.result === "string" ? JSON.parse(data.result) : data.result;
  } catch {
    return null;
  }
}

export async function cacheSetJson(env, key, value, ttlSeconds = 180) {
  if (!key || !isRedisConfigured(env)) return false;
  const ttl = Math.max(5, Math.min(86400, Math.round(Number(ttlSeconds) || 180)));
  const serialized = JSON.stringify(value);
  const data = await redisFetchJson(env, "/pipeline", {
    method: "POST",
    body: [["SET", key, serialized, "EX", ttl]],
  });
  return Boolean(data);
}

export async function cacheDel(env, ...keys) {
  const valid = keys.filter((k) => typeof k === "string" && k.length > 0);
  if (valid.length === 0 || !isRedisConfigured(env)) return false;
  const data = await redisFetchJson(env, "/pipeline", {
    method: "POST",
    body: [["DEL", ...valid]],
  });
  return Boolean(data);
}

export async function invalidateUserCaches(env, userId) {
  if (!userId || !isRedisConfigured(env)) return;
  await cacheDel(
    env,
    userCacheKey(userId, "analytics:all"),
    userCacheKey(userId, "analytics:youtube"),
    userCacheKey(userId, "analytics:instagram"),
    userCacheKey(userId, "analytics:facebook")
  );
}

/**
 * Atomic Redis rate limiter using Upstash HTTP REST pipeline (`INCR` + conditional `EXPIRE`).
 * Returns `null` when Redis is unconfigured or unavailable so caller falls back cleanly to D1.
 */
export async function checkRateLimitRedis(
  env,
  bucketKey,
  maxRequests = 60,
  windowSeconds = 60
) {
  if (!bucketKey || !isRedisConfigured(env)) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  const redisKey = `v1:rl:${bucketKey}`;

  const pipe = await redisFetchJson(env, "/pipeline", {
    method: "POST",
    body: [
      ["INCR", redisKey],
      ["TTL", redisKey],
    ],
  });
  if (!Array.isArray(pipe) || pipe.length < 2) return null;

  const count = Number(pipe[0]?.result);
  let ttl = Number(pipe[1]?.result);
  if (!Number.isFinite(count) || count <= 0) return null;

  if (!Number.isFinite(ttl) || ttl < 0) {
    await redisFetchJson(env, "/pipeline", {
      method: "POST",
      body: [["EXPIRE", redisKey, windowSeconds]],
    });
    ttl = windowSeconds;
  }

  const resetAt = nowSec + Math.max(1, ttl);
  if (count > maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      resetAt,
      retryAfterSec: Math.max(1, ttl),
      backend: "redis",
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - count),
    resetAt,
    backend: "redis",
  };
}

/**
 * Tier 2 Cloudflare Edge Cache (`caches.default`) STRICTLY for public non-PII lookups.
 */
export async function edgeCacheFetchJson(publicCacheUrl, ttlSeconds = 3600, loaderFn) {
  const edgeCache =
    typeof caches !== "undefined" && caches.default ? caches.default : null;
  let cacheKeyReq = null;

  if (edgeCache && publicCacheUrl) {
    try {
      cacheKeyReq = new Request(publicCacheUrl, { method: "GET" });
      const cachedRes = await edgeCache.match(cacheKeyReq);
      if (cachedRes) {
        return await cachedRes.json().catch(() => null);
      }
    } catch {
      // Edge cache miss or unavailable in local dev
    }
  }

  const freshData = await loaderFn();
  if (freshData && edgeCache && cacheKeyReq) {
    try {
      const ttl = Math.max(60, Math.min(86400, Math.round(Number(ttlSeconds) || 3600)));
      const cacheRes = new Response(JSON.stringify(freshData), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": `public, max-age=${ttl}`,
        },
      });
      await edgeCache.put(cacheKeyReq, cacheRes);
    } catch {
      // Non-fatal
    }
  }

  return freshData;
}
