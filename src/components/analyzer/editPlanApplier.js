import {
  DEFAULT_AUTO_CAPTIONS_CONFIG,
} from "./captionPresets.js";
import { getEffectiveTransitionDuration, normalizeTransitionIn } from "./transitions.js";
import {
  FILTER_PRESETS,
  STICKER_PRESETS,
  TEXT_STYLES,
} from "./videoEditorEngine.js";

const BASE_CLIP_DEFAULTS = {
  speed: 1,
  speedRamp: "none",
  speedZones: [],
  reversed: false,
  isStillFrame: false,
  stillDuration: 2,
  stillDataUrl: "",
  imageMotion: "none",
  volume: 1,
  eqBass: 0,
  eqMid: 0,
  eqTreble: 0,
  noiseReduction: false,
  loudnessNorm: false,
  fitMode: "crop",
  maskType: "none",
  blendMode: "source-over",
  zoom: 1,
  scale: 1,
  xPct: 50,
  yPct: 50,
  offsetX: 0,
  offsetY: 0,
  rotation: 0,
  flipH: false,
  flipV: false,
  opacity: 1,
  shadow: false,
  cropLeft: 0,
  cropRight: 0,
  cropTop: 0,
  cropBottom: 0,
  videoCrop: { x: 0, y: 0, width: 1, height: 1, aspectPreset: "free" },
  videoLayout: "full",
  videoCornerRadius: 0,
  fadeIn: false,
  fadeOut: false,
  transitionIn: { type: "none", duration: 0.45, durationSec: 0.45, easing: "smooth", audioCrossfade: true },
  filterPreset: "original",
  brightness: 100,
  contrast: 100,
  saturate: 100,
  warmth: 0,
  hue: 0,
  effects: [],
  audioReactive: { band: "none", target: "zoom", amount: 0.45 },
  chromaKey: { enabled: false, color: "#00b140", tolerance: 0.32, softness: 0.12 },
  bgRemove: { enabled: false, tolerance: 0.24 },
  keyframes: [],
  autoReframeTrack: [],
  faceBlurTrack: [],
  faceBlurEnabled: false,
  motionScores: [],
};

const VALID_ASPECTS = new Set(["original", "16:9", "9:16", "1:1", "4:5"]);
const VALID_FRAMING = new Set(["fit-blur", "fit-matte", "fill-center", "fill-focus"]);

function clamp(val, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function parseRequestedDurationSec(promptText) {
  const txt = String(promptText || "").toLowerCase();
  if (!txt) return null;
  const minMatch = txt.match(/\b(\d+(?:\.\d+)?)\s*(?:min|mins|minute|minutes)\b/);
  if (minMatch) {
    const v = Number(minMatch[1]) * 60;
    if (Number.isFinite(v) && v >= 2 && v <= 3600) return v;
  }
  const secMatch = txt.match(/\b(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)\b/);
  if (secMatch) {
    const v = Number(secMatch[1]);
    if (Number.isFinite(v) && v >= 2 && v <= 3600) return v;
  }
  return null;
}

/**
 * Normalizes any clip (video or image slide) so AI-built timeline entries match
 * probeVideoFile / probeImageFileAsClip 100% identically.
 */
export function normalizeEditorClip(raw, { index = 0, timelineStart = 0 } = {}) {
  const isImage = raw?.mediaType === "image";
  const resolvedUrl = String(raw?.objectUrl || raw?.url || raw?.src || "");
  const sourceDuration = isImage
    ? Math.max(0.5, Number(raw?.sourceDuration || raw?.duration) || 60)
    : Math.max(0.25, Number(raw?.sourceDuration || raw?.duration) || 5);
  const rawTrimStart = clamp(raw?.trimStart ?? 0, 0, Math.max(0, sourceDuration - 0.25));
  const rawTrimEnd = clamp(
    raw?.trimEnd ?? (isImage ? raw?.imageDuration || 3 : sourceDuration),
    Math.min(sourceDuration, rawTrimStart + 0.25),
    sourceDuration
  );
  const safeSpeed = isImage ? 1 : Number(clamp(raw?.speed ?? 1, 0.25, 4.0).toFixed(2));
  const safeFilmstrip =
    Array.isArray(raw?.filmstrip) && raw.filmstrip.length > 0
      ? raw.filmstrip
      : Array.isArray(raw?.thumbnails) && raw.thumbnails.length > 0
        ? raw.thumbnails
        : raw?.thumbnailUrl
          ? [raw.thumbnailUrl]
          : isImage && resolvedUrl
            ? [resolvedUrl]
            : [];

  return {
    ...BASE_CLIP_DEFAULTS,
    ...raw,
    id: raw?.id || `clip-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
    file: raw?.file || null,
    name: raw?.name || (isImage ? "Image Slide" : "Video Clip"),
    mediaType: isImage ? "image" : "video",
    objectUrl: resolvedUrl,
    url: resolvedUrl,
    src: resolvedUrl,
    duration: Number(sourceDuration.toFixed(2)),
    sourceDuration: Number(sourceDuration.toFixed(2)),
    trimStart: Number(rawTrimStart.toFixed(2)),
    trimEnd: Number(rawTrimEnd.toFixed(2)),
    timelineStart: Number(Math.max(0, timelineStart).toFixed(2)),
    speed: safeSpeed,
    volume: isImage ? 0 : clamp(raw?.volume ?? 1, 0, 1.5),
    width: Math.max(16, Number(raw?.width) || (isImage ? 1080 : 1280)),
    height: Math.max(16, Number(raw?.height) || (isImage ? 1080 : 720)),
    thumbnailUrl: raw?.thumbnailUrl || safeFilmstrip[0] || (isImage ? resolvedUrl : ""),
    filmstrip: safeFilmstrip,
    thumbnails: safeFilmstrip,
    waveform: Array.isArray(raw?.waveform) ? raw.waveform : [],
    videoCrop: raw?.videoCrop || { x: 0, y: 0, width: 1, height: 1, aspectPreset: "free" },
  };
}

/**
 * Validates and clamps an AI or local Edit Plan onto existing loaded assets,
 * producing an immutable timeline state ready for a single atomic Undo commit.
 */
export function buildTimelineStateFromPlan(plan, {
  videoAssets = [],
  imageAssets = [],
  transcriptsById = new Map(),
  musicTrack = null,
  prompt = "",
}) {
  const videoMap = new Map(videoAssets.map((v) => [v.id, v]));
  const imageMap = new Map(imageAssets.map((img) => [img.id, img]));

  const aspectId = VALID_ASPECTS.has(plan?.aspectId) ? plan.aspectId : "9:16";
  const framingMode = VALID_FRAMING.has(plan?.framingMode) ? plan.framingMode : "fit-blur";
  const fitMode =
    framingMode === "fit-blur" ? "blur" : framingMode === "fit-matte" ? "fit" : "crop";

  const filterMeta =
    FILTER_PRESETS.find((f) => f.id === plan?.filter?.presetId) || FILTER_PRESETS[0];

  const hasBackgroundPlacement = (plan?.imagePlacements || []).some(
    (p) => p?.role === "background" && imageMap.has(p.assetId)
  );

  // Build validated main-track clips (videos + image slides)
  const rawSegs = Array.isArray(plan?.segments) ? plan.segments : [];
  const nextClips = [];
  const clipTimelineOffsets = [];
  let cursor = 0;

  for (let i = 0; i < rawSegs.length; i += 1) {
    const seg = rawSegs[i];
    if (!seg?.sourceId) continue;

    if (seg.kind === "image" && imageMap.has(seg.sourceId)) {
      const img = imageMap.get(seg.sourceId);
      const dur = Number(clamp((seg.endSec ?? 3) - (seg.startSec ?? 0), 0.5, 60).toFixed(2));
      const baseClip = {
        ...BASE_CLIP_DEFAULTS,
        id: `clip-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        file: img.file || null,
        name: seg.label || img.name || "Image Slide",
        duration: 60,
        sourceDuration: 60,
        trimStart: 0,
        trimEnd: dur,
        imageDuration: dur,
        mediaType: "image",
        isStillFrame: false,
        imageMotion: ["none", "zoom-in", "zoom-out"].includes(seg.imageMotion)
          ? seg.imageMotion
          : "zoom-in",
        width: img.width || 1080,
        height: img.height || 1080,
        thumbnailUrl: img.objectUrl || "",
        filmstrip: img.objectUrl ? [img.objectUrl] : [],
        thumbnails: img.objectUrl ? [img.objectUrl] : [],
        waveform: [],
        objectUrl: img.objectUrl || "",
        framingMode,
        fitMode,
        filterPreset: filterMeta.id,
        brightness: clamp(plan?.filter?.brightness ?? filterMeta.brightness, 60, 150),
        contrast: clamp(plan?.filter?.contrast ?? filterMeta.contrast, 60, 160),
        saturate: clamp(plan?.filter?.saturate ?? filterMeta.saturate, 0, 200),
        volume: 0,
        transitionIn:
          nextClips.length === 0
            ? { ...BASE_CLIP_DEFAULTS.transitionIn }
            : normalizeTransitionIn({
                type: seg.transitionIn || "none",
                durationSec: clamp(seg.transitionDurationSec ?? 0.4, 0.15, 1.5),
                easing: "smooth",
                audioCrossfade: true,
              }),
      };
      const prevClip = nextClips[nextClips.length - 1];
      const overlap = prevClip
        ? getEffectiveTransitionDuration(baseClip, { playDuration: 30 }, { playDuration: dur })
        : 0;
      const startAt = nextClips.length === 0 ? 0 : Math.max(0, cursor - overlap);
      const clipObj = normalizeEditorClip(baseClip, { index: i, timelineStart: startAt });
      clipTimelineOffsets.push({
        sourceId: seg.sourceId,
        trimStart: 0,
        trimEnd: dur,
        speed: 1,
        startAt,
        endAt: startAt + dur,
      });
      cursor = startAt + dur;
      nextClips.push(clipObj);
      continue;
    }

    const vid = videoMap.get(seg.sourceId);
    if (!vid) continue;

    const maxDur = Math.max(0.25, Number(vid.sourceDuration || vid.duration) || 5);
    const t0 = clamp(seg.startSec ?? 0, 0, Math.max(0, maxDur - 0.25));
    const t1 = clamp(seg.endSec ?? maxDur, Math.min(maxDur, t0 + 0.25), maxDur);
    const speed = Number(clamp(seg.speed ?? 1, 0.5, 2.0).toFixed(2));
    const tInfo = transcriptsById.get(vid.id);

    const baseClip = {
      ...BASE_CLIP_DEFAULTS,
      ...vid,
      id: `clip-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      duration: maxDur,
      sourceDuration: maxDur,
      trimStart: Number(t0.toFixed(2)),
      trimEnd: Number(t1.toFixed(2)),
      speed,
      framingMode,
      fitMode,
      videoLayout: hasBackgroundPlacement ? "card" : vid.videoLayout || "full",
      videoCornerRadius: hasBackgroundPlacement ? 24 : vid.videoCornerRadius ?? 0,
      filterPreset: filterMeta.id,
      brightness: clamp(plan?.filter?.brightness ?? filterMeta.brightness, 60, 150),
      contrast: clamp(plan?.filter?.contrast ?? filterMeta.contrast, 60, 160),
      saturate: clamp(plan?.filter?.saturate ?? filterMeta.saturate, 0, 200),
      volume: seg.muteAudio ? 0 : 1,
      speechSlots: tInfo?.speechWindows || [],
      transitionIn:
        nextClips.length === 0
          ? { ...BASE_CLIP_DEFAULTS.transitionIn }
          : normalizeTransitionIn({
              type: seg.transitionIn || "none",
              durationSec: clamp(seg.transitionDurationSec ?? 0.4, 0.15, 1.5),
              easing: "smooth",
              audioCrossfade: true,
            }),
    };

    const playDur = Math.max(0.25, (t1 - t0) / speed);
    const prevClip = nextClips[nextClips.length - 1];
    const prevPlayDur =
      prevClip
        ? Math.max(
            0.25,
            ((prevClip.trimEnd ?? prevClip.duration) - (prevClip.trimStart ?? 0)) / (prevClip.speed || 1)
          )
        : 10;
    const overlap = prevClip
      ? getEffectiveTransitionDuration(baseClip, { playDuration: prevPlayDur }, { playDuration: playDur })
      : 0;
    const startAt = nextClips.length === 0 ? 0 : Math.max(0, cursor - overlap);
    const clipObj = normalizeEditorClip(baseClip, { index: i, timelineStart: startAt });

    clipTimelineOffsets.push({
      sourceId: vid.id,
      trimStart: t0,
      trimEnd: t1,
      speed,
      startAt,
      endAt: startAt + playDur,
    });
    cursor = startAt + playDur;
    nextClips.push(clipObj);
  }

  // Safety net: if planner emitted zero usable segments despite loaded videos, keep first clip intact from 0.
  if (nextClips.length === 0 && videoAssets.length > 0) {
    const fallbackVid = videoAssets[0];
    const maxDur = Math.max(0.25, Number(fallbackVid.sourceDuration || fallbackVid.duration) || 5);
    const clipObj = normalizeEditorClip(
      {
        ...fallbackVid,
        duration: maxDur,
        sourceDuration: maxDur,
        trimStart: 0,
        trimEnd: maxDur,
        speed: 1,
        framingMode,
        fitMode,
        filterPreset: filterMeta.id,
      },
      { index: 0, timelineStart: 0 }
    );
    nextClips.push(clipObj);
    clipTimelineOffsets.push({
      sourceId: fallbackVid.id,
      trimStart: 0,
      trimEnd: maxDur,
      speed: 1,
      startAt: 0,
      endAt: maxDur,
    });
    cursor = maxDur;
  }

  const totalDuration = Math.max(0.25, Number(cursor.toFixed(2)));
  const totalRawFootageSec = videoAssets.reduce(
    (sum, v) => sum + Math.max(0, Number(v.sourceDuration || v.duration) || 0),
    0
  );
  const requestedDurationSec = parseRequestedDurationSec(prompt);
  let durationNote = "";
  if (
    requestedDurationSec &&
    totalRawFootageSec > 0 &&
    requestedDurationSec > totalRawFootageSec + 1.5 &&
    totalDuration < requestedDurationSec - 1
  ) {
    durationNote = `You asked for ${Math.round(requestedDurationSec)}s, but your attached clips total ${totalRawFootageSec.toFixed(1)}s. The cut is kept at ${totalDuration.toFixed(1)}s so footage stays natural without broken playback.`;
  }

  // Build validated background & foreground media layers
  const nextMediaLayers = [];
  const placements = Array.isArray(plan?.imagePlacements) ? plan.imagePlacements : [];
  let ovCursor = 0;

  for (let i = 0; i < placements.length; i += 1) {
    const p = placements[i];
    const img = imageMap.get(p?.assetId);
    if (!img) continue;
    const role = p.role === "background" ? "background" : "overlay";

    let s = clamp(p.startSec ?? 0, 0, Math.max(0, totalDuration - 0.5));
    let e = clamp(p.endSec ?? totalDuration, s + 0.6, totalDuration);

    // Guarantee sequential non-overlap for foreground overlays
    if (role === "overlay") {
      if (s < ovCursor) s = ovCursor;
      if (s >= totalDuration - 0.4) continue;
      e = clamp(Math.max(s + 0.8, e), s + 0.6, totalDuration);
      ovCursor = e + 0.1;
    } else {
      s = 0;
      e = totalDuration;
    }

    nextMediaLayers.push({
      id: `img-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      file: img.file || null,
      name: img.name || "Image",
      objectUrl: img.objectUrl || "",
      naturalWidth: img.width || 1080,
      naturalHeight: img.height || 1080,
      role,
      startSec: Number(s.toFixed(2)),
      endSec: Number(e.toFixed(2)),
      xPct: role === "background" ? 50 : clamp(p.xPct ?? 50, -25, 125),
      yPct: role === "background" ? 50 : clamp(p.yPct ?? 32, -25, 125),
      widthPct: role === "background" ? 100 : 50,
      scale: clamp(p.scale ?? (role === "background" ? 1 : 0.75), 0.1, 4.0),
      opacity: clamp(p.opacity ?? 1, 0.1, 1),
      rotation: 0,
      borderRadius: role === "background" ? 0 : clamp(p.borderRadius ?? 8, 0, 100),
      blendMode: "source-over",
      fit: p.fit === "cover" || role === "background" ? "cover" : "contain",
      shadow: role === "overlay",
      crop: { x: 0, y: 0, width: 1, height: 1 },
      zIndex: role === "background" ? 1 : 10 + i,
    });
  }

  // Build validated stickers
  const nextStickers = [];
  for (let i = 0; i < (plan?.stickers || []).length; i += 1) {
    const st = plan.stickers[i];
    const preset = STICKER_PRESETS.find((s) => s.id === st?.presetId) || STICKER_PRESETS[0];
    const s = clamp(st?.startSec ?? 0.3, 0, Math.max(0, totalDuration - 0.5));
    const e = clamp(st?.endSec ?? Math.min(totalDuration, s + 2.5), s + 0.5, totalDuration);
    nextStickers.push({
      id: `st-${Date.now()}-${i}`,
      presetId: preset.id,
      glyph: preset.glyph,
      label: preset.label,
      startSec: Number(s.toFixed(2)),
      endSec: Number(e.toFixed(2)),
      xPct: clamp(st?.xPct ?? 76, 10, 90),
      yPct: clamp(st?.yPct ?? 24, 10, 90),
      scale: clamp(st?.scale ?? 1, 0.4, 2.4),
      opacity: 1,
      rotation: 0,
      audioReactive: false,
    });
  }

  // Build validated text overlays
  const nextOverlays = [];
  for (let i = 0; i < (plan?.textOverlays || []).length; i += 1) {
    const tx = plan.textOverlays[i];
    const cleanText = String(tx?.text || "").trim().slice(0, 100);
    if (!cleanText) continue;
    const styleMeta = TEXT_STYLES.find((s) => s.id === tx?.style) || TEXT_STYLES[0];
    const s = clamp(tx?.startSec ?? 0, 0, Math.max(0, totalDuration - 0.5));
    const e = clamp(tx?.endSec ?? Math.min(totalDuration, s + 3.0), s + 0.5, totalDuration);
    nextOverlays.push({
      id: `txt-${Date.now()}-${i}`,
      text: cleanText,
      style: styleMeta.id,
      textColor: styleMeta.id === "pill" ? "#09090b" : "#ffffff",
      bgColor: "#ffffff",
      fontFamily: "Inter, system-ui, sans-serif",
      fontSize: 42,
      startSec: Number(s.toFixed(2)),
      endSec: Number(e.toFixed(2)),
      xPct: clamp(tx?.xPct ?? 50, 10, 90),
      yPct: clamp(tx?.yPct ?? 22, 10, 90),
      scale: clamp(tx?.scale ?? 1, 0.5, 2.5),
      animation: "pop",
      shadow: true,
    });
  }

  // Remap cached Whisper words to exact final timeline seconds
  const nextTranscriptWords = [];
  const speechWindows = [];
  for (const offset of clipTimelineOffsets) {
    const tInfo = transcriptsById.get(offset.sourceId);
    if (Array.isArray(tInfo?.words)) {
      for (const w of tInfo.words) {
        if (w.start >= offset.trimStart - 0.05 && w.end <= offset.trimEnd + 0.05) {
          const globalStart = offset.startAt + Math.max(0, w.start - offset.trimStart) / offset.speed;
          const globalEnd = offset.startAt + Math.max(0, w.end - offset.trimStart) / offset.speed;
          if (globalEnd > globalStart) {
            nextTranscriptWords.push({
              id: `tw-${nextTranscriptWords.length}-${Math.round(globalStart * 100)}`,
              word: w.word,
              start: Number(globalStart.toFixed(2)),
              end: Number(globalEnd.toFixed(2)),
              deleted: false,
            });
          }
        }
      }
    }
    if (Array.isArray(tInfo?.speechWindows)) {
      for (const sw of tInfo.speechWindows) {
        const s0 = Math.max(offset.trimStart, sw.startSec);
        const s1 = Math.min(offset.trimEnd, sw.endSec);
        if (s1 > s0 + 0.1) {
          speechWindows.push({
            startSec: Number((offset.startAt + (s0 - offset.trimStart) / offset.speed).toFixed(2)),
            endSec: Number((offset.startAt + (s1 - offset.trimStart) / offset.speed).toFixed(2)),
          });
        }
      }
    }
  }

  const nextAutoCaptions = {
    ...DEFAULT_AUTO_CAPTIONS_CONFIG,
    enabled: Boolean(plan?.captions?.enabled && nextTranscriptWords.length > 0),
    styleId: plan?.captions?.styleId || DEFAULT_AUTO_CAPTIONS_CONFIG.styleId,
    position: plan?.captions?.position || "bottom",
    wordsPerLine: clamp(plan?.captions?.wordsPerLine ?? 3, 1, 5),
  };

  let nextMusicTrack = null;
  if (musicTrack && plan?.music?.useMusic !== false) {
    nextMusicTrack = {
      ...musicTrack,
      startSec: 0,
      endSec: totalDuration,
      trimStart: 0,
      volume: clamp(plan?.music?.volume ?? 0.3, 0.05, 1),
      duckUnderSpeech: plan?.music?.duckUnderSpeech !== false,
      duckVolume: clamp(plan?.music?.duckVolume ?? 0.24, 0.08, 0.6),
      fadeInSec: clamp(plan?.music?.fadeInSec ?? 0.4, 0, 4),
      fadeOutSec: clamp(plan?.music?.fadeOutSec ?? 1.2, 0, 6),
      speechWindows,
    };
  }

  return {
    aspectId,
    clips: nextClips,
    mediaLayers: nextMediaLayers,
    stickers: nextStickers,
    overlays: nextOverlays,
    transcriptWords: nextTranscriptWords,
    autoCaptions: nextAutoCaptions,
    autoDucking: plan?.music?.duckUnderSpeech !== false,
    musicTrack: nextMusicTrack,
    totalDuration,
    durationNote,
  };
}
