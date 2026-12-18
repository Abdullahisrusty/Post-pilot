import { useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  BarChart3,
  Check,
  Copy,
  Film,
  Music,
  Sliders,
  Sparkles,
} from "lucide-react";
import { PROJECT_STATUSES, getChecklistProgress } from "./projectsStore.js";
import { useLiquidGlass } from "./useLiquidGlass.js";

/**
 * Creator Insights window: aggregates real local telemetry from Projects & Analysis History,
 * plus an interactive short-form Reach & Conversion Simulator.
 */
export default function InsightsView({
  projects,
  history,
  connectedCount,
  onOpenAnalyzer,
  onOpenProjects,
}) {
  const [simViews, setSimViews] = useState(10000);
  const [simSaveRate, setSimSaveRate] = useState(4.2);
  const [simShareRate, setSimShareRate] = useState(1.8);
  const [copiedWord, setCopiedWord] = useState("");

  const { ref: simGlassRef, glassProps: simGlassProps } = useLiquidGlass(0.18);

  const telemetry = useMemo(() => {
    const stageCounts = {};
    for (const st of PROJECT_STATUSES) stageCounts[st.id] = 0;
    let checklistPctSum = 0;
    const nicheCounts = {};
    const audioTerms = new Set();
    const recentGaps = [];

    for (const p of projects) {
      if (stageCounts[p.status] !== undefined) stageCounts[p.status] += 1;
      checklistPctSum += getChecklistProgress(p).pct;
      const n = (p.result?.niche || p.niche || "").trim();
      if (n) nicheCounts[n] = (nicheCounts[n] || 0) + 1;

      if (p.result) {
        for (const w of p.result.music_search_words || []) audioTerms.add(w);
        for (const m of p.result.missing || []) {
          recentGaps.push({ text: m, source: p.title });
        }
      }
    }

    for (const h of history) {
      const n = (h.result?.niche || h.niche || "").trim();
      if (n) nicheCounts[n] = (nicheCounts[n] || 0) + 1;
      for (const w of h.result?.music_search_words || []) audioTerms.add(w);
      for (const m of h.result?.missing || []) {
        if (!recentGaps.some((g) => g.text === m)) {
          recentGaps.push({ text: m, source: h.ideaLabel });
        }
      }
    }

    const avgReadiness =
      projects.length > 0 ? Math.round(checklistPctSum / projects.length) : 0;
    const analyzedCount =
      projects.filter((p) => Boolean(p.result)).length + history.length;

    const topNiches = Object.entries(nicheCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    return {
      stageCounts,
      avgReadiness,
      analyzedCount,
      topNiches,
      audioTerms: Array.from(audioTerms).slice(0, 12),
      recentGaps: recentGaps.slice(0, 6),
    };
  }, [projects, history]);

  const simNumbers = useMemo(() => {
    const saves = Math.round((simViews * simSaveRate) / 100);
    const shares = Math.round((simViews * simShareRate) / 100);
    const follows = Math.round(simViews * 0.004 + saves * 0.08 + shares * 0.12);
    return { saves, shares, follows };
  }, [simViews, simSaveRate, simShareRate]);

  async function handleCopyTerm(word) {
    if (!navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(word);
      setCopiedWord(word);
      setTimeout(() => setCopiedWord(""), 1400);
    } catch {
      // Ignore clipboard failures.
    }
  }

  return (
    <section className="pp-window" aria-label="Creator Insights">
      <div className="pp-window-header">
        <div>
          <span className="pp-section-eyebrow">Studio Telemetry</span>
          <h1 className="pp-window-title">Insights &amp; Readiness</h1>
          <p className="pp-window-subtitle">
            Live local breakdown of your video pipeline, recurring Analyzer feedback, saved
            audio directions, and reach benchmarks.
          </p>
        </div>

        <div className="pp-window-actions">
          <button type="button" className="pp-btn-ghost" onClick={onOpenProjects}>
            <Film size={14} aria-hidden="true" />
            <span>Open Projects</span>
          </button>
          <button type="button" className="pp-btn-primary" onClick={onOpenAnalyzer}>
            <Sparkles size={14} aria-hidden="true" />
            <span>Analyze Idea</span>
          </button>
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="pp-kpi-grid">
        <div className="pp-kpi-card pp-glass">
          <span className="pp-kpi-label">Total Videos</span>
          <strong className="pp-kpi-value">{projects.length}</strong>
          <span className="pp-kpi-sub">
            {telemetry.stageCounts.ready || 0} ready · {telemetry.stageCounts.published || 0}{" "}
            published
          </span>
        </div>

        <div className="pp-kpi-card pp-glass">
          <span className="pp-kpi-label">Pre-Flight Readiness</span>
          <strong className="pp-kpi-value">{telemetry.avgReadiness}%</strong>
          <span className="pp-kpi-sub">Avg. checklist completion across projects</span>
        </div>

        <div className="pp-kpi-card pp-glass">
          <span className="pp-kpi-label">AI Audits Run</span>
          <strong className="pp-kpi-value">{telemetry.analyzedCount}</strong>
          <span className="pp-kpi-sub">Saved verdicts &amp; history runs</span>
        </div>

        <div className="pp-kpi-card pp-glass">
          <span className="pp-kpi-label">Linked Channels</span>
          <strong className="pp-kpi-value">{connectedCount}/3</strong>
          <span className="pp-kpi-sub">IG Reels, YT Shorts &amp; Facebook</span>
        </div>
      </div>

      <div className="pp-insights-grid">
        {/* Pipeline Distribution */}
        <article className="pp-card pp-glass">
          <div className="pp-card-header">
            <BarChart3 size={15} className="pp-card-icon" aria-hidden="true" />
            <h2 className="pp-card-title">Pipeline Breakdown</h2>
          </div>

          <div className="pp-stage-bars">
            {PROJECT_STATUSES.map((st) => {
              const count = telemetry.stageCounts[st.id] || 0;
              const pct =
                projects.length > 0 ? Math.round((count / projects.length) * 100) : 0;
              return (
                <div key={st.id} className="pp-stage-bar-row">
                  <div className="pp-stage-bar-meta">
                    <span>{st.label}</span>
                    <span>{count}</span>
                  </div>
                  <div className="pp-stage-bar-track">
                    <div
                      className={`pp-stage-bar-fill is-tone-${st.tone}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {telemetry.topNiches.length > 0 && (
            <div className="pp-insights-subblock">
              <span className="pp-drawer-section-label">Active Niches</span>
              <div className="pp-chip-wrap">
                {telemetry.topNiches.map(([nicheName, count]) => (
                  <span key={nicheName} className="pp-meta-pill">
                    <span>{nicheName}</span>
                    <span className="pp-meta-pill-key">×{count}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </article>

        {/* Recurring Diagnosis & Audio Palette */}
        <article className="pp-card pp-glass">
          <div className="pp-card-header">
            <AlertCircle size={15} className="pp-card-icon" aria-hidden="true" />
            <h2 className="pp-card-title">Recurring Gaps to Fix</h2>
          </div>

          {telemetry.recentGaps.length === 0 ? (
            <p className="pp-body-text">
              Run an idea through the Analyzer to track recurring gaps across your drafts.
            </p>
          ) : (
            <ul className="pp-gap-list">
              {telemetry.recentGaps.map((g, idx) => (
                <li key={idx}>
                  <span className="pp-gap-text">{g.text}</span>
                  <span className="pp-gap-src">{g.source}</span>
                </li>
              ))}
            </ul>
          )}

          {telemetry.audioTerms.length > 0 && (
            <div className="pp-insights-subblock">
              <span className="pp-drawer-section-label">
                <Music size={11} aria-hidden="true" /> Saved Audio Search Terms
              </span>
              <div className="pp-chip-wrap">
                {telemetry.audioTerms.map((term) => (
                  <button
                    key={term}
                    type="button"
                    className="pp-audio-chip"
                    onClick={() => handleCopyTerm(term)}
                    title="Copy search term"
                  >
                    {copiedWord === term ? <Check size={11} /> : <Copy size={11} />}
                    <span>{term}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </article>
      </div>

      {/* Reach & Engagement Simulator */}
      <article ref={simGlassRef} {...simGlassProps} className="pp-card pp-glass pp-sim-card">
        <div className="pp-card-header">
          <Activity size={15} className="pp-card-icon" aria-hidden="true" />
          <h2 className="pp-card-title">Short-Form Reach &amp; Conversion Benchmarks</h2>
          <span className="pp-optional-badge">interactive estimator</span>
        </div>

        <div className="pp-sim-grid">
          <div className="pp-sim-controls">
            <div className="pp-field">
              <span className="pp-label">Target views</span>
              <div className="pp-pill-group">
                {[1000, 5000, 10000, 50000, 100000].map((v) => (
                  <button
                    key={v}
                    type="button"
                    className={`pp-view-pill${simViews === v ? " is-active" : ""}`}
                    onClick={() => setSimViews(v)}
                  >
                    {v >= 1000 ? `${v / 1000}k` : v}
                  </button>
                ))}
              </div>
            </div>

            <label className="pp-sim-slider">
              <div className="pp-field-header">
                <span className="pp-label">
                  <Sliders size={11} aria-hidden="true" /> Save rate
                </span>
                <span className="pp-optional-badge">{simSaveRate.toFixed(1)}%</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="10"
                step="0.5"
                value={simSaveRate}
                onChange={(e) => setSimSaveRate(Number(e.target.value))}
              />
            </label>

            <label className="pp-sim-slider">
              <div className="pp-field-header">
                <span className="pp-label">Share / DM send rate</span>
                <span className="pp-optional-badge">{simShareRate.toFixed(1)}%</span>
              </div>
              <input
                type="range"
                min="0.2"
                max="6"
                step="0.2"
                value={simShareRate}
                onChange={(e) => setSimShareRate(Number(e.target.value))}
              />
            </label>
          </div>

          <div className="pp-sim-outputs">
            <div className="pp-sim-out-box">
              <span>Projected Saves</span>
              <strong>{simNumbers.saves.toLocaleString()}</strong>
            </div>
            <div className="pp-sim-out-box">
              <span>Projected Shares</span>
              <strong>{simNumbers.shares.toLocaleString()}</strong>
            </div>
            <div className="pp-sim-out-box">
              <span>Est. New Followers</span>
              <strong>~{simNumbers.follows.toLocaleString()}</strong>
            </div>
          </div>
        </div>
      </article>
    </section>
  );
}
