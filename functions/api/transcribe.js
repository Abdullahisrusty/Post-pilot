import { checkAiEntitlement } from "../lib/entitlements.js";
import { checkRateLimit, getClientIp, jsonResponse, rateLimitHeaders } from "../lib/http.js";

/**
 * Transcribes uploaded audio/WAV via Groq Whisper (`whisper-large-v3-turbo`), returning
 * word-level and phrase-level timestamps for Auto Captions & Edit by Text.
 */
export async function onRequestPost({ request, env }) {
  if (!env?.GROQ_API_KEY) {
    return jsonResponse({ error: "Server AI key not configured." }, 503);
  }

  const rl = await checkRateLimit(env, `transcribe:${getClientIp(request)}`, 20, 60);
  if (!rl.allowed) {
    return jsonResponse(
      { error: "Transcription rate limit reached. Try again shortly." },
      429,
      rateLimitHeaders(rl)
    );
  }

  const ent = await checkAiEntitlement(request, env, { feature: "transcribe", requireAuth: true });
  if (!ent.ok) return ent.response;

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return jsonResponse({ error: "Send multipart/form-data containing an audio file." }, 400);
  }

  const file = formData.get("file");
  const language = String(formData.get("language") || "").trim();

  if (!file || typeof file === "string") {
    return jsonResponse({ error: "Missing audio file." }, 400);
  }

  if (file.size > 24 * 1024 * 1024) {
    return jsonResponse({ error: "Audio exceeds 24 MB upload limit." }, 413);
  }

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
  const timer = setTimeout(() => controller.abort(), 30000);

  try {
    const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.GROQ_API_KEY}`,
      },
      body: upstreamForm,
      signal: controller.signal,
    });

    if (!res.ok) {
      const msg = await res.text().catch(() => "");
      return jsonResponse(
        { error: msg ? `Transcription failed: ${msg.slice(0, 140)}` : "Transcription service error." },
        502
      );
    }

    const data = await res.json();
    const words = Array.isArray(data.words)
      ? data.words.map((w, idx) => ({
          id: `w-${idx}-${Math.round((w.start || 0) * 100)}`,
          word: String(w.word || "").trim(),
          startSec: Number((w.start ?? 0).toFixed(2)),
          endSec: Number((w.end ?? (w.start ?? 0) + 0.25).toFixed(2)),
          deleted: false,
        })).filter((w) => w.word)
      : [];

    const segments = Array.isArray(data.segments)
      ? data.segments.map((s) => ({
          startSec: Number((s.start ?? 0).toFixed(2)),
          endSec: Number((s.end ?? (s.start ?? 0) + 1.5).toFixed(2)),
          text: String(s.text || "").trim(),
        })).filter((s) => s.text)
      : [];

    return jsonResponse({
      text: String(data.text || "").trim(),
      language: data.language || "en",
      duration: Number(data.duration || 0),
      words,
      segments,
    });
  } catch (err) {
    if (err.name === "AbortError") {
      return jsonResponse({ error: "Transcription timed out." }, 504);
    }
    return jsonResponse({ error: "Failed to transcribe audio." }, 500);
  } finally {
    clearTimeout(timer);
  }
}
