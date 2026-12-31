import { useEffect, useState } from "react";
import {
  Clock,
  Flame,
  Gauge,
  Lock,
  Play,
  Scissors,
  Sliders,
  Sparkles,
  Subtitles,
  Volume2,
  Wand2,
  X,
} from "lucide-react";
import {
  CAPTION_STYLE_OPTIONS,
  EFFECT_PRESETS,
  HOOK_TEMPLATES,
  SLASH_COMMANDS,
  TRANSITION_PRESETS,
} from "./aiSlashPresets.js";

const MOUNTAIN_PREVIEW_SRC = "/assets/hero-mountains.webp?v=4k";

const TIME_ACTIONS = [
  { id: "add_text", label: "Add text overlay" },
  { id: "add_image", label: "Add image / sticker" },
  { id: "cut_section", label: "Cut out section" },
  { id: "zoom_punch", label: "Zoom punch-in" },
  { id: "speed_up", label: "Speed ramp 1.5x" },
  { id: "mute_audio", label: "Mute clip audio" },
];

function fmtTimeSec(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, "0");
  return `${mins}:${rem}`;
}

export function SlashCommandMenu({
  query = "",
  selectedIndex = 0,
  onSelect,
  onClose,
}) {
  const q = String(query || "").toLowerCase();
  const filtered = SLASH_COMMANDS.filter(
    (item) => !q || item.cmd.includes(q) || item.label.toLowerCase().includes(q)
  );
  if (filtered.length === 0) return null;

  return (
    <div className="gr-slash-menu" role="listbox" aria-label="AI Edit slash commands">
      <div className="gr-slash-menu-head">
        <span>Slash Commands</span>
        <button type="button" className="pp-icon-btn" onClick={onClose} aria-label="Close commands">
          <X size={12} />
        </button>
      </div>
      {filtered.map((item, idx) => {
        const Icon = item.icon;
        const active = idx === selectedIndex % filtered.length;
        return (
          <button
            key={item.cmd}
            type="button"
            role="option"
            aria-selected={active}
            className={`gr-slash-item${active ? " is-active" : ""}`}
            onMouseDown={(e) => {
              e.preventDefault();
              onSelect(item.cmd);
            }}
          >
            <span className="gr-slash-item-icon">
              <Icon size={14} aria-hidden="true" />
            </span>
            <span className="gr-slash-item-copy">
              <strong>{item.cmd}</strong>
              <small>{item.hint}</small>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function TimeCommandPopup({
  currentTime = 0,
  maxDuration = 60,
  onApply,
  onClose,
}) {
  const safeMax = Math.max(2, Math.round(maxDuration || 60));
  const initStart = Number(Math.min(safeMax - 1, Math.max(0, currentTime || 0)).toFixed(1));
  const [startSec, setStartSec] = useState(initStart);
  const [endSec, setEndSec] = useState(Number(Math.min(safeMax, initStart + 3).toFixed(1)));
  const [mode, setMode] = useState("change"); // 'change' | 'keep'
  const [actionId, setActionId] = useState("add_text");
  const [detail, setDetail] = useState("");

  return (
    <div className="gr-slash-popup" role="dialog" aria-label="Timestamp command builder">
      <div className="gr-slash-popup-head">
        <div className="gr-slash-popup-title">
          <Clock size={14} aria-hidden="true" />
          <strong>/time — Edit at Exact Timestamp</strong>
        </div>
        <button type="button" className="pp-icon-btn" onClick={onClose} aria-label="Close /time">
          <X size={13} />
        </button>
      </div>

      <div className="gr-slash-mode-tabs">
        <button
          type="button"
          className={`gr-slash-mode-btn${mode === "change" ? " is-active" : ""}`}
          onClick={() => setMode("change")}
        >
          <Sparkles size={12} aria-hidden="true" />
          <span>Change at this time</span>
        </button>
        <button
          type="button"
          className={`gr-slash-mode-btn${mode === "keep" ? " is-active" : ""}`}
          onClick={() => setMode("keep")}
        >
          <Lock size={12} aria-hidden="true" />
          <span>Keep untouched</span>
        </button>
      </div>

      <div className="gr-slash-time-row">
        <label className="gr-slash-field">
          <span>Start (sec)</span>
          <input
            type="number"
            min={0}
            max={safeMax}
            step={0.5}
            className="pp-input pp-input-xs"
            value={startSec}
            onChange={(e) => {
              const v = Math.max(0, Number(e.target.value) || 0);
              setStartSec(v);
              if (endSec <= v) setEndSec(Number((v + 2).toFixed(1)));
            }}
          />
        </label>
        <label className="gr-slash-field">
          <span>End (sec)</span>
          <input
            type="number"
            min={startSec + 0.5}
            max={safeMax}
            step={0.5}
            className="pp-input pp-input-xs"
            value={endSec}
            onChange={(e) =>
              setEndSec(Math.max(startSec + 0.5, Number(e.target.value) || startSec + 2))
            }
          />
        </label>
        <button
          type="button"
          className="pp-btn-ghost pp-btn-xs"
          style={{ alignSelf: "flex-end", height: 32 }}
          onClick={() => {
            const t = Number(Math.max(0, currentTime || 0).toFixed(1));
            setStartSec(t);
            setEndSec(Number(Math.min(safeMax, t + 3).toFixed(1)));
          }}
        >
          Use {fmtTimeSec(currentTime)}
        </button>
      </div>

      {mode === "change" ? (
        <>
          <div className="gr-slash-chip-grid">
            {TIME_ACTIONS.map((act) => (
              <button
                key={act.id}
                type="button"
                className={`gr-slash-pill${actionId === act.id ? " is-active" : ""}`}
                onClick={() => setActionId(act.id)}
              >
                {act.label}
              </button>
            ))}
          </div>
          <input
            type="text"
            className="pp-input pp-input-xs"
            placeholder={
              actionId === "add_text"
                ? 'Text to show (e.g. "Wait for the twist")'
                : "Optional detail (e.g. top-right, subtle zoom)"
            }
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
          />
        </>
      ) : (
        <p className="gr-slash-note">
          Locks <strong>{fmtTimeSec(startSec)} – {fmtTimeSec(endSec)}</strong> so AI Edit will NOT
          cut, speed up, or alter this segment.
        </p>
      )}

      <div className="gr-slash-popup-foot">
        <button type="button" className="pp-btn-ghost pp-btn-xs" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="pp-btn-primary pp-btn-xs"
          onClick={() => {
            const actionLabel =
              mode === "keep"
                ? "DO NOT change / keep untouched"
                : TIME_ACTIONS.find((a) => a.id === actionId)?.label || "Edit";
            const cleanDetail = detail.trim();
            const directiveText =
              mode === "keep"
                ? `/time ${startSec}s-${endSec}s: keep untouched (do not cut or alter)`
                : `/time ${startSec}s-${endSec}s: ${actionLabel}${cleanDetail ? ` ("${cleanDetail}")` : ""}`;
            onApply({
              id: `td_${Date.now()}`,
              startSec,
              endSec,
              mode,
              actionId,
              actionLabel,
              detail: cleanDetail,
              directiveText,
            });
          }}
        >
          Apply /time
        </button>
      </div>
    </div>
  );
}

export function TransitionsPreviewPopup({
  currentTransition = "crossfade",
  onApply,
  onClose,
}) {
  const [selectedId, setSelectedId] = useState(currentTransition || "crossfade");
  const [scope, setScope] = useState("all");
  const [playTick, setPlayTick] = useState(0);

  useEffect(() => {
    setPlayTick((t) => t + 1);
    const id = window.setInterval(() => {
      setPlayTick((t) => t + 1);
    }, 2200);
    return () => window.clearInterval(id);
  }, [selectedId]);

  const active = TRANSITION_PRESETS.find((t) => t.id === selectedId) || TRANSITION_PRESETS[0];

  return (
    <div className="gr-slash-popup is-wide" role="dialog" aria-label="Transitions preview">
      <div className="gr-slash-popup-head">
        <div className="gr-slash-popup-title">
          <Scissors size={14} aria-hidden="true" />
          <strong>/transitions — Live Mountain Preview</strong>
        </div>
        <button type="button" className="pp-icon-btn" onClick={onClose} aria-label="Close transitions">
          <X size={13} />
        </button>
      </div>

      <div className="gr-mtn-preview-stage">
        <img
          src={MOUNTAIN_PREVIEW_SRC}
          alt="Scene A mountain preview"
          className="gr-mtn-layer is-scene-a"
        />
        <img
          key={`${selectedId}-${playTick}`}
          src={MOUNTAIN_PREVIEW_SRC}
          alt="Scene B mountain transition preview"
          className={`gr-mtn-layer is-scene-b gr-tr-anim--${selectedId}`}
        />
        <span className="gr-mtn-badge">
          <Play size={10} aria-hidden="true" />
          <span>
            {active.label} · {active.duration}s
          </span>
        </span>
      </div>

      <div className="gr-slash-chip-grid">
        {TRANSITION_PRESETS.map((tr) => (
          <button
            key={tr.id}
            type="button"
            className={`gr-slash-pill${selectedId === tr.id ? " is-active" : ""}`}
            onMouseEnter={() => setSelectedId(tr.id)}
            onClick={() => setSelectedId(tr.id)}
          >
            {tr.label}
          </button>
        ))}
      </div>

      <div className="gr-slash-popup-foot">
        <div className="gr-slash-scope-pills">
          <button
            type="button"
            className={`gr-slash-pill${scope === "all" ? " is-active" : ""}`}
            onClick={() => setScope("all")}
          >
            All seams
          </button>
          <button
            type="button"
            className={`gr-slash-pill${scope === "next" ? " is-active" : ""}`}
            onClick={() => setScope("next")}
          >
            Next cut only
          </button>
        </div>
        <button
          type="button"
          className="pp-btn-primary pp-btn-xs"
          onClick={() =>
            onApply({
              transitionId: active.id,
              label: active.label,
              duration: active.duration,
              scope,
              directiveText: `/transitions ${active.label} (${active.duration}s, ${scope === "all" ? "all seams" : "next cut"})`,
            })
          }
        >
          Apply Transition
        </button>
      </div>
    </div>
  );
}

export function EffectsPreviewPopup({
  currentEffectId = "none",
  currentTime = 0,
  onApply,
  onClose,
}) {
  const [selectedId, setSelectedId] = useState(currentEffectId || "warm-film");
  const [scope, setScope] = useState("whole");

  const active = EFFECT_PRESETS.find((e) => e.id === selectedId) || EFFECT_PRESETS[0];

  return (
    <div className="gr-slash-popup is-wide" role="dialog" aria-label="Effects preview">
      <div className="gr-slash-popup-head">
        <div className="gr-slash-popup-title">
          <Sliders size={14} aria-hidden="true" />
          <strong>/effects — Live Look &amp; Motion Preview</strong>
        </div>
        <button type="button" className="pp-icon-btn" onClick={onClose} aria-label="Close effects">
          <X size={13} />
        </button>
      </div>

      <div className={`gr-mtn-preview-stage ${active.motion || ""}`}>
        <img
          src={MOUNTAIN_PREVIEW_SRC}
          alt={`${active.label} mountain preview`}
          className="gr-mtn-layer"
          style={{ filter: active.filter }}
        />
        <span className="gr-mtn-badge">
          <Wand2 size={10} aria-hidden="true" />
          <span>
            {active.label} — {active.desc}
          </span>
        </span>
      </div>

      <div className="gr-slash-chip-grid">
        {EFFECT_PRESETS.map((ef) => (
          <button
            key={ef.id}
            type="button"
            className={`gr-slash-pill${selectedId === ef.id ? " is-active" : ""}`}
            onMouseEnter={() => setSelectedId(ef.id)}
            onClick={() => setSelectedId(ef.id)}
          >
            {ef.label}
          </button>
        ))}
      </div>

      <div className="gr-slash-popup-foot">
        <div className="gr-slash-scope-pills">
          <button
            type="button"
            className={`gr-slash-pill${scope === "whole" ? " is-active" : ""}`}
            onClick={() => setScope("whole")}
          >
            Whole video
          </button>
          <button
            type="button"
            className={`gr-slash-pill${scope === "timestamp" ? " is-active" : ""}`}
            onClick={() => setScope("timestamp")}
          >
            At {fmtTimeSec(currentTime)}
          </button>
        </div>
        <button
          type="button"
          className="pp-btn-primary pp-btn-xs"
          onClick={() =>
            onApply({
              effectId: active.id,
              label: active.label,
              filter: active.filter,
              filterPreset: active.filterPreset,
              motion: active.motion,
              scope,
              directiveText:
                scope === "timestamp"
                  ? `/effects ${active.label} at ${fmtTimeSec(currentTime)}`
                  : `/effects ${active.label} (whole video)`,
            })
          }
        >
          Apply Effect
        </button>
      </div>
    </div>
  );
}

export function CaptionsCommandPopup({
  currentConfig = { enabled: true, styleId: "hormozi", position: "bottom" },
  onApply,
  onClose,
}) {
  const [styleId, setStyleId] = useState(
    currentConfig.enabled === false ? "off" : currentConfig.styleId || "hormozi"
  );
  const [position, setPosition] = useState(currentConfig.position || "bottom");

  return (
    <div className="gr-slash-popup" role="dialog" aria-label="Captions command">
      <div className="gr-slash-popup-head">
        <div className="gr-slash-popup-title">
          <Subtitles size={14} aria-hidden="true" />
          <strong>/captions — Word-Level Caption Style</strong>
        </div>
        <button type="button" className="pp-icon-btn" onClick={onClose} aria-label="Close captions">
          <X size={13} />
        </button>
      </div>

      <div className="gr-slash-chip-grid">
        {CAPTION_STYLE_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            className={`gr-slash-pill${styleId === opt.id ? " is-active" : ""}`}
            onClick={() => setStyleId(opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {styleId !== "off" && (
        <div className="gr-slash-popup-foot">
          <div className="gr-slash-scope-pills">
            {["bottom", "center", "top"].map((pos) => (
              <button
                key={pos}
                type="button"
                className={`gr-slash-pill${position === pos ? " is-active" : ""}`}
                onClick={() => setPosition(pos)}
              >
                {pos[0].toUpperCase() + pos.slice(1)}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="pp-btn-primary pp-btn-xs"
            onClick={() => {
              const found = CAPTION_STYLE_OPTIONS.find((c) => c.id === styleId);
              onApply({
                enabled: true,
                styleId,
                position,
                label: found?.label || styleId,
                directiveText: `/captions ${found?.label || styleId} (${position})`,
              });
            }}
          >
            Apply Captions
          </button>
        </div>
      )}

      {styleId === "off" && (
        <div className="gr-slash-popup-foot">
          <span className="gr-slash-note">Captions disabled for this edit.</span>
          <button
            type="button"
            className="pp-btn-primary pp-btn-xs"
            onClick={() =>
              onApply({
                enabled: false,
                styleId: "off",
                position,
                label: "Off",
                directiveText: "/captions off",
              })
            }
          >
            Turn Off
          </button>
        </div>
      )}
    </div>
  );
}

export function AudioCommandPopup({
  currentConfig = { muteClip: false, clipVolume: 100, fadeIn: true, fadeOut: true, duckMusic: true },
  onApply,
  onClose,
}) {
  const [muteClip, setMuteClip] = useState(Boolean(currentConfig.muteClip));
  const [clipVolume, setClipVolume] = useState(currentConfig.clipVolume ?? 100);
  const [fadeIn, setFadeIn] = useState(currentConfig.fadeIn !== false);
  const [fadeOut, setFadeOut] = useState(currentConfig.fadeOut !== false);
  const [duckMusic, setDuckMusic] = useState(currentConfig.duckMusic !== false);

  return (
    <div className="gr-slash-popup" role="dialog" aria-label="Audio command">
      <div className="gr-slash-popup-head">
        <div className="gr-slash-popup-title">
          <Volume2 size={14} aria-hidden="true" />
          <strong>/audio — Voice, Music &amp; Fades</strong>
        </div>
        <button type="button" className="pp-icon-btn" onClick={onClose} aria-label="Close audio">
          <X size={13} />
        </button>
      </div>

      <div className="gr-slash-chip-grid">
        <button
          type="button"
          className={`gr-slash-pill${muteClip ? " is-active" : ""}`}
          onClick={() => setMuteClip((v) => !v)}
        >
          {muteClip ? "Clip Muted" : "Mute Original Clip"}
        </button>
        <button
          type="button"
          className={`gr-slash-pill${fadeIn ? " is-active" : ""}`}
          onClick={() => setFadeIn((v) => !v)}
        >
          Fade In
        </button>
        <button
          type="button"
          className={`gr-slash-pill${fadeOut ? " is-active" : ""}`}
          onClick={() => setFadeOut((v) => !v)}
        >
          Fade Out
        </button>
        <button
          type="button"
          className={`gr-slash-pill${duckMusic ? " is-active" : ""}`}
          onClick={() => setDuckMusic((v) => !v)}
        >
          Duck Music Under Voice
        </button>
      </div>

      <label className="gr-slash-field">
        <span>Clip Volume ({muteClip ? "0%" : `${clipVolume}%`})</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          disabled={muteClip}
          value={clipVolume}
          onChange={(e) => setClipVolume(Number(e.target.value) || 0)}
        />
      </label>

      <div className="gr-slash-popup-foot">
        <button type="button" className="pp-btn-ghost pp-btn-xs" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="pp-btn-primary pp-btn-xs"
          onClick={() => {
            const parts = [
              muteClip ? "mute original clip" : `clip volume ${clipVolume}%`,
              fadeIn ? "fade in" : null,
              fadeOut ? "fade out" : null,
              duckMusic ? "duck music under voice" : null,
            ].filter(Boolean);
            onApply({
              muteClip,
              clipVolume,
              fadeIn,
              fadeOut,
              duckMusic,
              directiveText: `/audio ${parts.join(", ")}`,
            });
          }}
        >
          Apply Audio
        </button>
      </div>
    </div>
  );
}

export function HookCommandPopup({ onApply, onClose }) {
  const [hookText, setHookText] = useState(HOOK_TEMPLATES[0]);
  const [zoomIntro, setZoomIntro] = useState(true);

  return (
    <div className="gr-slash-popup" role="dialog" aria-label="Opening hook builder">
      <div className="gr-slash-popup-head">
        <div className="gr-slash-popup-title">
          <Flame size={14} aria-hidden="true" />
          <strong>/hook — 3-Second Opening Hook</strong>
        </div>
        <button type="button" className="pp-icon-btn" onClick={onClose} aria-label="Close hook">
          <X size={13} />
        </button>
      </div>

      <div className="gr-slash-chip-grid">
        {HOOK_TEMPLATES.map((tpl) => (
          <button
            key={tpl}
            type="button"
            className={`gr-slash-pill${hookText === tpl ? " is-active" : ""}`}
            onClick={() => setHookText(tpl)}
          >
            {tpl}
          </button>
        ))}
      </div>

      <input
        type="text"
        className="pp-input pp-input-xs"
        placeholder="Custom 0:00–0:03 hook headline..."
        value={hookText}
        onChange={(e) => setHookText(e.target.value)}
      />

      <div className="gr-slash-popup-foot">
        <button
          type="button"
          className={`gr-slash-pill${zoomIntro ? " is-active" : ""}`}
          onClick={() => setZoomIntro((v) => !v)}
        >
          Zoom punch-in (0–3s)
        </button>
        <button
          type="button"
          className="pp-btn-primary pp-btn-xs"
          disabled={!hookText.trim()}
          onClick={() =>
            onApply({
              id: `td_hook_${Date.now()}`,
              startSec: 0,
              endSec: 3,
              mode: "change",
              actionId: "add_text",
              actionLabel: "3s Hook",
              detail: hookText.trim(),
              zoomIntro,
              directiveText: `/hook 0s-3s: "${hookText.trim()}"${zoomIntro ? " + punch-in zoom" : ""}`,
            })
          }
        >
          Add 3s Hook
        </button>
      </div>
    </div>
  );
}

export function PacingCommandPopup({
  currentConfig = { silenceCut: "balanced", speed: 1, targetSec: "auto" },
  onApply,
  onClose,
}) {
  const [silenceCut, setSilenceCut] = useState(currentConfig.silenceCut || "balanced");
  const [speed, setSpeed] = useState(currentConfig.speed || 1);
  const [targetSec, setTargetSec] = useState(currentConfig.targetSec || "auto");

  return (
    <div className="gr-slash-popup" role="dialog" aria-label="Pacing command">
      <div className="gr-slash-popup-head">
        <div className="gr-slash-popup-title">
          <Gauge size={14} aria-hidden="true" />
          <strong>/pacing — Silence Cuts, Speed &amp; Length</strong>
        </div>
        <button type="button" className="pp-icon-btn" onClick={onClose} aria-label="Close pacing">
          <X size={13} />
        </button>
      </div>

      <div className="gr-slash-field">
        <span>Cut Quiet Pauses</span>
        <div className="gr-slash-chip-grid">
          {[
            { id: "off", label: "Off" },
            { id: "balanced", label: "Balanced" },
            { id: "tight", label: "Tight (Fast)" },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`gr-slash-pill${silenceCut === opt.id ? " is-active" : ""}`}
              onClick={() => setSilenceCut(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="gr-slash-field">
        <span>Playback Speed</span>
        <div className="gr-slash-chip-grid">
          {[1, 1.1, 1.2, 1.35].map((sp) => (
            <button
              key={sp}
              type="button"
              className={`gr-slash-pill${speed === sp ? " is-active" : ""}`}
              onClick={() => setSpeed(sp)}
            >
              {sp}x
            </button>
          ))}
        </div>
      </div>

      <div className="gr-slash-field">
        <span>Target Length</span>
        <div className="gr-slash-chip-grid">
          {["auto", "15s", "30s", "60s"].map((len) => (
            <button
              key={len}
              type="button"
              className={`gr-slash-pill${targetSec === len ? " is-active" : ""}`}
              onClick={() => setTargetSec(len)}
            >
              {len === "auto" ? "Auto" : len}
            </button>
          ))}
        </div>
      </div>

      <div className="gr-slash-popup-foot">
        <button type="button" className="pp-btn-ghost pp-btn-xs" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="pp-btn-primary pp-btn-xs"
          onClick={() =>
            onApply({
              silenceCut,
              speed,
              targetSec,
              directiveText: `/pacing pauses=${silenceCut}, speed=${speed}x${targetSec !== "auto" ? `, target=${targetSec}` : ""}`,
            })
          }
        >
          Apply Pacing
        </button>
      </div>
    </div>
  );
}
