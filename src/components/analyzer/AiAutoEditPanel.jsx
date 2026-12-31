import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Check,
  ChevronRight,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Music,
  Plus,
  RefreshCw,
  Sparkles,
  Sticker,
  Video,
  X,
} from "lucide-react";
import { transcribeVideoAssetsWithCache } from "./audioStitcher.js";
import { buildTimelineStateFromPlan } from "./editPlanApplier.js";
import { buildLocalAutoEditPlan } from "./localAutoEditPlanner.js";
import { BEAT_CD_DISCS, renderBeatDiscToFile } from "./sfxSynthesizer.js";
import { probeAudioTrack, probeImageLayerFile, probeVideoFile } from "./videoEditorEngine.js";
import { formatDuration } from "./videoUtils.js";

const MAX_VIDEOS = 8;
const MAX_IMAGES = 16;

const OVERLAY_RATIO_OPTIONS = [
  { id: "full", label: "Full Frame", scale: 1.0, fit: "cover", xPct: 50, yPct: 50 },
  { id: "half", label: "Half (50%)", scale: 0.55, fit: "contain", xPct: 50, yPct: 35 },
  { id: "pip-16-9", label: "PiP 16:9", scale: 0.48, fit: "cover", xPct: 50, yPct: 26 },
  { id: "pip-1-1", label: "PiP 1:1", scale: 0.42, fit: "cover", xPct: 74, yPct: 24 },
  { id: "pip-4-5", label: "PiP 4:5", scale: 0.45, fit: "cover", xPct: 74, yPct: 28 },
  { id: "corner", label: "Corner Logo", scale: 0.28, fit: "contain", xPct: 82, yPct: 14 },
];

function extractOverlayTimeFromPrompt(text) {
  const s = String(text || "");
  const range = s.match(/(?:from|between)\s*(\d+(?:\.\d+)?)\s*s?(?:ec|econds?)?\s*(?:to|-|–|and)\s*(\d+(?:\.\d+)?)\s*s?/i);
  if (range) {
    const start = Math.max(0, Number(range[1]) || 0);
    const end = Math.max(start + 0.5, Number(range[2]) || start + 3);
    return { startSec: start, endSec: end };
  }
  const atMatch = s.match(/(?:at|@)\s*(\d+(?:\.\d+)?)\s*s?(?:ec|econds?)?/i);
  if (atMatch) {
    const start = Math.max(0, Number(atMatch[1]) || 0);
    return { startSec: start, endSec: Number((start + 3.5).toFixed(1)) };
  }
  return { startSec: 2, endSec: 5.5 };
}

const STYLE_OPTIONS = [
  { id: "auto", label: "Auto" },
  { id: "viral-short", label: "Viral Short (9:16)" },
  { id: "clean-youtube", label: "Clean YouTube (16:9)" },
  { id: "meme-commentary", label: "Fast Commentary" },
  { id: "talking-head", label: "Talking Head" },
];

// Minimalist monochrome SVG vector stickers (rendered to transparent PNG data when added)
const MONO_STICKERS = [
  { id: "spark", label: "Spark", svg: `<polygon points="12,2 14.5,9.5 22,12 14.5,14.5 12,22 9.5,14.5 2,12 9.5,9.5"/>` },
  { id: "bolt", label: "Bolt", svg: `<polygon points="13,2 4,14 11,14 10,22 20,10 13,10"/>` },
  { id: "arrow", label: "Arrow", svg: `<path d="M5 12h13m-5-5l6 5-6 5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>` },
  { id: "badge", label: "Check", svg: `<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M8.5 12.5l2.5 2.5 4.8-5.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>` },
  { id: "star", label: "Star", svg: `<polygon points="12,2.5 15,8.8 21.8,9.8 16.8,14.5 18,21.2 12,18 6,21.2 7.2,14.5 2.2,9.8 9,8.8"/>` },
  { id: "frame", label: "Focus", svg: `<path d="M4 9V5h4M16 5h4v4M20 15v4h-4M8 19H4v-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>` },
];

async function renderMonoStickerToFile(sticker) {
  const size = 360;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const svgText = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" color="#ffffff" fill="#ffffff">${sticker.svg}</svg>`;
    const blob = new Blob([svgText], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    try {
      await new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          ctx.shadowColor = "rgba(0,0,0,0.65)";
          ctx.shadowBlur = 16;
          ctx.drawImage(img, 36, 36, size - 72, size - 72);
          resolve();
        };
        img.onerror = resolve;
        img.src = url;
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const pngBlob = await new Promise((res) => canvas.toBlob(res, "image/png"));
  return new File([pngBlob || new Blob()], `sticker-${sticker.id}.png`, { type: "image/png" });
}

export default function AiAutoEditPanel({
  loadedClips = [],
  loadedMediaLayers = [],
  loadedMusicTrack = null,
  variant = "light",
  onTrackUrls,
  onApplyBuiltState,
  onSwitchToTimeline,
  pushToast,
}) {
  const mediaInputRef = useRef(null);
  const audioInputRef = useRef(null);
  const textareaRef = useRef(null);
  const menuWrapRef = useRef(null);
  const streamEndRef = useRef(null);
  const ownedUrlsRef = useRef(new Set());
  const handedOffUrlsRef = useRef(new Set());
  const mountedRef = useRef(true);

  const [videoAssets, setVideoAssets] = useState([]);
  const [imageAssets, setImageAssets] = useState([]);
  const [musicAsset, setMusicAsset] = useState(null);
  const [recipeId, setRecipeId] = useState("auto");
  const [prompt, setPrompt] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [plusSubMenu, setPlusSubMenu] = useState(""); // '' | 'beats' | 'stickers'
  const [editingChipId, setEditingChipId] = useState("");
  const [historyItems, setHistoryItems] = useState([]);

  const [loadingAssets, setLoadingAssets] = useState(false);
  const [loadingBeatId, setLoadingBeatId] = useState("");
  const [buildStepIdx, setBuildStepIdx] = useState(-1); // -1 idle, 0 prepare, 1 listen, 2 plan
  const [buildStepNote, setBuildStepNote] = useState("");
  const [planResult, setPlanResult] = useState(null);
  const [cachedTranscripts, setCachedTranscripts] = useState(() => new Map());
  const [overlayQuestion, setOverlayQuestion] = useState(null); // { ratioId, role, startSec, endSec }
  const [overlayConfirmedKey, setOverlayConfirmedKey] = useState("");

  useEffect(() => {
    mountedRef.current = true;
    const owned = ownedUrlsRef.current;
    const handedOff = handedOffUrlsRef.current;
    return () => {
      mountedRef.current = false;
      // Never revoke URLs transferred to the active editor timeline!
      // Only clean up discarded local URLs that were never handed off or registered in parent.
      for (const u of owned) {
        if (!handedOff.has(u)) {
          // URLs tracked via onTrackUrls are managed by VideoEditorView's unmount cleanup.
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!plusMenuOpen) return undefined;
    const onOutside = (e) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target)) {
        setPlusMenuOpen(false);
        setPlusSubMenu("");
      }
    };
    window.addEventListener("pointerdown", onOutside);
    return () => window.removeEventListener("pointerdown", onOutside);
  }, [plusMenuOpen]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(120, Math.max(40, el.scrollHeight))}px`;
  }, [prompt]);

  const hasLoadedTimelineMedia =
    loadedClips.length > 0 || loadedMediaLayers.length > 0 || Boolean(loadedMusicTrack);
  const hasAttachments = videoAssets.length > 0 || imageAssets.length > 0 || Boolean(musicAsset);
  const canSend = (hasAttachments || prompt.trim().length > 0) && buildStepIdx < 0;

  function importLoadedMedia() {
    const nextVids = [];
    const nextImgs = [];
    for (const c of loadedClips) {
      if (c.mediaType === "image") {
        if (nextImgs.length < MAX_IMAGES) {
          nextImgs.push({
            id: c.id,
            name: c.name || "Image",
            label: "slide",
            intendedRole: "slide",
            width: c.width || 1080,
            height: c.height || 1080,
            objectUrl: c.objectUrl || "",
            file: c.file || null,
          });
        }
      } else if (nextVids.length < MAX_VIDEOS && !c.isStillFrame) {
        const frames = c.filmstrip?.length ? c.filmstrip : c.thumbnails || [];
        nextVids.push({
          id: c.id,
          name: c.name || "Video",
          label: "",
          duration: c.sourceDuration || c.duration || 5,
          sourceDuration: c.sourceDuration || c.duration || 5,
          width: c.width || 1280,
          height: c.height || 720,
          objectUrl: c.objectUrl || c.url || c.src || "",
          url: c.objectUrl || c.url || c.src || "",
          src: c.objectUrl || c.src || c.url || "",
          thumbnailUrl: c.thumbnailUrl || frames[0] || "",
          filmstrip: frames,
          thumbnails: frames,
          waveform: c.waveform || [],
          file: c.file || null,
        });
      }
    }
    for (const l of loadedMediaLayers) {
      if (nextImgs.length >= MAX_IMAGES) break;
      nextImgs.push({
        id: l.id,
        name: l.name || "Image",
        label: l.role === "background" ? "background" : "",
        intendedRole: l.role === "background" ? "background" : "overlay",
        width: l.naturalWidth || 1080,
        height: l.naturalHeight || 1080,
        objectUrl: l.objectUrl || "",
        file: l.file || null,
      });
    }
    setVideoAssets(nextVids);
    setImageAssets(nextImgs);
    if (loadedMusicTrack) setMusicAsset(loadedMusicTrack);
    setPlanResult(null);
    setPlusMenuOpen(false);
    setPlusSubMenu("");
    pushToast?.("Loaded project media", "info");
    return { nextVids, nextImgs };
  }

  async function ingestFiles(fileList) {
    const all = Array.from(fileList || []);
    if (all.length === 0) return;

    const videos = all.filter(
      (f) => f.type?.startsWith("video/") || /\.(mp4|mov|webm|m4v|mkv)$/i.test(f.name || "")
    );
    const images = all.filter(
      (f) => f.type?.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(f.name || "")
    );
    const audios = all.filter(
      (f) => f.type?.startsWith("audio/") || /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(f.name || "")
    );

    setLoadingAssets(true);
    try {
      const addedVids = [];
      for (const f of videos) {
        if (videoAssets.length + addedVids.length >= MAX_VIDEOS) {
          pushToast?.(`Max ${MAX_VIDEOS} videos per AI Edit batch.`, "info");
          break;
        }
        const probed = await probeVideoFile(f);
        if (!mountedRef.current) {
          URL.revokeObjectURL(probed.objectUrl);
          return;
        }
        ownedUrlsRef.current.add(probed.objectUrl);
        onTrackUrls?.("clip", probed.objectUrl);
        addedVids.push({ ...probed, label: "" });
      }
      if (addedVids.length) {
        setVideoAssets((prev) => [...prev, ...addedVids].slice(0, MAX_VIDEOS));
      }

      const addedImgs = [];
      for (const f of images) {
        if (imageAssets.length + addedImgs.length >= MAX_IMAGES) {
          pushToast?.(`Max ${MAX_IMAGES} images per AI Edit batch.`, "info");
          break;
        }
        const img = await probeImageLayerFile(f, "overlay");
        if (!mountedRef.current) {
          URL.revokeObjectURL(img.objectUrl);
          return;
        }
        ownedUrlsRef.current.add(img.objectUrl);
        onTrackUrls?.("clip", img.objectUrl);
        addedImgs.push({
          id: img.id,
          name: img.name,
          label: "",
          intendedRole: "auto",
          width: img.naturalWidth || 1080,
          height: img.naturalHeight || 1080,
          objectUrl: img.objectUrl,
          file: img.file,
        });
      }
      if (addedImgs.length) {
        setImageAssets((prev) => [...prev, ...addedImgs].slice(0, MAX_IMAGES));
      }

      if (audios.length > 0) {
        const music = await probeAudioTrack(audios[0]);
        if (!mountedRef.current) {
          URL.revokeObjectURL(music.objectUrl);
          return;
        }
        ownedUrlsRef.current.add(music.objectUrl);
        onTrackUrls?.("music", music.objectUrl);
        setMusicAsset({
          ...music,
          startSec: 0,
          endSec: music.duration,
          trimStart: 0,
          fadeInSec: 0.4,
          fadeOutSec: 1.2,
          volume: 0.3,
        });
      }
      setPlanResult(null);
    } catch (err) {
      pushToast?.(err?.message || "Could not load selected files.", "error");
    } finally {
      if (mountedRef.current) setLoadingAssets(false);
    }
  }

  async function addBuiltInSticker(sticker) {
    if (imageAssets.length >= MAX_IMAGES) {
      pushToast?.(`Max ${MAX_IMAGES} images per AI Edit batch.`, "info");
      return;
    }
    setPlusMenuOpen(false);
    setPlusSubMenu("");
    setLoadingAssets(true);
    try {
      const file = await renderMonoStickerToFile(sticker);
      const img = await probeImageLayerFile(file, "overlay");
      ownedUrlsRef.current.add(img.objectUrl);
      onTrackUrls?.("clip", img.objectUrl);
      setImageAssets((prev) => [
        ...prev,
        {
          id: img.id,
          name: `${sticker.label} Sticker`,
          label: "sticker",
          intendedRole: "overlay",
          width: img.naturalWidth || 360,
          height: img.naturalHeight || 360,
          objectUrl: img.objectUrl,
          file: img.file,
        },
      ]);
      setPlanResult(null);
    } finally {
      if (mountedRef.current) setLoadingAssets(false);
    }
  }

  async function pickBuiltInBeat(disc) {
    setPlusMenuOpen(false);
    setPlusSubMenu("");
    setLoadingBeatId(disc.id);
    try {
      const wavFile = await renderBeatDiscToFile(disc.id);
      const music = await probeAudioTrack(wavFile);
      ownedUrlsRef.current.add(music.objectUrl);
      onTrackUrls?.("music", music.objectUrl);
      setMusicAsset({
        ...music,
        startSec: 0,
        endSec: music.duration,
        trimStart: 0,
        fadeInSec: 0.4,
        fadeOutSec: 1.2,
        volume: 0.3,
      });
      setPlanResult(null);
    } finally {
      if (mountedRef.current) setLoadingBeatId("");
    }
  }

  function resolveEffectiveRecipe(activeVids) {
    if (recipeId !== "auto") return recipeId;
    const firstVid = activeVids[0];
    if (firstVid && firstVid.width > firstVid.height) {
      return "clean-youtube";
    }
    return "viral-short";
  }

  async function runBuildPlan(isReplan = false, confirmedOverlay = null) {
    let activeVideos = videoAssets;
    let activeImages = imageAssets;
    let activeMusic = musicAsset;

    if (activeVideos.length === 0 && activeImages.length === 0) {
      if (hasLoadedTimelineMedia) {
        const imported = importLoadedMedia();
        activeVideos = imported.nextVids;
        activeImages = imported.nextImgs;
        if (!activeMusic && loadedMusicTrack) activeMusic = loadedMusicTrack;
      }
    }

    if (activeVideos.length === 0 && activeImages.length === 0) {
      setPlusMenuOpen(true);
      pushToast?.("Attach a video or image with + first.", "info");
      return;
    }

    const instructionText = prompt.trim();
    const mentionsOverlay = /\b(overlay|image|photo|picture|logo|watermark|put .* on top|show .* at)\b/i.test(
      instructionText
    );
    const hasOverlayImages = activeImages.length > 0 && activeVideos.length > 0;
    const currentOverlayKey = `${activeImages.map((i) => i.id).join(",")}|${instructionText}`;
    if (
      !isReplan &&
      !confirmedOverlay &&
      (hasOverlayImages || mentionsOverlay) &&
      activeImages.length > 0 &&
      overlayConfirmedKey !== currentOverlayKey
    ) {
      const parsedTime = extractOverlayTimeFromPrompt(instructionText);
      setOverlayQuestion({
        ratioId: "half",
        role: activeImages[0]?.intendedRole === "background" ? "background" : "overlay",
        startSec: parsedTime.startSec,
        endSec: parsedTime.endSec,
      });
      window.setTimeout(() => streamEndRef.current?.scrollIntoView({ behavior: "smooth" }), 40);
      return;
    }

    const activeOverlayChoice = confirmedOverlay || null;
    const ratioMeta = activeOverlayChoice
      ? OVERLAY_RATIO_OPTIONS.find((r) => r.id === activeOverlayChoice.ratioId) || OVERLAY_RATIO_OPTIONS[1]
      : null;
    const enrichedInstruction = activeOverlayChoice && ratioMeta
      ? `${instructionText ? `${instructionText}. ` : ""}Overlay image as ${activeOverlayChoice.role} (${ratioMeta.label}, scale ${ratioMeta.scale}, fit ${ratioMeta.fit}) from ${activeOverlayChoice.startSec}s to ${activeOverlayChoice.endSec}s.`
      : instructionText;
    const styleLabel = STYLE_OPTIONS.find((s) => s.id === recipeId)?.label || "Auto";
    if (!isReplan) {
      const assetSummary = [
        activeVideos.length ? `${activeVideos.length} video${activeVideos.length > 1 ? "s" : ""}` : "",
        activeImages.length ? `${activeImages.length} image${activeImages.length > 1 ? "s" : ""}` : "",
        activeMusic ? activeMusic.name : "",
      ]
        .filter(Boolean)
        .join(" · ");

      setHistoryItems((prev) => [
        ...prev,
        {
          id: `msg-${Date.now()}`,
          styleLabel,
          assetSummary,
          text: instructionText || "Cut pauses, lead with the strongest hook, and sync captions.",
        },
      ]);
      window.setTimeout(() => streamEndRef.current?.scrollIntoView({ behavior: "smooth" }), 40);
    }

    const effectiveRecipe = resolveEffectiveRecipe(activeVideos);
    setBuildStepIdx(0);
    setBuildStepNote("Preparing audio & media...");

    try {
      let tMap = cachedTranscripts;
      if (activeVideos.some((v) => v.file)) {
        setBuildStepIdx(1);
        tMap = await transcribeVideoAssetsWithCache(activeVideos, {
          onProgress: (msg) => setBuildStepNote(msg),
        });
        if (!mountedRef.current) return;
        setCachedTranscripts(tMap);
      }

      setBuildStepIdx(2);
      setBuildStepNote("Planning cuts, framing & captions...");

      const compactVideos = activeVideos.map((v) => {
        const t = tMap.get(v.id);
        return {
          id: v.id,
          name: v.name,
          label: v.label,
          durationSec: Number((v.duration || 5).toFixed(2)),
          width: v.width || 1280,
          height: v.height || 720,
          speechSummary: t?.speechSummary || [],
          pauses: t?.pauses || [],
        };
      });

      const compactImages = activeImages.map((img) => ({
        id: img.id,
        name: img.name,
        label: img.label,
        intendedRole: activeOverlayChoice?.role || img.intendedRole || "auto",
        overlayScale: ratioMeta?.scale,
        overlayFit: ratioMeta?.fit,
        overlayXPct: ratioMeta?.xPct,
        overlayYPct: ratioMeta?.yPct,
        overlayStartSec: activeOverlayChoice?.startSec,
        overlayEndSec: activeOverlayChoice?.endSec,
        width: img.width || 1080,
        height: img.height || 1080,
      }));

      let finalPlan = null;
      let modeLabel = "Local Director · Instant";

      try {
        const res = await fetch("/api/ai-edit-plan", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recipeId: effectiveRecipe,
            prompt: enrichedInstruction,
            videos: compactVideos,
            images: compactImages,
            music: activeMusic
              ? { name: activeMusic.name, durationSec: activeMusic.duration || 30 }
              : null,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 402 || data?.code === "upgrade_required") {
          window.dispatchEvent(
            new CustomEvent("pp:open-pricing", {
              detail: {
                kind: "limit_reached",
                reason: data?.error || "You've hit your Free plan limit for AI Edit. Upgrade to Pro to keep going.",
              },
            })
          );
          pushToast?.(data?.error || "Free plan limit reached. Upgrade to Pro to keep going.", "error");
          return;
        }
        if (res.ok && data?.plan && !data.fallbackToLocal) {
          finalPlan = data.plan;
          modeLabel = `GritReach AI (${data.modelUsed || "Director"})`;
        }
      } catch {
        // Clean local fallback handled below.
      }

      if (!finalPlan) {
        finalPlan = buildLocalAutoEditPlan({
          recipeId: effectiveRecipe,
          prompt: enrichedInstruction,
          videos: compactVideos,
          images: compactImages,
          hasMusic: Boolean(activeMusic),
        });
      }

      const builtState = buildTimelineStateFromPlan(finalPlan, {
        videoAssets: activeVideos,
        imageAssets: activeImages,
        transcriptsById: tMap,
        musicTrack: activeMusic,
        prompt: instructionText,
      });

      if (!mountedRef.current) return;
      setPlanResult({
        plan: finalPlan,
        builtState,
        modeLabel,
      });
      if (!isReplan) setPrompt("");
      window.setTimeout(() => streamEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    } catch (err) {
      pushToast?.(err?.message || "Could not build edit plan.", "error");
    } finally {
      if (mountedRef.current) {
        setBuildStepIdx(-1);
        setBuildStepNote("");
      }
    }
  }

  function handleComposerKeyDown(e) {
    const isCoarseMobile =
      typeof window !== "undefined" &&
      (window.innerWidth <= 768 || window.matchMedia?.("(pointer: coarse)")?.matches);
    if (e.key === "Enter" && !e.shiftKey && !isCoarseMobile) {
      e.preventDefault();
      if (canSend) runBuildPlan(false);
    }
  }

  const editingVideo = videoAssets.find((v) => v.id === editingChipId);
  const editingImage = imageAssets.find((i) => i.id === editingChipId);
  const showActiveFeed =
    historyItems.length > 0 || buildStepIdx >= 0 || Boolean(planResult) || Boolean(overlayQuestion);

  return (
    <div
      className={`pp-gemini-edit-shell${variant === "dark" ? " is-dark-surface" : ""}${
        dragOver ? " is-over" : ""
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        ingestFiles(e.dataTransfer?.files);
      }}
    >
      {/* Hidden native inputs triggered directly inside tap handlers for iOS/Android compatibility */}
      <input
        ref={mediaInputRef}
        type="file"
        multiple
        accept="video/*,image/png,image/jpeg,image/webp,image/gif"
        className="pp-sr-only"
        onChange={(e) => {
          ingestFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/mpeg,audio/wav,audio/m4a,audio/aac,audio/ogg,audio/*"
        className="pp-sr-only"
        onChange={(e) => {
          ingestFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {/* CLEAN OPEN UPPER AREA */}
      <div className="pp-gemini-stage">
        {!showActiveFeed ? (
          <div className="pp-gemini-empty">
            <h2 className="pp-gemini-heading">GritReach AI Edit</h2>
            <p className="pp-gemini-sub">
              Add clips, audio, or images and say how to cut them.
            </p>
            {onSwitchToTimeline && (
              <button
                type="button"
                className="pp-gemini-blank-link"
                onClick={onSwitchToTimeline}
              >
                Open blank timeline
              </button>
            )}
          </div>
        ) : (
          <div className="pp-gemini-feed">
            {historyItems.map((item) => (
              <div key={item.id} className="pp-gemini-user-bubble">
                {item.assetSummary && (
                  <div className="pp-gemini-bubble-meta">
                    <span>{item.assetSummary}</span>
                    <span>· {item.styleLabel}</span>
                  </div>
                )}
                <p>{item.text}</p>
              </div>
            ))}

            {overlayQuestion && (
              <div className="pp-gemini-plan-card" role="region" aria-label="Image overlay ratio options">
                <div className="pp-ai-review-head">
                  <span className="pp-optional-badge">Quick Question</span>
                  <strong>How should we overlay your image?</strong>
                </div>

                <div className="pp-field" style={{ marginTop: 8 }}>
                  <span className="pp-label">Overlay Ratio &amp; Size</span>
                  <div className="pp-pill-group">
                    {OVERLAY_RATIO_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`pp-view-pill${overlayQuestion.ratioId === opt.id ? " is-active" : ""}`}
                        onClick={() =>
                          setOverlayQuestion((prev) => (prev ? { ...prev, ratioId: opt.id } : prev))
                        }
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pp-field" style={{ marginTop: 8 }}>
                  <span className="pp-label">Placement</span>
                  <div className="pp-pill-group">
                    {[
                      { id: "overlay", label: "Over Video" },
                      { id: "background", label: "Behind Video" },
                      { id: "slide", label: "Inline Slide" },
                    ].map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        className={`pp-view-pill${overlayQuestion.role === r.id ? " is-active" : ""}`}
                        onClick={() =>
                          setOverlayQuestion((prev) => (prev ? { ...prev, role: r.id } : prev))
                        }
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pp-project-row-2" style={{ marginTop: 8 }}>
                  <div className="pp-field">
                    <span className="pp-label">Start (sec)</span>
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      className="pp-input pp-input-xs"
                      value={overlayQuestion.startSec}
                      onChange={(e) =>
                        setOverlayQuestion((prev) =>
                          prev ? { ...prev, startSec: Math.max(0, Number(e.target.value) || 0) } : prev
                        )
                      }
                    />
                  </div>
                  <div className="pp-field">
                    <span className="pp-label">End (sec)</span>
                    <input
                      type="number"
                      min={0.5}
                      step={0.5}
                      className="pp-input pp-input-xs"
                      value={overlayQuestion.endSec}
                      onChange={(e) =>
                        setOverlayQuestion((prev) =>
                          prev
                            ? {
                                ...prev,
                                endSec: Math.max(prev.startSec + 0.5, Number(e.target.value) || prev.startSec + 3),
                              }
                            : prev
                        )
                      }
                    />
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8, marginTop: 12, justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-sm"
                    onClick={() => setOverlayQuestion(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="pp-btn-primary pp-btn-sm"
                    onClick={() => {
                      const choice = { ...overlayQuestion };
                      const key = `${imageAssets.map((i) => i.id).join(",")}|${prompt.trim()}`;
                      setOverlayConfirmedKey(key);
                      setOverlayQuestion(null);
                      runBuildPlan(false, choice);
                    }}
                  >
                    Confirm &amp; Build Edit
                  </button>
                </div>
              </div>
            )}

            {buildStepIdx >= 0 && (
              <div className="pp-gemini-progress-card" role="status">
                <div className="pp-gemini-progress-head">
                  <Loader2 size={14} className="pp-spin" />
                  <span>{buildStepNote || "Building your cut..."}</span>
                </div>
                <div className="pp-ai-steps-strip">
                  {["1. Prepare audio", "2. Listen & cache words", "3. Plan timeline"].map(
                    (label, idx) => (
                      <span
                        key={label}
                        className={`pp-ai-step-pill${
                          idx === buildStepIdx
                            ? " is-current"
                            : idx < buildStepIdx
                              ? " is-done"
                              : ""
                        }`}
                      >
                        {label}
                      </span>
                    )
                  )}
                </div>
              </div>
            )}

            {planResult && (
              <div className="pp-gemini-plan-card">
                <div className="pp-ai-review-head">
                  <span className="pp-optional-badge">{planResult.modeLabel}</span>
                  <strong>
                    {planResult.builtState.aspectId} ·{" "}
                    {formatDuration(planResult.builtState.totalDuration)}
                  </strong>
                </div>

                <p className="pp-ai-review-summary">{planResult.plan.summary}</p>

                {planResult.builtState.durationNote && (
                  <p
                    className="pp-ai-review-summary"
                    style={{
                      fontSize: "0.78rem",
                      opacity: 0.85,
                      padding: "6px 10px",
                      borderRadius: 8,
                      border: "1px solid var(--border-subtle, #DDDCD6)",
                      marginTop: 6,
                    }}
                  >
                    {planResult.builtState.durationNote}
                  </p>
                )}

                <div className="pp-ai-review-stats">
                  <div>
                    <small>Clips / Slides</small>
                    <strong>{planResult.builtState.clips.length}</strong>
                  </div>
                  <div>
                    <small>Overlays</small>
                    <strong>{planResult.builtState.mediaLayers.length}</strong>
                  </div>
                  <div>
                    <small>Captions</small>
                    <strong>
                      {planResult.builtState.autoCaptions.enabled
                        ? `${planResult.builtState.transcriptWords.length}w`
                        : "Off"}
                    </strong>
                  </div>
                  <div>
                    <small>Music</small>
                    <strong>{planResult.builtState.musicTrack ? "Ducked" : "None"}</strong>
                  </div>
                </div>

                <div className="pp-ai-review-segs">
                  {planResult.builtState.clips.slice(0, 5).map((c, idx) => (
                    <div key={c.id} className="pp-ai-review-seg-row">
                      <span>
                        {idx + 1}. {c.mediaType === "image" ? "IMG · " : ""}
                        {c.name}
                      </span>
                      <span>
                        {formatDuration((c.trimEnd ?? c.duration) - (c.trimStart ?? 0))}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pp-gemini-plan-actions">
                  <button
                    type="button"
                    className="pp-gemini-apply-btn"
                    onClick={() => {
                      const st = planResult.builtState;
                      for (const c of st?.clips || []) {
                        if (c?.objectUrl) {
                          handedOffUrlsRef.current.add(c.objectUrl);
                          onTrackUrls?.("clip", c.objectUrl);
                        }
                      }
                      for (const l of st?.mediaLayers || []) {
                        if (l?.objectUrl) {
                          handedOffUrlsRef.current.add(l.objectUrl);
                          onTrackUrls?.("clip", l.objectUrl);
                        }
                      }
                      if (st?.musicTrack?.objectUrl) {
                        handedOffUrlsRef.current.add(st.musicTrack.objectUrl);
                        onTrackUrls?.("music", st.musicTrack.objectUrl);
                      }
                      onApplyBuiltState?.(st);
                    }}
                  >
                    <Check size={15} />
                    <span>Apply to Timeline</span>
                  </button>
                  <button
                    type="button"
                    className="pp-gemini-replan-btn"
                    onClick={() => runBuildPlan(true)}
                    disabled={buildStepIdx >= 0}
                  >
                    <RefreshCw size={13} />
                    <span>Re-Plan</span>
                  </button>
                </div>
              </div>
            )}
            <div ref={streamEndRef} />
          </div>
        )}
      </div>

      {/* UNIFIED ASK-GEMINI STYLE COMPOSER BOX */}
      <div className="pp-gemini-composer-dock">
        <div className="pp-gemini-composer-box">
          {/* Chip metadata popover when tapping an attachment chip */}
          {(editingVideo || editingImage) && (
            <div className="pp-gemini-chip-editor">
              <div className="pp-gemini-chip-editor-head">
                <strong>{editingVideo ? editingVideo.name : editingImage.name}</strong>
                <button
                  type="button"
                  className="pp-icon-btn"
                  onClick={() => setEditingChipId("")}
                  aria-label="Close chip editor"
                >
                  <X size={12} />
                </button>
              </div>
              {editingImage && (
                <div className="pp-pill-group">
                  {["auto", "overlay", "background", "slide"].map((roleOpt) => (
                    <button
                      key={roleOpt}
                      type="button"
                      className={`pp-view-pill${
                        (editingImage.intendedRole || "auto") === roleOpt ? " is-active" : ""
                      }`}
                      onClick={() =>
                        setImageAssets((prev) =>
                          prev.map((x) =>
                            x.id === editingImage.id ? { ...x, intendedRole: roleOpt } : x
                          )
                        )
                      }
                    >
                      {roleOpt}
                    </button>
                  ))}
                </div>
              )}
              <input
                type="text"
                className="pp-input pp-input-xs"
                maxLength={28}
                placeholder="Optional tag"
                value={editingVideo ? editingVideo.label || "" : editingImage.label || ""}
                onChange={(e) => {
                  const val = e.target.value;
                  if (editingVideo) {
                    setVideoAssets((prev) =>
                      prev.map((x) => (x.id === editingVideo.id ? { ...x, label: val } : x))
                    );
                  } else if (editingImage) {
                    setImageAssets((prev) =>
                      prev.map((x) => (x.id === editingImage.id ? { ...x, label: val } : x))
                    );
                  }
                }}
              />
            </div>
          )}

          {/* Top attachment strip ONLY when >= 1 file attached */}
          {hasAttachments && (
            <div className="pp-gemini-attach-strip">
              {videoAssets.map((v) => (
                <div key={v.id} className="pp-gemini-chip">
                  <button
                    type="button"
                    className="pp-gemini-chip-main"
                    onClick={() => setEditingChipId((prev) => (prev === v.id ? "" : v.id))}
                    title="Tap to add a short tag"
                  >
                    <span className="pp-gemini-chip-thumb">
                      {v.thumbnailUrl ? <img src={v.thumbnailUrl} alt="" /> : <Film size={13} />}
                    </span>
                    <span className="pp-gemini-chip-copy">
                      <strong>{v.name}</strong>
                      <small>
                        {formatDuration(v.duration)}
                        {v.label ? ` · ${v.label}` : ""}
                      </small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="pp-gemini-chip-x"
                    onClick={() => {
                      setVideoAssets((prev) => prev.filter((x) => x.id !== v.id));
                      if (editingChipId === v.id) setEditingChipId("");
                    }}
                    aria-label={`Remove ${v.name}`}
                  >
                    <X size={10} strokeWidth={2.5} />
                  </button>
                </div>
              ))}

              {imageAssets.map((img) => (
                <div key={img.id} className="pp-gemini-chip">
                  <button
                    type="button"
                    className="pp-gemini-chip-main"
                    onClick={() => setEditingChipId((prev) => (prev === img.id ? "" : img.id))}
                    title="Tap to set image placement or tag"
                  >
                    <span className="pp-gemini-chip-thumb">
                      {img.objectUrl ? <img src={img.objectUrl} alt="" /> : <ImageIcon size={13} />}
                    </span>
                    <span className="pp-gemini-chip-copy">
                      <strong>{img.name}</strong>
                      <small>
                        {img.intendedRole || "auto"}
                        {img.label ? ` · ${img.label}` : ""}
                      </small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="pp-gemini-chip-x"
                    onClick={() => {
                      setImageAssets((prev) => prev.filter((x) => x.id !== img.id));
                      if (editingChipId === img.id) setEditingChipId("");
                    }}
                    aria-label={`Remove ${img.name}`}
                  >
                    <X size={10} strokeWidth={2.5} />
                  </button>
                </div>
              ))}

              {musicAsset && (
                <div className="pp-gemini-chip">
                  <div className="pp-gemini-chip-main">
                    <span className="pp-gemini-chip-thumb">
                      <Music size={13} />
                    </span>
                    <span className="pp-gemini-chip-copy">
                      <strong>{musicAsset.name}</strong>
                      <small>{formatDuration(musicAsset.duration)} · Audio</small>
                    </span>
                  </div>
                  <button
                    type="button"
                    className="pp-gemini-chip-x"
                    onClick={() => setMusicAsset(null)}
                    aria-label={`Remove ${musicAsset.name}`}
                  >
                    <X size={10} strokeWidth={2.5} />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Middle compact 1-line auto-growing textarea (16px mobile, zero e.g. clutter) */}
          <textarea
            ref={textareaRef}
            rows={1}
            maxLength={800}
            className="pp-gemini-textarea"
            placeholder="Describe your edit"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleComposerKeyDown}
          />

          {/* Bottom single-line control row */}
          <div className="pp-gemini-controls-row">
            <div className="pp-gemini-controls-left">
              <div ref={menuWrapRef} className="pp-gemini-plus-wrap">
                <button
                  type="button"
                  className={`pp-gemini-plus-btn${plusMenuOpen ? " is-open" : ""}`}
                  onClick={() => {
                    setPlusMenuOpen((v) => !v);
                    setPlusSubMenu("");
                  }}
                  aria-expanded={plusMenuOpen}
                  aria-label="Attach videos, images, audio, beats, or stickers"
                  disabled={loadingAssets}
                >
                  {loadingAssets ? (
                    <Loader2 size={17} className="pp-spin" />
                  ) : (
                    <Plus size={18} strokeWidth={2.1} />
                  )}
                </button>

                {plusMenuOpen && (
                  <div className="pp-gemini-plus-menu" role="menu">
                    {plusSubMenu === "" && (
                      <>
                        <button
                          type="button"
                          className="pp-gemini-menu-item"
                          onClick={() => {
                            setPlusMenuOpen(false);
                            mediaInputRef.current?.click();
                          }}
                        >
                          <Video size={15} />
                          <span>Videos &amp; Images</span>
                        </button>
                        <button
                          type="button"
                          className="pp-gemini-menu-item"
                          onClick={() => {
                            setPlusMenuOpen(false);
                            audioInputRef.current?.click();
                          }}
                        >
                          <Music size={15} />
                          <span>Audio / Music</span>
                        </button>
                        {hasLoadedTimelineMedia && (
                          <button
                            type="button"
                            className="pp-gemini-menu-item"
                            onClick={importLoadedMedia}
                          >
                            <Layers size={15} />
                            <span>Use loaded project media</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="pp-gemini-menu-item is-sub"
                          onClick={() => setPlusSubMenu("beats")}
                        >
                          <Sparkles size={15} />
                          <span>Built-in beats</span>
                          <ChevronRight size={14} className="pp-menu-chevron" />
                        </button>
                        <button
                          type="button"
                          className="pp-gemini-menu-item is-sub"
                          onClick={() => setPlusSubMenu("stickers")}
                        >
                          <Sticker size={15} />
                          <span>Quick stickers</span>
                          <ChevronRight size={14} className="pp-menu-chevron" />
                        </button>
                      </>
                    )}

                    {plusSubMenu === "beats" && (
                      <>
                        <button
                          type="button"
                          className="pp-gemini-menu-back"
                          onClick={() => setPlusSubMenu("")}
                        >
                          ← Built-in beats
                        </button>
                        {BEAT_CD_DISCS.map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            className="pp-gemini-menu-item"
                            disabled={Boolean(loadingBeatId)}
                            onClick={() => pickBuiltInBeat(d)}
                          >
                            <Music size={14} />
                            <span>{loadingBeatId === d.id ? "Generating..." : d.title}</span>
                          </button>
                        ))}
                      </>
                    )}

                    {plusSubMenu === "stickers" && (
                      <>
                        <button
                          type="button"
                          className="pp-gemini-menu-back"
                          onClick={() => setPlusSubMenu("")}
                        >
                          ← Quick stickers
                        </button>
                        {MONO_STICKERS.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            className="pp-gemini-menu-item"
                            onClick={() => addBuiltInSticker(st)}
                          >
                            <Sticker size={14} />
                            <span>{st.label}</span>
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                )}
              </div>

              <select
                aria-label="Edit style"
                className="pp-gemini-style-pill"
                value={recipeId}
                onChange={(e) => {
                  setRecipeId(e.target.value);
                  setPlanResult(null);
                }}
              >
                {STYLE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="pp-gemini-send-btn"
              disabled={!canSend}
              onClick={() => runBuildPlan(false)}
              aria-label="Build edit"
              title="Build edit"
            >
              {buildStepIdx >= 0 ? (
                <Loader2 size={17} className="pp-spin" />
              ) : (
                <ArrowUp size={18} strokeWidth={2.3} />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
