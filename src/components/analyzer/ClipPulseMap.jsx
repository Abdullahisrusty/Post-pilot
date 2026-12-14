import { useRef, useState } from "react";
import { Activity, Repeat } from "lucide-react";
import { formatDuration } from "./videoUtils.js";

const W = 600;
const H = 82;
const PAD_Y = 8;

function buildLinePath(points, duration, getVal) {
  if (!Array.isArray(points) || points.length === 0 || !duration) return "";
  return points
    .map((pt, idx) => {
      const x = Math.min(W, Math.max(0, (pt.t / duration) * W));
      const v = Math.min(1, Math.max(0, getVal(pt)));
      const y = H - PAD_Y - v * (H - PAD_Y * 2);
      return `${idx === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

function buildAreaPath(points, duration, getVal) {
  const line = buildLinePath(points, duration, getVal);
  if (!line) return "";
  const lastX = Math.min(W, Math.max(0, (points[points.length - 1].t / duration) * W));
  const firstX = Math.min(W, Math.max(0, (points[0].t / duration) * W));
  return `${line} L ${lastX.toFixed(1)} ${H - PAD_Y} L ${firstX.toFixed(1)} ${H - PAD_Y} Z`;
}

/**
 * Interactive dual-trace Audio + Visual Motion ECG across the attached clip.
 * Click anywhere (or any friction pill) to jump straight to that timestamp.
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

  if (!clip || !clip.duration) return null;

  const duration = clip.duration;
  const audioSeries = clip.audio?.audioSeries || [];
  const motionSeries = clip.motionSeries || [];
  const deadAirRanges = clip.audio?.deadAirRanges || [];
  const staticHoldRanges = clip.staticHoldRanges || [];

  const hookWidth = Math.min(W, (Math.min(3, duration) / duration) * W);
  const playheadX = Math.min(W, Math.max(0, (currentTime / duration) * W));

  const audioLine = buildLinePath(audioSeries, duration, (p) => p.level);
  const audioArea = buildAreaPath(audioSeries, duration, (p) => p.level);
  const motionLine = buildLinePath(motionSeries, duration, (p) =>
    Math.min(1, p.deltaPct / 30)
  );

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
  const hasAudioDelay =
    clip.audio?.status === "analyzed" &&
    typeof clip.audio.audioStartDelaySec === "number" &&
    clip.audio.audioStartDelaySec >= 0.6;

  return (
    <div className="pp-pulse-box">
      <div className="pp-pulse-header">
        <div className="pp-pulse-title-wrap">
          <span className="pp-pulse-title">
            <Activity size={12} aria-hidden="true" />
            <span>Clip Pulse Map</span>
          </span>
          <div className="pp-pulse-legend" aria-hidden="true">
            <span className="pp-legend-item">
              <span className="pp-legend-dot is-audio" />
              Audio
            </span>
            <span className="pp-legend-item">
              <span className="pp-legend-dot is-motion" />
              Motion
            </span>
            {deadAirRanges.length > 0 && (
              <span className="pp-legend-item">
                <span className="pp-legend-dot is-dead" />
                Dead air
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          className={`pp-hook-loop-btn${loopingHook ? " is-active" : ""}`}
          onClick={onToggleHookLoop}
          title="Loop the first 3 seconds muted like a silent feed scroll"
        >
          <Repeat size={11} aria-hidden="true" />
          <span>{loopingHook ? "Looping 0–3s" : "Loop 3s Hook (Muted)"}</span>
        </button>
      </div>

      <div className="pp-pulse-chart-wrap">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="pp-pulse-svg"
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverX(null)}
          onClick={(e) => onSeek(getTimeAtPointer(e.clientX))}
          role="slider"
          aria-label="Clip audio and visual motion timeline"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
        >
          <defs>
            <linearGradient id="pp-audio-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgba(110, 123, 242, 0.34)" />
              <stop offset="100%" stopColor="rgba(110, 123, 242, 0.02)" />
            </linearGradient>
          </defs>

          {/* 0-3s Hook Window */}
          <rect
            x="0"
            y="0"
            width={hookWidth}
            height={H}
            fill="rgba(110, 123, 242, 0.1)"
          />
          <line
            x1={hookWidth}
            y1="0"
            x2={hookWidth}
            y2={H}
            stroke="rgba(110, 123, 242, 0.35)"
            strokeDasharray="3 3"
            strokeWidth="1"
          />

          {/* Dead-air bands */}
          {deadAirRanges.map((gap, idx) => {
            const gx = (gap.start / duration) * W;
            const gw = Math.max(4, ((gap.end - gap.start) / duration) * W);
            return (
              <rect
                key={`dead-${idx}`}
                x={gx}
                y="0"
                width={gw}
                height={H}
                fill="rgba(248, 113, 113, 0.18)"
              />
            );
          })}

          {/* Static visual hold underlines */}
          {staticHoldRanges.map((hold, idx) => {
            const hx = (hold.start / duration) * W;
            const hw = Math.max(6, ((hold.end - hold.start) / duration) * W);
            return (
              <rect
                key={`hold-${idx}`}
                x={hx}
                y={H - 4}
                width={hw}
                height="4"
                fill="rgba(251, 191, 36, 0.55)"
              />
            );
          })}

          {/* Audio curve */}
          {audioArea && <path d={audioArea} fill="url(#pp-audio-fill)" />}
          {audioLine && (
            <path
              d={audioLine}
              fill="none"
              stroke="rgba(165, 180, 252, 0.9)"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          )}

          {/* Visual motion curve */}
          {motionLine && (
            <path
              d={motionLine}
              fill="none"
              stroke="rgba(110, 231, 183, 0.85)"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          )}

          {/* Hover cursor */}
          {hoverX !== null && (
            <line
              x1={hoverX}
              y1="0"
              x2={hoverX}
              y2={H}
              stroke="rgba(255, 255, 255, 0.35)"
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
      </div>

      {/* Clickable timestamped friction diagnostics */}
      <div className="pp-pulse-findings">
        {hasAudioDelay && (
          <button
            type="button"
            className="pp-finding-pill is-warn"
            onClick={() => onSeek(0)}
            title="Jump to start"
          >
            Hook audio starts at {clip.audio.audioStartDelaySec.toFixed(1)}s
          </button>
        )}

        {deadAirRanges.map((gap, idx) => (
          <button
            key={`dead-pill-${idx}`}
            type="button"
            className="pp-finding-pill is-danger"
            onClick={() => onSeek(gap.start)}
            title={`Jump to dead air at ${gap.label}`}
          >
            Dead air {gap.label}
          </button>
        ))}

        {staticHoldRanges.map((hold, idx) => (
          <button
            key={`hold-pill-${idx}`}
            type="button"
            className="pp-finding-pill is-warn"
            onClick={() => onSeek(hold.start)}
            title={`Jump to static hold at ${hold.label}`}
          >
            Static hold {hold.label}
          </button>
        ))}

        {!hasAudioDelay && deadAirRanges.length === 0 && staticHoldRanges.length === 0 && (
          <span className="pp-finding-pill is-ok">
            Clean pacing · no dead-air gaps or 3s+ static holds detected
          </span>
        )}
      </div>
    </div>
  );
}
