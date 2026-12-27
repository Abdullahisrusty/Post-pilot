import { callGroqJson } from "../lib/groq.js";
import { checkAiEntitlement } from "../lib/entitlements.js";
import { checkRateLimit, getClientIp, jsonResponse, parseJsonBody, rateLimitHeaders } from "../lib/http.js";

export async function onRequestPost({ request, env }) {
  const rl = await checkRateLimit(env, `editor-ai:${getClientIp(request)}`, 60, 60);
  if (!rl.allowed) {
    return jsonResponse({ error: "Rate limit exceeded." }, 429, rateLimitHeaders(rl));
  }

  const ent = await checkAiEntitlement(request, env, { feature: "editor_ai", requireAuth: true });
  if (!ent.ok) return ent.response;

  const body = await parseJsonBody(request);
  if (!body) return jsonResponse({ error: "Bad JSON" }, 400);

  const { action } = body;
  let system = "";
  let user = null;

  if (action === "command") {
    system = `You convert natural-language video editing commands into structured JSON actions for an in-browser CapCut-style editor.
Supported actions (return 1..5 in order):
- {"type":"set_aspect","aspectId":"9:16"|"4:5"|"1:1"|"16:9"}
- {"type":"apply_vibe","vibeId":"cinematic"|"hormozi"|"lofi"|"cyber"|"news"|"clean"}
- {"type":"set_filter","filterPreset":"original"|"crisp"|"warm"|"cool"|"noir"|"vibrant"|"teal_orange"|"kodak"|"moody"|"pastel"}
- {"type":"remove_silences"}
- {"type":"scene_cut"}
- {"type":"beat_sync"}
- {"type":"make_short","targetSec":15|30|60}
- {"type":"split_playhead"}
- {"type":"freeze_frame"}
- {"type":"auto_reframe","aspectId":"9:16"|"1:1"}
- {"type":"auto_duck"}
- {"type":"loudness_match"}
- {"type":"set_speed","speed":0.5|0.75|1|1.25|1.5|2}
- {"type":"reverse_clip","reversed":true|false}
- {"type":"add_transition","transitionType":"crossfade"|"dip-black"|"slide-left"|"zoom-in"|"wipe-right"|"flash"}
- {"type":"add_effect","effectType":"vignette"|"grain"|"bloom"|"glitch"|"chromatic"|"vhs"|"cinema_bars"}
- {"type":"add_text","text":string,"style":"pill"|"subtitle"|"outline"|"minimal"}
- {"type":"undo"}
Reply ONLY as JSON: {"summary": string, "actions": [...]}.`;
    user = { prompt: String(body.prompt || "").slice(0, 400), context: body.context || {} };
  } else if (action === "translate-captions") {
    system = `Translate the provided subtitle array to the targetLanguage naturally and concisely for short-form video captions. Preserve every id exactly.
Reply ONLY as JSON: {"captions":[{"id":string,"text":string}]}.`;
    user = {
      targetLanguage: String(body.targetLanguage || "Spanish"),
      captions: Array.isArray(body.captions) ? body.captions.slice(0, 80) : [],
    };
  } else if (action === "semantic-search") {
    system = `Match the user's semantic B-roll search query against the indexed video clips metadata & transcript snippets. Return matching clipIds ordered by relevance (up to 8).
Reply ONLY as JSON: {"matches":[{"clipId":string,"reason":string,"score":number}]}.`;
    user = {
      query: String(body.query || "").slice(0, 200),
      clips: Array.isArray(body.clips) ? body.clips.slice(0, 40) : [],
    };
  } else if (action === "generate-captions") {
    system = `Turn the provided speech segments or script notes into punchy 2-to-5-word short-form caption blocks aligned to the supplied startSec/endSec slots.
Reply ONLY as JSON: {"segments":[{"startSec":number,"endSec":number,"text":string}]}.`;
    user = {
      slots: Array.isArray(body.slots) ? body.slots.slice(0, 40) : [],
      topic: String(body.topic || "").slice(0, 600),
    };
  } else {
    return jsonResponse({ error: "Unknown editor AI action" }, 400);
  }

  try {
    const parsed = await callGroqJson(env, { system, user, temperature: 0.35 });
    return jsonResponse(parsed);
  } catch (err) {
    return jsonResponse({ error: err.message || "AI parse failed" }, err.status || 502);
  }
}
