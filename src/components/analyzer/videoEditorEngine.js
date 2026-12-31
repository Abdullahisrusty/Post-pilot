import { GIFEncoder, applyPalette, quantize } from "gifenc";
import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import { buildCaptionChunks, getCaptionPreset } from "./captionPresets.js";
import { renderCaptionFrame } from "./captionRenderer.js";
import { extractAudioAndTranscribe } from "./transcribeClient.js";
import {
  SEAM_TRANSITIONS,
  TRANSITION_EASINGS,
  blendDualSeamFrames,
  computeEqualPowerCrossfadeGains,
  getEffectiveTransitionDuration,
  normalizeTransitionIn,
} from "./transitions.js";
import {
  ASPECT_RATIOS,
  VIDEO_LAYOUT_PRESETS,
  computeCanvasDimensions,
  computeClipSourceCropRect,
  drawSafeZoneOverlay,
  normalizeFramingMode,
  renderMediaLayers,
  renderTransformedVideoFrame,
} from "./videoTransform.js";
import { formatDuration, formatFileSize } from "./videoUtils.js";

export { TRANSITION_EASINGS, VIDEO_LAYOUT_PRESETS };

export const CANVAS_PRESETS = ASPECT_RATIOS.map((r) => {
  const previewDims =
    r.id === "original"
      ? { width: 1280, height: 720 }
      : computeCanvasDimensions(r.id, "720p");
  return {
    id: r.id,
    label: r.label,
    short: r.short,
    width: previewDims.width,
    height: previewDims.height,
  };
});

export const EXPORT_RESOLUTIONS = [
  { id: "720p", label: "720p Fast · Smaller file", longEdge: 1280 },
  { id: "1080p", label: "1080p HD · Free · No Watermark", longEdge: 1920 },
  { id: "4k", label: "4K Ultra HD", longEdge: 3840 },
];

export function resolveExportDimensions(aspectId, resolutionId = "1080p", clips = []) {
  const firstClip = Array.isArray(clips) ? clips[0] : null;
  const srcW = firstClip?.width || 1280;
  const srcH = firstClip?.height || 720;
  return computeCanvasDimensions(aspectId, resolutionId, srcW, srcH);
}

export const FILTER_PRESETS = [
  { id: "original", label: "Original", brightness: 100, contrast: 100, saturate: 100, sepia: 0, hue: 0, warmth: 0 },
  { id: "crisp", label: "Crisp Pop", brightness: 104, contrast: 114, saturate: 116, sepia: 0, hue: 0, warmth: 4 },
  { id: "teal_orange", label: "Teal & Orange", brightness: 102, contrast: 118, saturate: 122, sepia: 10, hue: -6, warmth: 16 },
  { id: "kodak", label: "Kodak 2383 Film", brightness: 104, contrast: 120, saturate: 112, sepia: 18, hue: -3, warmth: 12 },
  { id: "warm", label: "Warm Film", brightness: 103, contrast: 106, saturate: 112, sepia: 22, hue: -4, warmth: 18 },
  { id: "cool", label: "Cool Studio", brightness: 102, contrast: 110, saturate: 95, sepia: 0, hue: 12, warmth: -14 },
  { id: "moody", label: "Moody Dark", brightness: 90, contrast: 128, saturate: 84, sepia: 8, hue: 0, warmth: -6 },
  { id: "pastel", label: "Pastel Glow", brightness: 110, contrast: 92, saturate: 94, sepia: 6, hue: 6, warmth: 8 },
  { id: "vibrant", label: "Vibrant", brightness: 106, contrast: 112, saturate: 138, sepia: 0, hue: 0, warmth: 6 },
  { id: "noir", label: "B&W Noir", brightness: 104, contrast: 128, saturate: 0, sepia: 0, hue: 0, warmth: 0 },
];

export const TEXT_STYLES = [
  { id: "pill", label: "Bold Box" },
  { id: "subtitle", label: "Subtitle" },
  { id: "outline", label: "Outline" },
  { id: "minimal", label: "Clean Text" },
  { id: "gradient", label: "Gradient Glow" },
];

export const FONT_OPTIONS = [
  { id: "Inter", label: "Clean Sans", css: "Inter, -apple-system, BlinkMacSystemFont, sans-serif" },
  { id: "Impact", label: "Viral Heavy", css: "Impact, Haettenschweiler, 'Arial Black', sans-serif" },
  { id: "Georgia", label: "Editorial Serif", css: "Georgia, 'Times New Roman', serif" },
  { id: "Mono", label: "Tech Mono", css: "'JetBrains Mono', ui-monospace, monospace" },
];

export const TEXT_ANIMATIONS = [
  { id: "none", label: "Static" },
  { id: "pop", label: "Pop In" },
  { id: "fade", label: "Smooth Fade" },
  { id: "slide", label: "Slide Up" },
  { id: "typewriter", label: "Typewriter" },
  { id: "bounce", label: "Elastic Bounce" },
];

export const TEXT_TEMPLATES = [
  { id: "hormozi", label: "Viral Hook", text: "WAIT FOR THE END", style: "outline", font: "Impact", animation: "pop", fontSize: 54, yPct: 48, textColor: "#facc15", bgColor: "#111318" },
  { id: "lower_third", label: "Name / Role", text: "Alex · Creator Tip #1", style: "subtitle", font: "Inter", animation: "slide", fontSize: 32, yPct: 76, textColor: "#ffffff", bgColor: "#0f172a" },
  { id: "news", label: "Breaking Pill", text: "THIS CHANGED EVERYTHING", style: "pill", font: "Inter", animation: "pop", fontSize: 38, yPct: 22, textColor: "#ffffff", bgColor: "#dc2626" },
  { id: "neon", label: "Gradient Pop", text: "Secret nobody tells you", style: "gradient", font: "Georgia", animation: "fade", fontSize: 46, yPct: 50, textColor: "#ffffff", bgColor: "#6366f1" },
];

export const BLEND_MODES = [
  { id: "source-over", label: "Normal" },
  { id: "screen", label: "Screen" },
  { id: "multiply", label: "Multiply" },
  { id: "overlay", label: "Overlay" },
  { id: "lighten", label: "Lighten" },
];

export const MASK_TYPES = [
  { id: "none", label: "None" },
  { id: "rounded", label: "Rounded" },
  { id: "circle", label: "Circle" },
  { id: "split-v", label: "Center Strip" },
  { id: "cinema", label: "2.39:1 Frame" },
];

export const TRANSITION_TYPES = SEAM_TRANSITIONS;

export const EFFECT_TYPES = [
  { id: "vignette", label: "Vignette" },
  { id: "grain", label: "Film Grain" },
  { id: "bloom", label: "Soft Bloom" },
  { id: "chromatic", label: "RGB Split" },
  { id: "glitch", label: "Glitch" },
  { id: "vhs", label: "VHS Scanlines" },
  { id: "cinema_bars", label: "Cinema Bars" },
  { id: "pixelate", label: "Retro Pixelate" },
];

export const SPEED_RAMP_PRESETS = [
  { id: "none", label: "Constant" },
  { id: "hero", label: "Hero (Fast-Slow-Fast)" },
  { id: "flash_in", label: "Flash Ease Out" },
  { id: "pulse", label: "Beat Pulse" },
];

export const STICKER_PRESETS = [
  { id: "fire", label: "Fire Hype", glyph: "🔥", caption: "HOT" },
  { id: "arrow", label: "Arrow Callout", glyph: "➔", caption: "" },
  { id: "hundred", label: "100% Real", glyph: "💯", caption: "" },
  { id: "sparkle", label: "Sparkle", glyph: "✨", caption: "" },
  { id: "rec", label: "REC ●", glyph: "● REC", caption: "" },
  { id: "sub", label: "FOLLOW +", glyph: "FOLLOW +", caption: "" },
  { id: "star", label: "Star Pick", glyph: "★", caption: "" },
  { id: "alert", label: "Wait!", glyph: "⚠️", caption: "WATCH" },
];

export const VIBE_PRESETS = [
  {
    id: "cinematic",
    label: "Cinematic Vlog",
    desc: "Film warmth · Cinema bars · Vignette · Cross dissolve",
    filterPreset: "kodak",
    transitionType: "crossfade",
    effects: [{ id: "vignette", intensity: 0.45 }, { id: "cinema_bars", intensity: 0.7 }],
    textStyle: "minimal",
    textFont: "Georgia",
    textAnim: "fade",
    speed: 1,
    musicMood: "Ambient chill / piano swells",
  },
  {
    id: "hormozi",
    label: "Viral Retention",
    desc: "Crisp pop · Bold yellow outline · Whip zooms · 1.08× pace",
    filterPreset: "crisp",
    transitionType: "zoom-in",
    effects: [],
    textStyle: "outline",
    textFont: "Impact",
    textAnim: "pop",
    speed: 1.08,
    musicMood: "Punchy trap / sub-bass tick",
  },
  {
    id: "lofi",
    label: "Lo-Fi Nostalgia",
    desc: "Warm film · Film grain · Soft bloom · Slow drift",
    filterPreset: "warm",
    transitionType: "crossfade",
    effects: [{ id: "grain", intensity: 0.45 }, { id: "bloom", intensity: 0.35 }],
    textStyle: "subtitle",
    textFont: "Inter",
    textAnim: "fade",
    speed: 0.95,
    musicMood: "Warm dusty lo-fi beats",
  },
  {
    id: "cyber",
    label: "Cyber Neon",
    desc: "Moody dark · RGB split · Flash cuts · Tech font",
    filterPreset: "moody",
    transitionType: "flash",
    effects: [{ id: "chromatic", intensity: 0.5 }, { id: "vhs", intensity: 0.35 }],
    textStyle: "gradient",
    textFont: "Mono",
    textAnim: "glitch",
    speed: 1.1,
    musicMood: "Dark synthwave / bass drive",
  },
  {
    id: "news",
    label: "Docu / News",
    desc: "Teal & Orange · Clean box captions · Slide cuts",
    filterPreset: "teal_orange",
    transitionType: "slide-left",
    effects: [],
    textStyle: "pill",
    textFont: "Inter",
    textAnim: "slide",
    speed: 1,
    musicMood: "Minimal investigative pulse",
  },
  {
    id: "clean",
    label: "Minimal Studio",
    desc: "Original color · Clean typography · Hard cuts",
    filterPreset: "original",
    transitionType: "none",
    effects: [],
    textStyle: "minimal",
    textFont: "Inter",
    textAnim: "fade",
    speed: 1,
    musicMood: "Light acoustic plucked bed",
  },
];

export const EASING_FUNCTIONS = {
  linear: (t) => t,
  easeIn: (t) => t * t,
  easeOut: (t) => 1 - (1 - t) * (1 - t),
  easeInOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  bounce: (t) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) {
      const u = t - 1.5 / d1;
      return n1 * u * u + 0.75;
    }
    if (t < 2.5 / d1) {
      const u = t - 2.25 / d1;
      return n1 * u * u + 0.9375;
    }
    const u = t - 2.625 / d1;
    return n1 * u * u + 0.984375;
  },
};

/* ---------------- Web Worker Bridge ---------------- */

let sharedWorker = null;
let workerMsgSeq = 1;
const workerCallbacks = new Map();

function getEditorWorker() {
  if (typeof Worker === "undefined") return null;
  if (!sharedWorker) {
    try {
      sharedWorker = new Worker(new URL("./editorWorker.js", import.meta.url), {
        type: "module",
      });
      sharedWorker.onmessage = (e) => {
        const { id, ok, result, error } = e.data || {};
        const cb = workerCallbacks.get(id);
        if (!cb) return;
        workerCallbacks.delete(id);
        if (ok) cb.resolve(result);
        else cb.reject(new Error(error || "Worker task failed"));
      };
      sharedWorker.onerror = () => {
        for (const cb of workerCallbacks.values()) {
          cb.reject(new Error("Background worker crashed"));
        }
        workerCallbacks.clear();
        sharedWorker = null;
      };
    } catch {
      return null;
    }
  }
  return sharedWorker;
}

export function runEditorWorkerTask(task, payload, transfer = []) {
  const worker = getEditorWorker();
  if (!worker) return Promise.reject(new Error("Web Worker unavailable"));
  return new Promise((resolve, reject) => {
    const id = workerMsgSeq++;
    const timer = setTimeout(() => {
      workerCallbacks.delete(id);
      reject(new Error("Worker task timed out"));
    }, 25000);
    workerCallbacks.set(id, {
      resolve: (res) => {
        clearTimeout(timer);
        resolve(res);
      },
      reject: (err) => {
        clearTimeout(timer);
        reject(err);
      },
    });
    worker.postMessage({ id, task, payload }, transfer);
  });
}

/* ---------------- Audio & Vision Probing ---------------- */

function fallbackWaveformFromPcm(pcm, numBuckets = 72) {
  const count = Math.max(12, Math.min(numBuckets, pcm.length));
  const blockSize = Math.max(1, Math.floor(pcm.length / count));
  const raw = [];
  let peakMax = 0.015;
  for (let i = 0; i < count; i++) {
    const start = i * blockSize;
    const end = Math.min(pcm.length, start + blockSize);
    let sq = 0;
    let n = 0;
    const step = Math.max(1, Math.floor((end - start) / 48));
    for (let j = start; j < end; j += step) {
      sq += pcm[j] * pcm[j];
      n++;
    }
    const rms = n ? Math.sqrt(sq / n) : 0;
    if (rms > peakMax) peakMax = rms;
    raw.push(rms);
  }
  return raw.map((v) => Number(Math.min(1, v / peakMax).toFixed(3)));
}

export async function analyzeAudioFile(file, numBuckets = 72) {
  const empty = { waveform: [], bands: [], beats: [], silences: [], speechSlots: [], rmsMean: 0 };
  const MAX_BYTES = 95 * 1024 * 1024;
  if (!file || file.size > MAX_BYTES) return empty;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return empty;

  let ctx = null;
  try {
    ctx = new AudioCtx();
    const buf = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(buf);
    const channel = decoded.getChannelData(0);
    if (!channel || channel.length === 0) return empty;

    const pcmCopy = new Float32Array(channel);
    try {
      return await runEditorWorkerTask(
        "audioAnalysis",
        {
          pcm: pcmCopy,
          sampleRate: decoded.sampleRate,
          duration: decoded.duration,
          numBuckets,
        },
        [pcmCopy.buffer]
      );
    } catch {
      return {
        ...empty,
        waveform: fallbackWaveformFromPcm(channel, numBuckets),
      };
    }
  } catch {
    return empty;
  } finally {
    ctx?.close?.().catch(() => {});
  }
}

export async function extractAudioWaveform(file, numBuckets = 72) {
  const res = await analyzeAudioFile(file, numBuckets);
  return res.waveform || [];
}

export function probeAudioTrack(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    audio.src = objectUrl;

    const cleanup = () => {
      audio.removeAttribute("src");
      audio.load();
    };

    const timer = setTimeout(() => {
      cleanup();
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Timed out reading audio file."));
    }, 10000);

    audio.onerror = () => {
      clearTimeout(timer);
      cleanup();
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not decode this audio file."));
    };

    audio.onloadedmetadata = async () => {
      clearTimeout(timer);
      const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 30;
      cleanup();
      const analysis = await analyzeAudioFile(file, 96);
      resolve({
        file,
        name: file.name,
        objectUrl,
        duration,
        waveform: analysis.waveform,
        beats: analysis.beats,
        bands: analysis.bands,
        rmsMean: analysis.rmsMean,
      });
    };
  });
}

function seekElementFast(video, targetTime) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener("seeked", finish);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, 450);
    video.addEventListener("seeked", finish, { once: true });
    try {
      video.currentTime = targetTime;
    } catch {
      finish();
    }
  });
}

function classifySemanticTags({ name, duration, width, height, rmsMean, silences, brightnessMean }) {
  const tags = [];
  if (height > width) tags.push("vertical", "portrait", "reels");
  else if (width > height) tags.push("landscape", "wide", "youtube");
  else tags.push("square");

  if (duration < 8) tags.push("short", "b-roll", "quick");
  else if (duration > 25) tags.push("long", "talking", "story");

  if (rmsMean > 0.06 && (!silences || silences.length < 3)) tags.push("speech", "dialogue", "energetic");
  else if (rmsMean < 0.02) tags.push("quiet", "b-roll", "ambient");

  if (brightnessMean < 75) tags.push("dark", "moody", "night");
  else if (brightnessMean > 155) tags.push("bright", "daylight", "outdoor");

  const lower = String(name || "").toLowerCase();
  for (const kw of ["sunset", "Vlog", "intro", "hook", "gym", "food", "travel", "car", "tech", "desk", "laugh", "reaction"]) {
    if (lower.includes(kw.toLowerCase())) tags.push(kw.toLowerCase());
  }
  return Array.from(new Set(tags));
}

/**
 * Probes a local video File for dimensions, duration, filmstrip thumbnails, and audio waveform/beats/silences.
 */
export function probeVideoFile(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "auto";
    video.muted = true;
    video.playsInline = true;
    video.src = objectUrl;

    const cleanup = () => {
      video.removeAttribute("src");
      video.load();
    };

    const fail = (msg) => {
      cleanup();
      URL.revokeObjectURL(objectUrl);
      reject(new Error(msg));
    };

    const timeout = setTimeout(() => fail("Timed out reading video file."), 15000);

    video.onerror = () => {
      clearTimeout(timeout);
      fail("Could not load this video format. Try MP4 (H.264) or WebM.");
    };

    video.onloadeddata = async () => {
      clearTimeout(timeout);
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      const width = video.videoWidth || 1280;
      const height = video.videoHeight || 720;

      if (!duration) {
        fail("Video duration could not be read.");
        return;
      }

      const filmstrip = [];
      let hdCoverUrl = "";
      const frameCount = duration < 4 ? 4 : 8;
      const thumbW = 240;
      const thumbH = Math.max(135, Math.round((height / width) * thumbW));
      const canvas = document.createElement("canvas");
      canvas.width = thumbW;
      canvas.height = thumbH;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });

      const coverW = Math.min(Math.max(width, 480), 720);
      const coverH = Math.max(270, Math.round((height / width) * coverW));
      const coverCanvas = document.createElement("canvas");
      coverCanvas.width = coverW;
      coverCanvas.height = coverH;
      const coverCtx = coverCanvas.getContext("2d");
      if (coverCtx) {
        coverCtx.imageSmoothingEnabled = true;
        coverCtx.imageSmoothingQuality = "high";
      }

      const audioPromise = analyzeAudioFile(file, 72);
      let lumaTotal = 0;
      let lumaCount = 0;

      if (ctx) {
        for (let i = 0; i < frameCount; i++) {
          const frac = frameCount === 1 ? 0.1 : 0.04 + (i / (frameCount - 1)) * 0.9;
          const t = Math.min(Math.max(duration * frac, 0.05), Math.max(duration - 0.05, 0.05));
          await seekElementFast(video, t);
          try {
            ctx.drawImage(video, 0, 0, thumbW, thumbH);
            filmstrip.push(canvas.toDataURL("image/jpeg", 0.82));
            if ((i === 0 || (i === 1 && !hdCoverUrl)) && coverCtx) {
              coverCtx.drawImage(video, 0, 0, coverW, coverH);
              hdCoverUrl = coverCanvas.toDataURL("image/jpeg", 0.92);
            }
            if (i === 0 || i === Math.floor(frameCount / 2)) {
              const px = ctx.getImageData(0, 0, thumbW, thumbH).data;
              for (let p = 0; p < px.length; p += 16) {
                lumaTotal += 0.299 * px[p] + 0.587 * px[p + 1] + 0.114 * px[p + 2];
                lumaCount++;
              }
            }
          } catch {
            // Ignore tainted canvas errors.
          }
        }
      }

      const audioInfo = await audioPromise;
      const brightnessMean = lumaCount ? lumaTotal / lumaCount : 120;
      cleanup();

      resolve({
        id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        mediaType: "video",
        name: file.name,
        sizeFormatted: formatFileSize(file.size),
        file,
        objectUrl,
        duration,
        width,
        height,
        thumbnailUrl: hdCoverUrl || filmstrip[0] || "",
        filmstrip,
        waveform: audioInfo.waveform || [],
        audioBands: audioInfo.bands || [],
        beats: audioInfo.beats || [],
        silences: audioInfo.silences || [],
        speechSlots: audioInfo.speechSlots || [],
        rmsMean: audioInfo.rmsMean || 0,
        semanticTags: classifySemanticTags({
          name: file.name,
          duration,
          width,
          height,
          rmsMean: audioInfo.rmsMean || 0,
          silences: audioInfo.silences,
          brightnessMean,
        }),
        trimStart: 0,
        trimEnd: Number(duration.toFixed(2)),
        speed: 1,
        speedRamp: "none",
        speedZones: [], // Time Brush regions: [{ id, startFrac, endFrac, speed }]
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
        effects: [], // [{ id, intensity }]
        audioReactive: { band: "none", target: "zoom", amount: 0.45 },
        chromaKey: { enabled: false, color: "#00b140", tolerance: 0.32, softness: 0.12 },
        bgRemove: { enabled: false, tolerance: 0.24 },
        keyframes: [], // [{ id, tFrac, easing, zoom, offsetX, offsetY, rotation, opacity, brightness, contrast, saturate }]
        autoReframeTrack: [], // [{ t, xFrac }]
        faceBlurTrack: [], // [{ t, xPct, yPct, radiusPct }]
        faceBlurEnabled: false,
        motionScores: [],
      });
    };
  });
}

export async function captureFreezeFrameSnapshot(clip, sourceTime) {
  if (!clip?.objectUrl) return "";
  const vid = document.createElement("video");
  vid.muted = true;
  vid.playsInline = true;
  vid.preload = "auto";
  vid.src = clip.objectUrl;

  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("Frame capture timed out")), 8000);
    vid.onerror = () => {
      clearTimeout(t);
      reject(new Error("Could not decode frame"));
    };
    vid.onloadeddata = () => {
      clearTimeout(t);
      resolve();
    };
  });

  await seekElementFast(vid, Math.max(0, Math.min(clip.duration || 1, sourceTime)));
  const w = vid.videoWidth || clip.width || 720;
  const h = vid.videoHeight || clip.height || 1280;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx?.drawImage(vid, 0, 0, w, h);
  vid.removeAttribute("src");
  vid.load();
  return canvas.toDataURL("image/jpeg", 0.9);
}

/**
 * Samples low-resolution RGBA frames across a clip and dispatches to Web Worker
 * for Scene Cut Detection, Auto Reframe subject tracking, Face Auto-Blur, & Energy Heatmap.
 */
export async function analyzeClipVisionInWorker(clip, sampleCount = 24) {
  if (!clip?.objectUrl || clip.isStillFrame) {
    return { sceneCuts: [], reframeTrack: [], faceTrack: [], motionScores: [] };
  }
  const trimStart = clip.trimStart ?? 0;
  const trimEnd = clip.trimEnd ?? clip.duration;
  const span = Math.max(0.5, trimEnd - trimStart);
  const count = Math.max(6, Math.min(sampleCount, Math.round(span * 2)));

  const vid = document.createElement("video");
  vid.muted = true;
  vid.playsInline = true;
  vid.preload = "auto";
  vid.src = clip.objectUrl;

  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("Vision scan timed out")), 10000);
    vid.onloadeddata = () => {
      clearTimeout(t);
      resolve();
    };
    vid.onerror = () => {
      clearTimeout(t);
      reject(new Error("Could not open video for vision scan"));
    };
  });

  const sampleW = 144;
  const sampleH = Math.max(80, Math.round(((vid.videoHeight || 720) / (vid.videoWidth || 1280)) * sampleW));
  const canvas = document.createElement("canvas");
  canvas.width = sampleW;
  canvas.height = sampleH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  const frames = [];
  const transfers = [];
  for (let i = 0; i < count; i++) {
    const frac = count === 1 ? 0 : i / (count - 1);
    const t = trimStart + frac * span;
    await seekElementFast(vid, t);
    ctx.drawImage(vid, 0, 0, sampleW, sampleH);
    const img = ctx.getImageData(0, 0, sampleW, sampleH);
    const buf = new Uint8ClampedArray(img.data);
    frames.push({ time: t, width: sampleW, height: sampleH, pixels: buf });
    transfers.push(buf.buffer);
  }

  vid.removeAttribute("src");
  vid.load();

  return runEditorWorkerTask("frameMetrics", { frames }, transfers);
}

/**
 * Tracks a chosen normalized screen coordinate (0..1, 0..1) across a clip via Worker SAD block matching.
 */
export async function trackPointInClip(clip, startXFrac = 0.5, startYFrac = 0.5, sampleCount = 24) {
  if (!clip?.objectUrl || clip.isStillFrame) return [];
  const trimStart = clip.trimStart ?? 0;
  const trimEnd = clip.trimEnd ?? clip.duration;
  const span = Math.max(0.5, trimEnd - trimStart);
  const count = Math.max(8, Math.min(sampleCount, Math.round(span * 3)));

  const vid = document.createElement("video");
  vid.muted = true;
  vid.playsInline = true;
  vid.preload = "auto";
  vid.src = clip.objectUrl;

  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("Tracker timed out")), 10000);
    vid.onloadeddata = () => {
      clearTimeout(t);
      resolve();
    };
    vid.onerror = () => {
      clearTimeout(t);
      reject(new Error("Tracker failed to load clip"));
    };
  });

  const sampleW = 160;
  const sampleH = Math.max(90, Math.round(((vid.videoHeight || 720) / (vid.videoWidth || 1280)) * sampleW));
  const canvas = document.createElement("canvas");
  canvas.width = sampleW;
  canvas.height = sampleH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  const frames = [];
  const transfers = [];
  for (let i = 0; i < count; i++) {
    const t = trimStart + (i / Math.max(1, count - 1)) * span;
    await seekElementFast(vid, t);
    ctx.drawImage(vid, 0, 0, sampleW, sampleH);
    const img = ctx.getImageData(0, 0, sampleW, sampleH);
    const buf = new Uint8ClampedArray(img.data);
    frames.push({ time: t, width: sampleW, height: sampleH, pixels: buf });
    transfers.push(buf.buffer);
  }

  vid.removeAttribute("src");
  vid.load();

  const res = await runEditorWorkerTask(
    "patchTrack",
    { frames, startXFrac, startYFrac },
    transfers
  );
  return res.track || [];
}

/* ---------------- Speed Curve & Timeline Math ---------------- */

export function evaluateInstantSpeed(clip, progressFrac) {
  let mult = Math.max(0.25, Number(clip.speed) || 1);

  if (clip.speedRamp === "hero") {
    // Fast entry -> slow-mo middle -> fast exit
    if (progressFrac < 0.28) mult *= 1.85;
    else if (progressFrac > 0.72) mult *= 1.85;
    else mult *= 0.55;
  } else if (clip.speedRamp === "flash_in") {
    mult *= progressFrac < 0.3 ? 2.2 - progressFrac * 4 : 0.9;
  } else if (clip.speedRamp === "pulse") {
    mult *= 1 + 0.55 * Math.sin(progressFrac * Math.PI * 4);
  }

  if (Array.isArray(clip.speedZones) && clip.speedZones.length > 0) {
    for (const z of clip.speedZones) {
      if (progressFrac >= z.startFrac && progressFrac <= z.endFrac) {
        // Smooth edge blend over 5%
        mult = Math.max(0.25, Math.min(4, z.speed));
      }
    }
  }

  return Math.max(0.2, mult);
}

/**
 * Integrates reciprocal speed across source span to map between playback seconds and source seconds.
 */
export function buildClipSpeedLookup(clip) {
  if (clip.isStillFrame) {
    const dur = Math.max(0.5, clip.stillDuration || 2);
    return { playDuration: dur, mapLocalToSource: () => clip.trimStart ?? 0 };
  }
  const trimStart = clip.trimStart ?? 0;
  const trimEnd = clip.trimEnd ?? clip.duration ?? 5;
  const rawSpan = Math.max(0.4, trimEnd - trimStart);
  const hasDynamicRamp =
    (clip.speedRamp && clip.speedRamp !== "none") ||
    (Array.isArray(clip.speedZones) && clip.speedZones.length > 0);

  if (!hasDynamicRamp) {
    const speed = Math.max(0.25, Number(clip.speed) || 1);
    const playDuration = rawSpan / speed;
    return {
      playDuration,
      mapLocalToSource: (localPlay) => {
        const clamped = Math.max(0, Math.min(playDuration, localPlay));
        const offset = clamped * speed;
        return clip.reversed
          ? Math.max(trimStart, trimEnd - offset)
          : Math.min(trimEnd, trimStart + offset);
      },
    };
  }

  const N = 40;
  const ds = rawSpan / N;
  const playAtStep = [0];
  let accumPlay = 0;
  for (let i = 0; i < N; i++) {
    const frac = (i + 0.5) / N;
    const sp = evaluateInstantSpeed(clip, frac);
    accumPlay += ds / sp;
    playAtStep.push(accumPlay);
  }

  return {
    playDuration: accumPlay,
    mapLocalToSource: (localPlay) => {
      const target = Math.max(0, Math.min(accumPlay, localPlay));
      let lo = 0;
      for (let i = 0; i < N; i++) {
        if (target <= playAtStep[i + 1] || i === N - 1) {
          lo = i;
          break;
        }
      }
      const p0 = playAtStep[lo];
      const p1 = playAtStep[lo + 1];
      const subFrac = p1 > p0 ? (target - p0) / (p1 - p0) : 0;
      const offset = (lo + subFrac) * ds;
      return clip.reversed
        ? Math.max(trimStart, trimEnd - offset)
        : Math.min(trimEnd, trimStart + offset);
    },
  };
}

/**
 * Computes sequential timeline timestamps for an ordered array of clips, respecting transitions overlap feel.
 */
export function computeTimelineMap(clips) {
  let cursor = 0;
  const segments = [];
  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    const lookup = buildClipSpeedLookup(clip);
    const playDuration = lookup.playDuration;
    segments.push({
      clip,
      index: i,
      startAt: cursor,
      endAt: cursor + playDuration,
      playDuration,
      mapLocalToSource: lookup.mapLocalToSource,
    });
    cursor += playDuration;
  }
  return {
    totalDuration: cursor,
    segments,
  };
}

export function findSegmentAtTime(segments, globalTime) {
  if (!Array.isArray(segments) || segments.length === 0) return null;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (globalTime <= seg.endAt || i === segments.length - 1) {
      const localPlayTime = Math.max(0, Math.min(seg.playDuration, globalTime - seg.startAt));
      const sourceTime = seg.mapLocalToSource
        ? seg.mapLocalToSource(localPlayTime)
        : (seg.clip.trimStart ?? 0) + localPlayTime * Math.max(0.25, seg.clip.speed || 1);
      return {
        index: i,
        segment: seg,
        localPlayTime,
        sourceTime: Math.min(seg.clip.duration || sourceTime, Math.max(0, sourceTime)),
      };
    }
  }
  return null;
}

export function findActiveTransitionAtTime(segments, globalTime) {
  if (!Array.isArray(segments) || segments.length < 2) return null;
  for (let i = 1; i < segments.length; i++) {
    const segA = segments[i - 1];
    const segB = segments[i];
    const tr = normalizeTransitionIn(segB.clip?.transitionIn);
    if (!tr.type || tr.type === "none") continue;
    const effDur = getEffectiveTransitionDuration(
      segA.playDuration,
      segB.playDuration,
      tr.durationSec
    );
    if (effDur <= 0) continue;
    const seamAt = segB.startAt;
    const half = effDur / 2;
    if (globalTime >= seamAt - half && globalTime <= seamAt + half) {
      const localPlayTimeA = Math.max(0, Math.min(segA.playDuration, globalTime - segA.startAt));
      const localPlayTimeB = Math.max(0, Math.min(segB.playDuration, globalTime - segB.startAt));
      const sourceTimeA = segA.mapLocalToSource
        ? segA.mapLocalToSource(localPlayTimeA)
        : (segA.clip.trimStart ?? 0) + localPlayTimeA * Math.max(0.25, segA.clip.speed || 1);
      const sourceTimeB = segB.mapLocalToSource
        ? segB.mapLocalToSource(localPlayTimeB)
        : (segB.clip.trimStart ?? 0) + localPlayTimeB * Math.max(0.25, segB.clip.speed || 1);
      return {
        seamIndex: i,
        seamAt,
        durationSec: effDur,
        progress: Math.max(0, Math.min(1, (globalTime - (seamAt - half)) / effDur)),
        type: tr.type,
        easing: tr.easing,
        audioCrossfade: tr.audioCrossfade,
        indexA: i - 1,
        segA,
        clipA: segA.clip,
        localPlayTimeA,
        sourceTimeA: Math.min(segA.clip.duration || sourceTimeA, Math.max(0, sourceTimeA)),
        indexB: i,
        segB,
        clipB: segB.clip,
        localPlayTimeB,
        sourceTimeB: Math.min(segB.clip.duration || sourceTimeB, Math.max(0, sourceTimeB)),
      };
    }
  }
  return null;
}

export async function probeImageLayerFile(file, role = "overlay") {
  if (!file || !file.type?.startsWith("image/")) {
    throw new Error("Select a PNG, JPG, or WEBP image file.");
  }
  const objectUrl = URL.createObjectURL(file);
  const img = new Image();
  img.src = objectUrl;
  try {
    if (typeof img.decode === "function") {
      await img.decode();
    } else {
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error("Failed to decode image"));
      });
    }
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
  imageCache.set(objectUrl, img);
  return {
    id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: file.name || "Image Layer",
    file,
    objectUrl,
    naturalWidth: img.naturalWidth || 720,
    naturalHeight: img.naturalHeight || 720,
    role: role === "background" ? "background" : "overlay",
    startSec: 0,
    endSec: 5,
    xPct: 50,
    yPct: 50,
    widthPct: role === "background" ? 100 : 50,
    scale: 1,
    fit: role === "background" ? "cover" : "contain",
    rotation: 0,
    opacity: 1,
    borderRadius: role === "background" ? 0 : 10,
    shadow: false,
    blendMode: "source-over",
    crop: { x: 0, y: 0, width: 1, height: 1 },
    zIndex: role === "background" ? 1 : 10,
  };
}

/**
 * Decodes an uploaded image into a first-class main-track timeline slide (`mediaType: "image"`).
 * Default duration is 3.0s, trimmable 0.5s to 60s via standard clip handles.
 */
export async function probeImageFileAsClip(file, defaultDurSec = 3.0) {
  const objectUrl = URL.createObjectURL(file);
  const img = new Image();
  img.src = objectUrl;
  try {
    if (typeof img.decode === "function") {
      await img.decode();
    } else {
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error("Failed to decode image"));
      });
    }
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
  imageCache.set(objectUrl, img);
  const w = img.naturalWidth || 1080;
  const h = img.naturalHeight || 1920;
  const dur = Math.max(0.5, Math.min(60, Number(defaultDurSec) || 3.0));

  return {
    id: `imgclip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    mediaType: "image",
    name: file.name || "Image Slide",
    sizeFormatted: formatFileSize(file.size),
    file,
    objectUrl,
    duration: 60,
    width: w,
    height: h,
    thumbnailUrl: objectUrl,
    filmstrip: [objectUrl],
    waveform: [],
    audioBands: [],
    beats: [],
    silences: [],
    speechSlots: [],
    rmsMean: 0,
    semanticTags: ["image", "slide"],
    trimStart: 0,
    trimEnd: dur,
    speed: 1,
    speedRamp: "none",
    speedZones: [],
    reversed: false,
    isStillFrame: false,
    stillDuration: dur,
    stillDataUrl: "",
    imageMotion: "none",
    volume: 0,
    muted: true,
    eqBass: 0,
    eqMid: 0,
    eqTreble: 0,
    noiseReduction: false,
    loudnessNorm: false,
    fitMode: "fit-matte",
    matteColor: "#0F0F10",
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
}

export async function preloadImagesForExport(mediaLayers = [], clips = []) {
  const uniqueUrls = Array.from(
    new Set([
      ...(mediaLayers || []).map((l) => l?.objectUrl),
      ...(clips || []).filter((c) => c?.mediaType === "image" || c?.isStillFrame).map((c) => c?.stillDataUrl || c?.objectUrl),
    ].filter(Boolean))
  );
  await Promise.all(
    uniqueUrls.map(async (src) => {
      let img = imageCache.get(src);
      if (!img) {
        img = new Image();
        img.src = src;
        imageCache.set(src, img);
      }
      try {
        if (typeof img.decode === "function") {
          await img.decode();
        } else if (!img.complete) {
          await new Promise((resolve) => {
            img.onload = resolve;
            img.onerror = resolve;
          });
        }
      } catch {
        // Ignore broken image URL during export
      }
    })
  );
}

/**
 * Computes 0..1 energy score buckets across the entire timeline combining audio RMS & visual motion.
 */
export function computeTimelineEnergyBuckets(timeline, numBuckets = 48) {
  const { totalDuration, segments } = timeline;
  if (!segments?.length || totalDuration <= 0) return [];
  const buckets = [];
  for (let i = 0; i < numBuckets; i++) {
    const t = ((i + 0.5) / numBuckets) * totalDuration;
    const hit = findSegmentAtTime(segments, t);
    if (!hit) {
      buckets.push({ t, score: 0 });
      continue;
    }
    const { clip } = hit.segment;
    const clipDur = Math.max(0.1, clip.duration || 1);
    const clipFrac = Math.max(0, Math.min(0.999, hit.sourceTime / clipDur));

    let audioScore = 0.25;
    if (clip.waveform?.length > 0) {
      const idx = Math.floor(clipFrac * clip.waveform.length);
      audioScore = clip.waveform[idx] ?? 0.25;
    }
    let motionScore = 0.35;
    if (clip.motionScores?.length > 0) {
      const nearest = clip.motionScores.reduce((best, item) =>
        Math.abs(item.t - hit.sourceTime) < Math.abs(best.t - hit.sourceTime) ? item : best
      );
      motionScore = nearest.score ?? 0.35;
    }
    const combined = Math.min(1, audioScore * 0.65 + motionScore * 0.35);
    buckets.push({ t, score: Number(combined.toFixed(2)) });
  }
  return buckets;
}

/* ---------------- Property Keyframe & Track Interpolation ---------------- */

function interpolateClipProps(clip, localPlayTime, playDuration) {
  const frac = playDuration > 0 ? Math.max(0, Math.min(1, localPlayTime / playDuration)) : 0;
  const preset = FILTER_PRESETS.find((f) => f.id === clip.filterPreset) || FILTER_PRESETS[0];

  const base = {
    zoom: Number(clip.zoom) || 1,
    offsetX: Number(clip.offsetX) || 0,
    offsetY: Number(clip.offsetY) || 0,
    rotation: Number(clip.rotation) || 0,
    opacity: clip.opacity ?? 1,
    brightness: clip.brightness ?? preset.brightness,
    contrast: clip.contrast ?? preset.contrast,
    saturate: clip.saturate ?? preset.saturate,
  };

  const kfs = Array.isArray(clip.keyframes)
    ? [...clip.keyframes].sort((a, b) => a.tFrac - b.tFrac)
    : [];
  if (kfs.length === 0) return base;

  const keys = ["zoom", "offsetX", "offsetY", "rotation", "opacity", "brightness", "contrast", "saturate"];
  if (frac <= kfs[0].tFrac) {
    for (const k of keys) if (kfs[0][k] !== undefined) base[k] = kfs[0][k];
    return base;
  }
  const last = kfs[kfs.length - 1];
  if (frac >= last.tFrac) {
    for (const k of keys) if (last[k] !== undefined) base[k] = last[k];
    return base;
  }

  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i];
    const b = kfs[i + 1];
    if (frac >= a.tFrac && frac <= b.tFrac) {
      const span = Math.max(0.0001, b.tFrac - a.tFrac);
      const rawT = (frac - a.tFrac) / span;
      const easeFn = EASING_FUNCTIONS[b.easing || "easeInOut"] || EASING_FUNCTIONS.linear;
      const e = easeFn(Math.max(0, Math.min(1, rawT)));
      for (const k of keys) {
        const va = a[k] ?? base[k];
        const vb = b[k] ?? base[k];
        base[k] = va + (vb - va) * e;
      }
      break;
    }
  }
  return base;
}

function sampleTrackAtSourceTime(track, sourceTime) {
  if (!Array.isArray(track) || track.length === 0) return null;
  if (track.length === 1 || sourceTime <= track[0].t) return track[0];
  if (sourceTime >= track[track.length - 1].t) return track[track.length - 1];
  for (let i = 0; i < track.length - 1; i++) {
    const a = track[i];
    const b = track[i + 1];
    if (sourceTime >= a.t && sourceTime <= b.t) {
      const f = (sourceTime - a.t) / Math.max(0.001, b.t - a.t);
      const out = {};
      for (const key of Object.keys(a)) {
        if (typeof a[key] === "number" && typeof b[key] === "number") {
          out[key] = a[key] + (b[key] - a[key]) * f;
        }
      }
      return out;
    }
  }
  return track[0];
}

function getClipAudioEnergy(clip, sourceTime, band = "bass") {
  if (!clip || band === "none") return 0;
  const dur = Math.max(0.1, clip.duration || 1);
  const frac = Math.max(0, Math.min(0.999, sourceTime / dur));
  if (Array.isArray(clip.audioBands) && clip.audioBands.length > 0) {
    const idx = Math.floor(frac * clip.audioBands.length);
    return clip.audioBands[idx]?.[band] ?? 0;
  }
  if (Array.isArray(clip.waveform) && clip.waveform.length > 0) {
    const idx = Math.floor(frac * clip.waveform.length);
    return clip.waveform[idx] ?? 0;
  }
  return 0;
}

/* ---------------- Canvas Rendering Pipeline ---------------- */

let sharedProcessCanvas = null;
let sharedBlurCanvas = null;
const imageCache = new Map();

function getCachedImage(src) {
  if (!src) return null;
  let img = imageCache.get(src);
  if (!img) {
    img = new Image();
    img.src = src;
    imageCache.set(src, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

function hexToRgb(hex) {
  const clean = String(hex || "#00b140").replace("#", "");
  if (clean.length !== 6) return [0, 177, 64];
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function applyPixelKeying(sourceEl, srcW, srcH, chromaKey, bgRemove) {
  if (!sharedProcessCanvas) sharedProcessCanvas = document.createElement("canvas");
  const maxDim = 480;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const w = Math.max(32, Math.round(srcW * scale));
  const h = Math.max(32, Math.round(srcH * scale));
  if (sharedProcessCanvas.width !== w) sharedProcessCanvas.width = w;
  if (sharedProcessCanvas.height !== h) sharedProcessCanvas.height = h;
  const pCtx = sharedProcessCanvas.getContext("2d", { willReadFrequently: true });
  pCtx.clearRect(0, 0, w, h);
  pCtx.drawImage(sourceEl, 0, 0, w, h);

  const img = pCtx.getImageData(0, 0, w, h);
  const data = img.data;

  if (chromaKey?.enabled) {
    const [kr, kg, kb] = hexToRgb(chromaKey.color);
    const tol = (chromaKey.tolerance ?? 0.32) * 255 * 1.732;
    const soft = Math.max(4, (chromaKey.softness ?? 0.12) * 255 * 1.732);
    for (let i = 0; i < data.length; i += 4) {
      const dr = data[i] - kr;
      const dg = data[i + 1] - kg;
      const db = data[i + 2] - kb;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      if (dist < tol) {
        data[i + 3] = 0;
      } else if (dist < tol + soft) {
        data[i + 3] = Math.round(((dist - tol) / soft) * 255);
      }
    }
  } else if (bgRemove?.enabled) {
    // Border-sampled background matting preserving center subject
    let br = 0;
    let bg = 0;
    let bb = 0;
    let samples = 0;
    for (let x = 0; x < w; x += 2) {
      for (const y of [0, 1, h - 2, h - 1]) {
        const idx = (y * w + x) * 4;
        br += data[idx];
        bg += data[idx + 1];
        bb += data[idx + 2];
        samples++;
      }
    }
    br /= Math.max(1, samples);
    bg /= Math.max(1, samples);
    bb /= Math.max(1, samples);
    const tol = (bgRemove.tolerance ?? 0.24) * 255 * 1.732;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const dr = data[i] - br;
        const dg = data[i + 1] - bg;
        const db = data[i + 2] - bb;
        const dist = Math.sqrt(dr * dr + dg * dg + db * db);
        const nx = (x / w - 0.5) * 2;
        const ny = (y / h - 0.5) * 2;
        const centerProtect = nx * nx * 0.55 + ny * ny * 0.4 < 0.3 ? 0.58 : 1;
        if (dist < tol * centerProtect) {
          data[i + 3] = 0;
        } else if (dist < tol * centerProtect + 32) {
          data[i + 3] = Math.round(((dist - tol * centerProtect) / 32) * 255);
        }
      }
    }
  }

  pCtx.putImageData(img, 0, 0);
  return sharedProcessCanvas;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function applyMaskClipPath(ctx, maskType, outW, outH) {
  if (!maskType || maskType === "none") return;
  ctx.beginPath();
  if (maskType === "circle") {
    ctx.arc(outW / 2, outH / 2, Math.min(outW, outH) * 0.42, 0, Math.PI * 2);
  } else if (maskType === "rounded") {
    drawRoundedRect(ctx, outW * 0.05, outH * 0.05, outW * 0.9, outH * 0.9, Math.min(outW, outH) * 0.1);
  } else if (maskType === "split-v") {
    ctx.rect(outW * 0.18, 0, outW * 0.64, outH);
  } else if (maskType === "cinema") {
    const bar = outH * 0.14;
    ctx.rect(0, bar, outW, outH - bar * 2);
  }
  ctx.clip();
}

function applyPostEffects(ctx, outW, outH, clip, globalTime, audioReactiveBoost = 0) {
  const effects = Array.isArray(clip.effects) ? clip.effects : [];
  for (const fx of effects) {
    const intensity = Math.max(0, Math.min(1, fx.intensity ?? 0.5));
    if (intensity <= 0) continue;

    if (fx.id === "vignette") {
      const grad = ctx.createRadialGradient(
        outW / 2,
        outH / 2,
        Math.min(outW, outH) * 0.25,
        outW / 2,
        outH / 2,
        Math.max(outW, outH) * 0.72
      );
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(1, `rgba(0,0,0,${(0.75 * intensity).toFixed(2)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, outW, outH);
    } else if (fx.id === "cinema_bars") {
      const barH = Math.round(outH * 0.12 * intensity);
      ctx.fillStyle = "#050608";
      ctx.fillRect(0, 0, outW, barH);
      ctx.fillRect(0, outH - barH, outW, barH);
    } else if (fx.id === "grain") {
      ctx.save();
      ctx.fillStyle = `rgba(255,255,255,${(0.12 * intensity).toFixed(2)})`;
      const dots = Math.round(140 * intensity);
      let seed = Math.floor(globalTime * 24) * 9301 + 49297;
      for (let i = 0; i < dots; i++) {
        seed = (seed * 9301 + 49297) % 233280;
        const gx = ((seed % 1000) / 1000) * outW;
        seed = (seed * 9301 + 49297) % 233280;
        const gy = ((seed % 1000) / 1000) * outH;
        ctx.fillRect(gx, gy, 2, 2);
      }
      ctx.restore();
    } else if (fx.id === "bloom") {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      ctx.fillStyle = `rgba(255, 240, 220, ${(0.18 * intensity).toFixed(2)})`;
      ctx.fillRect(0, 0, outW, outH);
      ctx.restore();
    } else if (fx.id === "vhs") {
      ctx.save();
      ctx.fillStyle = `rgba(0, 0, 0, ${(0.28 * intensity).toFixed(2)})`;
      for (let y = 0; y < outH; y += 6) {
        ctx.fillRect(0, y, outW, 2);
      }
      ctx.restore();
    } else if (fx.id === "glitch" || fx.id === "chromatic") {
      const shift = Math.round((8 + audioReactiveBoost * 18) * intensity);
      const barY = ((Math.sin(globalTime * 19) * 0.5 + 0.5) * outH) | 0;
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      ctx.fillStyle = `rgba(255, 40, 90, ${(0.18 * intensity).toFixed(2)})`;
      ctx.fillRect(shift, barY, outW - shift, 14);
      ctx.fillStyle = `rgba(34, 211, 238, ${(0.18 * intensity).toFixed(2)})`;
      ctx.fillRect(-shift, (barY + 34) % outH, outW, 10);
      ctx.restore();
    } else if (fx.id === "pixelate") {
      const factor = Math.max(0.08, 0.25 - intensity * 0.16);
      if (!sharedBlurCanvas) sharedBlurCanvas = document.createElement("canvas");
      const pw = Math.max(24, Math.round(outW * factor));
      const ph = Math.max(24, Math.round(outH * factor));
      sharedBlurCanvas.width = pw;
      sharedBlurCanvas.height = ph;
      const bctx = sharedBlurCanvas.getContext("2d");
      bctx.drawImage(ctx.canvas, 0, 0, pw, ph);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sharedBlurCanvas, 0, 0, outW, outH);
      ctx.restore();
    }
  }

  if (clip.audioReactive?.target === "chromatic" && audioReactiveBoost > 0.15) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.strokeStyle = `rgba(99, 102, 241, ${(audioReactiveBoost * 0.45).toFixed(2)})`;
    ctx.lineWidth = Math.round(4 + audioReactiveBoost * 12);
    ctx.strokeRect(4, 4, outW - 8, outH - 8);
    ctx.restore();
  }
}

function drawBlurredRegions(ctx, sourceEl, outW, outH, clip, sourceTime) {
  if (!clip.faceBlurEnabled || !Array.isArray(clip.faceBlurTrack) || clip.faceBlurTrack.length === 0) {
    return;
  }
  const box = sampleTrackAtSourceTime(clip.faceBlurTrack, sourceTime);
  if (!box) return;

  const cx = ((box.xPct ?? 50) / 100) * outW;
  const cy = ((box.yPct ?? 35) / 100) * outH;
  const r = ((box.radiusPct ?? 14) / 100) * Math.min(outW, outH);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.filter = "blur(20px)";
  ctx.drawImage(ctx.canvas, 0, 0);
  if (sourceEl && !ctx.filter.includes("blur")) {
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fill();
  }
  ctx.restore();
}

function drawTextOverlays(ctx, outW, outH, overlays, globalTime, clipEnergy = 0) {
  for (const ov of overlays || []) {
    if (!ov.text || !ov.text.trim()) continue;
    if (globalTime < ov.startSec || globalTime > ov.endSec) continue;

    const animAge = globalTime - ov.startSec;
    const animDur = 0.28;
    const p = Math.min(1, Math.max(0, animAge / animDur));

    let animScale = 1;
    let animAlpha = ov.opacity ?? 1;
    let animYOffset = 0;
    let displayText = ov.text;

    if (ov.animation === "pop") {
      animScale = p < 1 ? 0.65 + 0.4 * EASING_FUNCTIONS.easeOut(p) : 1;
    } else if (ov.animation === "bounce") {
      animScale = p < 1 ? 0.55 + 0.45 * EASING_FUNCTIONS.bounce(p) : 1;
    } else if (ov.animation === "fade") {
      animAlpha *= p;
    } else if (ov.animation === "slide") {
      animYOffset = (1 - EASING_FUNCTIONS.easeOut(p)) * 36;
      animAlpha *= p;
    } else if (ov.animation === "typewriter") {
      const charProgress = Math.min(1, animAge / Math.max(0.4, (ov.endSec - ov.startSec) * 0.65));
      displayText = ov.text.slice(0, Math.max(1, Math.ceil(ov.text.length * charProgress)));
    }

    const baseFontSize = Math.round(((ov.fontSize || 42) / 720) * outW);
    const fontMeta = FONT_OPTIONS.find((f) => f.id === ov.font) || FONT_OPTIONS[0];
    ctx.save();
    ctx.globalAlpha = animAlpha;
    ctx.font = `700 ${baseFontSize}px ${fontMeta.css}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    let cx = ((ov.xPct ?? 50) / 100) * outW;
    let cy = ((ov.yPct ?? 48) / 100) * outH + animYOffset;

    if (Array.isArray(ov.motionTrack) && ov.motionTrack.length > 0) {
      const pt = sampleTrackAtSourceTime(ov.motionTrack, globalTime);
      if (pt) {
        cx = (pt.xPct / 100) * outW;
        cy = (pt.yPct / 100) * outH;
      }
    }

    ctx.translate(cx, cy);
    const pulseScale = ov.audioReactive ? 1 + clipEnergy * 0.14 : 1;
    ctx.scale(animScale * pulseScale, animScale * pulseScale);

    const maxWidth = outW * 0.84;
    const rawLines = displayText.split(/\r?\n/);
    const lines = [];
    for (const raw of rawLines) {
      const words = raw.split(/\s+/).filter(Boolean);
      let line = "";
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > maxWidth && line) {
          lines.push(line);
          line = word;
        } else {
          line = test;
        }
      }
      if (line) lines.push(line);
    }
    if (lines.length === 0) {
      ctx.restore();
      continue;
    }

    const lineHeight = baseFontSize * 1.24;
    const blockH = lines.length * lineHeight;
    const startY = -blockH / 2 + lineHeight / 2;

    for (let i = 0; i < lines.length; i++) {
      const textLine = lines[i];
      const ly = startY + i * lineHeight;
      const metrics = ctx.measureText(textLine);
      const padX = baseFontSize * 0.45;
      const padY = baseFontSize * 0.22;

      if (ov.style === "pill" || ov.style === "subtitle" || ov.style === "gradient") {
        if (ov.style === "gradient") {
          const grad = ctx.createLinearGradient(-metrics.width / 2, ly, metrics.width / 2, ly);
          grad.addColorStop(0, ov.bgColor || "#6366f1");
          grad.addColorStop(1, "#ec4899");
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle =
            ov.style === "subtitle" ? "rgba(10, 12, 18, 0.78)" : ov.bgColor || "#ffffff";
        }
        drawRoundedRect(
          ctx,
          -metrics.width / 2 - padX,
          ly - lineHeight / 2 - padY / 2,
          metrics.width + padX * 2,
          lineHeight + padY,
          ov.style === "subtitle" ? 8 : 14
        );
        ctx.fill();
      }

      if (ov.style === "outline") {
        ctx.lineWidth = Math.max(4, baseFontSize * 0.14);
        ctx.strokeStyle = "rgba(0, 0, 0, 0.9)";
        ctx.lineJoin = "round";
        ctx.strokeText(textLine, 0, ly);
      }

      if (ov.style === "minimal" || ov.shadow) {
        ctx.shadowColor = "rgba(0, 0, 0, 0.78)";
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 3;
      }

      ctx.fillStyle =
        ov.style === "pill"
          ? ov.textColor || "#09090b"
          : ov.textColor || "#ffffff";
      ctx.fillText(textLine, 0, ly);
    }

    ctx.restore();
  }
}

function drawStickers(ctx, outW, outH, stickers, globalTime, clipEnergy = 0) {
  for (const st of stickers || []) {
    if (globalTime < st.startSec || globalTime > st.endSec) continue;
    let cx = ((st.xPct ?? 72) / 100) * outW;
    let cy = ((st.yPct ?? 26) / 100) * outH;
    if (Array.isArray(st.motionTrack) && st.motionTrack.length > 0) {
      const pt = sampleTrackAtSourceTime(st.motionTrack, globalTime);
      if (pt) {
        cx = (pt.xPct / 100) * outW;
        cy = (pt.yPct / 100) * outH;
      }
    }

    const scale = (st.scale ?? 1) * (st.audioReactive ? 1 + clipEnergy * 0.25 : 1);
    const size = Math.round(((56 * scale) / 720) * outW);

    ctx.save();
    ctx.globalAlpha = st.opacity ?? 1;
    ctx.translate(cx, cy);
    ctx.rotate(((st.rotation || 0) * Math.PI) / 180);

    if (st.presetId === "rec" || st.presetId === "sub") {
      ctx.font = `800 ${Math.round(size * 0.42)}px Inter, sans-serif`;
      const tw = ctx.measureText(st.glyph).width;
      const pw = tw + size * 0.6;
      const ph = size * 0.75;
      ctx.fillStyle = st.presetId === "rec" ? "rgba(220,38,38,0.9)" : "#ef4444";
      drawRoundedRect(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(st.glyph, 0, 1);
    } else {
      ctx.font = `${size}px Apple Color Emoji, Segoe UI Emoji, Inter, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(st.glyph || "✨", 0, 0);
      if (st.caption) {
        ctx.font = `800 ${Math.round(size * 0.3)}px Inter, sans-serif`;
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "rgba(0,0,0,0.85)";
        ctx.lineWidth = 4;
        ctx.strokeText(st.caption, 0, size * 0.62);
        ctx.fillText(st.caption, 0, size * 0.62);
      }
    }

    ctx.restore();
  }
}

function renderSingleClipVideo({
  ctx,
  outW,
  outH,
  videoEl,
  clip,
  localPlayTime,
  playDuration,
  globalTime,
  sourceTime,
  hasBackgroundLayers = false,
  filterOverride = null,
}) {
  let reactiveBoost = 0;
  if (!clip) return reactiveBoost;

  const effClip = filterOverride ? { ...clip, ...filterOverride } : clip;
  const props = interpolateClipProps(effClip, localPlayTime, playDuration);
  const preset = FILTER_PRESETS.find((f) => f.id === effClip.filterPreset) || FILTER_PRESETS[0];

  if (effClip.audioReactive?.band && effClip.audioReactive.band !== "none") {
    reactiveBoost =
      getClipAudioEnergy(effClip, sourceTime, effClip.audioReactive.band) *
      (effClip.audioReactive.amount ?? 0.45);
  }

  const boostZoom = effClip.audioReactive?.target === "zoom" ? 1 + reactiveBoost * 0.16 : 1;
  const boostBright = effClip.audioReactive?.target === "brightness" ? reactiveBoost * 28 : 0;

  let sourceEl = null;
  let srcW = effClip.width || outW;
  let srcH = effClip.height || outH;

  if (effClip.isStillFrame && effClip.stillDataUrl) {
    sourceEl = getCachedImage(effClip.stillDataUrl);
    if (sourceEl) {
      srcW = sourceEl.naturalWidth || srcW;
      srcH = sourceEl.naturalHeight || srcH;
    }
  } else if (effClip.mediaType === "image" && effClip.objectUrl) {
    sourceEl = getCachedImage(effClip.objectUrl);
    if (sourceEl) {
      srcW = sourceEl.naturalWidth || srcW;
      srcH = sourceEl.naturalHeight || srcH;
    }
  } else if (videoEl && videoEl.readyState >= 2) {
    sourceEl = videoEl;
    srcW = videoEl.videoWidth || srcW;
    srcH = videoEl.videoHeight || srcH;
  }

  let motionScale = 1;
  if (effClip.mediaType === "image" && playDuration > 0) {
    const frac = Math.max(0, Math.min(1, localPlayTime / playDuration));
    if (effClip.imageMotion === "zoom-in") motionScale = 1 + frac * 0.1;
    else if (effClip.imageMotion === "zoom-out") motionScale = 1.1 - frac * 0.1;
  }

  if (sourceEl) {
    const keyedEl =
      effClip.chromaKey?.enabled || effClip.bgRemove?.enabled
        ? applyPixelKeying(sourceEl, srcW, srcH, effClip.chromaKey, effClip.bgRemove)
        : sourceEl;

    const kW = keyedEl === sourceEl ? srcW : keyedEl.width;
    const kH = keyedEl === sourceEl ? srcH : keyedEl.height;
    const { sx, sy, sw, sh } = computeClipSourceCropRect(effClip, kW, kH);

    const hueVal = (effClip.hue ?? preset.hue ?? 0) + (effClip.warmth ?? preset.warmth ?? 0) * 0.35;
    const filterParts = [
      `brightness(${Math.round(props.brightness + boostBright)}%)`,
      `contrast(${Math.round(props.contrast)}%)`,
      `saturate(${Math.round(props.saturate)}%)`,
    ];
    if ((preset.sepia || 0) > 0 || (effClip.warmth || 0) > 8) {
      const sep = Math.min(65, (preset.sepia || 0) + Math.max(0, (effClip.warmth || 0) * 0.5));
      filterParts.push(`sepia(${Math.round(sep)}%)`);
    }
    if (Math.abs(hueVal) > 1) filterParts.push(`hue-rotate(${Math.round(hueVal)}deg)`);
    const filterCss = filterParts.join(" ");

    let alpha = props.opacity;
    const fadeWindow = Math.min(0.45, playDuration * 0.25);
    if (effClip.fadeIn && localPlayTime < fadeWindow) {
      alpha *= Math.max(0, localPlayTime / fadeWindow);
    }
    if (effClip.fadeOut && playDuration - localPlayTime < fadeWindow) {
      alpha *= Math.max(0, (playDuration - localPlayTime) / fadeWindow);
    }

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.globalCompositeOperation = effClip.blendMode || "source-over";
    applyMaskClipPath(ctx, effClip.maskType, outW, outH);

    let reframeOffsetPx = 0;
    if (Array.isArray(effClip.autoReframeTrack) && effClip.autoReframeTrack.length > 0) {
      const rt = sampleTrackAtSourceTime(effClip.autoReframeTrack, sourceTime);
      if (rt && typeof rt.xFrac === "number") {
        reframeOffsetPx = (0.5 - rt.xFrac) * outW * 0.65;
      }
    }

    const framingMode = normalizeFramingMode(effClip.framingMode || effClip.fitMode);
    const focusBiasY =
      framingMode === "fill-focus" && effClip.panY === undefined ? -0.18 : (effClip.panY ?? 0);

    renderTransformedVideoFrame(ctx, keyedEl, {
      width: outW,
      height: outH,
      mode: framingMode,
      zoom: props.zoom,
      panX: effClip.panX ?? 0,
      panY: focusBiasY,
      matteColor: effClip.matteColor || "#0F0F10",
      skipBackgroundFill: hasBackgroundLayers,
      videoLayout: effClip.videoLayout || (hasBackgroundLayers ? "card" : "full"),
      videoCornerRadius: effClip.videoCornerRadius || 0,
      scale: effClip.scale ?? 1,
      xPct: effClip.xPct ?? 50,
      yPct: effClip.yPct ?? 50,
      shadow: Boolean(effClip.shadow),
      sx,
      sy,
      sw,
      sh,
      filterCss,
      rotation: props.rotation,
      flipH: Boolean(effClip.flipH),
      flipV: Boolean(effClip.flipV),
      extraScale: boostZoom * motionScale,
      extraOffsetXPx: (props.offsetX / 100) * outW + reframeOffsetPx,
      extraOffsetYPx: (props.offsetY / 100) * outH,
    });
    ctx.restore();
  }

  drawBlurredRegions(ctx, sourceEl, outW, outH, effClip, sourceTime);
  applyPostEffects(ctx, outW, outH, effClip, globalTime, reactiveBoost);
  return reactiveBoost;
}

/**
 * Shared Canvas2D frame renderer for live preview and high-speed / real-time export.
 * Strict draw order: Matte -> Background Images -> Video (with dual-source transitions) ->
 * Overlay Images -> Text Overlays -> Stickers -> Auto Captions -> Preview Guides.
 */
export function renderEditorFrame({
  ctx,
  outW,
  outH,
  ratioId = "9:16",
  videoEl,
  prevVideoEl = null,
  clip,
  localPlayTime,
  playDuration,
  transitionInfo = null,
  mediaLayers = [],
  overlays = [],
  stickers = [],
  captionChunks = [],
  autoCaptions = null,
  globalTime = 0,
  sourceTime = 0,
  showSafeZones = false,
  onionSkinImg = null,
  stylePreview = null,
  compareSplitPct = 55,
}) {
  ctx.clearRect(0, 0, outW, outH);
  ctx.fillStyle = clip?.matteColor || "#08090d";
  ctx.fillRect(0, 0, outW, outH);

  // Layer 2: Background Image Layers (behind video)
  const activeBgLayers = (mediaLayers || []).some(
    (l) =>
      (l.role || "overlay") === "background" &&
      globalTime >= (l.startSec ?? 0) &&
      globalTime <= (l.endSec ?? 9999)
  );
  if (activeBgLayers) {
    renderMediaLayers(ctx, mediaLayers, "background", globalTime, outW, outH, getCachedImage);
  }

  const drawVideoCore = (targetCtx, filterOverride = null) => {
    let reactiveBoost = 0;
    if (transitionInfo && transitionInfo.clipA && transitionInfo.clipB) {
      blendDualSeamFrames({
        targetCtx,
        outW,
        outH,
        type: transitionInfo.type,
        rawProgress: transitionInfo.progress,
        easing: transitionInfo.easing,
        drawA: (bufCtx) => {
          renderSingleClipVideo({
            ctx: bufCtx,
            outW,
            outH,
            videoEl: prevVideoEl || videoEl,
            clip: transitionInfo.clipA,
            localPlayTime: transitionInfo.localPlayTimeA,
            playDuration: transitionInfo.segA.playDuration,
            globalTime,
            sourceTime: transitionInfo.sourceTimeA,
            hasBackgroundLayers: activeBgLayers,
            filterOverride,
          });
        },
        drawB: (bufCtx) => {
          reactiveBoost = renderSingleClipVideo({
            ctx: bufCtx,
            outW,
            outH,
            videoEl,
            clip: transitionInfo.clipB,
            localPlayTime: transitionInfo.localPlayTimeB,
            playDuration: transitionInfo.segB.playDuration,
            globalTime,
            sourceTime: transitionInfo.sourceTimeB,
            hasBackgroundLayers: activeBgLayers,
            filterOverride,
          });
        },
      });
    } else if (clip) {
      reactiveBoost = renderSingleClipVideo({
        ctx: targetCtx,
        outW,
        outH,
        videoEl,
        clip,
        localPlayTime,
        playDuration,
        globalTime,
        sourceTime,
        hasBackgroundLayers: activeBgLayers,
        filterOverride,
      });
    }
    return reactiveBoost;
  };

  let reactiveBoost = 0;
  if (stylePreview && stylePreview.patch) {
    const splitX = Math.round((Math.max(0, Math.min(100, compareSplitPct)) / 100) * outW);
    if (splitX > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX, outH);
      ctx.clip();
      reactiveBoost = drawVideoCore(ctx, null);
      ctx.restore();
    }
    if (splitX < outW) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(splitX, 0, outW - splitX, outH);
      ctx.clip();
      reactiveBoost = drawVideoCore(ctx, stylePreview.patch);
      ctx.restore();
    }
  } else {
    reactiveBoost = drawVideoCore(ctx, null);
  }

  // Layer 5: Foreground Overlay Images (over video)
  renderMediaLayers(ctx, mediaLayers, "overlay", globalTime, outW, outH, getCachedImage);

  // Layer 6 & 7: Text Overlays & Stickers
  drawTextOverlays(ctx, outW, outH, overlays, globalTime, reactiveBoost);
  drawStickers(ctx, outW, outH, stickers, globalTime, reactiveBoost);

  // Layer 8: Animated Auto Captions
  if (autoCaptions?.enabled && Array.isArray(captionChunks) && captionChunks.length > 0) {
    renderCaptionFrame(ctx, {
      width: outW,
      height: outH,
      currentTime: globalTime,
      chunks: captionChunks,
      styleId: autoCaptions.styleId || "shorts-pop",
      options: autoCaptions,
    });
  }

  // Preview-only Onion Skin + Safe Zones (never passed true in export)
  if (onionSkinImg) {
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.drawImage(onionSkinImg, 0, 0, outW, outH);
    ctx.restore();
  }

  if (showSafeZones) {
    drawSafeZoneOverlay(ctx, outW, outH, ratioId);
  }
}

/* ---------------- Export Pipeline (MP4 WebCodecs / WebM / GIF) ---------------- */

function seekPlayerExact(mediaEl, targetTime) {
  return new Promise((resolve) => {
    const safe = Math.max(0, Number(targetTime) || 0);
    if (Math.abs((mediaEl.currentTime || 0) - safe) <= 0.008 && mediaEl.readyState >= 2) {
      resolve();
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      mediaEl.removeEventListener("seeked", finish);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, 750);
    mediaEl.addEventListener("seeked", finish, { once: true });
    try {
      mediaEl.currentTime = safe;
    } catch {
      finish();
    }
  });
}

function loadExportVideo(clip) {
  return new Promise((resolve, reject) => {
    if (clip.isStillFrame || clip.mediaType === "image") {
      resolve(null);
      return;
    }
    const vid = document.createElement("video");
    vid.playsInline = true;
    vid.muted = true;
    vid.preload = "auto";
    vid.src = clip.objectUrl;

    const timer = setTimeout(() => reject(new Error(`Timed out loading ${clip.name}`)), 12000);
    vid.onerror = () => {
      clearTimeout(timer);
      reject(new Error(`Failed to decode ${clip.name}`));
    };
    vid.onloadeddata = async () => {
      clearTimeout(timer);
      await seekPlayerExact(vid, clip.reversed ? (clip.trimEnd ?? clip.duration) : (clip.trimStart ?? 0));
      resolve(vid);
    };
  });
}

function loadExportAudio(musicTrack) {
  return new Promise((resolve) => {
    if (!musicTrack?.objectUrl) {
      resolve(null);
      return;
    }
    const audio = document.createElement("audio");
    audio.preload = "auto";
    audio.loop = true;
    audio.src = musicTrack.objectUrl;
    const timer = setTimeout(() => resolve(null), 6000);
    audio.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    audio.oncanplay = () => {
      clearTimeout(timer);
      resolve(audio);
    };
  });
}

async function exportAsGif({
  clips,
  mediaLayers = [],
  overlays,
  stickers,
  captionChunks,
  autoCaptions,
  aspectId,
  totalDuration,
  segments,
  onProgress,
  abortSignal,
}) {
  const dims = resolveExportDimensions(aspectId, "720p", clips);
  const scale = Math.min(1, 540 / Math.max(dims.width, dims.height));
  const outW = Math.round((dims.width * scale) / 2) * 2;
  const outH = Math.round((dims.height * scale) / 2) * 2;

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const players = await Promise.all(clips.map((c) => loadExportVideo(c)));

  const fps = 12;
  const frameStep = 1 / fps;
  const delayMs = Math.round(1000 / fps);
  const gif = GIFEncoder();

  try {
    const totalFrames = Math.max(1, Math.floor(totalDuration * fps));
    for (let f = 0; f < totalFrames; f++) {
      if (abortSignal?.aborted) throw new Error("Export cancelled.");
      const t = f * frameStep;
      const hit = findSegmentAtTime(segments, t);
      const trInfo = findActiveTransitionAtTime(segments, t);
      if (hit) {
        let vid = players[hit.index];
        let prevVid = null;
        if (trInfo) {
          const pA = players[trInfo.indexA];
          const pB = players[trInfo.indexB];
          if (pA) await seekPlayerExact(pA, trInfo.sourceTimeA);
          if (pB) await seekPlayerExact(pB, trInfo.sourceTimeB);
          prevVid = pA;
          vid = pB;
        } else if (vid) {
          await seekPlayerExact(vid, hit.sourceTime);
        }
        renderEditorFrame({
          ctx,
          outW,
          outH,
          ratioId: aspectId,
          videoEl: vid,
          prevVideoEl: prevVid,
          clip: hit.segment.clip,
          localPlayTime: hit.localPlayTime,
          playDuration: hit.segment.playDuration,
          transitionInfo: trInfo,
          mediaLayers,
          overlays,
          stickers,
          captionChunks,
          autoCaptions,
          globalTime: t,
          sourceTime: hit.sourceTime,
          showSafeZones: false,
        });
      }
      const { data } = ctx.getImageData(0, 0, outW, outH);
      const palette = quantize(data, 256);
      const indexed = applyPalette(data, palette);
      gif.writeFrame(indexed, outW, outH, { palette, delay: delayMs, repeat: 0 });
      onProgress?.(Math.min(99, Math.round(((f + 1) / totalFrames) * 100)));
      if (f % 4 === 0) await new Promise((r) => setTimeout(r, 0));
    }

    gif.finish();
    const bytes = gif.bytes();
    const blob = new Blob([bytes], { type: "image/gif" });
    const filename = `gritreach-edit-${Date.now()}.gif`;
    const file = new File([blob], filename, { type: "image/gif" });
    const url = URL.createObjectURL(blob);
    onProgress?.(100);
    return {
      blob,
      url,
      file,
      filename,
      format: "gif",
      sizeFormatted: formatFileSize(blob.size),
      durationFormatted: formatDuration(totalDuration),
    };
  } finally {
    for (const p of players) {
      if (p) {
        p.pause();
        p.removeAttribute("src");
        p.load();
      }
    }
  }
}

async function renderMixedAudioForMp4({ clips, segments, musicTrack, totalDuration, autoDucking }) {
  const AudioCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const DecodeCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx || !DecodeCtx) return null;

  const sampleRate = 48000;
  const length = Math.max(1, Math.ceil(totalDuration * sampleRate));
  const offline = new AudioCtx(2, length, sampleRate);
  const decodeCtx = new DecodeCtx();
  let hasAnyAudio = false;

  try {
    // Decode unique blobs
    const bufferCache = new Map();
    const decodeBlob = async (blob) => {
      if (!blob) return null;
      if (bufferCache.has(blob)) return bufferCache.get(blob);
      try {
        const arr = await blob.arrayBuffer();
        const buf = await decodeCtx.decodeAudioData(arr);
        bufferCache.set(blob, buf);
        return buf;
      } catch {
        return null;
      }
    };

    for (const seg of segments) {
      const clip = seg.clip;
      if (clip.isStillFrame || clip.mediaType === "image" || clip.muted || (clip.volume ?? 1) <= 0 || clip.reversed) continue;
      const buf = await decodeBlob(clip.file);
      if (!buf) continue;

      hasAnyAudio = true;
      const src = offline.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = Math.max(0.25, clip.speed || 1);

      let chain = src;
      if (clip.noiseReduction) {
        const hp = offline.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 110;
        chain.connect(hp);
        chain = hp;
      }
      if (clip.eqBass) {
        const b = offline.createBiquadFilter();
        b.type = "lowshelf";
        b.frequency.value = 160;
        b.gain.value = clip.eqBass;
        chain.connect(b);
        chain = b;
      }
      if (clip.eqMid) {
        const m = offline.createBiquadFilter();
        m.type = "peaking";
        m.frequency.value = 1100;
        m.gain.value = clip.eqMid;
        chain.connect(m);
        chain = m;
      }
      if (clip.eqTreble) {
        const tr = offline.createBiquadFilter();
        tr.type = "highshelf";
        tr.frequency.value = 4200;
        tr.gain.value = clip.eqTreble;
        chain.connect(tr);
        chain = tr;
      }

      const gain = offline.createGain();
      const baseVol = Math.min(1.5, Math.max(0, clip.volume ?? 1)) * (clip.loudnessNorm ? 1.25 : 1);
      const clipFadeIn = Math.min(seg.playDuration * 0.45, Math.max(0, Number(clip.audioFadeInSec || 0)));
      const clipFadeOut = Math.min(seg.playDuration * 0.45, Math.max(0, Number(clip.audioFadeOutSec || 0)));
      if (clipFadeIn > 0.04) {
        gain.gain.setValueAtTime(0.001, seg.startAt);
        gain.gain.linearRampToValueAtTime(baseVol, seg.startAt + clipFadeIn);
      } else {
        gain.gain.setValueAtTime(baseVol, seg.startAt);
      }
      if (clipFadeOut > 0.04 && seg.endAt - clipFadeOut > seg.startAt + clipFadeIn) {
        gain.gain.setValueAtTime(baseVol, seg.endAt - clipFadeOut);
        gain.gain.linearRampToValueAtTime(0.001, seg.endAt);
      }

      // Equal-power audio crossfades across adjoining transition seams
      if (seg.index > 0) {
        const prevSeg = segments[seg.index - 1];
        const trIn = normalizeTransitionIn(clip.transitionIn);
        if (trIn.type !== "none" && trIn.audioCrossfade !== false) {
          const effIn = getEffectiveTransitionDuration(
            prevSeg.playDuration,
            seg.playDuration,
            trIn.durationSec
          );
          const fadeDur = Math.min(seg.playDuration * 0.45, Math.max(0.08, effIn * 0.6));
          if (fadeDur > 0.05) {
            const curveIn = new Float32Array(12);
            for (let k = 0; k < 12; k++) {
              curveIn[k] = baseVol * computeEqualPowerCrossfadeGains(k / 11).inGain;
            }
            gain.gain.setValueAtTime(0, seg.startAt);
            gain.gain.setValueCurveAtTime(curveIn, seg.startAt, fadeDur);
          }
        }
      }
      if (seg.index < segments.length - 1) {
        const nextSeg = segments[seg.index + 1];
        const trNext = normalizeTransitionIn(nextSeg.clip?.transitionIn);
        if (trNext.type !== "none" && trNext.audioCrossfade !== false) {
          const effOut = getEffectiveTransitionDuration(
            seg.playDuration,
            nextSeg.playDuration,
            trNext.durationSec
          );
          const fadeDur = Math.min(seg.playDuration * 0.45, Math.max(0.08, effOut * 0.6));
          if (fadeDur > 0.05 && seg.endAt - fadeDur > seg.startAt) {
            const curveOut = new Float32Array(12);
            for (let k = 0; k < 12; k++) {
              curveOut[k] = baseVol * computeEqualPowerCrossfadeGains(k / 11).outGain;
            }
            gain.gain.setValueCurveAtTime(curveOut, seg.endAt - fadeDur, fadeDur);
          }
        }
      }

      chain.connect(gain);
      gain.connect(offline.destination);

      const offset = Math.max(0, clip.trimStart ?? 0);
      const srcDur = Math.max(0.1, (clip.trimEnd ?? buf.duration) - offset);
      src.start(seg.startAt, offset, srcDur);
    }

    if (musicTrack?.file && !musicTrack.muted && (musicTrack.volume ?? 0.35) > 0) {
      const mBuf = await decodeBlob(musicTrack.file);
      if (mBuf) {
        hasAnyAudio = true;
        const mSrc = offline.createBufferSource();
        mSrc.buffer = mBuf;
        mSrc.loop = true;

        const mGain = offline.createGain();
        const mStart = musicTrack.startSec ?? 0;
        const mEnd = Math.min(totalDuration, musicTrack.endSec ?? totalDuration);
        const mSpan = Math.max(0.1, mEnd - mStart);
        const baseMVol = musicTrack.volume ?? 0.35;
        const fadeInSec = Math.min(mSpan * 0.4, Math.max(0, musicTrack.fadeInSec || 0));
        const fadeOutSec = Math.min(mSpan * 0.4, Math.max(0, musicTrack.fadeOutSec || 0));

        if (fadeInSec > 0.04) {
          mGain.gain.setValueAtTime(0.001, mStart);
          mGain.gain.linearRampToValueAtTime(baseMVol, mStart + fadeInSec);
        } else {
          mGain.gain.setValueAtTime(baseMVol, mStart);
        }

        if (autoDucking && musicTrack.duckUnderSpeech !== false) {
          const duckTarget = baseMVol * Math.max(0.05, Math.min(0.95, Number(musicTrack.duckVolume ?? 0.28)));
          for (const seg of segments) {
            for (const slot of seg.clip.speechSlots || []) {
              const absStart = seg.startAt + Math.max(0, slot.startSec - (seg.clip.trimStart ?? 0)) / Math.max(0.25, seg.clip.speed || 1);
              const absEnd = seg.startAt + Math.max(0, slot.endSec - (seg.clip.trimStart ?? 0)) / Math.max(0.25, seg.clip.speed || 1);
              if (absEnd > mStart + fadeInSec && absStart < mEnd - fadeOutSec) {
                mGain.gain.linearRampToValueAtTime(duckTarget, Math.max(mStart + fadeInSec, absStart));
                mGain.gain.setValueAtTime(duckTarget, Math.min(mEnd - fadeOutSec, absEnd));
                mGain.gain.linearRampToValueAtTime(baseMVol, Math.min(mEnd - fadeOutSec, absEnd + 0.25));
              }
            }
          }
        }

        if (fadeOutSec > 0.04 && mEnd - fadeOutSec > mStart + fadeInSec) {
          mGain.gain.setValueAtTime(baseMVol, mEnd - fadeOutSec);
          mGain.gain.linearRampToValueAtTime(0.001, mEnd);
        }

        mSrc.connect(mGain);
        mGain.connect(offline.destination);
        const trimOff = Math.max(0, Math.min(mBuf.duration - 0.1, musicTrack.trimStart || 0));
        mSrc.start(mStart, trimOff, mSpan);
      }
    }

    if (!hasAnyAudio && clips.every((c) => c.volume === 0)) return null;
    const rendered = await offline.startRendering();
    return rendered;
  } catch {
    return null;
  } finally {
    decodeCtx.close().catch(() => {});
  }
}

async function exportAsWebCodecsMp4({
  clips,
  mediaLayers = [],
  overlays,
  stickers,
  captionChunks,
  autoCaptions,
  aspectId,
  resolution,
  fps,
  musicTrack,
  autoDucking,
  totalDuration,
  segments,
  onProgress,
  abortSignal,
}) {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") {
    throw new Error("WebCodecs unavailable");
  }

  const { width: outW, height: outH } = resolveExportDimensions(aspectId, resolution, clips);
  const candidateCodecs =
    outW >= 2500
      ? ["avc1.640033", "avc1.64002a", "avc1.4d0032", "avc1.42001f"]
      : ["avc1.640028", "avc1.4d0028", "avc1.42001f"];

  let videoConfig = null;
  for (const codec of candidateCodecs) {
    const cfg = {
      codec,
      width: outW,
      height: outH,
      bitrate: outW >= 2500 ? 16_000_000 : outW >= 1280 ? 6_500_000 : 3_200_000,
      framerate: fps,
    };
    const sup = await VideoEncoder.isConfigSupported(cfg).catch(() => ({ supported: false }));
    if (sup?.supported) {
      videoConfig = cfg;
      break;
    }
  }
  if (!videoConfig) {
    throw new Error("H.264 VideoEncoder unsupported in this browser");
  }

  const audioBuffer = await renderMixedAudioForMp4({
    clips,
    segments,
    musicTrack,
    totalDuration,
    autoDucking,
  });

  const canEncodeAac =
    audioBuffer &&
    typeof AudioEncoder !== "undefined" &&
    typeof AudioData !== "undefined" &&
    (await AudioEncoder.isConfigSupported({
      codec: "mp4a.40.2",
      sampleRate: audioBuffer.sampleRate,
      numberOfChannels: audioBuffer.numberOfChannels,
      bitrate: 128_000,
    }).then((s) => s.supported).catch(() => false));

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: "avc", width: outW, height: outH, frameRate: fps },
    audio: canEncodeAac
      ? {
          codec: "aac",
          numberOfChannels: audioBuffer.numberOfChannels,
          sampleRate: audioBuffer.sampleRate,
        }
      : undefined,
    fastStart: "in-memory",
  });

  let encodeError = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encodeError = err;
    },
  });
  videoEncoder.configure(videoConfig);

  let audioEncoder = null;
  if (canEncodeAac) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
        encodeError = err;
      },
    });
    audioEncoder.configure({
      codec: "mp4a.40.2",
      sampleRate: audioBuffer.sampleRate,
      numberOfChannels: audioBuffer.numberOfChannels,
      bitrate: 128_000,
    });
  }

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  const players = await Promise.all(clips.map((c) => loadExportVideo(c)));

  try {
    const totalFrames = Math.max(1, Math.round(totalDuration * fps));
    const frameDurUs = Math.round(1_000_000 / fps);

    for (let i = 0; i < totalFrames; i++) {
      if (abortSignal?.aborted) throw new Error("Export cancelled.");
      if (encodeError) throw encodeError;

      const t = i / fps;
      const hit = findSegmentAtTime(segments, t);
      const trInfo = findActiveTransitionAtTime(segments, t);
      if (hit) {
        let vid = players[hit.index];
        let prevVid = null;
        if (trInfo) {
          const pA = players[trInfo.indexA];
          const pB = players[trInfo.indexB];
          if (pA) await seekPlayerExact(pA, trInfo.sourceTimeA);
          if (pB) await seekPlayerExact(pB, trInfo.sourceTimeB);
          prevVid = pA;
          vid = pB;
        } else if (vid) {
          await seekPlayerExact(vid, hit.sourceTime);
        }
        renderEditorFrame({
          ctx,
          outW,
          outH,
          ratioId: aspectId,
          videoEl: vid,
          prevVideoEl: prevVid,
          clip: hit.segment.clip,
          localPlayTime: hit.localPlayTime,
          playDuration: hit.segment.playDuration,
          transitionInfo: trInfo,
          mediaLayers,
          overlays,
          stickers,
          captionChunks,
          autoCaptions,
          globalTime: t,
          sourceTime: hit.sourceTime,
          showSafeZones: false,
        });
      }

      const vFrame = new VideoFrame(canvas, {
        timestamp: i * frameDurUs,
        duration: frameDurUs,
      });
      videoEncoder.encode(vFrame, { keyFrame: i % (fps * 2) === 0 });
      vFrame.close();

      while (videoEncoder.encodeQueueSize > 8) {
        await new Promise((r) => setTimeout(r, 8));
      }
      onProgress?.(Math.min(92, Math.round(((i + 1) / totalFrames) * 92)));
    }

    await videoEncoder.flush();
    videoEncoder.close();

    if (audioEncoder && audioBuffer) {
      const ch = audioBuffer.numberOfChannels;
      const sr = audioBuffer.sampleRate;
      const totalSamples = audioBuffer.length;
      const chunkFrames = 4096;
      const c0 = audioBuffer.getChannelData(0);
      const c1 = ch > 1 ? audioBuffer.getChannelData(1) : c0;

      for (let off = 0; off < totalSamples; off += chunkFrames) {
        const n = Math.min(chunkFrames, totalSamples - off);
        const planar = new Float32Array(n * ch);
        planar.set(c0.subarray(off, off + n), 0);
        if (ch > 1) planar.set(c1.subarray(off, off + n), n);
        const ad = new AudioData({
          format: "f32-planar",
          sampleRate: sr,
          numberOfFrames: n,
          numberOfChannels: ch,
          timestamp: Math.round((off / sr) * 1_000_000),
          data: planar,
        });
        audioEncoder.encode(ad);
        ad.close();
      }
      await audioEncoder.flush();
      audioEncoder.close();
    }

    muxer.finalize();
    const blob = new Blob([target.buffer], { type: "video/mp4" });
    const filename = `gritreach-edit-${Date.now()}.mp4`;
    const file = new File([blob], filename, { type: "video/mp4" });
    const url = URL.createObjectURL(blob);
    onProgress?.(100);
    return {
      blob,
      url,
      file,
      filename,
      format: "mp4",
      sizeFormatted: formatFileSize(blob.size),
      durationFormatted: formatDuration(totalDuration),
    };
  } finally {
    try {
      if (videoEncoder.state !== "closed") videoEncoder.close();
    } catch {
      // Ignore
    }
    try {
      if (audioEncoder && audioEncoder.state !== "closed") audioEncoder.close();
    } catch {
      // Ignore
    }
    for (const p of players) {
      if (p) {
        p.pause();
        p.removeAttribute("src");
        p.load();
      }
    }
  }
}

function pickRecorderMime(preferred = "webm") {
  if (typeof MediaRecorder === "undefined") return { mimeType: "", ext: "webm" };
  const mp4Candidates = [
    { mimeType: "video/mp4;codecs=avc1,mp4a.40.2", ext: "mp4" },
    { mimeType: "video/mp4", ext: "mp4" },
  ];
  const webmCandidates = [
    { mimeType: "video/webm;codecs=vp9,opus", ext: "webm" },
    { mimeType: "video/webm;codecs=vp8,opus", ext: "webm" },
    { mimeType: "video/webm", ext: "webm" },
  ];
  const order =
    preferred === "mp4" ? [...mp4Candidates, ...webmCandidates] : [...webmCandidates, ...mp4Candidates];
  for (const c of order) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return { mimeType: "", ext: "webm" };
}

/**
 * Exports full multi-clip timeline in MP4, WebM, or GIF, supporting 480p-4K, 30/60fps,
 * 3-band EQ, noise reduction, auto-ducking, speed ramps, keyframes, masks, effects & stickers.
 */
export async function exportEditedProject({
  clips,
  mediaLayers = [],
  overlays = [],
  stickers = [],
  transcriptWords = [],
  autoCaptions = null,
  aspectId = "9:16",
  resolution = "1080p",
  fps = 30,
  format = "mp4",
  musicTrack = null,
  autoDucking = true,
  onProgress,
  abortSignal,
}) {
  if (!Array.isArray(clips) || clips.length === 0) {
    throw new Error("Add at least one video clip before exporting.");
  }

  const { totalDuration, segments } = computeTimelineMap(clips);
  if (totalDuration <= 0.2) {
    throw new Error("Timeline is too short to export.");
  }

  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }
  await preloadImagesForExport(mediaLayers, clips);

  const activePreset = autoCaptions?.enabled ? getCaptionPreset(autoCaptions.styleId) : null;
  const wordsCap = autoCaptions?.wordsPerLine || activePreset?.defaultWordsPerLine || 3;
  const captionChunks =
    autoCaptions?.enabled && Array.isArray(transcriptWords) && transcriptWords.length > 0
      ? buildCaptionChunks(transcriptWords, {
          maxWordsPerLine: wordsCap,
          maxCharsPerLine: wordsCap <= 2 ? 14 : 24,
        })
      : [];

  if (format === "gif") {
    return exportAsGif({
      clips,
      mediaLayers,
      overlays,
      stickers,
      captionChunks,
      autoCaptions,
      aspectId,
      resolution,
      totalDuration,
      segments,
      onProgress,
      abortSignal,
    });
  }

  if (format === "mp4") {
    try {
      return await exportAsWebCodecsMp4({
        clips,
        mediaLayers,
        overlays,
        stickers,
        captionChunks,
        autoCaptions,
        aspectId,
        resolution,
        fps,
        musicTrack,
        autoDucking,
        totalDuration,
        segments,
        onProgress,
        abortSignal,
      });
    } catch (err) {
      if (err.message === "Export cancelled.") throw err;
      // Fall back cleanly to MediaRecorder if WebCodecs H.264 is unsupported
      onProgress?.(4, "Browser H.264 encoder unavailable — falling back to MediaRecorder...");
    }
  }

  if (typeof MediaRecorder === "undefined") {
    throw new Error("Your browser does not support video export (MediaRecorder & WebCodecs unavailable).");
  }

  const { width: outW, height: outH } = resolveExportDimensions(aspectId, resolution, clips);
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable.");

  const players = await Promise.all(
    clips.map(async (c) => {
      const p = await loadExportVideo(c);
      if (p) p.muted = false;
      return p;
    })
  );
  const musicAudio = await loadExportAudio(musicTrack);

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  let audioCtx = null;
  let audioDest = null;
  let musicGainNode = null;
  const playerGains = [];

  if (AudioCtx) {
    try {
      audioCtx = new AudioCtx();
      if (audioCtx.state === "suspended") await audioCtx.resume();
      audioDest = audioCtx.createMediaStreamDestination();

      for (let i = 0; i < players.length; i++) {
        if (!players[i] || clips[i].reversed) {
          playerGains.push(null);
          continue;
        }
        const gain = audioCtx.createGain();
        gain.gain.value = 0;
        const src = audioCtx.createMediaElementSource(players[i]);
        src.connect(gain);
        gain.connect(audioDest);
        playerGains.push(gain);
      }

      if (musicAudio) {
        musicGainNode = audioCtx.createGain();
        musicGainNode.gain.value = 0;
        const mSrc = audioCtx.createMediaElementSource(musicAudio);
        mSrc.connect(musicGainNode);
        musicGainNode.connect(audioDest);
      }
    } catch {
      audioCtx = null;
      audioDest = null;
    }
  }

  const stream = canvas.captureStream(fps);
  if (audioDest) {
    for (const track of audioDest.stream.getAudioTracks()) {
      stream.addTrack(track);
    }
  }

  const { mimeType, ext } = pickRecorderMime(format);
  const chunks = [];
  const recorder = mimeType
    ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: outW >= 1920 ? 8_000_000 : 4_200_000 })
    : new MediaRecorder(stream);

  const musicStart = musicTrack?.startSec ?? 0;
  const musicEnd = musicTrack?.endSec ?? totalDuration;
  const musicVol = musicTrack?.volume ?? 0.35;

  return new Promise((resolve, reject) => {
    let rafId = 0;
    let finished = false;
    let currentIdx = -1;
    let startWallMs = 0;
    let musicStarted = false;

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      for (const p of players) {
        if (!p) continue;
        try {
          p.pause();
          p.removeAttribute("src");
          p.load();
        } catch {
          // Ignore
        }
      }
      if (musicAudio) {
        try {
          musicAudio.pause();
          musicAudio.removeAttribute("src");
          musicAudio.load();
        } catch {
          // Ignore
        }
      }
      for (const t of stream.getTracks()) t.stop();
      audioCtx?.close?.().catch(() => {});
    };

    const handleAbort = () => {
      if (finished) return;
      finished = true;
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {
        // Ignore
      }
      cleanup();
      reject(new Error("Export cancelled."));
    };

    if (abortSignal) {
      if (abortSignal.aborted) {
        handleAbort();
        return;
      }
      abortSignal.addEventListener("abort", handleAbort, { once: true });
    }

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    recorder.onstop = () => {
      if (abortSignal) abortSignal.removeEventListener("abort", handleAbort);
      if (finished) return;
      finished = true;
      cleanup();
      const finalType = mimeType || chunks[0]?.type || "video/webm";
      const blob = new Blob(chunks, { type: finalType });
      const filename = `gritreach-edit-${Date.now()}.${ext}`;
      const file = new File([blob], filename, { type: finalType });
      const url = URL.createObjectURL(blob);
      resolve({
        blob,
        url,
        file,
        filename,
        format: ext,
        sizeFormatted: formatFileSize(blob.size),
        durationFormatted: formatDuration(totalDuration),
      });
    };

    const tick = (nowMs) => {
      if (finished) return;
      if (!startWallMs) startWallMs = nowMs;
      const globalTime = (nowMs - startWallMs) / 1000;

      if (globalTime >= totalDuration) {
        onProgress?.(100);
        if (recorder.state !== "inactive") recorder.stop();
        return;
      }

      const hit = findSegmentAtTime(segments, globalTime);
      let isSpeechActive = false;

      if (hit) {
        const clip = hit.segment.clip;
        isSpeechActive =
          autoDucking &&
          (clip.speechSlots || []).some(
            (s) => hit.sourceTime >= s.startSec && hit.sourceTime <= s.endSec
          );

        if (hit.index !== currentIdx) {
          if (currentIdx >= 0 && players[currentIdx]) {
            players[currentIdx].pause();
            if (playerGains[currentIdx]) playerGains[currentIdx].gain.value = 0;
          }
          currentIdx = hit.index;
          const nextVid = players[currentIdx];
          if (nextVid && !clip.reversed) {
            nextVid.playbackRate = Math.max(0.25, clip.speed || 1);
            if (playerGains[currentIdx]) {
              playerGains[currentIdx].gain.value = clip.volume ?? 1;
            }
            nextVid.play().catch(() => {});
          }
        } else if (players[currentIdx] && clip.reversed) {
          try {
            players[currentIdx].currentTime = hit.sourceTime;
          } catch {
            // Ignore reverse frame seek lag.
          }
        }

        const trInfo = findActiveTransitionAtTime(segments, globalTime);
        renderEditorFrame({
          ctx,
          outW,
          outH,
          ratioId: aspectId,
          videoEl: trInfo ? players[trInfo.indexB] : players[currentIdx],
          prevVideoEl: trInfo ? players[trInfo.indexA] : null,
          clip,
          localPlayTime: hit.localPlayTime,
          playDuration: hit.segment.playDuration,
          transitionInfo: trInfo,
          mediaLayers,
          overlays,
          stickers,
          captionChunks,
          autoCaptions,
          globalTime,
          sourceTime: hit.sourceTime,
          showSafeZones: false,
        });
      }

      if (musicAudio && musicGainNode) {
        const inMusic = globalTime >= musicStart && globalTime <= musicEnd;
        const duckRatio =
          musicTrack?.duckUnderSpeech === false
            ? 1
            : Math.max(0.05, Math.min(0.95, Number(musicTrack?.duckVolume ?? 0.28)));
        musicGainNode.gain.value = inMusic ? (isSpeechActive ? musicVol * duckRatio : musicVol) : 0;
        if (inMusic && !musicStarted) {
          musicStarted = true;
          musicAudio.currentTime = 0;
          musicAudio.play().catch(() => {});
        }
      }

      onProgress?.(Math.min(99, Math.round((globalTime / totalDuration) * 100)));
      rafId = requestAnimationFrame(tick);
    };

    recorder.start(250);
    rafId = requestAnimationFrame(tick);
  });
}

/**
 * Extracts and resamples a clip's trimmed audio track to 16kHz mono WAV and
 * transcribes it via /api/transcribe (Groq Whisper) with word-level timestamps.
 */
export async function transcribeClipWithWhisper(clip) {
  if (!clip?.file) throw new Error("Missing media file for transcription.");
  return extractAudioAndTranscribe(clip.file, {
    startSec: clip.trimStart ?? 0,
    endSec: clip.trimEnd ?? Infinity,
    name: `${clip.name || "clip"}.wav`,
  });
}
