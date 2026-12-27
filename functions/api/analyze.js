import { callGroqJson } from "../lib/groq.js";
import { checkAiEntitlement } from "../lib/entitlements.js";
import { checkRateLimit, getClientIp, jsonResponse, parseJsonBody, rateLimitHeaders } from "../lib/http.js";

export async function onRequestPost({ request, env }) {
  const rl = await checkRateLimit(env, `analyze:${getClientIp(request)}`, 45, 60);
  if (!rl.allowed) {
    return jsonResponse({ error: "Rate limit exceeded. Try again shortly." }, 429, rateLimitHeaders(rl));
  }

  const ent = await checkAiEntitlement(request, env, { feature: "analyze", requireAuth: false });
  if (!ent.ok) return ent.response;

  const body = await parseJsonBody(request);
  if (!body) return jsonResponse({ error: "Bad JSON" }, 400);

  const { idea, usual_views, niche } = body;
  if (!idea || !String(idea).trim()) {
    return jsonResponse({ error: "Describe your post idea" }, 400);
  }

  const system = `You are a blunt, honest content strategist for Indian short-video creators.
1. Work out the creator's niche and tone. Use the niche they gave, or infer it from the idea.
2. Describe the music mood and style that suits the idea, and give 3 to 5 search words the creator can type into Instagram's audio tab to find matching sounds.
3. You cannot see live trends, so never name a song as currently trending. You may name evergreen styles or genres.
4. Tell business accounts to use the commercial music library, since many trending tracks are not cleared for commercial use.
5. Say whether a filter or effect would help, and which kind.
6. If usual_views is given, give a views range for this post based on it, plus a confidence level (low/medium/high). If it is not given, set views_range to null. Never promise numbers.
7. Say what is missing from the idea: hook, format, length, caption. Be direct, not flattering.
Reply as JSON: {"niche","tone","music_mood","music_search_words":[],"filter_or_effects","missing":[],"views_range":{"low","high","confidence","reason"} or null,"verdict"}`;

  const user = { idea: String(idea).slice(0, 2400), usual_views: usual_views || null, niche: niche || null };

  try {
    const parsed = await callGroqJson(env, { system, user, temperature: 0.5 });
    return jsonResponse(parsed);
  } catch (err) {
    return jsonResponse({ error: err.message || "AI request failed" }, err.status || 502);
  }
}
