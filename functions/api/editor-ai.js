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

export async function onRequestPost({ request, env }) {
  const ip = getClientIp(request, env);
  const rl = await checkBurstAndRateLimit(env, `editor-ai:${ip}`, {
    maxRequests: 60,
    windowSeconds: 60,
    burstMax: 8,
    burstSeconds: 10,
  });
  if (!rl.allowed) {
    await logSecurityEvent(env, {
      request,
      eventType: "rate_limit_hit",
      ip,
      route: "/api/editor-ai",
      outcome: "blocked",
    });
    return jsonResponse(
      { error: "AI request limit reached. Wait a few seconds and try again." },
      429,
      rateLimitHeaders(rl)
    );
  }

  const ent = await checkAiEntitlement(request, env, { feature: "editor_ai", requireAuth: true });
  if (!ent.ok) return ent.response;

  const body = await parseJsonBody(request, 128 * 1024);
  if (!body) return jsonResponse({ error: "Bad JSON" }, 400);

  const action = normalizeText(body.action || "", 40);
  let system = "";
  let user = null;

  if (action === "command") {
    system = `You convert natural-language video editing requests into structured JSON actions for an in-browser creator video editor.
Supported actions (return 1..5 in order):
- {"type":"set_aspect","aspectId":"original"|"9:16"|"4:5"|"1:1"|"16:9"}
- {"type":"apply_vibe","vibeId":"cinematic"|"hormozi"|"lofi"|"cyber"|"news"}
- {"type":"set_filter","filterId":"original"|"crisp"|"warm"|"cool"|"noir"|"vibrant"|"teal_orange"|"kodak"|"moody"|"pastel"}
- {"type":"remove_silences","sensitivity":"tight"|"balanced"|"gentle"}
- {"type":"enable_captions","styleId":"shorts-pop"|"shorts-pill"|"karaoke"|"single-punch"|"minimal-studio"|"editorial","highlightColor":"#FACC15"|"#22C55E"|"#EF4444"|"#38BDF8"|"#FFFFFF"}
- {"type":"make_short","targetSec":15|30|60}
- {"type":"split_playhead"}
- {"type":"open_crop"}
- {"type":"mute_video","muted":true|false}
- {"type":"set_speed","speed":0.5|0.75|1|1.25|1.5|2}
- {"type":"add_transition","transitionType":"dissolve"|"blur-dissolve"|"dip-black"|"dip-white"|"slide-left"|"zoom-in"|"wipe-right"}
- {"type":"add_text","text":string,"style":"pill"|"subtitle"|"outline"|"minimal"}
- {"type":"auto_reframe","aspectId":"9:16"|"1:1"}
- {"type":"auto_duck"}
- {"type":"open_tool","tool":"audio"|"captions"|"text"|"overlay"|"ratio"|"filters"|"ai_cut"}
- {"type":"undo"}
- {"type":"redo"}
- {"type":"export_video"}
Reply ONLY as JSON: {"summary": string, "actions": [...]}.`;
    user = { prompt: normalizeText(body.prompt || "", 400), context: body.context || {} };
  } else if (action === "translate-captions") {
    system = `Translate the provided subtitle array to the targetLanguage naturally and concisely for short-form video captions. Preserve every id exactly.
Reply ONLY as JSON: {"captions":[{"id":string,"text":string}]}.`;
    user = {
      targetLanguage: normalizeText(body.targetLanguage || "Spanish", 40),
      captions: Array.isArray(body.captions) ? body.captions.slice(0, 80) : [],
    };
  } else if (action === "semantic-search") {
    system = `Match the user's semantic B-roll search query against the indexed video clips metadata & transcript snippets. Return matching clipIds ordered by relevance (up to 8).
Reply ONLY as JSON: {"matches":[{"clipId":string,"reason":string,"score":number}]}.`;
    user = {
      query: normalizeText(body.query || "", 200),
      clips: Array.isArray(body.clips) ? body.clips.slice(0, 40) : [],
    };
  } else if (action === "generate-captions") {
    system = `Turn the provided speech segments or script notes into punchy 2-to-5-word short-form caption blocks aligned to the supplied startSec/endSec slots.
Reply ONLY as JSON: {"segments":[{"startSec":number,"endSec":number,"text":string}]}.`;
    user = {
      slots: Array.isArray(body.slots) ? body.slots.slice(0, 40) : [],
      topic: normalizeText(body.topic || "", 600),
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
