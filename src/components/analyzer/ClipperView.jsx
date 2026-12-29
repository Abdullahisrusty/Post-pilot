import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Captions,
  Download,
  Eye,
  Film,
  FolderPlus,
  Link2,
  Loader2,
  Pause,
  Play,
  Scissors,
  Send,
  Sparkles,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import {
  CAPTION_POSITIONS,
  CAPTION_PRESETS,
  buildCaptionChunks,
  getCaptionPreset,
  sliceWordsForRange,
} from "./captionPresets.js";
import { renderCaptionFrame } from "./captionRenderer.js";
import { extractAudioAndTranscribe } from "./transcribeClient.js";
import {
  ASPECT_RATIOS,
  FRAMING_MODES,
  MATTE_COLORS,
  computeCanvasDimensions,
  drawSafeZoneOverlay,
  renderTransformedVideoFrame,
} from "./videoTransform.js";
import {
  buildCsvMarkers,
  classifyVideoUrl,
  exportTrimmedVideo,
  formatVodTimestamp,
  parseTranscriptToChunks,
  scanLongVideoFile,
  validateSafeVodUrl,
} from "./clipStudioUtils.js";
import { createProjectRecord } from "./projectsStore.js";
import { formatDuration } from "./videoUtils.js";
import { useLiquidGlass } from "./useLiquidGlass.js";
import {
  COOKIE_CONSENT_CHANGED_EVENT,
  getCookieConsent,
  openCookieSettings,
  saveCookieConsent,
} from "../../lib/consent";

/**
 * Long Video & URL Analyser + In-Browser Clip Studio.
 * Supports scanning long local videos, analyzing YouTube/direct URLs via /api/clip-moments,
 * trimming start/end timestamps, 9:16 reframing, and exporting real video clips in-browser.
 */
export default function ClipperView({
  defaultNiche = "",
  onSendClipToAnalyzer,
  onSendClipToEditor,
  onPublishVideo,
  onScheduleVideo,
  onSaveProject,
}) {
  const fileInputRef = useRef(null);
  const videoRef = useRef(null);
  const captionCanvasRef = useRef(null);
  const captionRafRef = useRef(0);
  const abortExportRef = useRef(null);
  const objectUrlRef = useRef(null);
  const exportedUrlRef = useRef(null);

  const [sourceMode, setSourceMode] = useState("upload"); // 'upload' | 'url' | 'transcript'
  const [copiedMsg, setCopiedMsg] = useState("");
  const transcriptFileRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);

  const [videoSource, setVideoSource] = useState(null);
  const [urlInput, setUrlInput] = useState("");
  const [urlLoaded, setUrlLoaded] = useState(null);

  const [titleInput, setTitleInput] = useState("");
  const [niche, setNiche] = useState(defaultNiche);
  const [transcript, setTranscript] = useState("");
  const [notes, setNotes] = useState("");
  const [showContext, setShowContext] = useState(false);

  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(30);
  const [aspectRatio, setAspectRatio] = useState("9:16"); // 'original' | '9:16' | '16:9' | '1:1' | '4:5'
  const [framingMode, setFramingMode] = useState("fill-center");
  const [matteColor, setMatteColor] = useState("#0F0F10");
  const [exportQuality, setExportQuality] = useState("1080p");
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [loopSelection, setLoopSelection] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState(null);
  const [activeClipIdx, setActiveClipIdx] = useState(null);
  const [embedsAllowed, setEmbedsAllowed] = useState(() => Boolean(getCookieConsent()?.embeds));

  useEffect(() => {
    const syncConsent = () => setEmbedsAllowed(Boolean(getCookieConsent()?.embeds));
    window.addEventListener(COOKIE_CONSENT_CHANGED_EVENT, syncConsent);
    return () => window.removeEventListener(COOKIE_CONSENT_CHANGED_EVENT, syncConsent);
  }, []);

  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportedClip, setExportedClip] = useState(null);
  const [error, setError] = useState("");

  // Word-level Auto Captions state (cached per loaded videoSource)
  const [masterTranscript, setMasterTranscript] = useState(null);
  const [transcribingCaptions, setTranscribingCaptions] = useState(false);
  const [captionsEnabled, setCaptionsEnabled] = useState(false);
  const [captionStyle, setCaptionStyle] = useState("shorts-pop");
  const [captionPosition, setCaptionPosition] = useState("shorts-safe");

  const { ref: stageGlassRef, glassProps: stageGlassProps } = useLiquidGlass(0.16);
  const { ref: aiGlassRef, glassProps: aiGlassProps } = useLiquidGlass(0.18);

  useEffect(() => {
    const prev = objectUrlRef.current;
    objectUrlRef.current = videoSource?.objectUrl || null;
    if (prev && prev !== objectUrlRef.current) {
      URL.revokeObjectURL(prev);
    }
  }, [videoSource]);

  useEffect(() => {
    const prev = exportedUrlRef.current;
    exportedUrlRef.current = exportedClip?.url || null;
    if (prev && prev !== exportedUrlRef.current) {
      URL.revokeObjectURL(prev);
    }
  }, [exportedClip]);

  useEffect(() => {
    return () => {
      if (captionRafRef.current) cancelAnimationFrame(captionRafRef.current);
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      if (exportedUrlRef.current) URL.revokeObjectURL(exportedUrlRef.current);
      if (abortExportRef.current) abortExportRef.current.abort();
    };
  }, []);

  const urlInfo = useMemo(() => classifyVideoUrl(urlInput), [urlInput]);

  const playableVideoUrl =
    sourceMode === "upload"
      ? videoSource?.objectUrl || ""
      : urlLoaded?.kind === "direct"
        ? urlLoaded.normalizedUrl
        : "";

  const totalDuration =
    sourceMode === "upload"
      ? videoSource?.duration || 0
      : urlLoaded?.duration || 600;

  async function handleFileSelected(file) {
    if (!file) return;
    if (!file.type.startsWith("video/")) {
      setError("Please choose a video file (MP4, MOV, or WebM).");
      return;
    }
    setError("");
    setExportedClip(null);
    setAiResult(null);
    setActiveClipIdx(null);
    setMasterTranscript(null);
    setCaptionsEnabled(false);
    setScanning(true);
    setScanProgress(0);
    try {
      const scanned = await scanLongVideoFile(file, setScanProgress);
      setSourceMode("upload");
      setVideoSource(scanned);
      setTitleInput(scanned.name.replace(/\.[^.]+$/, ""));
      setStartSec(0);
      setEndSec(Math.min(Math.round(scanned.duration), 32));
      setCurrentTime(0);
    } catch (err) {
      setError(err.message || "Could not inspect this video.");
    } finally {
      setScanning(false);
    }
  }

  function handleLoadUrl(e) {
    e.preventDefault();
    setError("");
    setExportedClip(null);
    setAiResult(null);
    setActiveClipIdx(null);
    setMasterTranscript(null);
    setCaptionsEnabled(false);

    const safeCheck = validateSafeVodUrl(urlInput);
    if (!safeCheck.ok) {
      setError(safeCheck.reason);
      return;
    }

    setSourceMode("url");
    setUrlLoaded({ ...urlInfo, normalizedUrl: safeCheck.url, duration: 0 });
    setStartSec(0);
    setEndSec(35);
  }

  function handleTranscriptFilePicked(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || "").slice(0, 120000);
      setTranscript(content);
      setSourceMode("transcript");
      if (!titleInput.trim()) {
        setTitleInput(file.name.replace(/\.[^.]+$/, ""));
      }
    };
    reader.readAsText(file);
  }

  function clampRange(nextStart, nextEnd) {
    const maxD = totalDuration > 0 ? totalDuration : 3600;
    const s = Math.max(0, Math.min(nextStart, maxD - 2));
    const e = Math.max(s + 2, Math.min(nextEnd, maxD));
    setStartSec(Math.round(s));
    setEndSec(Math.round(e));
  }

  function togglePlaySelection() {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      if (vid.currentTime < startSec || vid.currentTime >= endSec) {
        vid.currentTime = startSec;
      }
      vid.play().catch(() => {});
      setPlaying(true);
    } else {
      vid.pause();
      setPlaying(false);
    }
  }

  function handleVideoTimeUpdate(e) {
    const vid = e.currentTarget;
    const t = vid.currentTime || 0;
    setCurrentTime(t);
    if (loopSelection && playing && t >= endSec) {
      vid.currentTime = startSec;
    }
  }

  function handleSelectAiClip(clipItem, idx) {
    setActiveClipIdx(idx);
    clampRange(clipItem.startSec, clipItem.endSec);
    if (videoRef.current) {
      videoRef.current.currentTime = clipItem.startSec;
      videoRef.current.play().catch(() => {});
      setPlaying(true);
    }
  }

  async function handleFindClips() {
    setError("");
    setAiLoading(true);
    try {
      const parsedChunks = parseTranscriptToChunks(transcript.trim());
      const payload = {
        url: sourceMode === "url" ? urlLoaded?.normalizedUrl || urlInput.trim() : "",
        title: titleInput.trim() || videoSource?.name || "",
        durationSeconds:
          sourceMode === "upload"
            ? Math.round(videoSource?.duration || 0)
            : Math.round(urlLoaded?.duration || 0),
        transcriptChunks: parsedChunks,
        transcript: parsedChunks.length === 0 ? transcript.trim() : "",
        notes: notes.trim(),
        niche: niche.trim(),
        telemetryPeaks: sourceMode === "upload" ? videoSource?.telemetryPeaks || [] : [],
      };

      const res = await fetch("/api/clip-moments", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 402 || data.code === "upgrade_required") {
        window.dispatchEvent(
          new CustomEvent("pp:open-pricing", {
            detail: {
              kind: "limit_reached",
              reason: data.error || "You've hit your Free plan limit for Clip Videos. Upgrade to Pro to keep going.",
            },
          })
        );
        throw new Error(data.error || "Upgrade to Pro to continue.");
      }
      if (!res.ok) {
        throw new Error(data.error || "Unable to find clips right now.");
      }
      setAiResult(data);
      if (data.videoTitle && !titleInput.trim()) {
        setTitleInput(data.videoTitle);
      }
      if (Array.isArray(data.clips) && data.clips.length > 0) {
        setActiveClipIdx(0);
        clampRange(data.clips[0].startSec, data.clips[0].endSec);
      }
    } catch (err) {
      setError(err.message || "Clip moment discovery failed.");
    } finally {
      setAiLoading(false);
    }
  }

  async function handleExportClip() {
    if (!playableVideoUrl) return;
    setError("");
    setExporting(true);
    setExportProgress(0);
    setExportedClip(null);

    const controller = new AbortController();
    abortExportRef.current = controller;

    try {
      const activeSuggestion =
        activeClipIdx !== null ? aiResult?.clips?.[activeClipIdx] : null;
      const result = await exportTrimmedVideo({
        sourceUrl: playableVideoUrl,
        baseName: activeSuggestion?.title || titleInput || videoSource?.name || "clip",
        startSec,
        endSec,
        aspectRatio,
        framingMode,
        matteColor,
        qualityTier: exportQuality,
        captionConfig:
          captionsEnabled && clipWords.length > 0
            ? {
                enabled: true,
                words: clipWords,
                styleId: captionStyle,
                position: captionPosition,
              }
            : null,
        onProgress: setExportProgress,
        abortSignal: controller.signal,
      });
      setExportedClip({
        ...result,
        hookLine: activeSuggestion?.hookLine || "",
        caption: activeSuggestion?.caption || "",
        title: activeSuggestion?.title || titleInput || "Exported Short Clip",
      });
    } catch (err) {
      if (err.message !== "Clip export cancelled.") {
        setError(err.message || "Could not export trimmed clip.");
      }
    } finally {
      setExporting(false);
      abortExportRef.current = null;
    }
  }

  function handleSaveIdeaClip(clipItem) {
    onSaveProject?.(
      createProjectRecord({
        title: clipItem.title,
        status: "scripting",
        niche: niche.trim(),
        ideaText: `${clipItem.hookLine}\n\n[Source timestamp ${formatDuration(
          clipItem.startSec
        )}–${formatDuration(clipItem.endSec)}]\n${clipItem.whyItWorks}`,
        caption: clipItem.caption,
        notes: urlLoaded?.normalizedUrl
          ? `Clipped from URL: ${urlLoaded.normalizedUrl} (${formatDuration(
              clipItem.startSec
            )}–${formatDuration(clipItem.endSec)})`
          : `Clipped from ${videoSource?.name || "long video"} (${formatDuration(
              clipItem.startSec
            )}–${formatDuration(clipItem.endSec)})`,
      })
    );
  }

  const clipDur = Math.max(0, endSec - startSec);
  const canAiAnalyze = Boolean(
    videoSource || urlLoaded || transcript.trim() || notes.trim() || titleInput.trim()
  );

  const clipWords = useMemo(() => {
    if (!masterTranscript?.words?.length) return [];
    return sliceWordsForRange(masterTranscript.words, startSec, endSec);
  }, [masterTranscript, startSec, endSec]);

  const clipCaptionChunks = useMemo(() => {
    if (!captionsEnabled || clipWords.length === 0) return [];
    const presetMeta = getCaptionPreset(captionStyle);
    return buildCaptionChunks(clipWords, {
      maxWordsPerLine: presetMeta.defaultWordsPerLine,
      maxCharsPerLine: presetMeta.defaultWordsPerLine <= 2 ? 14 : 24,
    });
  }, [captionsEnabled, clipWords, captionStyle]);

  const previewDims = useMemo(() => {
    const srcW = videoSource?.width || videoRef.current?.videoWidth || 1280;
    const srcH = videoSource?.height || videoRef.current?.videoHeight || 720;
    return computeCanvasDimensions(aspectRatio, "720p", srcW, srcH);
  }, [aspectRatio, videoSource?.width, videoSource?.height]);

  // Live WYSIWYG transformed ratio + framing + reflowed caption preview over Clipper player
  useEffect(() => {
    const canvas = captionCanvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    const previewW = previewDims.width;
    const previewH = previewDims.height;
    if (canvas.width !== previewW) canvas.width = previewW;
    if (canvas.height !== previewH) canvas.height = previewH;

    const drawOverlay = () => {
      ctx.clearRect(0, 0, previewW, previewH);
      ctx.fillStyle = "#08090d";
      ctx.fillRect(0, 0, previewW, previewH);

      const vid = videoRef.current;
      if (vid && vid.readyState >= 2) {
        renderTransformedVideoFrame(ctx, vid, {
          width: previewW,
          height: previewH,
          mode: framingMode,
          zoom: 1,
          panX: 0,
          panY: framingMode === "fill-focus" ? -0.18 : 0,
          matteColor,
        });
      }

      if (captionsEnabled && clipCaptionChunks.length > 0 && vid) {
        const relTime = Math.max(0, (vid.currentTime || startSec) - startSec);
        renderCaptionFrame(ctx, {
          width: previewW,
          height: previewH,
          currentTime: relTime,
          chunks: clipCaptionChunks,
          styleId: captionStyle,
          options: { position: captionPosition },
        });
      }

      if (showSafeZones) {
        drawSafeZoneOverlay(ctx, previewW, previewH, aspectRatio);
      }
    };

    drawOverlay();
    if (!playing) {
      return undefined;
    }

    const tick = () => {
      drawOverlay();
      captionRafRef.current = requestAnimationFrame(tick);
    };
    captionRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (captionRafRef.current) cancelAnimationFrame(captionRafRef.current);
    };
  }, [
    playing,
    captionsEnabled,
    clipCaptionChunks,
    captionStyle,
    captionPosition,
    aspectRatio,
    framingMode,
    matteColor,
    showSafeZones,
    previewDims.width,
    previewDims.height,
    startSec,
    currentTime,
  ]);

  async function handleGenerateClipperCaptions() {
    if (!videoSource?.file) return;
    // Reuse master Whisper transcript when already covering the current range
    const coversCurrent =
      masterTranscript &&
      startSec >= (masterTranscript.windowStartSec ?? 0) - 0.5 &&
      endSec <= (masterTranscript.windowEndSec ?? Infinity) + 0.5;

    if (coversCurrent) {
      setCaptionsEnabled((prev) => !prev);
      return;
    }

    setError("");
    setTranscribingCaptions(true);
    try {
      const fullFits = (videoSource.duration || 0) <= 360;
      const winStart = fullFits ? 0 : Math.max(0, startSec - 15);
      const winEnd = fullFits
        ? Infinity
        : Math.min(videoSource.duration || winStart + 350, Math.max(endSec + 15, winStart + 350));

      const res = await extractAudioAndTranscribe(videoSource.file, {
        startSec: winStart,
        endSec: winEnd,
        name: videoSource.name || "clip.wav",
      });

      const absWords = (res.words || []).map((w, idx) => {
        const s = Number(((w.start ?? w.startSec ?? 0) + winStart).toFixed(2));
        const e = Number(((w.end ?? w.endSec ?? s + 0.25) + winStart).toFixed(2));
        return {
          ...w,
          id: w.id || `clip-master-${idx}`,
          start: s,
          end: Math.max(s + 0.08, e),
          startSec: s,
          endSec: Math.max(s + 0.08, e),
        };
      });

      if (absWords.length === 0) {
        setError("No spoken speech detected in this clip section.");
        return;
      }

      setMasterTranscript({
        words: absWords,
        text: res.text || "",
        windowStartSec: winStart,
        windowEndSec: res.windowEndSec || (fullFits ? videoSource.duration : winEnd),
      });
      if (!transcript.trim() && res.text) {
        setTranscript(res.text);
      }
      setCaptionsEnabled(true);
    } catch (err) {
      setError(err.message || "Could not generate Auto Captions.");
    } finally {
      setTranscribingCaptions(false);
    }
  }

  function handleOpenCurrentRangeInEditor(rangeStart = startSec, rangeEnd = endSec) {
    if (!onSendClipToEditor || !videoSource?.file) return;
    const wordsForRange = masterTranscript?.words?.length
      ? sliceWordsForRange(masterTranscript.words, rangeStart, rangeEnd)
      : [];
    onSendClipToEditor({
      file: videoSource.file,
      trimStart: rangeStart,
      trimEnd: rangeEnd,
      aspectId: aspectRatio,
      framingMode,
      panY: framingMode === "fill-focus" ? -0.18 : 0,
      matteColor,
      words: wordsForRange,
      captionsEnabled: Boolean(captionsEnabled && wordsForRange.length > 0),
      captionStyle,
      captionPosition,
    });
  }

  return (
    <section className="pp-window" aria-label="Long Video and URL Clipper">
      <div className="pp-window-header">
        <div>
          <span className="pp-section-eyebrow">Cut Long Videos Into Shorts</span>
          <h1 className="pp-window-title">Long Video &amp; URL Clipper</h1>
          <p className="pp-window-subtitle">
            Upload a long video (podcast, vlog, tutorial) or paste a link. Step 1: Load your video
            or link · Step 2: Click <strong>Find Best Clips</strong> or drag Start/End · Step 3:
            Export a vertical 9:16 clip.
          </p>
        </div>

        <div className="pp-segmented-tabs" role="tablist" aria-label="Video source type">
          <button
            type="button"
            role="tab"
            aria-selected={sourceMode === "upload"}
            className={`pp-seg-tab${sourceMode === "upload" ? " is-active" : ""}`}
            onClick={() => setSourceMode("upload")}
          >
            <Upload size={13} aria-hidden="true" />
            <span>Upload Video</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sourceMode === "url"}
            className={`pp-seg-tab${sourceMode === "url" ? " is-active" : ""}`}
            onClick={() => setSourceMode("url")}
          >
            <Link2 size={13} aria-hidden="true" />
            <span>Paste URL / VOD</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sourceMode === "transcript"}
            className={`pp-seg-tab${sourceMode === "transcript" ? " is-active" : ""}`}
            onClick={() => setSourceMode("transcript")}
          >
            <Captions size={13} aria-hidden="true" />
            <span>Paste Transcript / .srt</span>
          </button>
        </div>
      </div>

      {/* Source Input Card */}
      <div ref={stageGlassRef} {...stageGlassProps} className="pp-card pp-glass pp-clipper-input-card">
        {sourceMode === "upload" ? (
          <div
            className={`pp-dropzone${isDragging ? " is-dragging" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const f = e.dataTransfer?.files?.[0];
              if (f) handleFileSelected(f);
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm,video/*"
              className="pp-sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                handleFileSelected(f);
              }}
            />

            {scanning ? (
              <div className="pp-dropzone-status">
                <Loader2 size={18} className="pp-spin" aria-hidden="true" />
                <span>Scanning timeline &amp; energy peaks… {scanProgress}%</span>
              </div>
            ) : videoSource ? (
              <div className="pp-source-summary">
                <div className="pp-source-summary-info">
                  <Film size={16} aria-hidden="true" />
                  <div>
                    <strong>{videoSource.name}</strong>
                    <div className="pp-setting-sub">
                      {videoSource.durationFormatted} · {videoSource.width}×{videoSource.height} (
                      {videoSource.aspectLabel}) · {videoSource.sizeFormatted}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Replace video
                </button>
              </div>
            ) : (
              <div className="pp-dropzone-empty">
                <Upload size={20} aria-hidden="true" />
                <div>
                  <strong>Drop a long video file here</strong>
                  <p className="pp-setting-sub">
                    MP4, MOV, or WebM · Processed locally in your browser for instant trimming &amp;
                    9:16 export
                  </p>
                </div>
                <button
                  type="button"
                  className="pp-btn-primary pp-btn-sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Choose Video File
                </button>
              </div>
            )}
          </div>
        ) : sourceMode === "url" ? (
          <form className="pp-url-form" onSubmit={handleLoadUrl}>
            <div className="pp-url-row">
              <input
                type="url"
                className="pp-input"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Paste https:// YouTube, Twitch, or Kick VOD URL..."
                aria-label="Video or stream URL"
              />
              <button type="submit" className="pp-btn-primary">
                Load URL
              </button>
            </div>
            <span className="pp-setting-sub">
              Streams from YouTube, Twitch &amp; Kick cannot be downloaded directly due to platform
              rules—YouTube pulls title, chapters &amp; public captions automatically, or switch to{" "}
              <button
                type="button"
                className="pp-mini-link-btn"
                onClick={() => setSourceMode("transcript")}
              >
                Paste Transcript / .srt
              </button>{" "}
              / drop your local VOD file to render &amp; export in-browser.
            </span>
          </form>
        ) : (
          <div className="pp-url-form">
            <input
              ref={transcriptFileRef}
              type="file"
              accept=".srt,.vtt,.txt,text/plain"
              className="pp-sr-only"
              onChange={(e) => {
                handleTranscriptFilePicked(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <div className="pp-field-header">
              <label htmlFor="pp-clipper-srt-input" className="pp-label">
                Timestamped Transcript, .srt, or .vtt
              </label>
              <button
                type="button"
                className="pp-btn-ghost pp-btn-xs"
                onClick={() => transcriptFileRef.current?.click()}
              >
                <Upload size={11} />
                <span>Load .srt / .vtt / .txt</span>
              </button>
            </div>
            <textarea
              id="pp-clipper-srt-input"
              className="pp-textarea pp-textarea-compact"
              rows={4}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder={"Paste .srt, .vtt, or lines like:\n[01:14:20] Everyone gets this wrong about cameras...\n[01:15:02] Here is the exact lighting setup."}
            />
            <span className="pp-setting-sub">
              Parsed locally in your browser (uses zero Whisper minutes). Attach a matching local
              MP4 anytime to cut &amp; export directly.
            </span>
          </div>
        )}

        {/* Optional Extra Context for AI Clip Discovery */}
        {showContext && (
          <div className="pp-clipper-context-wrap">
            <div className="pp-clipper-context-grid">
              <div className="pp-field">
                <label htmlFor="pp-clipper-title" className="pp-label">
                  Video topic or title <span className="pp-optional-badge">optional</span>
                </label>
                <input
                  id="pp-clipper-title"
                  type="text"
                  className="pp-input"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="e.g. Founder podcast ep 14"
                />
              </div>

              <div className="pp-field">
                <label htmlFor="pp-clipper-niche" className="pp-label">
                  Topic / Niche <span className="pp-optional-badge">optional</span>
                </label>
                <input
                  id="pp-clipper-niche"
                  type="text"
                  className="pp-input"
                  value={niche}
                  onChange={(e) => setNiche(e.target.value)}
                  placeholder="Tech, finance, podcast, fitness..."
                />
              </div>
            </div>

            <div className="pp-clipper-context-grid">
              <div className="pp-field">
                <label htmlFor="pp-clipper-transcript" className="pp-label">
                  Transcript or key timestamps{" "}
                  <span className="pp-optional-badge">helps AI pick exact quotes</span>
                </label>
                <textarea
                  id="pp-clipper-transcript"
                  className="pp-textarea pp-textarea-compact"
                  rows={3}
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                  placeholder="Optional: paste a transcript or timestamps (e.g. 01:12 - why most creators quit)..."
                />
              </div>

              <div className="pp-field">
                <label htmlFor="pp-clipper-notes" className="pp-label">
                  What kind of clips do you want? <span className="pp-optional-badge">optional</span>
                </label>
                <textarea
                  id="pp-clipper-notes"
                  className="pp-textarea pp-textarea-compact"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional: e.g. Find 3 funny or surprising moments under 35s..."
                />
              </div>
            </div>
          </div>
        )}

        <div className="pp-clipper-run-row">
          {sourceMode === "upload" && videoSource?.telemetryPeaks?.length > 0 && (
            <div className="pp-peaks-strip">
              <span className="pp-optional-badge">Best action moments (click to jump):</span>
              {videoSource.telemetryPeaks.map((pk) => (
                <button
                  key={pk.t}
                  type="button"
                  className="pp-mini-link-btn"
                  onClick={() => {
                    const s = Math.max(0, pk.t - 2);
                    const e = Math.min(totalDuration, s + 30);
                    clampRange(s, e);
                    if (videoRef.current) {
                      videoRef.current.currentTime = s;
                    }
                  }}
                >
                  {pk.label}
                </button>
              ))}
            </div>
          )}

          <div className="pp-clipper-run-actions">
            <button
              type="button"
              className="pp-btn-ghost pp-btn-sm"
              onClick={() => setShowContext((prev) => !prev)}
            >
              <span>
                {showContext ? "Hide transcript / notes" : "+ Add transcript or notes (optional)"}
              </span>
            </button>

            <button
              type="button"
              className="pp-btn-primary pp-clipper-ai-btn"
              onClick={handleFindClips}
              disabled={!canAiAnalyze || aiLoading}
            >
              {aiLoading ? (
                <>
                  <Loader2 size={14} className="pp-spin" aria-hidden="true" />
                  <span>Finding Best Moments...</span>
                </>
              ) : (
                <>
                  <Sparkles size={14} aria-hidden="true" />
                  <span>AI Find Best Clips</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="pp-error" role="alert">
          <AlertTriangle size={16} className="pp-error-icon" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Player & Interactive Trimmer Stage */}
      {(playableVideoUrl || (sourceMode === "url" && urlLoaded)) && (
        <div className="pp-clipper-stage-grid">
          <div className="pp-card pp-glass pp-clipper-player-card">
            <div className="pp-clipper-player-head">
              <span className="pp-card-title">
                {playableVideoUrl ? "Trim & Reframe Preview" : "URL Preview"}
              </span>
              {playableVideoUrl && (
                <div className="pp-pill-group" role="group" aria-label="Output ratio">
                  {ASPECT_RATIOS.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      title={r.label}
                      className={`pp-view-pill${aspectRatio === r.id ? " is-active" : ""}`}
                      onClick={() => setAspectRatio(r.id)}
                    >
                      {r.short}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {playableVideoUrl && (
              <div className="pp-clipper-framing-bar">
                <div className="pp-pill-group" role="group" aria-label="Framing mode">
                  {FRAMING_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`pp-view-pill${framingMode === m.id ? " is-active" : ""}`}
                      onClick={() => setFramingMode(m.id)}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {framingMode === "fit-matte" && (
                  <div className="pp-cap-color-row">
                    {MATTE_COLORS.map((mc) => (
                      <button
                        key={mc.id}
                        type="button"
                        className={`pp-cap-color-dot${matteColor === mc.hex ? " is-active" : ""}`}
                        style={{ backgroundColor: mc.hex }}
                        title={`Matte: ${mc.label}`}
                        aria-label={`Matte: ${mc.label}`}
                        onClick={() => setMatteColor(mc.hex)}
                      />
                    ))}
                  </div>
                )}

                {(aspectRatio === "9:16" || aspectRatio === "4:5") && (
                  <button
                    type="button"
                    className={`pp-btn-ghost pp-btn-xs${showSafeZones ? " is-active" : ""}`}
                    onClick={() => setShowSafeZones((s) => !s)}
                    title="Preview-only safe zone guide"
                  >
                    <Eye size={12} aria-hidden="true" />
                    <span>Safe Zones</span>
                  </button>
                )}
              </div>
            )}

            {playableVideoUrl ? (
              <>
                <div
                  className="pp-clipper-viewport is-dynamic-ratio"
                  style={{
                    aspectRatio: `${previewDims.width} / ${previewDims.height}`,
                  }}
                >
                  <video
                    ref={videoRef}
                    src={playableVideoUrl}
                    playsInline
                    className="pp-clipper-source-hidden"
                    onLoadedMetadata={(e) => {
                      const d = e.currentTarget.duration;
                      if (sourceMode === "url" && Number.isFinite(d) && d > 0) {
                        setUrlLoaded((prev) => (prev ? { ...prev, duration: d } : prev));
                        setEndSec(Math.min(Math.round(d), 35));
                      }
                    }}
                    onLoadedData={() => setCurrentTime((t) => t + 0.0001)}
                    onSeeked={() => setCurrentTime(videoRef.current?.currentTime || startSec)}
                    onTimeUpdate={handleVideoTimeUpdate}
                    onEnded={() => setPlaying(false)}
                  />
                  <canvas
                    ref={captionCanvasRef}
                    className="pp-clipper-render-canvas"
                    aria-label="Clipper live transformed preview"
                  />
                </div>

                <div className="pp-clipper-controls">
                  <div className="pp-clipper-play-bar">
                    <button
                      type="button"
                      className="pp-btn-ghost pp-btn-sm"
                      onClick={togglePlaySelection}
                    >
                      {playing ? <Pause size={13} /> : <Play size={13} />}
                      <span>{playing ? "Pause" : "Play Clip"}</span>
                    </button>

                    <span className="pp-clipper-clock">
                      {formatDuration(currentTime)} / {formatDuration(totalDuration)}
                    </span>

                    <label className="pp-clipper-loop-check">
                      <input
                        type="checkbox"
                        checked={loopSelection}
                        onChange={(e) => setLoopSelection(e.target.checked)}
                      />
                      <span>Loop selection ({clipDur}s)</span>
                    </label>
                  </div>

                  {/* Energy sparkline if local upload */}
                  {sourceMode === "upload" && videoSource?.energySeries?.length > 0 && (
                    <div className="pp-energy-strip" aria-hidden="true">
                      {videoSource.energySeries.map((pt, i) => {
                        const inRange = pt.t >= startSec && pt.t <= endSec;
                        const h = Math.min(100, Math.max(14, pt.deltaPct * 3.5));
                        return (
                          <span
                            key={i}
                            className={`pp-energy-bar${inRange ? " is-in" : ""}`}
                            style={{ height: `${h}%` }}
                          />
                        );
                      })}
                    </div>
                  )}

                  {/* Start / End Sliders */}
                  <div className="pp-trim-sliders">
                    <div className="pp-trim-row">
                      <span className="pp-trim-lbl">Start: {formatDuration(startSec)}</span>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(1, Math.floor(totalDuration) - 2)}
                        value={startSec}
                        onChange={(e) => clampRange(Number(e.target.value), endSec)}
                      />
                    </div>
                    <div className="pp-trim-row">
                      <span className="pp-trim-lbl">End: {formatDuration(endSec)}</span>
                      <input
                        type="range"
                        min={2}
                        max={Math.max(2, Math.floor(totalDuration))}
                        value={endSec}
                        onChange={(e) => clampRange(startSec, Number(e.target.value))}
                      />
                    </div>
                  </div>

                  {/* Auto Captions Strip (reuses master Whisper transcript) */}
                  {sourceMode === "upload" && videoSource?.file && (
                    <div className="pp-clipper-autocap-bar">
                      <button
                        type="button"
                        className={`pp-btn-ghost pp-btn-sm${captionsEnabled ? " is-active" : ""}`}
                        onClick={handleGenerateClipperCaptions}
                        disabled={transcribingCaptions}
                      >
                        {transcribingCaptions ? (
                          <Loader2 size={13} className="pp-spin" aria-hidden="true" />
                        ) : (
                          <Captions size={13} aria-hidden="true" />
                        )}
                        <span>
                          {transcribingCaptions
                            ? "Transcribing..."
                            : masterTranscript?.words?.length
                              ? captionsEnabled
                                ? "Auto Captions: On"
                                : "Auto Captions: Off"
                              : "1-Click Auto Captions"}
                        </span>
                      </button>

                      {(captionsEnabled || masterTranscript?.words?.length > 0) && (
                        <>
                          <select
                            aria-label="Caption preset style"
                            className="pp-input pp-input-xs pp-clipper-cap-select"
                            value={captionStyle}
                            onChange={(e) => {
                              setCaptionStyle(e.target.value);
                              setCaptionsEnabled(true);
                            }}
                          >
                            {CAPTION_PRESETS.map((cp) => (
                              <option key={cp.id} value={cp.id}>
                                {cp.label}
                              </option>
                            ))}
                          </select>

                          <div className="pp-pill-group">
                            {CAPTION_POSITIONS.slice(0, 2).map((pos) => (
                              <button
                                key={pos.id}
                                type="button"
                                className={`pp-view-pill${captionPosition === pos.id ? " is-active" : ""}`}
                                onClick={() => setCaptionPosition(pos.id)}
                              >
                                {pos.label}
                              </button>
                            ))}
                          </div>
                        </>
                      )}

                      {onSendClipToEditor && (
                        <button
                          type="button"
                          className="pp-btn-ghost pp-btn-sm"
                          onClick={() => handleOpenCurrentRangeInEditor(startSec, endSec)}
                          title="Open this trimmed range & captions directly in Video Editor"
                        >
                          <Scissors size={12} aria-hidden="true" />
                          <span>Open in Editor</span>
                        </button>
                      )}
                    </div>
                  )}

                  <div className="pp-clipper-export-bar">
                    {exporting ? (
                      <div className="pp-export-progress-wrap">
                        <Loader2 size={14} className="pp-spin" aria-hidden="true" />
                        <span>Rendering {clipDur}s clip… {exportProgress}%</span>
                        <button
                          type="button"
                          className="pp-btn-ghost pp-btn-sm"
                          onClick={() => abortExportRef.current?.abort()}
                        >
                          <X size={12} /> Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <select
                          aria-label="Clip export quality"
                          className="pp-input pp-input-xs pp-clipper-cap-select"
                          value={exportQuality}
                          onChange={(e) => setExportQuality(e.target.value)}
                        >
                          <option value="1080p">1080p HD (Free · No Watermark)</option>
                          <option value="720p">720p Fast (Smaller file)</option>
                        </select>
                        <button
                          type="button"
                          className="pp-btn-primary pp-btn-full"
                          onClick={handleExportClip}
                          disabled={clipDur < 2}
                        >
                          <Scissors size={14} aria-hidden="true" />
                          <span>
                            Render &amp; Export {clipDur}s Clip ({aspectRatio} · {exportQuality})
                          </span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </>
            ) : urlLoaded?.kind === "youtube" && urlLoaded.youtubeId ? (
              <div className="pp-yt-embed-wrap">
                {embedsAllowed ? (
                  <iframe
                    title="YouTube video preview"
                    src={`https://www.youtube.com/embed/${urlLoaded.youtubeId}?start=${startSec}`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                ) : (
                  <div className="pp-embed-gate">
                    <p className="pp-body-text">
                      <strong>YouTube Preview Blocked</strong>
                    </p>
                    <p className="pp-setting-sub">
                      Embedded YouTube players set third-party Google cookies and are blocked until
                      you allow Embedded Content.
                    </p>
                    <div className="pp-embed-gate-actions">
                      <button
                        type="button"
                        className="pp-btn-primary"
                        onClick={() => saveCookieConsent(true)}
                      >
                        Allow &amp; Load YouTube Preview
                      </button>
                      <button
                        type="button"
                        className="pp-btn-ghost"
                        onClick={openCookieSettings}
                      >
                        Cookie Settings
                      </button>
                    </div>
                  </div>
                )}
                <p className="pp-setting-sub">
                  YouTube streams cannot be downloaded directly as raw MP4 files in-browser due to
                  platform CORS/DRM. Use AI Find Best Clips to extract timestamps &amp; hooks, or
                  drop the downloaded MP4 in the <strong>Long Video File</strong> tab to render &amp;
                  export 9:16 clips.
                </p>
              </div>
            ) : (
              <div className="pp-url-note-box">
                <p className="pp-body-text">
                  Loaded URL: <strong>{urlLoaded?.normalizedUrl}</strong>
                </p>
                <p className="pp-setting-sub">
                  Webpage links cannot be downloaded as raw video bytes in-browser. Run{" "}
                  <strong>AI Find Best Clips</strong> with your transcript/notes to extract
                  clippable hooks and save them to Projects, or switch to{" "}
                  <strong>Long Video File</strong> with an MP4/MOV file to cut &amp; download clips.
                </p>
              </div>
            )}
          </div>

          {/* Exported Clip Result Card */}
          {exportedClip && (
            <div className="pp-card pp-glass pp-exported-card">
              <div className="pp-card-header">
                <Scissors size={15} className="pp-card-icon" aria-hidden="true" />
                <h2 className="pp-card-title">Exported Clip Ready</h2>
                <span className="pp-optional-badge">
                  {exportedClip.durationFormatted} · {exportedClip.sizeFormatted}
                </span>
              </div>

              <video
                className="pp-exported-video"
                src={exportedClip.url}
                controls
                playsInline
              />

              <div className="pp-exported-actions">
                <a
                  className="pp-btn-primary pp-btn-sm"
                  href={exportedClip.url}
                  download={exportedClip.filename}
                >
                  <Download size={13} aria-hidden="true" />
                  <span>Download</span>
                </a>

                {onPublishVideo && (
                  <button
                    type="button"
                    className="pp-btn-primary pp-btn-sm"
                    onClick={() =>
                      onPublishVideo({
                        file: exportedClip.file,
                        title: exportedClip.title,
                        caption: exportedClip.caption,
                      })
                    }
                  >
                    <Send size={13} aria-hidden="true" />
                    <span>1-Click Publish</span>
                  </button>
                )}

                {onScheduleVideo && (
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-sm"
                    onClick={() =>
                      onScheduleVideo({
                        file: exportedClip.file,
                        title: exportedClip.title,
                        caption: exportedClip.caption,
                      })
                    }
                  >
                    <Calendar size={13} aria-hidden="true" />
                    <span>Schedule</span>
                  </button>
                )}

                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-sm"
                  onClick={() =>
                    onSendClipToAnalyzer?.(exportedClip.file, {
                      ideaText: exportedClip.hookLine || exportedClip.title,
                      caption: exportedClip.caption,
                      niche,
                    })
                  }
                >
                  <Wand2 size={13} aria-hidden="true" />
                  <span>Check Idea</span>
                </button>

                {onSendClipToEditor && (
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-sm"
                    onClick={() =>
                      onSendClipToEditor({
                        file: exportedClip.file,
                        aspectId: aspectRatio,
                        framingMode,
                        panY: framingMode === "fill-focus" ? -0.18 : 0,
                        matteColor,
                        words: clipWords,
                        captionsEnabled: Boolean(
                          captionsEnabled && !exportedClip.captionsBurned && clipWords.length > 0
                        ),
                        captionStyle,
                        captionPosition,
                        note: exportedClip.captionsBurned
                          ? "Opened exported clip (caption overlay turned off because captions were already burned into the export)."
                          : undefined,
                      })
                    }
                  >
                    <Scissors size={13} aria-hidden="true" />
                    <span>Edit Video</span>
                  </button>
                )}

                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-sm"
                  onClick={() =>
                    onSaveProject?.(
                      createProjectRecord({
                        title: exportedClip.title,
                        status: "ready",
                        niche: niche.trim(),
                        ideaText: exportedClip.hookLine || exportedClip.title,
                        caption: exportedClip.caption,
                        clipMeta: {
                          name: exportedClip.filename,
                          durationFormatted: exportedClip.durationFormatted,
                          aspectLabel: `${aspectRatio} (${framingMode})`,
                        },
                      })
                    )
                  }
                >
                  <FolderPlus size={13} aria-hidden="true" />
                  <span>Save Project</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* AI Suggested Clips */}
      {aiResult && (
        <div ref={aiGlassRef} {...aiGlassProps} className="pp-card pp-glass">
          <div className="pp-card-header" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Sparkles size={15} className="pp-card-icon" aria-hidden="true" />
              <h2 className="pp-card-title">
                AI Clip Moments{aiResult.videoTitle ? ` · ${aiResult.videoTitle}` : ""}
              </h2>
            </div>
            <div className="pp-editor-clip-btns">
              <button
                type="button"
                className="pp-btn-ghost pp-btn-xs"
                onClick={() => {
                  const txt = (aiResult.clips || [])
                    .map(
                      (c, i) =>
                        `${i + 1}. [${formatVodTimestamp(c.startSec)} – ${formatVodTimestamp(
                          c.endSec
                        )}] ${c.title} (${c.score ?? c.viralScore}/100)`
                    )
                    .join("\n");
                  navigator.clipboard?.writeText(txt).then(() => {
                    setCopiedMsg("Copied timestamps");
                    setTimeout(() => setCopiedMsg(""), 1800);
                  });
                }}
              >
                <span>{copiedMsg || "Copy Timestamps"}</span>
              </button>
              <button
                type="button"
                className="pp-btn-ghost pp-btn-xs"
                onClick={() => {
                  const csv = buildCsvMarkers(aiResult.clips || []);
                  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                  const u = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = u;
                  a.download = "clip-markers.csv";
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  setTimeout(() => URL.revokeObjectURL(u), 200);
                }}
              >
                <Download size={11} />
                <span>Export CSV Markers</span>
              </button>
              {!videoSource?.file && (
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-xs"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={11} />
                  <span>Attach Local Video</span>
                </button>
              )}
            </div>
          </div>

          {aiResult.summary && <p className="pp-body-text">{aiResult.summary}</p>}

          <div className="pp-ai-clips-grid">
            {(aiResult.clips || []).map((c, idx) => (
              <article
                key={idx}
                className={`pp-ai-clip-card${activeClipIdx === idx ? " is-active" : ""}`}
              >
                <div className="pp-ai-clip-top">
                  <span className="pp-ai-clip-time">
                    {formatVodTimestamp(c.startSec)} – {formatVodTimestamp(c.endSec)} (
                    {Math.max(1, c.endSec - c.startSec)}s)
                  </span>
                  <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                    {c.clipType && (
                      <span className="pp-optional-badge">{c.clipType}</span>
                    )}
                    <span className="pp-ai-clip-score">{c.score ?? c.viralScore}/100</span>
                  </div>
                </div>

                <h3 className="pp-ai-clip-title">{c.title}</h3>
                {c.hookLine && (
                  <p className="pp-ai-clip-hook">Hook: &ldquo;{c.hookLine}&rdquo;</p>
                )}
                <p className="pp-setting-sub">{c.whyItWorks}</p>
                {c.caption && (
                  <div className="pp-template-example">
                    <span className="pp-fold-label">Caption:</span> {c.caption}
                  </div>
                )}

                <div className="pp-ai-clip-actions">
                  {(playableVideoUrl || urlLoaded?.youtubeId) && (
                    <button
                      type="button"
                      className="pp-btn-ghost pp-btn-sm"
                      onClick={() => handleSelectAiClip(c, idx)}
                    >
                      <Scissors size={12} aria-hidden="true" />
                      <span>Load in Trimmer</span>
                    </button>
                  )}
                  {videoSource?.file && onSendClipToEditor && (
                    <button
                      type="button"
                      className="pp-btn-ghost pp-btn-sm"
                      onClick={() => handleOpenCurrentRangeInEditor(c.startSec, c.endSec)}
                    >
                      <Wand2 size={12} aria-hidden="true" />
                      <span>Open in Editor</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-sm"
                    onClick={() => handleSaveIdeaClip(c)}
                  >
                    <FolderPlus size={12} aria-hidden="true" />
                    <span>Save to Projects</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
