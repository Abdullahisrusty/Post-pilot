import { ensureD1Schema } from "../../lib/db.js";
import { getSessionUser } from "../../lib/auth.js";
import { checkPlatformConnectionQuota } from "../../lib/entitlements.js";
import { checkRateLimit, cleanupExpiredRows, getClientIp, jsonResponse } from "../../lib/http.js";

const GOOGLE_AUTH_SENTINEL_USER = "__google_auth__";

const PLATFORM_OAUTH_CONFIG = {
  google_auth: {
    label: "Google",
    requiredEnvVars: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    scope: "openid email profile",
  },
  youtube: {
    label: "YouTube",
    requiredEnvVars: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    scope:
      "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly",
  },
  instagram: {
    label: "Instagram",
    requiredEnvVars: ["META_APP_ID", "META_APP_SECRET"],
    scope:
      "instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement",
  },
  facebook: {
    label: "Facebook",
    requiredEnvVars: ["META_APP_ID", "META_APP_SECRET"],
    scope: "pages_show_list,pages_read_engagement,pages_manage_posts",
  },
};

function resolvePublicOrigin(request, url) {
  const fwdHost = request.headers.get("X-Forwarded-Host");
  const fwdProto = request.headers.get("X-Forwarded-Proto") || url.protocol.replace(":", "");
  if (fwdHost) {
    return `${fwdProto}://${fwdHost.split(",")[0].trim()}`;
  }
  const originHdr = request.headers.get("Origin");
  if (originHdr && /^https?:\/\//i.test(originHdr)) {
    return originHdr;
  }
  const referer = request.headers.get("Referer");
  if (referer) {
    try {
      return new URL(referer).origin;
    } catch {
      // Ignore malformed Referer header.
    }
  }
  return url.origin;
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const platform = String(url.searchParams.get("platform") || "").toLowerCase();
  const cfg = PLATFORM_OAUTH_CONFIG[platform];

  if (!cfg) {
    return jsonResponse({ error: "Unsupported platform." }, 400);
  }

  const origin = resolvePublicOrigin(request, url);
  const callbackUri = `${origin}/api/oauth/callback`;
  await ensureD1Schema(env);
  await cleanupExpiredRows(env);

  const configured =
    platform === "youtube" || platform === "google_auth"
      ? Boolean(env?.GOOGLE_CLIENT_ID && env?.GOOGLE_CLIENT_SECRET)
      : Boolean(env?.META_APP_ID && env?.META_APP_SECRET);

  // Direct browser redirect flow for "Continue with Google" sign-in (no existing session required)
  if (platform === "google_auth") {
    const rl = await checkRateLimit(env, `google_auth:${getClientIp(request)}`, 30, 60);
    if (!rl.allowed) {
      return Response.redirect(
        `${origin}/?auth_error=${encodeURIComponent("Too many sign-in attempts. Wait a minute.")}`,
        302
      );
    }

    if (!configured || !env?.DB) {
      return Response.redirect(
        `${origin}/?auth_error=${encodeURIComponent("Google sign-in is not configured on this server.")}`,
        302
      );
    }

    const stateBytes = new Uint8Array(24);
    crypto.getRandomValues(stateBytes);
    const state = Array.from(stateBytes, (b) => b.toString(16).padStart(2, "0")).join("");
    const expiresAt = Math.floor(Date.now() / 1000) + 600;

    await env.DB.prepare(
      "INSERT INTO oauth_states (state, user_id, platform, redirect_origin, expires_at) VALUES (?, ?, ?, ?, ?)"
    )
      .bind(state, GOOGLE_AUTH_SENTINEL_USER, "google_auth", origin, expiresAt)
      .run();

    const params = new URLSearchParams({
      client_id: String(env.GOOGLE_CLIENT_ID || "").trim(),
      redirect_uri: callbackUri,
      response_type: "code",
      scope: cfg.scope,
      prompt: "select_account",
      state,
    });

    return Response.redirect(
      `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      302
    );
  }

  // Existing authenticated social channel connection flows (YouTube, Instagram, Facebook)
  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse(
      {
        error: "Sign in to authorize and connect upload accounts.",
        requiresSignIn: true,
        configured,
        callbackUri,
        requiredEnvVars: cfg.requiredEnvVars,
        scope: cfg.scope,
      },
      401
    );
  }

  const connQuota = await checkPlatformConnectionQuota(env, user, platform);
  if (!connQuota.ok) return connQuota.response;

  if (!configured || !env?.DB) {
    return jsonResponse({
      configured: false,
      platform,
      label: cfg.label,
      callbackUri,
      scope: cfg.scope,
      requiredEnvVars: cfg.requiredEnvVars,
      manualAllowed: true,
      message: `Add ${cfg.requiredEnvVars.join(" and ")} to .dev.vars (or Cloudflare Pages secrets) with redirect URI ${callbackUri} to unlock 1-click OAuth uploading, or paste a developer API token below.`,
    });
  }

  const stateBytes = new Uint8Array(24);
  crypto.getRandomValues(stateBytes);
  const state = Array.from(stateBytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const expiresAt = Math.floor(Date.now() / 1000) + 600;

  await env.DB.prepare(
    "INSERT INTO oauth_states (state, user_id, platform, redirect_origin, expires_at) VALUES (?, ?, ?, ?, ?)"
  )
    .bind(state, user.id, platform, origin, expiresAt)
    .run();

  let authUrl = "";
  if (platform === "youtube") {
    const params = new URLSearchParams({
      client_id: String(env.GOOGLE_CLIENT_ID || "").trim(),
      redirect_uri: callbackUri,
      response_type: "code",
      scope: cfg.scope,
      access_type: "offline",
      prompt: "consent",
      state,
    });
    authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  } else {
    const params = new URLSearchParams({
      client_id: String(env.META_APP_ID || "").trim(),
      redirect_uri: callbackUri,
      response_type: "code",
      scope: cfg.scope,
      state,
    });
    authUrl = `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`;
  }

  return jsonResponse({
    configured: true,
    platform,
    callbackUri,
    authUrl,
  });
}
