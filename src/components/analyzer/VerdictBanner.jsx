import { useEffect, useRef, useState } from "react";
import { Check, Copy, Terminal } from "lucide-react";
import { useLiquidGlass } from "./useLiquidGlass.js";

function getActionBadgeClass(action) {
  const norm = String(action || "").toLowerCase();
  if (norm === "post") return "is-high";
  if (norm === "skip") return "is-low";
  if (norm === "pivot") return "is-medium";
  return "is-default";
}

/**
 * Editorial glass callout presenting the blunt final verdict (Post / Pivot / Skip)
 * and optional sharper title + opening-hook pivots.
 */
export default function VerdictBanner({ verdict, action, pivots }) {
  const { ref, glassProps } = useLiquidGlass(0.3);
  const [copiedIdx, setCopiedIdx] = useState(-1);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  if (!verdict) return null;

  const cleanPivots = Array.isArray(pivots)
    ? pivots.filter((p) => p && (p.title || p.hook))
    : [];

  async function handleCopyPivot(pivot, idx) {
    if (!navigator.clipboard?.writeText) return;
    const text = [
      pivot.title ? `Title: ${pivot.title}` : "",
      pivot.hook ? `Opening Hook: ${pivot.hook}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopiedIdx(-1), 1600);
    } catch {
      // Ignore clipboard failures
    }
  }

  return (
    <section
      ref={ref}
      {...glassProps}
      className="pp-verdict-card pp-glass"
      aria-label="Final Verdict"
    >
      <header className="pp-card-header">
        <h3 className="pp-card-title">
          <Terminal size={14} strokeWidth={1.8} aria-hidden="true" />
          <span>Final Verdict</span>
        </h3>
        {action && (
          <span className={`pp-confidence-badge ${getActionBadgeClass(action)}`}>
            <span className="pp-confidence-dot" aria-hidden="true" />
            {action}
          </span>
        )}
      </header>
      <p className="pp-verdict-text">{verdict}</p>

      {cleanPivots.length > 0 && (
        <div className="pp-subblock">
          <div className="pp-subblock-label">
            <span>Sharper title &amp; opening-hook pivots</span>
            <span>Click copy to grab</span>
          </div>
          <div className="pp-pivot-list">
            {cleanPivots.map((pivot, idx) => (
              <div key={`${idx}-${pivot.title || pivot.hook}`} className="pp-pivot-row">
                <div className="pp-pivot-copy">
                  {pivot.title && <div className="pp-pivot-title">{pivot.title}</div>}
                  {pivot.hook && (
                    <div className="pp-pivot-hook">
                      <strong>Hook:</strong> {pivot.hook}
                    </div>
                  )}
                  {pivot.why && <div className="pp-pivot-why">{pivot.why}</div>}
                </div>
                <button
                  type="button"
                  className={`pp-chip-copy${copiedIdx === idx ? " is-copied" : ""}`}
                  onClick={() => handleCopyPivot(pivot, idx)}
                  title="Copy title and opening hook"
                >
                  {copiedIdx === idx ? (
                    <Check size={12} aria-hidden="true" />
                  ) : (
                    <Copy size={12} aria-hidden="true" />
                  )}
                  <span>{copiedIdx === idx ? "Copied" : "Copy"}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
