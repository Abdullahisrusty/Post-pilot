import { ArrowUpRight, CheckCircle2, RotateCcw, Split } from "lucide-react";

function formatRange(viewsRange) {
  if (!viewsRange) return null;
  const low = Number(viewsRange.low);
  const high = Number(viewsRange.high);
  const fmt = (n) => (Number.isFinite(n) ? n.toLocaleString("en-IN") : String(n));
  return `${fmt(low)} – ${fmt(high)}`;
}

function VariantColumn({ label, draftText, data, hasBaseline, onPromote }) {
  const missingList = Array.isArray(data?.missing) ? data.missing.filter(Boolean) : [];
  const showViews = Boolean(hasBaseline && data?.views_range);

  return (
    <article className="pp-ab-card pp-glass">
      <header className="pp-ab-card-header">
        <div className="pp-ab-title-group">
          <span className="pp-ab-badge">{label}</span>
          <div className="pp-meta-pills">
            {data?.niche && <span className="pp-meta-pill">{data.niche}</span>}
            {data?.tone && <span className="pp-meta-pill">{data.tone}</span>}
          </div>
        </div>

        <button
          type="button"
          className="pp-btn-ghost"
          onClick={() => onPromote(draftText, data)}
          title={`Load ${label} into single-view report`}
        >
          <span>Use {label}</span>
          <ArrowUpRight size={12} aria-hidden="true" />
        </button>
      </header>

      <p className="pp-ab-prompt-preview">&ldquo;{draftText}&rdquo;</p>

      {showViews && (
        <div className="pp-ab-block">
          <span className="pp-ab-label">
            Views Estimate ({data.views_range.confidence || "—"} confidence)
          </span>
          <div className="pp-ab-views">{formatRange(data.views_range)}</div>
        </div>
      )}

      <div className="pp-ab-block pp-ab-verdict-box">
        <span className="pp-ab-label">
          Blunt Verdict{data?.verdict_action ? ` (${data.verdict_action})` : ""}
        </span>
        <p className="pp-ab-verdict">{data?.verdict || "—"}</p>
      </div>

      {data?.marketDataAvailable && data?.market_signal && (
        <div className="pp-ab-block">
          <span className="pp-ab-label">Live Market Signal</span>
          <div className="pp-meta-pills">
            <span className="pp-meta-pill">
              <span className="pp-meta-pill-key">Median</span>
              <span>{Number(data.market_signal.medianViews || 0).toLocaleString("en-IN")}</span>
            </span>
            <span className="pp-meta-pill">
              <span className="pp-meta-pill-key">Saturation</span>
              <span>{data.market_signal.saturation}</span>
            </span>
          </div>
        </div>
      )}

      <div className="pp-ab-block">
        <span className="pp-ab-label">Gaps Flagged ({missingList.length})</span>
        {missingList.length > 0 ? (
          <ul className="pp-ab-missing">
            {missingList.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        ) : (
          <div className="pp-ab-clean">
            <CheckCircle2 size={13} aria-hidden="true" />
            <span>No gaps flagged</span>
          </div>
        )}
      </div>

      {Array.isArray(data?.music_search_words) && data.music_search_words.length > 0 && (
        <div className="pp-ab-block">
          <span className="pp-ab-label">Audio Keywords</span>
          <div className="pp-chips">
            {data.music_search_words.map((w) => (
              <span key={w} className="pp-ab-chip">
                {w}
              </span>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}

/**
 * Side-by-side comparison of two real /api/analyze responses for Variant A and Variant B.
 */
export default function ABComparisonResults({
  comparison,
  hasBaseline,
  onPromoteVariant,
  onReset,
}) {
  if (!comparison) return null;

  return (
    <div className="pp-results" aria-live="polite">
      <div className="pp-results-bar">
        <div className="pp-results-heading">
          <span className="pp-section-eyebrow pp-ab-eyebrow">
            <Split size={12} aria-hidden="true" />
            <span>A / B Angle Comparison</span>
          </span>
        </div>

        <button type="button" className="pp-btn-ghost" onClick={onReset}>
          <RotateCcw size={12} aria-hidden="true" />
          <span>Reset</span>
        </button>
      </div>

      <div className="pp-ab-grid">
        <VariantColumn
          label="Variant A"
          draftText={comparison.a.text}
          data={comparison.a.result}
          hasBaseline={hasBaseline}
          onPromote={onPromoteVariant}
        />
        <VariantColumn
          label="Variant B"
          draftText={comparison.b.text}
          data={comparison.b.result}
          hasBaseline={hasBaseline}
          onPromote={onPromoteVariant}
        />
      </div>
    </div>
  );
}
