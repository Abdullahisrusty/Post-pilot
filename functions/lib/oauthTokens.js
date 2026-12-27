import { decryptSecret, encryptSecret } from "./crypto.js";

const REFRESH_BUFFER_SEC = 300; // Refresh Google/YouTube tokens 5 minutes before expiry

/**
 * Translates raw YouTube / Meta API errors into clean, actionable messages
 * and flags revoked/expired tokens with code: "reconnect_required".
 */
export function translatePlatformError(platform, status, rawPayload) {
  const label =
    platform === "youtube"
      ? "YouTube"
      : platform === "instagram"
        ? "Instagram"
        : platform === "facebook"
          ? "Facebook"
          : "Connected account";

  const rawText =
    typeof rawPayload === "string"
      ? rawPayload
      : rawPayload?.error?.message ||
        rawPayload?.error_description ||
        rawPayload?.message ||
        "";
  const lower = String(rawText || "").toLowerCase();
  const metaCode = Number(rawPayload?.error?.code || 0);

  if (
    status === 401 ||
    metaCode === 190 ||
    lower.includes("invalid_grant") ||
    lower.includes("invalid credentials") ||
    lower.includes("error validating access token") ||
    lower.includes("session has expired") ||
    lower.includes("token has been expired")
  ) {
    return {
      status: 401,
      code: "reconnect_required",
      message: `${label} authorization expired or was revoked. Reconnect ${label} in Accounts.`,
    };
  }

  if (lower.includes("youtube data api v3 has not been used") || lower.includes("accessnotconfigured")) {
    return {
      status: 403,
      code: "api_disabled",
      message: "YouTube Data API v3 is disabled on your Google Cloud project. Enable it in Google Cloud Console and retry.",
    };
  }

  if (lower.includes("quotaexceeded") || lower.includes("uploadlimitexceeded")) {
    return {
      status: 429,
      code: "quota_exceeded",
      message: "Daily YouTube API upload quota reached. Try again after the daily quota resets.",
    };
  }

  if (
    status === 403 ||
    metaCode === 10 ||
    metaCode === 200 ||
    lower.includes("insufficient") ||
    lower.includes("permission")
  ) {
    return {
      status: 403,
      code: "missing_scope",
      message: `Missing required ${label} publishing permissions. Reconnect ${label} in Accounts and approve all permissions.`,
    };
  }

  if (lower.includes("instagram_business_account") || lower.includes("professional account")) {
    return {
      status: 400,
      code: "missing_ig_business",
      message: "Instagram publishing requires a Business or Creator account linked to a Facebook Page.",
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 502,
    code: "platform_error",
    message: `${label} request failed. Please try again or reconnect ${label} in Accounts.`,
  };
}

/**
 * Shared OAuth token lifecycle helper used by channel-analytics.js and publish.js.
 * - Decrypts stored secrets from D1
 * - Auto-refreshes Google/YouTube tokens within 5 minutes of expiry and saves encrypted token to D1
 * - Returns structured { ok: false, status: 401, code: "reconnect_required" } on revoked/expired tokens
 */
export async function getValidAccessToken(env, conn) {
  if (!conn) {
    return {
      ok: false,
      status: 401,
      code: "reconnect_required",
      error: "Account is not connected. Connect it in Accounts first.",
    };
  }

  const platform = String(conn.platform || "").toLowerCase();
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = Number(conn.oauth_expires_at || 0);

  if (platform === "youtube") {
    const accessToken = await decryptSecret(env, conn.oauth_access_token);
    const refreshToken = await decryptSecret(env, conn.oauth_refresh_token);

    if (accessToken && (!expiresAt || expiresAt - REFRESH_BUFFER_SEC > nowSec)) {
      return { ok: true, token: accessToken };
    }

    if (!refreshToken) {
      if (accessToken && expiresAt > nowSec) {
        return { ok: true, token: accessToken };
      }
      return {
        ok: false,
        status: 401,
        code: "reconnect_required",
        error: "Your YouTube token expired. Reconnect YouTube in Accounts.",
      };
    }

    if (!env?.GOOGLE_CLIENT_ID || !env?.GOOGLE_CLIENT_SECRET) {
      return accessToken
        ? { ok: true, token: accessToken }
        : {
            ok: false,
            status: 503,
            code: "oauth_not_configured",
            error: "Google OAuth credentials are not configured on the server.",
          };
    }

    try {
      const res = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: String(env.GOOGLE_CLIENT_ID || "").trim(),
          client_secret: String(env.GOOGLE_CLIENT_SECRET || "").trim(),
          refresh_token: refreshToken,
          grant_type: "refresh_token",
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.access_token) {
        return {
          ok: false,
          status: 401,
          code: "reconnect_required",
          error: "Your YouTube authorization expired or was revoked. Reconnect YouTube in Accounts.",
        };
      }

      const nextExp = nowSec + (Number(data.expires_in) || 3600);
      const encAccess = await encryptSecret(env, data.access_token);
      if (env?.DB && conn.id) {
        await env.DB.prepare(
          "UPDATE platform_connections SET oauth_access_token = ?, oauth_expires_at = ?, updated_at = ? WHERE id = ?"
        )
          .bind(encAccess, nextExp, new Date().toISOString(), conn.id)
          .run();
      }
      return { ok: true, token: data.access_token, refreshed: true };
    } catch {
      return {
        ok: false,
        status: 401,
        code: "reconnect_required",
        error: "Could not refresh your YouTube session. Reconnect YouTube in Accounts.",
      };
    }
  }

  // Meta (Facebook / Instagram): prefer encrypted page access token, fallback to user access token
  const pageToken = await decryptSecret(env, conn.page_access_token);
  const userToken = await decryptSecret(env, conn.oauth_access_token);
  const token = pageToken || userToken;

  if (!token) {
    return {
      ok: false,
      status: 401,
      code: "reconnect_required",
      error: `Connect ${platform === "instagram" ? "Instagram" : "Facebook"} via OAuth in Accounts first.`,
    };
  }

  if (!pageToken && expiresAt > 0 && expiresAt <= nowSec) {
    return {
      ok: false,
      status: 401,
      code: "reconnect_required",
      error: `Your ${platform === "instagram" ? "Instagram" : "Facebook"} token expired. Reconnect it in Accounts.`,
    };
  }

  return { ok: true, token };
}
