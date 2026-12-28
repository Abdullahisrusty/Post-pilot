import { isRedisConfigured } from "../lib/cache.js";
import { ensureD1Schema } from "../lib/db.js";
import { jsonResponse } from "../lib/http.js";

export async function onRequestGet({ env }) {
  let dbOk = false;
  let dbError = "";
  let d1LatencyMs = null;

  if (env?.DB) {
    const t0 = Date.now();
    try {
      await ensureD1Schema(env);
      await env.DB.prepare("SELECT 1 AS ok").first();
      dbOk = true;
      d1LatencyMs = Date.now() - t0;
    } catch {
      dbError = "D1 query failed";
    }
  } else {
    dbError = "D1 binding (DB) not attached";
  }

  return jsonResponse({
    ok: dbOk && Boolean(env?.GROQ_API_KEY),
    runtime: "cloudflare-pages-functions",
    database: {
      bound: Boolean(env?.DB),
      ready: dbOk,
      latencyMs: d1LatencyMs,
      error: dbError || undefined,
    },
    capabilities: {
      ai: Boolean(env?.GROQ_API_KEY),
      whisperTranscription: Boolean(env?.GROQ_API_KEY),
      googleOAuth: Boolean(env?.GOOGLE_CLIENT_ID && env?.GOOGLE_CLIENT_SECRET),
      metaOAuth: Boolean(env?.META_APP_ID && env?.META_APP_SECRET),
      githubOAuth: Boolean(env?.GITHUB_CLIENT_ID && env?.GITHUB_CLIENT_SECRET),
      passwordResetEmail: Boolean(String(env?.RESEND_API_KEY || "").trim()),
      tokenEncryption: Boolean(String(env?.TOKEN_ENCRYPTION_KEY || "").trim()),
      redisCache: isRedisConfigured(env),
    },
    timestamp: new Date().toISOString(),
  });
}
