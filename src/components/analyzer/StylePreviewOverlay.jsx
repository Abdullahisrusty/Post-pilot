import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Check, SlidersHorizontal, X } from "lucide-react";
import { saveInstantPreviewPref } from "./editorStorage.js";

/**
 * Plays a crisp, subtle wooden film clapperboard clap via Web Audio when UI sounds are enabled.
 */
function playClapperClackSound(enabled) {
  if (!enabled || typeof window === "undefined") return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.045);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
    setTimeout(() => ctx.close().catch(() => {}), 180);
  } catch {
    // Ignore Web Audio blocks
  }
}

/**
 * Preview-only interactive film clapperboard overlay for inspecting Color Looks & Vibes
 * with an Original <-> Preview split slider before committing. Never burned into export.
 */
export default function StylePreviewOverlay({
  previewItem,
  comparePct = 55,
  onChangeComparePct,
  uiSounds = false,
  instantPreview = false,
  onToggleInstantPreview,
  onApply,
  onCancel,
}) {
  const [clapped, setClapped] = useState(false);

  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

  useEffect(() => {
    if (!previewItem) {
      setClapped(false);
      return;
    }
    if (reducedMotion || instantPreview) {
      setClapped(true);
    } else {
      setClapped(false);
    }
  }, [previewItem, reducedMotion, instantPreview]);

  useEffect(() => {
    if (!previewItem) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel?.();
      } else if ((e.key === " " || e.key === "Enter") && !clapped) {
        e.preventDefault();
        triggerClap();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!previewItem) return null;

  function triggerClap() {
    if (clapped) return;
    playClapperClackSound(uiSounds);
    setClapped(true);
  }

  return (
    <div
      className="pp-clap-stage-overlay"
      role="region"
      aria-label={`Style preview: ${previewItem.label}`}
    >
      {/* Interactive Vertical Before/After Split Handle */}
      <div
        className="pp-clap-split-line"
        style={{ left: `${comparePct}%` }}
        aria-hidden="true"
      >
        <span className="pp-clap-split-tag is-left">Original</span>
        <span className="pp-clap-split-tag is-right">{previewItem.label}</span>
      </div>

      {/* Hinged Film Clapperboard (clickable to snap shut & reveal clean preview) */}
      {!clapped && (
        <button
          type="button"
          className="pp-clapperboard-card"
          onClick={triggerClap}
          title="Click or press Space / Enter to snap clapperboard"
        >
          <svg
            width="164"
            height="122"
            viewBox="0 0 164 122"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className="pp-clapperboard-svg"
          >
            {/* Hinged Top Slate Stick */}
            <motion.g
              initial={{ rotate: -14 }}
              animate={{ rotate: clapped ? 0 : -14 }}
              transition={{ type: "spring", stiffness: 520, damping: 24 }}
              style={{ transformOrigin: "14px 36px" }}
            >
              <rect x="10" y="14" width="144" height="22" rx="4" fill="#14181F" stroke="#F6F5F1" strokeWidth="1.5" />
              <path d="M26 15L38 35H52L40 15H26Z" fill="#F6F5F1" />
              <path d="M62 15L74 35H88L76 15H62Z" fill="#F6F5F1" />
              <path d="M98 15L110 35H124L112 15H98Z" fill="#F6F5F1" />
              <path d="M134 15L146 35H153V15H134Z" fill="#F6F5F1" />
            </motion.g>

            {/* Hinge Bolt */}
            <circle cx="16" cy="36" r="3.5" fill="#F6F5F1" stroke="#14181F" strokeWidth="1.2" />

            {/* Lower Slate Body */}
            <rect x="10" y="38" width="144" height="76" rx="6" fill="#14181F" fillOpacity="0.92" stroke="#F6F5F1" strokeWidth="1.5" />
            <line x1="18" y1="62" x2="146" y2="62" stroke="#94A3B8" strokeOpacity="0.45" strokeWidth="1" />
            <line x1="18" y1="86" x2="146" y2="86" stroke="#94A3B8" strokeOpacity="0.45" strokeWidth="1" />
            <text x="20" y="55" fill="#F6F5F1" fontSize="9.5" fontWeight="700" fontFamily="ui-monospace, monospace">
              TAKE · {String(previewItem.label || "LOOK").slice(0, 14).toUpperCase()}
            </text>
            <text x="20" y="77" fill="#CBD5E1" fontSize="8.5" fontFamily="Inter, sans-serif">
              Click slate or press Space
            </text>
            <text x="20" y="102" fill="#94A3B8" fontSize="8" fontFamily="ui-monospace, monospace">
              PREVIEW ONLY · NOT EXPORTED
            </text>
          </svg>
        </button>
      )}

      {/* Bottom Floating Compare & Commit Bar */}
      <div className="pp-clap-controls">
        <div className="pp-clap-slider-wrap">
          <SlidersHorizontal size={12} strokeWidth={1.6} />
          <span className="pp-clap-compare-lbl">Compare</span>
          <input
            type="range"
            min={0}
            max={100}
            value={comparePct}
            onChange={(e) => onChangeComparePct?.(Number(e.target.value))}
            aria-label="Original vs Preview split slider"
            className="pp-clap-range"
          />
          <span className="pp-clap-pct">{comparePct}%</span>
        </div>

        <label className="pp-clap-instant-check" title="Skip clapperboard snap animation next time">
          <input
            type="checkbox"
            checked={Boolean(instantPreview)}
            onChange={(e) => {
              const next = e.target.checked;
              saveInstantPreviewPref(next);
              onToggleInstantPreview?.(next);
            }}
          />
          <span>Instant preview</span>
        </label>

        <div className="pp-clap-actions">
          <button
            type="button"
            className="pp-btn-ghost pp-btn-xs"
            onClick={onCancel}
          >
            <X size={12} strokeWidth={1.6} />
            <span>Cancel</span>
          </button>
          <button
            type="button"
            className="pp-btn-primary pp-btn-xs"
            onClick={onApply}
          >
            <Check size={12} strokeWidth={1.7} />
            <span>Apply Look</span>
          </button>
        </div>
      </div>
    </div>
  );
}
