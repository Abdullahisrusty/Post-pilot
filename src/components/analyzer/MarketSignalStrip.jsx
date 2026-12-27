import { ExternalLink, Info, TrendingUp } from "lucide-react";
import ResultCard from "./ResultCard.jsx";
import CountUpNumber from "../ui/CountUpNumber.jsx";

function formatCompact(value) {
  const num = Number(value || 0);
  if (!Number.isFinite(num) || num <= 0) return "0";
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return num.toLocaleString("en-IN");
}

function getSaturationVariant(saturation) {
  const s = String(saturation || "").toLowerCase();
  if (s === "low") return "is-high"; // Low competition = favorable
  if (s === "high") return "is-low"; // High saturation = crowded
  return "is-medium";
}

/**
 * Compact minimalist Live Market Signal strip displaying computed YouTube Data API
 * median views, saturation signal, channel baseline, and top outlier references.
 */
export default function MarketSignalStrip({ result }) {
  if (!result) return null;

  const hasMarket = Boolean(result.marketDataAvailable && result.market_signal);
  const ms = result.market_signal || null;
  const channel = result.channel_baseline || ms?.channelBaseline || null;

  if (!hasMarket && result.marketDataAvailable === false && !channel) {
    return (
      <div className="pp-callout-note pp-market-fallback">
        <Info size={14} aria-hidden="true" />
        <span>
          Live Market Signal unavailable right now — connect YouTube in Accounts or configure{" "}
          <code>YOUTUBE_API_KEY</code> to benchmark real outliers.
        </span>
      </div>
    );
  }

  if (!hasMarket && !channel) return null;

  const outliers = Array.isArray(ms?.outliers) ? ms.outliers.slice(0, 3) : [];
  const topRefs =
    outliers.length > 0
      ? outliers
      : Array.isArray(ms?.topVideos)
        ? ms.topVideos.slice(0, 3)
        : [];
  const showingStrictOutliers = outliers.length > 0;
  const satVariant = getSaturationVariant(ms?.saturation);

  return (
    <ResultCard
      icon={TrendingUp}
      title="Live Market Signal"
      className="pp-market-card"
      action={
        <div className="pp-market-badges">
          {ms?.query && (
            <span className="pp-meta-pill pp-market-query-pill" title="YouTube search query checked">
              <span className="pp-meta-pill-key">Query</span>
              <span>{ms.query}</span>
            </span>
          )}
          {ms?.saturation && (
            <span className={`pp-confidence-badge ${satVariant}`}>
              <span className="pp-confidence-dot" aria-hidden="true" />
              {ms.saturation} saturation
            </span>
          )}
        </div>
      }
    >
      <div className="pp-market-stats">
        {ms && (
          <div className="pp-market-stat">
            <span className="pp-market-stat-label">Median Views</span>
            <strong className="pp-market-stat-value">
              {ms.sampleSize > 0 ? (
                <CountUpNumber value={ms.medianViews} compact formatFn={formatCompact} />
              ) : (
                "—"
              )}
            </strong>
          </div>
        )}

        {ms && (
          <div className="pp-market-stat">
            <span className="pp-market-stat-label">30d Activity</span>
            <strong className="pp-market-stat-value">
              {ms.sampleSize > 0 ? `${ms.recent30dCount}/${ms.sampleSize} recent` : "0 results"}
            </strong>
          </div>
        )}

        {channel && channel.recentCount > 0 && (
          <div className="pp-market-stat">
            <span className="pp-market-stat-label">
              Your Channel Avg{channel.channelTitle ? ` (${channel.channelTitle})` : ""}
            </span>
            <strong className="pp-market-stat-value">{formatCompact(channel.avgViews)}</strong>
          </div>
        )}
      </div>

      {ms?.saturationReason && (
        <p className="pp-market-note">
          {ms.saturationReason}
          {ms.cached ? " · 12h cache" : ""}
        </p>
      )}

      {topRefs.length > 0 && (
        <div className="pp-market-outliers">
          <div className="pp-subblock-label">
            <span>
              {showingStrictOutliers
                ? "Top outlier videos (views vs. channel size)"
                : `No 2x+ outliers in top ${ms?.sampleSize || topRefs.length} — top competing videos`}
            </span>
          </div>

          <ul className="pp-missing-list">
            {topRefs.map((item) => (
              <li key={item.id || item.title} className="pp-market-outlier-row">
                <div className="pp-market-outlier-main">
                  {item.url ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="pp-market-outlier-link"
                    >
                      <span>{item.title}</span>
                      <ExternalLink size={11} aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="pp-market-outlier-title">{item.title}</span>
                  )}
                  <span className="pp-market-outlier-meta">
                    {item.channelTitle} · {formatCompact(item.views)} views
                    {item.subscriberCount > 0 ? ` · ${formatCompact(item.subscriberCount)} subs` : ""}
                  </span>
                </div>

                {item.outlierMultiplier !== null && item.outlierMultiplier !== undefined ? (
                  <span
                    className={`pp-market-mult${
                      item.outlierMultiplier >= 2 ? " is-outlier" : ""
                    }`}
                    title={`${item.outlierMultiplier}x channel subscriber size`}
                  >
                    <CountUpNumber
                      value={item.outlierMultiplier}
                      decimals={Number(item.outlierMultiplier) % 1 === 0 ? 0 : 1}
                      suffix="x"
                    />
                  </span>
                ) : (
                  <span className="pp-market-mult">{formatCompact(item.views)}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </ResultCard>
  );
}
