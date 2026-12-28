import { callGroqJson } from "../lib/groq.js";
import { checkAiEntitlement } from "../lib/entitlements.js";
import { loadPlatformStatsForUser } from "./channel-analytics.js";
import {
  checkBurstAndRateLimit,
  getClientIp,
  jsonResponse,
  normalizeText,
  parseJsonBody,
  rateLimitHeaders,
} from "../lib/http.js";
import { logSecurityEvent } from "../lib/logger.js";

const REPLY_SCHEMA = {
  type: "json_schema",
  json_schema: {
    name: "assistant_reply",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["reply"],
      properties: {
        reply: { type: "string" },
      },
    },
  },
};

const BASE_SYSTEM_PROMPT = `You are the Post Pilot Creator Assistant — a concise, practical, channel-aware AI strategist inside Post Pilot.

YOUR SCOPE (STAY FOCUSED):
1. Post Pilot workflow:
   - Check Idea: live YouTube outlier analysis, market saturation, engagement curve, and A/B hook tests.
   - AI Edit & Timeline: drop raw clips/images/music for AI-directed cuts or tweak on the multi-track timeline.
   - Clip Videos: upload long VODs, paste YouTube URLs, or paste timestamps/.srt/.vtt transcripts to extract short clips.
   - Scripts: Script Director & scrolling Teleprompter.
   - Analytics: YouTube, Instagram, and Facebook metrics, Channel Notes, and Click-Any-Video AI Reviews.
   - Accounts & Flip-Publish: OAuth channel linking and 1-flip publishing.
2. Channel diagnostics ("What's missing in my videos?", top vs bottom comparison, next video ideas):
   - When CHANNEL SNAPSHOT data is provided, cite the creator's ACTUAL video titles, view/like/comment numbers, saved video reviews, and channel notes.
   - Clearly separate **observed data** (what the numbers & reviews actually show) from **hypotheses** (possible pacing/hook/packaging explanations not directly measured).
   - NEVER invent view counts, retention percentages, watch time, or CTR figures not in the snapshot.
   - When NO channel snapshot is available, state plainly that no connected channel stats were found yet (and invite them to link YouTube or Instagram in Accounts), while still giving practical general guidance.

Keep replies focused, concrete, and under 180 words unless they ask for a breakdown. Return strict JSON: {"reply": string}.`;

function scoreVideoForRank(v) {
  const views = Number(v?.views || 0);
  const likes = Number(v?.likes || 0);
  const comments = Number(v?.comments || 0);
  return views > 0 ? views : likes * 25 + comments * 60;
}

function trimVideoSummary(v) {
  return {
    id: v.id,
    title: String(v.title || "").slice(0, 90),
    views: Number(v.views || 0),
    likes: Number(v.likes || 0),
    comments: Number(v.comments || 0),
    publishedAt: String(v.publishedAt || "").slice(0, 10),
  };
}

async function buildCompactChannelContext(env, user) {
  if (!user?.id || !env?.DB) {
    return {
      connected: false,
      contextLabel: "General mode — sign in & connect a channel for tailored feedback",
      snapshot: null,
    };
  }

  try {
    const [platforms, noteRows, reviewRows] = await Promise.all([
      loadPlatformStatsForUser(env, user.id),
      env.DB.prepare(
        "SELECT platform, note_text FROM channel_notes WHERE user_id = ?"
      )
        .bind(user.id)
        .all(),
      env.DB.prepare(
        `SELECT platform, title, metrics_json, review_json, updated_at
         FROM video_reviews WHERE user_id = ? ORDER BY updated_at DESC LIMIT 3`
      )
        .bind(user.id)
        .all(),
    ]);

    const connectedNames = [];
    const activePlatforms = {};

    for (const key of ["youtube", "instagram", "facebook"]) {
      const p = platforms?.[key];
      if (!p || (!p.live && !p.connected)) continue;
      if (p.live) connectedNames.push(key === "youtube" ? "YouTube" : key === "instagram" ? "Instagram" : "Facebook");
      const sorted = [...(p.recentVideos || [])].sort(
        (a, b) => scoreVideoForRank(b) - scoreVideoForRank(a)
      );
      activePlatforms[key] = {
        handle: p.handle || "",
        live: Boolean(p.live),
        metrics: p.metrics || null,
        topVideos: sorted.slice(0, 5).map(trimVideoSummary),
        bottomVideos: sorted.slice(-5).reverse().map(trimVideoSummary),
      };
    }

    const notes = {};
    for (const n of noteRows?.results || []) {
      const txt = String(n?.note_text || "").trim().slice(0, 400);
      if (txt) notes[n.platform] = txt;
    }

    const recentReviews = (reviewRows?.results || []).map((r) => {
      let parsedRev = {};
      try {
        parsedRev = JSON.parse(r.review_json || "{}");
      } catch {
        parsedRev = {};
      }
      return {
        platform: r.platform,
        title: String(r.title || "").slice(0, 80),
        verdict: parsedRev.verdict || "",
        score: parsedRev.score || null,
        whatHeldItBack: Array.isArray(parsedRev.whatHeldItBack)
          ? parsedRev.whatHeldItBack.slice(0, 2)
          : [],
        nextAction: String(parsedRev.nextAction || "").slice(0, 140),
      };
    });

    const hasNotes = Object.keys(notes).length > 0;
    const hasData = connectedNames.length > 0 || recentReviews.length > 0 || hasNotes;

    if (!hasData) {
      return {
        connected: false,
        contextLabel: "General mode — connect a channel for tailored feedback",
        snapshot: null,
      };
    }

    const parts = [];
    if (connectedNames.length > 0) parts.push(`${connectedNames.join(" + ")} data`);
    if (hasNotes) parts.push("channel notes");
    if (recentReviews.length > 0) parts.push("saved reviews");

    let snapshot = {
      platforms: activePlatforms,
      channelNotes: notes,
      recentVideoReviews: recentReviews,
    };

    // Guard token budget (~9,000 chars max ≈ < 2,500 tokens)
    const serialized = JSON.stringify(snapshot);
    if (serialized.length > 9000) {
      snapshot = {
        platforms: Object.fromEntries(
          Object.entries(activePlatforms).map(([k, v]) => [
            k,
            { ...v, topVideos: v.topVideos.slice(0, 3), bottomVideos: v.bottomVideos.slice(0, 3) },
          ])
        ),
        channelNotes: notes,
        recentVideoReviews: recentReviews.slice(0, 2),
      };
    }

    return {
      connected: connectedNames.length > 0,
      contextLabel: `Using ${parts.join(" + ")}`,
      snapshot,
    };
  } catch {
    return {
      connected: false,
      contextLabel: "General mode — connect a channel for tailored feedback",
      snapshot: null,
    };
  }
}

export async function onRequestPost({ request, env }) {
  const ip = getClientIp(request, env);
  const rl = await checkBurstAndRateLimit(env, `assistant:${ip}`, {
    maxRequests: 30,
    windowSeconds: 60,
    burstMax: 6,
    burstSeconds: 10,
  });
  if (!rl.allowed) {
    await logSecurityEvent(env, {
      request,
      eventType: "rate_limit_hit",
      ip,
      route: "/api/assistant",
      outcome: "blocked",
    });
    return jsonResponse(
      { error: "Too many messages right now. Please wait a few seconds." },
      429,
      rateLimitHeaders(rl)
    );
  }

  const ent = await checkAiEntitlement(request, env, { feature: "assistant", requireAuth: false });
  if (!ent.ok) return ent.response;

  const body = await parseJsonBody(request, 128 * 1024);
  if (!body) return jsonResponse({ error: "Invalid JSON payload." }, 400);

  const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
  const cleaned = rawMessages
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-8)
    .map((m) => ({
      role: m.role,
      content: normalizeText(m.content, 1000),
    }))
    .filter((m) => m.content.length > 0);

  if (cleaned.length === 0) {
    return jsonResponse({ error: "Ask a question about Post Pilot or video creation." }, 400);
  }

  const channelCtx = await buildCompactChannelContext(env, ent.user);

  const transcript = cleaned
    .map((m) => `${m.role === "user" ? "Creator" : "Assistant"}: ${m.content}`)
    .join("\n");

  const userPrompt = JSON.stringify({
    channelSnapshotAvailable: Boolean(channelCtx.snapshot),
    channelSnapshot: channelCtx.snapshot,
    conversationHistory: transcript,
  });

  const models = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];
  for (let i = 0; i < models.length; i += 1) {
    try {
      const parsed = await callGroqJson(env, {
        model: models[i],
        system: BASE_SYSTEM_PROMPT,
        user: userPrompt,
        temperature: 0.45,
        timeoutMs: 18000,
        maxRetries: 1,
        responseFormat: REPLY_SCHEMA,
      });

      const reply = String(parsed?.reply || "").trim();
      if (!reply) {
        return jsonResponse({ error: "Empty assistant reply." }, 502);
      }
      return jsonResponse({
        reply,
        channelConnected: channelCtx.connected,
        contextLabel: channelCtx.contextLabel,
      });
    } catch (err) {
      if (i === models.length - 1) {
        return jsonResponse(
          { error: err?.message || "Assistant is busy right now. Try again shortly." },
          err?.status || 502
        );
      }
    }
  }

  return jsonResponse({ error: "Assistant is busy right now. Try again shortly." }, 502);
}
