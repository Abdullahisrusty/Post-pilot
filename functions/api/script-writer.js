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

const HOOK_ANGLES = ["Curiosity Gap", "Cold Open", "Contrarian", "Pattern Interrupt"];

function normalizeHooks(rawHooks, fallbackTopic = "") {
  const list = Array.isArray(rawHooks) ? rawHooks : [];
  const cleaned = list
    .map((h, idx) => {
      if (!h) return null;
      if (typeof h === "string") {
        return {
          id: `hook-${idx + 1}`,
          angle: HOOK_ANGLES[idx % HOOK_ANGLES.length],
          line: h.trim(),
          visualCue: "Tight eye-level framing with immediate kinetic movement",
          whyItWorks: "Opens tension in under 3 seconds without slow intro filler.",
        };
      }
      const line = String(h.line || "").trim();
      if (!line) return null;
      return {
        id: String(h.id || `hook-${idx + 1}`),
        angle: HOOK_ANGLES.includes(h.angle) ? h.angle : HOOK_ANGLES[idx % HOOK_ANGLES.length],
        line,
        visualCue: String(h.visualCue || "Show proof / contrast immediately on frame 1").trim(),
        whyItWorks: String(h.whyItWorks || "Creates an immediate open loop.").trim(),
      };
    })
    .filter(Boolean)
    .slice(0, 4);

  if (cleaned.length === 0 && fallbackTopic) {
    cleaned.push({
      id: "hook-1",
      angle: "Curiosity Gap",
      line: fallbackTopic.slice(0, 80),
      visualCue: "Start mid-action with bold 2-word title card",
      whyItWorks: "Direct subject entry stops scroll.",
    });
  }
  return cleaned;
}

function normalizeBeats(rawBeats, fallbackHook = "") {
  const list = Array.isArray(rawBeats) ? rawBeats : [];
  const cleaned = list
    .map((b, idx) => {
      if (!b || typeof b !== "object") return null;
      const spokenText = String(b.spokenText || "").trim();
      if (!spokenText) return null;
      return {
        id: String(b.id || `beat-${idx + 1}`),
        label: String(b.label || `Beat ${idx + 1}`).trim(),
        timeRange: String(b.timeRange || "").trim(),
        spokenText,
        voCue: String(b.voCue || "").trim(),
        visualCue: String(b.visualCue || "").trim(),
        sfxCue: String(b.sfxCue || "").trim(),
      };
    })
    .filter(Boolean)
    .slice(0, 8);

  if (cleaned.length === 0 && fallbackHook) {
    cleaned.push({
      id: "beat-1",
      label: "Hook",
      timeRange: "0:00–0:03",
      spokenText: fallbackHook,
      voCue: "Crisp, zero-hesitation opener",
      visualCue: "Close-up framing on movement",
      sfxCue: "Subtle whoosh on frame 1",
    });
  }
  return cleaned;
}

function normalizeBlueprint(raw, { topic, format, narrationStyle }) {
  const title = String(raw?.title || topic.slice(0, 64)).trim();
  const hooks = normalizeHooks(raw?.hooks, topic);
  const beats = normalizeBeats(raw?.beats, hooks[0]?.line || topic);

  if (beats.length > 0 && hooks[0]?.line && !beats[0].spokenText) {
    beats[0].spokenText = hooks[0].line;
  }

  const rawNarr = raw?.narration || {};
  const recommendedStyle = String(
    rawNarr.recommendedStyle || narrationStyle || "Conversational Breakdown"
  ).trim();
  const alternativeStyles = Array.isArray(rawNarr.alternativeStyles)
    ? rawNarr.alternativeStyles.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 5)
    : ["Calm Storytelling", "Fast Contrarian", "Documentary", "Punchy Educator"];

  const rawVo = raw?.voiceover || {};
  const targetWpm = Math.max(105, Math.min(200, Number(rawVo.targetWpm) || (format === "long" ? 142 : 155)));
  const pacingArc = Array.isArray(rawVo.pacingArc)
    ? rawVo.pacingArc
        .map((p) => ({
          phase: String(p?.phase || "").trim(),
          energy: String(p?.energy || "").trim(),
          note: String(p?.note || "").trim(),
        }))
        .filter((p) => p.phase || p.note)
        .slice(0, 4)
    : [];
  const micAndBreathTips = Array.isArray(rawVo.micAndBreathTips)
    ? rawVo.micAndBreathTips.map((t) => String(t || "").trim()).filter(Boolean).slice(0, 4)
    : [];

  const rawStory = raw?.storyline || {};
  const dropoffRisks = Array.isArray(rawStory.dropoffRisks)
    ? rawStory.dropoffRisks
        .map((d) => ({
          timestampHint: String(d?.timestampHint || "").trim(),
          risk: String(d?.risk || "").trim(),
          fix: String(d?.fix || "").trim(),
        }))
        .filter((d) => d.risk || d.fix)
        .slice(0, 4)
    : [];
  const patternInterrupts = Array.isArray(rawStory.patternInterrupts)
    ? rawStory.patternInterrupts.map((p) => String(p || "").trim()).filter(Boolean).slice(0, 5)
    : [];

  const rawProd = raw?.production || {};
  const brollChecklist = Array.isArray(rawProd.brollChecklist)
    ? rawProd.brollChecklist
        .map((item, idx) => ({
          id: String(item?.id || `broll-${idx + 1}`),
          shot: String(item?.shot || item || "").trim(),
          beatRef: String(item?.beatRef || "").trim(),
        }))
        .filter((item) => item.shot)
        .slice(0, 7)
    : [];
  const rawSound = rawProd.soundDesign || {};
  const sfxCues = Array.isArray(rawSound.sfxCues)
    ? rawSound.sfxCues
        .map((c) => ({
          moment: String(c?.moment || "").trim(),
          cue: String(c?.cue || "").trim(),
        }))
        .filter((c) => c.moment || c.cue)
        .slice(0, 5)
    : [];

  return {
    title,
    format,
    hooks,
    narration: {
      recommendedStyle,
      styleReason: String(rawNarr.styleReason || "Matches the topic stakes and viewer expectation.").trim(),
      alternativeStyles: alternativeStyles.includes(recommendedStyle)
        ? alternativeStyles
        : [recommendedStyle, ...alternativeStyles].slice(0, 5),
      deliveryNotes: String(rawNarr.deliveryNotes || "Keep sentences short and breathe between beats.").trim(),
    },
    voiceover: {
      styleLabel: String(rawVo.styleLabel || recommendedStyle).trim(),
      targetWpm,
      toneProfile: String(rawVo.toneProfile || "Clear, conversational, zero radio-announcer fluff").trim(),
      pacingArc,
      micAndBreathTips,
    },
    storyline: {
      arcType: String(rawStory.arcType || "Tension -> Proof -> Payoff").trim(),
      coreTension: String(rawStory.coreTension || "").trim(),
      estimatedDuration: String(rawStory.estimatedDuration || (format === "long" ? "6–8 min" : "35–45s")).trim(),
      dropoffRisks,
      patternInterrupts,
    },
    production: {
      visualStyle: String(rawProd.visualStyle || "Clean framing with intentional B-roll cutaways").trim(),
      brollChecklist,
      soundDesign: {
        musicVibe: String(rawSound.musicVibe || "Subtle rhythmic underscore").trim(),
        bpmRange: String(rawSound.bpmRange || "95–115 BPM").trim(),
        sfxCues,
      },
      editingRhythm: String(rawProd.editingRhythm || "Cut dead air tightly; shift framing every 2–4 seconds on Shorts.").trim(),
    },
    beats,
    // Backward-compatible flat fields for legacy consumers
    hookOptions: hooks.map((h) => h.line),
    script: beats.map((b) => b.spokenText).join("\n\n"),
  };
}

export async function onRequestPost({ request, env }) {
  const ip = getClientIp(request, env);
  const rl = await checkBurstAndRateLimit(env, `script:${ip}`, {
    maxRequests: 40,
    windowSeconds: 60,
    burstMax: 6,
    burstSeconds: 10,
  });
  if (!rl.allowed) {
    await logSecurityEvent(env, {
      request,
      eventType: "rate_limit_hit",
      ip,
      route: "/api/script-writer",
      outcome: "blocked",
    });
    return jsonResponse({ error: "Rate limit exceeded. Try again shortly." }, 429, rateLimitHeaders(rl));
  }

  const body = await parseJsonBody(request, 64 * 1024);
  if (!body) return jsonResponse({ error: "Bad JSON" }, 400);

  const mode = String(body.mode || "blueprint").trim().toLowerCase();
  const ent = await checkAiEntitlement(request, env, {
    feature: mode === "hooks_only" || mode === "rewrite_beat" ? "script_edit" : "script_writer",
    requireAuth: true,
  });
  if (!ent.ok) return ent.response;
  const topic = normalizeText(body.topic || "", 1200);
  const format = body.format === "long" ? "long" : "short";
  const narrationStyle = normalizeText(body.narrationStyle || body.tone || "", 80);
  const audience = normalizeText(body.audience || "", 160);
  const niche = normalizeText(body.niche || "", 100);
  const channelContext = normalizeText(body.channelContext || "", 300);

  if (mode === "hooks_only") {
    if (!topic) return jsonResponse({ error: "Topic is required to generate hooks." }, 400);
    const system = `You are a sharp video hook director. Generate 4 distinct, non-generic opening hooks specifically tailored to this exact topic.
Use these 4 angles once each: "Curiosity Gap", "Cold Open", "Contrarian", "Pattern Interrupt".
Rules: ZERO greetings ("Hey guys", "In this video"). Keep each line punchy (<= 14 words for short, <= 20 words for long). Include a concrete visualCue and concise whyItWorks.
Reply strictly as JSON: {"hooks":[{"id","angle","line","visualCue","whyItWorks"}]}`;
    try {
      const parsed = await callGroqJson(env, {
        system,
        user: {
          topic: topic.slice(0, 700),
          format,
          narrationStyle: narrationStyle || null,
          existingHooks: Array.isArray(body.existingHooks) ? body.existingHooks.slice(0, 6) : [],
        },
        temperature: 0.72,
      });
      return jsonResponse({ hooks: normalizeHooks(parsed?.hooks, topic) });
    } catch (err) {
      return jsonResponse({ error: err.message || "Could not generate hooks." }, err.status || 502);
    }
  }

  if (mode === "rewrite_beat") {
    const beat = body.beat;
    const action = String(body.action || "tighten").trim().toLowerCase();
    if (!beat || typeof beat !== "object" || !String(beat.spokenText || "").trim()) {
      return jsonResponse({ error: "Beat content is required." }, 400);
    }
    const actionGuide =
      action === "restyle"
        ? `Rewrite spokenText and voCue in the "${narrationStyle || "Punchy Documentary"}" narration style while keeping the core fact intact.`
        : action === "pattern_interrupt"
          ? "Inject a crisp mid-beat pattern interrupt (visual shift, contrast question, or sudden pause) to reset viewer retention."
          : "Tighten the phrasing by 25-35%—cut filler words, sharpen cadence, keep impact.";

    const system = `You are a concise script editor. ${actionGuide}
Reply strictly as JSON: {"beat":{"label","timeRange","spokenText","voCue","visualCue","sfxCue"}}`;
    try {
      const parsed = await callGroqJson(env, {
        system,
        user: {
          topic: topic.slice(0, 400),
          format,
          narrationStyle: narrationStyle || null,
          beat,
        },
        temperature: 0.55,
      });
      const b = parsed?.beat || parsed || {};
      return jsonResponse({
        beat: {
          id: beat.id,
          label: String(b.label || beat.label || "Beat").trim(),
          timeRange: String(b.timeRange || beat.timeRange || "").trim(),
          spokenText: String(b.spokenText || beat.spokenText).trim(),
          voCue: String(b.voCue || beat.voCue || "").trim(),
          visualCue: String(b.visualCue || beat.visualCue || "").trim(),
          sfxCue: String(b.sfxCue || beat.sfxCue || "").trim(),
        },
      });
    } catch (err) {
      return jsonResponse({ error: err.message || "Could not rewrite beat." }, err.status || 502);
    }
  }

  // Default: mode === "blueprint"
  if (!topic) {
    return jsonResponse({ error: "Enter a video topic or idea first." }, 400);
  }

  const targetSec = Number(body.targetSeconds) || (format === "long" ? 360 : 40);
  const beatRangeHint = format === "long" ? "5 to 7 modular story beats (with natural chapter flow)" : "4 to 5 tight modular beats";

  const system = `You are a calm, senior Video Script & Production Director. Build a complete, tailored production blueprint specifically for this creator's video (never generic filler).
Keep output concise and directly actionable:
1. "hooks": 4 tailored hooks using the 4 angles ["Curiosity Gap", "Cold Open", "Contrarian", "Pattern Interrupt"]. No "Hey guys" intros.
2. "narration": Pick the single best narration style for THIS exact topic ("recommendedStyle", "styleReason", 4 "alternativeStyles", and brief "deliveryNotes").
3. "voiceover": Concrete VO direction: "styleLabel", realistic integer "targetWpm" (125–175), "toneProfile", 3-step "pacingArc" ([{phase, energy, note}]), and 2-3 "micAndBreathTips".
4. "storyline": "arcType", "coreTension" (1 sentence), "estimatedDuration" (~${format === "long" ? "5–8 min" : `${Math.min(60, Math.max(20, targetSec))}s`}), 2-3 "dropoffRisks" ([{timestampHint, risk, fix}]), and 3 "patternInterrupts".
5. "production": "visualStyle", 4-5 specific "brollChecklist" items ([{id, shot, beatRef}]), "soundDesign" ({musicVibe, bpmRange, sfxCues: [{moment, cue}]}), and concise "editingRhythm".
6. "beats": ${beatRangeHint}. Beat 1 MUST have label "Hook" and spokenText matching hooks[0].line.

Reply strictly as valid JSON matching:
{
  "title": string,
  "hooks": [{"id","angle","line","visualCue","whyItWorks"}],
  "narration": {"recommendedStyle","styleReason","alternativeStyles":[string],"deliveryNotes"},
  "voiceover": {"styleLabel","targetWpm":number,"toneProfile","pacingArc":[{"phase","energy","note"}],"micAndBreathTips":[string]},
  "storyline": {"arcType","coreTension","estimatedDuration","dropoffRisks":[{"timestampHint","risk","fix"}],"patternInterrupts":[string]},
  "production": {"visualStyle","brollChecklist":[{"id","shot","beatRef"}],"soundDesign":{"musicVibe","bpmRange","sfxCues":[{"moment","cue"}]},"editingRhythm"},
  "beats": [{"id","label","timeRange","spokenText","voCue","visualCue","sfxCue"}]
}`;

  try {
    const parsed = await callGroqJson(env, {
      system,
      user: {
        topic: topic.slice(0, 1200),
        format,
        targetSeconds: format === "short" ? Math.min(60, Math.max(15, targetSec)) : targetSec,
        narrationStyle: narrationStyle || null,
        audience: audience || null,
        niche: niche || null,
        channelContext: channelContext || null,
      },
      temperature: 0.55,
    });

    return jsonResponse(normalizeBlueprint(parsed, { topic, format, narrationStyle }));
  } catch (err) {
    return jsonResponse({ error: err.message || "AI script director request failed." }, err.status || 502);
  }
}
