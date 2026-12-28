import { ensureD1Schema } from "../lib/db.js";
import { getSessionUser } from "../lib/auth.js";
import { checkAiEntitlement } from "../lib/entitlements.js";
import { checkRateLimit, jsonResponse, parseJsonBody, rateLimitHeaders } from "../lib/http.js";
import { getValidAccessToken, translatePlatformError } from "../lib/oauthTokens.js";

const VALID_PRIVACY = new Set(["public", "unlisted", "private"]);

async function cleanupR2Keys(env, userId, keys = []) {
  if (!env?.MEDIA_BUCKET || !userId) return;
  const prefix = `uploads/${userId}/`;
  const validKeys = keys.filter((k) => typeof k === "string" && k.startsWith(prefix));
  if (validKeys.length === 0) return;
  await Promise.allSettled(validKeys.map((k) => env.MEDIA_BUCKET.delete(k)));
}

async function applyYouTubeThumbnail(token, videoId, ytThumbFile) {
  if (!ytThumbFile || typeof ytThumbFile === "string" || !videoId) return "";
  try {
    const thumbBytes = await ytThumbFile.arrayBuffer();
    if (thumbBytes.byteLength === 0 || thumbBytes.byteLength > 2 * 1024 * 1024) return "";
    const thumbRes = await fetch(
      `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}`,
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
      return " (Custom thumbnail skipped — verify your YouTube channel to enable custom thumbnails.)";
    }
    if (!thumbRes.ok) {
      return " (Video uploaded, but custom thumbnail could not be applied.)";
    }
    return " Custom thumbnail applied.";
  } catch {
    return " (Video uploaded, but custom thumbnail could not be applied.)";
  }
}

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
  const thumbNote = await applyYouTubeThumbnail(token, data.id, ytThumbFile);

  return {
    ok: true,
    id: data.id || "",
    url: data.id ? `https://youtube.com/shorts/${data.id}` : "https://studio.youtube.com",
    message: `Uploaded to YouTube!${thumbNote}`,
  };
}

const MIN_SCHEDULE_LEAD_MS = 10 * 60 * 1000;
const MAX_SCHEDULE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

function validateScheduleWindow(rawIso) {
  const str = String(rawIso || "").trim();
  if (!str) return { ok: false, empty: true, error: "" };
  const ms = Date.parse(str);
  if (!Number.isFinite(ms)) {
    return { ok: false, error: "Invalid schedule date/time format." };
  }
  const now = Date.now();
  if (ms < now + MIN_SCHEDULE_LEAD_MS) {
    return {
      ok: false,
      error: "Scheduled time must be at least 10 minutes in the future.",
    };
  }
  if (ms > now + MAX_SCHEDULE_WINDOW_MS) {
    return {
      ok: false,
      error: "Scheduled time must be within the next 30 days.",
    };
  }
  return {
    ok: true,
    iso: new Date(ms).toISOString(),
    unixSec: Math.floor(ms / 1000),
  };
}

async function publishToFacebook(
  env,
  conn,
  { file, mediaUrl, title, caption, scheduledUnixSec = 0 }
) {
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
  const isScheduled = Number.isFinite(scheduledUnixSec) && scheduledUnixSec > 0;

  let res;
  if (mediaUrl) {
    res = await fetch(
      `https://graph-video.facebook.com/v21.0/${encodeURIComponent(pageId)}/videos`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          access_token: token,
          file_url: mediaUrl,
          title: title.slice(0, 100),
          description: caption.slice(0, 2200),
          ...(isScheduled
            ? { published: false, scheduled_publish_time: scheduledUnixSec }
            : {}),
        }),
      }
    );
  } else {
    const fd = new FormData();
    fd.append("access_token", token);
    fd.append("title", title.slice(0, 100));
    fd.append("description", caption.slice(0, 2200));
    if (isScheduled) {
      fd.append("published", "false");
      fd.append("scheduled_publish_time", String(scheduledUnixSec));
    }
    fd.append("source", file, file.name || "reel.mp4");

    res = await fetch(
      `https://graph-video.facebook.com/v21.0/${encodeURIComponent(pageId)}/videos`,
      { method: "POST", body: fd }
    );
  }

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
    message: isScheduled ? "Scheduled natively on your Facebook Page!" : "Published to Facebook Page!",
  };
}

async function publishToInstagram(
  env,
  conn,
  { file, bytes, mediaUrl, coverUrl, caption, shareToFeed = true }
) {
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

  if (!mediaUrl) {
    const isMp4OrMov =
      (file?.type && (file.type.includes("mp4") || file.type.includes("quicktime"))) ||
      /\.(mp4|mov)$/i.test(file?.name || "");
    if (!isMp4OrMov) {
      return {
        ok: false,
        error: "Instagram Reels Graph API requires MP4 or MOV. Export as MP4 and retry.",
      };
    }
  }

  // Step 1: Create Reels container (signed R2 video_url OR direct resumable rupload fallback)
  const containerPayload = {
    media_type: "REELS",
    caption: caption.slice(0, 2200),
    share_to_feed: Boolean(shareToFeed),
    access_token: token,
  };
  if (mediaUrl) {
    containerPayload.video_url = mediaUrl;
    if (coverUrl) {
      containerPayload.cover_url = coverUrl;
    }
  } else {
    containerPayload.upload_type = "resumable";
  }

  const initRes = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(containerPayload),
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

  // Step 2: Only upload binary bytes via rupload when NOT using signed R2 video_url
  if (!mediaUrl) {
    const uploadUri =
      initData.uri || `https://rupload.facebook.com/ig-api-upload/v21.0/${containerId}`;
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
    const mediaKey = String(url.searchParams.get("mediaKey") || "").trim();
    const coverKey = String(url.searchParams.get("coverKey") || "").trim();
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
      await cleanupR2Keys(env, user.id, [mediaKey, coverKey]);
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
      await cleanupR2Keys(env, user.id, [mediaKey, coverKey]);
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

    await cleanupR2Keys(env, user.id, [mediaKey, coverKey]);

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

  const url = new URL(request.url);
  const action = String(url.searchParams.get("action") || "").toLowerCase();

  // Direct browser-to-YouTube resumable upload initialization (bypasses Cloudflare 100 MB limit)
  if (action === "yt_init") {
    const body = await parseJsonBody(request, 64 * 1024);
    if (!body) return jsonResponse({ error: "Invalid JSON metadata." }, 400);

    const ent = await checkAiEntitlement(request, env, { feature: "publish", requireAuth: true });
    if (!ent.ok) return ent.response;

    const conn = await env.DB.prepare(
      `SELECT id, platform, oauth_access_token, oauth_refresh_token, oauth_expires_at
       FROM platform_connections WHERE user_id = ? AND platform = 'youtube'`
    )
      .bind(user.id)
      .first();

    const tokenRes = await getValidAccessToken(env, conn);
    if (!tokenRes.ok) {
      return jsonResponse(
        {
          ok: false,
          code: tokenRes.code || "reconnect_required",
          needsOAuth: true,
          error: tokenRes.error,
        },
        tokenRes.status || 401
      );
    }

    const title = String(body.title || "New Video").trim().slice(0, 100) || "New Video";
    const description = String(body.description || "").trim().slice(0, 4900);
    const rawScheduledFor = String(body.scheduledFor || "").trim();
    let scheduledIso = "";
    if (rawScheduledFor) {
      const win = validateScheduleWindow(rawScheduledFor);
      if (!win.ok) {
        return jsonResponse({ ok: false, error: win.error }, 400);
      }
      scheduledIso = win.iso;
    }
    const privacyStatus = scheduledIso
      ? "private"
      : VALID_PRIVACY.has(String(body.privacyStatus || "").toLowerCase())
        ? String(body.privacyStatus).toLowerCase()
        : "private";
    const categoryId = String(body.categoryId || "22").trim() || "22";
    const madeForKids = Boolean(body.madeForKids);
    const tags = Array.isArray(body.tags)
      ? body.tags.map((t) => String(t || "").trim()).filter(Boolean).slice(0, 20)
      : undefined;
    const fileSize = Number(body.fileSize || 0);
    const mimeType = String(body.mimeType || "video/mp4").trim() || "video/mp4";
    const clientOrigin = request.headers.get("Origin") || url.origin;

    const initHeaders = {
      Authorization: `Bearer ${tokenRes.token}`,
      "Content-Type": "application/json; charset=utf-8",
      "X-Upload-Content-Type": mimeType,
      Origin: clientOrigin,
    };
    if (fileSize > 0) {
      initHeaders["X-Upload-Content-Length"] = String(fileSize);
    }

    const initRes = await fetch(
      "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
      {
        method: "POST",
        headers: initHeaders,
        body: JSON.stringify({
          snippet: {
            title,
            description,
            categoryId,
            ...(tags && tags.length > 0 ? { tags } : {}),
          },
          status: {
            privacyStatus,
            selfDeclaredMadeForKids: madeForKids,
            ...(scheduledIso ? { publishAt: scheduledIso } : {}),
          },
        }),
      }
    );

    if (!initRes.ok) {
      const rawErr = await initRes.json().catch(async () => await initRes.text().catch(() => ""));
      const translated = translatePlatformError("youtube", initRes.status, rawErr);
      return jsonResponse(
        {
          ok: false,
          code: translated.code,
          needsOAuth: translated.code === "reconnect_required" || translated.code === "missing_scope",
          error: translated.message,
        },
        translated.status
      );
    }

    const uploadUrl = initRes.headers.get("Location");
    if (!uploadUrl) {
      return jsonResponse({ ok: false, error: "YouTube did not return a resumable upload URL." }, 502);
    }

    return jsonResponse({ ok: true, uploadUrl });
  }

  // Finalize direct YouTube upload: attach optional custom thumbnail + log in D1
  if (action === "yt_finalize") {
    let formData;
    try {
      formData = await request.formData();
    } catch {
      return jsonResponse({ error: "Expected multipart/form-data payload." }, 400);
    }

    const videoId = String(formData.get("videoId") || "").trim();
    const title = String(formData.get("title") || "New Video").trim() || "New Video";
    const caption = String(formData.get("caption") || "").trim();
    const ytThumbFile = formData.get("ytThumbFile");
    const rawScheduledFor = String(formData.get("scheduledFor") || "").trim();
    const timezone = String(formData.get("timezone") || "UTC").trim().slice(0, 64) || "UTC";
    const categoryId = String(formData.get("categoryId") || "22").trim().slice(0, 12) || "22";
    const madeForKids = String(formData.get("madeForKids") || "false") === "true";
    const videoName = String(formData.get("videoName") || "").trim().slice(0, 160);
    const thumbnailName =
      String(formData.get("thumbnailName") || (ytThumbFile && typeof ytThumbFile !== "string" ? ytThumbFile.name : "") || "")
        .trim()
        .slice(0, 160);
    let parsedTags = [];
    const rawTags = String(formData.get("tags") || "").trim();
    if (rawTags) {
      try {
        const arr = JSON.parse(rawTags);
        if (Array.isArray(arr)) parsedTags = arr.map((t) => String(t).trim()).filter(Boolean).slice(0, 20);
      } catch {
        parsedTags = rawTags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 20);
      }
    }

    if (!videoId) {
      return jsonResponse({ error: "Missing YouTube videoId." }, 400);
    }

    let thumbNote = "";
    if (ytThumbFile && typeof ytThumbFile !== "string") {
      const conn = await env.DB.prepare(
        `SELECT id, platform, oauth_access_token, oauth_refresh_token, oauth_expires_at
         FROM platform_connections WHERE user_id = ? AND platform = 'youtube'`
      )
        .bind(user.id)
        .first();
      const tokenRes = await getValidAccessToken(env, conn);
      if (tokenRes.ok) {
        thumbNote = await applyYouTubeThumbnail(tokenRes.token, videoId, ytThumbFile);
      }
    }

    const schedWin = rawScheduledFor ? validateScheduleWindow(rawScheduledFor) : { ok: false };
    const isScheduled = schedWin.ok;
    const ytOutcome = {
      ok: true,
      id: videoId,
      url: isScheduled
        ? `https://studio.youtube.com/video/${videoId}/edit`
        : `https://youtube.com/shorts/${videoId}`,
      message: isScheduled
        ? `Scheduled on YouTube!${thumbNote}`
        : `Uploaded to YouTube!${thumbNote}`,
    };

    const now = new Date().toISOString();
    const logId = `pub_${crypto.randomUUID()}`;
    await env.DB.prepare(
      "INSERT INTO publish_logs (id, user_id, title, caption, results_json, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    )
      .bind(logId, user.id, title, caption, JSON.stringify({ youtube: ytOutcome }), now)
      .run();

    let scheduledItem = null;
    if (isScheduled) {
      const schedId = `sch_${crypto.randomUUID()}`;
      const optionsJson = JSON.stringify({ categoryId, madeForKids });
      await env.DB.prepare(
        `INSERT INTO scheduled_posts
          (id, user_id, platform, title, description, tags_json, thumbnail_name, video_name, scheduled_for, timezone, status, remote_post_id, remote_url, options_json, error_message, created_at, updated_at)
         VALUES (?, ?, 'youtube', ?, ?, ?, ?, ?, ?, ?, 'scheduled_native', ?, ?, ?, '', ?, ?)`
      )
        .bind(
          schedId,
          user.id,
          title.slice(0, 100),
          caption.slice(0, 4900),
          JSON.stringify(parsedTags),
          thumbnailName,
          videoName,
          schedWin.iso,
          timezone,
          videoId,
          ytOutcome.url,
          optionsJson,
          now,
          now
        )
        .run();

      scheduledItem = {
        id: schedId,
        platform: "youtube",
        title: title.slice(0, 100),
        description: caption.slice(0, 4900),
        tags: parsedTags,
        thumbnailName,
        videoName,
        scheduledFor: schedWin.iso,
        timezone,
        status: "scheduled_native",
        remotePostId: videoId,
        remoteUrl: ytOutcome.url,
        options: { categoryId, madeForKids },
        createdAt: now,
        updatedAt: now,
      };
    }

    return jsonResponse({ ok: true, logId, result: ytOutcome, scheduledItem });
  }

  // Standard publish: accepts JSON (when streaming via R2 mediaUrl) OR multipart/form-data (small local fallback)
  const contentType = String(request.headers.get("Content-Type") || "").toLowerCase();
  let file = null;
  let bytes = null;
  let platforms = [];
  let title = "New Short";
  let caption = "";
  let privacy = "private";
  let shareToFeed = true;
  let ytThumbFile = null;
  let mediaUrl = "";
  let coverUrl = "";
  let mediaKey = "";
  let coverKey = "";
  let rawScheduledFor = "";
  let timezone = "UTC";
  let videoName = "";

  if (contentType.includes("application/json")) {
    const body = await parseJsonBody(request, 128 * 1024);
    if (!body) return jsonResponse({ error: "Invalid JSON payload." }, 400);
    platforms = Array.isArray(body.platforms) ? body.platforms : [];
    title = String(body.title || "New Short").trim() || "New Short";
    caption = String(body.caption || "").trim();
    privacy = String(body.privacy || "private").toLowerCase();
    shareToFeed = body.shareToFeed !== false;
    mediaUrl = String(body.mediaUrl || "").trim();
    coverUrl = String(body.coverUrl || "").trim();
    mediaKey = String(body.mediaKey || "").trim();
    coverKey = String(body.coverKey || "").trim();
    rawScheduledFor = String(body.scheduledFor || "").trim();
    timezone = String(body.timezone || "UTC").trim().slice(0, 64) || "UTC";
    videoName = String(body.videoName || "").trim().slice(0, 160);

    if (!mediaUrl) {
      return jsonResponse({ error: "Missing signed mediaUrl for R2 publish." }, 400);
    }
  } else {
    let formData;
    try {
      formData = await request.formData();
    } catch {
      return jsonResponse({ error: "Expected multipart/form-data or JSON upload." }, 400);
    }

    file = formData.get("file");
    if (!file || typeof file === "string") {
      return jsonResponse({ error: "Attach an exported video file before publishing." }, 400);
    }
    if (file.size > 95 * 1024 * 1024) {
      return jsonResponse(
        { error: "Video exceeds 95 MB direct limit. Bind MEDIA_BUCKET (R2) for large Meta uploads." },
        413
      );
    }

    try {
      platforms = JSON.parse(String(formData.get("platforms") || "[]"));
    } catch {
      platforms = [];
    }
    title = String(formData.get("title") || "New Short").trim() || "New Short";
    caption = String(formData.get("caption") || "").trim();
    privacy = String(formData.get("privacy") || "private").toLowerCase();
    shareToFeed = String(formData.get("shareToFeed") ?? "true") !== "false";
    ytThumbFile = formData.get("ytThumbFile");
    rawScheduledFor = String(formData.get("scheduledFor") || "").trim();
    timezone = String(formData.get("timezone") || "UTC").trim().slice(0, 64) || "UTC";
    videoName = String(formData.get("videoName") || file.name || "").trim().slice(0, 160);
    bytes = await file.arrayBuffer();
  }

  let schedWin = null;
  if (rawScheduledFor) {
    const check = validateScheduleWindow(rawScheduledFor);
    if (!check.ok) {
      return jsonResponse({ error: check.error }, 400);
    }
    schedWin = check;
  }

  platforms = platforms.filter((p) => p === "youtube" || p === "instagram" || p === "facebook");
  if (platforms.length === 0) {
    return jsonResponse({ error: "Select at least one platform to publish." }, 400);
  }

  const ent = await checkAiEntitlement(request, env, { feature: "publish", requireAuth: true });
  if (!ent.ok) return ent.response;

  if (
    !ent.policy.betaUnlimited &&
    platforms.length > ent.policy.maxConnectedPlatforms
  ) {
    return jsonResponse(
      {
        error:
          "Free plan publishes to 1 platform at a time. Upgrade to Pro for unlimited Flip-Publish across YouTube, Instagram, and Facebook.",
        code: "upgrade_required",
        feature: "publish",
      },
      402
    );
  }

  const rows = await env.DB.prepare(
    `SELECT id, platform, handle, account_url, mode, page_id, page_access_token, ig_user_id, oauth_access_token, oauth_refresh_token, oauth_expires_at
     FROM platform_connections WHERE user_id = ?`
  )
    .bind(user.id)
    .all();

  const connMap = new Map((rows?.results || []).map((r) => [r.platform, r]));

  const settled = await Promise.allSettled(
    platforms.map(async (plat) => {
      const conn = connMap.get(plat);
      if (plat === "youtube") {
        return [
          plat,
          conn && file && bytes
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
            ? await publishToFacebook(env, conn, {
                file,
                mediaUrl,
                title,
                caption,
                scheduledUnixSec: schedWin ? schedWin.unixSec : 0,
              })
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
              mediaUrl,
              coverUrl,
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

  const resultsMap = new Map();
  let anySuccess = false;
  let anyPending = false;
  let allReconnectRequired = platforms.length > 0;
  for (const item of settled) {
    if (item.status === "fulfilled") {
      const [plat, outcome] = item.value;
      if (plat === "youtube" || plat === "instagram" || plat === "facebook") {
        resultsMap.set(plat, outcome);
      }
      if (outcome.ok) {
        anySuccess = true;
        allReconnectRequired = false;
      } else if (outcome.pending) {
        anyPending = true;
        allReconnectRequired = false;
      } else if (outcome.code !== "reconnect_required") {
        allReconnectRequired = false;
      }
    } else {
      anySuccess = false;
      allReconnectRequired = false;
    }
  }
  const results = Object.fromEntries(resultsMap);

  // Clean up temporary R2 objects immediately unless Instagram container is still asynchronously processing
  if (!anyPending && (mediaKey || coverKey)) {
    await cleanupR2Keys(env, user.id, [mediaKey, coverKey]);
  }

  const now = new Date().toISOString();
  const logId = `pub_${crypto.randomUUID()}`;
  await env.DB.prepare(
    "INSERT INTO publish_logs (id, user_id, title, caption, results_json, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  )
    .bind(logId, user.id, title, caption, JSON.stringify(results), now)
    .run();

  let scheduledItem = null;
  if (schedWin && results.facebook?.ok) {
    const schedId = `sch_${crypto.randomUUID()}`;
    await env.DB.prepare(
      `INSERT INTO scheduled_posts
        (id, user_id, platform, title, description, tags_json, thumbnail_name, video_name, scheduled_for, timezone, status, remote_post_id, remote_url, options_json, error_message, created_at, updated_at)
       VALUES (?, ?, 'facebook', ?, ?, '[]', '', ?, ?, ?, 'scheduled_native', ?, ?, '{}', '', ?, ?)`
    )
      .bind(
        schedId,
        user.id,
        title.slice(0, 100),
        caption.slice(0, 2200),
        videoName,
        schedWin.iso,
        timezone,
        results.facebook.id || "",
        results.facebook.url || "",
        now,
        now
      )
      .run();

    scheduledItem = {
      id: schedId,
      platform: "facebook",
      title: title.slice(0, 100),
      description: caption.slice(0, 2200),
      tags: [],
      thumbnailName: "",
      videoName,
      scheduledFor: schedWin.iso,
      timezone,
      status: "scheduled_native",
      remotePostId: results.facebook.id || "",
      remoteUrl: results.facebook.url || "",
      options: {},
      createdAt: now,
      updatedAt: now,
    };
  }

  return jsonResponse(
    {
      ok: anySuccess,
      code: allReconnectRequired ? "reconnect_required" : undefined,
      logId,
      results,
      scheduledItem,
    },
    allReconnectRequired ? 401 : 200
  );
}
