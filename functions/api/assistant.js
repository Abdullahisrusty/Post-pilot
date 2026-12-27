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

const SYSTEM_PROMPT = `You are the Post Pilot Creator Assistant — a concise, practical AI guide built directly inside the Post Pilot web app.

YOUR SCOPE (STAY FOCUSED):
1. Post Pilot navigation & features:
   - Check Idea (Free): Type an idea or upload a video to watch a live engagement chart with drop-off callouts, flip the chart for improvement notes, test hooks, and run A/B hook comparisons.
   - Clip Videos: Upload a long video or paste a YouTube link to detect high-energy viral moments and cut vertical Shorts/Reels.
   - Edit Videos: Clean Studio Hardware video editor with named aspect ratios (9:16 Vertical, 16:9 Landscape, 4:5 Portrait, 1:1 Square), top sliding mode switcher (Clips · Edit · Viral Cuts · Captions · Export), dark #0D1015 color-accurate preview monitor, context-aware inspector, magnetic multi-track timeline, and pull-out Beat CD-ROM music tray.
   - Your Videos: Organize uploads under Your YouTube Videos, Your Instagram Videos, and Your Facebook Videos; click any video to analyze what's missing or auto-generate titles & descriptions.
   - Publish Studio: Flip physical tinted-glass pages from YouTube -> Instagram -> Facebook to publish with platform-native titles, thumbnails, and captions.
   - Scripts & Teleprompter: Generate hooks/scripts from viral patterns and record hands-free using the scrolling spotlight Teleprompter.
   - Calendar: Drag and schedule video uploads across the month.
   - Analytics: View YouTube Channel, Instagram Profile, and Facebook Page analytics.
   - Accounts: Connect YouTube, Instagram, and Facebook for 1-click publishing & live profile stats.
2. Content creation, Reels, Shorts, YouTube & Facebook video growth:
   - 3-second visual/spoken hooks, retention pacing, cutting dead air, framing/lighting, aspect ratios, thumbnails, captions, audio loudness, and monetization/consistency strategies.

STRICT RULE:
If the user asks about something unrelated to Post Pilot or creating/growing videos & Reels, briefly steer them back to Post Pilot or content creation. Keep replies friendly, crisp, actionable, and under 140 words unless they ask for details.

Always return strict JSON with exactly one key: {"reply": "your helpful answer here"}`;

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
    .slice(-10)
    .map((m) => ({
      role: m.role,
      content: normalizeText(m.content, 1200),
    }))
    .filter((m) => m.content.length > 0);

  if (cleaned.length === 0) {
    return jsonResponse({ error: "Ask a question about Post Pilot or video creation." }, 400);
  }

  try {
    const transcript = cleaned
      .map((m) => `${m.role === "user" ? "Creator" : "Assistant"}: ${m.content}`)
      .join("\n");

    const parsed = await callGroqJson(env, {
      system: SYSTEM_PROMPT,
      user: `Conversation so far:\n${transcript}\n\nRespond to the Creator's latest message as JSON {"reply": "..."}.`,
      temperature: 0.5,
      timeoutMs: 18000,
    });

    const reply = String(parsed?.reply || "").trim();
    if (!reply) {
      return jsonResponse({ error: "Empty assistant reply." }, 502);
    }
    return jsonResponse({ reply });
  } catch (err) {
    return jsonResponse(
      { error: err?.message || "Assistant is busy right now. Try again shortly." },
      err?.status || 502
    );
  }
}
