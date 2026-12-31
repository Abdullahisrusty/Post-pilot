import { callGroqJson } from "../lib/groq.js";
import { checkAiEntitlement } from "../lib/entitlements.js";
import { analyzeIdeaMarket } from "../lib/youtubeMarket.js";
import {
  checkBurstAndRateLimit,
  getClientIp,
  jsonResponse,
  normalizeText,
  parseJsonBody,
  rateLimitHeaders,
} from "../lib/http.js";
import { logSecurityEvent } from "../lib/logger.js";

function normalizeVerdictAction(rawAction, rawVerdict) {
  const candidate = String(rawAction || "").trim().toLowerCase();
  if (candidate === "post" || candidate === "pivot" || candidate === "skip") {
    return candidate.charAt(0).toUpperCase() + candidate.slice(1);
  }
  const lead = String(rawVerdict || "").trim().toLowerCase();
  if (lead.startsWith("post")) return "Post";
  if (lead.startsWith("skip")) return "Skip";
  if (lead.startsWith("pivot")) return "Pivot";
  return "Pivot";
}

function normalizePivots(rawPivots) {
  if (!Array.isArray(rawPivots)) return [];
  return rawPivots
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const title = String(item.title || "").trim();
      const hook = String(item.hook || "").trim();
      const why = String(item.why || "").trim();
      if (!title && !hook) return null;
      return { title, hook, why };
    })
    .filter(Boolean)
    .slice(0, 3);
}

export async function onRequestPost({ request, env }) {
  const ip = getClientIp(request, env);
  let rl = { allowed: true };
  try {
    rl = await checkBurstAndRateLimit(env, `analyze:${ip}`, {
      maxRequests: 45,
      windowSeconds: 60,
      burstMax: 6,
      burstSeconds: 10,
    });
  } catch (err) {
    console.error("[analyze] rate-limit check failed:", err?.message || String(err));
  }
  if (!rl.allowed) {
    await logSecurityEvent(env, {
      request,
      eventType: "rate_limit_hit",
      ip,
      route: "/api/analyze",
      outcome: "blocked",
    });
    return jsonResponse({ error: "Rate limit exceeded. Try again shortly." }, 429, rateLimitHeaders(rl));
  }

  const body = await parseJsonBody(request, 64 * 1024);
  if (!body || typeof body !== "object") return jsonResponse({ error: "Bad JSON" }, 400);

  const { idea, usual_views, niche } = body;
  if (!idea || !String(idea).trim()) {
    return jsonResponse({ error: "Describe your post idea" }, 400);
  }

  let ent = { ok: true, user: null };
  try {
    ent = await checkAiEntitlement(request, env, { feature: "analyze", requireAuth: false });
  } catch (err) {
    console.error("[analyze] entitlement check failed:", err?.message || String(err));
  }
  if (!ent.ok) return ent.response;

  const trimmedIdea = normalizeText(idea, 2400);
  const trimmedNiche = niche ? normalizeText(niche, 120) : null;

  let marketCtx = {
    marketDataAvailable: false,
    query: "",
    marketSignal: null,
    channelBaseline: null,
  };
  try {
    marketCtx = await analyzeIdeaMarket(env, {
      idea: trimmedIdea,
      niche: trimmedNiche,
      user: ent.user,
    });
  } catch {
    // Graceful degradation when YouTube API / D1 cache is unavailable
  }

  const marketPromptContext = marketCtx.marketDataAvailable
    ? {
        search_query: marketCtx.marketSignal.query,
        sample_size: marketCtx.marketSignal.sampleSize,
        median_views: marketCtx.marketSignal.medianViews,
        avg_views: marketCtx.marketSignal.avgViews,
        saturation: marketCtx.marketSignal.saturation,
        saturation_reason: marketCtx.marketSignal.saturationReason,
        outliers: (marketCtx.marketSignal.outliers || []).map((o) => ({
          title: o.title,
          channel: o.channelTitle,
          views: o.views,
          subscribers: o.subscriberCount,
          outlier_multiplier: o.outlierMultiplier,
        })),
        top_competing_videos: (marketCtx.marketSignal.topVideos || []).map((v) => ({
          title: v.title,
          channel: v.channelTitle,
          views: v.views,
          subscribers: v.subscriberCount,
          outlier_multiplier: v.outlierMultiplier,
        })),
      }
    : null;

  const system = `You are a blunt, data-driven content strategist for short-video and YouTube creators.
1. Work out the creator's niche and tone. Use the niche they gave, or infer it from the idea.
2. Describe the music mood and style that suits the idea, and give 3 to 5 search words the creator can type into Instagram's audio tab to find matching sounds.
3. Never name a song as currently trending unless citing verified market data provided below. You may name evergreen styles or genres, and remind business accounts to stick to the commercial music library.
4. Say whether a filter or effect would help, and which kind.
5. STRICT GROUNDING RULE: When "market_context" or "channel_baseline" is provided, cite ONLY exact numbers, channel names, multipliers, and titles present inside them. NEVER invent view counts, subscriber counts, multipliers, or competing video titles.
6. Set "verdict_action" to strictly one of "Post", "Pivot", or "Skip". Start "verdict" with that choice (e.g., "Post — ...", "Pivot — ...", or "Skip — ...") and explain bluntly why based on the real outliers, market saturation, and the creator's channel baseline (if connected).
7. Always provide "title_hook_pivots": 3 sharper { "title", "hook", "why" } options designed to outperform the current competing search results (or sharpen the angle if market_context is null).
8. If "usual_views" OR "channel_baseline" is provided, calibrate "views_range": {"low","high","confidence","reason"} directly against those real numbers. If neither is provided, set "views_range" to null.
9. Say what is missing from the idea across hook, format, length, and caption in "missing" (be direct, not flattering).
Reply as JSON: {"niche","tone","music_mood","music_search_words":[],"filter_or_effects","missing":[],"views_range":{"low","high","confidence","reason"} or null,"verdict_action":"Post"|"Pivot"|"Skip","verdict","title_hook_pivots":[{"title","hook","why"}]}`;

  const userPayload = {
    idea: trimmedIdea,
    usual_views: usual_views || null,
    niche: trimmedNiche,
    market_context: marketPromptContext,
    channel_baseline: marketCtx.channelBaseline || null,
  };

  try {
    const parsed = await callGroqJson(env, { system, user: userPayload, temperature: 0.4 });
    const verdictAction = normalizeVerdictAction(parsed?.verdict_action, parsed?.verdict);
    const titleHookPivots = normalizePivots(parsed?.title_hook_pivots);

    return jsonResponse({
      ...parsed,
      verdict_action: verdictAction,
      title_hook_pivots: titleHookPivots,
      marketDataAvailable: marketCtx.marketDataAvailable,
      market_signal: marketCtx.marketSignal,
      channel_baseline: marketCtx.channelBaseline,
    });
  } catch (err) {
    return jsonResponse({ error: err.message || "AI request failed" }, err.status || 502);
  }
}
