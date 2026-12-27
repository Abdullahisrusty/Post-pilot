import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  Captions,
  ChevronLeft,
  ChevronRight,
  Command,
  Download,
  Eye,
  Film,
  FolderPlus,
  GitBranch,
  HelpCircle,
  Keyboard,
  Layers,
  Maximize2,
  Pause,
  Play,
  Redo2,
  Repeat,
  RotateCcw,
  Scissors,
  Send,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import {
  CANVAS_PRESETS,
  EXPORT_RESOLUTIONS,
  TRANSITION_TYPES,
  VIBE_PRESETS,
  analyzeClipVisionInWorker,
  captureFreezeFrameSnapshot,
  computeTimelineEnergyBuckets,
  computeTimelineMap,
  exportEditedProject,
  findSegmentAtTime,
  probeAudioTrack,
  probeVideoFile,
  renderEditorFrame,
  trackPointInClip,
  transcribeClipWithWhisper,
} from "./videoEditorEngine.js";
import {
  DEFAULT_AUTO_CAPTIONS_CONFIG,
  buildCaptionChunks,
  getCaptionPreset,
} from "./captionPresets.js";
import {
  clearEditorDraft,
  loadEditorDraft,
  loadEditorLayout,
  loadEditorPrefs,
  playEditorSound,
  saveEditorDraft,
  saveEditorLayout,
  saveEditorPrefs,
} from "./editorStorage.js";
import EditorLeftPanel from "./EditorLeftPanel.jsx";
import EditorInspector from "./EditorInspector.jsx";
import { stampSfxOntoTimelineFile } from "./sfxSynthesizer.js";
import WorkMiniGamesModal from "./WorkMiniGamesModal.jsx";
import EditorTimeline from "./EditorTimeline.jsx";
import {
  BranchesModal,
  ClipContextMenu,
  CommandBarModal,
  EditByTextModal,
  OnboardingTourCard,
  ShortcutsModal,
} from "./EditorModals.jsx";
import { createProjectRecord } from "./projectsStore.js";
import { formatDuration } from "./videoUtils.js";
import { useLiquidGlass } from "./useLiquidGlass.js";

const FRAME_STEP_SEC = 1 / 30;
const MAX_HISTORY_STEPS = 40;

function getSafeSeekTime(vid, sourceTime) {
  const target = Math.max(0, Number(sourceTime) || 0);
  if (vid && Number.isFinite(vid.duration) && vid.duration > 0) {
    return Math.min(target, Math.max(0, vid.duration - 0.015));
  }
  return target;
}

function cloneEditorSnapshot(snap) {
  return {
    clips: snap.clips.map((c) => ({ ...c })),
    overlays: snap.overlays.map((o) => ({ ...o })),
    stickers: (snap.stickers || []).map((s) => ({ ...s })),
    markers: (snap.markers || []).map((m) => ({ ...m })),
    transcriptWords: (snap.transcriptWords || []).map((w) => ({ ...w })),
    autoCaptions: snap.autoCaptions ? { ...snap.autoCaptions } : { ...DEFAULT_AUTO_CAPTIONS_CONFIG },
    musicTrack: snap.musicTrack ? { ...snap.musicTrack } : null,
    aspectId: snap.aspectId,
    selectedClipId: snap.selectedClipId,
    selectedOverlayId: snap.selectedOverlayId,
    selectedStickerId: snap.selectedStickerId,
  };
}

function serializeEditableSnapshot(snap) {
  return JSON.stringify({
    aspectId: snap.aspectId,
    clips: snap.clips,
    overlays: snap.overlays,
    stickers: snap.stickers,
    markers: snap.markers,
    transcriptWords: snap.transcriptWords || [],
    autoCaptions: snap.autoCaptions || null,
    musicTrack: snap.musicTrack
      ? {
          name: snap.musicTrack.name,
          objectUrl: snap.musicTrack.objectUrl,
          startSec: snap.musicTrack.startSec,
          endSec: snap.musicTrack.endSec,
          volume: snap.musicTrack.volume,
        }
      : null,
  });
}

function isTextEntryTarget(el) {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    return !["range", "checkbox", "radio", "button", "file"].includes(el.type);
  }
  return false;
}

function sliceRangesOutOfClip(clip, removeRanges) {
  const start = clip.trimStart ?? 0;
  const end = clip.trimEnd ?? clip.duration;
  let kept = [{ s: start, e: end }];
  for (const r of removeRanges) {
    const nextKept = [];
    for (const seg of kept) {
      if (r.endSec <= seg.s || r.startSec >= seg.e) {
        nextKept.push(seg);
      } else {
        if (r.startSec - seg.s >= 0.35) nextKept.push({ s: seg.s, e: r.startSec });
        if (seg.e - r.endSec >= 0.35) nextKept.push({ s: r.endSec, e: seg.e });
      }
    }
    kept = nextKept;
  }
  if (kept.length === 0) return [];
  return kept.map((seg, i) => ({
    ...clip,
    id:
      i === 0
        ? clip.id
        : `clip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${i}`,
    trimStart: Number(seg.s.toFixed(2)),
    trimEnd: Number(seg.e.toFixed(2)),
  }));
}

export default function VideoEditorView({
  isVisible = true,
  initialFile = null,
  maxExportResolution = "1080p",
  onClearInitialFile,
  onSendToAnalyzer,
  onPublishVideo,
  onSaveProject,
}) {
  const fileInputRef = useRef(null);
  const musicInputRef = useRef(null);
  const previewStageWrapRef = useRef(null);
  const previewCanvasRef = useRef(null);
  const previewVideoRef = useRef(null);
  const previewAudioRef = useRef(null);
  const timelinePlayheadElRef = useRef(null);
  const timelineZoomPxRef = useRef(64);
  const transportClockRef = useRef(null);
  const transportScrubberRef = useRef(null);
  const abortExportRef = useRef(null);
  const rafRef = useRef(0);
  const lastFrameTsRef = useRef(0);
  const activeClipUrlRef = useRef("");
  const playheadRef = useRef(0);
  const totalDurationRef = useRef(0);
  const playingRef = useRef(false);
  const shuttleRateRef = useRef(0);
  const loopPlaybackRef = useRef(false);
  const pendingSeekRef = useRef(null);
  const lastDispatchedSeekRef = useRef(-1);
  const renderParamsRef = useRef({
    segments: [],
    width: 720,
    height: 1280,
    overlays: [],
    stickers: [],
    captionChunks: [],
    autoCaptions: null,
    showSafeZones: false,
    onionSkinImg: null,
  });
  const requestPreviewRenderRef = useRef(null);
  const mountedRef = useRef(true);
  const trackedClipUrlsRef = useRef(new Set());
  const trackedMusicUrlsRef = useRef(new Set());
  const exportedUrlRef = useRef(null);
  const multiExportsRef = useRef([]);
  const onionCacheRef = useRef({ key: "", canvas: null });
  const mediaRecRef = useRef(null);
  const voiceTimerRef = useRef(0);
  const speechRecRef = useRef(null);
  const splitFlashTimerRef = useRef(0);
  const dragDropDepthRef = useRef(0);

  // Undo / redo history stacks
  const pastRef = useRef([]);
  const futureRef = useRef([]);
  const transactionBaseRef = useRef(null);
  const transactionDirtyRef = useRef(false);
  const transactionCleanupRef = useRef(null);
  const latestSnapshotRef = useRef({});
  const actionsRef = useRef({});

  // Persisted UI preferences & resizable panel geometry
  const [layout, setLayout] = useState(() => loadEditorLayout());
  const [prefs, setPrefs] = useState(() => loadEditorPrefs());

  // Core workspace state
  const [projectName, setProjectName] = useState("Untitled Edit");
  const [mediaBin, setMediaBin] = useState([]);
  const [clips, setClips] = useState([]);
  const [selectedClipId, setSelectedClipId] = useState(null);
  const [selectedClipIds, setSelectedClipIds] = useState([]);
  const [overlays, setOverlays] = useState([]);
  const [selectedOverlayId, setSelectedOverlayId] = useState(null);
  const [stickers, setStickers] = useState([]);
  const [selectedStickerId, setSelectedStickerId] = useState(null);
  const [markers, setMarkers] = useState([]);
  const [musicTrack, setMusicTrack] = useState(null);
  const [transcriptWords, setTranscriptWords] = useState([]);
  const [autoCaptions, setAutoCaptions] = useState(() => ({ ...DEFAULT_AUTO_CAPTIONS_CONFIG }));

  // Branches
  const [branches, setBranches] = useState([]);
  const [activeBranchId, setActiveBranchId] = useState("main");

  // Workspace view & inspector controls
  const [aspectId, setAspectId] = useState("9:16");
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [inspectorTab, setInspectorTab] = useState("clip");
  const [mobilePanel, setMobilePanel] = useState("preview");
  const [editorGamesOpen, setEditorGamesOpen] = useState(false); useEffect(() => { const h = () => setEditorGamesOpen(true); window.addEventListener("pp:open-editor-games", h); return () => window.removeEventListener("pp:open-editor-games", h); }, []);
  const [studioMode, setStudioMode] = useState("edit"); // 'clips' | 'edit' | 'viral' | 'captions' | 'export'
  const [leftTabTarget, setLeftTabTarget] = useState("media");
  const [showEnergyHeatmap, setShowEnergyHeatmap] = useState(true);
  const [timeBrushActive, setTimeBrushActive] = useState(false);
  const [timeBrushSpeed, setTimeBrushSpeed] = useState(0.5);
  const [liveCutActive, setLiveCutActive] = useState(false);
  const [autoDucking, setAutoDucking] = useState(true);
  const [eyedropperActive, setEyedropperActive] = useState(false);
  const [motionPickTarget, setMotionPickTarget] = useState(null);
  const [semanticMatches, setSemanticMatches] = useState(null);

  // Playback & UI feedback state
  const [playing, setPlaying] = useState(false);
  const [shuttleRate, setShuttleRate] = useState(0);
  const [playhead, setPlayhead] = useState(0);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [aiBusy, setAiBusy] = useState("");
  const [splitFlash, setSplitFlash] = useState(false);
  const [globalFileDragOver, setGlobalFileDragOver] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [historyCounts, setHistoryCounts] = useState({ past: 0, future: 0 });
  const [autosaveStatus, setAutosaveStatus] = useState("Ready");
  const [recoverableDraft, setRecoverableDraft] = useState(null);
  const [tourStep, setTourStep] = useState(() => (loadEditorPrefs().tourDone ? -1 : 0));

  // Modals & context menus
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showCommandBar, setShowCommandBar] = useState(false);
  const [showBranchesModal, setShowBranchesModal] = useState(false);
  const [showEditByText, setShowEditByText] = useState(false);
  const [contextMenu, setContextMenu] = useState(null);

  // Recording / speech state
  const [recordingVoiceover, setRecordingVoiceover] = useState(false);
  const [voiceoverSec, setVoiceoverSec] = useState(0);
  const [speechTranscribing, setSpeechTranscribing] = useState(false);

  // Export settings & outputs
  const [showExportPanel, setShowExportPanel] = useState(false);
  const [exportFormat, setExportFormat] = useState("mp4");
  const [exportResolution, setExportResolution] = useState("1080p");
  const [exportFps, setExportFps] = useState(30);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStageLabel, setExportStageLabel] = useState("");
  const [exported, setExported] = useState(null);
  const [multiExports, setMultiExports] = useState([]);

  const { ref: stageGlassRef, glassProps: stageGlassProps } = useLiquidGlass(0.14);
  const { ref: panelGlassRef, glassProps: panelGlassProps } = useLiquidGlass(0.16);

  const timeline = useMemo(() => computeTimelineMap(clips), [clips]);
  const totalDuration = timeline.totalDuration;
  const preset = CANVAS_PRESETS.find((p) => p.id === aspectId) || CANVAS_PRESETS[0];

  const captionChunks = useMemo(() => {
    if (!Array.isArray(transcriptWords) || transcriptWords.length === 0) return [];
    const activePreset = getCaptionPreset(autoCaptions.styleId);
    const wordsPerLine = autoCaptions.wordsPerLine || activePreset.defaultWordsPerLine || 3;
    return buildCaptionChunks(transcriptWords, {
      maxWordsPerLine: wordsPerLine,
      maxCharsPerLine: wordsPerLine <= 2 ? 14 : 24,
    });
  }, [transcriptWords, autoCaptions.styleId, autoCaptions.wordsPerLine]);

  const selectedClip = clips.find((c) => c.id === selectedClipId) || clips[0] || null;
  const selectedOverlay = overlays.find((o) => o.id === selectedOverlayId) || overlays[0] || null;
  const selectedSticker = stickers.find((s) => s.id === selectedStickerId) || stickers[0] || null;

  const activeSegmentHit = useMemo(
    () => findSegmentAtTime(timeline.segments, playhead),
    [timeline.segments, playhead]
  );
  const clipLocalProgress = activeSegmentHit
    ? Math.max(0, Math.min(1, activeSegmentHit.localPlayTime / Math.max(0.1, activeSegmentHit.segment.playDuration)))
    : 0;

  // Save updated prefs helper
  const updatePrefs = useCallback((patch) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveEditorPrefs(next);
      return next;
    });
  }, []);

  // Toast helper
  const pushToast = useCallback(
    (message, kind = "info", undoAction = null) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, kind, undoAction }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, undoAction ? 6500 : 3800);
    },
    []
  );

  // Onion skin frame preparation for previous clip tail when enabled
  useEffect(() => {
    if (!prefs.onionSkin || !activeSegmentHit || activeSegmentHit.index === 0) {
      onionCacheRef.current = { key: "", canvas: null };
      return;
    }
    const prevClip = timeline.segments[activeSegmentHit.index - 1]?.clip;
    if (!prevClip || prevClip.isStillFrame || !prevClip.objectUrl) return;
    const cacheKey = `${prevClip.id}-${prevClip.trimEnd}-${preset.width}x${preset.height}`;
    if (onionCacheRef.current.key === cacheKey) return;

    let cancelled = false;
    captureFreezeFrameSnapshot(prevClip, (prevClip.trimEnd ?? prevClip.duration) - 0.05)
      .then((url) => {
        if (cancelled || !url) return;
        const img = new Image();
        img.onload = () => {
          if (cancelled) return;
          onionCacheRef.current = { key: cacheKey, canvas: img };
          requestPreviewRenderRef.current?.(playheadRef.current);
        };
        img.src = url;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [prefs.onionSkin, activeSegmentHit, timeline.segments, preset.width, preset.height]);

  // Synchronous ref updates
  playheadRef.current = playhead;
  totalDurationRef.current = totalDuration;
  playingRef.current = playing;
  shuttleRateRef.current = shuttleRate;
  loopPlaybackRef.current = prefs.loopPlayback;
  renderParamsRef.current = {
    segments: timeline.segments,
    width: preset.width,
    height: preset.height,
    overlays,
    stickers,
    captionChunks,
    autoCaptions,
    showSafeZones,
    onionSkinImg: prefs.onionSkin ? onionCacheRef.current.canvas : null,
  };
  latestSnapshotRef.current = {
    clips,
    overlays,
    stickers,
    markers,
    transcriptWords,
    autoCaptions,
    musicTrack,
    aspectId,
    selectedClipId: selectedClip?.id || null,
    selectedOverlayId: selectedOverlay?.id || null,
    selectedStickerId: selectedSticker?.id || null,
  };

  useEffect(() => {
    exportedUrlRef.current = exported?.url || null;
  }, [exported]);

  useEffect(() => {
    for (const c of clips) if (c?.objectUrl) trackedClipUrlsRef.current.add(c.objectUrl);
    for (const b of mediaBin) if (b?.objectUrl) trackedClipUrlsRef.current.add(b.objectUrl);
    for (const br of branches) {
      for (const c of br.clips || []) if (c?.objectUrl) trackedClipUrlsRef.current.add(c.objectUrl);
      if (br.musicTrack?.objectUrl) trackedMusicUrlsRef.current.add(br.musicTrack.objectUrl);
    }
  }, [clips, mediaBin, branches]);

  useEffect(() => {
    if (musicTrack?.objectUrl) trackedMusicUrlsRef.current.add(musicTrack.objectUrl);
  }, [musicTrack]);

  // Check IndexedDB for crash-recovery session on mount
  useEffect(() => {
    let cancelled = false;
    loadEditorDraft().then((draft) => {
      if (!cancelled && mountedRef.current && draft) {
        setRecoverableDraft(draft);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced IndexedDB autosave whenever project state changes
  useEffect(() => {
    if (clips.length === 0 && mediaBin.length === 0) return undefined;
    setAutosaveStatus("Saving...");
    const timer = setTimeout(async () => {
      const savedAt = await saveEditorDraft({
        projectName,
        aspectId,
        clips,
        mediaBin,
        overlays,
        stickers,
        markers,
        transcriptWords,
        autoCaptions,
        musicTrack,
        branches,
        activeBranchId,
        selectedClipId,
      });
      if (mountedRef.current) {
        if (savedAt) {
          const d = new Date(savedAt);
          setAutosaveStatus(
            `Saved ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
          );
        } else {
          setAutosaveStatus("Local only");
        }
      }
    }, 900);
    return () => clearTimeout(timer);
  }, [
    projectName,
    aspectId,
    clips,
    mediaBin,
    overlays,
    stickers,
    markers,
    transcriptWords,
    musicTrack,
    branches,
    activeBranchId,
    selectedClipId,
    autoCaptions,
  ]);

  const pruneUnusedMediaUrls = useCallback(
    (currentSnap, pastList, futureList, binList, branchList) => {
      const keepClips = new Set();
      const keepMusic = new Set();
      for (const b of binList || []) if (b?.objectUrl) keepClips.add(b.objectUrl);
      for (const br of branchList || []) {
        for (const c of br.clips || []) if (c?.objectUrl) keepClips.add(c.objectUrl);
        if (br.musicTrack?.objectUrl) keepMusic.add(br.musicTrack.objectUrl);
      }
      for (const snap of [currentSnap, ...(pastList || []), ...(futureList || [])]) {
        if (!snap) continue;
        for (const c of snap.clips || []) if (c?.objectUrl) keepClips.add(c.objectUrl);
        if (snap.musicTrack?.objectUrl) keepMusic.add(snap.musicTrack.objectUrl);
      }

      for (const url of trackedClipUrlsRef.current) {
        if (!keepClips.has(url)) {
          if (activeClipUrlRef.current === url) {
            activeClipUrlRef.current = "";
            if (previewVideoRef.current) {
              previewVideoRef.current.pause();
              previewVideoRef.current.removeAttribute("src");
              previewVideoRef.current.load();
            }
          }
          URL.revokeObjectURL(url);
          trackedClipUrlsRef.current.delete(url);
        }
      }
      for (const url of trackedMusicUrlsRef.current) {
        if (!keepMusic.has(url)) {
          URL.revokeObjectURL(url);
          trackedMusicUrlsRef.current.delete(url);
        }
      }
    },
    []
  );

  const pausePlayback = useCallback(() => {
    playingRef.current = false;
    shuttleRateRef.current = 0;
    setPlaying(false);
    setShuttleRate(0);
    setPlayhead(playheadRef.current);
    previewVideoRef.current?.pause();
    previewAudioRef.current?.pause();
  }, []);

  const syncHistoryCounts = useCallback(() => {
    setHistoryCounts({ past: pastRef.current.length, future: futureRef.current.length });
  }, []);

  const commitHistorySnapshot = useCallback(
    (baseSnap = latestSnapshotRef.current) => {
      transactionCleanupRef.current?.();
      transactionCleanupRef.current = null;
      transactionBaseRef.current = null;
      transactionDirtyRef.current = false;
      const copy = cloneEditorSnapshot(baseSnap);
      const nextPast = [...pastRef.current, copy];
      if (nextPast.length > MAX_HISTORY_STEPS) {
        nextPast.splice(0, nextPast.length - MAX_HISTORY_STEPS);
      }
      pastRef.current = nextPast;
      futureRef.current = [];
      syncHistoryCounts();
    },
    [syncHistoryCounts]
  );

  const beginTransaction = useCallback(() => {
    if (transactionBaseRef.current) return;
    transactionBaseRef.current = cloneEditorSnapshot(latestSnapshotRef.current);
    transactionDirtyRef.current = false;

    const finish = () => {
      transactionCleanupRef.current = null;
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      const base = transactionBaseRef.current;
      const dirty = transactionDirtyRef.current;
      transactionBaseRef.current = null;
      transactionDirtyRef.current = false;
      if (
        base &&
        dirty &&
        serializeEditableSnapshot(base) !==
          serializeEditableSnapshot(latestSnapshotRef.current)
      ) {
        commitHistorySnapshot(base);
      }
    };
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    transactionCleanupRef.current = () => {
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
  }, [commitHistorySnapshot]);

  const endTransactionOnBlur = useCallback(() => {
    const base = transactionBaseRef.current;
    const dirty = transactionDirtyRef.current;
    transactionCleanupRef.current?.();
    transactionCleanupRef.current = null;
    transactionBaseRef.current = null;
    transactionDirtyRef.current = false;
    if (
      base &&
      dirty &&
      serializeEditableSnapshot(base) !==
        serializeEditableSnapshot(latestSnapshotRef.current)
    ) {
      commitHistorySnapshot(base);
    }
  }, [commitHistorySnapshot]);

  // Paint frame onto canvas when ready
  const paintCanvasForTime = useCallback((targetTime, hit) => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const {
      width,
      height,
      overlays: ovs,
      stickers: stk,
      captionChunks: cChunks,
      autoCaptions: cCfg,
      showSafeZones: safe,
      onionSkinImg,
    } = renderParamsRef.current;
    if (!hit) {
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = "#090b10";
      ctx.fillRect(0, 0, width, height);
      return;
    }

    const clip = hit.segment.clip;
    const vid = previewVideoRef.current;
    if (!clip.isStillFrame && (!vid || activeClipUrlRef.current !== clip.objectUrl || vid.readyState < 2)) {
      return;
    }

    renderEditorFrame({
      ctx,
      outW: width,
      outH: height,
      videoEl: vid,
      clip,
      localPlayTime: hit.localPlayTime,
      playDuration: hit.segment.playDuration,
      overlays: ovs,
      stickers: stk,
      captionChunks: cChunks,
      autoCaptions: cCfg,
      globalTime: targetTime,
      sourceTime: hit.sourceTime,
      showSafeZones: safe,
      onionSkinImg,
    });
  }, []);

  // Latest-seek-wins decoder ensuring stale frames never paint on scrub
  const requestPreviewRender = useCallback(
    (targetTime) => {
      const { segments } = renderParamsRef.current;
      const hit = findSegmentAtTime(segments, targetTime);

      if (!hit) {
        pendingSeekRef.current = null;
        paintCanvasForTime(targetTime, null);
        return;
      }

      const clip = hit.segment.clip;
      if (clip.isStillFrame) {
        pendingSeekRef.current = null;
        paintCanvasForTime(targetTime, hit);
        return;
      }

      const vid = previewVideoRef.current;
      if (!vid) return;

      vid.volume = Math.min(1, Math.max(0, clip.volume ?? 1));
      const rate =
        playingRef.current && shuttleRateRef.current > 0 && !clip.reversed
          ? Math.min(8, Math.max(0.25, (clip.speed || 1) * shuttleRateRef.current))
          : Math.max(0.25, clip.speed || 1);
      vid.playbackRate = rate;

      if (activeClipUrlRef.current !== clip.objectUrl) {
        activeClipUrlRef.current = clip.objectUrl;
        lastDispatchedSeekRef.current = -1;
        pendingSeekRef.current = { targetTime, sourceTime: hit.sourceTime, clipUrl: clip.objectUrl };
        vid.src = clip.objectUrl;
        return;
      }

      if (playingRef.current && shuttleRateRef.current > 0 && !clip.reversed && (!clip.speedRamp || clip.speedRamp === "none") && !(clip.speedZones?.length > 0)) {
        if (!vid.seeking && vid.readyState >= 2) {
          paintCanvasForTime(targetTime, hit);
        }
        return;
      }

      const safeSource = getSafeSeekTime(vid, hit.sourceTime);
      pendingSeekRef.current = { targetTime, sourceTime: safeSource, clipUrl: clip.objectUrl };

      if (vid.readyState < 1 || vid.seeking) return;

      if (Math.abs((vid.currentTime || 0) - safeSource) <= 0.015 && vid.readyState >= 2) {
        pendingSeekRef.current = null;
        paintCanvasForTime(targetTime, hit);
        return;
      }

      lastDispatchedSeekRef.current = safeSource;
      try {
        vid.currentTime = safeSource;
      } catch {
        // Ignore seek errors during media init.
      }
    },
    [paintCanvasForTime]
  );

  requestPreviewRenderRef.current = requestPreviewRender;

  const handlePreviewLoadedData = useCallback(() => {
    const vid = previewVideoRef.current;
    if (!vid) return;
    const pending = pendingSeekRef.current;
    if (pending && pending.clipUrl === activeClipUrlRef.current) {
      const safeSource = getSafeSeekTime(vid, pending.sourceTime);
      pending.sourceTime = safeSource;
      if (Math.abs((vid.currentTime || 0) - safeSource) > 0.015) {
        lastDispatchedSeekRef.current = safeSource;
        try {
          vid.currentTime = safeSource;
        } catch {
          // Ignore.
        }
        return;
      }
      pendingSeekRef.current = null;
      paintCanvasForTime(
        pending.targetTime,
        findSegmentAtTime(renderParamsRef.current.segments, pending.targetTime)
      );
      return;
    }
    if (!vid.seeking && vid.readyState >= 2) {
      const t = playheadRef.current;
      paintCanvasForTime(t, findSegmentAtTime(renderParamsRef.current.segments, t));
    }
  }, [paintCanvasForTime]);

  const handlePreviewSeeked = useCallback(() => {
    const vid = previewVideoRef.current;
    if (!vid) return;
    const pending = pendingSeekRef.current;
    if (!pending) {
      if (vid.readyState >= 2) {
        const t = playheadRef.current;
        paintCanvasForTime(t, findSegmentAtTime(renderParamsRef.current.segments, t));
      }
      return;
    }
    if (pending.clipUrl !== activeClipUrlRef.current) return;
    const safeSource = getSafeSeekTime(vid, pending.sourceTime);
    if (Math.abs(safeSource - lastDispatchedSeekRef.current) > 0.015) {
      lastDispatchedSeekRef.current = safeSource;
      try {
        vid.currentTime = safeSource;
      } catch {
        pendingSeekRef.current = null;
      }
      return;
    }
    pendingSeekRef.current = null;
    if (vid.readyState >= 2) {
      paintCanvasForTime(
        pending.targetTime,
        findSegmentAtTime(renderParamsRef.current.segments, pending.targetTime)
      );
    }
  }, [paintCanvasForTime]);

  const handlePreviewError = useCallback(() => {
    pendingSeekRef.current = null;
  }, []);

  // Load external file (or pre-captioned clip bundle) sent from Clipper or Analyzer
  useEffect(() => {
    if (!initialFile) return;
    const payload =
      initialFile instanceof File || initialFile instanceof Blob
        ? { file: initialFile }
        : initialFile;
    if (!payload?.file) return;

    let cancelled = false;
    (async () => {
      setLoadingFiles(true);
      try {
        const probed = await probeVideoFile(payload.file);
        if (cancelled || !mountedRef.current) {
          URL.revokeObjectURL(probed.objectUrl);
          return;
        }

        if (Number.isFinite(payload.trimStart)) {
          probed.trimStart = Math.max(0, Math.min(payload.trimStart, probed.duration - 0.5));
        }
        if (Number.isFinite(payload.trimEnd) && payload.trimEnd > probed.trimStart + 0.3) {
          probed.trimEnd = Math.min(probed.duration, payload.trimEnd);
        }

        trackedClipUrlsRef.current.add(probed.objectUrl);
        commitHistorySnapshot();
        setMediaBin((prev) => [...prev, probed]);
        setClips((prev) => [...prev, { ...probed }]);
        setSelectedClipId(probed.id);
        if (payload.aspectId) {
          setAspectId(payload.aspectId);
        }
        if (Array.isArray(payload.words) && payload.words.length > 0) {
          const syncedWords = payload.words.map((w, idx) => {
            const start = Number(w.start ?? w.startSec ?? 0);
            const end = Number(w.end ?? w.endSec ?? start + 0.25);
            return {
              id: w.id || `clip-w-${idx}`,
              word: String(w.word || "").trim(),
              start,
              end,
              startSec: start,
              endSec: end,
              deleted: false,
            };
          }).filter((w) => w.word);
          setTranscriptWords(syncedWords);
          setAutoCaptions((prev) => ({
            ...prev,
            enabled: payload.captionsEnabled !== undefined ? Boolean(payload.captionsEnabled) : true,
            styleId: payload.captionStyle || prev.styleId,
            position: payload.captionPosition || prev.position,
          }));
          if (payload.captionsEnabled) {
            setInspectorTab("text");
            setStudioMode("captions");
          }
        }
        onClearInitialFile?.();
        pushToast(
          payload.note ||
            (payload.words?.length
              ? `Loaded ${probed.name} with synced word-level captions`
              : `Loaded ${probed.name}`),
          "success"
        );
      } catch (err) {
        if (!cancelled && mountedRef.current) {
          pushToast(err.message || "Could not load video clip.", "error");
        }
      } finally {
        if (!cancelled && mountedRef.current) setLoadingFiles(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialFile, onClearInitialFile, commitHistorySnapshot, pushToast]);

  // Cleanup all resources on unmount
  useEffect(() => {
    mountedRef.current = true;
    const clipUrls = trackedClipUrlsRef.current;
    const musicUrls = trackedMusicUrlsRef.current;
    const multiList = multiExportsRef;
    return () => {
      mountedRef.current = false;
      transactionCleanupRef.current?.();
      clearTimeout(splitFlashTimerRef.current);
      clearInterval(voiceTimerRef.current);
      speechRecRef.current?.stop?.();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (abortExportRef.current) abortExportRef.current.abort();
      for (const u of clipUrls) URL.revokeObjectURL(u);
      clipUrls.clear();
      for (const u of musicUrls) URL.revokeObjectURL(u);
      musicUrls.clear();
      if (exportedUrlRef.current) URL.revokeObjectURL(exportedUrlRef.current);
      for (const item of multiList.current) if (item?.url) URL.revokeObjectURL(item.url);
    };
  }, []);

  // Redraw when paused & state changes
  useEffect(() => {
    if (!playing && isVisible) requestPreviewRender(playhead);
  }, [
    playhead,
    playing,
    isVisible,
    requestPreviewRender,
    clips,
    overlays,
    stickers,
    aspectId,
    showSafeZones,
    prefs.onionSkin,
    autoCaptions,
    captionChunks,
  ]);

  useEffect(() => {
    if (!isVisible) {
      pausePlayback();
      setShowShortcutsModal(false);
      setShowCommandBar(false);
    } else {
      requestPreviewRenderRef.current?.(playheadRef.current);
    }
  }, [isVisible, pausePlayback]);

  // 60fps DOM-ref playback loop (moves playhead needle, clock & scrubber WITHOUT re-rendering React tree)
  useEffect(() => {
    const activeRate = playing ? shuttleRate || 1 : 0;
    if (!playing || activeRate === 0 || clips.length === 0 || totalDuration <= 0) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastFrameTsRef.current = 0;
      previewVideoRef.current?.pause();
      previewAudioRef.current?.pause();
      return undefined;
    }

    const vid = previewVideoRef.current;
    const aud = previewAudioRef.current;
    let lastSegmentIndex = -1;

    const syncDomPlayhead = (t) => {
      if (timelinePlayheadElRef.current) {
        const px = timelineZoomPxRef.current || 64;
        timelinePlayheadElRef.current.style.transform = `translate3d(${Math.max(0, t * px)}px, 0, 0)`;
      }
      if (transportScrubberRef.current) {
        transportScrubberRef.current.value = String(t);
      }
      if (transportClockRef.current) {
        transportClockRef.current.textContent = `${formatDuration(t)} / ${formatDuration(totalDuration)}`;
      }
    };

    const startPlaybackSync = () => {
      if (activeRate < 0) {
        vid?.pause();
        aud?.pause();
        return;
      }
      const hit = findSegmentAtTime(timeline.segments, playheadRef.current);
      if (hit && vid && !hit.segment.clip.isStillFrame && !hit.segment.clip.reversed) {
        lastSegmentIndex = hit.index;
        if (activeClipUrlRef.current !== hit.segment.clip.objectUrl) {
          activeClipUrlRef.current = hit.segment.clip.objectUrl;
          vid.src = hit.segment.clip.objectUrl;
        }
        vid.currentTime = getSafeSeekTime(vid, hit.sourceTime);
        vid.playbackRate = Math.min(8, Math.max(0.25, (hit.segment.clip.speed || 1) * activeRate));
        vid.volume = Math.min(1, Math.max(0, hit.segment.clip.volume ?? 1));
        vid.play().catch(() => {});
      }
      if (aud && musicTrack?.objectUrl) {
        const mStart = musicTrack.startSec ?? 0;
        const mEnd = musicTrack.endSec ?? totalDuration;
        if (playheadRef.current >= mStart && playheadRef.current <= mEnd) {
          aud.volume = Math.min(1, Math.max(0, musicTrack.volume ?? 0.35));
          aud.playbackRate = Math.min(4, Math.max(0.5, activeRate));
          aud.currentTime = (playheadRef.current - mStart) % Math.max(1, aud.duration || 60);
          aud.play().catch(() => {});
        } else {
          aud.pause();
        }
      }
    };

    startPlaybackSync();

    const step = (ts) => {
      if (!lastFrameTsRef.current) lastFrameTsRef.current = ts;
      const dt = Math.min(0.1, (ts - lastFrameTsRef.current) / 1000);
      lastFrameTsRef.current = ts;

      let nextT = playheadRef.current + dt * activeRate;

      if (activeRate > 0 && nextT >= totalDuration) {
        if (loopPlaybackRef.current) {
          nextT = 0;
          lastSegmentIndex = -1;
        } else {
          playheadRef.current = 0;
          syncDomPlayhead(0);
          pausePlayback();
          return;
        }
      } else if (activeRate < 0 && nextT <= 0) {
        playheadRef.current = 0;
        syncDomPlayhead(0);
        pausePlayback();
        return;
      }

      playheadRef.current = nextT;
      syncDomPlayhead(nextT);

      const hit = findSegmentAtTime(timeline.segments, nextT);
      if (activeRate > 0 && hit) {
        const clip = hit.segment.clip;
        if (aud && musicTrack?.objectUrl) {
          const mStart = musicTrack.startSec ?? 0;
          const mEnd = musicTrack.endSec ?? totalDuration;
          const shouldPlayMusic = nextT >= mStart && nextT <= mEnd;
          const isSpeech =
            autoDucking &&
            (clip.speechSlots || []).some(
              (s) => hit.sourceTime >= s.startSec && hit.sourceTime <= s.endSec
            );
          const targetVol = isSpeech
            ? Math.max(0.05, (musicTrack.volume ?? 0.35) * 0.28)
            : musicTrack.volume ?? 0.35;
          aud.volume = Math.min(1, Math.max(0, targetVol));

          if (shouldPlayMusic && aud.paused) {
            aud.playbackRate = Math.min(4, Math.max(0.5, activeRate));
            aud.currentTime = (nextT - mStart) % Math.max(1, aud.duration || 60);
            aud.play().catch(() => {});
          } else if (!shouldPlayMusic && !aud.paused) {
            aud.pause();
          }
        }

        if (vid && hit.index !== lastSegmentIndex) {
          lastSegmentIndex = hit.index;
          if (clip.isStillFrame || clip.reversed) {
            vid.pause();
          } else {
            if (activeClipUrlRef.current !== clip.objectUrl) {
              activeClipUrlRef.current = clip.objectUrl;
              vid.src = clip.objectUrl;
            }
            vid.currentTime = getSafeSeekTime(vid, hit.sourceTime);
            vid.playbackRate = Math.min(8, Math.max(0.25, (clip.speed || 1) * activeRate));
            vid.volume = Math.min(1, Math.max(0, clip.volume ?? 1));
            vid.play().catch(() => {});
          }
        }
      }

      requestPreviewRender(nextT);
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      vid?.pause();
      aud?.pause();
    };
  }, [
    playing,
    shuttleRate,
    clips.length,
    totalDuration,
    timeline.segments,
    musicTrack,
    autoDucking,
    requestPreviewRender,
    pausePlayback,
  ]);

  // Apply snapshot helper
  const applySnapshot = useCallback(
    (snap) => {
      pausePlayback();
      pendingSeekRef.current = null;
      transactionCleanupRef.current?.();
      transactionCleanupRef.current = null;
      transactionBaseRef.current = null;
      transactionDirtyRef.current = false;

      if (
        activeClipUrlRef.current &&
        !snap.clips.some((c) => c.objectUrl === activeClipUrlRef.current)
      ) {
        activeClipUrlRef.current = "";
        if (previewVideoRef.current) {
          previewVideoRef.current.pause();
          previewVideoRef.current.removeAttribute("src");
          previewVideoRef.current.load();
        }
      }

      setClips(snap.clips);
      setOverlays(snap.overlays);
      setStickers(snap.stickers || []);
      setMarkers(snap.markers || []);
      setTranscriptWords(snap.transcriptWords || []);
      if (snap.autoCaptions) setAutoCaptions(snap.autoCaptions);
      setMusicTrack(snap.musicTrack);
      setAspectId(snap.aspectId);
      setSelectedClipId(snap.selectedClipId);
      setSelectedOverlayId(snap.selectedOverlayId);
      setSelectedStickerId(snap.selectedStickerId || null);

      const nextDur = computeTimelineMap(snap.clips).totalDuration;
      const clamped = snap.clips.length === 0 ? 0 : Math.min(playheadRef.current, nextDur);
      playheadRef.current = clamped;
      setPlayhead(clamped);
    },
    [pausePlayback]
  );

  const handleUndo = useCallback(() => {
    if (pastRef.current.length === 0) return;
    const prev = pastRef.current[pastRef.current.length - 1];
    pastRef.current = pastRef.current.slice(0, -1);
    futureRef.current = [...futureRef.current, cloneEditorSnapshot(latestSnapshotRef.current)];
    applySnapshot(prev);
    syncHistoryCounts();
    playEditorSound("undo", prefs.uiSounds);
  }, [applySnapshot, syncHistoryCounts, prefs.uiSounds]);

  const handleRedo = useCallback(() => {
    if (futureRef.current.length === 0) return;
    const next = futureRef.current[futureRef.current.length - 1];
    futureRef.current = futureRef.current.slice(0, -1);
    pastRef.current = [...pastRef.current, cloneEditorSnapshot(latestSnapshotRef.current)];
    applySnapshot(next);
    syncHistoryCounts();
  }, [applySnapshot, syncHistoryCounts]);

  const seekToTime = useCallback(
    (nextTime) => {
      pausePlayback();
      const clamped = Math.max(0, Math.min(totalDurationRef.current, nextTime));
      playheadRef.current = clamped;
      setPlayhead(clamped);
    },
    [pausePlayback]
  );

  const togglePlayPause = useCallback(() => {
    if (clips.length === 0 || totalDurationRef.current <= 0) return;
    if (playingRef.current) {
      pausePlayback();
    } else {
      if (playheadRef.current >= totalDurationRef.current - 0.02) {
        playheadRef.current = 0;
        setPlayhead(0);
      }
      shuttleRateRef.current = 1;
      playingRef.current = true;
      setShuttleRate(1);
      setPlaying(true);
    }
  }, [clips.length, pausePlayback]);

  const shuttleReverse = useCallback(() => {
    if (clips.length === 0 || totalDurationRef.current <= 0) return;
    if (playheadRef.current <= 0.01) {
      playheadRef.current = totalDurationRef.current;
      setPlayhead(totalDurationRef.current);
    }
    const nextRate =
      playingRef.current && shuttleRateRef.current < 0
        ? Math.max(-4, shuttleRateRef.current * 2)
        : -1;
    shuttleRateRef.current = nextRate;
    playingRef.current = true;
    setShuttleRate(nextRate);
    setPlaying(true);
  }, [clips.length]);

  const shuttleForward = useCallback(() => {
    if (clips.length === 0 || totalDurationRef.current <= 0) return;
    if (playheadRef.current >= totalDurationRef.current - 0.02) {
      playheadRef.current = 0;
      setPlayhead(0);
    }
    const nextRate =
      playingRef.current && shuttleRateRef.current > 0
        ? Math.min(4, shuttleRateRef.current * 2)
        : 1;
    shuttleRateRef.current = nextRate;
    playingRef.current = true;
    setShuttleRate(nextRate);
    setPlaying(true);
  }, [clips.length]);

  async function handleAddFiles(fileList) {
    const allFiles = Array.from(fileList || []);
    const videos = allFiles.filter((f) => f.type.startsWith("video/"));
    const audios = allFiles.filter((f) => f.type.startsWith("audio/"));

    if (videos.length === 0 && audios.length === 0) {
      pushToast("Drop MP4, MOV, WebM video files or MP3/WAV audio.", "error");
      return;
    }

    if (audios.length > 0) {
      await handleAddMusic(audios[0]);
    }
    if (videos.length === 0) return;

    setLoadingFiles(true);
    try {
      const added = [];
      for (const f of videos) {
        const probed = await probeVideoFile(f);
        if (!mountedRef.current) {
          URL.revokeObjectURL(probed.objectUrl);
          continue;
        }
        trackedClipUrlsRef.current.add(probed.objectUrl);
        added.push(probed);
      }
      if (!mountedRef.current || added.length === 0) return;

      commitHistorySnapshot();
      setMediaBin((prev) => [...prev, ...added]);
      const copies = added.map((a) => ({ ...a }));
      setClips((prev) => [...prev, ...copies]);
      setSelectedClipId(copies[0].id);
      pushToast(
        added.length === 1 ? `Added ${added[0].name}` : `Added ${added.length} video clips`,
        "success"
      );
    } catch (err) {
      if (mountedRef.current) pushToast(err.message || "Could not load video file.", "error");
    } finally {
      if (mountedRef.current) setLoadingFiles(false);
    }
  }

  async function handleAddMusic(file) {
    if (!file) return;
    if (!file.type.startsWith("audio/")) {
      pushToast("Select an MP3, WAV, M4A, or OGG audio file.", "error");
      return;
    }
    try {
      const probed = await probeAudioTrack(file);
      if (!mountedRef.current) {
        URL.revokeObjectURL(probed.objectUrl);
        return;
      }
      trackedMusicUrlsRef.current.add(probed.objectUrl);
      commitHistorySnapshot();
      const endDefault = Math.max(4, Math.min(probed.duration, totalDuration || probed.duration));
      setMusicTrack({
        file: probed.file,
        name: probed.name,
        objectUrl: probed.objectUrl,
        duration: probed.duration,
        waveform: probed.waveform,
        beats: probed.beats || [],
        bands: probed.bands || [],
        startSec: 0,
        endSec: Number(endDefault.toFixed(2)),
        volume: 0.35,
      });
      pushToast(
        `Added ${probed.name} (${probed.beats?.length || 0} beats detected)`,
        "success"
      );
    } catch (err) {
      if (mountedRef.current) pushToast(err.message || "Failed to load audio.", "error");
    }
  }

  // Append an existing Media Bin clip copy to timeline
  function handleAppendFromBin(binClip) {
    commitHistorySnapshot();
    const copy = {
      ...binClip,
      id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    };
    setClips((prev) => [...prev, copy]);
    setSelectedClipId(copy.id);
    pushToast(`Appended ${binClip.name}`, "info");
  }

  function updateSelectedClip(patch, continuous = false) {
    if (!selectedClip) return;
    if (continuous) {
      if (transactionBaseRef.current) transactionDirtyRef.current = true;
    } else {
      commitHistorySnapshot();
    }
    setClips((prev) => prev.map((c) => (c.id === selectedClip.id ? { ...c, ...patch } : c)));
  }

  function updateClipById(clipId, patch) {
    if (transactionBaseRef.current) transactionDirtyRef.current = true;
    setClips((prev) => prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c)));
  }

  function reorderClip(fromIdx, toIdx) {
    if (fromIdx === toIdx) return;
    commitHistorySnapshot();
    setClips((prev) => {
      if (fromIdx < 0 || fromIdx >= prev.length || toIdx < 0 || toIdx >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, item);
      return next;
    });
  }

  const triggerSplitFlash = useCallback(() => {
    clearTimeout(splitFlashTimerRef.current);
    setSplitFlash(true);
    splitFlashTimerRef.current = setTimeout(() => setSplitFlash(false), 180);
  }, []);

  const handleSplitAtPlayhead = useCallback(() => {
    const t = playheadRef.current;
    const hit = findSegmentAtTime(timeline.segments, t);
    if (!hit) return;
    const { segment, sourceTime, index } = hit;
    const clip = segment.clip;
    if (clip.isStillFrame) return;
    if (sourceTime - clip.trimStart < 0.45 || clip.trimEnd - sourceTime < 0.45) {
      pushToast("Move playhead at least 0.45s from clip edge to split.", "info");
      return;
    }
    commitHistorySnapshot();
    const splitPoint = Number(sourceTime.toFixed(2));
    const firstHalf = { ...clip, trimEnd: splitPoint };
    const secondHalf = {
      ...clip,
      id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      trimStart: splitPoint,
    };
    setClips((prev) => {
      const next = [...prev];
      next.splice(index, 1, firstHalf, secondHalf);
      return next;
    });
    setSelectedClipId(secondHalf.id);
    triggerSplitFlash();
    playEditorSound("split", prefs.uiSounds);
  }, [timeline.segments, commitHistorySnapshot, triggerSplitFlash, prefs.uiSounds, pushToast]);

  const handleFreezeFrame = useCallback(async () => {
    const t = playheadRef.current;
    const hit = findSegmentAtTime(timeline.segments, t);
    if (!hit) return;
    const clip = hit.segment.clip;
    if (clip.isStillFrame) return;
    try {
      const dataUrl = await captureFreezeFrameSnapshot(clip, hit.sourceTime);
      if (!dataUrl || !mountedRef.current) return;
      commitHistorySnapshot();

      const splitPoint = Number(hit.sourceTime.toFixed(2));
      const freezeClip = {
        ...clip,
        id: `freeze-${Date.now()}`,
        isStillFrame: true,
        stillDuration: 2,
        stillDataUrl: dataUrl,
        trimStart: splitPoint,
        trimEnd: splitPoint + 2,
        waveform: [],
      };

      setClips((prev) => {
        const next = [...prev];
        if (splitPoint - clip.trimStart >= 0.45 && clip.trimEnd - splitPoint >= 0.45) {
          const left = { ...clip, trimEnd: splitPoint };
          const right = {
            ...clip,
            id: `clip-${Date.now()}-r`,
            trimStart: splitPoint,
          };
          next.splice(hit.index, 1, left, freezeClip, right);
        } else {
          next.splice(hit.index + 1, 0, freezeClip);
        }
        return next;
      });
      setSelectedClipId(freezeClip.id);
      triggerSplitFlash();
      pushToast("Inserted 2s freeze frame", "success");
    } catch (err) {
      pushToast(err.message || "Could not capture freeze frame.", "error");
    }
  }, [timeline.segments, commitHistorySnapshot, triggerSplitFlash, pushToast]);

  const deleteClip = useCallback(
    (clipId) => {
      const deletedIdx = clips.findIndex((c) => c.id === clipId);
      if (deletedIdx < 0) return;
      const targetName = clips[deletedIdx].name;

      pausePlayback();
      commitHistorySnapshot();

      const next = clips.filter((c) => c.id !== clipId);
      const nextMap = computeTimelineMap(next);
      const keptPlayhead = next.length === 0 ? 0 : Math.min(playheadRef.current, nextMap.totalDuration);
      const nextHit = findSegmentAtTime(nextMap.segments, keptPlayhead);
      const fallbackSelected =
        nextHit?.segment.clip.id ||
        next[Math.min(deletedIdx, next.length - 1)]?.id ||
        null;

      setClips(next);
      setSelectedClipIds((ids) => ids.filter((id) => id !== clipId));
      playheadRef.current = keptPlayhead;
      setPlayhead(keptPlayhead);
      if (selectedClipId === clipId) setSelectedClipId(fallbackSelected);

      if (activeClipUrlRef.current && !next.some((c) => c.objectUrl === activeClipUrlRef.current)) {
        activeClipUrlRef.current = "";
        pendingSeekRef.current = null;
        if (previewVideoRef.current) {
          previewVideoRef.current.pause();
          previewVideoRef.current.removeAttribute("src");
          previewVideoRef.current.load();
        }
      }
      pushToast(`Removed ${targetName}`, "info", () => handleUndo());
    },
    [clips, selectedClipId, pausePlayback, commitHistorySnapshot, pushToast, handleUndo]
  );

  const handleRippleDeleteSelected = useCallback(() => {
    const idsToDelete =
      selectedClipIds.length > 0
        ? selectedClipIds
        : selectedClip
        ? [selectedClip.id]
        : [];
    if (idsToDelete.length === 0) return;

    pausePlayback();
    commitHistorySnapshot();

    const firstIdx = clips.findIndex((c) => idsToDelete.includes(c.id));
    const next = clips.filter((c) => !idsToDelete.includes(c.id));
    const nextMap = computeTimelineMap(next);
    const keptPlayhead =
      firstIdx >= 0 && firstIdx < nextMap.segments.length
        ? nextMap.segments[firstIdx].startAt
        : Math.min(playheadRef.current, nextMap.totalDuration);

    setClips(next);
    setSelectedClipIds([]);
    setSelectedClipId(next[Math.min(firstIdx, next.length - 1)]?.id || null);
    playheadRef.current = keptPlayhead;
    setPlayhead(keptPlayhead);
    pushToast(
      `Ripple-deleted ${idsToDelete.length} clip${idsToDelete.length > 1 ? "s" : ""}`,
      "info",
      () => handleUndo()
    );
  }, [clips, selectedClip, selectedClipIds, pausePlayback, commitHistorySnapshot, pushToast, handleUndo]);

  const deleteOverlay = useCallback(
    (overlayId) => {
      const idx = overlays.findIndex((o) => o.id === overlayId);
      if (idx < 0) return;
      commitHistorySnapshot();
      const next = overlays.filter((item) => item.id !== overlayId);
      setOverlays(next);
      if (selectedOverlayId === overlayId) {
        setSelectedOverlayId(next[Math.min(idx, next.length - 1)]?.id || null);
      }
    },
    [overlays, selectedOverlayId, commitHistorySnapshot]
  );

  const deleteSticker = useCallback(
    (stickerId) => {
      const idx = stickers.findIndex((s) => s.id === stickerId);
      if (idx < 0) return;
      commitHistorySnapshot();
      const next = stickers.filter((s) => s.id !== stickerId);
      setStickers(next);
      if (selectedStickerId === stickerId) {
        setSelectedStickerId(next[Math.min(idx, next.length - 1)]?.id || null);
      }
    },
    [stickers, selectedStickerId, commitHistorySnapshot]
  );

  const handleDeleteSelected = useCallback(() => {
    if (inspectorTab === "text" && selectedOverlay) {
      deleteOverlay(selectedOverlay.id);
      return;
    }
    if (inspectorTab === "sticker" && selectedSticker) {
      deleteSticker(selectedSticker.id);
      return;
    }
    if (selectedClipIds.length > 1) {
      handleRippleDeleteSelected();
      return;
    }
    if (selectedClip) deleteClip(selectedClip.id);
  }, [
    inspectorTab,
    selectedOverlay,
    selectedSticker,
    selectedClip,
    selectedClipIds.length,
    deleteOverlay,
    deleteSticker,
    handleRippleDeleteSelected,
    deleteClip,
  ]);

  function handleAddOverlayAt(atSec = playheadRef.current, template = null) {
    commitHistorySnapshot();
    const start = Number(Math.max(0, atSec).toFixed(2));
    const end = Number(Math.min(Math.max(3, totalDuration || 10), start + 3).toFixed(2));
    const newOv = {
      id: `txt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: template?.text || "Your hook text here",
      startSec: start,
      endSec: Math.max(start + 0.5, end),
      xPct: 50,
      yPct: template?.yPct ?? 48,
      fontSize: template?.fontSize ?? 42,
      font: template?.font || "Inter",
      animation: template?.animation || "pop",
      style: template?.style || "pill",
      textColor: template?.textColor || "#09090b",
      bgColor: template?.bgColor || "#ffffff",
      opacity: 1,
      shadow: false,
      audioReactive: false,
      motionTrack: [],
    };
    setOverlays((prev) => [...prev, newOv]);
    setSelectedOverlayId(newOv.id);
    setInspectorTab("text");
  }

  function handleAddStickerAt(atSec = playheadRef.current, presetItem = null) {
    commitHistorySnapshot();
    const stPreset = presetItem || { id: "sparkle", label: "Sparkle", glyph: "✨", caption: "" };
    const start = Number(Math.max(0, atSec).toFixed(2));
    const end = Number(Math.min(Math.max(3, totalDuration || 10), start + 2.5).toFixed(2));
    const item = {
      id: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      presetId: stPreset.id,
      label: stPreset.label,
      glyph: stPreset.glyph,
      caption: stPreset.caption,
      startSec: start,
      endSec: Math.max(start + 0.4, end),
      xPct: 72,
      yPct: 26,
      scale: 1,
      rotation: 0,
      opacity: 1,
      audioReactive: false,
      motionTrack: [],
    };
    setStickers((prev) => [...prev, item]);
    setSelectedStickerId(item.id);
    if (prefs.proMode) setInspectorTab("sticker");
  }

  function handleAddKeyframe(clip, localFrac) {
    if (!clip) return;
    commitHistorySnapshot();
    const clampedFrac = Number(Math.max(0, Math.min(1, localFrac)).toFixed(3));
    const entry = {
      id: `kf-${Date.now()}`,
      tFrac: clampedFrac,
      easing: "easeInOut",
      zoom: clip.zoom ?? 1,
      offsetX: clip.offsetX ?? 0,
      offsetY: clip.offsetY ?? 0,
      rotation: clip.rotation ?? 0,
      opacity: clip.opacity ?? 1,
      brightness: clip.brightness ?? 100,
      contrast: clip.contrast ?? 100,
      saturate: clip.saturate ?? 100,
    };
    const filtered = (clip.keyframes || []).filter((k) => Math.abs(k.tFrac - clampedFrac) > 0.02);
    updateClipById(clip.id, {
      keyframes: [...filtered, entry].sort((a, b) => a.tFrac - b.tFrac),
    });
    pushToast(`Keyframe added at ${Math.round(clampedFrac * 100)}%`, "success");
  }

  function handlePaintSpeedZone(clipId, zone) {
    if (transactionBaseRef.current) transactionDirtyRef.current = true;
    setClips((prev) =>
      prev.map((c) => {
        if (c.id !== clipId) return c;
        const others = (c.speedZones || []).filter((z) => z.id !== zone.id);
        return { ...c, speedZones: [...others, zone] };
      })
    );
  }

  function handleCycleTransition(clipId) {
    commitHistorySnapshot();
    setClips((prev) =>
      prev.map((c) => {
        if (c.id !== clipId) return c;
        const cur = c.transitionIn?.type || "none";
        const idx = TRANSITION_TYPES.findIndex((t) => t.id === cur);
        const nextType = TRANSITION_TYPES[(idx + 1) % TRANSITION_TYPES.length];
        return {
          ...c,
          transitionIn: {
            type: nextType.id,
            duration: c.transitionIn?.duration ?? 0.45,
          },
        };
      })
    );
  }

  /* ---------------- AI, Vision Worker & Original Feature Handlers ---------------- */

  async function handleRemoveSilences() {
    if (clips.length === 0) return;
    commitHistorySnapshot();
    let totalRemoved = 0;
    const rebuilt = [];
    for (const c of clips) {
      if (c.silences?.length > 0) {
        totalRemoved += c.silences.length;
        rebuilt.push(...sliceRangesOutOfClip(c, c.silences));
      } else {
        rebuilt.push(c);
      }
    }
    if (totalRemoved === 0 || rebuilt.length === 0) {
      pushToast("No silent pauses >0.45s found in clips.", "info");
      return;
    }
    setClips(rebuilt);
    setSelectedClipId(rebuilt[0].id);
    playheadRef.current = 0;
    setPlayhead(0);
    pushToast(`Cut ${totalRemoved} silent pause${totalRemoved > 1 ? "s" : ""}`, "success");
  }

  async function handleDetectScenes() {
    if (!selectedClip) return;
    setAiBusy("Scanning frames for scene cuts...");
    try {
      const metrics = await analyzeClipVisionInWorker(selectedClip, 26);
      const cuts = metrics.sceneCuts || [];
      updateClipById(selectedClip.id, {
        motionScores: metrics.motionScores || [],
        reframeTrack: metrics.reframeTrack || [],
        faceBlurTrack: metrics.faceTrack || [],
      });

      const seg = timeline.segments.find((s) => s.clip.id === selectedClip.id);
      const newMarkers = cuts.map((t, i) => ({
        id: `scene-${Date.now()}-${i}`,
        timeSec: Number(
          ((seg?.startAt || 0) + (t - (selectedClip.trimStart || 0)) / (selectedClip.speed || 1)).toFixed(2)
        ),
        label: `Scene Cut #${i + 1}`,
        kind: "scene",
      }));

      if (newMarkers.length > 0) {
        commitHistorySnapshot();
        setMarkers((prev) => [...prev, ...newMarkers]);
        pushToast(`Marked ${newMarkers.length} detected scene cut${newMarkers.length > 1 ? "s" : ""}`, "success");
      } else {
        pushToast("Updated energy/motion map; no hard scene cuts found.", "info");
      }
    } catch (err) {
      pushToast(err.message || "Scene scan failed.", "error");
    } finally {
      setAiBusy("");
    }
  }

  async function handleAutoReframe(targetAspect = "9:16") {
    if (clips.length === 0) return;
    setAiBusy("Tracking main subject for reframing...");
    try {
      commitHistorySnapshot();
      const updated = [];
      for (const c of clips) {
        const metrics = await analyzeClipVisionInWorker(c, 18);
        updated.push({
          ...c,
          fitMode: "crop",
          autoReframeTrack: metrics.reframeTrack || [],
          motionScores: metrics.motionScores || [],
        });
      }
      setClips(updated);
      setAspectId(targetAspect);
      pushToast(`Auto-reframed ${updated.length} clip(s) to ${targetAspect}`, "success");
    } catch (err) {
      pushToast(err.message || "Auto reframe failed.", "error");
    } finally {
      setAiBusy("");
    }
  }

  async function handleScanFaceBlur(clip) {
    if (!clip) return;
    setAiBusy("Detecting face regions in Worker...");
    try {
      const metrics = await analyzeClipVisionInWorker(clip, 22);
      const track = metrics.faceTrack || [];
      commitHistorySnapshot();
      updateClipById(clip.id, { faceBlurTrack: track, faceBlurEnabled: track.length > 0 });
      pushToast(
        track.length > 0
          ? `Face blur enabled (${track.length} tracked frames)`
          : "No clear face region detected automatically",
        track.length > 0 ? "success" : "info"
      );
    } catch (err) {
      pushToast(err.message || "Face scan failed.", "error");
    } finally {
      setAiBusy("");
    }
  }

  function handleBeatSyncCuts() {
    if (!musicTrack?.beats?.length || clips.length === 0) {
      pushToast("Add a music track with detectable beats first.", "info");
      return;
    }
    commitHistorySnapshot();
    const beatList = musicTrack.beats;
    let beatIdx = 0;
    const synced = clips.map((c) => {
      if (c.isStillFrame) return c;
      const start = c.trimStart ?? 0;
      const naturalDur = Math.max(0.8, (c.trimEnd ?? c.duration) - start);
      const targetDur = Math.max(
        0.75,
        Math.min(naturalDur, (beatList[beatIdx + 2] ?? beatList[beatList.length - 1] ?? 3) - (beatList[beatIdx] ?? 0))
      );
      beatIdx = Math.min(beatList.length - 1, beatIdx + 2);
      return {
        ...c,
        trimEnd: Number(Math.min(c.duration, start + targetDur * (c.speed || 1)).toFixed(2)),
        transitionIn: { type: "zoom-in", duration: 0.25 },
      };
    });
    setClips(synced);
    pushToast("Aligned clip lengths & whip transitions to beats!", "success");
  }

  function handleBoostSlowZones() {
    if (clips.length === 0) return;
    const buckets = computeTimelineEnergyBuckets(timeline, 32);
    const lowBuckets = buckets.filter((b) => b.score < 0.28);
    if (lowBuckets.length === 0) {
      pushToast("No slow low-energy zones detected.", "info");
      return;
    }
    commitHistorySnapshot();
    const updated = clips.map((c) => ({
      ...c,
      speedZones: [
        ...(c.speedZones || []),
        { id: `eb-${Date.now()}`, startFrac: 0.2, endFrac: 0.5, speed: 1.4 },
      ],
    }));
    setClips(updated);
    pushToast("Boosted slow sections to 1.4× pace!", "success");
  }

  async function runWhisperAcrossTimeline() {
    if (clips.length === 0) return { words: [], segments: [] };
    const allWords = [];
    const allSegments = [];

    for (const seg of timeline.segments) {
      const c = seg.clip;
      if (c.isStillFrame || !c.file) continue;
      try {
        const res = await transcribeClipWithWhisper(c);
        const speed = Math.max(0.25, c.speed || 1);
        for (const w of res.words || []) {
          const wStart = Number((seg.startAt + (w.start ?? w.startSec ?? 0) / speed).toFixed(2));
          const wEnd = Number((seg.startAt + (w.end ?? w.endSec ?? (w.start ?? 0) + 0.25) / speed).toFixed(2));
          allWords.push({
            ...w,
            id: `${c.id}-${w.id || allWords.length}`,
            start: wStart,
            end: Math.max(wStart + 0.08, wEnd),
            startSec: wStart,
            endSec: Math.max(wStart + 0.08, wEnd),
            deleted: false,
          });
        }
        for (const s of res.segments || []) {
          const sStart = Number((seg.startAt + (s.start ?? s.startSec ?? 0) / speed).toFixed(2));
          const sEnd = Number((seg.startAt + (s.end ?? s.endSec ?? (s.start ?? 0) + 1.5) / speed).toFixed(2));
          allSegments.push({
            startSec: sStart,
            endSec: Math.max(sStart + 0.2, sEnd),
            text: s.text,
          });
        }
      } catch {
        // Continue remaining clips cleanly if one clip has no audio track.
      }
    }
    return { words: allWords, segments: allSegments };
  }

  async function handleTranscribeForTextEdit() {
    if (clips.length === 0) return;
    setAiBusy("Transcribing audio via Groq Whisper...");
    try {
      const { words } = await runWhisperAcrossTimeline();
      if (words.length === 0) {
        pushToast("No spoken audio transcribed from clips. Try pasting a script.", "info");
        return;
      }
      setTranscriptWords(words);
      pushToast(`Transcribed ${words.length} timed words cleanly!`, "success");
    } catch (err) {
      pushToast(err.message || "Transcription failed.", "error");
    } finally {
      setAiBusy("");
    }
  }

  async function handleGenerateAutoCaptions() {
    if (clips.length === 0) return;
    setAiBusy("Transcribing speech & building word captions...");
    try {
      const whisper = await runWhisperAcrossTimeline();
      if (whisper.words.length > 0) {
        commitHistorySnapshot();
        setTranscriptWords(whisper.words);
        setAutoCaptions((prev) => ({
          ...prev,
          enabled: true,
        }));
        setInspectorTab("text");
        setStudioMode("captions");
        pushToast(
          `Generated ${whisper.words.length} word-synced captions! Switch presets or click any word to edit.`,
          "success"
        );
        return;
      }

      // Fallback when video has no speech audio detected
      let generatedSegments = whisper.segments || [];
      if (generatedSegments.length === 0) {
        const slots = [];
        for (const seg of timeline.segments) {
          const c = seg.clip;
          const speechList =
            c.speechSlots?.length > 0
              ? c.speechSlots
              : [{ startSec: c.trimStart ?? 0, endSec: c.trimEnd ?? c.duration }];
          for (const s of speechList) {
            if (slots.length >= 25) break;
            const absStart =
              seg.startAt + Math.max(0, s.startSec - (c.trimStart ?? 0)) / Math.max(0.25, c.speed || 1);
            const absEnd =
              seg.startAt + Math.max(0, s.endSec - (c.trimStart ?? 0)) / Math.max(0.25, c.speed || 1);
            if (absEnd - absStart >= 0.4) {
              slots.push({
                startSec: Number(absStart.toFixed(2)),
                endSec: Number(Math.min(absEnd, absStart + 3.2).toFixed(2)),
              });
            }
          }
        }

        try {
          const res = await fetch("/api/editor-ai", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "generate-captions",
              slots,
              topic: projectName !== "Untitled Edit" ? projectName : clips[0]?.name || "Creator clip",
            }),
          });
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.segments) && data.segments.length > 0) {
              generatedSegments = data.segments;
            }
          }
        } catch {
          // Fallback below
        }

        if (generatedSegments.length === 0) {
          generatedSegments = slots.map((sl, i) => ({
            startSec: sl.startSec,
            endSec: sl.endSec,
            text: i === 0 ? "WATCH THIS" : `Point #${i + 1}`,
          }));
        }
      }

      commitHistorySnapshot();
      const interpolatedWords = [];
      for (const seg of generatedSegments) {
        const tokens = String(seg.text || "").trim().split(/\s+/).filter(Boolean);
        if (tokens.length === 0) continue;
        const step = Math.max(0.15, (seg.endSec - seg.startSec) / tokens.length);
        tokens.forEach((tok, idx) => {
          const s = Number((seg.startSec + idx * step).toFixed(2));
          const e = Number(Math.max(s + 0.1, seg.startSec + (idx + 1) * step).toFixed(2));
          interpolatedWords.push({
            id: `fb-${Date.now()}-${interpolatedWords.length}`,
            word: tok,
            start: s,
            end: e,
            startSec: s,
            endSec: e,
            deleted: false,
          });
        });
      }
      setTranscriptWords(interpolatedWords);
      setAutoCaptions((prev) => ({ ...prev, enabled: true }));
      setInspectorTab("text");
      setStudioMode("captions");
      pushToast(`Generated ${interpolatedWords.length} animated caption words`, "success");
    } finally {
      setAiBusy("");
    }
  }

  function handleUpdateAutoCaptions(patch, continuous = false) {
    if (continuous) {
      if (transactionBaseRef.current) transactionDirtyRef.current = true;
    } else {
      commitHistorySnapshot();
    }
    setAutoCaptions((prev) => ({ ...prev, ...patch }));
  }

  function handleUpdateTranscriptWord(wordId, nextWordText) {
    const clean = String(nextWordText || "").trim();
    if (!clean) return;
    commitHistorySnapshot();
    setTranscriptWords((prev) =>
      prev.map((w) => (w.id === wordId ? { ...w, word: clean } : w))
    );
  }

  async function handleTranslateCaptions(targetLanguage) {
    if (overlays.length === 0) return;
    setAiBusy(`Translating captions to ${targetLanguage}...`);
    try {
      const res = await fetch("/api/editor-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "translate-captions",
          targetLanguage,
          captions: overlays.map((o) => ({ id: o.id, text: o.text })),
        }),
      });
      if (!res.ok) throw new Error("Translation API unavailable.");
      const data = await res.json();
      if (!Array.isArray(data.captions)) throw new Error("Invalid translation payload.");
      const map = new Map(data.captions.map((c) => [c.id, c.text]));
      commitHistorySnapshot();
      setOverlays((prev) => prev.map((o) => (map.has(o.id) ? { ...o, text: map.get(o.id) } : o)));
      pushToast(`Translated captions to ${targetLanguage}`, "success");
    } catch (err) {
      pushToast(err.message || "Translation unavailable offline.", "error");
    } finally {
      setAiBusy("");
    }
  }

  function handleApplyVibe(vibe) {
    if (clips.length === 0) return;
    commitHistorySnapshot();
    setClips((prev) =>
      prev.map((c, idx) => ({
        ...c,
        filterPreset: vibe.filterPreset,
        brightness: 100,
        contrast: 100,
        saturate: 100,
        speed: c.isStillFrame ? 1 : vibe.speed || 1,
        effects: vibe.effects.map((e) => ({ ...e })),
        transitionIn: idx > 0 ? { type: vibe.transitionType || "none", duration: 0.4 } : c.transitionIn,
      }))
    );
    if (overlays.length > 0) {
      setOverlays((prev) =>
        prev.map((o) => ({
          ...o,
          style: vibe.textStyle,
          font: vibe.textFont,
          animation: vibe.textAnim,
        }))
      );
    }
    pushToast(`Applied "${vibe.label}" vibe! Suggested music: ${vibe.musicMood}`, "success");
  }

  function handleMakeItShort(targetSec = 30) {
    if (clips.length === 0) return;
    const buckets = computeTimelineEnergyBuckets(timeline, Math.max(12, Math.round(totalDuration)));
    const sorted = [...buckets].sort((a, b) => b.score - a.score);
    const chosen = sorted.slice(0, Math.max(2, Math.round(targetSec / 5))).sort((a, b) => a.t - b.t);

    const shortClips = [];
    let accum = 0;
    for (const spot of chosen) {
      if (accum >= targetSec) break;
      const hit = findSegmentAtTime(timeline.segments, spot.t);
      if (!hit || hit.segment.clip.isStillFrame) continue;
      const c = hit.segment.clip;
      const sliceDur = Math.min(5, targetSec - accum, c.duration - 0.5);
      if (sliceDur < 1) continue;
      const s = Math.max(0, Math.min(c.duration - sliceDur, hit.sourceTime - 1));
      shortClips.push({
        ...c,
        id: `short-${Date.now()}-${shortClips.length}`,
        trimStart: Number(s.toFixed(2)),
        trimEnd: Number((s + sliceDur).toFixed(2)),
        fitMode: "crop",
        transitionIn: shortClips.length > 0 ? { type: "zoom-in", duration: 0.28 } : c.transitionIn,
      });
      accum += sliceDur;
    }

    if (shortClips.length === 0) {
      pushToast("Clip is already concise enough!", "info");
      return;
    }

    // Save current timeline into Main branch if not already branched & fork Highlight Short branch
    const shortBranch = {
      id: `short-${Date.now()}`,
      name: `${targetSec}s Viral Short`,
      aspectId: "9:16",
      clips: shortClips,
      overlays: [...overlays],
      stickers: [...stickers],
      markers: [...markers],
      musicTrack,
      clipCount: shortClips.length,
      overlayCount: overlays.length,
      duration: computeTimelineMap(shortClips).totalDuration,
    };

    setBranches((prev) => {
      const hasMain = prev.some((b) => b.id === "main");
      const base = hasMain
        ? prev.map((b) =>
            b.id === activeBranchId
              ? {
                  ...b,
                  clips,
                  overlays,
                  stickers,
                  markers,
                  musicTrack,
                  aspectId,
                  clipCount: clips.length,
                  overlayCount: overlays.length,
                  duration: totalDuration,
                }
              : b
          )
        : [
            {
              id: "main",
              name: "Main Edit",
              aspectId,
              clips,
              overlays,
              stickers,
              markers,
              musicTrack,
              clipCount: clips.length,
              overlayCount: overlays.length,
              duration: totalDuration,
            },
            ...prev,
          ];
      return [...base, shortBranch];
    });

    setActiveBranchId(shortBranch.id);
    setClips(shortClips);
    setAspectId("9:16");
    setSelectedClipId(shortClips[0].id);
    playheadRef.current = 0;
    setPlayhead(0);
    pushToast(`Created "${targetSec}s Viral Short" branch in 9:16! Switch back anytime in Branches.`, "success");
  }

  // Branches management
  function ensureMainInBranches(list) {
    if (list.some((b) => b.id === "main")) return list;
    return [
      {
        id: "main",
        name: "Main Edit",
        aspectId,
        clips,
        overlays,
        stickers,
        markers,
        musicTrack,
        clipCount: clips.length,
        overlayCount: overlays.length,
        duration: totalDuration,
      },
      ...list,
    ];
  }

  function handleForkBranch(name) {
    const newBranch = {
      id: `br-${Date.now()}`,
      name,
      aspectId,
      clips: clips.map((c) => ({ ...c })),
      overlays: overlays.map((o) => ({ ...o })),
      stickers: stickers.map((s) => ({ ...s })),
      markers: markers.map((m) => ({ ...m })),
      musicTrack,
      clipCount: clips.length,
      overlayCount: overlays.length,
      duration: totalDuration,
    };
    setBranches((prev) => [...ensureMainInBranches(prev), newBranch]);
    setActiveBranchId(newBranch.id);
    pushToast(`Forked branch "${name}"`, "success");
  }

  function handleSwitchBranch(branchId) {
    const updatedList = ensureMainInBranches(branches).map((b) =>
      b.id === activeBranchId
        ? {
            ...b,
            aspectId,
            clips,
            overlays,
            stickers,
            markers,
            musicTrack,
            clipCount: clips.length,
            overlayCount: overlays.length,
            duration: totalDuration,
          }
        : b
    );
    const target = updatedList.find((b) => b.id === branchId);
    if (!target) return;
    setBranches(updatedList);
    setActiveBranchId(target.id);
    pausePlayback();
    setAspectId(target.aspectId);
    setClips(target.clips);
    setOverlays(target.overlays);
    setStickers(target.stickers);
    setMarkers(target.markers);
    setMusicTrack(target.musicTrack);
    setSelectedClipId(target.clips[0]?.id || null);
    playheadRef.current = 0;
    setPlayhead(0);
    setShowBranchesModal(false);
    pushToast(`Switched to "${target.name}"`, "info");
  }

  function handleMergeBranch(branchId) {
    const src = branches.find((b) => b.id === branchId);
    if (!src) return;
    const mergedClips =
      branchId === activeBranchId ? clips : src.clips;
    setBranches((prev) =>
      prev.map((b) =>
        b.id === "main"
          ? {
              ...b,
              clips: mergedClips,
              aspectId: branchId === activeBranchId ? aspectId : src.aspectId,
              overlays: branchId === activeBranchId ? overlays : src.overlays,
              clipCount: mergedClips.length,
              duration: computeTimelineMap(mergedClips).totalDuration,
            }
          : b
      )
    );
    setActiveBranchId("main");
    setShowBranchesModal(false);
    pushToast(`Merged "${src.name}" into Main Edit`, "success");
  }

  // Edit by Text helpers
  function handleAlignPastedScript(scriptText) {
    const words = scriptText.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0 || totalDuration <= 0) return;
    const durPerWord = totalDuration / words.length;
    setTranscriptWords(
      words.map((word, idx) => ({
        id: `w-${Date.now()}-${idx}`,
        word,
        startSec: Number((idx * durPerWord).toFixed(2)),
        endSec: Number(((idx + 1) * durPerWord).toFixed(2)),
        deleted: false,
      }))
    );
  }

  function handleStartLiveDictation() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      pushToast("Browser SpeechRecognition unavailable here — paste script to align instead.", "info");
      return;
    }
    if (speechTranscribing) {
      speechRecRef.current?.stop();
      setSpeechTranscribing(false);
      return;
    }
    try {
      const rec = new SR();
      rec.continuous = true;
      rec.interimResults = false;
      rec.onresult = (event) => {
        const latest = event.results[event.results.length - 1]?.[0]?.transcript || "";
        const chunkWords = latest.trim().split(/\s+/).filter(Boolean);
        const nowT = playheadRef.current;
        setTranscriptWords((prev) => [
          ...prev,
          ...chunkWords.map((w, i) => ({
            id: `sr-${Date.now()}-${i}`,
            word: w,
            startSec: Number((Math.max(0, nowT - chunkWords.length * 0.35 + i * 0.35)).toFixed(2)),
            endSec: Number((nowT + (i + 1) * 0.35).toFixed(2)),
            deleted: false,
          })),
        ]);
      };
      rec.onend = () => setSpeechTranscribing(false);
      rec.start();
      speechRecRef.current = rec;
      setSpeechTranscribing(true);
      if (!playing) togglePlayPause();
    } catch {
      pushToast("Could not start SpeechRecognition.", "error");
    }
  }

  function handleApplyTextCuts() {
    const toRemove = transcriptWords.filter((w) => w.deleted);
    if (toRemove.length === 0 || clips.length === 0) return;
    commitHistorySnapshot();

    const perClipRemovals = new Map();
    for (const w of toRemove) {
      const hit = findSegmentAtTime(timeline.segments, (w.startSec + w.endSec) / 2);
      if (!hit) continue;
      const cid = hit.segment.clip.id;
      const arr = perClipRemovals.get(cid) || [];
      arr.push({
        startSec: Math.max(0, hit.sourceTime - (w.endSec - w.startSec) / 2),
        endSec: hit.sourceTime + (w.endSec - w.startSec) / 2,
      });
      perClipRemovals.set(cid, arr);
    }

    const nextClips = [];
    for (const c of clips) {
      const ranges = perClipRemovals.get(c.id);
      if (ranges?.length) nextClips.push(...sliceRangesOutOfClip(c, ranges));
      else nextClips.push(c);
    }
    setClips(nextClips);
    setTranscriptWords((prev) => prev.filter((w) => !w.deleted));
    setShowEditByText(false);
    pushToast(`Cut ${toRemove.length} transcript words from video!`, "success");
  }

  // Semantic Search
  async function handleSemanticSearch(query) {
    if (!query.trim()) {
      setSemanticMatches(null);
      return;
    }
    setAiBusy("Searching media semantically...");
    try {
      const res = await fetch("/api/editor-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "semantic-search",
          query,
          clips: mediaBin.map((c) => ({
            id: c.id,
            name: c.name,
            duration: c.duration,
            tags: c.semanticTags || [],
          })),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.matches)) {
          setSemanticMatches(data.matches);
          return;
        }
      }
      setSemanticMatches(null);
    } catch {
      setSemanticMatches(null);
    } finally {
      setAiBusy("");
    }
  }

  // AI Command Bar Execution
  async function handleRunAiCommand(promptText) {
    const lower = promptText.toLowerCase();
    setAiBusy("Executing command...");

    const applyAction = async (act) => {
      switch (act.type) {
        case "remove_silences":
          await handleRemoveSilences();
          break;
        case "set_aspect":
          commitHistorySnapshot();
          setAspectId(act.aspectId || "9:16");
          break;
        case "apply_vibe": {
          const v =
            VIBE_PRESETS.find((x) => x.id === act.vibeId) || VIBE_PRESETS[0];
          handleApplyVibe(v);
          break;
        }
        case "scene_cut":
          await handleDetectScenes();
          break;
        case "beat_sync":
          handleBeatSyncCuts();
          break;
        case "auto_reframe":
          await handleAutoReframe(act.aspectId || "9:16");
          break;
        case "make_short":
          handleMakeItShort(act.targetSec || 30);
          break;
        case "split_playhead":
          handleSplitAtPlayhead();
          break;
        case "freeze_frame":
          await handleFreezeFrame();
          break;
        case "auto_duck":
          setAutoDucking(true);
          if (selectedClip) updateClipById(selectedClip.id, { loudnessNorm: true });
          break;
        case "set_speed":
          if (selectedClip) updateSelectedClip({ speed: act.speed || 1.25 });
          break;
        case "undo":
          handleUndo();
          break;
        default:
          break;
      }
    };

    try {
      // Try Groq endpoint first; fall back to crisp instant local rule parser
      let actions = [];
      let summary = "";
      try {
        const res = await fetch("/api/editor-ai", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "command",
            prompt: promptText,
            context: { aspectId, clipCount: clips.length, totalDuration },
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.actions)) {
            actions = data.actions;
            summary = data.summary || "";
          }
        }
      } catch {
        // Fallback locally
      }

      if (actions.length === 0) {
        if (lower.includes("silence") || lower.includes("dead air")) actions.push({ type: "remove_silences" });
        else if (lower.includes("cinematic")) actions.push({ type: "apply_vibe", vibeId: "cinematic" });
        else if (lower.includes("lofi")) actions.push({ type: "apply_vibe", vibeId: "lofi" });
        else if (lower.includes("vertical") || lower.includes("9:16") || lower.includes("reframe")) actions.push({ type: "auto_reframe", aspectId: "9:16" });
        else if (lower.includes("16:9") || lower.includes("youtube")) actions.push({ type: "set_aspect", aspectId: "16:9" });
        else if (lower.includes("scene")) actions.push({ type: "scene_cut" });
        else if (lower.includes("beat")) actions.push({ type: "beat_sync" });
        else if (lower.includes("short") || lower.includes("highlight")) actions.push({ type: "make_short", targetSec: 30 });
        else if (lower.includes("freeze")) actions.push({ type: "freeze_frame" });
        else if (lower.includes("duck") || lower.includes("loudness")) actions.push({ type: "auto_duck" });
        else if (lower.includes("split") || lower.includes("cut")) actions.push({ type: "split_playhead" });
        else if (lower.includes("undo")) actions.push({ type: "undo" });
      }

      for (const act of actions) await applyAction(act);
      setShowCommandBar(false);
      pushToast(summary || `Ran "${promptText}"`, actions.length ? "success" : "info");
    } finally {
      setAiBusy("");
    }
  }

  // Voiceover Recording
  async function handleStartVoiceover() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      pushToast("Microphone recording unsupported in this browser.", "error");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks = [];
      rec.ondataavailable = (e) => {
        if (e.data?.size > 0) chunks.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        clearInterval(voiceTimerRef.current);
        setRecordingVoiceover(false);
        const blob = new Blob(chunks, { type: chunks[0]?.type || "audio/webm" });
        const file = new File([blob], `voiceover-${Date.now()}.webm`, { type: blob.type });
        await handleAddMusic(file);
      };
      mediaRecRef.current = rec;
      rec.start(200);
      setVoiceoverSec(0);
      setRecordingVoiceover(true);
      voiceTimerRef.current = setInterval(() => setVoiceoverSec((s) => s + 1), 1000);
    } catch {
      pushToast("Microphone access was blocked or unavailable.", "error");
    }
  }

  function handleStopVoiceover() {
    try {
      if (mediaRecRef.current?.state !== "inactive") mediaRecRef.current?.stop();
    } catch {
      setRecordingVoiceover(false);
    }
  }

  // Canvas Click Handler (Eyedropper OR Motion Tracker object click)
  async function handleCanvasClick(e) {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const xFrac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const yFrac = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));

    if (eyedropperActive && selectedClip) {
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      const px = ctx.getImageData(
        Math.round(xFrac * (canvas.width - 1)),
        Math.round(yFrac * (canvas.height - 1)),
        1,
        1
      ).data;
      const hex = `#${[px[0], px[1], px[2]].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
      updateSelectedClip({
        chromaKey: { ...(selectedClip.chromaKey || {}), enabled: true, color: hex },
      });
      setEyedropperActive(false);
      pushToast(`Keyed color ${hex}`, "success");
      return;
    }

    if (motionPickTarget && selectedClip) {
      setAiBusy("Tracking selected point across frames...");
      try {
        const track = await trackPointInClip(selectedClip, xFrac, yFrac, 24);
        const seg = timeline.segments.find((s) => s.clip.id === selectedClip.id);
        const timelineTrack = track.map((pt) => ({
          t: Number(((seg?.startAt || 0) + (pt.t - (selectedClip.trimStart || 0)) / (selectedClip.speed || 1)).toFixed(2)),
          xPct: pt.xPct,
          yPct: pt.yPct,
        }));
        commitHistorySnapshot();
        if (motionPickTarget.type === "text") {
          setOverlays((prev) =>
            prev.map((o) =>
              o.id === motionPickTarget.id ? { ...o, motionTrack: timelineTrack } : o
            )
          );
        } else {
          setStickers((prev) =>
            prev.map((s) =>
              s.id === motionPickTarget.id ? { ...s, motionTrack: timelineTrack } : s
            )
          );
        }
        setMotionPickTarget(null);
        pushToast(`Pinned object motion track (${timelineTrack.length} points)`, "success");
      } catch (err) {
        pushToast(err.message || "Motion tracking failed.", "error");
      } finally {
        setAiBusy("");
      }
    }
  }

  // Resizable 4-panel drag dividers
  function startPanelResize(which, e) {
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = { ...layout };

    const onMove = (ev) => {
      if (which === "left") {
        setLayout((prev) => {
          const next = { ...prev, leftWidth: Math.max(220, Math.min(380, orig.leftWidth + (ev.clientX - startX))) };
          saveEditorLayout(next);
          return next;
        });
      } else if (which === "right") {
        setLayout((prev) => {
          const next = { ...prev, rightWidth: Math.max(260, Math.min(420, orig.rightWidth - (ev.clientX - startX))) };
          saveEditorLayout(next);
          return next;
        });
      } else {
        setLayout((prev) => {
          const next = { ...prev, timelineHeight: Math.max(190, Math.min(390, orig.timelineHeight - (ev.clientY - startY))) };
          saveEditorLayout(next);
          return next;
        });
      }
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  // Sync prune cleanup after history changes
  useEffect(() => {
    pruneUnusedMediaUrls(
      latestSnapshotRef.current,
      pastRef.current,
      futureRef.current,
      mediaBin,
      branches
    );
  }, [historyCounts, mediaBin, branches, pruneUnusedMediaUrls]);

  // Global keyboard shortcuts
  actionsRef.current = {
    togglePlayPause,
    pausePlayback,
    shuttleReverse,
    shuttleForward,
    seekToTime,
    handleSplitAtPlayhead,
    handleDeleteSelected,
    handleUndo,
    handleRedo,
    liveCutActive,
    showShortcutsModal,
    showCommandBar,
    addMarker: () => {
      commitHistorySnapshot();
      setMarkers((prev) => [
        ...prev,
        { id: `mk-${Date.now()}`, timeSec: Number(playheadRef.current.toFixed(2)), label: `Marker`, kind: "note" },
      ]);
      pushToast(`Added marker at ${formatDuration(playheadRef.current)}`, "info");
    },
    toggleLiveCut: () => setLiveCutActive((v) => !v),
  };

  useEffect(() => {
    if (!isVisible) return undefined;
    const onKeyDown = (e) => {
      const a = actionsRef.current;

      if (e.key === "Escape") {
        setShowShortcutsModal(false);
        setShowCommandBar(false);
        setShowBranchesModal(false);
        setShowEditByText(false);
        setContextMenu(null);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowCommandBar((v) => !v);
        return;
      }

      if (isTextEntryTarget(e.target)) return;

      const isMod = e.ctrlKey || e.metaKey;
      if (isMod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) a.handleRedo();
        else a.handleUndo();
        return;
      }
      if (isMod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        a.handleRedo();
        return;
      }
      if (e.key === "?" || (e.shiftKey && e.key === "/")) {
        e.preventDefault();
        setShowShortcutsModal((v) => !v);
        return;
      }
      if (a.showShortcutsModal || a.showCommandBar || isMod || e.altKey) return;

      const isRangeInput = e.target?.tagName === "INPUT" && e.target.type === "range";

      switch (e.key) {
        case " ":
        case "Spacebar":
          e.preventDefault();
          if (a.liveCutActive && playingRef.current) a.handleSplitAtPlayhead();
          else a.togglePlayPause();
          break;
        case "c":
        case "C":
          e.preventDefault();
          a.toggleLiveCut();
          break;
        case "m":
        case "M":
          e.preventDefault();
          a.addMarker();
          break;
        case "j":
        case "J":
          e.preventDefault();
          a.shuttleReverse();
          break;
        case "k":
        case "K":
          e.preventDefault();
          a.pausePlayback();
          break;
        case "l":
        case "L":
          e.preventDefault();
          a.shuttleForward();
          break;
        case "ArrowLeft":
          if (isRangeInput) return;
          e.preventDefault();
          a.seekToTime(playheadRef.current - (e.shiftKey ? 1 : FRAME_STEP_SEC));
          break;
        case "ArrowRight":
          if (isRangeInput) return;
          e.preventDefault();
          a.seekToTime(playheadRef.current + (e.shiftKey ? 1 : FRAME_STEP_SEC));
          break;
        case "Home":
          e.preventDefault();
          a.seekToTime(0);
          break;
        case "End":
          e.preventDefault();
          a.seekToTime(totalDurationRef.current);
          break;
        case "s":
        case "S":
          e.preventDefault();
          a.handleSplitAtPlayhead();
          break;
        case "Delete":
        case "Backspace":
          e.preventDefault();
          a.handleDeleteSelected();
          break;
        default:
          break;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isVisible]);

  // Single or Multi-Export Handler
  async function handleExport(batchMulti = false) {
    if (exportResolution === "4k" && maxExportResolution !== "4k") {
      window.dispatchEvent(
        new CustomEvent("pp:open-pricing", {
          detail: {
            reason:
              "4K export requires Pro. Free exports are clean at 1080p with zero watermarks.",
          },
        })
      );
      setExportResolution("1080p");
      return;
    }
    pausePlayback();
    setShowExportPanel(false);
    setExporting(true);
    setExportProgress(0);
    setExportStageLabel(batchMulti ? "Rendering YouTube 16:9..." : `Exporting ${exportFormat.toUpperCase()}...`);
    if (exported?.url) URL.revokeObjectURL(exported.url);
    for (const m of multiExports) if (m?.url) URL.revokeObjectURL(m.url);
    setExported(null);
    setMultiExports([]);
    multiExportsRef.current = [];

    const controller = new AbortController();
    abortExportRef.current = controller;

    try {
      if (batchMulti) {
        const targets = [
          { aspectId: "16:9", label: "YouTube (16:9)" },
          { aspectId: "9:16", label: "TikTok / Reels (9:16)" },
          { aspectId: "4:5", label: "Instagram Feed (4:5)" },
        ];
        const doneList = [];
        for (let i = 0; i < targets.length; i++) {
          const t = targets[i];
          setExportStageLabel(`Batch ${i + 1}/3: ${t.label}`);
          const res = await exportEditedProject({
            clips,
            overlays,
            stickers,
            transcriptWords,
            autoCaptions,
            aspectId: t.aspectId,
            resolution: exportResolution,
            fps: exportFps,
            format: exportFormat,
            musicTrack,
            autoDucking,
            onProgress: (p) => setExportProgress(Math.round(((i + p / 100) / targets.length) * 100)),
            abortSignal: controller.signal,
          });
          doneList.push({ ...res, aspectLabel: t.label });
        }
        multiExportsRef.current = doneList;
        setMultiExports(doneList);
        setExported(doneList[1] || doneList[0]);
        playEditorSound("exportDone", prefs.uiSounds);
        pushToast("Multi-Export complete (YouTube, TikTok/Reels & Instagram)!", "success");
      } else {
        const result = await exportEditedProject({
          clips,
          overlays,
          stickers,
          transcriptWords,
          autoCaptions,
          aspectId,
          resolution: exportResolution,
          fps: exportFps,
          format: exportFormat,
          musicTrack,
          autoDucking,
          onProgress: setExportProgress,
          abortSignal: controller.signal,
        });
        setExported(result);
        playEditorSound("exportDone", prefs.uiSounds);
        pushToast(`Exported ${result.filename} (${result.sizeFormatted})`, "success");
      }
    } catch (err) {
      if (err.message !== "Export cancelled.") {
        pushToast(err.message || "Export failed.", "error");
      }
    } finally {
      setExporting(false);
      setExportStageLabel("");
      abortExportRef.current = null;
    }
  }

  // SVG progress ring geometry
  const ringCircumference = 2 * Math.PI * 16;
  const ringOffset = ringCircumference * (1 - exportProgress / 100);

  function formatTimecode(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = Math.floor(s % 60);
    const frames = Math.floor((s - Math.floor(s)) * 30);
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}:${String(frames).padStart(2, "0")}`;
  }

  function handleSelectStudioMode(modeId) {
    setStudioMode(modeId);
    if (modeId === "clips") {
      setLeftTabTarget("media");
      setMobilePanel("assets");
      setShowExportPanel(false);
    } else if (modeId === "edit") {
      setInspectorTab("clip");
      setMobilePanel("preview");
      setShowExportPanel(false);
    } else if (modeId === "viral") {
      setLeftTabTarget("ai");
      setMobilePanel("assets");
      setShowExportPanel(false);
    } else if (modeId === "captions") {
      setInspectorTab("text");
      setMobilePanel("inspector");
      setShowExportPanel(false);
    } else if (modeId === "export") {
      setShowExportPanel((prev) => !prev);
    }
  }

  return (
    <MotionConfig reducedMotion="user">
    <section
      className="pp-editor-app-shell pp-studio-hardware"
      aria-label="Creator Studio Video Editor"
      onDragEnter={(e) => {
        if (e.dataTransfer?.types?.includes("Files")) {
          dragDropDepthRef.current++;
          setGlobalFileDragOver(true);
        }
      }}
      onDragLeave={() => {
        dragDropDepthRef.current = Math.max(0, dragDropDepthRef.current - 1);
        if (dragDropDepthRef.current === 0) setGlobalFileDragOver(false);
      }}
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        dragDropDepthRef.current = 0;
        setGlobalFileDragOver(false);
        if (e.dataTransfer?.files?.length) {
          e.preventDefault();
          handleAddFiles(e.dataTransfer.files);
        }
      }}
      onClick={() => {
        if (contextMenu) setContextMenu(null);
      }}
    >
      {/* Hidden files + media decoders */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="video/mp4,video/quicktime,video/webm,video/*"
        className="pp-sr-only"
        onChange={(e) => {
          handleAddFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={musicInputRef}
        type="file"
        accept="audio/*"
        className="pp-sr-only"
        onChange={(e) => {
          handleAddMusic(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <video
        ref={previewVideoRef}
        playsInline
        className="pp-sr-only"
        onLoadedData={handlePreviewLoadedData}
        onSeeked={handlePreviewSeeked}
        onError={handlePreviewError}
      />
      <audio
        ref={previewAudioRef}
        src={musicTrack?.objectUrl || undefined}
        loop
        className="pp-sr-only"
      />

      {/* Top App Bar */}
      <header className="pp-editor-topbar pp-glass">
        <div className="pp-topbar-left">
          <input
            type="text"
            className="pp-project-name-input"
            aria-label="Project name"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
          />
          <span className="pp-autosave-badge" title="IndexedDB automatic crash recovery save">
            {autosaveStatus}
          </span>
        </div>

        <div className="pp-topbar-center">
          <div className="pp-pill-group" role="group" aria-label="Aspect ratio">
            {CANVAS_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`pp-view-pill${aspectId === p.id ? " is-active" : ""}`}
                onClick={() => {
                  if (aspectId !== p.id) {
                    commitHistorySnapshot();
                    setAspectId(p.id);
                  }
                }}
                title={p.label}
              >
                {p.short}
              </button>
            ))}
          </div>

          <div className="pp-studio-mode-switcher" role="tablist" aria-label="Editor workflow modes">
            {[
              { id: "clips", label: "Clips", icon: Film },
              { id: "edit", label: "Edit", icon: Scissors },
              { id: "viral", label: "Viral Cuts", icon: Sparkles },
              { id: "captions", label: "Captions", icon: Captions },
              { id: "export", label: "Export", icon: Download },
            ].map((m) => {
              const Icon = m.icon;
              const isActive = studioMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`pp-studio-mode-tab${isActive ? " is-active" : ""}`}
                  onClick={() => handleSelectStudioMode(m.id)}
                >
                  {isActive && (
                    <motion.span
                      layoutId="pp-studio-mode-pill"
                      className="pp-studio-mode-pill"
                      transition={{ type: "spring", stiffness: 460, damping: 36 }}
                    />
                  )}
                  <span className="pp-studio-mode-tab-inner">
                    <Icon size={12} strokeWidth={1.5} />
                    <span>{m.label}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className={`pp-btn-ghost pp-btn-xs${prefs.proMode ? " is-active" : ""}`}
            onClick={() => updatePrefs({ proMode: !prefs.proMode })}
            title="Switch between Simple Tools and Advanced Controls (Keyframes, LUTs, FX, EQ)"
          >
            <SlidersHorizontal size={12} strokeWidth={1.5} />
            <span>{prefs.proMode ? "Advanced" : "Simple"}</span>
          </button>

          <button
            type="button"
            className="pp-btn-ghost pp-btn-xs"
            onClick={() => setShowCommandBar(true)}
            title="Open English AI Command Bar (Ctrl+K)"
          >
            <Command size={12} />
            <span>Command Bar</span>
          </button>

          <button
            type="button"
            className="pp-btn-ghost pp-btn-xs"
            onClick={() => setShowBranchesModal(true)}
            title="Fork, compare, or merge alternate timeline versions"
          >
            <GitBranch size={12} />
            <span>
              {branches.find((b) => b.id === activeBranchId)?.name || "Main"}
            </span>
          </button>
        </div>

        <div className="pp-topbar-right">
          <button
            type="button"
            className={`pp-btn-ghost pp-btn-xs${liveCutActive ? " is-live-cut" : ""}`}
            onClick={() => setLiveCutActive((v) => !v)}
            title="Live Cut Mode (C): play and tap Space to slice live on beat"
          >
            <Zap size={12} />
            <span>Live Cut</span>
          </button>

          <button
            type="button"
            className="pp-icon-btn"
            onClick={handleUndo}
            disabled={historyCounts.past === 0 || exporting}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            className="pp-icon-btn"
            onClick={handleRedo}
            disabled={historyCounts.future === 0 || exporting}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
          >
            <Redo2 size={14} />
          </button>
          <button
            type="button"
            className="pp-icon-btn"
            onClick={() => updatePrefs({ uiSounds: !prefs.uiSounds })}
            title={prefs.uiSounds ? "Mute UI sounds" : "Enable subtle UI sounds"}
            aria-label="Toggle UI sound effects"
          >
            {prefs.uiSounds ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>
          <button
            type="button"
            className="pp-icon-btn"
            onClick={() => setTourStep(0)}
            title="Start 4-step interactive tour"
            aria-label="Replay editor tour"
          >
            <HelpCircle size={14} />
          </button>
          <button
            type="button"
            className="pp-icon-btn"
            onClick={() => setShowShortcutsModal(true)}
            title="Keyboard shortcuts (?)"
            aria-label="Keyboard shortcuts"
          >
            <Keyboard size={14} />
          </button>

          <div className="pp-export-trigger-wrap">
            {exporting ? (
              <button
                type="button"
                className="pp-btn-ghost pp-btn-sm pp-export-progress-btn"
                onClick={() => abortExportRef.current?.abort()}
                title={exportStageLabel || "Click to cancel export"}
              >
                <svg className="pp-progress-ring" viewBox="0 0 40 40" width="22" height="22">
                  <circle className="pp-ring-bg" cx="20" cy="20" r="16" />
                  <circle
                    className="pp-ring-fill"
                    cx="20"
                    cy="20"
                    r="16"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                  />
                </svg>
                <span>{exportProgress}% · Cancel</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="pp-btn-primary pp-btn-sm"
                  onClick={() => setShowExportPanel((v) => !v)}
                  disabled={clips.length === 0}
                >
                  <Download size={13} />
                  <span>Export</span>
                </button>

                {showExportPanel && (
                  <div className="pp-export-popover pp-glass">
                    <div className="pp-export-pop-row">
                      <span className="pp-label">Format</span>
                      <div className="pp-pill-group">
                        {["mp4", "webm", "gif"].map((fmt) => (
                          <button
                            key={fmt}
                            type="button"
                            className={`pp-view-pill${exportFormat === fmt ? " is-active" : ""}`}
                            onClick={() => setExportFormat(fmt)}
                          >
                            {fmt.toUpperCase()}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="pp-export-pop-row">
                      <span className="pp-label">Quality</span>
                      <select
                        className="pp-input pp-input-xs"
                        value={exportResolution}
                        onChange={(e) => {
                          const nextRes = e.target.value;
                          if (nextRes === "4k" && maxExportResolution !== "4k") {
                            window.dispatchEvent(
                              new CustomEvent("pp:open-pricing", {
                                detail: {
                                  reason:
                                    "4K export requires Pro. Free exports include clean 1080p with zero watermarks.",
                                },
                              })
                            );
                            return;
                          }
                          setExportResolution(nextRes);
                        }}
                      >
                        {EXPORT_RESOLUTIONS.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.id === "4k" && maxExportResolution !== "4k"
                              ? `${r.label} (Pro)`
                              : r.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {exportFormat !== "gif" && (
                      <div className="pp-export-pop-row">
                        <span className="pp-label">Frame Rate</span>
                        <div className="pp-pill-group">
                          {[30, 60].map((fr) => (
                            <button
                              key={fr}
                              type="button"
                              className={`pp-view-pill${exportFps === fr ? " is-active" : ""}`}
                              onClick={() => setExportFps(fr)}
                            >
                              {fr} fps
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="pp-export-pop-actions">
                      <button
                        type="button"
                        className="pp-btn-primary pp-btn-sm pp-btn-full"
                        onClick={() => handleExport(false)}
                      >
                        <Download size={13} />
                        <span>Render {exportFormat.toUpperCase()} ({aspectId})</span>
                      </button>
                      <button
                        type="button"
                        className="pp-btn-ghost pp-btn-xs pp-btn-full"
                        onClick={() => handleExport(true)}
                      >
                        <Sparkles size={12} />
                        <span>Multi-Export (YT + TikTok + IG)</span>
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </header>

      {/* Crash Recovery Banner */}
      {recoverableDraft && clips.length === 0 && (
        <div className="pp-recovery-bar pp-glass" role="status">
          <div>
            <strong>Recover previous unsaved session?</strong>{" "}
            <span>
              &ldquo;{recoverableDraft.projectName}&rdquo; · {recoverableDraft.clips.length} clips
            </span>
          </div>
          <div className="pp-editor-clip-btns">
            <button
              type="button"
              className="pp-btn-primary pp-btn-xs"
              onClick={() => {
                setProjectName(recoverableDraft.projectName || "Recovered Edit");
                setAspectId(recoverableDraft.aspectId || "9:16");
                setMediaBin(recoverableDraft.mediaBin || []);
                setClips(recoverableDraft.clips || []);
                setOverlays(recoverableDraft.overlays || []);
                setStickers(recoverableDraft.stickers || []);
                setMarkers(recoverableDraft.markers || []);
                setTranscriptWords(recoverableDraft.transcriptWords || []);
                if (recoverableDraft.autoCaptions) {
                  setAutoCaptions(recoverableDraft.autoCaptions);
                }
                setMusicTrack(recoverableDraft.musicTrack || null);
                setBranches(recoverableDraft.branches || []);
                setActiveBranchId(recoverableDraft.activeBranchId || "main");
                setSelectedClipId(recoverableDraft.selectedClipId || recoverableDraft.clips[0]?.id || null);
                setRecoverableDraft(null);
                pushToast("Restored autosaved session", "success");
              }}
            >
              Restore Session
            </button>
            <button
              type="button"
              className="pp-btn-ghost pp-btn-xs"
              onClick={() => {
                setRecoverableDraft(null);
                clearEditorDraft();
              }}
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {/* Mobile Phone Panel Switcher (<= 920px) */}
      <div className="pp-mobile-editor-tabs" role="tablist" aria-label="Mobile video editor panels">
        <button
          type="button"
          role="tab"
          aria-selected={mobilePanel === "preview"}
          className={`pp-view-pill${mobilePanel === "preview" ? " is-active" : ""}`}
          onClick={() => setMobilePanel("preview")}
        >
          Preview
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePanel === "assets"}
          className={`pp-view-pill${mobilePanel === "assets" ? " is-active" : ""}`}
          onClick={() => setMobilePanel("assets")}
        >
          Media &amp; Games
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePanel === "inspector"}
          className={`pp-view-pill${mobilePanel === "inspector" ? " is-active" : ""}`}
          onClick={() => setMobilePanel("inspector")}
        >
          Edit Tools
        </button>
      </div>

      {/* 4-Panel Resizable Studio Grid */}
      <div
        className={`pp-pro-workspace-grid is-mob-${mobilePanel}`}
        style={{
          gridTemplateColumns: `${layout.leftWidth}px 6px minmax(0, 1fr) 6px ${layout.rightWidth}px`,
        }}
      >
        {/* LEFT PANEL: Media Bin, AI Magic, Vibes */}
        <aside className="pp-card pp-glass pp-pro-panel pp-pro-left">
          <EditorLeftPanel
            mediaBin={mediaBin}
            loadingFiles={loadingFiles}
            aiBusy={aiBusy}
            proMode={prefs.proMode}
            hasMusic={Boolean(musicTrack)}
            playing={playing}
            musicName={musicTrack?.name || ""}
            externalTab={leftTabTarget}
            onUploadClick={() => fileInputRef.current?.click()}
            onAppendFromBin={handleAppendFromBin}
            onSemanticAiSearch={handleSemanticSearch}
            semanticMatches={semanticMatches}
            onApplyVibe={handleApplyVibe}
            onRemoveSilences={handleRemoveSilences}
            onDetectScenes={handleDetectScenes}
            onAutoReframe={handleAutoReframe}
            onBeatSyncCuts={handleBeatSyncCuts}
            onGenerateAutoCaptions={handleGenerateAutoCaptions}
            onOpenEditByText={() => setShowEditByText(true)}
            onMakeItShort={handleMakeItShort}
            onBoostSlowZones={handleBoostSlowZones}
            onOpenMusicWindow={() => {
              setInspectorTab("audio");
              setMobilePanel("inspector");
              pushToast("Opened Music & Audio Mixer", "info");
            }}
            onLoadMusicFile={(wavFile) => handleAddMusic(wavFile)}
            onRequestUploadMusic={() => musicInputRef.current?.click()}
            onStampSfxAtPlayhead={async (pad) => {
              const stampAt = Number(playheadRef.current || 0);
              const mixedFile = await stampSfxOntoTimelineFile(
                musicTrack?.file || null,
                pad.id,
                stampAt,
                Math.max(totalDuration, stampAt + 2)
              );
              await handleAddMusic(mixedFile);
              setMarkers((prev) => [
                ...prev,
                {
                  id: `sfx-${Date.now()}`,
                  timeSec: Number(stampAt.toFixed(2)),
                  label: `SFX: ${pad.label}`,
                  color: pad.led || "#f59e0b",
                },
              ]);
              pushToast(`Stamped ${pad.label} at ${formatDuration(stampAt)}`, "success");
            }}
            onJogStepFrames={(frames) => {
              seekToTime(playheadRef.current + frames * FRAME_STEP_SEC);
            }}
            onRollVibeRoulette={() => {
              const vb = VIBE_PRESETS[Math.floor(Math.random() * VIBE_PRESETS.length)];
              const ramps = ["hero", "flash_in", "pulse"];
              const chosenRamp = ramps[Math.floor(Math.random() * ramps.length)];
              handleApplyVibe(vb);
              if (selectedClip) {
                updateClipById(selectedClip.id, { speedRamp: chosenRamp });
              }
              return `${vb.label.toUpperCase()} × ${chosenRamp.toUpperCase()}`;
            }}
          />
        </aside>

        <div
          className="pp-resizer-v"
          role="separator"
          aria-orientation="vertical"
          onPointerDown={(e) => startPanelResize("left", e)}
          title="Drag to resize left panel"
        />

        {/* CENTER PANEL: Live Preview Canvas + Transport */}
        <div
          ref={(node) => {
            previewStageWrapRef.current = node;
            stageGlassRef.current = node;
          }}
          {...stageGlassProps}
          className="pp-card pp-glass pp-pro-panel pp-pro-center"
        >
          {clips.length === 0 ? (
            <div
              className="pp-empty-stage"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleAddFiles(e.dataTransfer?.files);
              }}
            >
              <div className="pp-drop-pulse-ring">
                <Film size={28} />
              </div>
              <h2>Drop clips to launch your edit</h2>
              <p>
                Import videos, cut by transcript, paint speed ramps, track motion, apply LUTs &amp;
                export in 4K MP4 or GIF.
              </p>
              <button
                type="button"
                className="pp-btn-primary"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} />
                <span>Choose Video Clips</span>
              </button>
            </div>
          ) : (
            <>
              <div className="pp-editor-stage-bar">
                <div className="pp-editor-clip-btns">
                  {aspectId === "9:16" && (
                    <button
                      type="button"
                      className={`pp-btn-ghost pp-btn-xs${showSafeZones ? " is-active" : ""}`}
                      onClick={() => setShowSafeZones((s) => !s)}
                      title="Toggle Shorts/Reels UI Safe Zones"
                    >
                      <Eye size={12} />
                      <span>Safe Zones</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className={`pp-btn-ghost pp-btn-xs${prefs.onionSkin ? " is-active" : ""}`}
                    onClick={() => updatePrefs({ onionSkin: !prefs.onionSkin })}
                    title="Onion-Skin Match Cut: overlay transparent ghost of previous clip's final frame"
                  >
                    <Layers size={12} />
                    <span>Onion Skin</span>
                  </button>
                  {timeBrushActive && (
                    <div className="pp-pill-group" role="group" aria-label="Time Brush speed">
                      {[0.4, 0.7, 1.5, 2.5].map((sp) => (
                        <button
                          key={sp}
                          type="button"
                          className={`pp-view-pill${timeBrushSpeed === sp ? " is-active" : ""}`}
                          onClick={() => setTimeBrushSpeed(sp)}
                        >
                          Brush {sp}×
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pp-editor-clip-btns">
                  <span className="pp-studio-timecode" title="Live Timecode">
                    {formatTimecode(playhead)}
                  </span>
                  {(eyedropperActive || motionPickTarget) && (
                    <span className="pp-pick-mode-badge">
                      {eyedropperActive
                        ? "Click background color in video"
                        : "Click object in video to track"}
                    </span>
                  )}
                  <button
                    type="button"
                    className="pp-icon-btn"
                    onClick={() => previewStageWrapRef.current?.requestFullscreen?.().catch(() => {})}
                    title="Fullscreen preview"
                    aria-label="Fullscreen preview"
                  >
                    <Maximize2 size={13} strokeWidth={1.5} />
                  </button>
                </div>
              </div>

              <div className="pp-editor-canvas-frame">
                <canvas
                  ref={previewCanvasRef}
                  width={preset.width}
                  height={preset.height}
                  className={`pp-editor-canvas${
                    eyedropperActive || motionPickTarget ? " is-crosshair" : ""
                  }`}
                  onClick={handleCanvasClick}
                />
                {splitFlash && <div className="pp-split-flash" aria-hidden="true" />}
                {liveCutActive && (
                  <button
                    type="button"
                    className="pp-live-cut-badge"
                    onClick={handleSplitAtPlayhead}
                  >
                    <Zap size={12} strokeWidth={1.5} />
                    <span>LIVE CUT · Tap Space or Click to Slice</span>
                  </button>
                )}
              </div>

              <div className="pp-editor-transport">
                <button
                  type="button"
                  className="pp-btn-primary pp-btn-sm"
                  onClick={togglePlayPause}
                  title="Play / Pause (Space)"
                >
                  {playing ? <Pause size={13} /> : <Play size={13} />}
                </button>

                {playing && shuttleRate !== 1 && shuttleRate !== 0 && (
                  <span
                    className={`pp-shuttle-pill${shuttleRate < 0 ? " is-reverse" : ""}`}
                    title="J reverse · K pause · L forward"
                  >
                    {shuttleRate > 0 ? `${shuttleRate}×` : `${shuttleRate}× REV`}
                  </span>
                )}

                <button
                  type="button"
                  className={`pp-icon-btn${prefs.loopPlayback ? " is-active" : ""}`}
                  onClick={() => updatePrefs({ loopPlayback: !prefs.loopPlayback })}
                  title="Loop playback"
                  aria-label="Toggle loop playback"
                >
                  <Repeat size={13} />
                </button>

                <button
                  type="button"
                  className="pp-icon-btn"
                  onClick={() => seekToTime(playheadRef.current - FRAME_STEP_SEC)}
                  title="Previous frame (←)"
                  aria-label="Step backward 1 frame"
                >
                  <ChevronLeft size={13} />
                </button>
                <button
                  type="button"
                  className="pp-icon-btn"
                  onClick={() => seekToTime(playheadRef.current + FRAME_STEP_SEC)}
                  title="Next frame (→)"
                  aria-label="Step forward 1 frame"
                >
                  <ChevronRight size={13} />
                </button>
                <button
                  type="button"
                  className="pp-icon-btn"
                  onClick={() => seekToTime(0)}
                  title="Jump to start (Home)"
                  aria-label="Jump to start"
                >
                  <RotateCcw size={13} />
                </button>
                <button
                  type="button"
                  className="pp-icon-btn"
                  onClick={handleSplitAtPlayhead}
                  title="Split clip at playhead (S)"
                  aria-label="Split clip at playhead"
                >
                  <Scissors size={13} />
                </button>

                <input
                  ref={transportScrubberRef}
                  type="range"
                  className="pp-editor-scrubber"
                  min={0}
                  max={Math.max(0.1, totalDuration)}
                  step={0.01}
                  defaultValue={Math.min(playhead, totalDuration)}
                  onChange={(e) => seekToTime(Number(e.target.value))}
                  aria-label="Timeline scrubber"
                />

                <span ref={transportClockRef} className="pp-clipper-clock">
                  {formatDuration(playhead)} / {formatDuration(totalDuration)}
                </span>
              </div>
            </>
          )}
        </div>

        <div
          className="pp-resizer-v"
          role="separator"
          aria-orientation="vertical"
          onPointerDown={(e) => startPanelResize("right", e)}
          title="Drag to resize properties panel"
        />

        {/* RIGHT PANEL: Context-Aware Properties Inspector */}
        <aside ref={panelGlassRef} {...panelGlassProps} className="pp-card pp-glass pp-pro-panel pp-pro-right">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${selectedClip?.id || "none"}-${inspectorTab}`}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
              className="pp-inspector-motion-wrap"
            >
          {selectedClip ? (
            <EditorInspector
              proMode={prefs.proMode}
              inspectorTab={inspectorTab}
              onChangeTab={setInspectorTab}
              selectedClip={selectedClip}
              clipsCount={clips.length}
              selectedOverlay={selectedOverlay}
              overlays={overlays}
              selectedSticker={selectedSticker}
              stickers={stickers}
              musicTrack={musicTrack}
              totalDuration={totalDuration}
              playhead={playhead}
              clipLocalProgress={clipLocalProgress}
              autoDucking={autoDucking}
              recordingVoiceover={recordingVoiceover}
              voiceoverSec={voiceoverSec}
              motionPickTarget={motionPickTarget}
              eyedropperActive={eyedropperActive}
              onToggleAutoDucking={setAutoDucking}
              onStartVoiceover={handleStartVoiceover}
              onStopVoiceover={handleStopVoiceover}
              onToggleMotionPick={(target) =>
                setMotionPickTarget((prev) =>
                  prev?.id === target.id && prev?.type === target.type ? null : target
                )
              }
              onToggleEyedropper={() => setEyedropperActive((v) => !v)}
              onUpdateClip={updateSelectedClip}
              onApplyLookAll={() => {
                commitHistorySnapshot();
                setClips((prev) =>
                  prev.map((c) => ({
                    ...c,
                    filterPreset: selectedClip.filterPreset,
                    brightness: selectedClip.brightness,
                    contrast: selectedClip.contrast,
                    saturate: selectedClip.saturate,
                    warmth: selectedClip.warmth,
                    hue: selectedClip.hue,
                  }))
                );
                pushToast("Applied color grade to all clips", "success");
              }}
              onSplitAtPlayhead={handleSplitAtPlayhead}
              onFreezeFrame={handleFreezeFrame}
              onDuplicateClip={(c) => {
                commitHistorySnapshot();
                const copy = { ...c, id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` };
                setClips((prev) => [...prev, copy]);
                setSelectedClipId(copy.id);
              }}
              onMoveClip={(clipId, dir) => {
                const idx = clips.findIndex((c) => c.id === clipId);
                if (idx >= 0) reorderClip(idx, idx + dir);
              }}
              onDeleteClip={deleteClip}
              onAddKeyframe={handleAddKeyframe}
              onDeleteKeyframe={(clipId, kfId) => {
                commitHistorySnapshot();
                updateClipById(clipId, {
                  keyframes: (selectedClip.keyframes || []).filter((k) => k.id !== kfId),
                });
              }}
              onAddOverlay={() => handleAddOverlayAt(playheadRef.current)}
              onApplyTextTemplate={(tpl) => handleAddOverlayAt(playheadRef.current, tpl)}
              onSelectOverlay={setSelectedOverlayId}
              onUpdateOverlay={(patch, cont) => {
                if (!selectedOverlay) return;
                if (cont) {
                  if (transactionBaseRef.current) transactionDirtyRef.current = true;
                } else {
                  commitHistorySnapshot();
                }
                setOverlays((prev) =>
                  prev.map((o) => (o.id === selectedOverlay.id ? { ...o, ...patch } : o))
                );
              }}
              onDeleteOverlay={deleteOverlay}
              onTranslateCaptions={handleTranslateCaptions}
              autoCaptions={autoCaptions}
              captionChunks={captionChunks}
              transcriptWords={transcriptWords}
              transcribingCaptions={Boolean(aiBusy)}
              onGenerateAutoCaptions={handleGenerateAutoCaptions}
              onUpdateAutoCaptions={handleUpdateAutoCaptions}
              onUpdateTranscriptWord={handleUpdateTranscriptWord}
              onAddSticker={(presetItem) => handleAddStickerAt(playheadRef.current, presetItem)}
              onSelectSticker={setSelectedStickerId}
              onUpdateSticker={(patch, cont) => {
                if (!selectedSticker) return;
                if (cont) {
                  if (transactionBaseRef.current) transactionDirtyRef.current = true;
                } else {
                  commitHistorySnapshot();
                }
                setStickers((prev) =>
                  prev.map((s) => (s.id === selectedSticker.id ? { ...s, ...patch } : s))
                );
              }}
              onDeleteSticker={deleteSticker}
              onRequestAddMusic={() => musicInputRef.current?.click()}
              onUpdateMusic={(patch, cont) => {
                if (cont) {
                  if (transactionBaseRef.current) transactionDirtyRef.current = true;
                } else {
                  commitHistorySnapshot();
                }
                setMusicTrack((prev) => (prev ? { ...prev, ...patch } : prev));
              }}
              onRemoveMusic={() => {
                commitHistorySnapshot();
                setMusicTrack(null);
              }}
              onScanFaceBlur={handleScanFaceBlur}
              onBeginTransaction={beginTransaction}
              onEndTransaction={endTransactionOnBlur}
              onSeekTo={seekToTime}
            />
          ) : inspectorTab === "audio" ? (
            <div className="pp-inspector-empty" style={{ alignItems: "stretch", textAlign: "left" }}>
              <span className="pp-label">Music &amp; Audio Mixer</span>
              <p className="pp-setting-sub" style={{ marginBottom: 10 }}>
                {musicTrack
                  ? `Active Disc / Track: ${musicTrack.name} (${formatDuration(musicTrack.duration)})`
                  : "Load a Beat CD from the pull-out CD tray on the left, or upload your own MP3/WAV track."}
              </p>
              {musicTrack && (
                <div className="pp-field" style={{ marginBottom: 10 }}>
                  <label className="pp-setting-sub">
                    Music Volume ({Math.round((musicTrack.volume ?? 0.35) * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={musicTrack.volume ?? 0.35}
                    onChange={(e) =>
                      setMusicTrack((prev) =>
                        prev ? { ...prev, volume: Number(e.target.value) } : prev
                      )
                    }
                  />
                </div>
              )}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="pp-btn-primary pp-btn-sm"
                  onClick={() => musicInputRef.current?.click()}
                >
                  <Upload size={12} />
                  <span>Upload MP3 / WAV</span>
                </button>
                {musicTrack && (
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-sm"
                    onClick={() => setMusicTrack(null)}
                  >
                    Remove Track
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="pp-inspector-empty">
              <p className="pp-setting-sub">
                Select a video clip on the timeline to unlock Trim, Transform, Keyframes, Color
                LUTs, Stackable Effects, and Audio EQ.
              </p>
            </div>
          )}
            </motion.div>
          </AnimatePresence>
        </aside>
      </div>

      {/* Horizontal Splitter */}
      <div
        className="pp-resizer-h"
        role="separator"
        aria-orientation="horizontal"
        onPointerDown={(e) => startPanelResize("timeline", e)}
        title="Drag to resize timeline height"
      />

      {/* BOTTOM DOCK: Multi-Track Magnetic Timeline */}
      <div
        className="pp-pro-timeline-wrap"
        style={{ minHeight: `${layout.timelineHeight}px` }}
        onPointerDownCapture={beginTransaction}
      >
        <EditorTimeline
          timeline={timeline}
          selectedClipId={selectedClip?.id || null}
          selectedClipIds={selectedClipIds}
          overlays={overlays}
          selectedOverlayId={selectedOverlay?.id || null}
          stickers={stickers}
          selectedStickerId={selectedSticker?.id || null}
          markers={markers}
          musicTrack={musicTrack}
          playhead={playhead}
          playheadElRef={timelinePlayheadElRef}
          zoomPxPerSecRef={timelineZoomPxRef}
          timeBrushActive={timeBrushActive}
          timeBrushSpeed={timeBrushSpeed}
          showEnergyHeatmap={showEnergyHeatmap}
          proMode={prefs.proMode}
          onToggleTimeBrush={() => setTimeBrushActive((v) => !v)}
          onToggleHeatmap={() => setShowEnergyHeatmap((v) => !v)}
          onScrub={seekToTime}
          onSelectClip={(id, shift) => {
            setSelectedClipId(id);
            if (shift) {
              setSelectedClipIds((prev) =>
                prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
              );
            } else {
              setSelectedClipIds([id]);
              setInspectorTab("clip");
            }
          }}
          onTrimClip={updateClipById}
          onReorderClip={reorderClip}
          onDropMediaFromBin={(binId) => {
            const found = mediaBin.find((m) => m.id === binId);
            if (found) handleAppendFromBin(found);
          }}
          onDropExternalFiles={handleAddFiles}
          onSelectOverlay={(id) => {
            setSelectedOverlayId(id);
            setInspectorTab("text");
          }}
          onUpdateOverlay={(id, patch) => {
            if (transactionBaseRef.current) transactionDirtyRef.current = true;
            setOverlays((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)));
          }}
          onAddOverlayAt={handleAddOverlayAt}
          onSelectSticker={(id) => {
            setSelectedStickerId(id);
            setInspectorTab("sticker");
          }}
          onUpdateSticker={(id, patch) => {
            if (transactionBaseRef.current) transactionDirtyRef.current = true;
            setStickers((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
          }}
          onAddStickerAt={handleAddStickerAt}
          onUpdateMusicTrack={(patch) => {
            if (transactionBaseRef.current) transactionDirtyRef.current = true;
            setMusicTrack((prev) => (prev ? { ...prev, ...patch } : prev));
          }}
          onRequestAddMusic={() => {
            setInspectorTab("audio");
            musicInputRef.current?.click();
          }}
          onAddMarkerAt={(t) => {
            commitHistorySnapshot();
            setMarkers((prev) => [
              ...prev,
              { id: `mk-${Date.now()}`, timeSec: Number(t.toFixed(2)), label: "Marker", kind: "note" },
            ]);
          }}
          onDeleteMarker={(id) => {
            commitHistorySnapshot();
            setMarkers((prev) => prev.filter((m) => m.id !== id));
          }}
          onPaintSpeedZone={handlePaintSpeedZone}
          onCycleTransition={handleCycleTransition}
          onOpenClipContextMenu={(e, clip) => {
            setSelectedClipId(clip.id);
            setContextMenu({ x: e.clientX, y: e.clientY, clip });
          }}
          onRippleDeleteSelected={handleRippleDeleteSelected}
          onSplitAtPlayhead={handleSplitAtPlayhead}
          onSnapFeedback={() => playEditorSound("snap", prefs.uiSounds)}
        />
      </div>

      {/* Export Result Banner & Multi-Export Downloads */}
      {exported && (
        <div className="pp-card pp-glass pp-exported-card pp-export-celebrate">
          <div className="pp-card-header">
            <Film size={15} className="pp-card-icon" />
            <h2 className="pp-card-title">
              Export Complete! ({exported.durationFormatted} · {exported.sizeFormatted})
            </h2>
          </div>

          <video className="pp-exported-video" src={exported.url} controls playsInline />

          <div className="pp-exported-actions">
            <a className="pp-btn-primary pp-btn-sm" href={exported.url} download={exported.filename}>
              <Download size={13} />
              <span>Download {exported.format?.toUpperCase()}</span>
            </a>
            {multiExports.map((m) => (
              <a
                key={m.filename}
                className="pp-btn-ghost pp-btn-sm"
                href={m.url}
                download={m.filename}
              >
                <Download size={12} />
                <span>{m.aspectLabel}</span>
              </a>
            ))}
            <button
              type="button"
              className="pp-btn-primary pp-btn-sm"
              onClick={() =>
                onPublishVideo?.({
                  file: exported.file,
                  title: projectName,
                  caption: overlays.map((o) => o.text).filter(Boolean).slice(0, 2).join(" "),
                })
              }
            >
              <Send size={13} />
              <span>1-Click Publish</span>
            </button>
            <button
              type="button"
              className="pp-btn-ghost pp-btn-sm"
              onClick={() => onSendToAnalyzer?.(exported.file, {})}
            >
              <Wand2 size={13} />
              <span>Check Idea</span>
            </button>
            <button
              type="button"
              className="pp-btn-ghost pp-btn-sm"
              onClick={() =>
                onSaveProject?.(
                  createProjectRecord({
                    title: projectName,
                    status: "ready",
                    clipMeta: {
                      name: exported.filename,
                      durationFormatted: exported.durationFormatted,
                      aspectLabel: aspectId,
                      thumbnailUrl: clips[0]?.thumbnailUrl || "",
                    },
                  })
                )
              }
            >
              <FolderPlus size={13} />
              <span>Save to Your Videos</span>
            </button>
          </div>
        </div>
      )}

      {/* Full-Screen Animated Drop Overlay */}
      {globalFileDragOver && (
        <div className="pp-fullscreen-drop-overlay" aria-hidden="true">
          <div className="pp-fullscreen-drop-box pp-glass">
            <Upload size={34} />
            <strong>Drop videos or audio tracks anywhere</strong>
            <span>Clips go directly into your Media Bin &amp; Timeline</span>
          </div>
        </div>
      )}

      {/* Toast Notification Stack with Undo */}
      {toasts.length > 0 && (
        <div className="pp-editor-toasts" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`pp-editor-toast pp-glass is-${t.kind}`}>
              <span>{t.message}</span>
              {t.undoAction && (
                <button
                  type="button"
                  className="pp-toast-undo-btn"
                  onClick={() => {
                    t.undoAction();
                    setToasts((prev) => prev.filter((item) => item.id !== t.id));
                  }}
                >
                  Undo
                </button>
              )}
              <button
                type="button"
                className="pp-icon-btn"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                aria-label="Dismiss notification"
              >
                <X size={11} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* First-Run Onboarding Tour */}
      {tourStep >= 0 && (
        <OnboardingTourCard
          step={tourStep}
          onNext={() => {
            if (tourStep >= 3) {
              setTourStep(-1);
              updatePrefs({ tourDone: true });
            } else {
              setTourStep((s) => s + 1);
            }
          }}
          onSkip={() => {
            setTourStep(-1);
            updatePrefs({ tourDone: true });
          }}
        />
      )}

      {/* Context Menu */}
      <ClipContextMenu
        menu={contextMenu}
        onClose={() => setContextMenu(null)}
        onSplit={handleSplitAtPlayhead}
        onFreeze={handleFreezeFrame}
        onDuplicate={() => {
          if (contextMenu?.clip) {
            commitHistorySnapshot();
            setClips((prev) => [
              ...prev,
              { ...contextMenu.clip, id: `clip-${Date.now()}` },
            ]);
          }
        }}
        onReverse={() => {
          if (contextMenu?.clip) {
            commitHistorySnapshot();
            updateClipById(contextMenu.clip.id, { reversed: !contextMenu.clip.reversed });
          }
        }}
        onRippleDelete={handleRippleDeleteSelected}
        onDelete={() => {
          if (contextMenu?.clip) deleteClip(contextMenu.clip.id);
        }}
      />

      {/* Modals */}
      <ShortcutsModal isOpen={showShortcutsModal} onClose={() => setShowShortcutsModal(false)} />
      <CommandBarModal
        isOpen={showCommandBar}
        busy={Boolean(aiBusy)}
        onClose={() => setShowCommandBar(false)}
        onRunCommand={handleRunAiCommand}
      />
      <BranchesModal
        isOpen={showBranchesModal}
        branches={ensureMainInBranches(branches)}
        activeBranchId={activeBranchId}
        onClose={() => setShowBranchesModal(false)}
        onForkBranch={handleForkBranch}
        onSwitchBranch={handleSwitchBranch}
        onMergeBranch={handleMergeBranch}
        onDeleteBranch={(id) => {
          setBranches((prev) => prev.filter((b) => b.id !== id));
          if (activeBranchId === id) setActiveBranchId("main");
        }}
      />
      <EditByTextModal
        isOpen={showEditByText}
        words={transcriptWords}
        speechTranscribing={speechTranscribing}
        whisperBusy={Boolean(aiBusy)}
        onClose={() => setShowEditByText(false)}
        onTranscribeWhisper={handleTranscribeForTextEdit}
        onStartLiveDictation={handleStartLiveDictation}
        onAlignPastedScript={handleAlignPastedScript}
        onToggleWordDeleted={(wid) =>
          setTranscriptWords((prev) =>
            prev.map((w) => (w.id === wid ? { ...w, deleted: !w.deleted } : w))
          )
        }
        onSelectFillers={() =>
          setTranscriptWords((prev) =>
            prev.map((w) =>
              /^(um+|uh+|er+|ah+|like|basically|literally|actually)$/i.test(
                w.word.replace(/[^a-zA-Z]/g, "")
              )
                ? { ...w, deleted: true }
                : w
            )
          )
        }
        onApplyTextCuts={handleApplyTextCuts}
        onSeekTo={seekToTime}
      />
      <WorkMiniGamesModal
        isOpen={editorGamesOpen}
        initialGame="whack"
        onTriggerSilenceTrim={handleRemoveSilences}
        onDropBeatCutNow={(grade) => {
          const t = Number((playheadRef.current || 0).toFixed(2));
          setMarkers((prev) => [
            ...prev,
            {
              id: `beat-${Date.now()}`,
              timeSec: t,
              label: `${grade} Beat`,
              color: "#10b981",
            },
          ]);
          handleSplitAtPlayhead();
        }}
        onClose={() => setEditorGamesOpen(false)}
      />
    </section>
    </MotionConfig>
  );
}
