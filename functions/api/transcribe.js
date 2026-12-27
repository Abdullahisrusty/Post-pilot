import { checkAiEntitlement } from "../lib/entitlements.js";
import { getSessionUser } from "../lib/auth.js";
import { ensureD1Schema } from "../lib/db.js";
import {
  checkBurstAndRateLimit,
  getClientIp,
  jsonResponse,
  normalizeText,
  rateLimitHeaders,
} from "../lib/http.js";
import { logSecurityEvent } from "../lib/logger.js";

function roundTime(value) {
  return Number(Math.max(0, Number(value) || 0).toFixed(2));
}

function cleanTokenString(raw) {
  let s = String(raw || "")
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, " ")
    .replace(/[·•]+/g, " ")
    .replace(/_+/g, " ")
    .trim();
  if (/^[^\s-]+(-[^\s-]+){2,}$/.test(s) || /[:;,]-/.test(s)) {
    s = s.replace(/-+/g, " ");
  }
  return s.replace(/\s+/g, " ").trim();
}

function interpolateSegmentWords(text, segStart, segEnd, startIndex = 0) {
  const cleaned = cleanTokenString(text);
  const tokens = cleaned
    .split(/\s+/)
    .filter((t) => t && !/^[-–—.]+$/.test(t));
  if (tokens.length === 0) return [];

  const safeStart = roundTime(segStart);
  const minSpan = Math.max(0.25 * tokens.length, (Number(segEnd) || safeStart) - safeStart);
  const safeEnd = roundTime(Math.max(safeStart + 0.2, Number(segEnd) > safeStart ? Number(segEnd) : safeStart + minSpan));
  const step = (safeEnd - safeStart) / tokens.length;

  return tokens.map((token, idx) => {
    const start = roundTime(safeStart + idx * step);
    const end = roundTime(Math.max(start + 0.08, safeStart + (idx + 1) * step));
    return {
      id: `w-fb-${startIndex + idx}-${Math.round(start * 100)}`,
      word: token,
      start,
      end,
      startSec: start,
      endSec: end,
      deleted: false,
    };
  });
}

function normalizeWordsAndSegments(data) {
  const fullText = String(data?.text || "").trim();
  const duration = Number(data?.duration || 0);

  const rawSegments = Array.isArray(data?.segments)
    ? data.segments
        .map((s) => {
          const start = roundTime(s?.start ?? 0);
          const end = roundTime(Math.max(start + 0.2, s?.end ?? start + 1.5));
          return {
            start,
            end,
            startSec: start,
            endSec: end,
            text: String(s?.text || "").trim(),
          };
        })
        .filter((s) => s.text)
    : [];

  let words = Array.isArray(data?.words)
    ? data.words
        .flatMap((w, idx) => {
          const text = cleanTokenString(w?.word);
          if (!text || /^[-–—.]+$/.test(text)) return [];
          const start = roundTime(w?.start ?? 0);
          const end = roundTime(Math.max(start + 0.08, w?.end ?? start + 0.25));
          const subParts = text.split(/\s+/).filter((p) => p && !/^[-–—]+$/.test(p));
          if (subParts.length <= 1) {
            return [{
              id: `w-${idx}-${Math.round(start * 100)}`,
              word: subParts[0] || text,
              start,
              end,
              startSec: start,
              endSec: end,
              deleted: false,
            }];
          }
          const step = (end - start) / subParts.length;
          return subParts.map((part, pIdx) => {
            const ps = roundTime(start + pIdx * step);
            const pe = roundTime(Math.max(ps + 0.08, start + (pIdx + 1) * step));
            return {
              id: `w-${idx}-${pIdx}-${Math.round(ps * 100)}`,
              word: part,
              start: ps,
              end: pe,
              startSec: ps,
              endSec: pe,
              deleted: false,
            };
          });
        })
    : [];

  // Deterministic fallback: fill missing word-level timestamps for any segment lacking words
  if (rawSegments.length > 0) {
    const missingSegmentWords = [];
    for (const seg of rawSegments) {
      const hasWordInSeg = words.some((w) => {
        const mid = (w.start + w.end) / 2;
        return mid >= seg.start - 0.15 && mid <= seg.end + 0.15;
      });
      if (!hasWordInSeg) {
        missingSegmentWords.push(
          ...interpolateSegmentWords(seg.text, seg.start, seg.end, words.length + missingSegmentWords.length)
        );
      }
    }
    if (missingSegmentWords.length > 0) {
      words = [...words, ...missingSegmentWords].sort((a, b) => a.start - b.start);
    }
  } else if (words.length === 0 && fullText) {
    const fallbackEnd = duration > 0 ? duration : Math.max(2, fullText.split(/\s+/).length * 0.4);
    words = interpolateSegmentWords(fullText, 0, fallbackEnd, 0);
  }

  return {
    text: fullText,
    language: data?.language || "en",
    duration: roundTime(duration || words[words.length - 1]?.end || 0),
    segments: rawSegments,
    words,
  };
}

/**
 * Transcribes uploaded audio/WAV via Groq Whisper (`whisper-large-v3-turbo`), returning
 * word-level and segment-level timestamps for Auto Captions & Edit by Text.
 */
export async function onRequestPost({ request, env }) {
  if (!env?.GROQ_API_KEY) {
    return jsonResponse({ error: "Server AI key not configured." }, 503);
  }

  const ip = getClientIp(request, env);
  const rl = await checkBurstAndRateLimit(env, `transcribe:${ip}`, {
    maxRequests: 20,
    windowSeconds: 60,
    burstMax: 4,
    burstSeconds: 10,
  });
  if (!rl.allowed) {
    await logSecurityEvent(env, {
      request,
      eventType: "rate_limit_hit",
      ip,
      route: "/api/transcribe",
      outcome: "blocked",
    });
    return jsonResponse(
      { error: "Transcription rate limit reached. Try again shortly." },
      429,
      rateLimitHeaders(rl)
    );
  }

  await ensureD1Schema(env);
  const authUser = await getSessionUser(request, env);
  if (!authUser) {
    return jsonResponse(
      { error: "Sign in free to generate Auto Captions.", code: "auth_required", feature: "transcribe" },
      401
    );
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return jsonResponse({ error: "Send multipart/form-data containing an audio file." }, 400);
  }

  const file = formData.get("file");
  const language = normalizeText(formData.get("language") || "", 16);

  if (!file || typeof file === "string") {
    return jsonResponse({ error: "Missing audio file." }, 400);
  }

  if (file.size > 24 * 1024 * 1024) {
    return jsonResponse({ error: "Audio exceeds 24 MB upload limit." }, 413);
  }

  // 16kHz mono 16-bit PCM WAV = 32,000 bytes/sec
  const estimatedMinutes = Math.max(1, Math.min(15, Math.ceil(Math.max(0, file.size - 44) / 32000 / 60)));
  const ent = await checkAiEntitlement(request, env, {
    feature: "transcribe",
    requireAuth: true,
    units: estimatedMinutes,
  });
  if (!ent.ok) return ent.response;

  const upstreamForm = new FormData();
  upstreamForm.append("file", file, file.name || "audio.wav");
  upstreamForm.append("model", "whisper-large-v3-turbo");
  upstreamForm.append("response_format", "verbose_json");
  upstreamForm.append("timestamp_granularities[]", "word");
  upstreamForm.append("timestamp_granularities[]", "segment");
  if (language) {
    upstreamForm.append("language", language);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 32000);

  try {
    const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.GROQ_API_KEY}`,
      },
      body: upstreamForm,
      signal: controller.signal,
    });

    if (res.status === 429) {
      return jsonResponse(
        { error: "Whisper transcription rate limit reached. Wait a moment and retry." },
        429
      );
    }

    if (!res.ok) {
      const msg = await res.text().catch(() => "");
      return jsonResponse(
        { error: msg ? `Transcription failed: ${msg.slice(0, 140)}` : "Transcription service error." },
        502
      );
    }

    const data = await res.json();
    return jsonResponse(normalizeWordsAndSegments(data));
  } catch (err) {
    if (err.name === "AbortError") {
      return jsonResponse({ error: "Transcription timed out." }, 504);
    }
    return jsonResponse({ error: "Failed to transcribe audio." }, 500);
  } finally {
    clearTimeout(timer);
  }
}
