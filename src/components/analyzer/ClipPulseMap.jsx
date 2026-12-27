import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Repeat,
  RotateCcw,
  RotateCw,
  Sparkles,
} from "lucide-react";
import { formatDuration } from "./videoUtils.js";

const W = 600;
const H = 128;
const PAD_Y = 16;

function sampleSeriesAt(series, timeSec, getVal, fallback = 0.5) {
  if (!Array.isArray(series) || series.length === 0) return fallback;
  let nearest = series[0];
  let bestDist = Math.abs((series[0].t || 0) - timeSec);
  for (let i = 1; i < series.length; i += 1) {
    const d = Math.abs((series[i].t || 0) - timeSec);
    if (d < bestDist) {
      bestDist = d;
      nearest = series[i];
    }
  }
  return Math.max(0, Math.min(1, Number(getVal(nearest)) || 0));
}

function buildCurvePath(points, maxCount) {
  const slice = points.slice(0, Math.max(2, maxCount));
  if (slice.length < 2) return "";
  return slice
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(" ");
}

function buildAreaPath(points, maxCount) {
  const slice = points.slice(0, Math.max(2, maxCount));
  if (slice.length < 2) return "";
  const line = buildCurvePath(points, maxCount);
  const last = slice[slice.length - 1];
  const first = slice[0];
  return `${line} L ${last.x.toFixed(1)} ${H - PAD_Y} L ${first.x.toFixed(1)} ${H - PAD_Y} Z`;
}

/**
 * Live-animated Video Engagement Observation Chart:
 * - Draws live from 0:00 across the uploaded video as it observes audio, motion & pacing.
 * - Pops up small diagnostic callout boxes whenever the line dips (exact second/minute + what's lacking).
 * - Shows a side note once scanning finishes and flips in 3D to reveal the full "Where to Improve & What's Missing" card.
 */
export default function ClipPulseMap({
  clip,
  currentTime,
  loopingHook,
  onToggleHookLoop,
  onSeek,
}) {
  const svgRef = useRef(null);
  const [hoverX, setHoverX] = useState(null);
  const [scanProgress, setScanProgress] = useState(0);
  const [scanKey, setScanKey] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [activeDipId, setActiveDipId] = useState(null);

  const duration = clip?.duration || 0;
  const clipIdentity = clip ? `${clip.name}-${clip.duration}-${clip.size}` : "";

  // Build real observed engagement curve + timestamped drop-off diagnostics from measured clip telemetry
  const analysis = useMemo(() => {
    if (!clip || !duration) {
      return { points: [], dips: [], missingNotes: [], avgScore: 0 };
    }

    const audioSeries = clip.audio?.audioSeries || [];
    const motionSeries = clip.motionSeries || [];
    const deadAirRanges = clip.audio?.deadAirRanges || [];
    const staticHoldRanges = clip.staticHoldRanges || [];
    const audioDelay = Number(clip.audio?.audioStartDelaySec || 0);

    const numSamples = 40;
    const points = [];
    for (let i = 0; i <= numSamples; i += 1) {
      const frac = i / numSamples;
      const t = frac * duration;
      const audioVal = sampleSeriesAt(audioSeries, t, (p) => p.level, 0.52);
      const motionVal = sampleSeriesAt(
        motionSeries,
        t,
        (p) => Math.min(1, (p.deltaPct || 0) / 26),
        0.48
      );

      const inDeadAir = deadAirRanges.some((g) => t >= g.start && t <= g.end);
      const inStatic = staticHoldRanges.some((h) => t >= h.start && t <= h.end);
      const slowHookStart = t <= 2.8 && audioDelay >= 0.65;

      let score = 0.28 + audioVal * 0.42 + motionVal * 0.34;
      if (inDeadAir) score -= 0.34;
      if (inStatic) score -= 0.24;
      if (slowHookStart) score -= 0.26;
      if (t <= 3 && !slowHookStart && motionVal > 0.45) score += 0.1;

      score = Math.max(0.1, Math.min(0.95, score));
      const x = frac * W;
      const y = H - PAD_Y - score * (H - PAD_Y * 2);
      points.push({ t, frac, score, x, y, inDeadAir, inStatic, slowHookStart });
    }

    // Extract timestamped dip callouts
    const dips = [];
    const pushDip = (timeSec, category, reason, fix) => {
      if (dips.some((d) => Math.abs(d.timeSec - timeSec) < Math.max(1.8, duration * 0.09))) {
        return;
      }
      const nearest = points.reduce(
        (best, pt) => (Math.abs(pt.t - timeSec) < Math.abs(best.t - timeSec) ? pt : best),
        points[0]
      );
      dips.push({
        id: `dip-${dips.length}-${Math.round(timeSec * 10)}`,
        timeSec,
        timeLabel: formatDuration(timeSec),
        category,
        reason,
        fix,
        x: nearest.x,
        y: nearest.y,
        frac: nearest.frac,
        pctX: Math.max(12, Math.min(88, (nearest.x / W) * 100)),
      });
    };

    if (audioDelay >= 0.6) {
      pushDip(
        Math.min(1.2, duration * 0.12),
        "Weak Opening Hook",
        `Lacking immediate voice/hook (${audioDelay.toFixed(1)}s silent start).`,
        "Trim the silent intro so your first spoken word hits at 0:00."
      );
    }

    for (const gap of deadAirRanges.slice(0, 3)) {
      const mid = (gap.start + gap.end) / 2;
      pushDip(
        mid,
        "Engagement Drop (Dead Air)",
        `Quiet audio gap at ${formatDuration(mid)} (${(gap.end - gap.start).toFixed(1)}s).`,
        `Cut the silence between ${formatDuration(gap.start)}–${formatDuration(gap.end)} or add a riser SFX.`
      );
    }

    for (const hold of staticHoldRanges.slice(0, 3)) {
      const mid = (hold.start + hold.end) / 2;
      pushDip(
        mid,
        "Lacking Visual Movement",
        `Static frame for ${(hold.end - hold.start).toFixed(1)}s — viewers scroll away.`,
        `Insert a 110% punch-in zoom, caption pop, or B-roll cutaway at ${formatDuration(mid)}.`
      );
    }

    // Catch sharpest local line drop if few explicit dips were recorded
    for (let i = 2; i < points.length - 1 && dips.length < 4; i += 1) {
      const drop = points[i - 1].score - points[i].score;
      if (drop >= 0.16 || points[i].score < 0.38) {
        const pt = points[i];
        pushDip(
          pt.t,
          pt.t < 3.5 ? "Hook Dip" : "Pacing Dip",
          pt.t < 3.5
            ? `Attention dips at ${formatDuration(pt.t)} — opening needs faster visual payoff.`
            : `Energy drops at ${formatDuration(pt.t)} — pacing slows down here.`,
          `Tighten the cut or add an animated text callout right at ${formatDuration(pt.t)}.`
        );
      }
    }

    dips.sort((a, b) => a.timeSec - b.timeSec);

    // Build concise "What's Missing" summary notes
    const missingNotes = [];
    if (audioDelay >= 0.6) {
      missingNotes.push("Missing instant 0-second spoken hook (audio starts late).");
    }
    if (deadAirRanges.length > 0) {
      missingNotes.push(
        `${deadAirRanges.length} dead-air pause${deadAirRanges.length > 1 ? "s" : ""} killing retention momentum.`
      );
    }
    if (staticHoldRanges.length > 0) {
      missingNotes.push(
        `${staticHoldRanges.length} static camera hold${staticHoldRanges.length > 1 ? "s" : ""} needing B-roll or zoom cuts.`
      );
    }
    if (clip.width && clip.height && clip.width > clip.height) {
      missingNotes.push("Clip is landscape (16:9) — reframe to 9:16 Vertical for Reels & Shorts.");
    }
    if (duration > 48) {
      missingNotes.push("Video runs over 45s — trim fluff or add a midpoint pattern interrupt.");
    }
    if (missingNotes.length === 0) {
      missingNotes.push("Strong pacing & audio energy! Add bold on-screen captions & a clear ending CTA.");
    }

    const avgScore = Math.round(
      (points.reduce((acc, p) => acc + p.score, 0) / Math.max(1, points.length)) * 100
    );

    return { points, dips, missingNotes, avgScore };
  }, [clip, duration]);

  // Run the live sweeping observation animation whenever a new clip is uploaded or replayed
  useEffect(() => {
    if (!clipIdentity) return undefined;
    setFlipped(false);
    setActiveDipId(null);
    setScanProgress(0.02);

    const totalMs = 2600;
    let rafId = 0;
    const startTs = performance.now();

    function step(now) {
      const p = Math.min(1, (now - startTs) / totalMs);
      setScanProgress(p);
      if (p < 1) {
        rafId = requestAnimationFrame(step);
      }
    }
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [clipIdentity, scanKey]);

  if (!clip || !duration) return null;

  const { points, dips, missingNotes, avgScore } = analysis;
  const visibleCount = Math.max(2, Math.round(scanProgress * points.length));
  const scanTip = points[Math.min(points.length - 1, visibleCount - 1)] || points[0];
  const revealedDips = dips.filter((d) => d.frac <= scanProgress + 0.02);
  const scanDone = scanProgress >= 0.99;

  // Determine which dip callout box to pop up live (either user-selected or most recently crossed during live scan)
  const focusedDip =
    (activeDipId && dips.find((d) => d.id === activeDipId)) ||
    revealedDips[revealedDips.length - 1] ||
    null;

  const linePath = buildCurvePath(points, visibleCount);
  const areaPath = buildAreaPath(points, visibleCount);
  const hookWidth = Math.min(W, (Math.min(3, duration) / duration) * W);
  const playheadX = Math.min(W, Math.max(0, (currentTime / duration) * W));

  function getTimeAtPointer(clientX) {
    const el = svgRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
    return frac * duration;
  }

  function handlePointerMove(e) {
    const el = svgRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
    setHoverX(frac * W);
  }

  const hoverTime = hoverX !== null ? (hoverX / W) * duration : null;

  return (
    <div className="pp-pulse-flip-stage">
      <div className={`pp-pulse-flip-inner${flipped ? " is-flipped" : ""}`}>
        {/* FRONT SIDE: Live Animated Observation Chart + Side Improvement Note */}
        <div className="pp-pulse-box pp-pulse-face is-front">
          <div className="pp-pulse-header">
            <div className="pp-pulse-title-wrap">
              <span className="pp-pulse-title">
                <Activity size={13} aria-hidden="true" />
                <span>
                  {scanDone
                    ? `Live Observation Complete · Score ${avgScore}/100`
                    : `Observing Video Live… ${formatDuration(scanTip?.t || 0)} / ${formatDuration(duration)}`}
                </span>
              </span>
              {!scanDone && <span className="pp-pulse-live-dot" aria-hidden="true" />}
            </div>

            <div className="pp-pulse-head-actions">
              <button
                type="button"
                className="pp-hook-loop-btn"
                onClick={() => setScanKey((k) => k + 1)}
                title="Replay live line observation"
              >
                <RotateCcw size={11} aria-hidden="true" />
                <span>Replay Scan</span>
              </button>
              <button
                type="button"
                className={`pp-hook-loop-btn${loopingHook ? " is-active" : ""}`}
                onClick={onToggleHookLoop}
              >
                <Repeat size={11} aria-hidden="true" />
                <span>{loopingHook ? "Looping 0–3s" : "Loop 3s Hook"}</span>
              </button>
              <button
                type="button"
                className="pp-hook-loop-btn is-flip-cta"
                onClick={() => setFlipped(true)}
                title="Flip chart to read where to improve and what's missing"
              >
                <RotateCw size={11} aria-hidden="true" />
                <span>Flip for Fixes</span>
              </button>
            </div>
          </div>

          <div className={`pp-pulse-live-layout${scanDone ? " has-side-note" : ""}`}>
            <div className="pp-pulse-chart-col">
              <div className="pp-pulse-chart-wrap is-live-tall">
                <svg
                  ref={svgRef}
                  viewBox={`0 0 ${W} ${H}`}
                  preserveAspectRatio="none"
                  className="pp-pulse-svg"
                  onPointerMove={handlePointerMove}
                  onPointerLeave={() => setHoverX(null)}
                  onClick={(e) => onSeek(getTimeAtPointer(e.clientX))}
                  role="slider"
                  aria-label="Live video engagement observation chart"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(duration)}
                  aria-valuenow={Math.round(currentTime)}
                >
                  <defs>
                    <linearGradient id="pp-live-eng-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="rgba(16, 185, 129, 0.34)" />
                      <stop offset="100%" stopColor="rgba(16, 185, 129, 0.02)" />
                    </linearGradient>
                  </defs>

                  {/* 0-3s Hook Window */}
                  <rect
                    x="0"
                    y="0"
                    width={hookWidth}
                    height={H}
                    fill="rgba(99, 102, 241, 0.1)"
                  />
                  <line
                    x1={hookWidth}
                    y1="0"
                    x2={hookWidth}
                    y2={H}
                    stroke="rgba(99, 102, 241, 0.4)"
                    strokeDasharray="3 3"
                    strokeWidth="1"
                  />

                  {/* Animated Engagement Curve */}
                  {areaPath && <path d={areaPath} fill="url(#pp-live-eng-fill)" />}
                  {linePath && (
                    <path
                      d={linePath}
                      fill="none"
                      stroke="#10b981"
                      strokeWidth="2.4"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  )}

                  {/* Dip markers on the line */}
                  {revealedDips.map((dip) => (
                    <g
                      key={dip.id}
                      style={{ cursor: "pointer" }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveDipId(dip.id);
                        onSeek(dip.timeSec);
                      }}
                    >
                      <circle
                        cx={dip.x}
                        cy={dip.y}
                        r={focusedDip?.id === dip.id ? 6 : 4.5}
                        fill="#ef4444"
                        stroke="#ffffff"
                        strokeWidth="1.5"
                      />
                    </g>
                  ))}

                  {/* Live scanning head */}
                  {!scanDone && scanTip && (
                    <>
                      <line
                        x1={scanTip.x}
                        y1="0"
                        x2={scanTip.x}
                        y2={H}
                        stroke="rgba(16, 185, 129, 0.65)"
                        strokeWidth="1.5"
                        strokeDasharray="3 2"
                      />
                      <circle
                        cx={scanTip.x}
                        cy={scanTip.y}
                        r="5"
                        fill="#10b981"
                        stroke="#ffffff"
                        strokeWidth="2"
                      />
                    </>
                  )}

                  {/* Hover line */}
                  {hoverX !== null && (
                    <line
                      x1={hoverX}
                      y1="0"
                      x2={hoverX}
                      y2={H}
                      stroke="rgba(255, 255, 255, 0.45)"
                      strokeWidth="1"
                    />
                  )}

                  {/* Active playhead */}
                  <line
                    x1={playheadX}
                    y1="0"
                    x2={playheadX}
                    y2={H}
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                </svg>

                <span className="pp-pulse-hook-tag" aria-hidden="true">
                  0–3s hook
                </span>

                {hoverTime !== null && (
                  <span
                    className="pp-pulse-hover-time"
                    style={{ left: `${(hoverX / W) * 100}%` }}
                    aria-hidden="true"
                  >
                    {formatDuration(hoverTime)}
                  </span>
                )}

                {/* Floating Dip Callout Box showing exact second/minute & what's lacking */}
                {focusedDip && (
                  <div
                    className="pp-pulse-dip-callout"
                    style={{ left: `${focusedDip.pctX}%` }}
                    role="status"
                  >
                    <div className="pp-pulse-dip-top">
                      <AlertTriangle size={11} />
                      <strong>
                        {focusedDip.timeLabel} · {focusedDip.category}
                      </strong>
                    </div>
                    <p>{focusedDip.reason}</p>
                  </div>
                )}
              </div>

              {/* Clickable timestamp drop pills */}
              <div className="pp-pulse-findings">
                {revealedDips.length === 0 ? (
                  <span className="pp-finding-pill is-ok">
                    {scanDone ? "Steady engagement across the whole clip!" : "Scanning video timeline..."}
                  </span>
                ) : (
                  revealedDips.map((dip) => (
                    <button
                      key={dip.id}
                      type="button"
                      className={`pp-finding-pill is-warn${
                        focusedDip?.id === dip.id ? " is-selected" : ""
                      }`}
                      onClick={() => {
                        setActiveDipId(dip.id);
                        onSeek(dip.timeSec);
                      }}
                    >
                      {dip.timeLabel} · {dip.category}
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Side Note right next to chart once observation finishes */}
            {scanDone && (
              <aside className="pp-pulse-side-note">
                <div className="pp-pulse-note-kicker">
                  <Sparkles size={12} />
                  <span>Observation Note</span>
                </div>
                <p className="pp-pulse-note-text">
                  {dips.length > 0
                    ? `Spotted ${dips.length} engagement dip${dips.length > 1 ? "s" : ""} where viewers may drop off.`
                    : "Your video pacing held strong from start to finish."}
                </p>
                <button
                  type="button"
                  className="pp-btn-primary pp-btn-xs"
                  onClick={() => setFlipped(true)}
                >
                  <RotateCw size={12} />
                  <span>Flip Chart · See Fixes</span>
                </button>
              </aside>
            )}
          </div>
        </div>

        {/* BACK SIDE: Flipped Chart — "Where to Improve & What's Missing" */}
        <div className="pp-pulse-box pp-pulse-face is-back">
          <div className="pp-pulse-header">
            <div className="pp-pulse-title-wrap">
              <span className="pp-pulse-title">
                <Sparkles size={13} aria-hidden="true" />
                <span>Where to Improve &amp; What&apos;s Missing ({avgScore}/100)</span>
              </span>
            </div>
            <button
              type="button"
              className="pp-hook-loop-btn is-flip-cta"
              onClick={() => setFlipped(false)}
            >
              <RotateCcw size={11} aria-hidden="true" />
              <span>Flip back to Live Chart</span>
            </button>
          </div>

          <div className="pp-pulse-back-grid">
            <div className="pp-pulse-back-col">
              <h4>Exact Seconds to Fix</h4>
              {dips.length === 0 ? (
                <p className="pp-pulse-back-ok">
                  <CheckCircle2 size={13} /> No major dead-air or static drops detected.
                </p>
              ) : (
                <ul className="pp-pulse-fix-list">
                  {dips.map((dip) => (
                    <li key={dip.id}>
                      <button
                        type="button"
                        className="pp-pulse-time-jump"
                        onClick={() => {
                          setFlipped(false);
                          setActiveDipId(dip.id);
                          onSeek(dip.timeSec);
                        }}
                      >
                        {dip.timeLabel}
                      </button>
                      <div>
                        <strong>{dip.category}:</strong> {dip.fix}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pp-pulse-back-col">
              <h4>What This Video Is Missing</h4>
              <ul className="pp-pulse-missing-list">
                {missingNotes.map((note, idx) => (
                  <li key={idx}>
                    <AlertTriangle size={12} />
                    <span>{note}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
