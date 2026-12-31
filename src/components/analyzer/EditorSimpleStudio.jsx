import { useState } from "react";
import {
  ArrowLeftRight,
  Captions,
  Crop,
  Eye,
  EyeOff,
  FileText,
  Film,
  GitBranch,
  Image as ImageIcon,
  Keyboard,
  Layers,
  Loader2,
  Mic,
  MoreHorizontal,
  Music,
  Palette,
  Plus,
  RectangleHorizontal,
  Scissors,
  SlidersHorizontal,
  Square,
  Trash2,
  Type,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import {
  CAPTION_ACCENT_COLORS,
  CAPTION_POSITIONS,
  CAPTION_PRESETS,
  getCaptionPreset,
} from "./captionPresets.js";
import {
  ASPECT_RATIOS,
  FRAMING_MODES,
  MATTE_COLORS,
  VIDEO_LAYOUT_PRESETS,
  normalizeFramingMode,
} from "./videoTransform.js";
import {
  FILTER_PRESETS,
  STICKER_PRESETS,
  TEXT_STYLES,
  TEXT_TEMPLATES,
  TRANSITION_EASINGS,
  TRANSITION_TYPES,
} from "./videoEditorEngine.js";
import { SILENCE_SENSITIVITIES } from "./silenceDetector.js";
import { BEAT_CD_DISCS, renderBeatDiscToFile } from "./sfxSynthesizer.js";
import { formatDuration } from "./videoUtils.js";
import CountUpNumber from "../ui/CountUpNumber.jsx";

const SIMPLE_DOCK_TOOLS = [
  { id: "split", label: "Split", icon: Scissors, immediate: true },
  { id: "captions", label: "Captions", icon: Captions },
  { id: "audio", label: "Audio", icon: Music },
  { id: "text", label: "Text", icon: Type },
  { id: "overlay", label: "Overlay", icon: ImageIcon },
  { id: "ratio", label: "Ratio", icon: RectangleHorizontal },
  { id: "filters", label: "Filters", icon: Palette },
  { id: "ai_cut", label: "AI Cut", icon: Wand2 },
  { id: "more", label: "More", icon: MoreHorizontal },
];

export function EditorBottomDock({ activeTool, clipsCount, onSelectTool }) {
  return (
    <nav className="pp-bottom-dock" aria-label="Editor tools">
      {SIMPLE_DOCK_TOOLS.map((tool) => {
        const Icon = tool.icon;
        const isActive = activeTool === tool.id;
        const disabled = tool.id === "split" && clipsCount === 0;
        return (
          <button
            key={tool.id}
            type="button"
            disabled={disabled}
            aria-pressed={isActive}
            className={`pp-dock-btn${isActive ? " is-active" : ""}`}
            onClick={() => onSelectTool(tool.id)}
          >
            <Icon size={17} strokeWidth={1.65} aria-hidden="true" />
            <span>{tool.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

export function EditorToolSheet({
  activeTool,
  onClose,
  clipsCount = 0,
  selectedClip = null,
  activeSeamClip = null,
  aspectId = "9:16",
  onChangeAspectId,
  showSafeZones = false,
  onToggleSafeZones,
  cropEditMode = false,
  onToggleCropEditMode,
  onUpdateClip,
  // Audio
  musicTrack = null,
  totalDuration = 0,
  autoDucking = true,
  recordingVoiceover = false,
  voiceoverSec = 0,
  onRequestAddMusic,
  onLoadMusicFile,
  onUpdateMusic,
  onRemoveMusic,
  onToggleAutoDucking,
  onStartVoiceover,
  onStopVoiceover,
  // Captions
  autoCaptions,
  captionChunks = [],
  transcriptWords = [],
  aiBusy = "",
  onGenerateAutoCaptions,
  onUpdateAutoCaptions,
  onUpdateTranscriptWord,
  onDeleteTranscriptWord,
  // Text Overlays
  overlays = [],
  selectedOverlay = null,
  onAddOverlay,
  onApplyTextTemplate,
  onSelectOverlay,
  onUpdateOverlay,
  onDeleteOverlay,
  // Overlays & Stickers
  mediaLayers = [],
  selectedLayer = null,
  imageCropLayerId = null,
  onRequestAddImageLayer,
  onRequestAddImageSlide,
  onSelectMediaLayer,
  onUpdateMediaLayer,
  onReorderMediaLayer,
  onToggleLayerCropMode,
  onDeleteMediaLayer,
  stickers = [],
  onAddSticker,
  onDeleteSticker,
  // Filters & Looks
  instantPreview = false,
  onToggleInstantPreview,
  onPreviewColorLook,
  // AI Cut
  silenceSensitivity = "balanced",
  silencePreview = null,
  onChangeSilenceSensitivity,
  onScanSilences,
  onApplySilenceCuts,
  onClearSilencePreview,
  onMakeItShort,
  onOpenEditByText,
  onAutoReframe,
  // More & Transitions
  onApplyTransitionToSeam,
  onClearTransition,
  onApplyTransitionAll,
  onOpenSavedVersions,
  onOpenShortcuts,
  onSwitchToPro,
  onOpenPhoneEditor,
  onSeekTo,
}) {
  const [editingWordId, setEditingWordId] = useState(null);
  const [wordDraft, setWordDraft] = useState("");
  const [shortSec, setShortSec] = useState(30);
  const [loadingBeatId, setLoadingBeatId] = useState("");
  const [showTransitionsSub, setShowTransitionsSub] = useState(false);

  if (!activeTool) return null;

  const toolMeta = SIMPLE_DOCK_TOOLS.find((t) => t.id === activeTool);
  const showTransitionsView =
    activeTool === "transitions" || (activeTool === "more" && showTransitionsSub);
  const titleText = showTransitionsView ? "Transitions" : toolMeta?.label || "Tool";

  const seamTarget = activeSeamClip || selectedClip;
  const activeSeamTr = seamTarget?.transitionIn || {
    type: "none",
    durationSec: 0.45,
    easing: "smooth",
  };

  async function pickBuiltInBeat(disc) {
    setLoadingBeatId(disc.id);
    try {
      const wavFile = await renderBeatDiscToFile(disc.id);
      await onLoadMusicFile?.(wavFile);
    } finally {
      setLoadingBeatId("");
    }
  }

  return (
    <div
      className="pp-tool-sheet-wrap"
      role="dialog"
      aria-label={`${titleText} settings`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pp-tool-sheet">
        <div className="pp-sheet-grab" aria-hidden="true" />
        <div className="pp-sheet-header">
          <strong>{titleText}</strong>
          <div className="pp-sheet-header-right">
            {activeTool === "more" && showTransitionsSub && (
              <button
                type="button"
                className="pp-btn-ghost pp-btn-xs"
                onClick={() => setShowTransitionsSub(false)}
              >
                Back
              </button>
            )}
            <button
              type="button"
              className="pp-icon-btn"
              onClick={onClose}
              aria-label="Close tool sheet"
            >
              <X size={14} strokeWidth={1.8} />
            </button>
          </div>
        </div>

        <div className="pp-sheet-body">
          {/* CAPTIONS SHEET */}
          {activeTool === "captions" && (
            <div className="pp-sheet-stack">
              <div className="pp-autocap-actions">
                <button
                  type="button"
                  className="pp-btn-primary pp-btn-sm pp-btn-full"
                  onClick={onGenerateAutoCaptions}
                  disabled={Boolean(aiBusy) || clipsCount === 0}
                >
                  {aiBusy ? <Loader2 size={13} className="pp-spin" /> : <Wand2 size={13} />}
                  <span>
                    {aiBusy
                      ? "Listening..."
                      : transcriptWords.length > 0
                        ? "Regenerate Auto Captions"
                        : "1-Click Auto Captions"}
                  </span>
                </button>
                {transcriptWords.length > 0 && (
                  <button
                    type="button"
                    className={`pp-btn-ghost pp-btn-sm${autoCaptions?.enabled ? " is-active" : ""}`}
                    onClick={() =>
                      onUpdateAutoCaptions?.({ enabled: !autoCaptions?.enabled }, false)
                    }
                  >
                    {autoCaptions?.enabled ? <Eye size={13} /> : <EyeOff size={13} />}
                    <span>{autoCaptions?.enabled ? "Shown" : "Hidden"}</span>
                  </button>
                )}
              </div>

              <div className="pp-field">
                <span className="pp-label">Caption Style</span>
                <div className="pp-cap-preset-grid">
                  {CAPTION_PRESETS.map((cp) => {
                    const isActive = (autoCaptions?.styleId || "shorts-pop") === cp.id;
                    return (
                      <button
                        key={cp.id}
                        type="button"
                        className={`pp-cap-preset-card${isActive ? " is-active" : ""}`}
                        onClick={() =>
                          onUpdateAutoCaptions?.(
                            {
                              styleId: cp.id,
                              highlightColor: cp.defaultHighlightColor,
                              wordsPerLine: cp.defaultWordsPerLine,
                              uppercase: cp.defaultUppercase,
                              enabled: transcriptWords.length > 0 ? true : Boolean(autoCaptions?.enabled),
                            },
                            false
                          )
                        }
                      >
                        <div
                          className={`pp-cap-preset-swatch is-preset-${cp.id}`}
                          style={{ background: cp.previewBg }}
                          aria-hidden="true"
                        >
                          <span className="pp-cap-sw-base" style={{ color: cp.previewText }}>
                            WORD{" "}
                          </span>
                          <span
                            className="pp-cap-sw-pop"
                            style={{
                              color: cp.id === "shorts-pill" ? "#09090B" : cp.previewAccent,
                              background: cp.id === "shorts-pill" ? cp.previewAccent : "transparent",
                              padding: cp.id === "shorts-pill" ? "0 4px" : 0,
                              borderRadius: 3,
                            }}
                          >
                            POP
                          </span>
                        </div>
                        <div className="pp-cap-preset-meta">
                          <strong>{cp.label}</strong>
                          <span>{cp.desc}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pp-project-row-2">
                <div className="pp-field">
                  <span className="pp-label">Position</span>
                  <div className="pp-pill-group">
                    {CAPTION_POSITIONS.map((pos) => (
                      <button
                        key={pos.id}
                        type="button"
                        className={`pp-view-pill${
                          (autoCaptions?.position || "shorts-safe") === pos.id ? " is-active" : ""
                        }`}
                        onClick={() => onUpdateAutoCaptions?.({ position: pos.id }, false)}
                      >
                        {pos.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pp-field">
                  <span className="pp-label">Highlight Color</span>
                  <div className="pp-cap-color-row">
                    {CAPTION_ACCENT_COLORS.map((c) => {
                      const active =
                        (autoCaptions?.highlightColor ||
                          getCaptionPreset(autoCaptions?.styleId).defaultHighlightColor) === c.hex;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          className={`pp-cap-color-dot${active ? " is-active" : ""}`}
                          style={{ backgroundColor: c.hex }}
                          title={c.label}
                          aria-label={c.label}
                          onClick={() => onUpdateAutoCaptions?.({ highlightColor: c.hex }, false)}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>

              {captionChunks.length > 0 && (
                <div className="pp-field">
                  <span className="pp-label">Tap any word to fix spelling</span>
                  <div className="pp-word-fixer-list">
                    {captionChunks.map((chunk) => (
                      <div key={chunk.id} className="pp-word-fixer-chunk">
                        <button
                          type="button"
                          className="pp-word-fixer-time"
                          onClick={() => onSeekTo?.(chunk.start)}
                        >
                          {formatDuration(chunk.start)}
                        </button>
                        <div className="pp-word-fixer-words">
                          {chunk.words.map((w) =>
                            editingWordId === w.id ? (
                              <input
                                key={w.id}
                                type="text"
                                className="pp-word-inline-input"
                                autoFocus
                                value={wordDraft}
                                onChange={(e) => setWordDraft(e.target.value)}
                                onBlur={() => {
                                  if (wordDraft.trim() && wordDraft.trim() !== w.word) {
                                    onUpdateTranscriptWord?.(w.id, wordDraft.trim());
                                  }
                                  setEditingWordId(null);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    if (wordDraft.trim() && wordDraft.trim() !== w.word) {
                                      onUpdateTranscriptWord?.(w.id, wordDraft.trim());
                                    }
                                    setEditingWordId(null);
                                  }
                                  if (e.key === "Escape") setEditingWordId(null);
                                }}
                              />
                            ) : (
                              <span key={w.id} className="pp-word-chip-wrap">
                                <button
                                  type="button"
                                  className="pp-word-chip-btn"
                                  onClick={() => {
                                    setEditingWordId(w.id);
                                    setWordDraft(w.word);
                                    onSeekTo?.(w.start);
                                  }}
                                >
                                  {w.word}
                                </button>
                                <button
                                  type="button"
                                  className="pp-word-chip-x"
                                  onClick={() => onDeleteTranscriptWord?.(w.id)}
                                  aria-label={`Remove ${w.word}`}
                                >
                                  <X size={9} strokeWidth={2.2} />
                                </button>
                              </span>
                            )
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* AUDIO SHEET */}
          {activeTool === "audio" && (
            <div className="pp-sheet-stack">
              <button
                type="button"
                className="pp-upload-mp3-btn pp-btn-full"
                onClick={onRequestAddMusic}
              >
                <Upload size={15} strokeWidth={1.7} />
                <span>{musicTrack ? "Replace MP3 / WAV" : "Upload MP3 / WAV"}</span>
              </button>

              <div className="pp-field">
                <span className="pp-label">Built-In Creator Beats</span>
                <div className="pp-beats-list is-sheet">
                  {BEAT_CD_DISCS.map((disc) => (
                    <button
                      key={disc.id}
                      type="button"
                      className="pp-beat-row-btn"
                      onClick={() => pickBuiltInBeat(disc)}
                      disabled={Boolean(loadingBeatId)}
                    >
                      <Music size={13} strokeWidth={1.6} />
                      <span>{loadingBeatId === disc.id ? "Generating..." : disc.title}</span>
                      <small>{disc.bpm} BPM</small>
                    </button>
                  ))}
                </div>
              </div>

              {/* CLIP AUDIO CARD (Independent from Music/Audio Track) */}
              {selectedClip && selectedClip.mediaType !== "image" && (
                <div className="pp-music-track-box">
                  <div className="pp-music-track-head">
                    <div className="pp-music-track-meta">
                      <strong>Clip Audio</strong>
                      <small>{selectedClip.name || "Selected video"}</small>
                    </div>
                    <button
                      type="button"
                      className={`pp-btn-ghost pp-btn-xs${selectedClip.muted ? " is-active" : ""}`}
                      onClick={() =>
                        onUpdateClip?.({ muted: !selectedClip.muted }, false)
                      }
                      aria-pressed={Boolean(selectedClip.muted)}
                      title="Mute or unmute only this video clip's audio (music stays untouched)"
                    >
                      {selectedClip.muted ? (
                        <>
                          <VolumeX size={12} aria-hidden="true" />
                          <span>Clip Audio Off</span>
                        </>
                      ) : (
                        <>
                          <Volume2 size={12} aria-hidden="true" />
                          <span>Turn Off Clip Audio</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="pp-field">
                    <div className="pp-field-header">
                      <span className="pp-label">Clip Volume</span>
                      <span className="pp-optional-badge">
                        {selectedClip.muted ? "Muted" : `${Math.round((selectedClip.volume ?? 1) * 100)}%`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={150}
                      step={5}
                      disabled={Boolean(selectedClip.muted)}
                      value={Math.round((selectedClip.volume ?? 1) * 100)}
                      onChange={(e) =>
                        onUpdateClip?.({ volume: Number(e.target.value) / 100, muted: false }, true)
                      }
                    />
                  </div>

                  <div className="pp-project-row-2">
                    <div className="pp-field">
                      <span className="pp-label">
                        Clip Fade In ({(selectedClip.audioFadeInSec ?? 0).toFixed(1)}s)
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={3}
                        step={0.2}
                        disabled={Boolean(selectedClip.muted)}
                        value={selectedClip.audioFadeInSec ?? 0}
                        onChange={(e) =>
                          onUpdateClip?.({ audioFadeInSec: Number(e.target.value) }, true)
                        }
                      />
                    </div>
                    <div className="pp-field">
                      <span className="pp-label">
                        Clip Fade Out ({(selectedClip.audioFadeOutSec ?? 0).toFixed(1)}s)
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={3}
                        step={0.2}
                        disabled={Boolean(selectedClip.muted)}
                        value={selectedClip.audioFadeOutSec ?? 0}
                        onChange={(e) =>
                          onUpdateClip?.({ audioFadeOutSec: Number(e.target.value) }, true)
                        }
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* MUSIC / AUDIO TRACK CARD (Independent from Clip Audio) */}
              {musicTrack && (
                <div className="pp-music-track-box">
                  <div className="pp-music-track-head">
                    <div className="pp-music-track-meta">
                      <strong>{musicTrack.name}</strong>
                      <small>{formatDuration(musicTrack.duration)}</small>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <button
                        type="button"
                        className={`pp-btn-ghost pp-btn-xs${musicTrack.muted ? " is-active" : ""}`}
                        onClick={() =>
                          onUpdateMusic?.({ muted: !musicTrack.muted }, false)
                        }
                        aria-pressed={Boolean(musicTrack.muted)}
                        title="Mute or unmute only this audio track (clip audio stays untouched)"
                      >
                        {musicTrack.muted ? (
                          <>
                            <VolumeX size={12} aria-hidden="true" />
                            <span>Audio Off</span>
                          </>
                        ) : (
                          <>
                            <Volume2 size={12} aria-hidden="true" />
                            <span>Turn Off Audio</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        className="pp-corner-x"
                        onClick={onRemoveMusic}
                        aria-label="Remove music track"
                        title="Remove track"
                      >
                        <X size={11} strokeWidth={2.2} />
                      </button>
                    </div>
                  </div>
                  <div className="pp-field">
                    <div className="pp-field-header">
                      <span className="pp-label">Audio Track Volume</span>
                      <span className="pp-optional-badge">
                        {musicTrack.muted ? "Muted" : `${Math.round((musicTrack.volume ?? 0.35) * 100)}%`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      disabled={Boolean(musicTrack.muted)}
                      value={Math.round((musicTrack.volume ?? 0.35) * 100)}
                      onChange={(e) =>
                        onUpdateMusic?.({ volume: Number(e.target.value) / 100, muted: false }, true)
                      }
                    />
                  </div>
                  <div className="pp-project-row-2">
                    <div className="pp-field">
                      <span className="pp-label">Fade In ({(musicTrack.fadeInSec ?? 0).toFixed(1)}s)</span>
                      <input
                        type="range"
                        min={0}
                        max={4}
                        step={0.2}
                        disabled={Boolean(musicTrack.muted)}
                        value={musicTrack.fadeInSec ?? 0}
                        onChange={(e) =>
                          onUpdateMusic?.({ fadeInSec: Number(e.target.value) }, true)
                        }
                      />
                    </div>
                    <div className="pp-field">
                      <span className="pp-label">Fade Out ({(musicTrack.fadeOutSec ?? 0).toFixed(1)}s)</span>
                      <input
                        type="range"
                        min={0}
                        max={4}
                        step={0.2}
                        disabled={Boolean(musicTrack.muted)}
                        value={musicTrack.fadeOutSec ?? 0}
                        onChange={(e) =>
                          onUpdateMusic?.({ fadeOutSec: Number(e.target.value) }, true)
                        }
                      />
                    </div>
                  </div>
                  <label className="pp-clipper-loop-check">
                    <input
                      type="checkbox"
                      checked={Boolean(autoDucking)}
                      onChange={(e) => onToggleAutoDucking?.(e.target.checked)}
                    />
                    <span>Lower Music When Speaking</span>
                  </label>
                </div>
              )}

              {recordingVoiceover ? (
                <button
                  type="button"
                  className="pp-btn-primary pp-btn-sm pp-btn-full"
                  onClick={onStopVoiceover}
                >
                  <Square size={12} />
                  <span>Stop Recording ({voiceoverSec}s)</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-sm pp-btn-full"
                  onClick={onStartVoiceover}
                >
                  <Mic size={13} />
                  <span>Record Voiceover</span>
                </button>
              )}
            </div>
          )}

          {/* TEXT SHEET */}
          {activeTool === "text" && (
            <div className="pp-sheet-stack">
              <button
                type="button"
                className="pp-btn-primary pp-btn-sm pp-btn-full"
                onClick={() => onAddOverlay?.()}
              >
                <Plus size={13} />
                <span>Add Text</span>
              </button>

              <div className="pp-pill-group">
                {TEXT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className="pp-view-pill"
                    onClick={() => onApplyTextTemplate?.(tpl)}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>

              {overlays.length > 0 && (
                <div className="pp-overlay-list">
                  {overlays.map((ov, idx) => (
                    <div
                      key={ov.id}
                      className={`pp-overlay-pill-row${
                        selectedOverlay?.id === ov.id ? " is-active" : ""
                      }`}
                    >
                      <button
                        type="button"
                        className="pp-overlay-select-btn"
                        onClick={() => {
                          onSelectOverlay?.(ov.id);
                          onSeekTo?.(ov.startSec);
                        }}
                      >
                        <span>
                          #{idx + 1}: {ov.text || "(empty)"}
                        </span>
                        <span className="pp-optional-badge">
                          {ov.startSec}s–{ov.endSec}s
                        </span>
                      </button>
                      <button
                        type="button"
                        className="pp-corner-x"
                        onClick={() => onDeleteOverlay?.(ov.id)}
                        aria-label="Delete text"
                      >
                        <X size={10} strokeWidth={2.2} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {selectedOverlay && (
                <div className="pp-overlay-editor">
                  <textarea
                    rows={2}
                    className="pp-textarea pp-textarea-compact"
                    placeholder="Type overlay text..."
                    value={selectedOverlay.text}
                    onChange={(e) => onUpdateOverlay?.({ text: e.target.value }, true)}
                  />
                  {/* Smooth Timeline Position & Duration Sliders for Text Box */}
                  <div className="pp-field">
                    <div className="pp-field-header">
                      <span className="pp-label">Slide on Timeline</span>
                      <span className="pp-optional-badge">
                        {(selectedOverlay.startSec ?? 0).toFixed(1)}s – {(selectedOverlay.endSec ?? 3).toFixed(1)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0.5, Number((totalDuration - Math.max(0.4, (selectedOverlay.endSec ?? 3) - (selectedOverlay.startSec ?? 0))).toFixed(1)))}
                      step={0.1}
                      value={selectedOverlay.startSec ?? 0}
                      onChange={(e) => {
                        const dur = Math.max(0.4, (selectedOverlay.endSec ?? 3) - (selectedOverlay.startSec ?? 0));
                        const nextStart = Number(e.target.value);
                        const nextEnd = Number(Math.min(Math.max(totalDuration, nextStart + dur), nextStart + dur).toFixed(1));
                        onUpdateOverlay?.({ startSec: nextStart, endSec: nextEnd }, true);
                        onSeekTo?.(nextStart);
                      }}
                    />
                  </div>
                  <div className="pp-field">
                    <div className="pp-field-header">
                      <span className="pp-label">Text Duration</span>
                      <span className="pp-optional-badge">
                        {Math.max(0.4, (selectedOverlay.endSec ?? 3) - (selectedOverlay.startSec ?? 0)).toFixed(1)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.4}
                      max={Math.max(1, Number(Math.min(totalDuration || 10, 30).toFixed(1)))}
                      step={0.1}
                      value={Math.max(0.4, (selectedOverlay.endSec ?? 3) - (selectedOverlay.startSec ?? 0))}
                      onChange={(e) => {
                        const nextDur = Number(e.target.value);
                        const s = selectedOverlay.startSec ?? 0;
                        const nextEnd = Number(Math.min(totalDuration || s + nextDur, s + nextDur).toFixed(1));
                        onUpdateOverlay?.({ endSec: Math.max(s + 0.4, nextEnd) }, true);
                      }}
                    />
                  </div>
                  <div className="pp-project-row-2">
                    <div className="pp-field">
                      <span className="pp-label">Start</span>
                      <input
                        type="number"
                        step="0.2"
                        min="0"
                        max={totalDuration}
                        className="pp-input pp-input-xs"
                        value={selectedOverlay.startSec}
                        onChange={(e) =>
                          onUpdateOverlay?.({ startSec: Number(e.target.value) }, true)
                        }
                      />
                    </div>
                    <div className="pp-field">
                      <span className="pp-label">End</span>
                      <input
                        type="number"
                        step="0.2"
                        min="0.4"
                        max={totalDuration + 10}
                        className="pp-input pp-input-xs"
                        value={selectedOverlay.endSec}
                        onChange={(e) =>
                          onUpdateOverlay?.({ endSec: Number(e.target.value) }, true)
                        }
                      />
                    </div>
                  </div>
                  <div className="pp-pill-group">
                    {TEXT_STYLES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        className={`pp-view-pill${
                          selectedOverlay.style === st.id ? " is-active" : ""
                        }`}
                        onClick={() =>
                          onUpdateOverlay?.(
                            { style: st.id, textColor: st.id === "pill" ? "#09090b" : "#ffffff" },
                            false
                          )
                        }
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-xs is-danger-text"
                    onClick={() => onDeleteOverlay?.(selectedOverlay.id)}
                  >
                    <Trash2 size={12} />
                    <span>Delete Selected Text</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* OVERLAY SHEET (Images Over/Behind Video, Image Slides & Stickers) */}
          {activeTool === "overlay" && (
            <div className="pp-sheet-stack">
              <div className="pp-pill-group">
                <button
                  type="button"
                  className="pp-btn-primary pp-btn-sm"
                  onClick={() => onRequestAddImageLayer?.("overlay")}
                >
                  <Plus size={12} />
                  <span>Over Video</span>
                </button>
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-sm"
                  onClick={() => onRequestAddImageLayer?.("background")}
                >
                  <ImageIcon size={12} />
                  <span>Behind Video</span>
                </button>
                {onRequestAddImageSlide && (
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-sm"
                    onClick={() => onRequestAddImageSlide?.()}
                  >
                    <Film size={12} />
                    <span>Image Slide</span>
                  </button>
                )}
              </div>

              {selectedClip && (
                <div className="pp-field">
                  <span className="pp-label">Video Frame Layout</span>
                  <div className="pp-pill-group">
                    {VIDEO_LAYOUT_PRESETS.map((lp) => (
                      <button
                        key={lp.id}
                        type="button"
                        className={`pp-view-pill${
                          (selectedClip.videoLayout || "full") === lp.id ? " is-active" : ""
                        }`}
                        onClick={() =>
                          onUpdateClip?.(
                            { videoLayout: lp.id, videoCornerRadius: lp.radius },
                            false
                          )
                        }
                      >
                        {lp.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {mediaLayers.length > 0 && (
                <div className="pp-overlay-list">
                  {mediaLayers.map((layer) => (
                    <div
                      key={layer.id}
                      className={`pp-overlay-pill-row${
                        selectedLayer?.id === layer.id ? " is-active" : ""
                      }`}
                    >
                      <button
                        type="button"
                        className="pp-overlay-select-btn"
                        onClick={() => {
                          onSelectMediaLayer?.(layer.id);
                          onSeekTo?.(layer.startSec ?? 0);
                        }}
                      >
                        <span>
                          {layer.role === "background" ? "Behind" : "Over"} · {layer.name}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="pp-corner-x"
                        onClick={() => onDeleteMediaLayer?.(layer.id)}
                        aria-label={`Remove ${layer.name}`}
                      >
                        <X size={10} strokeWidth={2.2} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {selectedLayer && (
                <div className="pp-overlay-editor">
                  <div className="pp-pill-group">
                    <button
                      type="button"
                      className="pp-btn-ghost pp-btn-xs"
                      onClick={() =>
                        onUpdateMediaLayer?.(
                          selectedLayer.id,
                          {
                            role: selectedLayer.role === "background" ? "overlay" : "background",
                            zIndex: selectedLayer.role === "background" ? 10 : 1,
                          },
                          false
                        )
                      }
                    >
                      <Layers size={12} />
                      <span>
                        {selectedLayer.role === "background" ? "Over Video" : "Behind Video"}
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`pp-btn-xs ${
                        imageCropLayerId === selectedLayer.id ? "pp-btn-primary" : "pp-btn-ghost"
                      }`}
                      onClick={() => onToggleLayerCropMode?.(selectedLayer.id)}
                    >
                      <Crop size={12} />
                      <span>{imageCropLayerId === selectedLayer.id ? "Done Crop" : "Crop Image"}</span>
                    </button>
                    <button
                      type="button"
                      className="pp-btn-ghost pp-btn-xs"
                      onClick={() =>
                        onUpdateMediaLayer?.(
                          selectedLayer.id,
                          {
                            xPct: 50,
                            yPct: 50,
                            scale: 1,
                            rotation: 0,
                            crop: { x: 0, y: 0, width: 1, height: 1 },
                          },
                          false
                        )
                      }
                    >
                      <span>Reset</span>
                    </button>
                    {onReorderMediaLayer && (
                      <>
                        <button
                          type="button"
                          className="pp-btn-ghost pp-btn-xs"
                          onClick={() => onReorderMediaLayer(selectedLayer.id, 1)}
                          title="Bring forward"
                        >
                          Up
                        </button>
                        <button
                          type="button"
                          className="pp-btn-ghost pp-btn-xs"
                          onClick={() => onReorderMediaLayer(selectedLayer.id, -1)}
                          title="Send backward"
                        >
                          Down
                        </button>
                      </>
                    )}
                  </div>
                  <div className="pp-project-row-2">
                    <div className="pp-field">
                      <span className="pp-label">Scale ({Math.round((selectedLayer.scale ?? 1) * 100)}%)</span>
                      <input
                        type="range"
                        min={10}
                        max={400}
                        value={Math.round((selectedLayer.scale ?? 1) * 100)}
                        onChange={(e) =>
                          onUpdateMediaLayer?.(
                            selectedLayer.id,
                            { scale: Number(e.target.value) / 100 },
                            true
                          )
                        }
                      />
                    </div>
                    <div className="pp-field">
                      <span className="pp-label">Opacity ({Math.round((selectedLayer.opacity ?? 1) * 100)}%)</span>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        value={Math.round((selectedLayer.opacity ?? 1) * 100)}
                        onChange={(e) =>
                          onUpdateMediaLayer?.(
                            selectedLayer.id,
                            { opacity: Number(e.target.value) / 100 },
                            true
                          )
                        }
                      />
                    </div>
                  </div>
                  {selectedLayer.role !== "background" && (
                    <div className="pp-project-row-2">
                      <div className="pp-field">
                        <span className="pp-label">Radius ({Math.round(selectedLayer.borderRadius ?? 8)}%)</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(selectedLayer.borderRadius ?? 8)}
                          onChange={(e) =>
                            onUpdateMediaLayer?.(
                              selectedLayer.id,
                              { borderRadius: Number(e.target.value) },
                              true
                            )
                          }
                        />
                      </div>
                      <label className="pp-clipper-loop-check">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedLayer.shadow)}
                          onChange={(e) =>
                            onUpdateMediaLayer?.(
                              selectedLayer.id,
                              { shadow: e.target.checked },
                              false
                            )
                          }
                        />
                        <span>Soft Shadow</span>
                      </label>
                    </div>
                  )}
                </div>
              )}

              <div className="pp-field">
                <span className="pp-label">Add Sticker</span>
                <div className="pp-sticker-grid">
                  {STICKER_PRESETS.slice(0, 6).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      className="pp-sticker-chip"
                      onClick={() => onAddSticker?.(st)}
                    >
                      <span>{st.glyph}</span>
                      <small>{st.label}</small>
                    </button>
                  ))}
                </div>
              </div>

              {stickers.length > 0 && (
                <div className="pp-overlay-list">
                  {stickers.map((st) => (
                    <div key={st.id} className="pp-overlay-pill-row">
                      <span className="pp-overlay-select-btn">
                        {st.glyph} {st.label}
                      </span>
                      <button
                        type="button"
                        className="pp-corner-x"
                        onClick={() => onDeleteSticker?.(st.id)}
                        aria-label={`Remove ${st.label}`}
                      >
                        <X size={10} strokeWidth={2.2} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* RATIO & CROP SHEET (Strictly separated: Project Ratio + Fit/Fill vs Per-Item Crop) */}
          {activeTool === "ratio" && (
            <div className="pp-sheet-stack">
              <div className="pp-field">
                <span className="pp-label">Canvas Ratio (Project Frame)</span>
                <div className="pp-pill-group">
                  {ASPECT_RATIOS.map((ar) => (
                    <button
                      key={ar.id}
                      type="button"
                      className={`pp-view-pill${aspectId === ar.id ? " is-active" : ""}`}
                      onClick={() => onChangeAspectId?.(ar.id)}
                    >
                      {ar.label}
                    </button>
                  ))}
                </div>
              </div>

              {selectedClip && (
                <>
                  <div className="pp-field">
                    <span className="pp-label">Fit or Fill Inside Canvas</span>
                    <div className="pp-pill-group">
                      {FRAMING_MODES.map((m) => {
                        const active =
                          normalizeFramingMode(selectedClip.framingMode || selectedClip.fitMode) ===
                          m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            className={`pp-view-pill${active ? " is-active" : ""}`}
                            onClick={() =>
                              onUpdateClip?.(
                                {
                                  framingMode: m.id,
                                  fitMode:
                                    m.id === "fit-blur"
                                      ? "blur"
                                      : m.id === "fit-matte"
                                        ? "fit"
                                        : "crop",
                                },
                                false
                              )
                            }
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {normalizeFramingMode(selectedClip.framingMode || selectedClip.fitMode) ===
                    "fit-matte" && (
                    <div className="pp-cap-color-row">
                      {MATTE_COLORS.map((mc) => (
                        <button
                          key={mc.id}
                          type="button"
                          className={`pp-cap-color-dot${
                            (selectedClip.matteColor || "#0F0F10") === mc.hex ? " is-active" : ""
                          }`}
                          style={{ backgroundColor: mc.hex }}
                          title={mc.label}
                          onClick={() => onUpdateClip?.({ matteColor: mc.hex }, false)}
                        />
                      ))}
                    </div>
                  )}

                  {selectedClip.mediaType === "image" && (
                    <div className="pp-project-row-2">
                      <div className="pp-field">
                        <span className="pp-label">
                          Slide Hold ({Number((selectedClip.trimEnd ?? 3) - (selectedClip.trimStart ?? 0)).toFixed(1)}s)
                        </span>
                        <input
                          type="range"
                          min={0.5}
                          max={20}
                          step={0.5}
                          value={Math.max(0.5, Number((selectedClip.trimEnd ?? 3) - (selectedClip.trimStart ?? 0)))}
                          onChange={(e) => {
                            const dur = Number(e.target.value);
                            onUpdateClip?.({ trimStart: 0, trimEnd: dur, imageDuration: dur }, true);
                          }}
                        />
                      </div>
                      <div className="pp-field">
                        <span className="pp-label">Slide Motion</span>
                        <div className="pp-pill-group">
                          {[
                            { id: "none", label: "Still" },
                            { id: "zoom-in", label: "Zoom In" },
                            { id: "zoom-out", label: "Zoom Out" },
                          ].map((mo) => (
                            <button
                              key={mo.id}
                              type="button"
                              className={`pp-view-pill${
                                (selectedClip.imageMotion || "none") === mo.id ? " is-active" : ""
                              }`}
                              onClick={() => onUpdateClip?.({ imageMotion: mo.id }, false)}
                            >
                              {mo.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="pp-field">
                    <span className="pp-label">
                      Crop This {selectedClip.mediaType === "image" ? "Image" : "Video"} (Edges Only)
                    </span>
                    <div className="pp-editor-clip-btns">
                      <button
                        type="button"
                        className={`pp-btn-sm ${cropEditMode ? "pp-btn-primary" : "pp-btn-ghost"}`}
                        onClick={() => onToggleCropEditMode?.(!cropEditMode)}
                      >
                        <Crop size={12} />
                        <span>{cropEditMode ? "Done Cropping" : "Crop Item"}</span>
                      </button>
                      <button
                        type="button"
                        className="pp-btn-ghost pp-btn-sm"
                        onClick={() =>
                          onUpdateClip?.(
                            {
                              videoCrop: { x: 0, y: 0, width: 1, height: 1, aspectPreset: "free" },
                              cropLeft: 0,
                              cropRight: 0,
                              cropTop: 0,
                              cropBottom: 0,
                            },
                            false
                          )
                        }
                      >
                        Reset Crop
                      </button>
                    </div>
                  </div>
                </>
              )}

              {(aspectId === "9:16" || aspectId === "4:5") && (
                <label className="pp-clipper-loop-check">
                  <input
                    type="checkbox"
                    checked={Boolean(showSafeZones)}
                    onChange={() => onToggleSafeZones?.()}
                  />
                  <span>Show Shorts / Reels Safe Area Guide</span>
                </label>
              )}
            </div>
          )}

          {/* FILTERS SHEET */}
          {activeTool === "filters" && (
            <div className="pp-sheet-stack">
              <div className="pp-field-header">
                <span className="pp-label">Color Looks</span>
                <label className="pp-clap-instant-check">
                  <input
                    type="checkbox"
                    checked={Boolean(instantPreview)}
                    onChange={(e) => onToggleInstantPreview?.(e.target.checked)}
                  />
                  <span>Instant apply</span>
                </label>
              </div>
              <div className="pp-look-grid">
                {FILTER_PRESETS.map((fp) => (
                  <button
                    key={fp.id}
                    type="button"
                    className={`pp-look-card${
                      selectedClip?.filterPreset === fp.id ? " is-active" : ""
                    }`}
                    onClick={() =>
                      onPreviewColorLook?.({
                        kind: "look",
                        id: fp.id,
                        label: fp.label,
                        patch: {
                          filterPreset: fp.id,
                          brightness: fp.brightness,
                          contrast: fp.contrast,
                          saturate: fp.saturate,
                          warmth: fp.warmth ?? 0,
                          hue: fp.hue ?? 0,
                        },
                      })
                    }
                  >
                    <span
                      className="pp-look-chip"
                      style={{
                        filter: `brightness(${fp.brightness}%) contrast(${fp.contrast}%) saturate(${fp.saturate}%) sepia(${fp.sepia || 0}%) hue-rotate(${fp.hue || 0}deg)`,
                      }}
                    />
                    <strong>{fp.label}</strong>
                  </button>
                ))}
              </div>

              {selectedClip && (
                <div className="pp-project-row-2">
                  <div className="pp-field">
                    <span className="pp-label">Brightness ({Math.round(selectedClip.brightness ?? 100)}%)</span>
                    <input
                      type="range"
                      min={60}
                      max={150}
                      value={selectedClip.brightness ?? 100}
                      onChange={(e) =>
                        onUpdateClip?.({ brightness: Number(e.target.value) }, true)
                      }
                    />
                  </div>
                  <div className="pp-field">
                    <span className="pp-label">Contrast ({Math.round(selectedClip.contrast ?? 100)}%)</span>
                    <input
                      type="range"
                      min={60}
                      max={160}
                      value={selectedClip.contrast ?? 100}
                      onChange={(e) =>
                        onUpdateClip?.({ contrast: Number(e.target.value) }, true)
                      }
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* AI CUT SHEET */}
          {activeTool === "ai_cut" && (
            <div className="pp-sheet-stack">
              <div className="pp-ai-tool-group">
                <span className="pp-label">Cut Quiet Pauses</span>
                <div className="pp-pill-group">
                  {SILENCE_SENSITIVITIES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={`pp-view-pill${
                        silenceSensitivity === s.id ? " is-active" : ""
                      }`}
                      onClick={() => onChangeSilenceSensitivity?.(s.id)}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="pp-btn-primary pp-btn-sm pp-btn-full"
                  onClick={() => onScanSilences?.(silenceSensitivity)}
                  disabled={Boolean(aiBusy) || clipsCount === 0}
                >
                  <Scissors size={13} />
                  <span>Find Quiet Pauses</span>
                </button>
                {silencePreview && (
                  <div className="pp-silence-preview-box">
                    <span className="pp-silence-preview-msg">
                      {silencePreview.pauseCount > 0 ? (
                        <>
                          Found {silencePreview.pauseCount} quiet pause
                          {silencePreview.pauseCount > 1 ? "s" : ""} · Saves{" "}
                          <CountUpNumber
                            value={silencePreview.savedSec}
                            decimals={1}
                            suffix="s"
                          />
                        </>
                      ) : (
                        "No removable quiet pauses found."
                      )}
                    </span>
                    {silencePreview.pauseCount > 0 && (
                      <div className="pp-silence-preview-actions">
                        <button
                          type="button"
                          className="pp-btn-primary pp-btn-xs"
                          onClick={onApplySilenceCuts}
                        >
                          Cut Pauses
                        </button>
                        <button
                          type="button"
                          className="pp-btn-ghost pp-btn-xs"
                          onClick={onClearSilencePreview}
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="pp-ai-tool-group">
                <span className="pp-label">Find Best Moments</span>
                <div className="pp-pill-group">
                  {[15, 30, 60].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      className={`pp-view-pill${shortSec === sec ? " is-active" : ""}`}
                      onClick={() => setShortSec(sec)}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-sm pp-btn-full"
                  onClick={() => onMakeItShort?.(shortSec)}
                  disabled={Boolean(aiBusy) || clipsCount === 0}
                >
                  <Zap size={13} />
                  <span>Create {shortSec}s Highlight</span>
                </button>
              </div>

              <div className="pp-project-row-2">
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-sm"
                  onClick={onOpenEditByText}
                  disabled={clipsCount === 0}
                >
                  <FileText size={13} />
                  <span>Edit by Text</span>
                </button>
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-sm"
                  onClick={() => onAutoReframe?.("9:16")}
                  disabled={Boolean(aiBusy) || clipsCount === 0}
                >
                  <Film size={13} />
                  <span>Follow Subject</span>
                </button>
              </div>
            </div>
          )}

          {/* MORE SHEET (Saved Versions, Transitions, Safe Zones, Shortcuts, Pro Studio) */}
          {activeTool === "more" && !showTransitionsSub && (
            <div className="pp-sheet-stack">
              <button
                type="button"
                className="pp-ai-action-card"
                onClick={() => {
                  onClose();
                  onOpenSavedVersions?.();
                }}
              >
                <GitBranch size={15} />
                <div>
                  <strong>Saved Versions</strong>
                  <span>Save copies &amp; compare edits</span>
                </div>
              </button>

              <button
                type="button"
                className="pp-ai-action-card"
                onClick={() => setShowTransitionsSub(true)}
              >
                <ArrowLeftRight size={15} />
                <div>
                  <strong>Cut Transitions</strong>
                  <span>Blend between adjacent clips</span>
                </div>
              </button>

              <button
                type="button"
                className="pp-ai-action-card"
                onClick={() => onToggleSafeZones?.()}
              >
                <Eye size={15} />
                <div>
                  <strong>Safe Area Guide ({showSafeZones ? "On" : "Off"})</strong>
                  <span>Preview Reels &amp; Shorts UI margins</span>
                </div>
              </button>

              <button
                type="button"
                className="pp-ai-action-card"
                onClick={() => {
                  onClose();
                  onOpenShortcuts?.();
                }}
              >
                <Keyboard size={15} />
                <div>
                  <strong>Keyboard Shortcuts</strong>
                  <span>Press ? anytime</span>
                </div>
              </button>

              <button
                type="button"
                className="pp-ai-action-card"
                onClick={() => {
                  onClose();
                  onSwitchToPro?.();
                }}
              >
                <SlidersHorizontal size={15} />
                <div>
                  <strong>Pro Studio View</strong>
                  <span>Open full multi-panel desktop layout</span>
                </div>
              </button>

              {onOpenPhoneEditor && (
                <button
                  type="button"
                  className="pp-ai-action-card"
                  onClick={() => {
                    onClose();
                    onOpenPhoneEditor();
                  }}
                >
                  <Film size={15} />
                  <div>
                    <strong>Switch to Phone Editor</strong>
                    <span>True-black full-screen vertical studio</span>
                  </div>
                </button>
              )}
            </div>
          )}

          {showTransitionsView && (
            <div className="pp-sheet-stack">
              <div className="pp-field">
                <div className="pp-field-header">
                  <span className="pp-label">Duration</span>
                  <span className="pp-optional-badge">
                    {(activeSeamTr.durationSec ?? 0.45).toFixed(2)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={2.0}
                  step={0.05}
                  value={activeSeamTr.durationSec ?? 0.45}
                  onChange={(e) =>
                    onApplyTransitionToSeam?.(seamTarget?.id, {
                      type: activeSeamTr.type && activeSeamTr.type !== "none" ? activeSeamTr.type : "crossfade",
                      durationSec: Number(e.target.value),
                      easing: activeSeamTr.easing || "smooth",
                      audioCrossfade: true,
                    })
                  }
                />
              </div>
              <div className="pp-pill-group">
                {TRANSITION_EASINGS.map((ez) => (
                  <button
                    key={ez.id}
                    type="button"
                    className={`pp-view-pill${
                      (activeSeamTr.easing || "smooth") === ez.id ? " is-active" : ""
                    }`}
                    onClick={() =>
                      onApplyTransitionToSeam?.(seamTarget?.id, {
                        type: activeSeamTr.type && activeSeamTr.type !== "none" ? activeSeamTr.type : "crossfade",
                        durationSec: activeSeamTr.durationSec ?? 0.45,
                        easing: ez.id,
                        audioCrossfade: true,
                      })
                    }
                  >
                    {ez.label}
                  </button>
                ))}
              </div>
              <div className="pp-tr-swatch-grid">
                {TRANSITION_TYPES.map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    className={`pp-tr-swatch-card${activeSeamTr.type === tr.id ? " is-active" : ""}`}
                    disabled={clipsCount < 2}
                    onClick={() =>
                      onApplyTransitionToSeam?.(seamTarget?.id, {
                        type: tr.id,
                        durationSec: activeSeamTr.durationSec ?? 0.45,
                        easing: activeSeamTr.easing || "smooth",
                        audioCrossfade: true,
                      })
                    }
                  >
                    <div className={`pp-tr-mini-stage is-${tr.id}`} aria-hidden="true">
                      <span className="pp-tr-card-a">A</span>
                      <span className="pp-tr-card-b">B</span>
                    </div>
                    <strong>{tr.label}</strong>
                  </button>
                ))}
              </div>
              {clipsCount > 1 && activeSeamTr.type !== "none" && (
                <div className="pp-project-row-2">
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-sm"
                    onClick={() =>
                      onApplyTransitionAll?.({
                        type: activeSeamTr.type,
                        durationSec: activeSeamTr.durationSec ?? 0.45,
                        easing: activeSeamTr.easing || "smooth",
                        audioCrossfade: true,
                      })
                    }
                  >
                    Apply to All Cuts
                  </button>
                  {onClearTransition && (
                    <button
                      type="button"
                      className="pp-btn-ghost pp-btn-sm is-danger-text"
                      onClick={() => onClearTransition?.(seamTarget?.id)}
                    >
                      Remove
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
