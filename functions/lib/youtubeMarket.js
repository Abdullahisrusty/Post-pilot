import { callGroqJson } from "./groq.js";
import { getValidAccessToken } from "./oauthTokens.js";

const MARKET_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const YT_TIMEOUT_MS = 8500;

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "been", "being", "but", "by", "can",
  "check", "clip", "content", "could", "create", "do", "does", "for", "from", "get",
  "good", "have", "how", "i", "idea", "if", "in", "instagram", "into", "is", "it",
  "its", "just", "like", "make", "making", "my", "need", "of", "on", "or", "our",
  "post", "posting", "reel", "reels", "review", "short", "shorts", "should", "so",
  "some", "that", "the", "their", "them", "they", "this", "to", "topic", "try",
  "upload", "uploaded", "video", "videos", "want", "was", "we", "what", "when",
  "where", "which", "who", "why", "will", "with", "would", "you", "your", "youtube",
]);

function stripBoilerplateText(rawIdea) {
  let text = String(rawIdea || "");

  // Capture any draft caption/title before stripping bracketed telemetry blocks
  const draftCaptionMatch = text.match(/\[Draft caption \/ title:\s*"([^"]+)"\]/i);
  const draftCaption = draftCaptionMatch ? draftCaptionMatch[1].trim() : "";

  // ProjectModal payload support: extract Title & Creator context note if present
  const modalTitleMatch = text.match(/(?:^|\n)Title:\s*"([^"]+)"/i);
  const modalNoteMatch = text.match(/(?:^|\n)Creator context note:\s*"([^"]+)"/i);
  if (text.startsWith("Review this uploaded video for")) {
    const combinedModal = [modalTitleMatch?.[1], modalNoteMatch?.[1], draftCaption]
      .filter(Boolean)
      .join(" ")
      .trim();
    if (combinedModal) return combinedModal;
  }

  // Strip bracketed telemetry/account tags appended by Analyzer.jsx
  text = text.replace(/\[[^\]]+\]/g, " ");

  // Strip generic clip placeholder prompt
  text = text.replace(/Evaluate this full attached short-form video clip[^.]*\./gi, " ");
  text = text.replace(/Infer its niche independently[^.]*\./gi, " ");

  // Strip common conversational lead-ins
  text = text
    .replace(/^(i want to|i'm thinking about|thinking about|should i|can i|going to)\s+/i, "")
    .replace(/^(make|post|film|shoot|upload)\s+(a|an|this)?\s*(video|reel|short)\s*(about|on|for)?\s+/i, "");

  const trimmed = text.replace(/\s+/g, " ").trim();
  return trimmed || draftCaption || String(rawIdea || "").slice(0, 120).trim();
}

function deterministicKeywords(text, niche) {
  const tokens = String(text || "")
    .toLowerCase()
    .replace(/['"`]/g, "")
    .replace(/[^a-z0-9\u0900-\u097f\s-]/gi, " ")
    .split(/\s+/)
    .map((t) => t.replace(/^-+|-+$/g, ""))
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

  const deduped = [];
  for (const t of tokens) {
    if (!deduped.includes(t)) deduped.push(t);
    if (deduped.length >= 6) break;
  }

  if (deduped.length < 2 && niche) {
    const nicheTokens = String(niche)
      .toLowerCase()
      .replace(/[^a-z0-9\u0900-\u097f\s]/gi, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
    for (const nt of nicheTokens) {
      if (!deduped.includes(nt)) deduped.push(nt);
      if (deduped.length >= 5) break;
    }
  }

  return deduped.join(" ").slice(0, 72).trim();
}

/**
 * Extracts 1 concise YouTube search query from the creator's idea & niche.
 */
export async function extractMarketQuery(env, { idea, niche }) {
  const cleaned = stripBoilerplateText(idea);
  const words = cleaned.split(/\s+/).filter(Boolean);

  if (words.length >= 1 && words.length <= 6 && cleaned.length <= 64) {
    const direct = cleaned.replace(/[?!.]+$/g, "").trim();
    if (direct.length >= 3) return direct;
  }

  if (words.length > 6 && env?.GROQ_API_KEY) {
    try {
      const parsed = await callGroqJson(env, {
        system:
          'Extract 1 concise YouTube search query (3 to 6 words) representing the core topic of this creator video idea. No quotes, no punctuation filler, no platform names unless part of the topic. Reply as JSON: {"query":"..."}',
        user: {
          idea: cleaned.slice(0, 600),
          niche: niche ? String(niche).slice(0, 80) : null,
        },
        temperature: 0.1,
        timeoutMs: 3500,
        maxRetries: 0,
      });
      const candidate = String(parsed?.query || "")
        .replace(/["'`?!.]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 72);
      if (candidate.split(/\s+/).filter(Boolean).length >= 2) {
        return candidate;
      }
    } catch {
      // Fall back cleanly to deterministic extraction
    }
  }

  return deterministicKeywords(cleaned, niche) || String(niche || cleaned).slice(0, 60).trim();
}

export function normalizeCacheKey(query) {
  const norm = String(query || "")
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f]+/gi, " ")
    .trim()
    .replace(/\s+/g, " ");
  return `ytm_v1:${norm || "general"}`;
}

export function parseIsoDurationSeconds(iso) {
  const m = String(iso || "").match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!m) return 0;
  return (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0);
}

export function computeMedian(values) {
  const nums = (Array.isArray(values) ? values : [])
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);
  if (nums.length === 0) return 0;
  const mid = Math.floor(nums.length / 2);
  if (nums.length % 2 === 1) return nums[mid];
  return Math.round((nums[mid - 1] + nums[mid]) / 2);
}

export function formatCompactCount(num) {
  const n = Number(num || 0);
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(Math.round(n));
}

function inferTitlePattern(title) {
  const text = String(title || "").trim();
  if (!text) return "Direct topic headline";
  const traits = [];
  if (/\d+/.test(text)) traits.push("specific number");
  if (/\?/.test(text)) traits.push("open question");
  if (/\b(how|why|stop|never|mistake|secret|truth|nobody)\b/i.test(text)) {
    traits.push("curiosity/why framing");
  }
  if (/\b(vs|versus)\b/i.test(text)) traits.push("comparison hook");
  if (/\b(i|my|we)\b/i.test(text)) traits.push("first-person story");
  if (text.length <= 48) traits.push("tight <=48-char title");
  return traits.length > 0 ? traits.join(" + ") : "Descriptive statement";
}

async function fetchYouTubeJson(url, { apiKey, accessToken }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), YT_TIMEOUT_MS);

  try {
    let targetUrl = url;
    const headers = {};
    if (apiKey) {
      const sep = url.includes("?") ? "&" : "?";
      targetUrl = `${url}${sep}key=${encodeURIComponent(apiKey)}`;
    } else if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    } else {
      return { ok: false, status: 401, error: "No YouTube API credentials configured." };
    }

    const res = await fetch(targetUrl, { headers, signal: controller.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: data?.error?.message || `YouTube API returned HTTP ${res.status}`,
      };
    }
    return { ok: true, status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      status: err?.name === "AbortError" ? 504 : 502,
      error: err?.message || "YouTube API request failed",
    };
  } finally {
    clearTimeout(timer);
  }
}

async function getUserYouTubeToken(env, user) {
  if (!user?.id || !env?.DB) return { connected: false, token: null };
  const row = await env.DB.prepare(
    "SELECT * FROM platform_connections WHERE user_id = ? AND platform = 'youtube'"
  )
    .bind(user.id)
    .first();
  if (!row) return { connected: false, token: null };
  const tokenRes = await getValidAccessToken(env, row);
  return {
    connected: true,
    token: tokenRes.ok ? tokenRes.token : null,
  };
}

/**
 * Fetches the signed-in creator's recent YouTube uploads & average views using
 * the cheap channels + playlistItems + videos endpoints (3 quota units total).
 */
export async function getConnectedChannelBaseline(accessToken) {
  if (!accessToken) return null;

  try {
    const chRes = await fetchYouTubeJson(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&mine=true",
      { accessToken }
    );
    const ch = chRes.ok ? chRes.data?.items?.[0] : null;
    if (!ch) return null;

    const channelTitle = ch.snippet?.title || ch.snippet?.customUrl || "Your YouTube Channel";
    const subscribers = Number(ch.statistics?.subscriberCount || 0);
    const uploadsPlaylistId = ch.contentDetails?.relatedPlaylists?.uploads || "";

    let videoIds = [];
    if (uploadsPlaylistId) {
      const plRes = await fetchYouTubeJson(
        `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&playlistId=${encodeURIComponent(uploadsPlaylistId)}&maxResults=10`,
        { accessToken }
      );
      if (plRes.ok) {
        videoIds = (plRes.data?.items || [])
          .map((item) => item?.contentDetails?.videoId)
          .filter(Boolean);
      }
    }

    if (videoIds.length === 0) {
      return {
        channelTitle,
        subscribers,
        recentCount: 0,
        avgViews: 0,
        medianViews: 0,
        topVideo: null,
        topTitlePattern: null,
      };
    }

    const vidRes = await fetchYouTubeJson(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${encodeURIComponent(videoIds.join(","))}`,
      { accessToken }
    );
    const items = vidRes.ok ? vidRes.data?.items || [] : [];
    const videos = items
      .map((v) => ({
        id: v.id,
        title: v.snippet?.title || "Untitled",
        views: Number(v.statistics?.viewCount || 0),
        publishedAt: v.snippet?.publishedAt || "",
      }))
      .sort((a, b) => b.views - a.views);

    if (videos.length === 0) {
      return {
        channelTitle,
        subscribers,
        recentCount: 0,
        avgViews: 0,
        medianViews: 0,
        topVideo: null,
        topTitlePattern: null,
      };
    }

    const totalViews = videos.reduce((acc, v) => acc + v.views, 0);
    const avgViews = Math.round(totalViews / videos.length);
    const medianViews = computeMedian(videos.map((v) => v.views));
    const topVideo = videos[0];

    return {
      channelTitle,
      subscribers,
      recentCount: videos.length,
      avgViews,
      medianViews,
      topVideo: {
        title: topVideo.title,
        views: topVideo.views,
      },
      topTitlePattern: `${inferTitlePattern(topVideo.title)} ("${topVideo.title.slice(0, 64)}" · ${formatCompactCount(topVideo.views)} views)`,
    };
  } catch {
    return null;
  }
}

async function fetchPublicMarketMetrics(query, authOpts) {
  const sixMonthsAgo = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000).toISOString();
  const searchUrl =
    "https://www.googleapis.com/youtube/v3/search" +
    `?part=snippet&type=video&maxResults=8&order=relevance` +
    `&publishedAfter=${encodeURIComponent(sixMonthsAgo)}` +
    `&q=${encodeURIComponent(query)}`;

  const searchRes = await fetchYouTubeJson(searchUrl, authOpts);
  if (!searchRes.ok) {
    return searchRes;
  }

  const searchItems = searchRes.data?.items || [];
  const videoIds = [];
  for (const item of searchItems) {
    const id = item?.id?.videoId;
    if (id && !videoIds.includes(id)) videoIds.push(id);
  }

  if (videoIds.length === 0) {
    return {
      ok: true,
      data: {
        query,
        sampleSize: 0,
        medianViews: 0,
        avgViews: 0,
        saturation: "Low",
        saturationReason: "No competing videos found in the last 6 months",
        recent30dCount: 0,
        avgSubscriberCount: 0,
        outliers: [],
        topVideos: [],
      },
    };
  }

  const videosRes = await fetchYouTubeJson(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${encodeURIComponent(videoIds.join(","))}`,
    authOpts
  );
  if (!videosRes.ok) {
    return videosRes;
  }

  const rawVideos = videosRes.data?.items || [];
  const channelIds = [];
  for (const v of rawVideos) {
    const cid = v?.snippet?.channelId;
    if (cid && !channelIds.includes(cid)) channelIds.push(cid);
  }

  const channelMap = new Map();
  if (channelIds.length > 0) {
    const channelsRes = await fetchYouTubeJson(
      `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id=${encodeURIComponent(channelIds.join(","))}`,
      authOpts
    );
    if (channelsRes.ok) {
      for (const c of channelsRes.data?.items || []) {
        channelMap.set(c.id, {
          title: c.snippet?.title || "",
          subscribers: Number(c.statistics?.subscriberCount || 0),
          hidden: Boolean(c.statistics?.hiddenSubscriberCount),
        });
      }
    }
  }

  const nowMs = Date.now();
  const normalizedVideos = rawVideos.map((v) => {
    const cid = v.snippet?.channelId || "";
    const ch = channelMap.get(cid);
    const views = Number(v.statistics?.viewCount || 0);
    const subscriberCount = ch ? ch.subscribers : 0;
    const hiddenSubs = ch ? ch.hidden : true;
    const outlierMultiplier =
      !hiddenSubs && subscriberCount >= 50 && views > 0
        ? Number((views / subscriberCount).toFixed(1))
        : null;
    const publishedAt = v.snippet?.publishedAt || "";
    const publishedMs = publishedAt ? Date.parse(publishedAt) : NaN;
    const ageDays = Number.isFinite(publishedMs)
      ? Math.max(0, Math.round((nowMs - publishedMs) / 86400000))
      : null;
    const durationSec = parseIsoDurationSeconds(v.contentDetails?.duration);

    return {
      id: v.id,
      title: v.snippet?.title || "Untitled Video",
      channelTitle: ch?.title || v.snippet?.channelTitle || "YouTube Channel",
      views,
      subscriberCount,
      outlierMultiplier,
      publishedAt,
      ageDays,
      durationSec,
      isShort: durationSec > 0 && durationSec <= 65,
      url: `https://www.youtube.com/watch?v=${v.id}`,
    };
  });

  const medianViews = computeMedian(normalizedVideos.map((v) => v.views));
  const avgViews =
    normalizedVideos.length > 0
      ? Math.round(normalizedVideos.reduce((acc, v) => acc + v.views, 0) / normalizedVideos.length)
      : 0;
  const recent30dCount = normalizedVideos.filter((v) => v.ageDays !== null && v.ageDays <= 30).length;

  const visibleSubs = normalizedVideos
    .map((v) => v.subscriberCount)
    .filter((s) => Number.isFinite(s) && s > 0);
  const avgSubscriberCount =
    visibleSubs.length > 0
      ? Math.round(visibleSubs.reduce((acc, s) => acc + s, 0) / visibleSubs.length)
      : 0;

  let saturation = "Medium";
  if ((recent30dCount >= 5 && avgSubscriberCount >= 100000) || recent30dCount >= 6) {
    saturation = "High";
  } else if (normalizedVideos.length < 4 || (recent30dCount <= 1 && avgSubscriberCount < 50000)) {
    saturation = "Low";
  }

  const saturationReason = `${recent30dCount} of ${normalizedVideos.length} top results posted in last 30d · avg channel ${formatCompactCount(avgSubscriberCount)} subs`;

  const outliers = normalizedVideos
    .filter((v) => v.outlierMultiplier !== null && v.outlierMultiplier >= 2.0)
    .sort((a, b) => (b.outlierMultiplier - a.outlierMultiplier) || (b.views - a.views))
    .slice(0, 5);

  const topVideos = [...normalizedVideos]
    .sort((a, b) => b.views - a.views)
    .slice(0, 4);

  return {
    ok: true,
    data: {
      query,
      sampleSize: normalizedVideos.length,
      medianViews,
      avgViews,
      saturation,
      saturationReason,
      recent30dCount,
      avgSubscriberCount,
      outliers,
      topVideos,
    },
  };
}

/**
 * Fetches 12-hour cached YouTube market data (via YOUTUBE_API_KEY or user OAuth fallback)
 * plus the signed-in user's connected channel baseline when available.
 */
export async function analyzeIdeaMarket(env, { idea, niche, user }) {
  const query = await extractMarketQuery(env, { idea, niche });
  const cacheKey = normalizeCacheKey(query);
  const apiKey = String(env?.YOUTUBE_API_KEY || "").trim();

  const ytAuth = await getUserYouTubeToken(env, user);
  const oauthToken = ytAuth.token;

  const channelBaselinePromise = oauthToken
    ? getConnectedChannelBaseline(oauthToken)
    : Promise.resolve(null);

  let marketPayload = null;
  let fromCache = false;

  if (query && env?.DB) {
    try {
      const cachedRow = await env.DB.prepare(
        "SELECT payload_json, fetched_at FROM idea_market_cache WHERE cache_key = ?"
      )
        .bind(cacheKey)
        .first();
      if (cachedRow?.payload_json && cachedRow?.fetched_at) {
        const fetchedMs = Date.parse(cachedRow.fetched_at);
        if (Number.isFinite(fetchedMs) && Date.now() - fetchedMs < MARKET_CACHE_TTL_MS) {
          marketPayload = JSON.parse(cachedRow.payload_json);
          fromCache = true;
        }
      }
    } catch {
      // Cache read failure falls through cleanly to live fetch
    }
  }

  if (!marketPayload && query && (apiKey || oauthToken)) {
    let liveRes = await fetchPublicMarketMetrics(query, apiKey ? { apiKey } : { accessToken: oauthToken });
    // If API key failed and user has a valid OAuth token, retry seamlessly with OAuth
    if (!liveRes.ok && apiKey && oauthToken) {
      liveRes = await fetchPublicMarketMetrics(query, { accessToken: oauthToken });
    }

    if (liveRes.ok && liveRes.data) {
      marketPayload = liveRes.data;
      if (env?.DB) {
        try {
          await env.DB.prepare(
            `INSERT INTO idea_market_cache (cache_key, query, payload_json, fetched_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(cache_key) DO UPDATE SET
               query = excluded.query,
               payload_json = excluded.payload_json,
               fetched_at = excluded.fetched_at`
          )
            .bind(cacheKey, query, JSON.stringify(marketPayload), new Date().toISOString())
            .run();
        } catch {
          // Cache write failure is non-fatal
        }
      }
    }
  }

  const channelBaseline = await channelBaselinePromise;

  if (!marketPayload) {
    return {
      marketDataAvailable: false,
      query,
      marketSignal: null,
      channelBaseline,
    };
  }

  return {
    marketDataAvailable: true,
    query: marketPayload.query || query,
    marketSignal: {
      ...marketPayload,
      cached: fromCache,
      channelBaseline: channelBaseline || null,
    },
    channelBaseline,
  };
}
