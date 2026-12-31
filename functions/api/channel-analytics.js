import { ensureD1Schema } from "../lib/db.js";
import { getSessionUser } from "../lib/auth.js";
import {
  cacheGetJson,
  cacheSetJson,
  invalidateUserCaches,
  userCacheKey,
} from "../lib/cache.js";
import { checkAiEntitlement } from "../lib/entitlements.js";
import { callGroqJson } from "../lib/groq.js";
import {
  checkBurstAndRateLimit,
  getClientIp,
  isTrustedOrigin,
  jsonResponse,
  normalizeText,
  parseJsonBody,
  rateLimitHeaders,
} from "../lib/http.js";
import { logSecurityEvent } from "../lib/logger.js";
import { getValidAccessToken, translatePlatformError } from "../lib/oauthTokens.js";

const VALID_PLATFORMS = new Set(["youtube", "instagram", "facebook"]);
const COACHING_SENTINEL_ID = "__channel_coaching__";

const CHANNEL_COACHING_SCHEMA = {
  type: "json_schema",
  json_schema: {
    name: "channel_coaching_result",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["summary", "whatsWorking", "whatsMissing", "topFixes"],
      properties: {
        summary: { type: "string" },
        whatsWorking: { type: "array", items: { type: "string" } },
        whatsMissing: { type: "array", items: { type: "string" } },
        topFixes: { type: "array", items: { type: "string" } },
      },
    },
  },
};

const VIDEO_REVIEW_SCHEMA = {
  type: "json_schema",
  json_schema: {
    name: "video_review_result",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: [
        "verdict",
        "score",
        "comparedToChannelAvg",
        "whatWorked",
        "whatHeldItBack",
        "hookAndTitleFix",
        "nextAction",
      ],
      properties: {
        verdict: { type: "string" },
        score: { type: "number" },
        comparedToChannelAvg: { type: "string" },
        whatWorked: { type: "array", items: { type: "string" } },
        whatHeldItBack: { type: "array", items: { type: "string" } },
        hookAndTitleFix: { type: "array", items: { type: "string" } },
        nextAction: { type: "string" },
      },
    },
  },
};

function sanitizeNoteText(raw, maxLen = 2000) {
  const nfkc = String(raw ?? "").normalize("NFKC");
  let clean = "";
  for (let i = 0; i < nfkc.length; i += 1) {
    const code = nfkc.charCodeAt(i);
    if (code === 10 || code === 9 || (code >= 32 && code !== 127)) {
      clean += nfkc[i];
    }
  }
  return clean.trim().slice(0, maxLen);
}

function safeJsonParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

async function fetchYouTubeStats(env, row) {
  let tokenRes;
  try {
    tokenRes = await getValidAccessToken(env, row);
  } catch (err) {
    return {
      connected: true,
      live: false,
      reconnectRequired: false,
      handle: row?.handle || row?.display_name || "YouTube Channel",
      accountUrl: row?.account_url || "",
      note: err?.message || "Unable to read YouTube credentials.",
      metrics: null,
      recentVideos: [],
    };
  }
  if (!tokenRes.ok) {
    return {
      connected: true,
      live: false,
      reconnectRequired: tokenRes.code === "reconnect_required",
      handle: row.handle || row.display_name || "YouTube Channel",
      accountUrl: row.account_url || "",
      note: tokenRes.error,
      metrics: null,
      recentVideos: [],
    };
  }
  const token = tokenRes.token;

  try {
    const chRes = await fetch(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true",
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!chRes.ok) {
      const errData = await chRes.json().catch(() => ({}));
      const translated = translatePlatformError("youtube", chRes.status, errData);
      return {
        connected: true,
        live: false,
        reconnectRequired: translated.code === "reconnect_required",
        handle: row.handle || row.display_name || "YouTube Channel",
        accountUrl: row.account_url || "",
        note: translated.message,
        metrics: null,
        recentVideos: [],
      };
    }
    const chData = await chRes.json();
    const item = chData?.items?.[0];
    if (!item) {
      return {
        connected: true,
        live: false,
        handle: row.handle || "YouTube",
        accountUrl: row.account_url || "",
        note: "No YouTube channel found on this Google account.",
        metrics: null,
        recentVideos: [],
      };
    }

    const stats = item.statistics || {};
    const snippet = item.snippet || {};

    let recentVideos = [];
    try {
      const searchRes = await fetch(
        "https://www.googleapis.com/youtube/v3/search?part=snippet&forMine=true&type=video&order=date&maxResults=8",
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (searchRes.ok) {
        const sData = await searchRes.json();
        const ids = (sData?.items || []).map((v) => v?.id?.videoId).filter(Boolean);
        if (ids.length > 0) {
          const vidRes = await fetch(
            `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${encodeURIComponent(ids.join(","))}`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (vidRes.ok) {
            const vData = await vidRes.json();
            recentVideos = (vData?.items || []).map((v) => ({
              id: v.id,
              title: v.snippet?.title || "Untitled Video",
              description: String(v.snippet?.description || "").slice(0, 320),
              publishedAt: v.snippet?.publishedAt || "",
              durationIso: v.contentDetails?.duration || "",
              thumbnail: v.snippet?.thumbnails?.medium?.url || "",
              views: Number(v.statistics?.viewCount || 0),
              likes: Number(v.statistics?.likeCount || 0),
              comments: Number(v.statistics?.commentCount || 0),
              url: `https://youtube.com/watch?v=${v.id}`,
            }));
          }
        }
      }
    } catch {
      // Recent videos optional
    }

    return {
      connected: true,
      live: true,
      handle: snippet.customUrl || row.handle || snippet.title || "YouTube Channel",
      displayName: snippet.title || row.display_name || "",
      avatar: snippet.thumbnails?.default?.url || "",
      accountUrl: row.account_url || `https://youtube.com/channel/${item.id}`,
      metrics: {
        subscribers: Number(stats.subscriberCount || 0),
        totalViews: Number(stats.viewCount || 0),
        videoCount: Number(stats.videoCount || 0),
      },
      recentVideos,
    };
  } catch {
    return {
      connected: true,
      live: false,
      handle: row.handle || "YouTube Channel",
      accountUrl: row.account_url || "",
      note: "Could not reach YouTube Data API right now.",
      metrics: null,
      recentVideos: [],
    };
  }
}

async function fetchInstagramStats(env, row) {
  let tokenRes;
  try {
    tokenRes = await getValidAccessToken(env, row);
  } catch (err) {
    return {
      connected: true,
      live: false,
      reconnectRequired: false,
      handle: row?.handle || row?.display_name || "Instagram Profile",
      accountUrl: row?.account_url || "",
      note: err?.message || "Unable to read Instagram credentials.",
      metrics: null,
      recentVideos: [],
    };
  }
  const igUserId = String(row?.ig_user_id || "").trim();

  if (!tokenRes.ok || !igUserId) {
    return {
      connected: true,
      live: false,
      reconnectRequired: tokenRes.code === "reconnect_required",
      handle: row.handle || row.display_name || "Instagram Profile",
      accountUrl: row.account_url || "",
      note: !tokenRes.ok
        ? tokenRes.error
        : "Instagram Business or Creator account must be linked to a Facebook Page in Accounts.",
      metrics: null,
      recentVideos: [],
    };
  }
  const token = tokenRes.token;

  try {
    const profRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}?fields=username,name,followers_count,follows_count,media_count,profile_picture_url&access_token=${encodeURIComponent(token)}`
    );
    if (!profRes.ok) {
      const errData = await profRes.json().catch(() => ({}));
      const translated = translatePlatformError("instagram", profRes.status, errData);
      return {
        connected: true,
        live: false,
        reconnectRequired: translated.code === "reconnect_required",
        handle: row.handle || "Instagram",
        accountUrl: row.account_url || "",
        note: translated.message,
        metrics: null,
        recentVideos: [],
      };
    }
    const prof = await profRes.json();

    let recentVideos = [];
    try {
      const mediaRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media?fields=id,caption,like_count,comments_count,timestamp,permalink,thumbnail_url,media_type&limit=8&access_token=${encodeURIComponent(token)}`
      );
      if (mediaRes.ok) {
        const mData = await mediaRes.json();
        recentVideos = (mData?.data || []).map((m) => ({
          id: m.id,
          title: (m.caption || "Instagram Reel").slice(0, 90),
          description: String(m.caption || "").slice(0, 320),
          publishedAt: m.timestamp || "",
          thumbnail: m.thumbnail_url || "",
          views: 0,
          likes: Number(m.like_count || 0),
          comments: Number(m.comments_count || 0),
          url: m.permalink || "",
        }));
      }
    } catch {
      // Optional
    }

    return {
      connected: true,
      live: true,
      handle: prof.username ? `@${prof.username}` : row.handle || "Instagram",
      displayName: prof.name || prof.username || "",
      avatar: prof.profile_picture_url || "",
      accountUrl: prof.username ? `https://instagram.com/${prof.username}` : row.account_url || "",
      metrics: {
        followers: Number(prof.followers_count || 0),
        following: Number(prof.follows_count || 0),
        posts: Number(prof.media_count || 0),
      },
      recentVideos,
    };
  } catch {
    return {
      connected: true,
      live: false,
      handle: row.handle || "Instagram",
      accountUrl: row.account_url || "",
      note: "Could not reach Meta Graph API right now.",
      metrics: null,
      recentVideos: [],
    };
  }
}

async function fetchFacebookStats(env, row) {
  let tokenRes;
  try {
    tokenRes = await getValidAccessToken(env, row);
  } catch (err) {
    return {
      connected: true,
      live: false,
      reconnectRequired: false,
      handle: row?.handle || row?.display_name || "Facebook Page",
      accountUrl: row?.account_url || "",
      note: err?.message || "Unable to read Facebook credentials.",
      metrics: null,
      recentVideos: [],
    };
  }
  const pageId = String(row?.page_id || "").trim();

  if (!tokenRes.ok || !pageId) {
    return {
      connected: true,
      live: false,
      reconnectRequired: tokenRes.code === "reconnect_required",
      handle: row.handle || row.display_name || "Facebook Page",
      accountUrl: row.account_url || "",
      note: !tokenRes.ok
        ? tokenRes.error
        : "Connect a Facebook Page via OAuth in Accounts to pull live Page followers & video views.",
      metrics: null,
      recentVideos: [],
    };
  }
  const token = tokenRes.token;

  try {
    const pageRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}?fields=name,followers_count,fan_count,picture{url},link&access_token=${encodeURIComponent(token)}`
    );
    if (!pageRes.ok) {
      const errData = await pageRes.json().catch(() => ({}));
      const translated = translatePlatformError("facebook", pageRes.status, errData);
      return {
        connected: true,
        live: false,
        reconnectRequired: translated.code === "reconnect_required",
        handle: row.handle || "Facebook Page",
        accountUrl: row.account_url || "",
        note: translated.message,
        metrics: null,
        recentVideos: [],
      };
    }
    const page = await pageRes.json();

    let recentVideos = [];
    try {
      const vidRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/videos?fields=id,title,description,views,created_time,permalink_url&limit=8&access_token=${encodeURIComponent(token)}`
      );
      if (vidRes.ok) {
        const vData = await vidRes.json();
        recentVideos = (vData?.data || []).map((v) => ({
          id: v.id,
          title: (v.title || v.description || "Facebook Video").slice(0, 90),
          description: String(v.description || "").slice(0, 320),
          publishedAt: v.created_time || "",
          thumbnail: "",
          views: Number(v.views || 0),
          likes: 0,
          comments: 0,
          url: v.permalink_url ? `https://facebook.com${v.permalink_url}` : "",
        }));
      }
    } catch {
      // Optional
    }

    return {
      connected: true,
      live: true,
      handle: page.name || row.handle || "Facebook Page",
      displayName: page.name || "",
      avatar: page.picture?.data?.url || "",
      accountUrl: page.link || row.account_url || "",
      metrics: {
        followers: Number(page.followers_count || page.fan_count || 0),
        likes: Number(page.fan_count || 0),
        videos: recentVideos.length,
      },
      recentVideos,
    };
  } catch {
    return {
      connected: true,
      live: false,
      handle: row.handle || "Facebook Page",
      accountUrl: row.account_url || "",
      note: "Could not reach Facebook Graph API right now.",
      metrics: null,
      recentVideos: [],
    };
  }
}

export async function loadPlatformStatsForUser(env, userId, targetPlatform = null) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM platform_connections WHERE user_id = ?"
  )
    .bind(userId)
    .all();

  const byPlatform = new Map();
  for (const r of results || []) {
    if (r?.platform) byPlatform.set(String(r.platform).toLowerCase(), r);
  }

  if (targetPlatform) {
    const conn = byPlatform.get(targetPlatform);
    if (!conn) return { connected: false, live: false, recentVideos: [] };
    if (targetPlatform === "youtube") return fetchYouTubeStats(env, conn);
    if (targetPlatform === "instagram") return fetchInstagramStats(env, conn);
    if (targetPlatform === "facebook") return fetchFacebookStats(env, conn);
    return { connected: false, live: false, recentVideos: [] };
  }

  const ytConn = byPlatform.get("youtube");
  const igConn = byPlatform.get("instagram");
  const fbConn = byPlatform.get("facebook");

  const [youtube, instagram, facebook] = await Promise.all([
    ytConn
      ? fetchYouTubeStats(env, ytConn)
      : Promise.resolve({ connected: false, live: false, recentVideos: [] }),
    igConn
      ? fetchInstagramStats(env, igConn)
      : Promise.resolve({ connected: false, live: false, recentVideos: [] }),
    fbConn
      ? fetchFacebookStats(env, fbConn)
      : Promise.resolve({ connected: false, live: false, recentVideos: [] }),
  ]);

  return { youtube, instagram, facebook };
}

function computeBaseline(videos, followersCount = 0) {
  if (!Array.isArray(videos) || videos.length === 0) {
    return {
      sampleSize: 0,
      avgViews: 0,
      medianViews: 0,
      avgLikes: 0,
      avgComments: 0,
      engagementRatePct: 0,
      momentumPct: null,
    };
  }
  const viewsList = videos.map((v) => Number(v.views || 0)).sort((a, b) => a - b);
  const sumViews = viewsList.reduce((a, b) => a + b, 0);
  const sumLikes = videos.reduce((a, b) => a + Number(b.likes || 0), 0);
  const sumComments = videos.reduce((a, b) => a + Number(b.comments || 0), 0);
  const mid = Math.floor(viewsList.length / 2);
  const medianViews =
    viewsList.length % 2 === 1
      ? viewsList[mid]
      : Math.round((viewsList[mid - 1] + viewsList[mid]) / 2);
  const avgViews = Math.round(sumViews / videos.length);
  const avgLikes = Math.round(sumLikes / videos.length);
  const avgComments = Math.round(sumComments / videos.length);

  // Engagement rate: interactions / views when views exist; otherwise interactions / followers per post
  const denom = sumViews > 0 ? sumViews : Math.max(0, Number(followersCount || 0) * videos.length);
  const engagementRatePct =
    denom > 0 ? Number((((sumLikes + sumComments) / denom) * 100).toFixed(2)) : 0;

  // Momentum: compare newest up to 3 videos vs overall average (views if present, else likes)
  let momentumPct = null;
  if (videos.length >= 3) {
    const useViews = sumViews > 0;
    const recentSlice = videos.slice(0, 3);
    const recentAvg =
      recentSlice.reduce((acc, v) => acc + Number(useViews ? v.views || 0 : v.likes || 0), 0) /
      recentSlice.length;
    const overallAvg = useViews ? avgViews : avgLikes;
    if (overallAvg > 0) {
      momentumPct = Math.round(((recentAvg - overallAvg) / overallAvg) * 100);
    }
  }

  return {
    sampleSize: videos.length,
    avgViews,
    medianViews,
    avgLikes,
    avgComments,
    engagementRatePct,
    momentumPct,
  };
}

function attachPlatformHealth(platData) {
  if (!platData || typeof platData !== "object") return platData;
  const videos = Array.isArray(platData.recentVideos) ? platData.recentVideos : [];
  const followers = Number(
    platData.metrics?.subscribers ?? platData.metrics?.followers ?? 0
  );
  const health = computeBaseline(videos, followers);
  return { ...platData, health };
}

export async function onRequestGet({ request, env }) {
  const emptyGuestState = {
    signedIn: false,
    platforms: {
      youtube: { connected: false, live: false, recentVideos: [] },
      instagram: { connected: false, live: false, recentVideos: [] },
      facebook: { connected: false, live: false, recentVideos: [] },
    },
    reviewedVideoIds: { youtube: [], instagram: [], facebook: [] },
    coachingByPlatform: {},
    notes: {},
  };

  if (!env?.DB) {
    return jsonResponse(emptyGuestState);
  }

  try {
    await ensureD1Schema(env);
  } catch (err) {
    console.error("[channel-analytics] ensureD1Schema failed:", err?.message || String(err));
    return jsonResponse(emptyGuestState);
  }

  const url = new URL(request.url);
  const action = String(url.searchParams.get("action") || "").toLowerCase();
  const user = await getSessionUser(request, env);

  if (action === "notes") {
    if (!user) {
      return jsonResponse({ error: "Sign in to load channel notes." }, 401);
    }
    const platform = String(url.searchParams.get("platform") || "all").toLowerCase();
    if (platform !== "all" && !VALID_PLATFORMS.has(platform)) {
      return jsonResponse({ error: "Unsupported platform." }, 400);
    }
    try {
      if (platform === "all") {
        const { results } = await env.DB.prepare(
          "SELECT platform, note_text, updated_at FROM channel_notes WHERE user_id = ?"
        )
          .bind(user.id)
          .all();
        const notes = {};
        for (const r of results || []) {
          notes[r.platform] = { noteText: r.note_text || "", updatedAt: r.updated_at || "" };
        }
        return jsonResponse({ notes });
      }
      const row = await env.DB.prepare(
        "SELECT note_text, updated_at FROM channel_notes WHERE user_id = ? AND platform = ?"
      )
        .bind(user.id, platform)
        .first();
      return jsonResponse({
        platform,
        noteText: row?.note_text || "",
        updatedAt: row?.updated_at || "",
      });
    } catch (err) {
      console.error("[channel-analytics] notes query failed:", err?.message || String(err));
      return jsonResponse(platform === "all" ? { notes: {} } : { platform, noteText: "", updatedAt: "" });
    }
  }

  if (!user) {
    return jsonResponse(emptyGuestState);
  }

  const cacheKey = userCacheKey(user.id, "analytics:all");
  const cachedPayload = await cacheGetJson(env, cacheKey);
  if (cachedPayload && typeof cachedPayload === "object") {
    return jsonResponse(cachedPayload);
  }

  const [rawPlatforms, revRows, noteRows] = await Promise.all([
    loadPlatformStatsForUser(env, user.id).catch((err) => {
      console.error("[channel-analytics] loadPlatformStatsForUser failed:", err?.message || String(err));
      return {
        youtube: { connected: false, live: false, recentVideos: [] },
        instagram: { connected: false, live: false, recentVideos: [] },
        facebook: { connected: false, live: false, recentVideos: [] },
      };
    }),
    env.DB.prepare(
      "SELECT platform, video_id, review_json, model, updated_at FROM video_reviews WHERE user_id = ?"
    )
      .bind(user.id)
      .all()
      .catch(() => ({ results: [] })),
    env.DB.prepare(
      "SELECT platform, note_text, updated_at FROM channel_notes WHERE user_id = ?"
    )
      .bind(user.id)
      .all()
      .catch(() => ({ results: [] })),
  ]);

  const platforms = {
    youtube: attachPlatformHealth(rawPlatforms.youtube),
    instagram: attachPlatformHealth(rawPlatforms.instagram),
    facebook: attachPlatformHealth(rawPlatforms.facebook),
  };

  const reviewedVideoIds = { youtube: [], instagram: [], facebook: [] };
  const coachingByPlatform = {};
  for (const r of revRows?.results || []) {
    if (r.video_id === COACHING_SENTINEL_ID && VALID_PLATFORMS.has(r.platform)) {
      coachingByPlatform[r.platform] = {
        coaching: safeJsonParse(r.review_json, null),
        model: r.model || "",
        updatedAt: r.updated_at || "",
      };
    } else if (reviewedVideoIds[r.platform]) {
      reviewedVideoIds[r.platform].push(r.video_id);
    }
  }

  const notes = {};
  for (const n of noteRows?.results || []) {
    notes[n.platform] = { noteText: n.note_text || "", updatedAt: n.updated_at || "" };
  }

  const responsePayload = {
    signedIn: true,
    platforms,
    reviewedVideoIds,
    coachingByPlatform,
    notes,
  };

  await cacheSetJson(env, cacheKey, responsePayload, 180);
  return jsonResponse(responsePayload);
}

export async function onRequestPut({ request, env }) {
  if (!isTrustedOrigin(request, env)) {
    return jsonResponse({ error: "Untrusted origin." }, 403);
  }
  await ensureD1Schema(env);
  const url = new URL(request.url);
  const action = String(url.searchParams.get("action") || "").toLowerCase();
  if (action !== "notes") {
    return jsonResponse({ error: "Unsupported PUT action." }, 400);
  }
  if (!env?.DB) {
    return jsonResponse({ error: "Database unavailable." }, 503);
  }
  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse({ error: "Sign in to save channel notes." }, 401);
  }

  const body = await parseJsonBody(request, 32 * 1024);
  if (!body) return jsonResponse({ error: "Invalid JSON body." }, 400);

  const platform = String(body.platform || "").toLowerCase();
  if (!VALID_PLATFORMS.has(platform)) {
    return jsonResponse({ error: "Select YouTube, Instagram, or Facebook." }, 400);
  }

  const noteText = sanitizeNoteText(body.noteText ?? "", 2000);
  const nowIso = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO channel_notes (id, user_id, platform, note_text, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, platform) DO UPDATE SET
       note_text = excluded.note_text,
       updated_at = excluded.updated_at`
  )
    .bind(`note_${crypto.randomUUID()}`, user.id, platform, noteText, nowIso)
    .run();

  await invalidateUserCaches(env, user.id);
  return jsonResponse({ ok: true, platform, noteText, updatedAt: nowIso });
}

export async function onRequestPost({ request, env }) {
  if (!isTrustedOrigin(request, env)) {
    return jsonResponse({ error: "Untrusted origin." }, 403);
  }
  await ensureD1Schema(env);
  const url = new URL(request.url);
  const action = String(url.searchParams.get("action") || "").toLowerCase();
  if (action !== "video_review" && action !== "channel_coaching") {
    return jsonResponse({ error: "Unsupported POST action." }, 400);
  }
  if (!env?.DB) {
    return jsonResponse({ error: "Database unavailable." }, 503);
  }

  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse({ error: "Sign in to generate channel insights." }, 401);
  }

  const body = await parseJsonBody(request, 32 * 1024);
  if (!body) return jsonResponse({ error: "Invalid JSON body." }, 400);

  const platform = String(body.platform || "").toLowerCase();
  const forceRefresh = Boolean(body.forceRefresh);

  // Channel-level "What's Missing & How to Improve" action summary (cached in D1)
  if (action === "channel_coaching") {
    if (!VALID_PLATFORMS.has(platform)) {
      return jsonResponse({ error: "Select YouTube, Instagram, or Facebook." }, 400);
    }

    if (!forceRefresh) {
      const cachedRow = await env.DB.prepare(
        `SELECT review_json, model, updated_at
         FROM video_reviews WHERE user_id = ? AND platform = ? AND video_id = ?`
      )
        .bind(user.id, platform, COACHING_SENTINEL_ID)
        .first();
      if (cachedRow?.review_json) {
        return jsonResponse({
          ok: true,
          cached: true,
          coaching: safeJsonParse(cachedRow.review_json, null),
          model: cachedRow.model || "",
          updatedAt: cachedRow.updated_at || "",
        });
      }
    }

    const ip = getClientIp(request, env);
    const rl = await checkBurstAndRateLimit(env, `chcoach:${user.id}:${ip}`, {
      maxRequests: 15,
      windowSeconds: 300,
      burstMax: 3,
      burstSeconds: 15,
    });
    if (!rl.allowed) {
      await logSecurityEvent(env, {
        request,
        eventType: "rate_limit_hit",
        userId: user.id,
        ip,
        route: "/api/channel-analytics?action=channel_coaching",
        outcome: "blocked",
      });
      return jsonResponse(
        { error: "Too many channel coaching requests right now. Wait a moment and retry." },
        429,
        rateLimitHeaders(rl)
      );
    }

    const ent = await checkAiEntitlement(request, env, { feature: "video_review", requireAuth: true });
    if (!ent.ok) return ent.response;

    const [platStats, noteRow] = await Promise.all([
      loadPlatformStatsForUser(env, user.id, platform),
      env.DB.prepare("SELECT note_text FROM channel_notes WHERE user_id = ? AND platform = ?")
        .bind(user.id, platform)
        .first(),
    ]);

    if (!platStats?.live) {
      return jsonResponse(
        {
          error:
            platStats?.note ||
            `Connect ${platform} in Accounts first to analyze your channel.`,
          reconnectRequired: Boolean(platStats?.reconnectRequired),
        },
        400
      );
    }

    const videos = Array.isArray(platStats.recentVideos) ? platStats.recentVideos : [];
    if (videos.length === 0) {
      return jsonResponse(
        {
          error: `No recent ${platform} videos were returned yet. Post at least 1 public video and refresh.`,
        },
        400
      );
    }

    const followers = Number(
      platStats.metrics?.subscribers ?? platStats.metrics?.followers ?? 0
    );
    const baseline = computeBaseline(videos, followers);

    const systemPrompt = `You are a blunt, data-grounded creator growth strategist auditing a creator's connected channel.
Rules:
1. Cite ONLY the provided channel metrics, recent video titles/views/likes/comments, computed baseline numbers, and optional channel notes.
2. NEVER invent watch time, CTR, impressions, or subscriber changes not provided.
3. Return strict JSON with:
   - summary: 1 crisp sentence summarizing overall channel momentum and biggest leverage point.
   - whatsWorking: 2-3 specific bullets naming exact top-performing videos/patterns from the data.
   - whatsMissing: 2-3 specific bullets diagnosing what is holding lower-performing videos back.
   - topFixes: exactly 3 concrete, actionable steps for the creator's next upload.`;

    const userPayload = JSON.stringify({
      platform,
      handle: platStats.handle || "",
      metrics: platStats.metrics || {},
      health: baseline,
      channelNotes: sanitizeNoteText(noteRow?.note_text || "", 800) || null,
      recentVideos: videos.slice(0, 8).map((v) => ({
        title: String(v.title || "").slice(0, 110),
        views: Number(v.views || 0),
        likes: Number(v.likes || 0),
        comments: Number(v.comments || 0),
        publishedAt: v.publishedAt || "",
      })),
    });

    const models = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];
    let coachingRaw = null;
    let usedModel = "";
    for (let i = 0; i < models.length; i += 1) {
      try {
        coachingRaw = await callGroqJson(env, {
          model: models[i],
          system: systemPrompt,
          user: userPayload,
          temperature: 0.3,
          timeoutMs: 18000,
          maxRetries: 1,
          responseFormat: CHANNEL_COACHING_SCHEMA,
        });
        usedModel = models[i];
        break;
      } catch (err) {
        if (i === models.length - 1) {
          return jsonResponse(
            { error: err?.message || "Could not generate channel coaching right now." },
            err?.status || 502
          );
        }
      }
    }

    const normalizedCoaching = {
      summary: String(coachingRaw?.summary || "").slice(0, 260),
      whatsWorking: Array.isArray(coachingRaw?.whatsWorking)
        ? coachingRaw.whatsWorking.slice(0, 3).map((x) => String(x).slice(0, 220))
        : [],
      whatsMissing: Array.isArray(coachingRaw?.whatsMissing)
        ? coachingRaw.whatsMissing.slice(0, 3).map((x) => String(x).slice(0, 220))
        : [],
      topFixes: Array.isArray(coachingRaw?.topFixes)
        ? coachingRaw.topFixes.slice(0, 3).map((x) => String(x).slice(0, 220))
        : [],
    };

    const nowIso = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO video_reviews (id, user_id, platform, video_id, title, metrics_json, review_json, model, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, platform, video_id) DO UPDATE SET
         metrics_json = excluded.metrics_json,
         review_json = excluded.review_json,
         model = excluded.model,
         updated_at = excluded.updated_at`
    )
      .bind(
        `vrev_${crypto.randomUUID()}`,
        user.id,
        platform,
        COACHING_SENTINEL_ID,
        "Channel Coaching Summary",
        JSON.stringify(baseline),
        JSON.stringify(normalizedCoaching),
        usedModel,
        nowIso,
        nowIso
      )
      .run();

    await invalidateUserCaches(env, user.id);

    await logSecurityEvent(env, {
      request,
      eventType: "channel_coaching_generated",
      userId: user.id,
      ip,
      route: "/api/channel-analytics?action=channel_coaching",
      outcome: "success",
      meta: { platform, model: usedModel },
    });

    return jsonResponse({
      ok: true,
      cached: false,
      coaching: normalizedCoaching,
      model: usedModel,
      updatedAt: nowIso,
    });
  }

  const videoId = normalizeText(body.videoId || "", 120);

  if (!VALID_PLATFORMS.has(platform) || !videoId) {
    return jsonResponse({ error: "Platform and videoId are required." }, 400);
  }

  // 1. Cache-first check scoped strictly to user_id
  if (!forceRefresh) {
    const cachedRow = await env.DB.prepare(
      `SELECT title, metrics_json, review_json, model, updated_at
       FROM video_reviews WHERE user_id = ? AND platform = ? AND video_id = ?`
    )
      .bind(user.id, platform, videoId)
      .first();

    if (cachedRow?.review_json) {
      return jsonResponse({
        cached: true,
        title: cachedRow.title || "",
        metrics: safeJsonParse(cachedRow.metrics_json, {}),
        review: safeJsonParse(cachedRow.review_json, {}),
        model: cachedRow.model || "",
        updatedAt: cachedRow.updated_at || "",
      });
    }
  }

  // 2. Burst + entitlement guard before invoking Groq
  const ip = getClientIp(request, env);
  const rl = await checkBurstAndRateLimit(env, `vidrev:${user.id}:${ip}`, {
    maxRequests: 25,
    windowSeconds: 300,
    burstMax: 4,
    burstSeconds: 15,
  });
  if (!rl.allowed) {
    await invalidateUserCaches(env, user.id);

  await logSecurityEvent(env, {
      request,
      eventType: "rate_limit_hit",
      userId: user.id,
      ip,
      route: "/api/channel-analytics?action=video_review",
      outcome: "blocked",
    });
    return jsonResponse(
      { error: "Too many review requests right now. Wait a moment and retry." },
      429,
      rateLimitHeaders(rl)
    );
  }

  const ent = await checkAiEntitlement(request, env, { feature: "video_review", requireAuth: true });
  if (!ent.ok) return ent.response;

  // 3. Load actual connected platform videos owned by this user (never trust client-fabricated stats)
  const [platStats, noteRow] = await Promise.all([
    loadPlatformStatsForUser(env, user.id, platform),
    env.DB.prepare("SELECT note_text FROM channel_notes WHERE user_id = ? AND platform = ?")
      .bind(user.id, platform)
      .first(),
  ]);

  const videos = Array.isArray(platStats?.recentVideos) ? platStats.recentVideos : [];
  const targetVideo = videos.find((v) => String(v.id) === videoId);
  if (!targetVideo) {
    return jsonResponse(
      {
        error:
          "That video was not found in your connected channel's recent uploads. Refresh Analytics and try again.",
      },
      404
    );
  }

  const baseline = computeBaseline(videos);
  const metricsPayload = {
    views: Number(targetVideo.views || 0),
    likes: Number(targetVideo.likes || 0),
    comments: Number(targetVideo.comments || 0),
    publishedAt: targetVideo.publishedAt || "",
    baseline,
  };

  const systemPrompt = `You are a blunt, analytical creator strategist reviewing ONE specific uploaded video from a creator's connected channel.
Rules:
1. Cite ONLY the provided video metrics, title/caption, description snippet, channel baseline numbers, and optional creator notes.
2. NEVER invent views, watch time, CTR, or retention percentages that were not provided.
3. Return strict JSON matching the schema with concrete, non-generic fixes tailored to this specific title, hook, and performance gap vs. their channel average.`;

  const userPayload = JSON.stringify({
    platform,
    channelHandle: platStats.handle || "",
    channelNotes: sanitizeNoteText(noteRow?.note_text || "", 800) || null,
    video: {
      id: targetVideo.id,
      title: targetVideo.title,
      descriptionSnippet: targetVideo.description || "",
      publishedAt: targetVideo.publishedAt || "",
      views: targetVideo.views,
      likes: targetVideo.likes,
      comments: targetVideo.comments,
    },
    channelRecentBaseline: baseline,
  });

  const models = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];
  let review = null;
  let usedModel = "";

  for (let i = 0; i < models.length; i += 1) {
    try {
      review = await callGroqJson(env, {
        model: models[i],
        system: systemPrompt,
        user: userPayload,
        temperature: 0.35,
        timeoutMs: 18000,
        maxRetries: 1,
        responseFormat: VIDEO_REVIEW_SCHEMA,
      });
      usedModel = models[i];
      break;
    } catch (err) {
      if (i === models.length - 1) {
        return jsonResponse(
          { error: err?.message || "Could not review this video right now. Try again shortly." },
          err?.status || 502
        );
      }
    }
  }

  const normalizedReview = {
    verdict: String(review?.verdict || "Solid").slice(0, 80),
    score: Math.max(1, Math.min(100, Math.round(Number(review?.score) || 65))),
    comparedToChannelAvg: String(review?.comparedToChannelAvg || "").slice(0, 200),
    whatWorked: Array.isArray(review?.whatWorked) ? review.whatWorked.slice(0, 4).map(String) : [],
    whatHeldItBack: Array.isArray(review?.whatHeldItBack)
      ? review.whatHeldItBack.slice(0, 4).map(String)
      : [],
    hookAndTitleFix: Array.isArray(review?.hookAndTitleFix)
      ? review.hookAndTitleFix.slice(0, 3).map(String)
      : [],
    nextAction: String(review?.nextAction || "").slice(0, 240),
  };

  const nowIso = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO video_reviews (id, user_id, platform, video_id, title, metrics_json, review_json, model, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, platform, video_id) DO UPDATE SET
       title = excluded.title,
       metrics_json = excluded.metrics_json,
       review_json = excluded.review_json,
       model = excluded.model,
       updated_at = excluded.updated_at`
  )
    .bind(
      `vrev_${crypto.randomUUID()}`,
      user.id,
      platform,
      videoId,
      String(targetVideo.title || "").slice(0, 180),
      JSON.stringify(metricsPayload),
      JSON.stringify(normalizedReview),
      usedModel,
      nowIso,
      nowIso
    )
    .run();

  await invalidateUserCaches(env, user.id);

  await logSecurityEvent(env, {
    request,
    eventType: "video_review_generated",
    userId: user.id,
    ip,
    route: "/api/channel-analytics?action=video_review",
    outcome: "success",
    meta: { platform, model: usedModel },
  });

  return jsonResponse({
    cached: false,
    title: targetVideo.title || "",
    metrics: metricsPayload,
    review: normalizedReview,
    model: usedModel,
    updatedAt: nowIso,
  });
}
