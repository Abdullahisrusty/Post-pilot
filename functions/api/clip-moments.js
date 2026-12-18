const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" },
  });

function isYouTubeUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return (
      u.hostname.includes("youtube.com") ||
      u.hostname.includes("youtu.be")
    );
  } catch {
    return false;
  }
}

async function fetchYouTubeOEmbed(rawUrl) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(rawUrl)}&format=json`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    return {
      title: data.title || "",
      author: data.author_name || "",
      thumbnailUrl: data.thumbnail_url || "",
    };
  } catch {
    return null;
  }
}

function clampClips(clips, durationSeconds) {
  if (!Array.isArray(clips)) return [];
  const maxDur = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : null;

  return clips
    .map((c, idx) => {
      let start = Number(c.startSec);
      let end = Number(c.endSec);
      if (!Number.isFinite(start) || start < 0) start = idx * 35;
      if (!Number.isFinite(end) || end <= start) end = start + 30;
      if (maxDur !== null) {
        start = Math.min(Math.max(0, start), Math.max(0, maxDur - 5));
        end = Math.min(maxDur, Math.max(start + 5, end));
      }
      const score = Number(c.viralScore);
      return {
        title: String(c.title || `Clip ${idx + 1}`),
        startSec: Math.round(start),
        endSec: Math.round(end),
        viralScore: Number.isFinite(score) ? Math.min(99, Math.max(40, Math.round(score))) : 75,
        hookLine: String(c.hookLine || ""),
        whyItWorks: String(c.whyItWorks || ""),
        caption: String(c.caption || ""),
        platformFit: String(c.platformFit || "IG Reels & YT Shorts"),
      };
    })
    .slice(0, 6);
}

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Bad JSON" }, 400);
  }

  const {
    url = "",
    title = "",
    durationSeconds = 0,
    transcript = "",
    notes = "",
    niche = "",
    telemetryPeaks = [],
  } = body || {};

  const trimmedUrl = String(url).trim();
  const trimmedTranscript = String(transcript).trim();
  const trimmedNotes = String(notes).trim();
  const trimmedTitle = String(title).trim();

  if (!trimmedUrl && !trimmedTranscript && !trimmedNotes && !trimmedTitle && !durationSeconds) {
    return json(
      { error: "Provide a video file, URL, transcript, or topic notes to analyze." },
      400
    );
  }

  let oembed = null;
  if (trimmedUrl && isYouTubeUrl(trimmedUrl)) {
    oembed = await fetchYouTubeOEmbed(trimmedUrl);
  }

  const resolvedTitle = oembed?.title || trimmedTitle || trimmedUrl || "Long-form video";

  const system = `You are a blunt, expert short-form video editor and content strategist who turns long videos (podcasts, tutorials, vlogs, streams) into viral 15-55 second Reels, Shorts, and TikToks.
Analyze the provided video metadata, optional transcript/notes, and motion/audio peak timestamps.
Return 3 to 5 distinct, self-contained clippable short-form moments.
Rules:
1. If durationSeconds > 0, every startSec and endSec MUST lie within 0..durationSeconds, and each clip should ideally be 15 to 55 seconds long (unless the whole video is shorter).
2. If telemetryPeaks timestamps are provided without a transcript, align clip startSec just before strong visual/audio peaks so each clip opens with energy.
3. For each clip, write a punchy spoken hookLine (under 10 words) to open the clip, a blunt whyItWorks explanation, a ready-to-post caption, and a realistic viralScore (50-95).
4. Never fabricate claims of watching hidden video pixels; base reasoning strictly on the supplied title, transcript, notes, and peak telemetry.
Reply strictly as JSON:
{
  "videoTitle": string,
  "summary": string,
  "clips": [
    {
      "title": string,
      "startSec": number,
      "endSec": number,
      "viralScore": number,
      "hookLine": string,
      "whyItWorks": string,
      "caption": string,
      "platformFit": string
    }
  ]
}`;

  const userPayload = {
    url: trimmedUrl || null,
    title: resolvedTitle,
    author: oembed?.author || null,
    durationSeconds: Number(durationSeconds) || null,
    niche: String(niche || "").trim() || null,
    telemetryPeaks: Array.isArray(telemetryPeaks) ? telemetryPeaks.slice(0, 12) : [],
    transcript: trimmedTranscript ? trimmedTranscript.slice(0, 9000) : null,
    notes: trimmedNotes ? trimmedNotes.slice(0, 2000) : null,
  };

  if (!env.GROQ_API_KEY) {
    return json({ error: "Server AI key not configured." }, 500);
  }

  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model: "openai/gpt-oss-120b",
      temperature: 0.45,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: JSON.stringify(userPayload) },
      ],
    }),
  });

  if (!r.ok) {
    return json({ error: "AI clip analysis failed" }, 502);
  }

  const data = await r.json();
  try {
    const parsed = JSON.parse(data.choices[0].message.content);
    return json({
      videoTitle: parsed.videoTitle || resolvedTitle,
      author: oembed?.author || "",
      thumbnailUrl: oembed?.thumbnailUrl || "",
      summary: String(parsed.summary || ""),
      clips: clampClips(parsed.clips, Number(durationSeconds)),
    });
  } catch {
    return json({ error: "Bad AI output" }, 500);
  }
}
