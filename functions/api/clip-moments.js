import { callGroqJson } from "../lib/groq.js";
import { checkAiEntitlement } from "../lib/entitlements.js";
import {
  checkBurstAndRateLimit,
  getClientIp,
  jsonResponse,
  normalizeText,
  parseJsonBody,
  rateLimitHeaders,
  sanitizeUrl,
} from "../lib/http.js";
import { logSecurityEvent } from "../lib/logger.js";

function extractYouTubeVideoId(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.includes("youtu.be")) {
      return u.pathname.replace(/^\//, "").split("/")[0] || "";
    }
    if (u.hostname.includes("youtube.com")) {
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

async function fetchYouTubeOEmbed(rawUrl) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(rawUrl)}&format=json`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    return {
      title: data.title || "",
      author: data.author_name || "",
      thumbnailUrl: data.thumbnail_url || "",
    };
  } catch {
    return null;
  }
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

/**
 * Attempts to extract public timed captions & duration from a YouTube watch page.
 */
async function fetchYouTubeCaptions(videoId) {
  if (!videoId) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const pageRes = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, {
      signal: controller.signal,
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

    const xmlRes = await fetch(preferred.baseUrl, { signal: controller.signal });
    if (!xmlRes.ok) return { durationSeconds, transcript: "" };
    const xml = await xmlRes.text();

    const lines = [];
    const tagRe = /<text\s+start="([\d.]+)"[^>]*>([\s\S]*?)<\/text>/g;
    let m;
    while ((m = tagRe.exec(xml)) !== null) {
      const startSec = Math.round(Number(m[1]) || 0);
      const text = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, ""));
      if (text) {
        const mins = Math.floor(startSec / 60);
        const secs = String(startSec % 60).padStart(2, "0");
        lines.push(`[${mins}:${secs}] ${text}`);
      }
      if (lines.length >= 160) break;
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
      if (!Number.isFinite(end) || end <= start) end = start + 30;
      if (maxDur !== null) {
        start = Math.min(Math.max(0, start), Math.max(0, maxDur - 5));
        end = Math.min(maxDur, Math.max(start + 5, end));
      }
      const score = Number(c.viralScore);
      return {
        title: String(c.title || `Clip ${idx + 1}`),
        startSec: Math.round(start),
        endSec: Math.round(end),
        viralScore: Number.isFinite(score) ? Math.min(99, Math.max(40, Math.round(score))) : 75,
        hookLine: String(c.hookLine || ""),
        whyItWorks: String(c.whyItWorks || ""),
        caption: String(c.caption || ""),
        platformFit: String(c.platformFit || "IG Reels & YT Shorts"),
      };
    })
    .slice(0, 6);
}

export async function onRequestPost({ request, env }) {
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

  const body = await parseJsonBody(request, 128 * 1024);
  if (!body) return jsonResponse({ error: "Bad JSON" }, 400);

  const {
    url = "",
    title = "",
    durationSeconds = 0,
    transcript = "",
    notes = "",
    niche = "",
    telemetryPeaks = [],
  } = body || {};

  const trimmedUrl = sanitizeUrl(url, 400);
  let trimmedTranscript = normalizeText(transcript, 9000);
  const trimmedNotes = normalizeText(notes, 2000);
  const trimmedTitle = normalizeText(title, 200);

  if (!trimmedUrl && !trimmedTranscript && !trimmedNotes && !trimmedTitle && !durationSeconds) {
    return jsonResponse(
      { error: "Provide a video file, URL, transcript, or topic notes to analyze." },
      400
    );
  }

  let oembed = null;
  let extractedDur = Number(durationSeconds) || 0;
  const ytId = trimmedUrl ? extractYouTubeVideoId(trimmedUrl) : "";

  if (ytId) {
    const [oe, capInfo] = await Promise.all([
      fetchYouTubeOEmbed(trimmedUrl),
      trimmedTranscript ? Promise.resolve(null) : fetchYouTubeCaptions(ytId),
    ]);
    oembed = oe;
    if (capInfo) {
      if (!trimmedTranscript && capInfo.transcript) trimmedTranscript = capInfo.transcript;
      if (!extractedDur && capInfo.durationSeconds) extractedDur = capInfo.durationSeconds;
    }
  }

  const resolvedTitle = oembed?.title || trimmedTitle || trimmedUrl || "Long-form video";

  const system = `You are a blunt, expert short-form video editor and content strategist who turns long videos (podcasts, tutorials, vlogs, streams) into viral 15-55 second Reels, Shorts, and TikToks.
Analyze the provided video metadata, optional timestamped transcript/notes, and motion/audio peak timestamps.
Return 3 to 5 distinct, self-contained clippable short-form moments.
Rules:
1. If durationSeconds > 0, every startSec and endSec MUST lie within 0..durationSeconds, and each clip should ideally be 15 to 55 seconds long (unless the whole video is shorter).
2. If telemetryPeaks or timestamped transcript lines are provided, align clip startSec just before strong lines or visual/audio peaks.
3. For each clip, write a punchy spoken hookLine (under 10 words), a blunt whyItWorks explanation, a ready-to-post caption, and a realistic viralScore (50-95).
Reply strictly as JSON:
{
  "videoTitle": string,
  "summary": string,
  "clips": [
    {
      "title": string,
      "startSec": number,
      "endSec": number,
      "viralScore": number,
      "hookLine": string,
      "whyItWorks": string,
      "caption": string,
      "platformFit": string
    }
  ]
}`;

  const userPayload = {
    url: trimmedUrl || null,
    title: resolvedTitle,
    author: oembed?.author || null,
    durationSeconds: extractedDur || null,
    niche: String(niche || "").trim() || null,
    telemetryPeaks: Array.isArray(telemetryPeaks) ? telemetryPeaks.slice(0, 12) : [],
    transcript: trimmedTranscript ? trimmedTranscript.slice(0, 9000) : null,
    notes: trimmedNotes ? trimmedNotes.slice(0, 2000) : null,
  };

  try {
    const parsed = await callGroqJson(env, { system, user: userPayload, temperature: 0.45 });
    return jsonResponse({
      videoTitle: parsed.videoTitle || resolvedTitle,
      author: oembed?.author || "",
      thumbnailUrl: oembed?.thumbnailUrl || "",
      extractedDurationSeconds: extractedDur || 0,
      hasAutoTranscript: Boolean(ytId && trimmedTranscript),
      summary: String(parsed.summary || ""),
      clips: clampClips(parsed.clips, extractedDur),
    });
  } catch (err) {
    return jsonResponse({ error: err.message || "AI clip analysis failed" }, err.status || 502);
  }
}
