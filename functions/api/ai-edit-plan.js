import { callGroqJson } from "../lib/groq.js";
import { checkAiEntitlement } from "../lib/entitlements.js";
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

const MAX_VIDEOS = 8;
const MAX_IMAGES = 16;
const MAX_PROMPT_CHARS = 800;

const AI_EDIT_PLAN_SCHEMA = {
  type: "json_schema",
  json_schema: {
    name: "ai_edit_plan",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: [
        "aspectId",
        "framingMode",
        "summary",
        "estimatedDurationSec",
        "segments",
        "imagePlacements",
        "stickers",
        "textOverlays",
        "captions",
        "filter",
        "music",
      ],
      properties: {
        aspectId: {
          type: "string",
          enum: ["9:16", "16:9", "1:1", "4:5", "original"],
        },
        framingMode: {
          type: "string",
          enum: ["fit-blur", "fit-matte", "fill-center", "fill-focus"],
        },
        summary: { type: "string" },
        estimatedDurationSec: { type: "number" },
        segments: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: [
              "sourceId",
              "kind",
              "startSec",
              "endSec",
              "speed",
              "label",
              "transitionIn",
              "transitionDurationSec",
              "imageMotion",
              "muteAudio",
            ],
            properties: {
              sourceId: { type: "string" },
              kind: { type: "string", enum: ["video", "image"] },
              startSec: { type: "number" },
              endSec: { type: "number" },
              speed: { type: "number" },
              label: { type: "string" },
              transitionIn: {
                type: "string",
                enum: [
                  "none",
                  "dissolve",
                  "blur-dissolve",
                  "dip-black",
                  "dip-white",
                  "slide-left",
                  "zoom-in",
                  "wipe-right",
                ],
              },
              transitionDurationSec: { type: "number" },
              imageMotion: { type: "string", enum: ["none", "zoom-in", "zoom-out"] },
              muteAudio: { type: "boolean" },
            },
          },
        },
        imagePlacements: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: [
              "assetId",
              "role",
              "startSec",
              "endSec",
              "xPct",
              "yPct",
              "scale",
              "opacity",
              "borderRadius",
              "fit",
            ],
            properties: {
              assetId: { type: "string" },
              role: { type: "string", enum: ["overlay", "background"] },
              startSec: { type: "number" },
              endSec: { type: "number" },
              xPct: { type: "number" },
              yPct: { type: "number" },
              scale: { type: "number" },
              opacity: { type: "number" },
              borderRadius: { type: "number" },
              fit: { type: "string", enum: ["contain", "cover"] },
            },
          },
        },
        stickers: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["presetId", "startSec", "endSec", "xPct", "yPct", "scale"],
            properties: {
              presetId: {
                type: "string",
                enum: ["fire", "100", "arrow", "star", "boom", "check"],
              },
              startSec: { type: "number" },
              endSec: { type: "number" },
              xPct: { type: "number" },
              yPct: { type: "number" },
              scale: { type: "number" },
            },
          },
        },
        textOverlays: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["text", "style", "startSec", "endSec", "xPct", "yPct", "scale"],
            properties: {
              text: { type: "string" },
              style: { type: "string", enum: ["pill", "subtitle", "outline", "minimal"] },
              startSec: { type: "number" },
              endSec: { type: "number" },
              xPct: { type: "number" },
              yPct: { type: "number" },
              scale: { type: "number" },
            },
          },
        },
        captions: {
          type: "object",
          additionalProperties: false,
          required: ["enabled", "styleId", "position", "wordsPerLine"],
          properties: {
            enabled: { type: "boolean" },
            styleId: {
              type: "string",
              enum: [
                "shorts-pop",
                "shorts-pill",
                "karaoke",
                "single-punch",
                "minimal-studio",
                "editorial",
              ],
            },
            position: { type: "string", enum: ["top", "center", "bottom"] },
            wordsPerLine: { type: "number" },
          },
        },
        filter: {
          type: "object",
          additionalProperties: false,
          required: ["presetId", "brightness", "contrast", "saturate"],
          properties: {
            presetId: {
              type: "string",
              enum: [
                "original",
                "crisp",
                "warm",
                "cool",
                "noir",
                "vibrant",
                "teal_orange",
                "kodak",
                "moody",
                "pastel",
              ],
            },
            brightness: { type: "number" },
            contrast: { type: "number" },
            saturate: { type: "number" },
          },
        },
        music: {
          type: "object",
          additionalProperties: false,
          required: [
            "useMusic",
            "volume",
            "duckUnderSpeech",
            "duckVolume",
            "fadeInSec",
            "fadeOutSec",
          ],
          properties: {
            useMusic: { type: "boolean" },
            volume: { type: "number" },
            duckUnderSpeech: { type: "boolean" },
            duckVolume: { type: "number" },
            fadeInSec: { type: "number" },
            fadeOutSec: { type: "number" },
          },
        },
      },
    },
  },
};

function sanitizeAssetInputs(body) {
  const videos = (Array.isArray(body?.videos) ? body.videos : [])
    .slice(0, MAX_VIDEOS)
    .map((v) => ({
      id: normalizeText(v?.id || "", 80),
      name: normalizeText(v?.name || "Clip", 80),
      label: normalizeText(v?.label || "", 60),
      durationSec: Math.max(0.5, Math.min(7200, Number(v?.durationSec) || 5)),
      width: Math.max(120, Math.min(7680, Number(v?.width) || 1280)),
      height: Math.max(120, Math.min(7680, Number(v?.height) || 720)),
      speechSummary: Array.isArray(v?.speechSummary)
        ? v.speechSummary.slice(0, 20).map((s) => ({
            t0: Number(s?.t0 || 0),
            t1: Number(s?.t1 || 0),
            text: normalizeText(s?.text || "", 120),
          }))
        : [],
      pauses: Array.isArray(v?.pauses)
        ? v.pauses.slice(0, 12).map((p) => ({
            s: Number(p?.s || 0),
            e: Number(p?.e || 0),
          }))
        : [],
    }))
    .filter((v) => v.id);

  const images = (Array.isArray(body?.images) ? body.images : [])
    .slice(0, MAX_IMAGES)
    .map((img) => ({
      id: normalizeText(img?.id || "", 80),
      name: normalizeText(img?.name || "Image", 80),
      label: normalizeText(img?.label || "", 60),
      intendedRole: normalizeText(img?.intendedRole || "auto", 20),
      width: Math.max(64, Math.min(7680, Number(img?.width) || 1080)),
      height: Math.max(64, Math.min(7680, Number(img?.height) || 1080)),
    }))
    .filter((img) => img.id);

  return { videos, images };
}

function buildCompactPlannerPayload(body, assets) {
  const recipeId = normalizeText(body?.recipeId || "", 40);
  const prompt = normalizeText(body?.prompt || "", MAX_PROMPT_CHARS);
  const music = body?.music
    ? {
        name: normalizeText(body.music.name || "Music", 80),
        durationSec: Math.max(1, Math.min(1800, Number(body.music.durationSec) || 30)),
      }
    : null;

  // Enforce strict compact payload budget (< ~14k chars so Groq prompt tokens stay well below limits)
  const serializedVideos = assets.videos.map((v) => ({
    ...v,
    speechSummary: v.speechSummary.slice(0, 14),
  }));

  return JSON.stringify({
    recipeId: recipeId || "custom",
    userRequest: prompt || "Create a tight, engaging creator cut using my clips and assets.",
    videos: serializedVideos,
    images: assets.images,
    music,
    builtinStickerIds: ["fire", "100", "arrow", "star", "boom", "check"],
  });
}

export async function onRequestPost({ request, env }) {
  const startedAt = Date.now();
  if (!isTrustedOrigin(request, env)) {
    return jsonResponse({ error: "Untrusted request origin." }, 403);
  }

  const ip = getClientIp(request, env);
  const ipRl = await checkBurstAndRateLimit(env, `ai-edit-plan:ip:${ip}`, {
    maxRequests: 30,
    windowSeconds: 60,
    burstMax: 5,
    burstSeconds: 10,
  });
  if (!ipRl.allowed) {
    await logSecurityEvent(env, {
      request,
      eventType: "rate_limit_hit",
      ip,
      route: "/api/ai-edit-plan",
      outcome: "blocked",
    });
    return jsonResponse(
      { error: "Too many AI plan requests. Wait a few seconds and retry." },
      429,
      rateLimitHeaders(ipRl)
    );
  }

  const ent = await checkAiEntitlement(request, env, { feature: "ai_edit_plan", requireAuth: true });
  if (!ent.ok) return ent.response;

  const userRl = await checkBurstAndRateLimit(env, `ai-edit-plan:u:${ent.user.id}`, {
    maxRequests: 25,
    windowSeconds: 60,
    burstMax: 4,
    burstSeconds: 10,
  });
  if (!userRl.allowed) {
    return jsonResponse(
      { error: "Too many AI plan requests. Wait a few seconds and retry." },
      429,
      rateLimitHeaders(userRl)
    );
  }

  const body = await parseJsonBody(request, 256 * 1024);
  if (!body) return jsonResponse({ error: "Invalid JSON request body." }, 400);

  const assets = sanitizeAssetInputs(body);
  if (assets.videos.length === 0 && assets.images.length === 0) {
    return jsonResponse({ error: "Add at least one video or image asset to plan an edit." }, 400);
  }

  const systemPrompt = `You are GritReach AI's Senior Video Director. Convert raw creator assets (videos with spoken timestamps/pauses, tagged images, optional music) plus a recipe or plain-English instruction into a tight, editable timeline JSON plan.
Rules:
1. NEVER invent asset IDs. Only use exact sourceId values from "videos" or "images", and assetId values from "images".
2. Only add segments referencing uploaded videos (kind="video") or images with intendedRole "slide" or "auto" suitable as standalone visual beats (kind="image", 1.8s..4s).
3. Cut dead pauses indicated in "pauses" unless user wants full unedited length; lead with the strongest spoken hook in the first 3 seconds. Keep clip startSec/endSec within 0..durationSec.
4. Images with intendedRole="background" go in imagePlacements with role="background" (0..totalTimelineSec). Logos/screenshots/intendedRole="overlay" go in imagePlacements with role="overlay" and non-overlapping startSec..endSec windows (xPct/yPct within 15..85, scale 0.25..1.2).
5. Sticker presetId MUST be from ["fire","100","arrow","star","boom","check"] only when helpful. No TTS or voice generation.
6. Set captions.enabled=true by default unless the user says "no captions". Set music.useMusic=true when "music" is provided, with duckUnderSpeech=true and duckVolume around 0.22..0.32.`;

  const userPayload = buildCompactPlannerPayload(body, assets);
  const models = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];

  for (let i = 0; i < models.length; i += 1) {
    const model = models[i];
    try {
      const plan = await callGroqJson(env, {
        model,
        system: systemPrompt,
        user: userPayload,
        temperature: 0.3,
        maxTokens: 2800,
        timeoutMs: 18000,
        maxRetries: 1,
        responseFormat: AI_EDIT_PLAN_SCHEMA,
      });

      await logSecurityEvent(env, {
        request,
        eventType: "ai_edit_plan_ok",
        userId: ent.user.id,
        ip,
        route: "/api/ai-edit-plan",
        outcome: "success",
        meta: {
          model,
          videos: assets.videos.length,
          images: assets.images.length,
          durationMs: Date.now() - startedAt,
        },
      });

      return jsonResponse({
        ok: true,
        fallbackToLocal: false,
        modelUsed: model,
        plan,
      });
    } catch (err) {
      const isLast = i === models.length - 1;
      await logSecurityEvent(env, {
        request,
        eventType: "ai_edit_plan_fallback",
        userId: ent.user.id,
        ip,
        route: "/api/ai-edit-plan",
        outcome: isLast ? "fallback_local" : "retry_model",
        meta: {
          model,
          status: Number(err?.status) || 500,
          durationMs: Date.now() - startedAt,
        },
      });
      if (!isLast) continue;

      return jsonResponse({
        ok: true,
        fallbackToLocal: true,
        reason: Number(err?.status) === 429 ? "rate_limited" : "ai_unavailable",
      });
    }
  }

  return jsonResponse({ ok: true, fallbackToLocal: true, reason: "ai_unavailable" });
}
