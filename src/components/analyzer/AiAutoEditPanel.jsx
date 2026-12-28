import { useEffect, useRef, useState } from "react";
import {
  Check,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Music,
  RefreshCw,
  Sparkles,
  Sticker,
  Upload,
  Wand2,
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

const EDIT_RECIPES = [
  {
    id: "viral-short",
    label: "Viral Short (9:16)",
    desc: "Fast hook first, pauses trimmed, bold Shorts captions",
  },
  {
    id: "clean-youtube",
    label: "Clean YouTube (16:9)",
    desc: "Crisp 16:9 cut, smooth dissolves, minimal studio captions",
  },
  {
    id: "meme-commentary",
    label: "Fast Commentary / Meme",
    desc: "Punchy pace, pill captions, expressive overlays & stickers",
  },
  {
    id: "talking-head",
    label: "Talking Head / Podcast",
    desc: "Tight dialogue flow, editorial captions, soft background music",
  },
];

const QUICK_CHIPS = [
  "Under 30s",
  "Under 60s",
  "Keep full length",
  "Bold yellow captions",
  "Minimal captions",
  "No captions",
  "Add music low",
  "Use my stickers",
  "Cinematic look",
  "Blur background",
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
  onTrackUrls,
  onApplyBuiltState,
  onSwitchToTimeline,
  pushToast,
}) {
  const fileInputRef = useRef(null);
  const ownedUrlsRef = useRef(new Set());
  const mountedRef = useRef(true);

  const [videoAssets, setVideoAssets] = useState([]);
  const [imageAssets, setImageAssets] = useState([]);
  const [musicAsset, setMusicAsset] = useState(null);
  const [recipeId, setRecipeId] = useState("viral-short");
  const [prompt, setPrompt] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const [loadingAssets, setLoadingAssets] = useState(false);
  const [loadingBeatId, setLoadingBeatId] = useState("");
  const [buildStepIdx, setBuildStepIdx] = useState(-1); // -1 idle, 0 decode, 1 listen, 2 plan
  const [buildStepNote, setBuildStepNote] = useState("");
  const [planResult, setPlanResult] = useState(null);
  const [cachedTranscripts, setCachedTranscripts] = useState(() => new Map());

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const hasLoadedTimelineMedia =
    loadedClips.length > 0 || loadedMediaLayers.length > 0 || Boolean(loadedMusicTrack);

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
        nextVids.push({
          id: c.id,
          name: c.name || "Video",
          label: "",
          duration: c.duration || 5,
          width: c.width || 1280,
          height: c.height || 720,
          objectUrl: c.objectUrl || "",
          thumbnailUrl: c.thumbnailUrl || "",
          thumbnails: c.thumbnails || [],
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
    pushToast?.("Loaded project media into AI Edit", "info");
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

  function appendPromptChip(chip) {
    setPrompt((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return chip;
      if (trimmed.toLowerCase().includes(chip.toLowerCase())) return prev;
      return `${trimmed}, ${chip}`.slice(0, 800);
    });
  }

  async function runBuildPlan() {
    if (videoAssets.length === 0 && imageAssets.length === 0) {
      pushToast?.("Add at least one video or image first.", "error");
      return;
    }

    setBuildStepIdx(0);
    setBuildStepNote("Checking media & transcript cache...");

    try {
      let tMap = cachedTranscripts;
      if (videoAssets.some((v) => v.file)) {
        setBuildStepIdx(1);
        tMap = await transcribeVideoAssetsWithCache(videoAssets, {
          onProgress: (msg) => setBuildStepNote(msg),
        });
        if (!mountedRef.current) return;
        setCachedTranscripts(tMap);
      }

      setBuildStepIdx(2);
      setBuildStepNote("Planning cuts, framing, captions & music...");

      const compactVideos = videoAssets.map((v) => {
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

      const compactImages = imageAssets.map((img) => ({
        id: img.id,
        name: img.name,
        label: img.label,
        intendedRole: img.intendedRole || "auto",
        width: img.width || 1080,
        height: img.height || 1080,
      }));

      let finalPlan = null;
      let modeLabel = "Local Director · Instant";

      try {
        const res = await fetch("/api/ai-edit-plan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recipeId,
            prompt,
            videos: compactVideos,
            images: compactImages,
            music: musicAsset
              ? { name: musicAsset.name, durationSec: musicAsset.duration || 30 }
              : null,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.plan && !data.fallbackToLocal) {
            finalPlan = data.plan;
            modeLabel = `AI Director (${data.modelUsed || "Groq"})`;
          }
        }
      } catch {
        // Clean local fallback handled below.
      }

      if (!finalPlan) {
        finalPlan = buildLocalAutoEditPlan({
          recipeId,
          prompt,
          videos: compactVideos,
          images: compactImages,
          hasMusic: Boolean(musicAsset),
        });
      }

      const builtState = buildTimelineStateFromPlan(finalPlan, {
        videoAssets,
        imageAssets,
        transcriptsById: tMap,
        musicTrack: musicAsset,
      });

      if (!mountedRef.current) return;
      setPlanResult({
        plan: finalPlan,
        builtState,
        modeLabel,
      });
    } catch (err) {
      pushToast?.(err?.message || "Could not build edit plan.", "error");
    } finally {
      if (mountedRef.current) {
        setBuildStepIdx(-1);
        setBuildStepNote("");
      }
    }
  }

  return (
    <div className="pp-ai-edit-shell">
      <div className="pp-ai-edit-grid">
        {/* LEFT COLUMN: ASSETS + RECIPES + DIRECTION */}
        <div className="pp-ai-edit-main">
          <div
            className={`pp-ai-dropzone${dragOver ? " is-over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              ingestFiles(e.dataTransfer?.files);
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="video/*,image/png,image/jpeg,image/webp,audio/*,.mp3,.wav,.m4a"
              className="pp-sr-only"
              onChange={(e) => {
                ingestFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <div className="pp-ai-dropzone-head">
              <div>
                <strong>1. Drop Raw Clips, Images &amp; Music</strong>
                <span>Up to 8 videos, 16 images/stickers, 1 optional track</span>
              </div>
              <div className="pp-editor-clip-btns">
                {hasLoadedTimelineMedia && (
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-xs"
                    onClick={importLoadedMedia}
                  >
                    <Layers size={12} />
                    <span>Use loaded media</span>
                  </button>
                )}
                <button
                  type="button"
                  className="pp-btn-primary pp-btn-sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={loadingAssets}
                >
                  {loadingAssets ? <Loader2 size={13} className="pp-spin" /> : <Upload size={13} />}
                  <span>Add Files</span>
                </button>
              </div>
            </div>

            {(videoAssets.length > 0 || imageAssets.length > 0 || musicAsset) && (
              <div className="pp-ai-asset-chips">
                {videoAssets.map((v) => (
                  <div key={v.id} className="pp-ai-asset-chip">
                    <div className="pp-ai-asset-thumb">
                      {v.thumbnailUrl ? (
                        <img src={v.thumbnailUrl} alt="" />
                      ) : (
                        <Film size={14} />
                      )}
                    </div>
                    <div className="pp-ai-asset-meta">
                      <strong>{v.name}</strong>
                      <span>{formatDuration(v.duration)}</span>
                      <input
                        type="text"
                        placeholder="Tag (intro, b-roll...)"
                        value={v.label || ""}
                        maxLength={40}
                        onChange={(e) => {
                          const val = e.target.value;
                          setVideoAssets((prev) =>
                            prev.map((x) => (x.id === v.id ? { ...x, label: val } : x))
                          );
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      className="pp-corner-x"
                      onClick={() =>
                        setVideoAssets((prev) => prev.filter((x) => x.id !== v.id))
                      }
                      aria-label={`Remove ${v.name}`}
                    >
                      <X size={10} strokeWidth={2.4} />
                    </button>
                  </div>
                ))}

                {imageAssets.map((img) => (
                  <div key={img.id} className="pp-ai-asset-chip">
                    <div className="pp-ai-asset-thumb">
                      {img.objectUrl ? (
                        <img src={img.objectUrl} alt="" />
                      ) : (
                        <ImageIcon size={14} />
                      )}
                    </div>
                    <div className="pp-ai-asset-meta">
                      <strong>{img.name}</strong>
                      <div className="pp-pill-group">
                        {["auto", "overlay", "background", "slide"].map((roleOpt) => (
                          <button
                            key={roleOpt}
                            type="button"
                            className={`pp-view-pill${
                              (img.intendedRole || "auto") === roleOpt ? " is-active" : ""
                            }`}
                            onClick={() =>
                              setImageAssets((prev) =>
                                prev.map((x) =>
                                  x.id === img.id ? { ...x, intendedRole: roleOpt } : x
                                )
                              )
                            }
                          >
                            {roleOpt}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        placeholder="Tag (logo, reaction...)"
                        value={img.label || ""}
                        maxLength={40}
                        onChange={(e) => {
                          const val = e.target.value;
                          setImageAssets((prev) =>
                            prev.map((x) => (x.id === img.id ? { ...x, label: val } : x))
                          );
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      className="pp-corner-x"
                      onClick={() =>
                        setImageAssets((prev) => prev.filter((x) => x.id !== img.id))
                      }
                      aria-label={`Remove ${img.name}`}
                    >
                      <X size={10} strokeWidth={2.4} />
                    </button>
                  </div>
                ))}

                {musicAsset && (
                  <div className="pp-ai-asset-chip is-music">
                    <div className="pp-ai-asset-thumb">
                      <Music size={14} />
                    </div>
                    <div className="pp-ai-asset-meta">
                      <strong>{musicAsset.name}</strong>
                      <span>{formatDuration(musicAsset.duration)} · Music</span>
                    </div>
                    <button
                      type="button"
                      className="pp-corner-x"
                      onClick={() => setMusicAsset(null)}
                      aria-label={`Remove ${musicAsset.name}`}
                    >
                      <X size={10} strokeWidth={2.4} />
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="pp-ai-extras-bar">
              <div className="pp-ai-extra-group">
                <span className="pp-label">
                  <Sticker size={11} /> Quick Stickers
                </span>
                <div className="pp-pill-group">
                  {MONO_STICKERS.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      className="pp-view-pill"
                      onClick={() => addBuiltInSticker(st)}
                    >
                      + {st.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="pp-ai-extra-group">
                <span className="pp-label">
                  <Music size={11} /> Built-in Beats
                </span>
                <div className="pp-pill-group">
                  {BEAT_CD_DISCS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className={`pp-view-pill${
                        musicAsset?.name?.includes(d.title) ? " is-active" : ""
                      }`}
                      disabled={Boolean(loadingBeatId)}
                      onClick={() => pickBuiltInBeat(d)}
                    >
                      {loadingBeatId === d.id ? "..." : d.title}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 2. RECIPE + PLAIN ENGLISH */}
          <div className="pp-ai-recipe-block">
            <span className="pp-label">2. Pick an Edit Style</span>
            <div className="pp-ai-recipe-grid">
              {EDIT_RECIPES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={`pp-ai-recipe-card${recipeId === r.id ? " is-active" : ""}`}
                  onClick={() => {
                    setRecipeId(r.id);
                    setPlanResult(null);
                  }}
                >
                  <strong>{r.label}</strong>
                  <span>{r.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="pp-ai-prompt-block">
            <span className="pp-label">3. Extra Notes (Optional Plain English)</span>
            <textarea
              className="pp-input"
              rows={2}
              maxLength={800}
              placeholder="e.g. Start with the strongest hook, trim quiet pauses, put my logo top right, add bold yellow captions..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
            <div className="pp-ai-chips-row">
              {QUICK_CHIPS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  className={`pp-view-pill${
                    prompt.toLowerCase().includes(ch.toLowerCase()) ? " is-active" : ""
                  }`}
                  onClick={() => appendPromptChip(ch)}
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>

          <div className="pp-ai-build-bar">
            <button
              type="button"
              className="pp-btn-primary pp-btn-md"
              onClick={runBuildPlan}
              disabled={buildStepIdx >= 0 || (videoAssets.length === 0 && imageAssets.length === 0)}
            >
              {buildStepIdx >= 0 ? (
                <Loader2 size={15} className="pp-spin" />
              ) : (
                <Wand2 size={15} />
              )}
              <span>{buildStepIdx >= 0 ? buildStepNote || "Building..." : "Build My Edit"}</span>
            </button>
            <button
              type="button"
              className="pp-btn-ghost pp-btn-md"
              onClick={onSwitchToTimeline}
            >
              Open Blank Timeline
            </button>
          </div>

          {buildStepIdx >= 0 && (
            <div className="pp-ai-steps-strip" role="status">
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
          )}
        </div>

        {/* RIGHT COLUMN: PLAN REVIEW & ONE-TAP APPLY */}
        <aside className="pp-ai-edit-review">
          {!planResult ? (
            <div className="pp-ai-review-empty">
              <Sparkles size={22} strokeWidth={1.6} />
              <strong>Your Editable Cut Preview</strong>
              <p>
                Drop raw clips, images, and an optional beat. Post Pilot trims quiet spots, orders
                hooks, adds captions and layers—and hands you a full editable timeline.
              </p>
            </div>
          ) : (
            <div className="pp-ai-review-card">
              <div className="pp-ai-review-head">
                <span className="pp-optional-badge">{planResult.modeLabel}</span>
                <strong>
                  {planResult.builtState.aspectId} · {formatDuration(planResult.builtState.totalDuration)}
                </strong>
              </div>
              <p className="pp-ai-review-summary">{planResult.plan.summary}</p>

              <div className="pp-ai-review-stats">
                <div>
                  <small>Clips / Slides</small>
                  <strong>{planResult.builtState.clips.length}</strong>
                </div>
                <div>
                  <small>Images</small>
                  <strong>{planResult.builtState.mediaLayers.length}</strong>
                </div>
                <div>
                  <small>Captions</small>
                  <strong>
                    {planResult.builtState.autoCaptions.enabled
                      ? `${planResult.builtState.transcriptWords.length} words`
                      : "Off"}
                  </strong>
                </div>
                <div>
                  <small>Music</small>
                  <strong>{planResult.builtState.musicTrack ? "Ducked" : "None"}</strong>
                </div>
              </div>

              <div className="pp-ai-review-segs">
                {planResult.builtState.clips.slice(0, 6).map((c, idx) => (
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

              <div className="pp-ai-review-actions">
                <button
                  type="button"
                  className="pp-btn-primary pp-btn-md pp-btn-full"
                  onClick={() => onApplyBuiltState?.(planResult.builtState)}
                >
                  <Check size={15} />
                  <span>Apply to Timeline</span>
                </button>
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-sm pp-btn-full"
                  onClick={runBuildPlan}
                  disabled={buildStepIdx >= 0}
                >
                  <RefreshCw size={13} />
                  <span>Adjust &amp; Re-Plan</span>
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
