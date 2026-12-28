import { invalidateUserCaches } from "../../lib/cache.js";
import { ensureD1Schema } from "../../lib/db.js";
import { getSessionUser } from "../../lib/auth.js";
import { encryptSecret } from "../../lib/crypto.js";
import { checkPlatformConnectionQuota } from "../../lib/entitlements.js";
import { getClientIp, jsonResponse, normalizeText, parseJsonBody, sanitizeUrl } from "../../lib/http.js";
import { logSecurityEvent } from "../../lib/logger.js";

const ALLOWED_PLATFORMS = new Set(["instagram", "youtube", "facebook"]);

function computePublishReady(row) {
  if (!row || (row.mode !== "oauth" && row.mode !== "token")) return false;
  if (row.platform === "youtube") {
    return Boolean(row.oauth_access_token);
  }
  if (row.platform === "facebook") {
    return Boolean(row.page_id && (row.page_access_token || row.oauth_access_token));
  }
  if (row.platform === "instagram") {
    return Boolean(row.ig_user_id && (row.page_access_token || row.oauth_access_token));
  }
  return false;
}

function toPublicConnection(row) {
  return {
    platform: row.platform,
    handle: row.handle || "",
    display_name: row.display_name || "",
    account_url: row.account_url || "",
    mode: row.mode || "manual",
    page_id: row.page_id || "",
    ig_user_id: row.ig_user_id || "",
    publishReady: computePublishReady(row),
    connected_at: row.connected_at,
    updated_at: row.updated_at,
  };
}

export async function onRequestGet({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({ connections: [], dbReady: false });
  }
  await ensureD1Schema(env);
  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse({ connections: [], authenticated: false });
  }

  const rows = await env.DB.prepare(
    `SELECT platform, handle, display_name, account_url, mode, page_id, page_access_token, ig_user_id, oauth_access_token, connected_at, updated_at
     FROM platform_connections WHERE user_id = ?`
  )
    .bind(user.id)
    .all();

  return jsonResponse({
    authenticated: true,
    connections: (rows?.results || []).map(toPublicConnection),
  });
}

export async function onRequestPost({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({ error: "Database not bound." }, 503);
  }
  await ensureD1Schema(env);
  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse({ error: "Sign in to save platform account connections." }, 401);
  }

  const body = await parseJsonBody(request);
  const platform = String(body?.platform || "").toLowerCase();
  if (!ALLOWED_PLATFORMS.has(platform)) {
    return jsonResponse({ error: "Invalid platform." }, 400);
  }

  const connQuota = await checkPlatformConnectionQuota(env, user, platform);
  if (!connQuota.ok) return connQuota.response;

  const handle = normalizeText(body?.handle || "", 60).replace(/^@+/, "");
  const formattedHandle = handle ? `@${handle}` : "";
  const displayName = normalizeText(body?.displayName || formattedHandle || platform, 80);
  const accountUrl = sanitizeUrl(body?.accountUrl || "", 240);
  const accessToken = String(body?.accessToken || "").trim().slice(0, 2048);
  const encryptedToken = await encryptSecret(env, accessToken);
  const pageId = normalizeText(body?.pageId || "", 80);
  const igUserId = normalizeText(body?.igUserId || "", 80);
  const mode = accessToken ? "token" : "manual";

  const now = new Date().toISOString();
  const connId = `${user.id}:${platform}`;

  await env.DB.prepare(
    `INSERT OR REPLACE INTO platform_connections
     (id, user_id, platform, handle, display_name, account_url, mode, page_id, page_access_token, ig_user_id, oauth_access_token, oauth_refresh_token, oauth_expires_at, connected_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)`
  )
    .bind(
      connId,
      user.id,
      platform,
      formattedHandle,
      displayName,
      accountUrl,
      mode,
      pageId,
      encryptedToken,
      igUserId,
      encryptedToken,
      accessToken ? Math.floor(Date.now() / 1000) + 5184000 : 0,
      now,
      now
    )
    .run();

  const saved = await env.DB.prepare(
    `SELECT platform, handle, display_name, account_url, mode, page_id, page_access_token, ig_user_id, oauth_access_token, connected_at, updated_at
     FROM platform_connections WHERE id = ?`
  )
    .bind(connId)
    .first();

  await invalidateUserCaches(env, user.id);

  return jsonResponse({
    ok: true,
    connection: toPublicConnection(saved),
  });
}

export async function onRequestDelete({ request, env }) {
  if (!env?.DB) return jsonResponse({ ok: true });
  await ensureD1Schema(env);
  const user = await getSessionUser(request, env);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  const url = new URL(request.url);
  const platform = String(url.searchParams.get("platform") || "").toLowerCase();
  if (!ALLOWED_PLATFORMS.has(platform)) {
    return jsonResponse({ error: "Invalid platform." }, 400);
  }

  await env.DB.prepare("DELETE FROM platform_connections WHERE user_id = ? AND platform = ?")
    .bind(user.id, platform)
    .run();

  await invalidateUserCaches(env, user.id);

  await logSecurityEvent(env, {
    request,
    eventType: "oauth_disconnect",
    userId: user.id,
    ip: getClientIp(request, env),
    route: "/api/oauth/connections",
    outcome: "success",
    meta: { platform },
  });

  return jsonResponse({ ok: true });
}
