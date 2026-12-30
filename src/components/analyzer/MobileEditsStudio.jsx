import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  ArrowLeftRight,
  Captions,
  ChevronDown,
  ChevronRight,
  Crop,
  Download,
  Eye,
  Film,
  FlipHorizontal2,
  Gauge,
  Image as ImageIcon,
  Layers,
  Maximize2,
  MoreHorizontal,
  Music,
  Palette,
  Pause,
  Play,
  Plus,
  RectangleHorizontal,
  Redo2,
  Scissors,
  Send,
  SlidersHorizontal,
  Sparkles,
  Sticker,
  Trash2,
  Type,
  Undo2,
  Volume2,
  Wand2,
  X,
} from "lucide-react";
import AiAutoEditPanel from "./AiAutoEditPanel.jsx";
import { EditorToolSheet } from "./EditorSimpleStudio.jsx";
import EditorTimeline from "./EditorTimeline.jsx";
import {
  EFFECT_TYPES,
  EXPORT_RESOLUTIONS,
  STICKER_PRESETS,
} from "./videoEditorEngine.js";
import { formatDuration } from "./videoUtils.js";
import { useBodyScrollLock } from "../../lib/useBodyScrollLock.js";

const DEFAULT_MOBILE_DOCK = [
  { id: "ai_edit_sheet", label: "AI Edit", icon: Sparkles },
  { id: "audio", label: "Audio", icon: Music },
  { id: "text", label: "Text", icon: Type },
  { id: "captions", label: "Captions", icon: Captions },
  { id: "overlay", label: "Overlay", icon: ImageIcon },
  { id: "ratio", label: "Ratio", icon: RectangleHorizontal },
  { id: "filters", label: "Filters", icon: Palette },
  { id: "stickers", label: "Stickers", icon: Sticker },
  { id: "more", label: "More", icon: MoreHorizontal },
];

const CLIP_SELECTED_DOCK = [
  { id: "deselect", label: "<", icon: ArrowLeft, immediate: true },
  { id: "split", label: "Split", icon: Scissors, immediate: true },
  { id: "volume", label: "Volume", icon: Volume2 },
  { id: "speed", label: "Speed", icon: Gauge },
  { id: "crop", label: "Crop", icon: Crop, immediate: true },
  { id: "filters", label: "Filters", icon: Palette },
  { id: "effects", label: "Effects", icon: Wand2 },
  { id: "transform", label: "Transform", icon: Maximize2 },
  { id: "mirror", label: "Mirror", icon: FlipHorizontal2, immediate: true },
  { id: "overlay", label: "Overlay", icon: Layers },
  { id: "opacity", label: "Opacity", icon: Eye },
  { id: "behind", label: "Behind", icon: ArrowLeftRight, immediate: true },
  { id: "delete", label: "Delete", icon: Trash2, immediate: true, danger: true },
];

const TOOL_SHEET_DELEGATED = new Set([
  "audio",
  "text",
  "captions",
  "overlay",
  "ratio",
  "filters",
  "ai_cut",
  "more",
  "transitions",
]);

/**
 * True-black full-screen mobile studio inspired by clean creator mobile editors.
 * Shares state, engine, layers, captions, AI Edit, Undo/Redo, and 1080p export with VideoEditorView.
 */
export default function MobileEditsStudio({
  projectName = "Untitled Edit",
  onChangeProjectName,
  onExitMobileStudio,
  aspectId = "9:16",
  clips = [],
  mediaLayers = [],
  musicTrack = null,
  selectedClip = null,
  playing = false,
  playhead = 0,
  totalDuration = 0,
  transportClockRef,
  historyCounts = { past: 0, future: 0 },
  cropEditMode = false,
  exporting = false,
  exportProgress = 0,
  exportFormat = "mp4",
  exportResolution = "1080p",
  exportFps = 30,
  maxExportResolution = "1080p",
  exported = null,
  onChangeExportFormat,
  onChangeExportResolution,
  onChangeExportFps,
  onExport,
  onCancelExport,
  onPublishExported,
  onTogglePlayPause,
  onToggleCropMode,
  onAddMarker,
  onLoadSampleClip,
  loadingSampleClip = false,
  onUndo,
  onRedo,
  onSplitAtPlayhead,
  onDeleteClip,
  onUpdateClip,
  onAddSticker,
  onDeleteSticker,
  stickers = [],
  onRequestAddBehindLayer,
  onTrackUrls,
  onApplyAiBuiltState,
  onSwitchToStandardDesktop,
  pushToast,
  previewStageContent,
  timelineProps,
  toolSheetProps,
  allClipsMuted = false,
  onToggleMuteAll,
}) {
  const [activeTool, setActiveTool] = useState("");
  const [clipDockActive, setClipDockActive] = useState(false);
  const [aiSheetOpen, setAiSheetOpen] = useState(false);
  const [exportSheetOpen, setExportSheetOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);

  const showClipDock = clipDockActive && Boolean(selectedClip);

  function handleSelectTimelineClip(id, shift) {
    timelineProps?.onSelectClip?.(id, shift);
    setClipDockActive(true);
  }

  function handleDockPress(toolId) {
    if (toolId === "deselect") {
      setClipDockActive(false);
      setActiveTool("");
      return;
    }
    if (toolId === "ai_edit_sheet") {
      setAiSheetOpen(true);
      setActiveTool("");
      return;
    }
    if (toolId === "split") {
      onSplitAtPlayhead?.();
      return;
    }
    if (toolId === "crop") {
      onToggleCropMode?.();
      setActiveTool("");
      return;
    }
    if (toolId === "mirror") {
      if (selectedClip) {
        onUpdateClip?.({ flipH: !selectedClip.flipH }, false);
        pushToast?.(selectedClip.flipH ? "Restored orientation" : "Mirrored horizontally", "info");
      }
      return;
    }
    if (toolId === "behind") {
      onRequestAddBehindLayer?.();
      return;
    }
    if (toolId === "delete") {
      if (selectedClip) {
        onDeleteClip?.(selectedClip.id);
        setClipDockActive(false);
        setActiveTool("");
      }
      return;
    }
    setActiveTool((prev) => (prev === toolId ? "" : toolId));
  }

  function toggleClipEffect(effectId) {
    if (!selectedClip) return;
    const current = Array.isArray(selectedClip.effects) ? selectedClip.effects : [];
    const exists = current.some((e) => e.id === effectId);
    const next = exists
      ? current.filter((e) => e.id !== effectId)
      : [...current, { id: effectId, intensity: 0.7 }];
    onUpdateClip?.({ effects: next }, false);
  }

  const delegatedTool = TOOL_SHEET_DELEGATED.has(activeTool) ? activeTool : "";
  const customSheetTitle =
    activeTool === "volume"
      ? "Clip Volume"
      : activeTool === "speed"
        ? "Clip Speed"
        : activeTool === "effects"
          ? "Visual Effects"
          : activeTool === "transform"
            ? "Scale & Position"
            : activeTool === "opacity"
              ? "Clip Opacity"
              : activeTool === "stickers"
                ? "Stickers"
                : "";

  useBodyScrollLock(Boolean(customSheetTitle || aiSheetOpen || exportSheetOpen));

  return (
    <div className="pp-mob-studio" role="region" aria-label="Phone Video Editor">
      {/* TOP BAR (48–52px, single line) */}
      <header className="pp-mob-topbar">
        <div className="pp-mob-top-left">
          <button
            type="button"
            className="pp-mob-icon-btn"
            onClick={onExitMobileStudio}
            aria-label="Exit phone editor"
            title="Exit phone editor"
          >
            <X size={18} />
          </button>
          <button
            type="button"
            className="pp-mob-title-btn"
            onClick={() => setRenameOpen((v) => !v)}
          >
            <span>{projectName || "Untitled"}</span>
            <ChevronDown size={13} />
          </button>
        </div>

        <div className="pp-mob-top-right">
          <button
            type="button"
            className="pp-mob-ai-pill"
            onClick={() => setAiSheetOpen(true)}
          >
            <Sparkles size={13} />
            <span>AI Edit</span>
          </button>

          <button
            type="button"
            className="pp-mob-ratio-pill"
            onClick={() => setActiveTool((prev) => (prev === "ratio" ? "" : "ratio"))}
            title="Aspect ratio & quality"
          >
            {exportResolution === "4k" ? "4K" : "HD"} · {aspectId}
          </button>

          <button
            type="button"
            className="pp-mob-next-pill"
            onClick={() => setExportSheetOpen(true)}
          >
            <span>Next</span>
            <ChevronRight size={14} strokeWidth={2.3} />
          </button>
        </div>
      </header>

      {/* Inline rename popover */}
      {renameOpen && (
        <div className="pp-mob-rename-bar">
          <input
            type="text"
            className="pp-mob-rename-input"
            value={projectName}
            maxLength={60}
            onChange={(e) => onChangeProjectName?.(e.target.value)}
            placeholder="Project name"
          />
          <button
            type="button"
            className="pp-mob-chip-btn is-white"
            onClick={() => setRenameOpen(false)}
          >
            Done
          </button>
        </div>
      )}

      {/* CENTERED CANVAS (~52-56% height) */}
      <div className="pp-mob-canvas-zone">
        {clips.length === 0 ? (
          <div className="pp-mob-empty-canvas">
            <Film size={28} strokeWidth={1.6} />
            <strong>Start your cut</strong>
            <span>Add raw videos or images, or tap AI Edit above.</span>
            <div className="pp-mob-empty-btns">
              <button
                type="button"
                className="pp-mob-chip-btn is-white"
                onClick={() => timelineProps?.onAppendMediaClick?.()}
              >
                <Plus size={14} />
                <span>Add Media</span>
              </button>
              {onLoadSampleClip && (
                <button
                  type="button"
                  className="pp-mob-chip-btn"
                  disabled={loadingSampleClip}
                  onClick={onLoadSampleClip}
                >
                  <Film size={14} />
                  <span>{loadingSampleClip ? "Creating 8s Sample..." : "Try with 8s Sample Clip"}</span>
                </button>
              )}
              <button
                type="button"
                className="pp-mob-chip-btn"
                onClick={() => setAiSheetOpen(true)}
              >
                <Sparkles size={14} />
                <span>Ask AI Edit</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="pp-mob-stage-inner">{previewStageContent}</div>
        )}
      </div>

      {/* MINIMAL TRANSPORT (44px) */}
      <div className="pp-mob-transport">
        <div className="pp-mob-tr-left">
          <button
            type="button"
            className="pp-mob-tr-play"
            onClick={onTogglePlayPause}
            disabled={clips.length === 0}
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <button
            type="button"
            className={`pp-mob-icon-btn${cropEditMode ? " is-active" : ""}`}
            onClick={() => (clips.length > 0 ? onToggleCropMode?.() : onAddMarker?.())}
            aria-label={cropEditMode ? "Done cropping" : "Crop item"}
            title="Crop item"
          >
            <Crop size={15} />
          </button>
        </div>

        <span ref={transportClockRef} className="pp-mob-clock">
          {formatDuration(playhead)} / {formatDuration(totalDuration)}
        </span>

        <div className="pp-mob-tr-right">
          <button
            type="button"
            className="pp-mob-icon-btn"
            onClick={onUndo}
            disabled={historyCounts.past === 0 || exporting}
            aria-label="Undo"
          >
            <Undo2 size={15} />
          </button>
          <button
            type="button"
            className="pp-mob-icon-btn"
            onClick={onRedo}
            disabled={historyCounts.future === 0 || exporting}
            aria-label="Redo"
          >
            <Redo2 size={15} />
          </button>
        </div>
      </div>

      {/* CLEAN DARK-GREY TIMELINE (~18-22% height) */}
      <div className="pp-mob-timeline-well">
        <EditorTimeline
          {...timelineProps}
          mobileEditsMode
          allClipsMuted={allClipsMuted}
          onToggleMuteAll={onToggleMuteAll}
          onSelectClip={handleSelectTimelineClip}
          onSelectSeam={(clipId) => {
            timelineProps?.onSelectSeam?.(clipId);
            setActiveTool("transitions");
          }}
        />
      </div>

      {/* CONTEXT-AWARE BOTTOM DOCK (Default vs Clip Selected, smooth spring swap) */}
      <nav className="pp-mob-dock" aria-label="Phone editor tools">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={showClipDock ? "clip-dock" : "default-dock"}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="pp-mob-dock-track"
          >
            {(showClipDock ? CLIP_SELECTED_DOCK : DEFAULT_MOBILE_DOCK).map((tool) => {
              const Icon = tool.icon;
              const isActive =
                activeTool === tool.id || (tool.id === "crop" && cropEditMode);
              return (
                <button
                  key={tool.id}
                  type="button"
                  className={`pp-mob-dock-btn${isActive ? " is-active" : ""}${
                    tool.danger ? " is-danger" : ""
                  }`}
                  onClick={() => handleDockPress(tool.id)}
                >
                  <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
                  <span>{tool.label}</span>
                </button>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </nav>

      {/* SHARED DELEGATED TOOL SHEET IN DARK CHROME */}
      {delegatedTool && (
        <div className="pp-mob-sheet-host">
          <EditorToolSheet
            {...toolSheetProps}
            activeTool={delegatedTool}
            onClose={() => setActiveTool("")}
            onSwitchToPro={() => {
              setActiveTool("");
              onSwitchToStandardDesktop?.();
            }}
          />
        </div>
      )}

      {/* CLIP-SPECIFIC & STICKER MOBILE SLIDE-UP SHEET (#18181b) */}
      {customSheetTitle && (
        <div
          className="pp-mob-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={customSheetTitle}
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveTool("");
          }}
        >
          <div className="pp-mob-sheet glass-sheet-anim">
            <div className="pp-mob-sheet-grab" aria-hidden="true" />
            <div className="pp-mob-sheet-head">
              <strong>{customSheetTitle}</strong>
              <button
                type="button"
                className="pp-mob-icon-btn"
                onClick={() => setActiveTool("")}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="pp-mob-sheet-body">
              {activeTool === "volume" && selectedClip && (
                <div className="pp-mob-control-group">
                  <div className="pp-mob-control-row">
                    <span>Clip Volume</span>
                    <strong>{Math.round((selectedClip.volume ?? 1) * 100)}%</strong>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.05}
                    value={selectedClip.volume ?? 1}
                    onChange={(e) => onUpdateClip?.({ volume: Number(e.target.value) }, true)}
                  />
                  <div className="pp-mob-pill-row">
                    {[0, 0.5, 1, 1.5].map((vol) => (
                      <button
                        key={vol}
                        type="button"
                        className={`pp-mob-chip-btn${
                          Math.abs((selectedClip.volume ?? 1) - vol) < 0.05 ? " is-white" : ""
                        }`}
                        onClick={() => onUpdateClip?.({ volume: vol }, false)}
                      >
                        {vol === 0 ? "Mute" : `${Math.round(vol * 100)}%`}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeTool === "speed" && selectedClip && (
                <div className="pp-mob-control-group">
                  <div className="pp-mob-control-row">
                    <span>Playback Speed</span>
                    <strong>{(selectedClip.speed ?? 1).toFixed(2)}×</strong>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={3}
                    step={0.05}
                    value={selectedClip.speed ?? 1}
                    onChange={(e) => onUpdateClip?.({ speed: Number(e.target.value) }, true)}
                  />
                  <div className="pp-mob-pill-row">
                    {[0.5, 1, 1.25, 1.5, 2].map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        className={`pp-mob-chip-btn${
                          Math.abs((selectedClip.speed ?? 1) - sp) < 0.04 ? " is-white" : ""
                        }`}
                        onClick={() => onUpdateClip?.({ speed: sp }, false)}
                      >
                        {sp}×
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeTool === "effects" && selectedClip && (
                <div className="pp-mob-pill-row">
                  {EFFECT_TYPES.map((ef) => {
                    const active = (selectedClip.effects || []).some((e) => e.id === ef.id);
                    return (
                      <button
                        key={ef.id}
                        type="button"
                        className={`pp-mob-chip-btn${active ? " is-white" : ""}`}
                        onClick={() => toggleClipEffect(ef.id)}
                      >
                        {ef.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {activeTool === "transform" && selectedClip && (
                <div className="pp-mob-control-group">
                  <div className="pp-mob-control-row">
                    <span>Scale</span>
                    <strong>{(selectedClip.zoom ?? 1).toFixed(2)}×</strong>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={3}
                    step={0.05}
                    value={selectedClip.zoom ?? 1}
                    onChange={(e) => onUpdateClip?.({ zoom: Number(e.target.value) }, true)}
                  />
                  <div className="pp-mob-control-row">
                    <span>Rotation</span>
                    <strong>{Math.round(selectedClip.rotation ?? 0)}°</strong>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={1}
                    value={selectedClip.rotation ?? 0}
                    onChange={(e) => onUpdateClip?.({ rotation: Number(e.target.value) }, true)}
                  />
                  <button
                    type="button"
                    className="pp-mob-chip-btn"
                    onClick={() =>
                      onUpdateClip?.(
                        { zoom: 1, rotation: 0, offsetX: 0, offsetY: 0, flipH: false },
                        false
                      )
                    }
                  >
                    Reset Transform
                  </button>
                </div>
              )}

              {activeTool === "opacity" && selectedClip && (
                <div className="pp-mob-control-group">
                  <div className="pp-mob-control-row">
                    <span>Opacity</span>
                    <strong>{Math.round((selectedClip.opacity ?? 1) * 100)}%</strong>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={selectedClip.opacity ?? 1}
                    onChange={(e) => onUpdateClip?.({ opacity: Number(e.target.value) }, true)}
                  />
                </div>
              )}

              {activeTool === "stickers" && (
                <div className="pp-mob-control-group">
                  <div className="pp-mob-pill-row">
                    {STICKER_PRESETS.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        className="pp-mob-chip-btn"
                        onClick={() => onAddSticker?.(st)}
                      >
                        <span>{st.glyph}</span>
                        <span>{st.label}</span>
                      </button>
                    ))}
                  </div>
                  {stickers.length > 0 && (
                    <div className="pp-mob-pill-row">
                      {stickers.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          className="pp-mob-chip-btn"
                          onClick={() => onDeleteSticker?.(s.id)}
                        >
                          <span>
                            {s.glyph} {s.label}
                          </span>
                          <X size={11} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* FULL-HEIGHT TRUE-BLACK ASK GEMINI AI EDIT SHEET */}
      {aiSheetOpen && (
        <div className="pp-mob-full-sheet" role="dialog" aria-modal="true" aria-label="GritReach AI Edit">
          <div className="pp-mob-full-sheet-top">
            <div className="pp-mob-full-title">
              <Sparkles size={15} />
              <span>AI Edit</span>
            </div>
            <button
              type="button"
              className="pp-mob-icon-btn"
              onClick={() => setAiSheetOpen(false)}
              aria-label="Close AI Edit"
            >
              <X size={18} />
            </button>
          </div>
          <div className="pp-mob-full-sheet-body">
            <AiAutoEditPanel
              variant="dark"
              loadedClips={clips}
              loadedMediaLayers={mediaLayers}
              loadedMusicTrack={musicTrack}
              onTrackUrls={onTrackUrls}
              onApplyBuiltState={(built) => {
                onApplyAiBuiltState?.(built);
                setAiSheetOpen(false);
              }}
              onSwitchToTimeline={() => setAiSheetOpen(false)}
              pushToast={pushToast}
            />
          </div>
        </div>
      )}

      {/* EXPORT / PUBLISH SHEET */}
      {exportSheetOpen && (
        <div
          className="pp-mob-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Export video"
          onClick={(e) => {
            if (e.target === e.currentTarget) setExportSheetOpen(false);
          }}
        >
          <div className="pp-mob-sheet glass-sheet-anim">
            <div className="pp-mob-sheet-grab" aria-hidden="true" />
            <div className="pp-mob-sheet-head">
              <strong>Export Video</strong>
              <button
                type="button"
                className="pp-mob-icon-btn"
                onClick={() => setExportSheetOpen(false)}
                aria-label="Close export"
              >
                <X size={16} />
              </button>
            </div>

            <div className="pp-mob-sheet-body">
              <div className="pp-mob-control-group">
                <span className="pp-mob-sheet-lbl">Format</span>
                <div className="pp-mob-pill-row">
                  {["mp4", "webm", "gif"].map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      className={`pp-mob-chip-btn${exportFormat === fmt ? " is-white" : ""}`}
                      onClick={() => onChangeExportFormat?.(fmt)}
                    >
                      {fmt.toUpperCase()}
                    </button>
                  ))}
                </div>

                <span className="pp-mob-sheet-lbl">Quality</span>
                <div className="pp-mob-pill-row">
                  {EXPORT_RESOLUTIONS.map((r) => {
                    const locked = r.id === "4k" && maxExportResolution !== "4k";
                    return (
                      <button
                        key={r.id}
                        type="button"
                        className={`pp-mob-chip-btn${exportResolution === r.id ? " is-white" : ""}`}
                        onClick={() => {
                          if (locked) {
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
                          onChangeExportResolution?.(r.id);
                        }}
                      >
                        {locked ? `${r.label} (Pro)` : r.label}
                      </button>
                    );
                  })}
                </div>

                {exportFormat !== "gif" && (
                  <>
                    <span className="pp-mob-sheet-lbl">Frame Rate</span>
                    <div className="pp-mob-pill-row">
                      {[30, 60].map((fr) => (
                        <button
                          key={fr}
                          type="button"
                          className={`pp-mob-chip-btn${exportFps === fr ? " is-white" : ""}`}
                          onClick={() => onChangeExportFps?.(fr)}
                        >
                          {fr} fps
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {exporting ? (
                  <button
                    type="button"
                    className="pp-mob-chip-btn"
                    onClick={onCancelExport}
                  >
                    Rendering {exportProgress}% · Tap to Cancel
                  </button>
                ) : (
                  <button
                    type="button"
                    className="pp-mob-export-primary"
                    disabled={clips.length === 0}
                    onClick={() => onExport?.(false)}
                  >
                    <Download size={15} />
                    <span>Render {exportFormat.toUpperCase()} ({aspectId})</span>
                  </button>
                )}

                {exported && !exporting && (
                  <div className="pp-mob-pill-row" style={{ marginTop: 4 }}>
                    <a
                      className="pp-mob-chip-btn is-white"
                      href={exported.url}
                      download={exported.filename}
                    >
                      <Download size={13} />
                      <span>Download ({exported.sizeFormatted})</span>
                    </a>
                    <button
                      type="button"
                      className="pp-mob-chip-btn"
                      onClick={() => {
                        setExportSheetOpen(false);
                        onPublishExported?.();
                      }}
                    >
                      <Send size={13} />
                      <span>Publish</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  className="pp-mob-text-link"
                  onClick={() => {
                    setExportSheetOpen(false);
                    onSwitchToStandardDesktop?.();
                  }}
                >
                  <SlidersHorizontal size={12} />
                  <span>Switch to Standard Desktop Editor</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
