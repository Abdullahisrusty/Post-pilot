import { edgeCacheFetchJson } from "../lib/cache.js";
import { callGroqJson } from "../lib/groq.js";
import { checkAiEntitlement } from "../lib/entitlements.js";
import { getValidAccessToken } from "../lib/oauthTokens.js";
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

const ALLOWED_VOD_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
  "twitch.tv",
  "www.twitch.tv",
  "kick.com",
  "www.kick.com",
]);

const CLIP_MOMENTS_SCHEMA = {
  type: "json_schema",
  json_schema: {
    name: "clip_moments_plan",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["videoTitle", "summary", "clips"],
      properties: {
        videoTitle: { type: "string" },
        summary: { type: "string" },
        clips: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: [
              "title",
              "startSec",
              "endSec",
              "score",
              "clipType",
              "hookLine",
              "whyItWorks",
              "caption",
              "platformFit",
            ],
            properties: {
              title: { type: "string" },
              startSec: { type: "number" },
              endSec: { type: "number" },
              score: { type: "number" },
              clipType: {
                type: "string",
                enum: ["hook", "story", "reaction", "takeaway", "debate"],
              },
              hookLine: { type: "string" },
              whyItWorks: { type: "string" },
              caption: { type: "string" },
              platformFit: { type: "string" },
            },
          },
        },
      },
    },
  },
};

function isIpLiteralOrPrivateHost(hostname) {
  const h = String(hostname || "").toLowerCase().trim();
  if (!h) return true;
  if (
    h === "localhost" ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    h.includes(":")
  ) {
    return true;
  }
  // Block IPv4 dotted quads & integer/hex IP literals
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || /^(0x[0-9a-f]+|\d+)$/i.test(h)) {
    return true;
  }
  return false;
}

/**
 * Strict SSRF guard: accepts ONLY https:// URLs on explicit creator VOD platforms.
 */
function validateAllowedVodUrl(rawUrl) {
  const clean = String(rawUrl || "").trim().slice(0, 450);
  if (!clean) return { ok: false, reason: "empty" };
  let parsed;
  try {
    parsed = new URL(clean);
  } catch {
    return { ok: false, reason: "Invalid URL format." };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, reason: "Only HTTPS URLs are allowed." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: "URL credentials are not allowed." };
  }
  const host = parsed.hostname.toLowerCase();
  if (isIpLiteralOrPrivateHost(host) || !ALLOWED_VOD_HOSTS.has(host)) {
    return {
      ok: false,
      reason: "Supported VOD links: youtube.com, youtu.be, twitch.tv, and kick.com.",
    };
  }
  return { ok: true, url: parsed.toString(), host };
}

function extractYouTubeVideoId(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    if (host === "youtu.be") {
      return u.pathname.replace(/^\//, "").split("/")[0] || "";
    }
    if (host === "youtube.com" || host === "www.youtube.com" || host === "m.youtube.com") {
      const v = u.searchParams.get("v");
      if (v) return v;
      const parts = u.pathname.split("/").filter(Boolean);
      const idx = parts.findIndex((p) => p === "shorts" || p === "embed" || p === "live");
      if (idx >= 0 && parts[idx + 1]) return parts[idx + 1];
    }
  } catch {
    return "";
  }
  return "";
}

function parseIso8601Duration(iso) {
  const m = String(iso || "").match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!m) return 0;
  return (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0);
}

function parseChaptersFromDescription(desc) {
  const lines = String(desc || "").split(/\r?\n/);
  const chapters = [];
  for (const line of lines) {
    const m = line.match(/(?:^|\s)(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:\s+[-–—:]?\s*|\s+)(.+)$/);
    if (!m) continue;
    const h = Number(m[1] || 0);
    const min = Number(m[2] || 0);
    const s = Number(m[3] || 0);
    const label = String(m[4] || "").trim().slice(0, 90);
    if (!label) continue;
    chapters.push({ timeSec: h * 3600 + min * 60 + s, label });
    if (chapters.length >= 25) break;
  }
  return chapters;
}

async function fetchYouTubeDataMetadata(env, user, videoId) {
  if (!videoId) return null;
  let apiKey = String(env?.YOUTUBE_API_KEY || "").trim();
  let bearerToken = "";

  if (!apiKey && env?.DB && user?.id) {
    const conn = await env.DB.prepare(
      "SELECT * FROM platform_connections WHERE user_id = ? AND platform = 'youtube'"
    )
      .bind(user.id)
      .first();
    if (conn) {
      const tokRes = await getValidAccessToken(env, conn);
      if (tokRes?.ok) bearerToken = tokRes.token;
    }
  }
  if (!apiKey && !bearerToken) return null;

  const endpoint = `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&id=${encodeURIComponent(
    videoId
  )}${apiKey ? `&key=${encodeURIComponent(apiKey)}` : ""}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(endpoint, {
      signal: controller.signal,
      redirect: "manual",
      headers: bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {},
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const item = data?.items?.[0];
    if (!item) return null;
    const desc = String(item.snippet?.description || "");
    return {
      title: String(item.snippet?.title || "").slice(0, 180),
      author: String(item.snippet?.channelTitle || "").slice(0, 100),
      thumbnailUrl:
        item.snippet?.thumbnails?.high?.url || item.snippet?.thumbnails?.medium?.url || "",
      durationSeconds: parseIso8601Duration(item.contentDetails?.duration),
      chapters: parseChaptersFromDescription(desc),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchYouTubeOEmbed(rawUrl) {
  const cleanEndpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(rawUrl)}&format=json`;
  return edgeCacheFetchJson(cleanEndpoint, 3600, async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(cleanEndpoint, { signal: controller.signal, redirect: "manual" });
      if (!res.ok) return null;
      const data = await res.json();
      return {
        title: String(data.title || "").slice(0, 180),
        author: String(data.author_name || "").slice(0, 100),
        thumbnailUrl: String(data.thumbnail_url || ""),
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  });
}

function decodeHtmlEntities(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchYouTubeCaptions(videoId) {
  if (!videoId) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const pageRes = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, {
      signal: controller.signal,
      redirect: "manual",
      headers: { "Accept-Language": "en-US,en;q=0.9" },
    });
    if (!pageRes.ok) return null;
    const html = await pageRes.text();

    let durationSeconds = 0;
    const durMatch = html.match(/"lengthSeconds"\s*:\s*"(\d+)"/);
    if (durMatch) durationSeconds = Number(durMatch[1]) || 0;

    const capMatch = html.match(/"captionTracks"\s*:\s*(\[[^\]]+\])/);
    if (!capMatch) return { durationSeconds, transcript: "" };

    const tracks = JSON.parse(capMatch[1]);
    const preferred =
      tracks.find((t) => String(t.languageCode || "").startsWith("en") && !t.kind) ||
      tracks.find((t) => String(t.languageCode || "").startsWith("en")) ||
      tracks[0];
    if (!preferred?.baseUrl) return { durationSeconds, transcript: "" };

    // Verify caption host belongs strictly to youtube.com / googlevideo.com
    const capParsed = new URL(preferred.baseUrl);
    if (
      capParsed.protocol !== "https:" ||
      (!capParsed.hostname.endsWith(".youtube.com") && !capParsed.hostname.endsWith(".googlevideo.com"))
    ) {
      return { durationSeconds, transcript: "" };
    }

    const xmlRes = await fetch(capParsed.toString(), { signal: controller.signal, redirect: "manual" });
    if (!xmlRes.ok) return { durationSeconds, transcript: "" };
    const xml = await xmlRes.text();

    const lines = [];
    const tagRe = /<text\s+start="([\d.]+)"[^>]*>([\s\S]*?)<\/text>/g;
    let m;
    while ((m = tagRe.exec(xml)) !== null) {
      const startSec = Math.round(Number(m[1]) || 0);
      const text = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, ""));
      if (text) {
        const hrs = Math.floor(startSec / 3600);
        const mins = Math.floor((startSec % 3600) / 60);
        const secs = String(startSec % 60).padStart(2, "0");
        const ts = hrs > 0 ? `${hrs}:${String(mins).padStart(2, "0")}:${secs}` : `${mins}:${secs}`;
        lines.push(`[${ts}] ${text}`);
      }
      if (lines.length >= 180) break;
    }

    return {
      durationSeconds,
      transcript: lines.join("\n"),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function clampClips(clips, durationSeconds) {
  if (!Array.isArray(clips)) return [];
  const maxDur = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : null;

  return clips
    .map((c, idx) => {
      let start = Number(c.startSec);
      let end = Number(c.endSec);
      if (!Number.isFinite(start) || start < 0) start = idx * 35;
      if (!Number.isFinite(end) || end <= start) end = start + 35;
      if (maxDur !== null) {
        start = Math.min(Math.max(0, start), Math.max(0, maxDur - 5));
        end = Math.min(maxDur, Math.max(start + 5, end));
      }
      const rawScore = Number(c.score ?? c.viralScore);
      const score = Number.isFinite(rawScore) ? Math.min(99, Math.max(30, Math.round(rawScore))) : 75;
      const clipType = ["hook", "story", "reaction", "takeaway", "debate"].includes(c.clipType)
        ? c.clipType
        : "hook";
      return {
        title: String(c.title || `Moment ${idx + 1}`).slice(0, 90),
        startSec: Math.round(start),
        endSec: Math.round(end),
        score,
        viralScore: score,
        clipType,
        hookLine: String(c.hookLine || "").slice(0, 140),
        whyItWorks: String(c.whyItWorks || "").slice(0, 220),
        caption: String(c.caption || "").slice(0, 200),
        platformFit: String(c.platformFit || "IG Reels & YT Shorts").slice(0, 60),
      };
    })
    .slice(0, 10);
}

export async function onRequestPost({ request, env }) {
  if (!isTrustedOrigin(request, env)) {
    return jsonResponse({ error: "Untrusted origin." }, 403);
  }
  const ip = getClientIp(request, env);
  const rl = await checkBurstAndRateLimit(env, `clip:${ip}`, {
    maxRequests: 40,
    windowSeconds: 60,
    burstMax: 6,
    burstSeconds: 10,
  });
  if (!rl.allowed) {
    await logSecurityEvent(env, {
      request,
      eventType: "rate_limit_hit",
      ip,
      route: "/api/clip-moments",
      outcome: "blocked",
    });
    return jsonResponse({ error: "Rate limit exceeded. Try again shortly." }, 429, rateLimitHeaders(rl));
  }

  const ent = await checkAiEntitlement(request, env, { feature: "clip_moments", requireAuth: true });
  if (!ent.ok) return ent.response;

  const body = await parseJsonBody(request, 256 * 1024);
  if (!body) return jsonResponse({ error: "Bad JSON" }, 400);

  const {
    url = "",
    title = "",
    durationSeconds = 0,
    chapters = [],
    transcriptChunks = [],
    transcript = "",
    notes = "",
    niche = "",
    telemetryPeaks = [],
  } = body || {};

  let validatedUrl = "";
  let urlPlatformHost = "";
  if (String(url || "").trim()) {
    const check = validateAllowedVodUrl(url);
    if (!check.ok) {
      return jsonResponse({ error: check.reason }, 400);
    }
    validatedUrl = check.url;
    urlPlatformHost = check.host;
  }

  const compactChunks = Array.isArray(transcriptChunks)
    ? transcriptChunks
        .slice(0, 75)
        .map((ch) => ({
          startSec: Math.max(0, Math.round(Number(ch?.startSec) || 0)),
          text: normalizeText(ch?.text || "", 260),
        }))
        .filter((c) => c.text)
    : [];

  let trimmedTranscript = normalizeText(transcript, 10000);
  const trimmedNotes = normalizeText(notes, 1600);
  const trimmedTitle = normalizeText(title, 200);
  const cleanedChapters = Array.isArray(chapters)
    ? chapters
        .slice(0, 25)
        .map((ch) => ({
          timeSec: Math.max(0, Math.round(Number(ch?.timeSec) || 0)),
          label: normalizeText(ch?.label || "", 90),
        }))
        .filter((c) => c.label)
    : [];

  if (
    !validatedUrl &&
    compactChunks.length === 0 &&
    !trimmedTranscript &&
    !trimmedNotes &&
    !trimmedTitle &&
    !durationSeconds
  ) {
    return jsonResponse(
      { error: "Provide a video file, allowed VOD URL, or transcript/.srt/.vtt to analyze." },
      400
    );
  }

  let ytMeta = null;
  let oembed = null;
  let extractedDur = Math.max(0, Math.round(Number(durationSeconds) || 0));
  const ytId = validatedUrl ? extractYouTubeVideoId(validatedUrl) : "";

  if (ytId) {
    const [apiMeta, oe, capInfo] = await Promise.all([
      fetchYouTubeDataMetadata(env, ent.user, ytId),
      fetchYouTubeOEmbed(validatedUrl),
      !trimmedTranscript && compactChunks.length === 0
        ? fetchYouTubeCaptions(ytId)
        : Promise.resolve(null),
    ]);
    ytMeta = apiMeta;
    oembed = oe;
    if (ytMeta?.durationSeconds && !extractedDur) {
      extractedDur = ytMeta.durationSeconds;
    }
    if (capInfo) {
      if (!trimmedTranscript && capInfo.transcript) trimmedTranscript = capInfo.transcript;
      if (!extractedDur && capInfo.durationSeconds) extractedDur = capInfo.durationSeconds;
    }
  }

  const allChapters =
    cleanedChapters.length > 0 ? cleanedChapters : ytMeta?.chapters || [];
  const resolvedTitle =
    ytMeta?.title || oembed?.title || trimmedTitle || validatedUrl || "Long-form video";

  const systemPrompt = `You are an expert short-form clip director finding the highest-retention standalone Reels, Shorts, and TikTok moments from long videos, podcasts, or livestreams.
Rules:
1. Return 5 to 10 distinct clippable moments (or fewer only if the video is under 2 minutes).
2. If durationSeconds > 0, every startSec and endSec MUST stay within 0..durationSeconds. Ideal clip length: 18–58 seconds.
3. Align startSec precisely with timestamps from transcriptChunks, timestamped lines, chapters, or telemetryPeaks.
4. Classify each moment cleanly as clipType: "hook" | "story" | "reaction" | "takeaway" | "debate", with score 1..100, a punchy hookLine, whyItWorks, and caption.`;

  const userPayload = JSON.stringify({
    url: validatedUrl || null,
    platformHost: urlPlatformHost || null,
    title: resolvedTitle,
    author: ytMeta?.author || oembed?.author || null,
    durationSeconds: extractedDur || null,
    niche: normalizeText(niche || "", 100) || null,
    chapters: allChapters,
    telemetryPeaks: Array.isArray(telemetryPeaks) ? telemetryPeaks.slice(0, 12) : [],
    transcriptChunks: compactChunks.length > 0 ? compactChunks : null,
    transcript: compactChunks.length === 0 && trimmedTranscript ? trimmedTranscript.slice(0, 9500) : null,
    notes: trimmedNotes || null,
  });

  const models = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];
  for (let i = 0; i < models.length; i += 1) {
    try {
      const parsed = await callGroqJson(env, {
        model: models[i],
        system: systemPrompt,
        user: userPayload,
        temperature: 0.4,
        timeoutMs: 18000,
        maxRetries: 1,
        responseFormat: CLIP_MOMENTS_SCHEMA,
      });

      return jsonResponse({
        videoTitle: parsed.videoTitle || resolvedTitle,
        author: ytMeta?.author || oembed?.author || "",
        thumbnailUrl: ytMeta?.thumbnailUrl || oembed?.thumbnailUrl || "",
        extractedDurationSeconds: extractedDur || 0,
        chapters: allChapters,
        hasAutoTranscript: Boolean((ytId && trimmedTranscript) || compactChunks.length > 0),
        summary: String(parsed.summary || ""),
        clips: clampClips(parsed.clips, extractedDur),
      });
    } catch (err) {
      if (i === models.length - 1) {
        return jsonResponse({ error: err?.message || "AI clip analysis failed" }, err?.status || 502);
      }
    }
  }

  return jsonResponse({ error: "AI clip analysis failed" }, 502);
}
