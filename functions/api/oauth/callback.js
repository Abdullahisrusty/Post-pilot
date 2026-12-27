import { ensureD1Schema } from "../../lib/db.js";
import { encryptSecret } from "../../lib/crypto.js";

function redirectHome(origin, paramsObj) {
  const sp = new URLSearchParams(paramsObj);
  return Response.redirect(`${origin}/?${sp.toString()}`, 302);
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const errParam = url.searchParams.get("error");
  const fwdHost = request.headers.get("X-Forwarded-Host");
  const fwdProto = request.headers.get("X-Forwarded-Proto") || url.protocol.replace(":", "");
  const origin = fwdHost ? `${fwdProto}://${fwdHost.split(",")[0].trim()}` : url.origin;

  if (!env?.DB) {
    return redirectHome(origin, { oauth_error: errParam || "database_unbound" });
  }
  await ensureD1Schema(env);

  let stateRow = null;
  if (state) {
    stateRow = await env.DB.prepare(
      "SELECT state, user_id, platform, redirect_origin, expires_at FROM oauth_states WHERE state = ?"
    )
      .bind(state)
      .first();
    await env.DB.prepare("DELETE FROM oauth_states WHERE state = ?").bind(state).run();
  }

  const targetOrigin = stateRow?.redirect_origin || origin;

  if (errParam) {
    return redirectHome(targetOrigin, { oauth_error: errParam });
  }
  if (!code || !state) {
    return redirectHome(targetOrigin, { oauth_error: "missing_code_or_state" });
  }
  if (!stateRow || stateRow.expires_at < Math.floor(Date.now() / 1000)) {
    return redirectHome(targetOrigin, { oauth_error: "expired_oauth_state" });
  }

  const platform = stateRow.platform;
  const userId = stateRow.user_id;
  const callbackUri = `${stateRow.redirect_origin || origin}/api/oauth/callback`;
  const now = new Date().toISOString();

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
      if (!tokenRes.ok) throw new Error("Google token exchange failed");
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
      if (!tokenRes.ok) throw new Error("Meta token exchange failed");
      const td = await tokenRes.json();
      accessToken = td.access_token || "";
      expiresIn = Number(td.expires_in) || 3600;

      // Upgrade short-lived user token to 60-day long-lived token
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
          return redirectHome(stateRow.redirect_origin || origin, {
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
          return redirectHome(stateRow.redirect_origin || origin, {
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

    return redirectHome(stateRow.redirect_origin || origin, { oauth_connected: platform });
  } catch (err) {
    return redirectHome(stateRow.redirect_origin || origin, {
      oauth_error: err?.message || "oauth_exchange_failed",
    });
  }
}
