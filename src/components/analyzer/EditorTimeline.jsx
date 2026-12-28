import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Captions,
  Diamond,
  Film,
  Flag,
  Flame,
  Gauge,
  Image as ImageIcon,
  Layers,
  Magnet,
  Music,
  Plus,
  Scissors,
  Sparkles,
  Sticker,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { SEAM_TRANSITIONS } from "./transitions.js";
import { computeTimelineEnergyBuckets } from "./videoEditorEngine.js";
import { formatDuration } from "./videoUtils.js";

const MIN_ZOOM = 24;
const MAX_ZOOM = 180;
const SNAP_PX = 8;

function pickTickConfig(pxPerSec) {
  if (pxPerSec >= 120) return { major: 1, minor: 0.25 };
  if (pxPerSec >= 64) return { major: 2, minor: 0.5 };
  if (pxPerSec >= 32) return { major: 5, minor: 1 };
  return { major: 10, minor: 2 };
}

function sliceClipWaveform(waveform, clip) {
  if (!Array.isArray(waveform) || waveform.length === 0 || !clip?.duration) return [];
  const startFrac = Math.max(0, Math.min(1, (clip.trimStart ?? 0) / clip.duration));
  const endFrac = Math.max(
    startFrac + 0.02,
    Math.min(1, (clip.trimEnd ?? clip.duration) / clip.duration)
  );
  const i0 = Math.floor(startFrac * waveform.length);
  const i1 = Math.max(i0 + 1, Math.ceil(endFrac * waveform.length));
  return waveform.slice(i0, i1);
}

const WaveformStrip = memo(function WaveformStrip({ bars }) {
  if (!Array.isArray(bars) || bars.length === 0) return null;
  const stride = bars.length > 48 ? Math.ceil(bars.length / 48) : 1;
  const sampled = [];
  for (let i = 0; i < bars.length; i += stride) {
    sampled.push(bars[i]);
  }
  return (
    <div className="pp-tl-waveform" aria-hidden="true">
      {sampled.map((val, idx) => (
        <span
          key={idx}
          className="pp-tl-wave-bar"
          style={{ height: `${Math.max(14, Math.round(val * 100))}%` }}
        />
      ))}
    </div>
  );
});

const VideoClipBlock = memo(function VideoClipBlock({
  seg,
  index,
  pxPerSec,
  isSelected,
  isMultiSelected,
  isDragging,
  trimEdge,
  timeBrushActive,
  onSelect,
  onContextMenu,
  onStartTrim,
  onStartReorder,
  onPaintSpeedZone,
  onSelectSeam,
  onClearTransition,
  onDeleteClip,
}) {
  const { clip, startAt, playDuration } = seg;
  const left = startAt * pxPerSec;
  const width = Math.max(28, playDuration * pxPerSec);
  const frames =
    clip.isStillFrame && clip.stillDataUrl
      ? [clip.stillDataUrl]
      : clip.filmstrip?.length > 0
      ? clip.filmstrip
      : clip.thumbnailUrl
      ? [clip.thumbnailUrl]
      : [];
  const waveBars = useMemo(() => sliceClipWaveform(clip.waveform, clip), [clip]);
  const kfCount = clip.keyframes?.length || 0;
  const hasTransition = clip.transitionIn?.type && clip.transitionIn.type !== "none";
  const trMeta = hasTransition
    ? SEAM_TRANSITIONS.find((t) => t.id === clip.transitionIn.type)
    : null;

  return (
    <div
      className={`pp-tl-clip pp-tl-clip-enter${isSelected ? " is-selected" : ""}${
        isMultiSelected ? " is-multi-selected" : ""
      }${isDragging ? " is-dragging" : ""}${timeBrushActive ? " is-brush-cursor" : ""}`}
      style={{ left: `${left}px`, width: `${width}px` }}
      onPointerDown={(e) => {
        if (e.target.dataset.handle || e.target.dataset.transition || e.target.dataset.del) return;
        if (timeBrushActive) {
          onPaintSpeedZone(e, seg);
          return;
        }
        onStartReorder(e, index, seg);
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (!timeBrushActive) {
          onSelect(clip.id, e.shiftKey);
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onContextMenu?.(e, clip);
      }}
      title={
        timeBrushActive
          ? "Drag across clip to paint a faster or slower zone"
          : `${clip.name} (${formatDuration(playDuration)}) — drag to reorder, Shift+click multi-select, right-click menu`
      }
    >
      <div className="pp-tl-filmstrip" aria-hidden="true">
        {frames.map((src, i) => (
          <img key={i} src={src} alt={`Timeline frame ${i + 1}`} draggable={false} />
        ))}
      </div>

      {/* Painted Speed Zones */}
      {Array.isArray(clip.speedZones) &&
        clip.speedZones.map((z) => (
          <div
            key={z.id}
            className="pp-tl-speed-zone"
            style={{
              left: `${z.startFrac * 100}%`,
              width: `${Math.max(4, (z.endFrac - z.startFrac) * 100)}%`,
            }}
            title={`Speed zone: ${z.speed}×`}
          >
            <span>{z.speed}×</span>
          </div>
        ))}

      <WaveformStrip bars={waveBars} />

      <div className="pp-tl-clip-label">
        <span className="pp-tl-clip-name">
          {index + 1}. {clip.mediaType === "image" ? "IMG · " : ""}
          {clip.isStillFrame ? "Freeze Frame" : clip.name}
        </span>
        <span className="pp-tl-clip-dur">
          {clip.reversed ? "REV · " : ""}
          {kfCount > 0 ? `◆${kfCount} · ` : ""}
          {formatDuration(playDuration)}
          {clip.speed !== 1 ? ` · ${clip.speed}×` : ""}
        </span>
      </div>

      <button
        type="button"
        data-del="1"
        className="pp-tl-corner-x"
        onClick={(e) => {
          e.stopPropagation();
          onDeleteClip?.(clip.id);
        }}
        title={`Remove ${clip.name}`}
        aria-label={`Remove ${clip.name}`}
      >
        <X size={10} strokeWidth={2.3} />
      </button>

      {index > 0 && (
        <div className={`pp-tl-seam-pill-wrap${hasTransition ? " is-active" : ""}`} data-transition="1">
          <button
            type="button"
            data-transition="1"
            className={`pp-tl-transition-pip${hasTransition ? " is-active" : ""}`}
            onClick={(e) => {
              e.stopPropagation();
              onSelectSeam?.(clip.id);
            }}
            title={
              hasTransition
                ? `Transition: ${trMeta?.label || clip.transitionIn.type} (${Number(clip.transitionIn?.durationSec ?? 0.45).toFixed(1)}s)`
                : "Add transition"
            }
            aria-label={hasTransition ? `Edit ${trMeta?.label} transition` : "Add transition"}
          >
            {hasTransition
              ? `${trMeta?.badge || "FX"} · ${Number(clip.transitionIn?.durationSec ?? 0.45).toFixed(1)}s`
              : "—"}
          </button>
          {hasTransition && (
            <button
              type="button"
              data-transition="1"
              className="pp-tl-seam-clear-x"
              onClick={(e) => {
                e.stopPropagation();
                onClearTransition?.(clip.id);
              }}
              title="Reset cut to Hard Cut"
              aria-label="Reset transition to Hard Cut"
            >
              <X size={8} strokeWidth={2.5} />
            </button>
          )}
        </div>
      )}

      {!clip.isStillFrame && (
        <>
          <div
            role="slider"
            aria-label={`Trim start of ${clip.name}`}
            aria-valuemin={0}
            aria-valuemax={clip.duration}
            aria-valuenow={clip.trimStart}
            data-handle="left"
            className={`pp-tl-handle is-left${trimEdge === "left" ? " is-active" : ""}`}
            onPointerDown={(e) => {
              e.stopPropagation();
              onStartTrim(e, seg, "left");
            }}
          />
          <div
            role="slider"
            aria-label={`Trim end of ${clip.name}`}
            aria-valuemin={0}
            aria-valuemax={clip.duration}
            aria-valuenow={clip.trimEnd}
            data-handle="right"
            className={`pp-tl-handle is-right${trimEdge === "right" ? " is-active" : ""}`}
            onPointerDown={(e) => {
              e.stopPropagation();
              onStartTrim(e, seg, "right");
            }}
          />
        </>
      )}
    </div>
  );
});

const EditorTimeline = memo(function EditorTimeline({
  timeline,
  selectedClipId,
  selectedClipIds = [],
  mediaLayers = [],
  selectedLayerId = null,
  overlays = [],
  selectedOverlayId,
  stickers = [],
  selectedStickerId,
  markers = [],
  musicTrack,
  playhead,
  playheadElRef,
  zoomPxPerSecRef,
  timeBrushActive = false,
  timeBrushSpeed = 0.5,
  showEnergyHeatmap = true,
  proMode = false,
  onToggleTimeBrush,
  onToggleHeatmap,
  onScrub,
  onScrubEnd,
  onSelectClip,
  onDeleteClip,
  onTrimClip,
  onReorderClip,
  onDropMediaFromBin,
  onDropExternalFiles,
  onSelectMediaLayer,
  onUpdateMediaLayer,
  onAddImageLayerAt,
  onDeleteMediaLayer,
  onSelectOverlay,
  onUpdateOverlay,
  onAddOverlayAt,
  onDeleteOverlay,
  onSelectSticker,
  onUpdateSticker,
  onAddStickerAt,
  onDeleteSticker,
  onUpdateMusicTrack,
  onRequestAddMusic,
  onRemoveMusic,
  onAddMarkerAt,
  onDeleteMarker,
  onPaintSpeedZone,
  onSelectSeam,
  onClearTransition,
  onOpenClipContextMenu,
  onRippleDeleteSelected,
  onSplitAtPlayhead,
  onSnapFeedback,
  onAppendMediaClick,
  mobileEditsMode = false,
  allClipsMuted = false,
  onToggleMuteAll,
  scrollResetKey = 0,
}) {
  const scrollWrapRef = useRef(null);
  const minimapRef = useRef(null);
  const localPlayheadRef = useRef(null);
  const dragCleanupRef = useRef(null);
  const lastSnapAtRef = useRef(null);
  const appendDebounceRef = useRef(0);

  const [pxPerSec, setPxPerSec] = useState(64);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [snapTime, setSnapTime] = useState(null);
  const [trimState, setTrimState] = useState(null);
  const [reorderState, setReorderState] = useState(null);
  const [scrollState, setScrollState] = useState({ left: 0, width: 600, total: 800 });

  if (zoomPxPerSecRef) zoomPxPerSecRef.current = pxPerSec;

  const setMergedPlayheadRef = useCallback(
    (node) => {
      localPlayheadRef.current = node;
      if (playheadElRef) playheadElRef.current = node;
    },
    [playheadElRef]
  );

  const totalDuration = Math.max(0, timeline.totalDuration || 0);
  const maxOverlayEnd = overlays.reduce((m, o) => Math.max(m, o.endSec || 0), 0);
  const maxStickerEnd = stickers.reduce((m, s) => Math.max(m, s.endSec || 0), 0);
  const maxMusicEnd = musicTrack ? musicTrack.endSec ?? totalDuration : 0;
  const spanDuration = Math.max(8, totalDuration + 2, maxOverlayEnd + 1, maxStickerEnd + 1, maxMusicEnd + 1);
  const trackWidthPx = Math.max(520, Math.round(spanDuration * pxPerSec));

  const energyBuckets = useMemo(
    () => (showEnergyHeatmap ? computeTimelineEnergyBuckets(timeline, 56) : []),
    [showEnergyHeatmap, timeline]
  );

  const snapTargets = useMemo(() => {
    const pts = new Set([0, Number(playhead.toFixed(2))]);
    for (const seg of timeline.segments) {
      pts.add(Number(seg.startAt.toFixed(2)));
      pts.add(Number(seg.endAt.toFixed(2)));
    }
    for (const ov of overlays) {
      pts.add(Number((ov.startSec || 0).toFixed(2)));
      pts.add(Number((ov.endSec || 0).toFixed(2)));
    }
    for (const mk of markers) {
      pts.add(Number((mk.timeSec || 0).toFixed(2)));
    }
    for (const bt of musicTrack?.beats || []) {
      pts.add(Number(bt.toFixed(2)));
    }
    return Array.from(pts);
  }, [timeline.segments, overlays, markers, musicTrack?.beats, playhead]);

  const findSnap = useCallback(
    (candidateTime, excludeTimes = []) => {
      if (!snapEnabled) return null;
      const threshSec = SNAP_PX / pxPerSec;
      let best = null;
      let bestDist = threshSec;
      for (const target of snapTargets) {
        if (excludeTimes.some((ex) => Math.abs(ex - target) < 0.01)) continue;
        const d = Math.abs(candidateTime - target);
        if (d <= bestDist) {
          bestDist = d;
          best = target;
        }
      }
      if (best !== null && lastSnapAtRef.current !== best) {
        lastSnapAtRef.current = best;
        onSnapFeedback?.();
      } else if (best === null) {
        lastSnapAtRef.current = null;
      }
      return best;
    },
    [snapEnabled, snapTargets, pxPerSec, onSnapFeedback]
  );

  const syncScrollMetrics = useCallback(() => {
    const el = scrollWrapRef.current;
    if (!el) return;
    setScrollState({
      left: el.scrollLeft,
      width: el.clientWidth,
      total: Math.max(el.clientWidth, el.scrollWidth),
    });
  }, []);

  useEffect(() => {
    syncScrollMetrics();
    window.addEventListener("resize", syncScrollMetrics);
    return () => window.removeEventListener("resize", syncScrollMetrics);
  }, [syncScrollMetrics, trackWidthPx, pxPerSec]);

  useEffect(() => {
    return () => dragCleanupRef.current?.();
  }, []);

  useEffect(() => {
    const el = scrollWrapRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cursorOffset = e.clientX - rect.left;
      const cursorTime = (el.scrollLeft + cursorOffset) / pxPerSec;
      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(pxPerSec * factor)));
      if (nextZoom === pxPerSec) return;
      setPxPerSec(nextZoom);
      requestAnimationFrame(() => {
        if (scrollWrapRef.current) {
          scrollWrapRef.current.scrollLeft = Math.max(0, cursorTime * nextZoom - cursorOffset);
          syncScrollMetrics();
        }
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [pxPerSec, syncScrollMetrics]);

  useEffect(() => {
    if (!scrollResetKey) return;
    const el = scrollWrapRef.current;
    if (el) {
      el.scrollLeft = 0;
      syncScrollMetrics();
    }
  }, [scrollResetKey, syncScrollMetrics]);

  // Keep playhead updated on GPU when idle/scrubbing
  useEffect(() => {
    if (localPlayheadRef.current) {
      localPlayheadRef.current.style.transform = `translate3d(${Math.max(0, playhead * pxPerSec)}px, 0, 0)`;
    }
    const el = scrollWrapRef.current;
    if (!el) return;
    const px = playhead * pxPerSec;
    if (px > el.scrollLeft + el.clientWidth - 24) {
      el.scrollLeft = Math.max(0, px - el.clientWidth * 0.35);
    } else if (px < el.scrollLeft) {
      el.scrollLeft = Math.max(0, px - 24);
    }
  }, [playhead, pxPerSec]);

  const timeFromClientX = useCallback(
    (clientX) => {
      const el = scrollWrapRef.current;
      if (!el) return 0;
      const rect = el.getBoundingClientRect();
      const x = clientX - rect.left + el.scrollLeft;
      return Math.max(0, Math.min(spanDuration, x / pxPerSec));
    },
    [pxPerSec, spanDuration]
  );

  function startRulerScrub(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    const initialT = Math.min(totalDuration || spanDuration, timeFromClientX(e.clientX));
    onScrub(initialT);
    const onMove = (ev) => {
      const t = Math.min(totalDuration || spanDuration, timeFromClientX(ev.clientX));
      onScrub(t);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      dragCleanupRef.current = null;
      onScrubEnd?.();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    dragCleanupRef.current = onUp;
  }

  function startPaintSpeedZone(e, seg) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const { clip, startAt, playDuration } = seg;
    const anchorT = timeFromClientX(e.clientX);
    const clampFrac = (t) =>
      Math.max(0, Math.min(1, (t - startAt) / Math.max(0.2, playDuration)));
    const f0 = clampFrac(anchorT);
    const zoneId = `zb-${Date.now()}`;

    const onMove = (ev) => {
      const f1 = clampFrac(timeFromClientX(ev.clientX));
      const a = Math.min(f0, f1);
      const b = Math.max(a + 0.05, Math.max(f0, f1));
      onPaintSpeedZone?.(clip.id, {
        id: zoneId,
        startFrac: Number(a.toFixed(3)),
        endFrac: Number(Math.min(1, b).toFixed(3)),
        speed: timeBrushSpeed,
      });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      dragCleanupRef.current = null;
    };
    onMove(e);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    dragCleanupRef.current = onUp;
  }

  function startClipTrim(e, seg, edge) {
    if (e.button !== 0) return;
    e.preventDefault();
    const { clip } = seg;
    const isImage = clip.mediaType === "image";
    const minLen = isImage ? 0.5 : 0.4;
    const maxEnd = isImage ? 60 : clip.duration;
    const startClientX = e.clientX;
    const initTrimStart = clip.trimStart ?? 0;
    const initTrimEnd = clip.trimEnd ?? (isImage ? 3.0 : clip.duration);
    const speed = Math.max(0.25, clip.speed || 1);

    onSelectClip(clip.id, false);
    setTrimState({ clipId: clip.id, edge });

    const onMove = (ev) => {
      const dxSec = ((ev.clientX - startClientX) / pxPerSec) * speed;
      if (edge === "left") {
        let nextStart = Math.max(0, Math.min(initTrimEnd - minLen, initTrimStart + dxSec));
        const timelineEdge = seg.startAt + (nextStart - initTrimStart) / speed;
        const snapped = findSnap(timelineEdge, [seg.startAt]);
        if (snapped !== null) {
          const candidate = initTrimStart + (snapped - seg.startAt) * speed;
          if (candidate >= 0 && candidate <= initTrimEnd - minLen) {
            nextStart = candidate;
            setSnapTime(snapped);
          } else {
            setSnapTime(null);
          }
        } else {
          setSnapTime(null);
        }
        onTrimClip(clip.id, { trimStart: Number(nextStart.toFixed(2)) });
        onScrub(Math.max(0, seg.startAt + (nextStart - initTrimStart) / speed));
      } else {
        let nextEnd = Math.min(maxEnd, Math.max(initTrimStart + minLen, initTrimEnd + dxSec));
        const timelineEdge = seg.startAt + (nextEnd - initTrimStart) / speed;
        const snapped = findSnap(timelineEdge, [seg.endAt]);
        if (snapped !== null) {
          const candidate = initTrimStart + (snapped - seg.startAt) * speed;
          if (candidate <= maxEnd && candidate >= initTrimStart + minLen) {
            nextEnd = candidate;
            setSnapTime(snapped);
          } else {
            setSnapTime(null);
          }
        } else {
          setSnapTime(null);
        }
        onTrimClip(clip.id, { trimEnd: Number(nextEnd.toFixed(2)) });
        onScrub(Math.max(0, seg.startAt + (nextEnd - initTrimStart) / speed - 0.04));
      }
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      dragCleanupRef.current = null;
      setTrimState(null);
      setSnapTime(null);
      onScrubEnd?.();
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    dragCleanupRef.current = onUp;
  }

  function startClipReorder(e, fromIdx, seg) {
    if (e.button !== 0) return;
    const startX = e.clientX;
    const startY = e.clientY;
    let dragging = false;
    let currentDropIdx = fromIdx;

    const onMove = (ev) => {
      if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
      dragging = true;
      const t = timeFromClientX(ev.clientX);
      let nextDrop = timeline.segments.length;
      for (let i = 0; i < timeline.segments.length; i++) {
        const s = timeline.segments[i];
        if (t < (s.startAt + s.endAt) / 2) {
          nextDrop = i;
          break;
        }
      }
      currentDropIdx = nextDrop;
      setSnapTime(
        nextDrop < timeline.segments.length ? timeline.segments[nextDrop].startAt : totalDuration
      );
      setReorderState({
        fromIdx,
        dropIdx: nextDrop,
        ghostX: ev.clientX,
        ghostY: ev.clientY,
        label: seg.clip.name,
        thumb: seg.clip.thumbnailUrl,
        dur: formatDuration(seg.playDuration),
      });
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      dragCleanupRef.current = null;
      setReorderState(null);
      setSnapTime(null);
      if (dragging) {
        const adjusted = currentDropIdx > fromIdx ? currentDropIdx - 1 : currentDropIdx;
        if (adjusted !== fromIdx) onReorderClip(fromIdx, adjusted);
      } else {
        onSelectClip(seg.clip.id, e.shiftKey);
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    dragCleanupRef.current = onUp;
  }

  function startRangeBlockDrag(
    e,
    { startSec, endSec, maxEnd = spanDuration, minLen = 0.4, mode, onChange, onSelect }
  ) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onSelect?.();

    const startClientX = e.clientX;
    const dur = Math.max(minLen, endSec - startSec);

    const onMove = (ev) => {
      const dxSec = (ev.clientX - startClientX) / pxPerSec;
      if (mode === "move") {
        let nextStart = Math.max(0, startSec + dxSec);
        let nextEnd = nextStart + dur;
        const snapL = findSnap(nextStart, [startSec, endSec]);
        const snapR = findSnap(nextEnd, [startSec, endSec]);
        if (snapL !== null) {
          nextStart = snapL;
          nextEnd = snapL + dur;
          setSnapTime(snapL);
        } else if (snapR !== null) {
          nextEnd = snapR;
          nextStart = Math.max(0, snapR - dur);
          setSnapTime(snapR);
        } else {
          setSnapTime(null);
        }
        onChange({ startSec: Number(nextStart.toFixed(2)), endSec: Number(nextEnd.toFixed(2)) });
      } else if (mode === "left") {
        let nextStart = Math.max(0, Math.min(endSec - minLen, startSec + dxSec));
        const snapped = findSnap(nextStart, [startSec]);
        if (snapped !== null && snapped <= endSec - minLen) {
          nextStart = snapped;
          setSnapTime(snapped);
        } else setSnapTime(null);
        onChange({ startSec: Number(nextStart.toFixed(2)) });
      } else {
        let nextEnd = Math.min(maxEnd, Math.max(startSec + minLen, endSec + dxSec));
        const snapped = findSnap(nextEnd, [endSec]);
        if (snapped !== null && snapped >= startSec + minLen) {
          nextEnd = snapped;
          setSnapTime(snapped);
        } else setSnapTime(null);
        onChange({ endSec: Number(nextEnd.toFixed(2)) });
      }
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      dragCleanupRef.current = null;
      setSnapTime(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    dragCleanupRef.current = onUp;
  }

  function startMinimapPan(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    const mapEl = minimapRef.current;
    const scrollEl = scrollWrapRef.current;
    if (!mapEl || !scrollEl) return;

    const updatePan = (clientX) => {
      const rect = mapEl.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      scrollEl.scrollLeft = Math.max(0, frac * scrollEl.scrollWidth - scrollEl.clientWidth / 2);
      syncScrollMetrics();
    };
    updatePan(e.clientX);
    const onMove = (ev) => updatePan(ev.clientX);
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      dragCleanupRef.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    dragCleanupRef.current = onUp;
  }

  function handleFitZoom() {
    const el = scrollWrapRef.current;
    if (!el || totalDuration <= 0) return;
    const ideal = Math.floor((el.clientWidth - 36) / totalDuration);
    setPxPerSec(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, ideal)));
    el.scrollLeft = 0;
  }

  const ticks = useMemo(() => {
    const cfg = pickTickConfig(pxPerSec);
    const list = [];
    for (let t = 0; t <= spanDuration + 0.001; t += cfg.minor) {
      const rounded = Number(t.toFixed(2));
      const isMajor =
        Math.abs(rounded % cfg.major) < 0.01 ||
        Math.abs((rounded % cfg.major) - cfg.major) < 0.01;
      list.push({ t: rounded, isMajor, x: rounded * pxPerSec });
    }
    return list;
  }, [pxPerSec, spanDuration]);

  const dropIndicatorX = useMemo(() => {
    if (!reorderState) return null;
    const idx = reorderState.dropIdx;
    if (idx < timeline.segments.length) return timeline.segments[idx].startAt * pxPerSec;
    return totalDuration * pxPerSec;
  }, [reorderState, timeline.segments, totalDuration, pxPerSec]);

  const viewportLeftPct = (scrollState.left / Math.max(1, scrollState.total)) * 100;
  const viewportWidthPct = Math.min(
    100,
    (scrollState.width / Math.max(1, scrollState.total)) * 100
  );

  const selectedClipObj = timeline.segments.find((s) => s.clip.id === selectedClipId)?.clip;
  const showImagesRow = proMode || mediaLayers.length > 0;
  const showTextRow = proMode || overlays.length > 0;
  const showStickersRow = proMode || stickers.length > 0;
  const showMusicRow = proMode || mobileEditsMode || Boolean(musicTrack);

  return (
    <div
      className={`pp-card pp-glass pp-tl-shell${mobileEditsMode ? " is-mobile-edits" : ""}`}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const binClipId = e.dataTransfer?.getData("application/x-postpilot-clip-id");
        if (binClipId) {
          onDropMediaFromBin?.(binClipId);
          return;
        }
        if (e.dataTransfer?.files?.length) {
          onDropExternalFiles?.(e.dataTransfer.files);
        }
      }}
    >
      {/* Timeline Toolbar */}
      {!mobileEditsMode && (
      <div className="pp-tl-toolbar">
        <div className="pp-tl-toolbar-left">
          <span className="pp-label">
            Timeline · {timeline.segments.length}{" "}
            {timeline.segments.length === 1 ? "clip" : "clips"} ({formatDuration(totalDuration)})
          </span>
          {selectedClipIds.length > 1 && (
            <span className="pp-optional-badge">{selectedClipIds.length} selected</span>
          )}
          <button
            type="button"
            className="pp-btn-ghost pp-btn-xs"
            onClick={() => onSplitAtPlayhead?.()}
            disabled={timeline.segments.length === 0}
            title="Razor Split at playhead (S)"
          >
            <Scissors size={12} strokeWidth={1.5} />
            <span>Split</span>
          </button>
          <button
            type="button"
            className={`pp-btn-ghost pp-btn-xs${snapEnabled ? " is-active" : ""}`}
            onClick={() => setSnapEnabled((v) => !v)}
            title="Snaps clips and items to edges and center"
          >
            <Magnet size={12} strokeWidth={1.5} />
            <span>Magnet</span>
          </button>
          <button
            type="button"
            className="pp-btn-ghost pp-btn-xs"
            onClick={() => onAddMarkerAt?.(playhead)}
            title="Add marker at playhead (M)"
          >
            <Flag size={12} strokeWidth={1.5} />
            <span>Marker</span>
          </button>
          {proMode && (
            <>
              <button
                type="button"
                className={`pp-btn-ghost pp-btn-xs${showEnergyHeatmap ? " is-active" : ""}`}
                onClick={onToggleHeatmap}
                title="Highlight active vs quiet audio zones"
              >
                <Flame size={12} strokeWidth={1.5} />
                <span>Pacing</span>
              </button>
              <button
                type="button"
                className={`pp-btn-ghost pp-btn-xs${timeBrushActive ? " is-active" : ""}`}
                onClick={onToggleTimeBrush}
                title="Variable speed: drag across any clip to make a section faster or slower"
              >
                <Gauge size={12} strokeWidth={1.5} />
                <span>{timeBrushActive ? `Speed (${timeBrushSpeed}×)` : "Variable Speed"}</span>
              </button>
            </>
          )}
          {(selectedClipIds.length > 0 || selectedClipId) && (
            <button
              type="button"
              className="pp-btn-ghost pp-btn-xs"
              onClick={onRippleDeleteSelected}
              title="Delete selected clip(s) and close gap"
            >
              <Trash2 size={12} strokeWidth={1.5} />
              <span>Delete &amp; Close Gap</span>
            </button>
          )}
          {snapTime !== null && (
            <span className="pp-tl-snap-badge">Snapped {formatDuration(snapTime)}</span>
          )}
        </div>

        <div className="pp-tl-zoom-controls">
          <button
            type="button"
            className="pp-icon-btn"
            onClick={() => setPxPerSec((z) => Math.max(MIN_ZOOM, z - 16))}
            title="Zoom out timeline"
            aria-label="Zoom out timeline"
          >
            <ZoomOut size={13} />
          </button>
          <input
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            value={pxPerSec}
            onChange={(e) => setPxPerSec(Number(e.target.value))}
            className="pp-tl-zoom-slider"
            aria-label="Timeline zoom"
            title="Zoom timeline (or hold Ctrl + Scroll)"
          />
          <button
            type="button"
            className="pp-icon-btn"
            onClick={() => setPxPerSec((z) => Math.min(MAX_ZOOM, z + 16))}
            title="Zoom in timeline"
            aria-label="Zoom in timeline"
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            className="pp-btn-ghost pp-btn-sm"
            onClick={handleFitZoom}
            title="Fit entire video in view"
          >
            Fit
          </button>
        </div>
      </div>
      )}

      {/* Multi-Track Canvas */}
      <div className="pp-tl-body">
              <div className="pp-tl-labels" aria-hidden="true">
                <div className="pp-tl-label-ruler">Time</div>
                <div className="pp-tl-label-row is-video">
                  {mobileEditsMode && onToggleMuteAll ? (
                    <button
                      type="button"
                      className={`pp-tl-mute-btn${allClipsMuted ? " is-muted" : ""}`}
                      onClick={onToggleMuteAll}
                      title={allClipsMuted ? "Unmute clips" : "Mute clips"}
                      aria-label={allClipsMuted ? "Unmute clips" : "Mute clips"}
                    >
                      {allClipsMuted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                      <span>{allClipsMuted ? "Unmute" : "Mute"}</span>
                    </button>
                  ) : (
                    <>
                      <Film size={12} strokeWidth={1.5} />
                      <span>Video</span>
                    </>
                  )}
                </div>
                {proMode && (
                  <div className="pp-tl-label-row is-fx">
                    <Sparkles size={12} strokeWidth={1.5} />
                    <span>FX / KF</span>
                  </div>
                )}
                {showImagesRow && (
                  <div className="pp-tl-label-row is-images">
                    <ImageIcon size={12} strokeWidth={1.5} />
                    <span>Overlays</span>
                    <button
                      type="button"
                      className="pp-tl-lane-add"
                      onClick={() => onAddImageLayerAt?.("overlay")}
                      title="Add image over or behind video"
                      aria-label="Add image overlay"
                    >
                      <Plus size={11} strokeWidth={1.5} />
                    </button>
                  </div>
                )}
                {showTextRow && (
                  <div className="pp-tl-label-row is-text">
                    <Captions size={12} strokeWidth={1.5} />
                    <span>Text</span>
                    <button
                      type="button"
                      className="pp-tl-lane-add"
                      onClick={() => onAddOverlayAt?.(playhead)}
                      title="Add text at playhead"
                      aria-label="Add text at playhead"
                    >
                      <Plus size={11} strokeWidth={1.5} />
                    </button>
                  </div>
                )}
                {showStickersRow && (
                  <div className="pp-tl-label-row is-sticker">
                    <Sticker size={12} strokeWidth={1.5} />
                    <span>Stickers</span>
                    <button
                      type="button"
                      className="pp-tl-lane-add"
                      onClick={() => onAddStickerAt?.(playhead)}
                      title="Add sticker at playhead"
                      aria-label="Add sticker at playhead"
                    >
                      <Plus size={11} strokeWidth={1.5} />
                    </button>
                  </div>
                )}
                {showMusicRow && (
                  <div className="pp-tl-label-row is-music">
                    <Music size={12} strokeWidth={1.5} />
                    <span>Audio</span>
                    <button
                      type="button"
                      className="pp-tl-lane-mp3-btn"
                      onClick={onRequestAddMusic}
                      title="Upload MP3 / WAV audio track"
                    >
                      + MP3
                    </button>
                  </div>
                )}
              </div>

        <div ref={scrollWrapRef} className="pp-tl-scroll" onScroll={syncScrollMetrics}>
          <div className="pp-tl-canvas" style={{ width: `${trackWidthPx}px` }}>
            {/* Time Ruler + Heatmap + Markers */}
            <div
              className="pp-tl-ruler"
              onPointerDown={startRulerScrub}
              role="slider"
              aria-label="Timeline playhead ruler"
              aria-valuemin={0}
              aria-valuemax={totalDuration}
              aria-valuenow={Number(playhead.toFixed(1))}
            >
              {ticks.map((tk) => (
                <div
                  key={tk.t}
                  className={`pp-tl-tick${tk.isMajor ? " is-major" : ""}`}
                  style={{ left: `${tk.x}px` }}
                >
                  {tk.isMajor && <span className="pp-tl-tick-lbl">{formatDuration(tk.t)}</span>}
                </div>
              ))}

              {/* Energy Heatmap strip */}
              {showEnergyHeatmap && totalDuration > 0 && (
                <div className="pp-tl-heatmap-strip" aria-hidden="true">
                  {energyBuckets.map((b, idx) => {
                    const segW = (totalDuration / energyBuckets.length) * pxPerSec;
                    const x = idx * segW;
                    const tone =
                      b.score < 0.25 ? "is-low" : b.score > 0.62 ? "is-high" : "is-mid";
                    return (
                      <span
                        key={idx}
                        className={`pp-tl-heat-cell ${tone}`}
                        style={{ left: `${x}px`, width: `${Math.max(2, segW)}px` }}
                      />
                    );
                  })}
                </div>
              )}

              {/* User & Scene/Beat Markers */}
              {markers.map((mk) => (
                <button
                  key={mk.id}
                  type="button"
                  className={`pp-tl-marker is-${mk.kind || "note"}`}
                  style={{ left: `${mk.timeSec * pxPerSec}px` }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (e.altKey) onDeleteMarker?.(mk.id);
                    else onScrub(mk.timeSec);
                  }}
                  title={`${mk.label} (${formatDuration(mk.timeSec)}) — click to jump, Alt+click to remove`}
                >
                  <Flag size={9} />
                </button>
              ))}
            </div>

            {/* Video Lane */}
            <div
              className="pp-tl-lane is-video"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  onScrub(Math.min(totalDuration, timeFromClientX(e.clientX)));
                }
              }}
            >
              {timeline.segments.map((seg, idx) => (
                <VideoClipBlock
                  key={seg.clip.id}
                  seg={seg}
                  index={idx}
                  pxPerSec={pxPerSec}
                  isSelected={selectedClipId === seg.clip.id}
                  isMultiSelected={selectedClipIds.includes(seg.clip.id)}
                  isDragging={reorderState?.fromIdx === idx}
                  trimEdge={trimState?.clipId === seg.clip.id ? trimState.edge : null}
                  timeBrushActive={timeBrushActive}
                  onSelect={onSelectClip}
                  onDeleteClip={onDeleteClip}
                  onContextMenu={onOpenClipContextMenu}
                  onStartTrim={startClipTrim}
                  onStartReorder={startClipReorder}
                  onPaintSpeedZone={startPaintSpeedZone}
                  onSelectSeam={onSelectSeam}
                  onClearTransition={onClearTransition}
                />
              ))}

              {dropIndicatorX !== null && (
                <div
                  className="pp-tl-drop-indicator"
                  style={{ left: `${dropIndicatorX}px` }}
                  aria-hidden="true"
                />
              )}

              {typeof onAppendMediaClick === "function" && (
                <button
                  type="button"
                  className="pp-tl-append-plus"
                  style={{ left: `${Math.max(8, totalDuration * pxPerSec + 10)}px` }}
                  onClick={(e) => {
                    e.stopPropagation();
                    const now = Date.now();
                    if (now - appendDebounceRef.current < 300) return;
                    appendDebounceRef.current = now;
                    onAppendMediaClick();
                  }}
                  title="Add video or image to timeline"
                  aria-label="Add video or image to timeline"
                >
                  <Plus size={15} strokeWidth={2.2} />
                </button>
              )}
            </div>

            {/* Effects & Keyframes Lane (Pro mode) */}
            {proMode && (
              <div className="pp-tl-lane is-fx">
                {timeline.segments.map((seg) => {
                  const hasFx =
                    (seg.clip.effects?.length || 0) > 0 ||
                    seg.clip.filterPreset !== "original" ||
                    seg.clip.chromaKey?.enabled ||
                    seg.clip.bgRemove?.enabled ||
                    seg.clip.faceBlurEnabled;
                  const kfs = seg.clip.keyframes || [];
                  const left = seg.startAt * pxPerSec;
                  const width = Math.max(20, seg.playDuration * pxPerSec);
                  return (
                    <div
                      key={seg.clip.id}
                      className={`pp-tl-fx-span${hasFx ? " has-fx" : ""}`}
                      style={{ left: `${left}px`, width: `${width}px` }}
                      onClick={() => onSelectClip(seg.clip.id, false)}
                    >
                      {hasFx && (
                        <span className="pp-tl-fx-tag">
                          <Layers size={9} />{" "}
                          {seg.clip.chromaKey?.enabled
                            ? "Chroma"
                            : seg.clip.bgRemove?.enabled
                            ? "Cutout"
                            : seg.clip.effects?.map((e) => e.id).join("+") || seg.clip.filterPreset}
                        </span>
                      )}
                      {kfs.map((kf) => (
                        <span
                          key={kf.id}
                          className="pp-tl-kf-diamond"
                          style={{ left: `${kf.tFrac * 100}%` }}
                          title={`Keyframe at ${Math.round(kf.tFrac * 100)}% (${kf.easing || "easeInOut"})`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectClip(seg.clip.id, false);
                            onScrub(seg.startAt + kf.tFrac * seg.playDuration);
                          }}
                        >
                          <Diamond size={8} />
                        </span>
                      ))}
                    </div>
                  );
                })}
                {selectedClipObj?.keyframes?.length === 0 &&
                  (selectedClipObj?.effects?.length || 0) === 0 && (
                    <span className="pp-tl-lane-hint">
                      Keyframes &amp; stacked FX appear here
                    </span>
                  )}
              </div>
            )}

            {/* Images / Backgrounds Lane */}
            {(proMode || mediaLayers.length > 0) && (
            <div className="pp-tl-lane is-images">
              {mediaLayers.length === 0 ? (
                <button
                  type="button"
                  className="pp-tl-empty-music is-subtle"
                  onClick={() => onAddImageLayerAt?.("overlay")}
                >
                  <Plus size={11} aria-hidden="true" />
                  <span>Add image over video or background behind video</span>
                </button>
              ) : (
                mediaLayers.map((layer) => {
                  const left = (layer.startSec ?? 0) * pxPerSec;
                  const width = Math.max(24, ((layer.endSec ?? 5) - (layer.startSec ?? 0)) * pxPerSec);
                  const selected = selectedLayerId === layer.id;
                  return (
                    <div
                      key={layer.id}
                      className={`pp-tl-block is-image${selected ? " is-selected" : ""}`}
                      style={{ left: `${left}px`, width: `${width}px` }}
                      onPointerDown={(e) => {
                        if (e.target.dataset.handle || e.target.dataset.del) return;
                        startRangeBlockDrag(e, {
                          startSec: layer.startSec ?? 0,
                          endSec: layer.endSec ?? 5,
                          mode: "move",
                          onSelect: () => onSelectMediaLayer?.(layer.id),
                          onChange: (patch) => onUpdateMediaLayer?.(layer.id, patch),
                        });
                      }}
                      title={`${layer.role === "background" ? "Backdrop" : "Overlay"}: ${layer.name}`}
                    >
                      <span className="pp-tl-block-title">
                        {layer.role === "background" ? "Backdrop · " : ""}
                        {layer.name}
                      </span>
                      <button
                        type="button"
                        data-del="1"
                        className="pp-tl-corner-x"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteMediaLayer?.(layer.id);
                        }}
                        title={`Remove ${layer.name}`}
                        aria-label={`Remove ${layer.name}`}
                      >
                        <X size={9} strokeWidth={2.3} />
                      </button>
                      <div
                        data-handle="left"
                        className="pp-tl-handle is-left"
                        onPointerDown={(e) =>
                          startRangeBlockDrag(e, {
                            startSec: layer.startSec ?? 0,
                            endSec: layer.endSec ?? 5,
                            mode: "left",
                            onSelect: () => onSelectMediaLayer?.(layer.id),
                            onChange: (patch) => onUpdateMediaLayer?.(layer.id, patch),
                          })
                        }
                      />
                      <div
                        data-handle="right"
                        className="pp-tl-handle is-right"
                        onPointerDown={(e) =>
                          startRangeBlockDrag(e, {
                            startSec: layer.startSec ?? 0,
                            endSec: layer.endSec ?? 5,
                            mode: "right",
                            onSelect: () => onSelectMediaLayer?.(layer.id),
                            onChange: (patch) => onUpdateMediaLayer?.(layer.id, patch),
                          })
                        }
                      />
                    </div>
                  );
                })
              )}
            </div>
            )}

            {/* Text / Captions Lane */}
            {(proMode || overlays.length > 0) && (
            <div
              className="pp-tl-lane is-text"
              onDoubleClick={(e) => {
                if (e.target === e.currentTarget) {
                  onAddOverlayAt?.(timeFromClientX(e.clientX));
                }
              }}
              title="Double-click empty space to add text here"
            >
              {overlays.map((ov) => {
                const left = (ov.startSec || 0) * pxPerSec;
                const width = Math.max(24, ((ov.endSec || 0) - (ov.startSec || 0)) * pxPerSec);
                const selected = selectedOverlayId === ov.id;
                return (
                  <div
                    key={ov.id}
                    className={`pp-tl-block is-text${selected ? " is-selected" : ""}`}
                    style={{ left: `${left}px`, width: `${width}px` }}
                    onPointerDown={(e) => {
                      if (e.target.dataset.handle || e.target.dataset.del) return;
                      startRangeBlockDrag(e, {
                        startSec: ov.startSec,
                        endSec: ov.endSec,
                        mode: "move",
                        onSelect: () => onSelectOverlay(ov.id),
                        onChange: (patch) => onUpdateOverlay(ov.id, patch),
                      });
                    }}
                    title={`${ov.text || "Text"} (${ov.startSec}s–${ov.endSec}s)`}
                  >
                    <span className="pp-tl-block-title">{ov.text || "Text"}</span>
                    <button
                      type="button"
                      data-del="1"
                      className="pp-tl-corner-x"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteOverlay?.(ov.id);
                      }}
                      title="Delete text overlay"
                      aria-label="Delete text overlay"
                    >
                      <X size={9} strokeWidth={2.3} />
                    </button>
                    <div
                      data-handle="left"
                      className="pp-tl-handle is-left"
                      onPointerDown={(e) =>
                        startRangeBlockDrag(e, {
                          startSec: ov.startSec,
                          endSec: ov.endSec,
                          mode: "left",
                          onSelect: () => onSelectOverlay(ov.id),
                          onChange: (patch) => onUpdateOverlay(ov.id, patch),
                        })
                      }
                    />
                    <div
                      data-handle="right"
                      className="pp-tl-handle is-right"
                      onPointerDown={(e) =>
                        startRangeBlockDrag(e, {
                          startSec: ov.startSec,
                          endSec: ov.endSec,
                          mode: "right",
                          onSelect: () => onSelectOverlay(ov.id),
                          onChange: (patch) => onUpdateOverlay(ov.id, patch),
                        })
                      }
                    />
                  </div>
                );
              })}
            </div>
            )}

            {/* Stickers Lane */}
            {(proMode || stickers.length > 0) && (
            <div
              className="pp-tl-lane is-sticker"
              onDoubleClick={(e) => {
                if (e.target === e.currentTarget) {
                  onAddStickerAt?.(timeFromClientX(e.clientX));
                }
              }}
              title="Double-click empty space to drop a sticker here"
            >
              {stickers.map((st) => {
                const left = (st.startSec || 0) * pxPerSec;
                const width = Math.max(24, ((st.endSec || 0) - (st.startSec || 0)) * pxPerSec);
                const selected = selectedStickerId === st.id;
                return (
                  <div
                    key={st.id}
                    className={`pp-tl-block is-sticker${selected ? " is-selected" : ""}`}
                    style={{ left: `${left}px`, width: `${width}px` }}
                    onPointerDown={(e) => {
                      if (e.target.dataset.handle || e.target.dataset.del) return;
                      startRangeBlockDrag(e, {
                        startSec: st.startSec,
                        endSec: st.endSec,
                        mode: "move",
                        onSelect: () => onSelectSticker?.(st.id),
                        onChange: (patch) => onUpdateSticker?.(st.id, patch),
                      });
                    }}
                  >
                    <span className="pp-tl-block-title">
                      {st.glyph} {st.caption || st.label}
                    </span>
                    <button
                      type="button"
                      data-del="1"
                      className="pp-tl-corner-x"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteSticker?.(st.id);
                      }}
                      title="Delete sticker"
                      aria-label="Delete sticker"
                    >
                      <X size={9} strokeWidth={2.3} />
                    </button>
                    <div
                      data-handle="left"
                      className="pp-tl-handle is-left"
                      onPointerDown={(e) =>
                        startRangeBlockDrag(e, {
                          startSec: st.startSec,
                          endSec: st.endSec,
                          mode: "left",
                          onSelect: () => onSelectSticker?.(st.id),
                          onChange: (patch) => onUpdateSticker?.(st.id, patch),
                        })
                      }
                    />
                    <div
                      data-handle="right"
                      className="pp-tl-handle is-right"
                      onPointerDown={(e) =>
                        startRangeBlockDrag(e, {
                          startSec: st.startSec,
                          endSec: st.endSec,
                          mode: "right",
                          onSelect: () => onSelectSticker?.(st.id),
                          onChange: (patch) => onUpdateSticker?.(st.id, patch),
                        })
                      }
                    />
                  </div>
                );
              })}
            </div>
            )}

            {/* Audio / Music / Voiceover Lane */}
            {(proMode || Boolean(musicTrack)) && (
            <div className="pp-tl-lane is-music">
              {musicTrack ? (
                <div
                  className="pp-tl-block is-music"
                  style={{
                    left: `${(musicTrack.startSec ?? 0) * pxPerSec}px`,
                    width: `${Math.max(
                      32,
                      ((musicTrack.endSec ?? totalDuration) - (musicTrack.startSec ?? 0)) * pxPerSec
                    )}px`,
                  }}
                  onPointerDown={(e) => {
                    if (e.target.dataset.handle || e.target.dataset.del) return;
                    startRangeBlockDrag(e, {
                      startSec: musicTrack.startSec ?? 0,
                      endSec: musicTrack.endSec ?? totalDuration,
                      mode: "move",
                      onChange: (patch) => onUpdateMusicTrack?.(patch),
                    });
                  }}
                  title={`${musicTrack.name} — drag to move, drag edges to resize`}
                >
                  <WaveformStrip bars={musicTrack.waveform} />
                  {(musicTrack.beats || []).slice(0, 80).map((b) => {
                    const mStart = musicTrack.startSec ?? 0;
                    const mEnd = musicTrack.endSec ?? totalDuration;
                    const mDur = Math.max(0.1, mEnd - mStart);
                    if (b < 0 || b > mDur) return null;
                    return (
                      <span
                        key={b}
                        className="pp-tl-beat-pip"
                        style={{ left: `${(b / mDur) * 100}%` }}
                      />
                    );
                  })}
                  <span className="pp-tl-block-title">
                    {musicTrack.name}
                    {musicTrack.beats?.length ? ` (${musicTrack.beats.length} beats)` : ""}
                  </span>
                  <button
                    type="button"
                    data-del="1"
                    className="pp-tl-corner-x"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveMusic?.();
                    }}
                    title="Remove music / audio track"
                    aria-label="Remove music track"
                  >
                    <X size={9} strokeWidth={2.3} />
                  </button>
                  <div
                    data-handle="left"
                    className="pp-tl-handle is-left"
                    onPointerDown={(e) =>
                      startRangeBlockDrag(e, {
                        startSec: musicTrack.startSec ?? 0,
                        endSec: musicTrack.endSec ?? totalDuration,
                        mode: "left",
                        onChange: (patch) => onUpdateMusicTrack?.(patch),
                      })
                    }
                  />
                  <div
                    data-handle="right"
                    className="pp-tl-handle is-right"
                    onPointerDown={(e) =>
                      startRangeBlockDrag(e, {
                        startSec: musicTrack.startSec ?? 0,
                        endSec: musicTrack.endSec ?? totalDuration,
                        mode: "right",
                        onChange: (patch) => onUpdateMusicTrack?.(patch),
                      })
                    }
                  />
                </div>
              ) : (
                <button
                  type="button"
                  className="pp-tl-empty-music is-prominent"
                  onClick={onRequestAddMusic}
                >
                  <Upload size={12} strokeWidth={1.7} aria-hidden="true" />
                  <span>Upload MP3 / WAV Track</span>
                </button>
              )}
            </div>
            )}

            {snapTime !== null && (
              <div
                className="pp-tl-snap-line"
                style={{ transform: `translate3d(${snapTime * pxPerSec}px, 0, 0)` }}
                aria-hidden="true"
              />
            )}

            {/* GPU-accelerated Red Playhead Line updated by rAF */}
            <div
              ref={setMergedPlayheadRef}
              className="pp-tl-playhead"
              style={{ transform: `translate3d(${Math.max(0, playhead * pxPerSec)}px, 0, 0)` }}
              aria-hidden="true"
            >
              <div className="pp-tl-playhead-cap" />
              <div className="pp-tl-playhead-line" />
            </div>
          </div>
        </div>
      </div>

      {/* Minimap */}
      <div
        ref={minimapRef}
        className="pp-tl-minimap"
        onPointerDown={startMinimapPan}
        title="Click or drag to pan across the timeline"
      >
        {timeline.segments.map((seg) => (
          <div
            key={seg.clip.id}
            className="pp-tl-mini-bar"
            style={{
              left: `${(seg.startAt / spanDuration) * 100}%`,
              width: `${Math.max(1, (seg.playDuration / spanDuration) * 100)}%`,
            }}
          />
        ))}
        {musicTrack && (
          <div
            className="pp-tl-mini-bar is-music"
            style={{
              left: `${((musicTrack.startSec ?? 0) / spanDuration) * 100}%`,
              width: `${Math.max(
                1,
                (((musicTrack.endSec ?? totalDuration) - (musicTrack.startSec ?? 0)) /
                  spanDuration) *
                  100
              )}%`,
            }}
          />
        )}
        <div
          className="pp-tl-minimap-viewport"
          style={{ left: `${viewportLeftPct}%`, width: `${viewportWidthPct}%` }}
        />
      </div>

      {reorderState && (
        <div
          className="pp-tl-ghost pp-glass"
          style={{ left: `${reorderState.ghostX + 12}px`, top: `${reorderState.ghostY + 12}px` }}
          aria-hidden="true"
        >
          {reorderState.thumb && <img src={reorderState.thumb} alt="Reordered clip thumbnail" />}
          <div>
            <strong>{reorderState.label}</strong>
            <span>{reorderState.dur}</span>
          </div>
        </div>
      )}
    </div>
  );
});

export default EditorTimeline;
