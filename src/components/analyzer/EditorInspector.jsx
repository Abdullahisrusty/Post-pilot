import { useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Captions,
  ChevronDown,
  ChevronRight,
  Copy,
  Crop,
  Crosshair,
  Diamond,
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal,
  FlipVertical,
  Image as ImageIcon,
  Languages,
  Layers,
  Loader2,
  Mic,
  Music,
  Pipette,
  Plus,
  Rewind,
  Scissors,
  Sliders,
  Snowflake,
  Sparkles,
  Square,
  Sticker,
  Trash2,
  Type,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from "lucide-react";
import {
  CAPTION_ACCENT_COLORS,
  CAPTION_POSITIONS,
  CAPTION_PRESETS,
  getCaptionPreset,
} from "./captionPresets.js";
import {
  ASPECT_RATIOS,
  CROP_ASPECT_PRESETS,
  FRAMING_MODES,
  MATTE_COLORS,
  VIDEO_LAYOUT_PRESETS,
  normalizeFramingMode,
} from "./videoTransform.js";
import {
  BLEND_MODES,
  EFFECT_TYPES,
  FILTER_PRESETS,
  FONT_OPTIONS,
  MASK_TYPES,
  SPEED_RAMP_PRESETS,
  STICKER_PRESETS,
  TEXT_ANIMATIONS,
  TEXT_STYLES,
  TEXT_TEMPLATES,
  TRANSITION_EASINGS,
  TRANSITION_TYPES,
} from "./videoEditorEngine.js";
import { formatDuration } from "./videoUtils.js";

function NumericSlider({
  label,
  value,
  defaultValue,
  min,
  max,
  step = 1,
  unit = "",
  decimals = 0,
  onChange,
  onBeginTransaction,
  onEndTransaction,
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const numVal = Number(value ?? defaultValue ?? 0);
  const formatted = `${decimals > 0 ? numVal.toFixed(decimals) : Math.round(numVal)}${unit}`;

  const commitDraft = () => {
    setEditing(false);
    const parsed = Number(draft);
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(min, Math.min(max, parsed));
      onBeginTransaction?.();
      onChange(clamped, false);
      onEndTransaction?.();
    }
  };

  return (
    <div
      className="pp-sim-slider"
      onDoubleClick={(e) => {
        if (e.target.tagName === "INPUT" && e.target.type !== "range") return;
        onChange(defaultValue, false);
      }}
      title="Drag slider · Click number to type exact value · Double-click to reset"
    >
      <div className="pp-field-header">
        <span className="pp-label">{label}</span>
        {editing ? (
          <input
            type="number"
            className="pp-slider-num-input"
            min={min}
            max={max}
            step={step}
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitDraft();
              if (e.key === "Escape") setEditing(false);
            }}
          />
        ) : (
          <button
            type="button"
            className="pp-optional-badge pp-slider-val-btn"
            onClick={() => {
              setDraft(String(numVal));
              setEditing(true);
            }}
            title="Click to type a value"
          >
            {formatted}
          </button>
        )}
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={numVal}
        onPointerDown={() => onBeginTransaction?.()}
        onFocus={() => onBeginTransaction?.()}
        onBlur={() => onEndTransaction?.()}
        onChange={(e) => onChange(Number(e.target.value), true)}
      />
    </div>
  );
}

function CollapsibleSection({ title, defaultOpen = true, badge, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="pp-insp-section">
      <button
        type="button"
        className="pp-insp-sec-head"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <span className="pp-insp-sec-title">
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <span>{title}</span>
        </span>
        {badge ? <span className="pp-optional-badge">{badge}</span> : null}
      </button>
      {open && <div className="pp-insp-sec-body">{children}</div>}
    </div>
  );
}

export default function EditorInspector({
  proMode,
  inspectorTab,
  onChangeTab,
  aspectId = "9:16",
  onChangeAspectId,
  selectedClip,
  clipsCount,
  cropEditMode = false,
  onToggleCropEditMode,
  imageCropLayerId = null,
  onToggleLayerCropMode,
  mediaLayers = [],
  selectedLayer = null,
  onRequestAddImageLayer,
  onRequestAddImageSlide,
  onSelectMediaLayer,
  onUpdateMediaLayer,
  onDuplicateMediaLayer,
  onReorderMediaLayer,
  onDeleteMediaLayer,
  selectedOverlay,
  overlays,
  selectedSticker,
  stickers,
  musicTrack,
  totalDuration,
  playhead,
  clipLocalProgress = 0,
  autoDucking,
  recordingVoiceover,
  voiceoverSec,
  motionPickTarget,
  eyedropperActive,
  onToggleAutoDucking,
  onStartVoiceover,
  onStopVoiceover,
  onToggleMotionPick,
  onToggleEyedropper,
  onUpdateClip,
  onPreviewColorLook,
  onApplyLookAll,
  onSplitAtPlayhead,
  onFreezeFrame,
  onDuplicateClip,
  onMoveClip,
  onDeleteClip,
  onAddKeyframe,
  onDeleteKeyframe,
  onAddOverlay,
  onApplyTextTemplate,
  onSelectOverlay,
  onUpdateOverlay,
  onDeleteOverlay,
  onTranslateCaptions,
  autoCaptions,
  captionChunks = [],
  transcriptWords = [],
  transcribingCaptions = false,
  onGenerateAutoCaptions,
  onUpdateAutoCaptions,
  onUpdateTranscriptWord,
  onDeleteTranscriptWord,
  onAddSticker,
  onSelectSticker,
  onUpdateSticker,
  onDeleteSticker,
  onRequestAddMusic,
  onUpdateMusic,
  onRemoveMusic,
  onScanFaceBlur,
  onBeginTransaction,
  onEndTransaction,
  onSeekTo,
}) {
  const [translateLang, setTranslateLang] = useState("Spanish");
  const [editingWordId, setEditingWordId] = useState(null);
  const [wordDraft, setWordDraft] = useState("");

  const tabs = proMode
    ? [
        { id: "clip", label: "Edit", icon: Scissors },
        { id: "look", label: "Color", icon: Sliders },
        { id: "fx", label: "FX", icon: Sparkles },
        { id: "text", label: "Text", icon: Type },
        { id: "layers", label: "Images", icon: ImageIcon },
        { id: "sticker", label: "Stickers", icon: Sticker },
        { id: "audio", label: "Audio", icon: Music },
      ]
    : [
        { id: "clip", label: "Clip", icon: Scissors },
        { id: "look", label: "Looks", icon: Sliders },
        { id: "text", label: "Captions", icon: Type },
        { id: "layers", label: "Images", icon: ImageIcon },
        { id: "audio", label: "Music", icon: Music },
      ];

  return (
    <div className="pp-editor-inspector-inner">
      <div className="pp-editor-tabs-wrap" role="tablist" aria-label="Inspector properties">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={inspectorTab === t.id}
              className={`pp-seg-tab${inspectorTab === t.id ? " is-active" : ""}`}
              onClick={() => onChangeTab(t.id)}
            >
              <Icon size={12} aria-hidden="true" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      <div className="pp-inspector-scroll">
        {/* CLIP TAB */}
        {inspectorTab === "clip" && selectedClip && (
          <div className="pp-inspector-body">
            <div className="pp-inspector-head">
              <strong>{selectedClip.isStillFrame ? "Freeze Frame" : selectedClip.name}</strong>
              <span className="pp-optional-badge">
                {formatDuration(
                  selectedClip.isStillFrame
                    ? selectedClip.stillDuration || 2
                    : (selectedClip.trimEnd - selectedClip.trimStart) / (selectedClip.speed || 1)
                )}
              </span>
            </div>

            <div className="pp-editor-clip-btns">
              <button
                type="button"
                className="pp-btn-ghost pp-btn-sm"
                onClick={onSplitAtPlayhead}
                title="Split clip at playhead (S)"
              >
                <Scissors size={12} />
                <span>Split</span>
              </button>
              <button
                type="button"
                className="pp-btn-ghost pp-btn-sm"
                onClick={onFreezeFrame}
                title="Insert a 2s freeze frame at playhead"
              >
                <Snowflake size={12} />
                <span>Freeze</span>
              </button>
              <button
                type="button"
                className="pp-icon-btn"
                onClick={() => onDuplicateClip(selectedClip)}
                title="Duplicate clip"
                aria-label="Duplicate clip"
              >
                <Copy size={13} />
              </button>
              <button
                type="button"
                className="pp-icon-btn"
                onClick={() => onMoveClip(selectedClip.id, -1)}
                title="Move earlier"
                aria-label="Move clip earlier"
              >
                <ArrowLeft size={13} />
              </button>
              <button
                type="button"
                className="pp-icon-btn"
                onClick={() => onMoveClip(selectedClip.id, 1)}
                title="Move later"
                aria-label="Move clip later"
              >
                <ArrowRight size={13} />
              </button>
              <button
                type="button"
                className="pp-icon-btn is-danger"
                onClick={() => onDeleteClip(selectedClip.id)}
                title="Delete clip (Del)"
                aria-label="Delete clip"
              >
                <Trash2 size={13} />
              </button>
            </div>

            {selectedClip.mediaType === "image" ? (
              <CollapsibleSection title="Image Slide" defaultOpen>
                <NumericSlider
                  label="Slide Hold Length"
                  value={Math.max(0.5, Number((selectedClip.trimEnd ?? 3) - (selectedClip.trimStart ?? 0)))}
                  defaultValue={3}
                  min={0.5}
                  max={60}
                  step={0.5}
                  decimals={1}
                  unit="s"
                  onBeginTransaction={onBeginTransaction}
                  onEndTransaction={onEndTransaction}
                  onChange={(val, cont) =>
                    onUpdateClip({ trimStart: 0, trimEnd: val, imageDuration: val }, cont)
                  }
                />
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
                        onClick={() => onUpdateClip({ imageMotion: mo.id }, false)}
                      >
                        {mo.label}
                      </button>
                    ))}
                  </div>
                </div>
              </CollapsibleSection>
            ) : !selectedClip.isStillFrame ? (
              <CollapsibleSection title="Trim Start &amp; End" defaultOpen>
                <NumericSlider
                  label="Start"
                  value={selectedClip.trimStart}
                  defaultValue={0}
                  min={0}
                  max={Math.max(0, selectedClip.trimEnd - 0.4)}
                  step={0.1}
                  decimals={1}
                  unit="s"
                  onBeginTransaction={onBeginTransaction}
                  onEndTransaction={onEndTransaction}
                  onChange={(val, cont) => onUpdateClip({ trimStart: val }, cont)}
                />
                <NumericSlider
                  label="End"
                  value={selectedClip.trimEnd}
                  defaultValue={selectedClip.duration}
                  min={Math.min(selectedClip.duration, selectedClip.trimStart + 0.4)}
                  max={selectedClip.duration}
                  step={0.1}
                  decimals={1}
                  unit="s"
                  onBeginTransaction={onBeginTransaction}
                  onEndTransaction={onEndTransaction}
                  onChange={(val, cont) => onUpdateClip({ trimEnd: val }, cont)}
                />
              </CollapsibleSection>
            ) : (
              <CollapsibleSection title="Freeze Duration" defaultOpen>
                <NumericSlider
                  label="Hold Length"
                  value={selectedClip.stillDuration ?? 2}
                  defaultValue={2}
                  min={0.5}
                  max={10}
                  step={0.5}
                  decimals={1}
                  unit="s"
                  onBeginTransaction={onBeginTransaction}
                  onEndTransaction={onEndTransaction}
                  onChange={(val, cont) => onUpdateClip({ stillDuration: val }, cont)}
                />
              </CollapsibleSection>
            )}

            {!proMode && (
              <CollapsibleSection title="Music &amp; Audio Track" defaultOpen>
                <button
                  type="button"
                  className="pp-upload-mp3-btn pp-btn-full"
                  onClick={onRequestAddMusic}
                >
                  <Upload size={13} strokeWidth={1.7} />
                  <span>{musicTrack ? `Replace (${musicTrack.name})` : "Upload MP3 / Audio"}</span>
                </button>
              </CollapsibleSection>
            )}

            <CollapsibleSection title="Ratio &amp; Framing" defaultOpen>
              <div className="pp-field">
                <span className="pp-label">Canvas Ratio</span>
                <div className="pp-pill-group">
                  {ASPECT_RATIOS.map((ar) => (
                    <button
                      key={ar.id}
                      type="button"
                      className={`pp-view-pill${aspectId === ar.id ? " is-active" : ""}`}
                      onClick={() => onChangeAspectId?.(ar.id)}
                      title={ar.label}
                    >
                      {ar.short}
                    </button>
                  ))}
                </div>
              </div>

              {(() => {
                const activeFraming = normalizeFramingMode(
                  selectedClip.framingMode || selectedClip.fitMode
                );
                return (
                  <>
                    <div className="pp-field">
                      <span className="pp-label">Fit or Fill Inside Canvas</span>
                      <div className="pp-pill-group">
                        {FRAMING_MODES.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            className={`pp-view-pill${activeFraming === m.id ? " is-active" : ""}`}
                            onClick={() =>
                              onUpdateClip(
                                {
                                  framingMode: m.id,
                                  fitMode:
                                    m.id === "fit-blur"
                                      ? "blur"
                                      : m.id === "fit-matte"
                                        ? "fit"
                                        : "crop",
                                  ...(m.id === "fill-focus" && selectedClip.panY === undefined
                                    ? { panY: -0.18 }
                                    : {}),
                                },
                                false
                              )
                            }
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {activeFraming === "fill-focus" && (
                      <>
                        <NumericSlider
                          label="Subject Zoom"
                          value={selectedClip.zoom ?? 1}
                          defaultValue={1}
                          min={1}
                          max={2.5}
                          step={0.05}
                          decimals={2}
                          unit="×"
                          onBeginTransaction={onBeginTransaction}
                          onEndTransaction={onEndTransaction}
                          onChange={(val, cont) => onUpdateClip({ zoom: val }, cont)}
                        />
                        <NumericSlider
                          label="Pan X"
                          value={selectedClip.panX ?? 0}
                          defaultValue={0}
                          min={-1}
                          max={1}
                          step={0.05}
                          decimals={2}
                          onBeginTransaction={onBeginTransaction}
                          onEndTransaction={onEndTransaction}
                          onChange={(val, cont) => onUpdateClip({ panX: val }, cont)}
                        />
                        <NumericSlider
                          label="Pan Y"
                          value={selectedClip.panY ?? -0.18}
                          defaultValue={-0.18}
                          min={-1}
                          max={1}
                          step={0.05}
                          decimals={2}
                          onBeginTransaction={onBeginTransaction}
                          onEndTransaction={onEndTransaction}
                          onChange={(val, cont) => onUpdateClip({ panY: val }, cont)}
                        />
                        <p className="pp-setting-sub">
                          Tip: Drag directly on the preview canvas to pan framing.
                        </p>
                      </>
                    )}

                    {activeFraming === "fit-matte" && (
                      <div className="pp-field">
                        <span className="pp-label">Matte Backdrop</span>
                        <div className="pp-cap-color-row">
                          {MATTE_COLORS.map((mc) => {
                            const active = (selectedClip.matteColor || "#0F0F10") === mc.hex;
                            return (
                              <button
                                key={mc.id}
                                type="button"
                                className={`pp-cap-color-dot${active ? " is-active" : ""}`}
                                style={{ backgroundColor: mc.hex }}
                                title={mc.label}
                                aria-label={mc.label}
                                onClick={() => onUpdateClip({ matteColor: mc.hex }, false)}
                              />
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {activeFraming !== "fill-focus" && (
                      <NumericSlider
                        label="Scale / Zoom"
                        value={selectedClip.zoom ?? 1}
                        defaultValue={1}
                        min={0.5}
                        max={3}
                        step={0.05}
                        decimals={2}
                        unit="×"
                        onBeginTransaction={onBeginTransaction}
                        onEndTransaction={onEndTransaction}
                        onChange={(val, cont) => onUpdateClip({ zoom: val }, cont)}
                      />
                    )}
                  </>
                );
              })()}

              {proMode && (
                <>
                  <NumericSlider
                    label="Offset X"
                    value={selectedClip.offsetX ?? 0}
                    defaultValue={0}
                    min={-50}
                    max={50}
                    step={1}
                    unit="%"
                    onBeginTransaction={onBeginTransaction}
                    onEndTransaction={onEndTransaction}
                    onChange={(val, cont) => onUpdateClip({ offsetX: val }, cont)}
                  />
                  <NumericSlider
                    label="Offset Y"
                    value={selectedClip.offsetY ?? 0}
                    defaultValue={0}
                    min={-50}
                    max={50}
                    step={1}
                    unit="%"
                    onBeginTransaction={onBeginTransaction}
                    onEndTransaction={onEndTransaction}
                    onChange={(val, cont) => onUpdateClip({ offsetY: val }, cont)}
                  />
                  <NumericSlider
                    label="Rotate"
                    value={selectedClip.rotation ?? 0}
                    defaultValue={0}
                    min={-180}
                    max={180}
                    step={1}
                    unit="°"
                    onBeginTransaction={onBeginTransaction}
                    onEndTransaction={onEndTransaction}
                    onChange={(val, cont) => onUpdateClip({ rotation: val }, cont)}
                  />
                  <NumericSlider
                    label="Opacity"
                    value={Math.round((selectedClip.opacity ?? 1) * 100)}
                    defaultValue={100}
                    min={0}
                    max={100}
                    step={2}
                    unit="%"
                    onBeginTransaction={onBeginTransaction}
                    onEndTransaction={onEndTransaction}
                    onChange={(val, cont) => onUpdateClip({ opacity: val / 100 }, cont)}
                  />

                  <div className="pp-editor-flip-row">
                    <button
                      type="button"
                      className={`pp-btn-ghost pp-btn-xs${selectedClip.flipH ? " is-active" : ""}`}
                      onClick={() => onUpdateClip({ flipH: !selectedClip.flipH }, false)}
                    >
                      <FlipHorizontal size={12} />
                      <span>Flip H</span>
                    </button>
                    <button
                      type="button"
                      className={`pp-btn-ghost pp-btn-xs${selectedClip.flipV ? " is-active" : ""}`}
                      onClick={() => onUpdateClip({ flipV: !selectedClip.flipV }, false)}
                    >
                      <FlipVertical size={12} />
                      <span>Flip V</span>
                    </button>
                    <select
                      aria-label="Blend mode"
                      className="pp-input pp-input-xs"
                      value={selectedClip.blendMode || "source-over"}
                      onChange={(e) => onUpdateClip({ blendMode: e.target.value }, false)}
                    >
                      {BLEND_MODES.map((bm) => (
                        <option key={bm.id} value={bm.id}>
                          Blend: {bm.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="pp-field">
                    <span className="pp-label">Vector Mask</span>
                    <div className="pp-pill-group">
                      {MASK_TYPES.map((mk) => (
                        <button
                          key={mk.id}
                          type="button"
                          className={`pp-view-pill${
                            (selectedClip.maskType || "none") === mk.id ? " is-active" : ""
                          }`}
                          onClick={() => onUpdateClip({ maskType: mk.id }, false)}
                        >
                          {mk.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </CollapsibleSection>

            <CollapsibleSection title="Crop This Item (Edges Only)" defaultOpen={cropEditMode}>
              <div className="pp-editor-clip-btns">
                <button
                  type="button"
                  className={`pp-btn-sm ${cropEditMode ? "pp-btn-primary" : "pp-btn-ghost"}`}
                  onClick={() => onToggleCropEditMode?.(!cropEditMode)}
                >
                  <Crop size={12} strokeWidth={1.6} />
                  <span>{cropEditMode ? "Done Cropping" : "Crop Item"}</span>
                </button>
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-sm"
                  onClick={() =>
                    onUpdateClip(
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
                  <span>Reset</span>
                </button>
              </div>
              <div className="pp-field">
                <span className="pp-label">Crop Ratio Preset</span>
                <div className="pp-pill-group">
                  {CROP_ASPECT_PRESETS.map((cp) => {
                    const curAspect = selectedClip.videoCrop?.aspectPreset || "free";
                    return (
                      <button
                        key={cp.id}
                        type="button"
                        className={`pp-view-pill${curAspect === cp.id ? " is-active" : ""}`}
                        onClick={() => {
                          if (!cp.ratio) {
                            onUpdateClip(
                              {
                                videoCrop: {
                                  ...(selectedClip.videoCrop || { x: 0, y: 0, width: 1, height: 1 }),
                                  aspectPreset: "free",
                                },
                              },
                              false
                            );
                            onToggleCropEditMode?.(true);
                            return;
                          }
                          const srcW = selectedClip.width || 1280;
                          const srcH = selectedClip.height || 720;
                          const srcRatio = srcW / srcH;
                          let w = 1;
                          let h = 1;
                          if (cp.ratio > srcRatio) {
                            h = Math.max(0.15, Math.min(1, srcRatio / cp.ratio));
                          } else {
                            w = Math.max(0.15, Math.min(1, cp.ratio / srcRatio));
                          }
                          const x = Number(((1 - w) / 2).toFixed(3));
                          const y = Number(((1 - h) / 2).toFixed(3));
                          onUpdateClip(
                            {
                              videoCrop: {
                                x,
                                y,
                                width: Number(w.toFixed(3)),
                                height: Number(h.toFixed(3)),
                                aspectPreset: cp.id,
                              },
                            },
                            false
                          );
                          onToggleCropEditMode?.(true);
                        }}
                      >
                        {cp.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              {proMode && (
                <>
                  <NumericSlider
                    label="Crop Left / Right"
                    value={Math.round(((selectedClip.videoCrop?.x ?? (selectedClip.cropLeft || 0) / 100) || 0) * 100)}
                    defaultValue={0}
                    min={0}
                    max={35}
                    unit="%"
                    onBeginTransaction={onBeginTransaction}
                    onEndTransaction={onEndTransaction}
                    onChange={(val, cont) => {
                      const edge = val / 100;
                      onUpdateClip(
                        {
                          cropLeft: val,
                          cropRight: val,
                          videoCrop: {
                            ...(selectedClip.videoCrop || { aspectPreset: "free" }),
                            x: edge,
                            y: selectedClip.videoCrop?.y ?? 0,
                            width: Math.max(0.1, Number((1 - edge * 2).toFixed(3))),
                            height: selectedClip.videoCrop?.height ?? 1,
                          },
                        },
                        cont
                      );
                    }}
                  />
                  <NumericSlider
                    label="Crop Top / Bottom"
                    value={Math.round(((selectedClip.videoCrop?.y ?? (selectedClip.cropTop || 0) / 100) || 0) * 100)}
                    defaultValue={0}
                    min={0}
                    max={35}
                    unit="%"
                    onBeginTransaction={onBeginTransaction}
                    onEndTransaction={onEndTransaction}
                    onChange={(val, cont) => {
                      const edge = val / 100;
                      onUpdateClip(
                        {
                          cropTop: val,
                          cropBottom: val,
                          videoCrop: {
                            ...(selectedClip.videoCrop || { aspectPreset: "free" }),
                            x: selectedClip.videoCrop?.x ?? 0,
                            y: edge,
                            width: selectedClip.videoCrop?.width ?? 1,
                            height: Math.max(0.1, Number((1 - edge * 2).toFixed(3))),
                          },
                        },
                        cont
                      );
                    }}
                  />
                </>
              )}
            </CollapsibleSection>

            <CollapsibleSection title="Speed, Reverse &amp; Cut Transition" defaultOpen>
              <div className="pp-field">
                <span className="pp-label">Playback Speed</span>
                <div className="pp-pill-group">
                  {[0.5, 0.75, 1, 1.25, 1.5, 2, 3].map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      className={`pp-view-pill${
                        (selectedClip.speed || 1) === sp ? " is-active" : ""
                      }`}
                      onClick={() => onUpdateClip({ speed: sp }, false)}
                    >
                      {sp}×
                    </button>
                  ))}
                </div>
              </div>

              {proMode && !selectedClip.isStillFrame && (
                <>
                  <div className="pp-field">
                    <span className="pp-label">Speed Ramp Curve</span>
                    <div className="pp-pill-group">
                      {SPEED_RAMP_PRESETS.map((rp) => (
                        <button
                          key={rp.id}
                          type="button"
                          className={`pp-view-pill${
                            (selectedClip.speedRamp || "none") === rp.id ? " is-active" : ""
                          }`}
                          onClick={() => onUpdateClip({ speedRamp: rp.id }, false)}
                        >
                          {rp.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {selectedClip.speedZones?.length > 0 && (
                    <button
                      type="button"
                      className="pp-btn-ghost pp-btn-xs"
                      onClick={() => onUpdateClip({ speedZones: [] }, false)}
                    >
                      Clear Painted Speed Zones ({selectedClip.speedZones.length})
                    </button>
                  )}

                  <label className="pp-clipper-loop-check">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedClip.reversed)}
                      onChange={(e) => onUpdateClip({ reversed: e.target.checked }, false)}
                    />
                    <Rewind size={12} />
                    <span>Reverse Clip Playback</span>
                  </label>
                </>
              )}

              <div className="pp-editor-fades-row">
                <label className="pp-clipper-loop-check">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedClip.fadeIn)}
                    onChange={(e) => onUpdateClip({ fadeIn: e.target.checked }, false)}
                  />
                  <span>Fade In</span>
                </label>
                <label className="pp-clipper-loop-check">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedClip.fadeOut)}
                    onChange={(e) => onUpdateClip({ fadeOut: e.target.checked }, false)}
                  />
                  <span>Fade Out</span>
                </label>
              </div>

              <div className="pp-field">
                <span className="pp-label">Transition Into Clip</span>
                <select
                  aria-label="Clip transition type"
                  className="pp-input pp-input-xs"
                  value={selectedClip.transitionIn?.type || "none"}
                  onChange={(e) =>
                    onUpdateClip(
                      {
                        transitionIn: {
                          type: e.target.value,
                          durationSec: selectedClip.transitionIn?.durationSec ?? selectedClip.transitionIn?.duration ?? 0.45,
                          duration: selectedClip.transitionIn?.durationSec ?? selectedClip.transitionIn?.duration ?? 0.45,
                          easing: selectedClip.transitionIn?.easing || "smooth",
                          audioCrossfade: true,
                        },
                      },
                      false
                    )
                  }
                >
                  {TRANSITION_TYPES.map((tr) => (
                    <option key={tr.id} value={tr.id}>
                      {tr.label}
                    </option>
                  ))}
                </select>
              </div>

              {selectedClip.transitionIn?.type && selectedClip.transitionIn.type !== "none" && (
                <>
                  <NumericSlider
                    label="Transition Duration"
                    value={selectedClip.transitionIn.durationSec ?? selectedClip.transitionIn.duration ?? 0.45}
                    defaultValue={0.45}
                    min={0.15}
                    max={2.0}
                    step={0.05}
                    decimals={2}
                    unit="s"
                    onBeginTransaction={onBeginTransaction}
                    onEndTransaction={onEndTransaction}
                    onChange={(val, cont) =>
                      onUpdateClip(
                        {
                          transitionIn: {
                            ...selectedClip.transitionIn,
                            type: selectedClip.transitionIn.type,
                            durationSec: val,
                            duration: val,
                          },
                        },
                        cont
                      )
                    }
                  />
                  <div className="pp-field">
                    <span className="pp-label">Motion Feel</span>
                    <div className="pp-pill-group">
                      {TRANSITION_EASINGS.map((ez) => (
                        <button
                          key={ez.id}
                          type="button"
                          className={`pp-view-pill${
                            (selectedClip.transitionIn?.easing || "smooth") === ez.id
                              ? " is-active"
                              : ""
                          }`}
                          onClick={() =>
                            onUpdateClip(
                              {
                                transitionIn: {
                                  ...selectedClip.transitionIn,
                                  easing: ez.id,
                                },
                              },
                              false
                            )
                          }
                        >
                          {ez.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </CollapsibleSection>

            {proMode && (
              <CollapsibleSection
                title="Keyframes & Easing"
                badge={`${selectedClip.keyframes?.length || 0}`}
                defaultOpen={false}
              >
                <p className="pp-setting-sub">
                  Scrub to any time, adjust zoom/position/rotation/opacity/color, then stamp a
                  keyframe diamond to animate smoothly.
                </p>
                <button
                  type="button"
                  className="pp-btn-primary pp-btn-xs pp-btn-full"
                  onClick={() => onAddKeyframe(selectedClip, clipLocalProgress)}
                >
                  <Diamond size={11} />
                  <span>Add Keyframe at {Math.round(clipLocalProgress * 100)}%</span>
                </button>
                {(selectedClip.keyframes || []).map((kf) => (
                  <div key={kf.id} className="pp-overlay-pill-row">
                    <span className="pp-kf-row-lbl">
                      ◆ {Math.round(kf.tFrac * 100)}% · Zoom {kf.zoom?.toFixed(2)}× ·{" "}
                      {Math.round(kf.rotation || 0)}°
                    </span>
                    <select
                      aria-label="Keyframe easing"
                      className="pp-input pp-input-xs"
                      value={kf.easing || "easeInOut"}
                      onChange={(e) => {
                        const updated = selectedClip.keyframes.map((item) =>
                          item.id === kf.id ? { ...item, easing: e.target.value } : item
                        );
                        onUpdateClip({ keyframes: updated }, false);
                      }}
                    >
                      <option value="linear">Linear</option>
                      <option value="easeIn">Ease In</option>
                      <option value="easeOut">Ease Out</option>
                      <option value="easeInOut">Ease In-Out</option>
                      <option value="bounce">Bounce</option>
                    </select>
                    <button
                      type="button"
                      className="pp-icon-btn is-danger"
                      onClick={() => onDeleteKeyframe(selectedClip.id, kf.id)}
                      aria-label="Delete keyframe"
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
              </CollapsibleSection>
            )}
          </div>
        )}

        {/* COLOR & LOOKS TAB */}
        {inspectorTab === "look" && selectedClip && (
          <div className="pp-inspector-body">
            <CollapsibleSection title="Color Looks &amp; Presets" defaultOpen>
              <div className="pp-pill-group">
                {FILTER_PRESETS.map((fp) => (
                  <button
                    key={fp.id}
                    type="button"
                    className={`pp-view-pill${
                      selectedClip.filterPreset === fp.id ? " is-active" : ""
                    }`}
                    onClick={() => {
                      const patch = {
                        filterPreset: fp.id,
                        brightness: fp.brightness,
                        contrast: fp.contrast,
                        saturate: fp.saturate,
                        warmth: fp.warmth ?? 0,
                        hue: fp.hue ?? 0,
                      };
                      if (onPreviewColorLook) {
                        onPreviewColorLook({
                          kind: "look",
                          id: fp.id,
                          label: fp.label,
                          patch,
                        });
                      } else {
                        onUpdateClip(patch, false);
                      }
                    }}
                  >
                    {fp.label}
                  </button>
                ))}
              </div>
            </CollapsibleSection>

            <CollapsibleSection title="Light &amp; Color Balance" defaultOpen>
              <NumericSlider
                label="Brightness"
                value={selectedClip.brightness}
                defaultValue={100}
                min={60}
                max={150}
                unit="%"
                onBeginTransaction={onBeginTransaction}
                onEndTransaction={onEndTransaction}
                onChange={(val, cont) => onUpdateClip({ brightness: val }, cont)}
              />
              <NumericSlider
                label="Contrast"
                value={selectedClip.contrast}
                defaultValue={100}
                min={60}
                max={160}
                unit="%"
                onBeginTransaction={onBeginTransaction}
                onEndTransaction={onEndTransaction}
                onChange={(val, cont) => onUpdateClip({ contrast: val }, cont)}
              />
              <NumericSlider
                label="Saturation"
                value={selectedClip.saturate}
                defaultValue={100}
                min={0}
                max={180}
                unit="%"
                onBeginTransaction={onBeginTransaction}
                onEndTransaction={onEndTransaction}
                onChange={(val, cont) => onUpdateClip({ saturate: val }, cont)}
              />
              {proMode && (
                <>
                  <NumericSlider
                    label="Warmth"
                    value={selectedClip.warmth ?? 0}
                    defaultValue={0}
                    min={-50}
                    max={50}
                    onBeginTransaction={onBeginTransaction}
                    onEndTransaction={onEndTransaction}
                    onChange={(val, cont) => onUpdateClip({ warmth: val }, cont)}
                  />
                  <NumericSlider
                    label="Color Tint"
                    value={selectedClip.hue ?? 0}
                    defaultValue={0}
                    min={-180}
                    max={180}
                    unit="°"
                    onBeginTransaction={onBeginTransaction}
                    onEndTransaction={onEndTransaction}
                    onChange={(val, cont) => onUpdateClip({ hue: val }, cont)}
                  />
                </>
              )}
              {clipsCount > 1 && (
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-sm pp-btn-full"
                  onClick={onApplyLookAll}
                >
                  <Sparkles size={12} />
                  <span>Apply Look to All Clips</span>
                </button>
              )}
            </CollapsibleSection>
          </div>
        )}

        {/* STACKABLE FX, CHROMA KEY & SMART MASK TAB */}
        {inspectorTab === "fx" && selectedClip && (
          <div className="pp-inspector-body">
            <CollapsibleSection
              title="Stackable Visual Effects"
              badge={`${selectedClip.effects?.length || 0}`}
              defaultOpen
            >
              <div className="pp-pill-group">
                {EFFECT_TYPES.map((ef) => {
                  const active = (selectedClip.effects || []).some((item) => item.id === ef.id);
                  return (
                    <button
                      key={ef.id}
                      type="button"
                      className={`pp-view-pill${active ? " is-active" : ""}`}
                      onClick={() => {
                        const prev = selectedClip.effects || [];
                        const next = active
                          ? prev.filter((item) => item.id !== ef.id)
                          : [...prev, { id: ef.id, intensity: 0.55 }];
                        onUpdateClip({ effects: next }, false);
                      }}
                    >
                      {ef.label}
                    </button>
                  );
                })}
              </div>
              {(selectedClip.effects || []).map((fx) => (
                <NumericSlider
                  key={fx.id}
                  label={`${EFFECT_TYPES.find((t) => t.id === fx.id)?.label || fx.id} Strength`}
                  value={Math.round((fx.intensity ?? 0.55) * 100)}
                  defaultValue={55}
                  min={10}
                  max={100}
                  unit="%"
                  onBeginTransaction={onBeginTransaction}
                  onEndTransaction={onEndTransaction}
                  onChange={(val, cont) => {
                    const next = selectedClip.effects.map((item) =>
                      item.id === fx.id ? { ...item, intensity: val / 100 } : item
                    );
                    onUpdateClip({ effects: next }, cont);
                  }}
                />
              ))}
            </CollapsibleSection>

            <CollapsibleSection title="Audio-Reactive Beat Link" defaultOpen={false}>
              <div className="pp-project-row-2">
                <div className="pp-field">
                  <span className="pp-label">Listen to Band</span>
                  <select
                    aria-label="Audio band"
                    className="pp-input pp-input-xs"
                    value={selectedClip.audioReactive?.band || "none"}
                    onChange={(e) =>
                      onUpdateClip(
                        {
                          audioReactive: {
                            ...(selectedClip.audioReactive || { target: "zoom", amount: 0.45 }),
                            band: e.target.value,
                          },
                        },
                        false
                      )
                    }
                  >
                    <option value="none">Off</option>
                    <option value="bass">Bass Kick</option>
                    <option value="mid">Mids / Vocals</option>
                    <option value="high">Highs / Hats</option>
                  </select>
                </div>
                <div className="pp-field">
                  <span className="pp-label">Drive Property</span>
                  <select
                    aria-label="Reactive target"
                    className="pp-input pp-input-xs"
                    value={selectedClip.audioReactive?.target || "zoom"}
                    onChange={(e) =>
                      onUpdateClip(
                        {
                          audioReactive: {
                            ...(selectedClip.audioReactive || { band: "bass", amount: 0.45 }),
                            target: e.target.value,
                          },
                        },
                        false
                      )
                    }
                  >
                    <option value="zoom">Zoom Pulse</option>
                    <option value="brightness">Flash Pop</option>
                    <option value="chromatic">RGB Glow</option>
                  </select>
                </div>
              </div>
              {selectedClip.audioReactive?.band && selectedClip.audioReactive.band !== "none" && (
                <NumericSlider
                  label="Reactivity Strength"
                  value={Math.round((selectedClip.audioReactive.amount ?? 0.45) * 100)}
                  defaultValue={45}
                  min={10}
                  max={100}
                  unit="%"
                  onBeginTransaction={onBeginTransaction}
                  onEndTransaction={onEndTransaction}
                  onChange={(val, cont) =>
                    onUpdateClip(
                      {
                        audioReactive: {
                          ...selectedClip.audioReactive,
                          amount: val / 100,
                        },
                      },
                      cont
                    )
                  }
                />
              )}
            </CollapsibleSection>

            <CollapsibleSection title="Green Screen & Smart Cutout" defaultOpen={false}>
              <label className="pp-clipper-loop-check">
                <input
                  type="checkbox"
                  checked={Boolean(selectedClip.chromaKey?.enabled)}
                  onChange={(e) =>
                    onUpdateClip(
                      {
                        chromaKey: {
                          ...(selectedClip.chromaKey || {
                            color: "#00b140",
                            tolerance: 0.32,
                            softness: 0.12,
                          }),
                          enabled: e.target.checked,
                        },
                      },
                      false
                    )
                  }
                />
                <span>Chroma Key (Green / Blue Screen)</span>
              </label>

              {selectedClip.chromaKey?.enabled && (
                <div className="pp-chroma-row">
                  <input
                    type="color"
                    aria-label="Key color"
                    value={selectedClip.chromaKey.color || "#00b140"}
                    onChange={(e) =>
                      onUpdateClip(
                        {
                          chromaKey: { ...selectedClip.chromaKey, color: e.target.value },
                        },
                        false
                      )
                    }
                  />
                  <button
                    type="button"
                    className={`pp-btn-ghost pp-btn-xs${eyedropperActive ? " is-active" : ""}`}
                    onClick={onToggleEyedropper}
                  >
                    <Pipette size={12} />
                    <span>{eyedropperActive ? "Click video..." : "Pick From Video"}</span>
                  </button>
                </div>
              )}

              {selectedClip.chromaKey?.enabled && (
                <NumericSlider
                  label="Key Tolerance"
                  value={Math.round((selectedClip.chromaKey.tolerance ?? 0.32) * 100)}
                  defaultValue={32}
                  min={8}
                  max={75}
                  unit="%"
                  onBeginTransaction={onBeginTransaction}
                  onEndTransaction={onEndTransaction}
                  onChange={(val, cont) =>
                    onUpdateClip(
                      {
                        chromaKey: { ...selectedClip.chromaKey, tolerance: val / 100 },
                      },
                      cont
                    )
                  }
                />
              )}

              <label className="pp-clipper-loop-check">
                <input
                  type="checkbox"
                  checked={Boolean(selectedClip.bgRemove?.enabled)}
                  onChange={(e) =>
                    onUpdateClip(
                      {
                        bgRemove: {
                          ...(selectedClip.bgRemove || { tolerance: 0.24 }),
                          enabled: e.target.checked,
                        },
                      },
                      false
                    )
                  }
                />
                <Eraser size={12} />
                <span>Smart Cutout (No Green Screen)</span>
              </label>

              {selectedClip.bgRemove?.enabled && (
                <NumericSlider
                  label="Cutout Sensitivity"
                  value={Math.round((selectedClip.bgRemove.tolerance ?? 0.24) * 100)}
                  defaultValue={24}
                  min={8}
                  max={65}
                  unit="%"
                  onBeginTransaction={onBeginTransaction}
                  onEndTransaction={onEndTransaction}
                  onChange={(val, cont) =>
                    onUpdateClip(
                      {
                        bgRemove: { ...selectedClip.bgRemove, tolerance: val / 100 },
                      },
                      cont
                    )
                  }
                />
              )}
            </CollapsibleSection>

            <CollapsibleSection title="Privacy / Face Auto-Blur" defaultOpen={false}>
              <div className="pp-editor-clip-btns">
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-xs"
                  onClick={() => onScanFaceBlur(selectedClip)}
                >
                  <span>Detect &amp; Track Faces</span>
                </button>
                <label className="pp-clipper-loop-check">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedClip.faceBlurEnabled)}
                    onChange={(e) =>
                      onUpdateClip({ faceBlurEnabled: e.target.checked }, false)
                    }
                  />
                  <span>Blur Active</span>
                </label>
              </div>
            </CollapsibleSection>
          </div>
        )}

        {/* TEXT & CAPTIONS TAB */}
        {inspectorTab === "text" && (
          <div className="pp-inspector-body">
            <CollapsibleSection
              title="Auto Captions (Word Sync)"
              badge={
                transcriptWords.length > 0
                  ? autoCaptions?.enabled
                    ? "On"
                    : "Paused"
                  : "1-Click"
              }
              defaultOpen
            >
              <div className="pp-autocap-actions">
                <button
                  type="button"
                  className="pp-btn-primary pp-btn-sm pp-btn-full"
                  onClick={onGenerateAutoCaptions}
                  disabled={transcribingCaptions}
                >
                  {transcribingCaptions ? (
                    <Loader2 size={13} className="pp-spin" />
                  ) : (
                    <Wand2 size={13} />
                  )}
                  <span>
                    {transcribingCaptions
                      ? "Transcribing Speech..."
                      : transcriptWords.length > 0
                        ? "Regenerate Captions"
                        : "Generate Auto Captions"}
                  </span>
                </button>

                {transcriptWords.length > 0 && (
                  <button
                    type="button"
                    className={`pp-btn-ghost pp-btn-sm${autoCaptions?.enabled ? " is-active" : ""}`}
                    onClick={() =>
                      onUpdateAutoCaptions?.({ enabled: !autoCaptions?.enabled }, false)
                    }
                    title={autoCaptions?.enabled ? "Hide animated captions" : "Show animated captions"}
                  >
                    {autoCaptions?.enabled ? <Eye size={13} /> : <EyeOff size={13} />}
                    <span>{autoCaptions?.enabled ? "Shown" : "Hidden"}</span>
                  </button>
                )}
              </div>

              <div className="pp-field">
                <span className="pp-label">Shorts / Reels Caption Presets</span>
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
                              "--pp-sw-accent": cp.previewAccent,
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

              <div className="pp-field">
                <span className="pp-label">Safe Position</span>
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
                <span className="pp-label">Accent Color</span>
                <div className="pp-cap-color-row">
                  {CAPTION_ACCENT_COLORS.map((c) => {
                    const active =
                      (autoCaptions?.highlightColor || getCaptionPreset(autoCaptions?.styleId).defaultHighlightColor) ===
                      c.hex;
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
                  <label className="pp-clipper-loop-check" style={{ marginLeft: "auto" }}>
                    <input
                      type="checkbox"
                      checked={Boolean(autoCaptions?.uppercase)}
                      onChange={(e) =>
                        onUpdateAutoCaptions?.({ uppercase: e.target.checked }, false)
                      }
                    />
                    <span>ALL CAPS</span>
                  </label>
                </div>
              </div>

              <NumericSlider
                label="Caption Size"
                value={Math.round((autoCaptions?.fontSizeScale ?? 1) * 100)}
                defaultValue={100}
                min={70}
                max={145}
                unit="%"
                onBeginTransaction={onBeginTransaction}
                onEndTransaction={onEndTransaction}
                onChange={(val, cont) =>
                  onUpdateAutoCaptions?.({ fontSizeScale: Number((val / 100).toFixed(2)) }, cont)
                }
              />

              <NumericSlider
                label="Words Per Line"
                value={autoCaptions?.wordsPerLine ?? 3}
                defaultValue={3}
                min={1}
                max={5}
                step={1}
                onBeginTransaction={onBeginTransaction}
                onEndTransaction={onEndTransaction}
                onChange={(val, cont) =>
                  onUpdateAutoCaptions?.({ wordsPerLine: Math.round(val) }, cont)
                }
              />

              {captionChunks.length > 0 && (
                <div className="pp-field">
                  <div className="pp-field-header">
                    <span className="pp-label">
                      <Captions size={12} style={{ verticalAlign: "-2px", marginRight: 4 }} />
                      Quick Word Fixer
                    </span>
                    <span className="pp-optional-badge">Click any word</span>
                  </div>
                  <div className="pp-word-fixer-list">
                    {captionChunks.map((chunk) => (
                      <div key={chunk.id} className="pp-word-fixer-chunk">
                        <button
                          type="button"
                          className="pp-word-fixer-time"
                          onClick={() => onSeekTo?.(chunk.start)}
                          title="Jump playhead to caption"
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
                                  if (e.key === "Escape") {
                                    setEditingWordId(null);
                                  }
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
                                  title="Click to fix typo"
                                >
                                  {w.word}
                                </button>
                                {onDeleteTranscriptWord && (
                                  <button
                                    type="button"
                                    className="pp-word-chip-x"
                                    onClick={() => onDeleteTranscriptWord(w.id)}
                                    title={`Remove "${w.word}"`}
                                    aria-label={`Remove word ${w.word}`}
                                  >
                                    <X size={9} strokeWidth={2.2} />
                                  </button>
                                )}
                              </span>
                            )
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CollapsibleSection>

            <CollapsibleSection
              title="Custom Text Overlays"
              badge={overlays.length > 0 ? `${overlays.length}` : ""}
              defaultOpen={transcriptWords.length === 0}
            >
            <button
              type="button"
              className="pp-btn-primary pp-btn-sm pp-btn-full"
              onClick={onAddOverlay}
            >
              <Plus size={13} />
              <span>Add Text at {formatDuration(playhead)}</span>
            </button>

            <div className="pp-field">
              <span className="pp-label">Quick Style Templates</span>
              <div className="pp-pill-group">
                {TEXT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className="pp-view-pill"
                    onClick={() => onApplyTextTemplate(tpl)}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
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
                        onSelectOverlay(ov.id);
                        onSeekTo(ov.startSec);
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
                      className="pp-icon-btn is-danger"
                      onClick={() => onDeleteOverlay(ov.id)}
                      aria-label="Delete text layer"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {overlays.length > 0 && (
              <div className="pp-translate-bar">
                <select
                  aria-label="Caption translation language"
                  className="pp-input pp-input-xs"
                  value={translateLang}
                  onChange={(e) => setTranslateLang(e.target.value)}
                >
                  <option value="Spanish">Spanish</option>
                  <option value="Hindi">Hindi (Hinglish)</option>
                  <option value="French">French</option>
                  <option value="German">German</option>
                  <option value="Portuguese">Portuguese</option>
                </select>
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-xs"
                  onClick={() => onTranslateCaptions(translateLang)}
                >
                  <Languages size={12} />
                  <span>Translate Captions</span>
                </button>
              </div>
            )}

            {selectedOverlay && (
              <div className="pp-overlay-editor">
                <div className="pp-field">
                  <label htmlFor="pp-ov-text" className="pp-label">
                    Text content
                  </label>
                  <textarea
                    id="pp-ov-text"
                    className="pp-textarea pp-textarea-compact"
                    rows={2}
                    value={selectedOverlay.text}
                    onFocus={onBeginTransaction}
                    onBlur={onEndTransaction}
                    onChange={(e) => onUpdateOverlay({ text: e.target.value }, true)}
                  />
                </div>

                <div className="pp-project-row-2">
                  <div className="pp-field">
                    <label htmlFor="pp-ov-start" className="pp-label">
                      Start
                    </label>
                    <input
                      id="pp-ov-start"
                      type="number"
                      step="0.2"
                      min="0"
                      max={totalDuration}
                      className="pp-input pp-input-xs"
                      value={selectedOverlay.startSec}
                      onFocus={onBeginTransaction}
                      onBlur={onEndTransaction}
                      onChange={(e) => onUpdateOverlay({ startSec: Number(e.target.value) }, true)}
                    />
                  </div>
                  <div className="pp-field">
                    <label htmlFor="pp-ov-end" className="pp-label">
                      End
                    </label>
                    <input
                      id="pp-ov-end"
                      type="number"
                      step="0.2"
                      min="0.4"
                      max={totalDuration + 10}
                      className="pp-input pp-input-xs"
                      value={selectedOverlay.endSec}
                      onFocus={onBeginTransaction}
                      onBlur={onEndTransaction}
                      onChange={(e) => onUpdateOverlay({ endSec: Number(e.target.value) }, true)}
                    />
                  </div>
                </div>

                <div className="pp-project-row-2">
                  <div className="pp-field">
                    <span className="pp-label">Font</span>
                    <select
                      aria-label="Text font"
                      className="pp-input pp-input-xs"
                      value={selectedOverlay.font || "Inter"}
                      onChange={(e) => onUpdateOverlay({ font: e.target.value }, false)}
                    >
                      {FONT_OPTIONS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="pp-field">
                    <span className="pp-label">Animation</span>
                    <select
                      aria-label="Text animation"
                      className="pp-input pp-input-xs"
                      value={selectedOverlay.animation || "none"}
                      onChange={(e) => onUpdateOverlay({ animation: e.target.value }, false)}
                    >
                      {TEXT_ANIMATIONS.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="pp-field">
                  <span className="pp-label">Style &amp; Colors</span>
                  <div className="pp-pill-group">
                    {TEXT_STYLES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        className={`pp-view-pill${
                          selectedOverlay.style === st.id ? " is-active" : ""
                        }`}
                        onClick={() =>
                          onUpdateOverlay(
                            {
                              style: st.id,
                              textColor: st.id === "pill" ? "#09090b" : "#ffffff",
                            },
                            false
                          )
                        }
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pp-chroma-row">
                  <label className="pp-color-chip">
                    <span>Text</span>
                    <input
                      type="color"
                      value={selectedOverlay.textColor || "#ffffff"}
                      onChange={(e) => onUpdateOverlay({ textColor: e.target.value }, false)}
                    />
                  </label>
                  <label className="pp-color-chip">
                    <span>Box</span>
                    <input
                      type="color"
                      value={selectedOverlay.bgColor || "#ffffff"}
                      onChange={(e) => onUpdateOverlay({ bgColor: e.target.value }, false)}
                    />
                  </label>
                  <button
                    type="button"
                    className={`pp-btn-ghost pp-btn-xs${
                      motionPickTarget?.type === "text" &&
                      motionPickTarget?.id === selectedOverlay.id
                        ? " is-active"
                        : ""
                    }`}
                    onClick={() => onToggleMotionPick({ type: "text", id: selectedOverlay.id })}
                    title="Click a moving object in the preview to pin this text to it"
                  >
                    <Crosshair size={12} />
                    <span>
                      {selectedOverlay.motionTrack?.length ? "Tracked" : "Track Object"}
                    </span>
                  </button>
                </div>

                <NumericSlider
                  label="Vertical Y"
                  value={selectedOverlay.yPct}
                  defaultValue={48}
                  min={12}
                  max={86}
                  unit="%"
                  onBeginTransaction={onBeginTransaction}
                  onEndTransaction={onEndTransaction}
                  onChange={(val, cont) => onUpdateOverlay({ yPct: val }, cont)}
                />
                <NumericSlider
                  label="Text Size"
                  value={selectedOverlay.fontSize}
                  defaultValue={42}
                  min={22}
                  max={78}
                  step={2}
                  unit="px"
                  onBeginTransaction={onBeginTransaction}
                  onEndTransaction={onEndTransaction}
                  onChange={(val, cont) => onUpdateOverlay({ fontSize: val }, cont)}
                />
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-xs is-danger-text"
                  onClick={() => onDeleteOverlay(selectedOverlay.id)}
                >
                  <Trash2 size={12} />
                  <span>Delete Selected Text</span>
                </button>
              </div>
            )}
            </CollapsibleSection>
          </div>
        )}

        {/* IMAGES & BACKGROUNDS TAB */}
        {inspectorTab === "layers" && (
          <div className="pp-inspector-body">
            <CollapsibleSection
              title="Images &amp; Backgrounds"
              badge={mediaLayers.length > 0 ? `${mediaLayers.length}` : ""}
              defaultOpen
            >
              <p className="pp-setting-sub">
                Place PNG/JPG images over your video or use them as custom backdrops behind it.
              </p>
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
                    <ImageIcon size={12} />
                    <span>Image Slide</span>
                  </button>
                )}
              </div>

              {selectedClip && (
                <div className="pp-field">
                  <span className="pp-label">Video Frame Layout</span>
                  <div className="pp-pill-group">
                    {VIDEO_LAYOUT_PRESETS.map((lp) => {
                      const active = (selectedClip.videoLayout || "full") === lp.id;
                      return (
                        <button
                          key={lp.id}
                          type="button"
                          className={`pp-view-pill${active ? " is-active" : ""}`}
                          onClick={() =>
                            onUpdateClip(
                              {
                                videoLayout: lp.id,
                                videoCornerRadius: lp.radius,
                              },
                              false
                            )
                          }
                        >
                          {lp.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {selectedClip && (selectedClip.videoLayout || "full") !== "full" && (
                <NumericSlider
                  label="Video Corner Roundness"
                  value={selectedClip.videoCornerRadius ?? 24}
                  defaultValue={24}
                  min={0}
                  max={64}
                  unit="px"
                  onBeginTransaction={onBeginTransaction}
                  onEndTransaction={onEndTransaction}
                  onChange={(val, cont) => onUpdateClip({ videoCornerRadius: val }, cont)}
                />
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
                          {layer.role === "background" ? "Backdrop" : "Overlay"} · {layer.name}
                        </span>
                        <span className="pp-optional-badge">
                          {layer.startSec}s–{layer.endSec}s
                        </span>
                      </button>
                      <button
                        type="button"
                        className="pp-icon-btn is-danger"
                        onClick={() => onDeleteMediaLayer?.(layer.id)}
                        aria-label={`Remove ${layer.name}`}
                        title="Remove image layer"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {selectedLayer && (
                <div className="pp-overlay-editor">
                  <div className="pp-editor-clip-btns">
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
                        {selectedLayer.role === "background"
                          ? "Bring Over Video"
                          : "Send Behind Video"}
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`pp-btn-xs ${
                        imageCropLayerId === selectedLayer.id ? "pp-btn-primary" : "pp-btn-ghost"
                      }`}
                      onClick={() => onToggleLayerCropMode?.(selectedLayer.id)}
                      title="Crop this image"
                    >
                      <Crop size={12} />
                      <span>{imageCropLayerId === selectedLayer.id ? "Done Crop" : "Crop"}</span>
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
                      title="Reset position, scale and crop"
                    >
                      Reset
                    </button>
                    <button
                      type="button"
                      className="pp-icon-btn"
                      onClick={() => onReorderMediaLayer?.(selectedLayer.id, 1)}
                      title="Move layer up"
                      aria-label="Bring layer forward"
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      className="pp-icon-btn"
                      onClick={() => onReorderMediaLayer?.(selectedLayer.id, -1)}
                      title="Move layer down"
                      aria-label="Send layer backward"
                    >
                      <ArrowDown size={12} />
                    </button>
                    <button
                      type="button"
                      className="pp-icon-btn"
                      onClick={() => onDuplicateMediaLayer?.(selectedLayer)}
                      title="Duplicate layer"
                      aria-label="Duplicate image layer"
                    >
                      <Copy size={12} />
                    </button>
                    <button
                      type="button"
                      className="pp-icon-btn is-danger"
                      onClick={() => onDeleteMediaLayer?.(selectedLayer.id)}
                      title="Delete image layer"
                      aria-label="Delete image layer"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>

                  <div className="pp-project-row-2">
                    <div className="pp-field">
                      <label htmlFor="pp-img-start" className="pp-label">
                        Start
                      </label>
                      <input
                        id="pp-img-start"
                        type="number"
                        step="0.2"
                        min="0"
                        max={totalDuration}
                        className="pp-input pp-input-xs"
                        value={selectedLayer.startSec ?? 0}
                        onFocus={onBeginTransaction}
                        onBlur={onEndTransaction}
                        onChange={(e) =>
                          onUpdateMediaLayer?.(
                            selectedLayer.id,
                            { startSec: Math.max(0, Number(e.target.value)) },
                            true
                          )
                        }
                      />
                    </div>
                    <div className="pp-field">
                      <label htmlFor="pp-img-end" className="pp-label">
                        End
                      </label>
                      <input
                        id="pp-img-end"
                        type="number"
                        step="0.2"
                        min="0.4"
                        max={totalDuration + 10}
                        className="pp-input pp-input-xs"
                        value={selectedLayer.endSec ?? 5}
                        onFocus={onBeginTransaction}
                        onBlur={onEndTransaction}
                        onChange={(e) =>
                          onUpdateMediaLayer?.(
                            selectedLayer.id,
                            { endSec: Math.max(0.4, Number(e.target.value)) },
                            true
                          )
                        }
                      />
                    </div>
                  </div>

                  <NumericSlider
                    label="Scale"
                    value={Math.round((selectedLayer.scale ?? 1) * 100)}
                    defaultValue={100}
                    min={10}
                    max={400}
                    unit="%"
                    onBeginTransaction={onBeginTransaction}
                    onEndTransaction={onEndTransaction}
                    onChange={(val, cont) =>
                      onUpdateMediaLayer?.(selectedLayer.id, { scale: val / 100 }, cont)
                    }
                  />
                  <NumericSlider
                    label="Opacity"
                    value={Math.round((selectedLayer.opacity ?? 1) * 100)}
                    defaultValue={100}
                    min={10}
                    max={100}
                    unit="%"
                    onBeginTransaction={onBeginTransaction}
                    onEndTransaction={onEndTransaction}
                    onChange={(val, cont) =>
                      onUpdateMediaLayer?.(selectedLayer.id, { opacity: val / 100 }, cont)
                    }
                  />
                  <NumericSlider
                    label="Rotate"
                    value={selectedLayer.rotation ?? 0}
                    defaultValue={0}
                    min={-180}
                    max={180}
                    unit="°"
                    onBeginTransaction={onBeginTransaction}
                    onEndTransaction={onEndTransaction}
                    onChange={(val, cont) =>
                      onUpdateMediaLayer?.(selectedLayer.id, { rotation: val }, cont)
                    }
                  />
                  {selectedLayer.role !== "background" && (
                    <>
                      <NumericSlider
                        label="Rounded Corners"
                        value={selectedLayer.borderRadius ?? 8}
                        defaultValue={8}
                        min={0}
                        max={100}
                        unit="%"
                        onBeginTransaction={onBeginTransaction}
                        onEndTransaction={onEndTransaction}
                        onChange={(val, cont) =>
                          onUpdateMediaLayer?.(selectedLayer.id, { borderRadius: val }, cont)
                        }
                      />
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
                        <span>Soft Drop Shadow</span>
                      </label>
                    </>
                  )}
                  <div className="pp-field">
                    <span className="pp-label">Blend Mode</span>
                    <select
                      aria-label="Image layer blend mode"
                      className="pp-input pp-input-xs"
                      value={selectedLayer.blendMode || "source-over"}
                      onChange={(e) =>
                        onUpdateMediaLayer?.(
                          selectedLayer.id,
                          { blendMode: e.target.value },
                          false
                        )
                      }
                    >
                      {BLEND_MODES.map((bm) => (
                        <option key={bm.id} value={bm.id}>
                          {bm.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </CollapsibleSection>
          </div>
        )}

        {/* STICKERS TAB */}
        {inspectorTab === "sticker" && (
          <div className="pp-inspector-body">
            <div className="pp-field">
              <span className="pp-label">Add Sticker at {formatDuration(playhead)}</span>
              <div className="pp-sticker-grid">
                {STICKER_PRESETS.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    className="pp-sticker-chip"
                    onClick={() => onAddSticker(st)}
                  >
                    <span>{st.glyph}</span>
                    <small>{st.label}</small>
                  </button>
                ))}
              </div>
            </div>

            {stickers.map((st) => (
              <div
                key={st.id}
                className={`pp-overlay-pill-row${
                  selectedSticker?.id === st.id ? " is-active" : ""
                }`}
              >
                <button
                  type="button"
                  className="pp-overlay-select-btn"
                  onClick={() => {
                    onSelectSticker(st.id);
                    onSeekTo(st.startSec);
                  }}
                >
                  <span>
                    {st.glyph} {st.label}
                  </span>
                  <span className="pp-optional-badge">
                    {st.startSec}s–{st.endSec}s
                  </span>
                </button>
                <button
                  type="button"
                  className="pp-icon-btn is-danger"
                  onClick={() => onDeleteSticker(st.id)}
                  aria-label="Remove sticker"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}

            {selectedSticker && (
              <>
                <NumericSlider
                  label="Scale"
                  value={Math.round((selectedSticker.scale ?? 1) * 100)}
                  defaultValue={100}
                  min={40}
                  max={250}
                  unit="%"
                  onBeginTransaction={onBeginTransaction}
                  onEndTransaction={onEndTransaction}
                  onChange={(val, cont) => onUpdateSticker({ scale: val / 100 }, cont)}
                />
                <NumericSlider
                  label="Position X"
                  value={selectedSticker.xPct ?? 72}
                  defaultValue={72}
                  min={10}
                  max={90}
                  unit="%"
                  onBeginTransaction={onBeginTransaction}
                  onEndTransaction={onEndTransaction}
                  onChange={(val, cont) => onUpdateSticker({ xPct: val }, cont)}
                />
                <NumericSlider
                  label="Position Y"
                  value={selectedSticker.yPct ?? 26}
                  defaultValue={26}
                  min={10}
                  max={90}
                  unit="%"
                  onBeginTransaction={onBeginTransaction}
                  onEndTransaction={onEndTransaction}
                  onChange={(val, cont) => onUpdateSticker({ yPct: val }, cont)}
                />
                <NumericSlider
                  label="Rotate"
                  value={selectedSticker.rotation ?? 0}
                  defaultValue={0}
                  min={-180}
                  max={180}
                  unit="°"
                  onBeginTransaction={onBeginTransaction}
                  onEndTransaction={onEndTransaction}
                  onChange={(val, cont) => onUpdateSticker({ rotation: val }, cont)}
                />
                <div className="pp-editor-clip-btns">
                  <button
                    type="button"
                    className={`pp-btn-ghost pp-btn-xs${
                      motionPickTarget?.type === "sticker" &&
                      motionPickTarget?.id === selectedSticker.id
                        ? " is-active"
                        : ""
                    }`}
                    onClick={() => onToggleMotionPick({ type: "sticker", id: selectedSticker.id })}
                  >
                    <Crosshair size={12} />
                    <span>{selectedSticker.motionTrack?.length ? "Tracked" : "Motion Track"}</span>
                  </button>
                  <label className="pp-clipper-loop-check">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedSticker.audioReactive)}
                      onChange={(e) => onUpdateSticker({ audioReactive: e.target.checked }, false)}
                    />
                    <span>Beat Bounce</span>
                  </label>
                </div>
              </>
            )}
          </div>
        )}

        {/* AUDIO & VOICEOVER TAB */}
        {inspectorTab === "audio" && selectedClip && (
          <div className="pp-inspector-body">
            <CollapsibleSection title="Music &amp; MP3 Track" defaultOpen>
              <button
                type="button"
                className="pp-upload-mp3-btn pp-btn-full"
                onClick={onRequestAddMusic}
              >
                <Upload size={14} strokeWidth={1.7} />
                <span>{musicTrack ? "Replace MP3 / Audio" : "Upload MP3 / Audio"}</span>
              </button>

              <div className="pp-editor-clip-btns" style={{ marginTop: 8 }}>
                {recordingVoiceover ? (
                  <button
                    type="button"
                    className="pp-btn-primary pp-btn-sm pp-btn-full"
                    onClick={onStopVoiceover}
                  >
                    <Square size={11} />
                    <span>Stop Mic ({voiceoverSec}s)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-sm pp-btn-full"
                    onClick={onStartVoiceover}
                    title="Record microphone voiceover directly to timeline"
                  >
                    <Mic size={12} />
                    <span>Record Voiceover</span>
                  </button>
                )}
              </div>

              {musicTrack && (
                <div className="pp-music-track-box">
                  <div className="pp-music-track-head">
                    <div className="pp-music-track-meta">
                      <strong>{musicTrack.name}</strong>
                      <small>{formatDuration(musicTrack.duration)}</small>
                    </div>
                    <button
                      type="button"
                      className="pp-corner-x"
                      onClick={onRemoveMusic}
                      aria-label="Remove background audio"
                      title="Remove audio track"
                    >
                      <X size={11} strokeWidth={2.2} />
                    </button>
                  </div>
                  <NumericSlider
                    label="Music Volume"
                    value={Math.round((musicTrack.volume ?? 0.35) * 100)}
                    defaultValue={35}
                    min={0}
                    max={100}
                    step={5}
                    unit="%"
                    onBeginTransaction={onBeginTransaction}
                    onEndTransaction={onEndTransaction}
                    onChange={(val, cont) => onUpdateMusic({ volume: val / 100 }, cont)}
                  />
                  <div className="pp-project-row-2">
                    <NumericSlider
                      label="Fade In"
                      value={musicTrack.fadeInSec ?? 0}
                      defaultValue={0}
                      min={0}
                      max={4}
                      step={0.2}
                      decimals={1}
                      unit="s"
                      onBeginTransaction={onBeginTransaction}
                      onEndTransaction={onEndTransaction}
                      onChange={(val, cont) => onUpdateMusic({ fadeInSec: val }, cont)}
                    />
                    <NumericSlider
                      label="Fade Out"
                      value={musicTrack.fadeOutSec ?? 0}
                      defaultValue={0}
                      min={0}
                      max={4}
                      step={0.2}
                      decimals={1}
                      unit="s"
                      onBeginTransaction={onBeginTransaction}
                      onEndTransaction={onEndTransaction}
                      onChange={(val, cont) => onUpdateMusic({ fadeOutSec: val }, cont)}
                    />
                  </div>
                  <div className="pp-project-row-2">
                    <div className="pp-field">
                      <label htmlFor="pp-mus-start" className="pp-label">
                        Start
                      </label>
                      <input
                        id="pp-mus-start"
                        type="number"
                        step="0.2"
                        min="0"
                        max={Math.max(0, totalDuration)}
                        className="pp-input pp-input-xs"
                        value={musicTrack.startSec ?? 0}
                        onFocus={onBeginTransaction}
                        onBlur={onEndTransaction}
                        onChange={(e) =>
                          onUpdateMusic({ startSec: Math.max(0, Number(e.target.value)) }, true)
                        }
                      />
                    </div>
                    <div className="pp-field">
                      <label htmlFor="pp-mus-end" className="pp-label">
                        End
                      </label>
                      <input
                        id="pp-mus-end"
                        type="number"
                        step="0.2"
                        min="0.5"
                        max={Math.max(1, totalDuration + 5)}
                        className="pp-input pp-input-xs"
                        value={musicTrack.endSec ?? totalDuration}
                        onFocus={onBeginTransaction}
                        onBlur={onEndTransaction}
                        onChange={(e) =>
                          onUpdateMusic({ endSec: Math.max(0.5, Number(e.target.value)) }, true)
                        }
                      />
                    </div>
                  </div>
                  <label className="pp-clipper-loop-check">
                    <input
                      type="checkbox"
                      checked={Boolean(autoDucking)}
                      onChange={(e) => onToggleAutoDucking(e.target.checked)}
                    />
                    <span>Lower Music When Speaking</span>
                  </label>
                </div>
              )}
            </CollapsibleSection>

            <CollapsibleSection title="Video Audio &amp; Voice Tone" defaultOpen={proMode}>
              <NumericSlider
                label={
                  <span className="pp-inline-ico">
                    {(selectedClip.volume ?? 1) === 0 ? <VolumeX size={12} /> : <Volume2 size={12} />}
                    Video Volume
                  </span>
                }
                value={Math.round((selectedClip.volume ?? 1) * 100)}
                defaultValue={100}
                min={0}
                max={150}
                step={5}
                unit="%"
                onBeginTransaction={onBeginTransaction}
                onEndTransaction={onEndTransaction}
                onChange={(val, cont) => onUpdateClip({ volume: val / 100 }, cont)}
              />

              {proMode && (
                <>
                  <NumericSlider
                    label="Warmth (Bass)"
                    value={selectedClip.eqBass ?? 0}
                    defaultValue={0}
                    min={-12}
                    max={12}
                    unit=" dB"
                    onBeginTransaction={onBeginTransaction}
                    onEndTransaction={onEndTransaction}
                    onChange={(val, cont) => onUpdateClip({ eqBass: val }, cont)}
                  />
                  <NumericSlider
                    label="Voice Clarity (Mid)"
                    value={selectedClip.eqMid ?? 0}
                    defaultValue={0}
                    min={-12}
                    max={12}
                    unit=" dB"
                    onBeginTransaction={onBeginTransaction}
                    onEndTransaction={onEndTransaction}
                    onChange={(val, cont) => onUpdateClip({ eqMid: val }, cont)}
                  />
                  <NumericSlider
                    label="Brightness (Treble)"
                    value={selectedClip.eqTreble ?? 0}
                    defaultValue={0}
                    min={-12}
                    max={12}
                    unit=" dB"
                    onBeginTransaction={onBeginTransaction}
                    onEndTransaction={onEndTransaction}
                    onChange={(val, cont) => onUpdateClip({ eqTreble: val }, cont)}
                  />
                  <div className="pp-editor-fades-row">
                    <label className="pp-clipper-loop-check">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedClip.noiseReduction)}
                        onChange={(e) => onUpdateClip({ noiseReduction: e.target.checked }, false)}
                      />
                      <span>Clean Room Noise</span>
                    </label>
                    <label className="pp-clipper-loop-check">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedClip.loudnessNorm)}
                        onChange={(e) => onUpdateClip({ loudnessNorm: e.target.checked }, false)}
                      />
                      <span>Match Loudness</span>
                    </label>
                  </div>
                </>
              )}
            </CollapsibleSection>
          </div>
        )}
      </div>
    </div>
  );
}
