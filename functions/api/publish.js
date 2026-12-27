import { ensureD1Schema } from "../lib/db.js";
import { getSessionUser } from "../lib/auth.js";
import { checkRateLimit, jsonResponse, rateLimitHeaders } from "../lib/http.js";
import { getValidAccessToken, translatePlatformError } from "../lib/oauthTokens.js";

const VALID_PRIVACY = new Set(["public", "unlisted", "private"]);

async function publishToYouTube(env, conn, { file, bytes, title, caption, privacy, ytThumbFile }) {
  const tokenRes = await getValidAccessToken(env, conn);
  if (!tokenRes.ok) {
    return {
      ok: false,
      status: tokenRes.status || 401,
      code: tokenRes.code || "reconnect_required",
      needsOAuth: true,
      error: tokenRes.error,
    };
  }
  const token = tokenRes.token;

  const mimeType = file.type || "video/mp4";
  const initRes = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=utf-8",
        "X-Upload-Content-Length": String(bytes.byteLength),
        "X-Upload-Content-Type": mimeType,
      },
      body: JSON.stringify({
        snippet: {
          title: title.slice(0, 100),
          description: caption.slice(0, 4900),
          categoryId: "22",
        },
        status: {
          privacyStatus: VALID_PRIVACY.has(privacy) ? privacy : "private",
          selfDeclaredMadeForKids: false,
        },
      }),
    }
  );

  if (!initRes.ok) {
    const rawErr = await initRes.json().catch(async () => await initRes.text().catch(() => ""));
    const translated = translatePlatformError("youtube", initRes.status, rawErr);
    return {
      ok: false,
      status: translated.status,
      code: translated.code,
      needsOAuth: translated.code === "reconnect_required" || translated.code === "missing_scope",
      error: translated.message,
    };
  }

  const uploadUrl = initRes.headers.get("Location");
  if (!uploadUrl) {
    return { ok: false, error: "YouTube did not return an upload URL." };
  }

  const putRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": mimeType,
      "Content-Length": String(bytes.byteLength),
    },
    body: bytes,
  });

  if (!putRes.ok) {
    const rawErr = await putRes.json().catch(async () => await putRes.text().catch(() => ""));
    const translated = translatePlatformError("youtube", putRes.status, rawErr);
    return {
      ok: false,
      status: translated.status,
      code: translated.code,
      error: translated.message,
    };
  }

  const data = await putRes.json().catch(() => ({}));
  let thumbNote = "";
  if (ytThumbFile && typeof ytThumbFile !== "string" && data.id) {
    try {
      const thumbBytes = await ytThumbFile.arrayBuffer();
      if (thumbBytes.byteLength > 0 && thumbBytes.byteLength <= 2 * 1024 * 1024) {
        const thumbRes = await fetch(
          `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(data.id)}`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": ytThumbFile.type || "image/jpeg",
            },
            body: thumbBytes,
          }
        );
        if (thumbRes.status === 403) {
          thumbNote = " (Custom thumbnail skipped — verify your YouTube channel to enable custom thumbnails.)";
        } else if (!thumbRes.ok) {
          thumbNote = " (Video uploaded, but custom thumbnail could not be applied.)";
        } else {
          thumbNote = " Custom thumbnail applied.";
        }
      }
    } catch {
      thumbNote = " (Video uploaded, but custom thumbnail could not be applied.)";
    }
  }

  return {
    ok: true,
    id: data.id || "",
    url: data.id ? `https://youtube.com/shorts/${data.id}` : "https://studio.youtube.com",
    message: `Uploaded to YouTube!${thumbNote}`,
  };
}

async function publishToFacebook(env, conn, { file, title, caption }) {
  const tokenRes = await getValidAccessToken(env, conn);
  const pageId = conn?.page_id;
  if (!tokenRes.ok || !pageId) {
    return {
      ok: false,
      status: 401,
      code: "reconnect_required",
      needsOAuth: true,
      error: !tokenRes.ok
        ? tokenRes.error
        : "Connect a Facebook Page via OAuth (or enter Page ID + Token) in Accounts first.",
    };
  }
  const token = tokenRes.token;

  const fd = new FormData();
  fd.append("access_token", token);
  fd.append("title", title.slice(0, 100));
  fd.append("description", caption.slice(0, 2200));
  fd.append("source", file, file.name || "reel.mp4");

  const res = await fetch(
    `https://graph-video.facebook.com/v21.0/${encodeURIComponent(pageId)}/videos`,
    { method: "POST", body: fd }
  );

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const translated = translatePlatformError("facebook", res.status, data);
    return {
      ok: false,
      status: translated.status,
      code: translated.code,
      needsOAuth: translated.code === "reconnect_required" || translated.code === "missing_scope",
      error: translated.message,
    };
  }

  return {
    ok: true,
    id: data.id || "",
    url: data.id ? `https://www.facebook.com/${pageId}/videos/${data.id}` : `https://www.facebook.com/${pageId}`,
    message: "Published to Facebook Page!",
  };
}

async function publishToInstagram(env, conn, { file, bytes, caption, shareToFeed = true }) {
  const tokenRes = await getValidAccessToken(env, conn);
  const igUserId = conn?.ig_user_id;
  if (!tokenRes.ok || !igUserId) {
    return {
      ok: false,
      status: 401,
      code: "reconnect_required",
      needsOAuth: true,
      error: !tokenRes.ok
        ? tokenRes.error
        : "Connect an Instagram Business/Creator account linked to a Facebook Page in Accounts first.",
    };
  }
  const token = tokenRes.token;

  const isMp4OrMov =
    (file.type && (file.type.includes("mp4") || file.type.includes("quicktime"))) ||
    /\.(mp4|mov)$/i.test(file.name || "");
  if (!isMp4OrMov) {
    return {
      ok: false,
      error: "Instagram Reels Graph API requires MP4 or MOV. Export as MP4 and retry.",
    };
  }

  // Step 1: Create resumable Reels container
  const initRes = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        media_type: "REELS",
        upload_type: "resumable",
        caption: caption.slice(0, 2200),
        share_to_feed: Boolean(shareToFeed),
        access_token: token,
      }),
    }
  );
  const initData = await initRes.json().catch(() => ({}));
  if (!initRes.ok || initData.error || !initData.id) {
    const translated = translatePlatformError("instagram", initRes.status, initData);
    return {
      ok: false,
      status: translated.status,
      code: translated.code,
      needsOAuth: translated.code === "reconnect_required" || translated.code === "missing_scope",
      error: translated.message,
    };
  }

  const containerId = initData.id;
  const uploadUri =
    initData.uri || `https://rupload.facebook.com/ig-api-upload/v21.0/${containerId}`;

  // Step 2: Upload binary bytes via rupload
  const upRes = await fetch(uploadUri, {
    method: "POST",
    headers: {
      Authorization: `OAuth ${token}`,
      offset: "0",
      file_size: String(bytes.byteLength),
      "Content-Type": "application/octet-stream",
    },
    body: bytes,
  });
  const upData = await upRes.json().catch(() => ({}));
  if (!upRes.ok || upData.error) {
    return {
      ok: false,
      error: upData.error?.message || `Instagram media upload failed (${upRes.status}).`,
    };
  }

  // Step 3: Short initial poll (~6 seconds). If still processing, return pending: true for client polling.
  let containerReady = false;
  for (let i = 0; i < 4; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const stRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(containerId)}?fields=status_code&access_token=${encodeURIComponent(token)}`
    );
    const st = await stRes.json().catch(() => ({}));
    if (st.status_code === "FINISHED") {
      containerReady = true;
      break;
    }
    if (st.status_code === "ERROR" || st.status_code === "EXPIRED") {
      return { ok: false, error: "Instagram rejected video encoding format. Export as H.264 MP4 and retry." };
    }
  }

  if (!containerReady) {
    return {
      ok: false,
      pending: true,
      containerId,
      message: "Uploaded to Instagram — finishing processing...",
    };
  }

  const pubRes = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media_publish`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ creation_id: containerId, access_token: token }),
    }
  );
  const pubData = await pubRes.json().catch(() => ({}));
  if (!pubRes.ok || pubData.error || !pubData.id) {
    const translated = translatePlatformError("instagram", pubRes.status, pubData);
    return {
      ok: false,
      status: translated.status,
      code: translated.code,
      needsOAuth: translated.code === "reconnect_required" || translated.code === "missing_scope",
      error: translated.message,
    };
  }

  let permalink = conn.account_url || "https://instagram.com";
  const permRes = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(pubData.id)}?fields=permalink&access_token=${encodeURIComponent(token)}`
  );
  if (permRes.ok) {
    const pData = await permRes.json().catch(() => ({}));
    if (pData.permalink) permalink = pData.permalink;
  }

  return {
    ok: true,
    id: pubData.id,
    url: permalink,
    message: "Published Reel to Instagram!",
  };
}

export async function onRequestGet({ request, env }) {
  if (!env?.DB) return jsonResponse({ logs: [] });
  await ensureD1Schema(env);
  const user = await getSessionUser(request, env);
  const url = new URL(request.url);

  // Two-step Instagram async container status check & auto-publish
  if (url.searchParams.get("action") === "ig_status") {
    if (!user) {
      return jsonResponse({ ok: false, error: "Sign in required.", code: "auth_required" }, 401);
    }
    const containerId = String(url.searchParams.get("containerId") || "").trim();
    if (!containerId || !/^[a-zA-Z0-9_-]{4,80}$/.test(containerId)) {
      return jsonResponse({ ok: false, error: "Invalid containerId." }, 400);
    }

    const conn = await env.DB.prepare(
      `SELECT id, platform, account_url, page_access_token, ig_user_id, oauth_access_token, oauth_expires_at
       FROM platform_connections WHERE user_id = ? AND platform = 'instagram'`
    )
      .bind(user.id)
      .first();

    const tokenRes = await getValidAccessToken(env, conn);
    if (!tokenRes.ok || !conn?.ig_user_id) {
      return jsonResponse(
        {
          ok: false,
          code: "reconnect_required",
          needsOAuth: true,
          error: !tokenRes.ok ? tokenRes.error : "Reconnect Instagram in Accounts.",
        },
        401
      );
    }

    const token = tokenRes.token;
    const stRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(containerId)}?fields=status_code&access_token=${encodeURIComponent(token)}`
    );
    const st = await stRes.json().catch(() => ({}));
    if (!stRes.ok || st.error) {
      const translated = translatePlatformError("instagram", stRes.status, st);
      return jsonResponse(
        {
          ok: false,
          code: translated.code,
          needsOAuth: translated.code === "reconnect_required",
          error: translated.message,
        },
        translated.status
      );
    }

    if (st.status_code === "ERROR" || st.status_code === "EXPIRED") {
      return jsonResponse({
        ok: false,
        status: st.status_code,
        error: "Instagram rejected or expired the Reel during processing. Export as H.264 MP4 and retry.",
      });
    }

    if (st.status_code !== "FINISHED") {
      return jsonResponse({
        ok: false,
        pending: true,
        status: st.status_code || "IN_PROGRESS",
        containerId,
        message: "Uploaded to Instagram — finishing processing...",
      });
    }

    // Container is ready — publish immediately
    const pubRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(conn.ig_user_id)}/media_publish`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creation_id: containerId, access_token: token }),
      }
    );
    const pubData = await pubRes.json().catch(() => ({}));
    if (!pubRes.ok || pubData.error || !pubData.id) {
      const translated = translatePlatformError("instagram", pubRes.status, pubData);
      return jsonResponse(
        {
          ok: false,
          code: translated.code,
          needsOAuth: translated.code === "reconnect_required",
          error: translated.message,
        },
        translated.status
      );
    }

    let permalink = conn.account_url || "https://instagram.com";
    const permRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(pubData.id)}?fields=permalink&access_token=${encodeURIComponent(token)}`
    );
    if (permRes.ok) {
      const pData = await permRes.json().catch(() => ({}));
      if (pData.permalink) permalink = pData.permalink;
    }

    return jsonResponse({
      ok: true,
      status: "FINISHED",
      id: pubData.id,
      url: permalink,
      message: "Published Reel to Instagram!",
    });
  }

  if (!user) return jsonResponse({ logs: [], authenticated: false });

  const rows = await env.DB.prepare(
    "SELECT id, title, caption, results_json, created_at FROM publish_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 15"
  )
    .bind(user.id)
    .all();

  const logs = (rows?.results || []).map((r) => {
    let results = {};
    try {
      results = JSON.parse(r.results_json || "{}");
    } catch {
      results = {};
    }
    return {
      id: r.id,
      title: r.title,
      caption: r.caption,
      results,
      createdAt: r.created_at,
    };
  });

  return jsonResponse({ authenticated: true, logs });
}

export async function onRequestPost({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({ error: "Database binding (DB) not configured." }, 503);
  }
  await ensureD1Schema(env);

  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse(
      { error: "Sign in to publish directly to YouTube, Instagram, and Facebook." },
      401
    );
  }

  const rl = await checkRateLimit(env, `publish:${user.id}`, 15, 3600);
  if (!rl.allowed) {
    return jsonResponse(
      { error: "Hourly publish limit reached. Try again later." },
      429,
      rateLimitHeaders(rl)
    );
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return jsonResponse({ error: "Expected multipart/form-data upload." }, 400);
  }

  const file = formData.get("file");
  if (!file || typeof file === "string") {
    return jsonResponse({ error: "Attach an exported video file before publishing." }, 400);
  }
  if (file.size > 95 * 1024 * 1024) {
    return jsonResponse({ error: "Video exceeds 95 MB Cloudflare Worker upload limit." }, 413);
  }

  let platforms = [];
  try {
    platforms = JSON.parse(String(formData.get("platforms") || "[]"));
  } catch {
    platforms = [];
  }
  platforms = platforms.filter((p) => p === "youtube" || p === "instagram" || p === "facebook");
  if (platforms.length === 0) {
    return jsonResponse({ error: "Select at least one platform to publish." }, 400);
  }

  const title = String(formData.get("title") || "New Short").trim() || "New Short";
  const caption = String(formData.get("caption") || "").trim();
  const privacy = String(formData.get("privacy") || "private").toLowerCase();
  const shareToFeed = String(formData.get("shareToFeed") ?? "true") !== "false";
  const ytThumbFile = formData.get("ytThumbFile");

  const rows = await env.DB.prepare(
    `SELECT id, platform, handle, account_url, mode, page_id, page_access_token, ig_user_id, oauth_access_token, oauth_refresh_token, oauth_expires_at
     FROM platform_connections WHERE user_id = ?`
  )
    .bind(user.id)
    .all();

  const connMap = new Map((rows?.results || []).map((r) => [r.platform, r]));
  const bytes = await file.arrayBuffer();

  const settled = await Promise.allSettled(
    platforms.map(async (plat) => {
      const conn = connMap.get(plat);
      if (plat === "youtube") {
        return [
          plat,
          conn
            ? await publishToYouTube(env, conn, {
                file,
                bytes,
                title,
                caption,
                privacy,
                ytThumbFile,
              })
            : {
                ok: false,
                status: 401,
                code: "reconnect_required",
                needsOAuth: true,
                error: "YouTube account is not connected yet.",
              },
        ];
      }
      if (plat === "facebook") {
        return [
          plat,
          conn
            ? await publishToFacebook(env, conn, { file, title, caption })
            : {
                ok: false,
                status: 401,
                code: "reconnect_required",
                needsOAuth: true,
                error: "Facebook Page is not connected yet.",
              },
        ];
      }
      return [
        plat,
        conn
          ? await publishToInstagram(env, conn, {
              file,
              bytes,
              caption: caption || title,
              shareToFeed,
            })
          : {
              ok: false,
              status: 401,
              code: "reconnect_required",
              needsOAuth: true,
              error: "Instagram account is not connected yet.",
            },
      ];
    })
  );

  const results = {};
  let anySuccess = false;
  let allReconnectRequired = platforms.length > 0;
  for (const item of settled) {
    if (item.status === "fulfilled") {
      const [plat, outcome] = item.value;
      results[plat] = outcome;
      if (outcome.ok) {
        anySuccess = true;
        allReconnectRequired = false;
      } else if (outcome.code !== "reconnect_required") {
        allReconnectRequired = false;
      }
    } else {
      anySuccess = false;
      allReconnectRequired = false;
    }
  }

  const now = new Date().toISOString();
  const logId = `pub_${crypto.randomUUID()}`;
  await env.DB.prepare(
    "INSERT INTO publish_logs (id, user_id, title, caption, results_json, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  )
    .bind(logId, user.id, title, caption, JSON.stringify(results), now)
    .run();

  return jsonResponse(
    {
      ok: anySuccess,
      code: allReconnectRequired ? "reconnect_required" : undefined,
      logId,
      results,
    },
    allReconnectRequired ? 401 : 200
  );
}
