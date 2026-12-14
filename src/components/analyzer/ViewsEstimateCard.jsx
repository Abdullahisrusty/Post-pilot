import { BarChart3 } from "lucide-react";
import ResultCard from "./ResultCard.jsx";

function formatViewCount(value) {
  if (value === null || value === undefined || value === "") return "—";
  const num = Number(value);
  return Number.isFinite(num) ? num.toLocaleString("en-IN") : String(value);
}

function getConfidenceVariant(confidence) {
  const normalized = String(confidence || "").toLowerCase();
  if (normalized.includes("high")) return "is-high";
  if (normalized.includes("medium") || normalized.includes("med")) return "is-medium";
  if (normalized.includes("low")) return "is-low";
  return "is-default";
}

/**
 * Displays the calibrated views range and confidence level when usual views were provided.
 */
export default function ViewsEstimateCard({ viewsRange }) {
  if (!viewsRange) return null;

  const variant = getConfidenceVariant(viewsRange.confidence);
  const confidenceLabel = viewsRange.confidence
    ? `${viewsRange.confidence} confidence`
    : "Estimate";

  return (
    <ResultCard
      icon={BarChart3}
      title="Realistic Views Estimate"
      action={
        <span className={`pp-confidence-badge ${variant}`}>
          <span className="pp-confidence-dot" aria-hidden="true" />
          {confidenceLabel}
        </span>
      }
    >
      <div className="pp-views-layout">
        <div>
          <div className="pp-views-range">
            {formatViewCount(viewsRange.low)} – {formatViewCount(viewsRange.high)}
            <span className="pp-views-unit">views</span>
          </div>
          {viewsRange.reason && <p className="pp-views-reason">{viewsRange.reason}</p>}
        </div>
      </div>
    </ResultCard>
  );
}
