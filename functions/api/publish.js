import { ensureD1Schema } from "../lib/db.js";
import { getSessionUser } from "../lib/auth.js";
import { decryptSecret, encryptSecret } from "../lib/crypto.js";
import { checkRateLimit, jsonResponse } from "../lib/http.js";

const VALID_PRIVACY = new Set(["public", "unlisted", "private"]);

async function refreshYouTubeTokenIfNeeded(env, conn) {
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    conn.oauth_expires_at &&
    conn.oauth_expires_at - 60 > nowSec &&
    conn.oauth_access_token
  ) {
    return conn.oauth_access_token;
  }
  if (!conn.oauth_refresh_token || !env?.GOOGLE_CLIENT_ID || !env?.GOOGLE_CLIENT_SECRET) {
    return conn.oauth_access_token || "";
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: String(env.GOOGLE_CLIENT_ID || "").trim(),
      client_secret: String(env.GOOGLE_CLIENT_SECRET || "").trim(),
      refresh_token: conn.oauth_refresh_token,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) return conn.oauth_access_token || "";
  const data = await res.json();
  if (!data.access_token) return conn.oauth_access_token || "";

  const newExp = nowSec + (Number(data.expires_in) || 3600);
  const encToken = await encryptSecret(env, data.access_token);
  await env.DB.prepare(
    "UPDATE platform_connections SET oauth_access_token = ?, oauth_expires_at = ?, updated_at = ? WHERE id = ?"
  )
    .bind(encToken, newExp, new Date().toISOString(), conn.id)
    .run();
  return data.access_token;
}

async function publishToYouTube(env, conn, { file, bytes, title, caption, privacy }) {
  const token = await refreshYouTubeTokenIfNeeded(env, conn);
  if (!token) {
    return {
      ok: false,
      needsOAuth: true,
      error: "Connect YouTube OAuth (or paste a YouTube API token) in Accounts first.",
    };
  }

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
    const msg = await initRes.text().catch(() => "");
    return {
      ok: false,
      error: `YouTube upload init failed (${initRes.status}): ${msg.slice(0, 140)}`,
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
    const msg = await putRes.text().catch(() => "");
    return {
      ok: false,
      error: `YouTube video transfer failed (${putRes.status}): ${msg.slice(0, 140)}`,
    };
  }

  const data = await putRes.json().catch(() => ({}));
  return {
    ok: true,
    id: data.id || "",
    url: data.id ? `https://youtube.com/shorts/${data.id}` : "https://studio.youtube.com",
    message: "Uploaded to YouTube!",
  };
}

async function publishToFacebook(conn, { file, title, caption }) {
  const token = conn?.page_access_token || conn?.oauth_access_token;
  const pageId = conn?.page_id;
  if (!token || !pageId) {
    return {
      ok: false,
      needsOAuth: true,
      error: "Connect a Facebook Page via OAuth (or enter Page ID + Token) in Accounts first.",
    };
  }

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
    return {
      ok: false,
      error: data.error?.message || `Facebook upload failed (${res.status}).`,
    };
  }

  return {
    ok: true,
    id: data.id || "",
    url: data.id ? `https://www.facebook.com/${pageId}/videos/${data.id}` : `https://www.facebook.com/${pageId}`,
    message: "Published to Facebook Page!",
  };
}

async function publishToInstagram(conn, { file, bytes, caption }) {
  const token = conn?.page_access_token || conn?.oauth_access_token;
  const igUserId = conn?.ig_user_id;
  if (!token || !igUserId) {
    return {
      ok: false,
      needsOAuth: true,
      error:
        "Connect an Instagram Business/Creator account via OAuth (or enter IG User ID + Token) in Accounts first.",
    };
  }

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
        share_to_feed: true,
        access_token: token,
      }),
    }
  );
  const initData = await initRes.json().catch(() => ({}));
  if (!initRes.ok || initData.error || !initData.id) {
    return {
      ok: false,
      error: initData.error?.message || `Instagram container init failed (${initRes.status}).`,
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

  // Step 3: Poll container readiness briefly, then publish
  for (let i = 0; i < 8; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const stRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(containerId)}?fields=status_code&access_token=${encodeURIComponent(token)}`
    );
    const st = await stRes.json().catch(() => ({}));
    if (st.status_code === "FINISHED") break;
    if (st.status_code === "ERROR") {
      return { ok: false, error: "Instagram rejected video encoding format." };
    }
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
    return {
      ok: false,
      error:
        pubData.error?.message ||
        "Instagram media uploaded and is still processing; check your Reels drafts shortly.",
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
    return jsonResponse({ error: "Hourly publish limit reached." }, 429);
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

  const rows = await env.DB.prepare(
    `SELECT id, platform, handle, account_url, mode, page_id, page_access_token, ig_user_id, oauth_access_token, oauth_refresh_token, oauth_expires_at
     FROM platform_connections WHERE user_id = ?`
  )
    .bind(user.id)
    .all();

  const decryptedRows = await Promise.all(
    (rows?.results || []).map(async (r) => ({
      ...r,
      page_access_token: await decryptSecret(env, r.page_access_token),
      oauth_access_token: await decryptSecret(env, r.oauth_access_token),
      oauth_refresh_token: await decryptSecret(env, r.oauth_refresh_token),
    }))
  );
  const connMap = new Map(decryptedRows.map((r) => [r.platform, r]));
  const bytes = await file.arrayBuffer();

  const settled = await Promise.allSettled(
    platforms.map(async (plat) => {
      const conn = connMap.get(plat);
      if (plat === "youtube") {
        return [
          plat,
          conn
            ? await publishToYouTube(env, conn, { file, bytes, title, caption, privacy })
            : {
                ok: false,
                needsOAuth: true,
                error: "YouTube account is not connected yet.",
              },
        ];
      }
      if (plat === "facebook") {
        return [
          plat,
          conn
            ? await publishToFacebook(conn, { file, title, caption })
            : {
                ok: false,
                needsOAuth: true,
                error: "Facebook Page is not connected yet.",
              },
        ];
      }
      return [
        plat,
        conn
          ? await publishToInstagram(conn, { file, bytes, caption: caption || title })
          : {
              ok: false,
              needsOAuth: true,
              error: "Instagram account is not connected yet.",
            },
      ];
    })
  );

  const results = {};
  let anySuccess = false;
  for (const item of settled) {
    if (item.status === "fulfilled") {
      const [plat, outcome] = item.value;
      results[plat] = outcome;
      if (outcome.ok) anySuccess = true;
    } else {
      anySuccess = false;
    }
  }

  const now = new Date().toISOString();
  const logId = `pub_${crypto.randomUUID()}`;
  await env.DB.prepare(
    "INSERT INTO publish_logs (id, user_id, title, caption, results_json, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  )
    .bind(logId, user.id, title, caption, JSON.stringify(results), now)
    .run();

  return jsonResponse({
    ok: anySuccess,
    logId,
    results,
  });
}
