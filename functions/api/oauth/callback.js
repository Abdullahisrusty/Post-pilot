import { ensureD1Schema } from "../../lib/db.js";
import { createUserSession } from "../../lib/auth.js";
import { encryptSecret, timingSafeEqualStr } from "../../lib/crypto.js";
import { cleanupExpiredRows, getClientIp } from "../../lib/http.js";
import { logSecurityEvent } from "../../lib/logger.js";
import { translatePlatformError } from "../../lib/oauthTokens.js";

function sanitizeRedirectOrigin(candidate, fallbackUrl, env) {
  const allowed = new Set([fallbackUrl.origin]);
  if (env?.CF_PAGES_URL) {
    try {
      allowed.add(new URL(env.CF_PAGES_URL).origin);
    } catch {
      // Ignore malformed CF_PAGES_URL
    }
  }
  if (fallbackUrl.hostname === "localhost" || fallbackUrl.hostname === "127.0.0.1") {
    allowed.add("http://localhost:5173");
    allowed.add("http://127.0.0.1:5173");
    allowed.add("http://localhost:8788");
    allowed.add("http://127.0.0.1:8788");
  }
  if (candidate && allowed.has(candidate)) return candidate;
  return fallbackUrl.origin;
}

function redirectTo(origin, path, paramsObj, extraHeaders = {}) {
  const sp = new URLSearchParams(paramsObj);
  const location = sp.toString() ? `${origin}${path}?${sp.toString()}` : `${origin}${path}`;
  return new Response(null, {
    status: 302,
    headers: {
      Location: location,
      ...extraHeaders,
    },
  });
}

function redirectHome(origin, paramsObj, extraHeaders = {}) {
  return redirectTo(origin, "/", paramsObj, extraHeaders);
}

function redirectStudio(origin, paramsObj, extraHeaders = {}) {
  return redirectTo(origin, "/studio", paramsObj, extraHeaders);
}

function randomNonReusableOAuthHash() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `oauth_google_only$${hex}`;
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const errParam = url.searchParams.get("error");
  const origin = url.origin;

  if (!env?.DB) {
    return redirectHome(origin, { oauth_error: errParam || "database_unbound" });
  }
  await ensureD1Schema(env);
  await cleanupExpiredRows(env);

  let stateRow = null;
  if (state) {
    stateRow = await env.DB.prepare(
      "SELECT state, user_id, platform, redirect_origin, expires_at FROM oauth_states WHERE state = ?"
    )
      .bind(state)
      .first();
    await env.DB.prepare("DELETE FROM oauth_states WHERE state = ?").bind(state).run();
  }

  const targetOrigin = sanitizeRedirectOrigin(stateRow?.redirect_origin, url, env);
  const isGoogleSignIn = stateRow?.platform === "google_auth";

  if (errParam) {
    if (isGoogleSignIn) {
      const reason =
        errParam === "access_denied"
          ? "Google sign-in was cancelled."
          : "Google sign-in could not be completed.";
      return redirectHome(targetOrigin, { auth_error: reason });
    }
    return redirectHome(targetOrigin, { oauth_error: errParam });
  }

  if (!code || !state) {
    return redirectHome(
      targetOrigin,
      isGoogleSignIn
        ? { auth_error: "Missing Google authorization code." }
        : { oauth_error: "missing_code_or_state" }
    );
  }

  const stateMatches = stateRow ? await timingSafeEqualStr(stateRow.state, state) : false;
  if (!stateRow || !stateMatches || stateRow.expires_at < Math.floor(Date.now() / 1000)) {
    return redirectHome(
      targetOrigin,
      isGoogleSignIn
        ? { auth_error: "Sign-in session expired. Please try again." }
        : { oauth_error: "expired_oauth_state" }
    );
  }

  const platform = stateRow.platform;
  const callbackUri = `${stateRow.redirect_origin || origin}/api/oauth/callback`;
  const now = new Date().toISOString();

  // --- REAL "CONTINUE WITH GOOGLE" SIGN-IN FLOW ---
  if (platform === "google_auth") {
    try {
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: String(env.GOOGLE_CLIENT_ID || "").trim(),
          client_secret: String(env.GOOGLE_CLIENT_SECRET || "").trim(),
          redirect_uri: callbackUri,
          grant_type: "authorization_code",
        }),
      });
      if (!tokenRes.ok) {
        return redirectHome(targetOrigin, {
          auth_error: "Google token exchange failed. Please try again.",
        });
      }
      const td = await tokenRes.json().catch(() => ({}));
      if (!td?.access_token) {
        return redirectHome(targetOrigin, {
          auth_error: "Google did not return an access token.",
        });
      }

      const infoRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${td.access_token}` },
      });
      if (!infoRes.ok) {
        return redirectHome(targetOrigin, {
          auth_error: "Could not read your Google profile.",
        });
      }
      const profile = await infoRes.json().catch(() => ({}));
      const email = String(profile?.email || "").trim().toLowerCase();
      const verified = profile?.email_verified === true || profile?.email_verified === "true";

      if (!email || !verified) {
        return redirectHome(targetOrigin, {
          auth_error: "A verified Google email address is required to sign in.",
        });
      }

      let userRow = await env.DB.prepare("SELECT id, email, name FROM users WHERE email = ?")
        .bind(email)
        .first();

      let userId = userRow?.id;
      if (!userId) {
        userId = `usr_${crypto.randomUUID()}`;
        const displayName = String(profile?.name || email.split("@")[0] || "Creator")
          .trim()
          .slice(0, 60);
        await env.DB.batch([
          env.DB.prepare(
            "INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)"
          ).bind(userId, email, displayName, randomNonReusableOAuthHash(), now),
          env.DB.prepare(
            `INSERT OR IGNORE INTO workspace_state
             (user_id, settings_json, ig_profile_json, connected_platforms_json, updated_at)
             VALUES (?, '{}', NULL, '[]', ?)`
          ).bind(userId, now),
        ]);
      }

      await logSecurityEvent(env, {
        request,
        eventType: "login_success",
        userId,
        ip: getClientIp(request, env),
        route: "/api/oauth/callback",
        outcome: "success",
        meta: { method: "google_oauth" },
      });

      const cookie = await createUserSession(env, userId, request);
      return redirectStudio(targetOrigin, { oauth_success: "google" }, { "Set-Cookie": cookie });
    } catch {
      return redirectHome(targetOrigin, {
        auth_error: "Google sign-in failed. Please try again.",
      });
    }
  }

  // --- EXISTING SOCIAL PLATFORM CONNECTION FLOWS (YouTube, Instagram, Facebook) ---
  const userId = stateRow.user_id;

  try {
    let accessToken = "";
    let refreshToken = "";
    let expiresIn = 3600;
    let handle = "";
    let displayName = "";
    let accountUrl = "";
    let pageId = "";
    let pageAccessToken = "";
    let igUserId = "";

    if (platform === "youtube") {
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: String(env.GOOGLE_CLIENT_ID || "").trim(),
          client_secret: String(env.GOOGLE_CLIENT_SECRET || "").trim(),
          redirect_uri: callbackUri,
          grant_type: "authorization_code",
        }),
      });
      if (!tokenRes.ok) {
        const errPayload = await tokenRes.json().catch(() => ({}));
        const translated = translatePlatformError("youtube", tokenRes.status, errPayload);
        return redirectHome(targetOrigin, { oauth_error: translated.message });
      }
      const td = await tokenRes.json();
      accessToken = td.access_token || "";
      refreshToken = td.refresh_token || "";
      expiresIn = Number(td.expires_in) || 3600;

      const chRes = await fetch(
        "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (chRes.ok) {
        const chData = await chRes.json();
        const ch = chData.items?.[0];
        if (ch) {
          pageId = ch.id || "";
          displayName = ch.snippet?.title || "YouTube Channel";
          handle = ch.snippet?.customUrl || `@${displayName.replace(/\s+/g, "").toLowerCase()}`;
          accountUrl = `https://www.youtube.com/channel/${ch.id}`;
        }
      }
    } else {
      const tokenUrl = new URL("https://graph.facebook.com/v21.0/oauth/access_token");
      tokenUrl.searchParams.set("client_id", String(env.META_APP_ID || "").trim());
      tokenUrl.searchParams.set("client_secret", String(env.META_APP_SECRET || "").trim());
      tokenUrl.searchParams.set("redirect_uri", callbackUri);
      tokenUrl.searchParams.set("code", code);

      const tokenRes = await fetch(tokenUrl.toString());
      if (!tokenRes.ok) {
        const errPayload = await tokenRes.json().catch(() => ({}));
        const translated = translatePlatformError(platform, tokenRes.status, errPayload);
        return redirectHome(targetOrigin, { oauth_error: translated.message });
      }
      const td = await tokenRes.json();
      accessToken = td.access_token || "";
      expiresIn = Number(td.expires_in) || 3600;

      // Upgrade short-lived user token to 60-day long-lived token before fetching Page tokens
      const llUrl = new URL("https://graph.facebook.com/v21.0/oauth/access_token");
      llUrl.searchParams.set("grant_type", "fb_exchange_token");
      llUrl.searchParams.set("client_id", String(env.META_APP_ID || "").trim());
      llUrl.searchParams.set("client_secret", String(env.META_APP_SECRET || "").trim());
      llUrl.searchParams.set("fb_exchange_token", accessToken);
      const llRes = await fetch(llUrl.toString());
      if (llRes.ok) {
        const lld = await llRes.json();
        if (lld.access_token) {
          accessToken = lld.access_token;
          expiresIn = Number(lld.expires_in) || 5184000;
        }
      }

      // Fetch managed Facebook Pages + linked Instagram Business/Creator accounts
      const pagesRes = await fetch(
        `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&access_token=${encodeURIComponent(accessToken)}`
      );
      const pagesData = pagesRes.ok ? await pagesRes.json() : { data: [] };
      const pages = Array.isArray(pagesData.data) ? pagesData.data : [];

      if (platform === "instagram") {
        const igPage = pages.find((p) => p.instagram_business_account?.id);
        if (!igPage) {
          return redirectHome(targetOrigin, {
            oauth_error:
              "No Instagram Business or Creator account linked to a Facebook Page was found.",
          });
        }
        const ig = igPage.instagram_business_account;
        igUserId = ig.id;
        pageId = igPage.id;
        pageAccessToken = igPage.access_token || accessToken;
        displayName = ig.username || igPage.name || "Instagram";
        handle = `@${displayName.replace(/^@/, "")}`;
        accountUrl = `https://instagram.com/${displayName.replace(/^@/, "")}`;
      } else {
        const fbPage = pages[0];
        if (!fbPage) {
          return redirectHome(targetOrigin, {
            oauth_error:
              "No Facebook Page found. Meta requires a Facebook Page to upload Reels/videos.",
          });
        }
        pageId = fbPage.id;
        pageAccessToken = fbPage.access_token || accessToken;
        displayName = fbPage.name || "Facebook Page";
        handle = `@${displayName.replace(/\s+/g, "").toLowerCase()}`;
        accountUrl = `https://www.facebook.com/${fbPage.id}`;
      }
    }

    const [encPageToken, encAccessToken, encRefreshToken] = await Promise.all([
      encryptSecret(env, pageAccessToken),
      encryptSecret(env, accessToken),
      encryptSecret(env, refreshToken),
    ]);

    const connId = `${userId}:${platform}`;
    await env.DB.prepare(
      `INSERT OR REPLACE INTO platform_connections
       (id, user_id, platform, handle, display_name, account_url, mode, page_id, page_access_token, ig_user_id, oauth_access_token, oauth_refresh_token, oauth_expires_at, connected_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'oauth', ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        connId,
        userId,
        platform,
        handle,
        displayName,
        accountUrl,
        pageId,
        encPageToken,
        igUserId,
        encAccessToken,
        encRefreshToken,
        Math.floor(Date.now() / 1000) + expiresIn,
        now,
        now
      )
      .run();

    const ws = await env.DB.prepare(
      "SELECT connected_platforms_json FROM workspace_state WHERE user_id = ?"
    )
      .bind(userId)
      .first();
    let list = [];
    try {
      list = ws?.connected_platforms_json ? JSON.parse(ws.connected_platforms_json) : [];
    } catch {
      list = [];
    }
    if (!list.includes(platform)) {
      list.push(platform);
      await env.DB.prepare(
        "UPDATE workspace_state SET connected_platforms_json = ?, updated_at = ? WHERE user_id = ?"
      )
        .bind(JSON.stringify(list), now, userId)
        .run();
    }

    await logSecurityEvent(env, {
      request,
      eventType: "oauth_connect",
      userId,
      ip: getClientIp(request, env),
      route: "/api/oauth/callback",
      outcome: "success",
      meta: { platform },
    });

    return redirectStudio(targetOrigin, { oauth_connected: platform });
  } catch {
    return redirectStudio(targetOrigin, {
      oauth_error: "Could not complete account authorization. Please try again.",
    });
  }
}
