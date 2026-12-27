import { callGroqJson } from "../lib/groq.js";
import { checkAiEntitlement } from "../lib/entitlements.js";
import {
  checkBurstAndRateLimit,
  getClientIp,
  jsonResponse,
  normalizeText,
  parseJsonBody,
  rateLimitHeaders,
} from "../lib/http.js";
import { logSecurityEvent } from "../lib/logger.js";

/**
 * Generates context-accurate video titles, description, and hashtags strictly grounded
 * in the uploaded video's actual Whisper audio transcript, filename, telemetry, and user notes.
 */
export async function onRequestPost({ request, env }) {
  const ip = getClientIp(request, env);
  const rl = await checkBurstAndRateLimit(env, `vmeta:${ip}`, {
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
      route: "/api/video-metadata",
      outcome: "blocked",
    });
    return jsonResponse(
      { error: "Rate limit exceeded. Try again in a moment." },
      429,
      rateLimitHeaders(rl)
    );
  }

  const ent = await checkAiEntitlement(request, env, { feature: "video_metadata", requireAuth: true });
  if (!ent.ok) return ent.response;

  const body = await parseJsonBody(request, 256 * 1024);
  if (!body) return jsonResponse({ error: "Invalid JSON payload." }, 400);

  const transcript = normalizeText(body.transcript || "", 3500);
  const fileName = normalizeText(body.fileName || "", 180);
  const currentTitle = normalizeText(body.currentTitle || "", 180);
  const currentDescription = normalizeText(body.currentDescription || "", 800);
  const userHint = normalizeText(body.userHint || "", 400);
  const durationFormatted = normalizeText(body.durationFormatted || "", 32);
  const aspectLabel = normalizeText(body.aspectLabel || "", 32);

  // Clean filename tokens so names like "gta6-hack-doc-0s-37s.webm" yield clear semantic cues
  const cleanedFileHint = fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\b\d+s\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!transcript && !cleanedFileHint && !currentTitle && !currentDescription && !userHint) {
    return jsonResponse(
      {
        error:
          "Upload a video with audio or type a quick 2-3 word topic hint (e.g. 'GTA 6 leak') so AI knows what your video is about.",
      },
      400
    );
  }

  const system = `You write high-CTR, accurate video titles and descriptions for YouTube Shorts, Instagram Reels, and YouTube videos.

CRITICAL ACCURACY RULES:
1. Stay 100% faithful to the actual subject in the provided audio transcript, user hint, filename cues, and draft title/description.
2. NEVER invent unrelated topics, finance examples, ₹10,000/$10,000 claims, or generic "Myth Busted" templates. If the video is about GTA 6, gaming, vlogging, coding, cooking, or a documentary clip, every single title and the description MUST be specifically about that exact subject and the details spoken in the transcript.
3. Return:
   - "detectedTopic": A concise 3-8 word summary of what you detected the video is actually about (e.g. "GTA 6 leak & hacker documentary breakdown").
   - "titles": Exactly 4 distinct, natural, clickable titles (under 70 chars each):
     1) High-curiosity hook title grounded in a specific detail from the video
     2) Punchy documentary / story-driven title
     3) Clean search-friendly / clear subject title
     4) Bold Short / Reel scroll-stopper title
   - "description": A crisp 2-3 sentence ready-to-publish description summarizing the actual video hook + 4 relevant hashtags at the end.

Reply strictly as JSON:
{
  "detectedTopic": string,
  "titles": [string, string, string, string],
  "description": string
}`;

  try {
    const parsed = await callGroqJson(env, {
      system,
      user: {
        spokenAudioTranscript: transcript || null,
        userTopicHint: userHint || null,
        videoFileNameCue: cleanedFileHint || null,
        existingTitleDraft: currentTitle || null,
        existingDescriptionDraft: currentDescription || null,
        duration: durationFormatted || null,
        aspectRatio: aspectLabel || null,
      },
      temperature: 0.5,
    });

    const titles = Array.isArray(parsed?.titles)
      ? parsed.titles.map((t) => String(t || "").trim()).filter(Boolean).slice(0, 4)
      : [];

    return jsonResponse({
      detectedTopic: String(parsed?.detectedTopic || cleanedFileHint || currentTitle || "Video content").trim(),
      titles,
      description: String(parsed?.description || "").trim(),
      usedTranscript: Boolean(transcript),
    });
  } catch (err) {
    return jsonResponse(
      { error: err.message || "Could not generate video title suggestions." },
      err.status || 502
    );
  }
}
