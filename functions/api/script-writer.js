import { callGroqJson } from "../lib/groq.js";
import { checkAiEntitlement } from "../lib/entitlements.js";
import { checkRateLimit, getClientIp, jsonResponse, parseJsonBody, rateLimitHeaders } from "../lib/http.js";

export async function onRequestPost({ request, env }) {
  const rl = await checkRateLimit(env, `script:${getClientIp(request)}`, 40, 60);
  if (!rl.allowed) {
    return jsonResponse({ error: "Rate limit exceeded. Try again shortly." }, 429, rateLimitHeaders(rl));
  }

  const ent = await checkAiEntitlement(request, env, { feature: "script_writer", requireAuth: true });
  if (!ent.ok) return ent.response;

  const body = await parseJsonBody(request);
  if (!body) return jsonResponse({ error: "Bad JSON" }, 400);

  const {
    topic = "",
    formatStyle = "Contrarian Myth Bust",
    platform = "Instagram Reels",
    targetSeconds = 30,
    tone = "Blunt & Direct",
    niche = "",
  } = body || {};

  const trimmedTopic = String(topic).trim();
  if (!trimmedTopic) {
    return jsonResponse({ error: "Enter a topic, trend, or video idea first." }, 400);
  }

  const clampedSeconds = Math.min(60, Math.max(15, Number(targetSeconds) || 30));
  const targetWords = Math.round((clampedSeconds * 150) / 60);

  const system = `You are a blunt, high-retention short-form video scriptwriter for Instagram Reels, YouTube Shorts, and Facebook Reels.
Write scripts modeled on breakout high-view video structures (pattern interrupts, immediate visual stakes, tight open loops, concrete specifics, and save/share-worthy payoffs).

Rules:
1. Give 3 distinct opening hookOptions. Every hook MUST be under 10 words so it speaks in <= 3 seconds, with ZERO slow greetings ("Hey guys", "Welcome back", "In this video").
2. Write the full spoken "script" at around ${targetWords} words (for ~${clampedSeconds}s at 150 WPM). Separate beats with blank lines so it reads cleanly in a teleprompter. Line 1 of the script must match hookOptions[0].
3. End with a natural, high-retention payoff or save/share trigger (or loop back into line 1 for Shorts).
4. Include 3 to 4 crisp "visualCues" (on-screen text, camera cut, or prop action at timestamps).
5. Include a punchy "caption" sized to avoid Instagram's 125-char fold cutoff when possible, and a 1-2 sentence "whyItGetsViews" explaining the retention/share trigger.
6. Never claim access to live platform trending charts; frame advice around proven high-retention video mechanics.

Reply strictly as JSON:
{
  "title": string,
  "hookOptions": [string, string, string],
  "script": string,
  "visualCues": [string],
  "caption": string,
  "whyItGetsViews": string
}`;

  try {
    const parsed = await callGroqJson(env, {
      system,
      user: {
        topic: trimmedTopic.slice(0, 1200),
        formatStyle,
        platform,
        targetSeconds: clampedSeconds,
        tone,
        niche: String(niche || "").trim() || null,
      },
      temperature: 0.65,
    });

    const hookOptions = Array.isArray(parsed.hookOptions)
      ? parsed.hookOptions.map((h) => String(h || "").trim()).filter(Boolean).slice(0, 3)
      : [];
    const visualCues = Array.isArray(parsed.visualCues)
      ? parsed.visualCues.map((v) => String(v || "").trim()).filter(Boolean).slice(0, 5)
      : [];

    return jsonResponse({
      title: String(parsed.title || trimmedTopic.slice(0, 56)),
      hookOptions,
      script: String(parsed.script || ""),
      visualCues,
      caption: String(parsed.caption || ""),
      whyItGetsViews: String(parsed.whyItGetsViews || ""),
    });
  } catch (err) {
    return jsonResponse({ error: err.message || "AI script writer request failed." }, err.status || 502);
  }
}
