import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Captions,
  ChevronDown,
  ChevronRight,
  Copy,
  Crosshair,
  Diamond,
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal,
  FlipVertical,
  Languages,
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
  selectedClip,
  clipsCount,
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
        { id: "clip", label: "Clip", icon: Scissors },
        { id: "look", label: "Color", icon: Sliders },
        { id: "fx", label: "FX", icon: Sparkles },
        { id: "text", label: "Text", icon: Type },
        { id: "sticker", label: "Stickers", icon: Sticker },
        { id: "audio", label: "Audio", icon: Music },
      ]
    : [
        { id: "clip", label: "Clip", icon: Scissors },
        { id: "look", label: "Filters", icon: Sliders },
        { id: "text", label: "Text", icon: Type },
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

            {!selectedClip.isStillFrame ? (
              <CollapsibleSection title="Trim & Timing" defaultOpen>
                <NumericSlider
                  label="Trim Start"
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
                  label="Trim End"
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

            <CollapsibleSection title="Transform, Crop & Mask" defaultOpen>
              <div className="pp-field">
                <span className="pp-label">Framing</span>
                <div className="pp-pill-group">
                  {[
                    { id: "crop", label: "Fill" },
                    { id: "blur", label: "Blur Sides" },
                    { id: "fit", label: "Fit" },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`pp-view-pill${selectedClip.fitMode === m.id ? " is-active" : ""}`}
                      onClick={() => onUpdateClip({ fitMode: m.id }, false)}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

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

              {proMode && (
                <>
                  <NumericSlider
                    label="Position X"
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
                    label="Position Y"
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

            {proMode && (
              <CollapsibleSection title="Crop Edges" defaultOpen={false}>
                <NumericSlider
                  label="Crop Left / Right"
                  value={selectedClip.cropLeft ?? 0}
                  defaultValue={0}
                  min={0}
                  max={35}
                  unit="%"
                  onBeginTransaction={onBeginTransaction}
                  onEndTransaction={onEndTransaction}
                  onChange={(val, cont) => onUpdateClip({ cropLeft: val, cropRight: val }, cont)}
                />
                <NumericSlider
                  label="Crop Top / Bottom"
                  value={selectedClip.cropTop ?? 0}
                  defaultValue={0}
                  min={0}
                  max={35}
                  unit="%"
                  onBeginTransaction={onBeginTransaction}
                  onEndTransaction={onEndTransaction}
                  onChange={(val, cont) => onUpdateClip({ cropTop: val, cropBottom: val }, cont)}
                />
              </CollapsibleSection>
            )}

            <CollapsibleSection title="Speed, Reverse & Transition" defaultOpen>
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
                      Clear Time Brush Zones ({selectedClip.speedZones.length})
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
                          duration: selectedClip.transitionIn?.duration ?? 0.45,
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
                <NumericSlider
                  label="Transition Duration"
                  value={selectedClip.transitionIn.duration ?? 0.45}
                  defaultValue={0.45}
                  min={0.15}
                  max={1.5}
                  step={0.05}
                  decimals={2}
                  unit="s"
                  onBeginTransaction={onBeginTransaction}
                  onEndTransaction={onEndTransaction}
                  onChange={(val, cont) =>
                    onUpdateClip(
                      {
                        transitionIn: {
                          type: selectedClip.transitionIn.type,
                          duration: val,
                        },
                      },
                      cont
                    )
                  }
                />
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

        {/* COLOR & LUTS TAB */}
        {inspectorTab === "look" && selectedClip && (
          <div className="pp-inspector-body">
            <CollapsibleSection title="Color LUTs & Presets" defaultOpen>
              <div className="pp-pill-group">
                {FILTER_PRESETS.map((fp) => (
                  <button
                    key={fp.id}
                    type="button"
                    className={`pp-view-pill${
                      selectedClip.filterPreset === fp.id ? " is-active" : ""
                    }`}
                    onClick={() =>
                      onUpdateClip(
                        {
                          filterPreset: fp.id,
                          brightness: fp.brightness,
                          contrast: fp.contrast,
                          saturate: fp.saturate,
                          warmth: fp.warmth ?? 0,
                          hue: fp.hue ?? 0,
                        },
                        false
                      )
                    }
                  >
                    {fp.label}
                  </button>
                ))}
              </div>
            </CollapsibleSection>

            <CollapsibleSection title="Light & Color Grading" defaultOpen>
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
                    label="Warmth (Temp)"
                    value={selectedClip.warmth ?? 0}
                    defaultValue={0}
                    min={-50}
                    max={50}
                    onBeginTransaction={onBeginTransaction}
                    onEndTransaction={onEndTransaction}
                    onChange={(val, cont) => onUpdateClip({ warmth: val }, cont)}
                  />
                  <NumericSlider
                    label="HSL Hue Shift"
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
                  <span>Apply Grade to All Clips</span>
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
                          className="pp-cap-preset-swatch"
                          style={{ background: cp.previewBg }}
                          aria-hidden="true"
                        >
                          <span style={{ color: cp.previewText }}>WORD </span>
                          <span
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
                              <button
                                key={w.id}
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
                      Show from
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
                      Hide at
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
            <CollapsibleSection title="Clip Audio & EQ" defaultOpen>
              <NumericSlider
                label={
                  <span className="pp-inline-ico">
                    {(selectedClip.volume ?? 1) === 0 ? <VolumeX size={12} /> : <Volume2 size={12} />}
                    Clip Volume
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
                    label="EQ Bass (160Hz)"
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
                    label="EQ Presence (1.1kHz)"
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
                    label="EQ Air / Treble"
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
                      <span>Noise Filter</span>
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

            <CollapsibleSection title="Music & Voiceover" defaultOpen>
              <div className="pp-editor-clip-btns">
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-sm"
                  onClick={onRequestAddMusic}
                >
                  <Music size={12} />
                  <span>{musicTrack ? "Replace Track" : "Add Music"}</span>
                </button>
                {recordingVoiceover ? (
                  <button
                    type="button"
                    className="pp-btn-primary pp-btn-sm"
                    onClick={onStopVoiceover}
                  >
                    <Square size={11} />
                    <span>Stop Mic ({voiceoverSec}s)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-sm"
                    onClick={onStartVoiceover}
                    title="Record microphone voiceover directly to timeline"
                  >
                    <Mic size={12} />
                    <span>Record Voice</span>
                  </button>
                )}
              </div>

              {musicTrack && (
                <div className="pp-music-track-box">
                  <div className="pp-music-track-head">
                    <span>{musicTrack.name}</span>
                    <button
                      type="button"
                      className="pp-icon-btn is-danger"
                      onClick={onRemoveMusic}
                      aria-label="Remove background audio"
                    >
                      <X size={12} />
                    </button>
                  </div>
                  <NumericSlider
                    label="Music Level"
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
                  <label className="pp-clipper-loop-check">
                    <input
                      type="checkbox"
                      checked={Boolean(autoDucking)}
                      onChange={(e) => onToggleAutoDucking(e.target.checked)}
                    />
                    <span>Auto-Duck Music Under Voice</span>
                  </label>
                </div>
              )}
            </CollapsibleSection>
          </div>
        )}
      </div>
    </div>
  );
}
