import { useEffect, useRef, useState } from "react";
import { Check, Copy, FolderPlus, PenLine, RotateCcw, Sparkles } from "lucide-react";
import MarketSignalStrip from "./MarketSignalStrip.jsx";
import MissingDiagnosisCard from "./MissingDiagnosisCard.jsx";
import MusicAdviceCard from "./MusicAdviceCard.jsx";
import ResultCard from "./ResultCard.jsx";
import VerdictBanner from "./VerdictBanner.jsx";
import ViewsEstimateCard from "./ViewsEstimateCard.jsx";

function formatBriefText(result, showViewsEstimate) {
  const lines = [
    `Post Pilot Brief`,
    `Niche: ${result.niche || "—"} | Tone: ${result.tone || "—"}`,
  ];

  if (result.marketDataAvailable && result.market_signal) {
    const ms = result.market_signal;
    lines.push(
      `Market Signal ("${ms.query}"): Median ${ms.medianViews?.toLocaleString("en-IN") || 0} views | Saturation: ${ms.saturation || "—"}`
    );
    if (Array.isArray(ms.outliers) && ms.outliers.length > 0) {
      lines.push("Top Outliers:");
      for (const o of ms.outliers.slice(0, 3)) {
        lines.push(`- ${o.title} (${o.channelTitle}) — ${o.outlierMultiplier}x (${o.views?.toLocaleString("en-IN")} views)`);
      }
    }
  }

  if (showViewsEstimate && result.views_range) {
    const v = result.views_range;
    lines.push(
      `Views Estimate: ${v.low} - ${v.high} (${v.confidence || "—"} confidence)${
        v.reason ? ` — ${v.reason}` : ""
      }`
    );
  }

  if (Array.isArray(result.missing) && result.missing.length > 0) {
    lines.push("", "What's Missing:");
    for (const item of result.missing) {
      lines.push(`- ${item}`);
    }
  }

  if (result.music_mood) {
    lines.push("", `Music Mood: ${result.music_mood}`);
  }
  if (Array.isArray(result.music_search_words) && result.music_search_words.length > 0) {
    lines.push(`Audio Search Terms: ${result.music_search_words.join(", ")}`);
  }
  if (result.filter_or_effects) {
    lines.push(`Filter & Effects: ${result.filter_or_effects}`);
  }
  if (result.verdict) {
    lines.push("", `Final Verdict${result.verdict_action ? ` (${result.verdict_action})` : ""}: ${result.verdict}`);
  }
  if (Array.isArray(result.title_hook_pivots) && result.title_hook_pivots.length > 0) {
    lines.push("", "Title & Opening-Hook Pivots:");
    for (const p of result.title_hook_pivots) {
      lines.push(`- ${p.title || "Option"} | Hook: ${p.hook || "—"}`);
    }
  }

  return lines.join("\n");
}

/**
 * Scannable analysis report rendering all fields from /api/analyze.
 */
export default function AnalysisResults({
  result,
  hasBaseline,
  activeProject,
  onSaveToProject,
  onRefine,
  onReset,
}) {
  const [copiedBrief, setCopiedBrief] = useState(false);
  const [savedProj, setSavedProj] = useState(false);
  const timerRef = useRef(null);
  const saveTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  if (!result) return null;

  const showViewsEstimate = Boolean(
    (hasBaseline || result.channel_baseline || result.market_signal?.channelBaseline) &&
      result.views_range
  );

  async function handleCopyBrief() {
    if (!navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(formatBriefText(result, showViewsEstimate));
      setCopiedBrief(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopiedBrief(false), 1800);
    } catch {
      // Ignore clipboard permission denials silently.
    }
  }

  return (
    <div className="pp-results" aria-live="polite">
      <div className="pp-results-bar">
        <div className="pp-results-heading">
          <span className="pp-section-eyebrow">Analysis Report</span>
          <div className="pp-meta-pills">
            {result.niche && (
              <span className="pp-meta-pill">
                <span className="pp-meta-pill-key">Niche</span>
                <span>{result.niche}</span>
              </span>
            )}
            {result.tone && (
              <span className="pp-meta-pill">
                <span className="pp-meta-pill-key">Tone</span>
                <span>{result.tone}</span>
              </span>
            )}
          </div>
        </div>

        <div className="pp-results-actions">
          {onSaveToProject && (
            <button
              type="button"
              className="pp-btn-ghost"
              onClick={() => {
                onSaveToProject();
                setSavedProj(true);
                if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
                saveTimerRef.current = setTimeout(() => setSavedProj(false), 2000);
              }}
            >
              {savedProj ? (
                <Check size={12} aria-hidden="true" />
              ) : (
                <FolderPlus size={12} aria-hidden="true" />
              )}
              <span>
                {savedProj
                  ? "Saved!"
                  : activeProject
                    ? "Update Project"
                    : "Save to Projects"}
              </span>
            </button>
          )}

          <button type="button" className="pp-btn-ghost" onClick={handleCopyBrief}>
            {copiedBrief ? (
              <Check size={12} aria-hidden="true" />
            ) : (
              <Copy size={12} aria-hidden="true" />
            )}
            <span>{copiedBrief ? "Copied" : "Copy Brief"}</span>
          </button>

          {onRefine && (
            <button type="button" className="pp-btn-ghost" onClick={onRefine}>
              <PenLine size={12} aria-hidden="true" />
              <span>Refine draft</span>
            </button>
          )}

          {onReset && (
            <button type="button" className="pp-btn-ghost" onClick={onReset}>
              <RotateCcw size={12} aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      <MarketSignalStrip result={result} />

      {showViewsEstimate && <ViewsEstimateCard viewsRange={result.views_range} />}

      <MissingDiagnosisCard items={result.missing} />

      <div className="pp-grid-2">
        <MusicAdviceCard
          mood={result.music_mood}
          searchWords={result.music_search_words}
        />

        <ResultCard icon={Sparkles} title="Filter & Effects">
          <p className="pp-body-text">{result.filter_or_effects || "—"}</p>
        </ResultCard>
      </div>

      <VerdictBanner
        verdict={result.verdict}
        action={result.verdict_action}
        pivots={result.title_hook_pivots}
      />
    </div>
  );
}
