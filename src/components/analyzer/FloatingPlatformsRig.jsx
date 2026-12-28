import { useEffect, useRef, useState } from "react";
import PostPilotLogo from "./PostPilotLogo.jsx";

const PLATFORMS = [
  {
    id: "instagram",
    label: "Instagram",
    anchor: { x: 114, y: 52 },
    base: { x: 56, y: 134 },
    phase: 0.2,
    freqX: 0.72,
    freqY: 1.05,
    ampX: 4.5,
    ampY: 6.5,
    ampRot: 3.2,
  },
  {
    id: "youtube",
    label: "YouTube",
    anchor: { x: 140, y: 52 },
    base: { x: 140, y: 162 },
    phase: 2.1,
    freqX: 0.58,
    freqY: 0.92,
    ampX: 3.5,
    ampY: 7.5,
    ampRot: 2.4,
  },
  {
    id: "facebook",
    label: "Facebook",
    anchor: { x: 166, y: 52 },
    base: { x: 224, y: 130 },
    phase: 4.0,
    freqX: 0.66,
    freqY: 1.12,
    ampX: 4.5,
    ampY: 6.0,
    ampRot: 3.0,
  },
];

const TILE_HALF = 22;

function PlatformGlyph({ id }) {
  if (id === "instagram") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect
          x="3"
          y="3"
          width="18"
          height="18"
          rx="5"
          stroke="currentColor"
          strokeWidth="1.75"
        />
        <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.75" />
        <circle cx="17.25" cy="6.75" r="1.1" fill="currentColor" />
      </svg>
    );
  }

  if (id === "youtube") {
    return (
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect
          x="2.5"
          y="5.2"
          width="19"
          height="13.6"
          rx="4"
          stroke="currentColor"
          strokeWidth="1.75"
        />
        <path d="M10.2 9.4L15.4 12L10.2 14.6V9.4Z" fill="currentColor" />
      </svg>
    );
  }

  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M14.2 13.5H16.6L17.5 9.9H14.2V8.1C14.2 7.1 14.6 6.3 15.9 6.3H17.6V3.1C16.8 3 15.8 2.9 14.8 2.9C12.1 2.9 10.3 4.5 10.3 7.6V9.9H7.4V13.5H10.3V21.1H14.2V13.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

function buildStringPath(ax, ay, bx, by, sway) {
  const dy = by - ay;
  const cp1x = ax + (bx - ax) * 0.22;
  const cp1y = ay + dy * 0.48;
  const cp2x = ax + (bx - ax) * 0.78 + sway * 0.45;
  const cp2y = by - dy * 0.24;
  return `M ${ax.toFixed(2)} ${ay.toFixed(2)} C ${cp1x.toFixed(2)} ${cp1y.toFixed(
    2
  )}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${bx.toFixed(2)} ${by.toFixed(2)}`;
}

/**
 * Kinetic suspended mobile: the PostPilot logo holds floating Instagram, YouTube,
 * and Facebook icons on dynamic curved strings.
 */
export default function FloatingPlatformsRig() {
  const pathRefs = useRef({});
  const nodeRefs = useRef({});
  const hoveredRef = useRef(null);
  const [hoveredId, setHoveredId] = useState(null);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    function updateFrame(t) {
      for (const p of PLATFORMS) {
        const isHovered = hoveredRef.current === p.id;
        const dx = prefersReduced ? 0 : Math.sin(t * p.freqX + p.phase) * p.ampX;
        const dy = prefersReduced
          ? 0
          : Math.cos(t * p.freqY + p.phase * 1.3) * p.ampY + (isHovered ? -5 : 0);
        const rot = prefersReduced
          ? 0
          : Math.sin(t * p.freqX + p.phase + 0.7) * p.ampRot;

        const node = nodeRefs.current[p.id];
        if (node) {
          node.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(
            2
          )}px, 0) rotate(${rot.toFixed(2)}deg)`;
        }

        const path = pathRefs.current[p.id];
        if (path) {
          const claspX = p.base.x + dx;
          const claspY = p.base.y - TILE_HALF + dy;
          path.setAttribute(
            "d",
            buildStringPath(p.anchor.x, p.anchor.y, claspX, claspY, dx)
          );
        }
      }
    }

    if (prefersReduced) {
      updateFrame(0);
      return undefined;
    }

    let frameId = 0;
    const start = performance.now();

    function tick(now) {
      const elapsed = (now - start) / 1000;
      updateFrame(elapsed);
      frameId = requestAnimationFrame(tick);
    }

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, []);

  function handleHover(id) {
    hoveredRef.current = id;
    setHoveredId(id);
  }

  return (
    <div
      className="pp-rig"
      aria-label="Post Pilot logo tethered to floating Instagram, YouTube, and Facebook icons"
    >
      <div className="pp-rig-grid-bg" aria-hidden="true" />

      {/* Curved tether strings */}
      <svg
        className="pp-rig-strings"
        viewBox="0 0 280 204"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="pp-string-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--rig-string-start, rgba(255,255,255,0.34))" />
            <stop offset="100%" stopColor="var(--rig-string-end, rgba(255,255,255,0.14))" />
          </linearGradient>
        </defs>
        {PLATFORMS.map((p) => {
          const isActive = hoveredId === p.id;
          return (
            <g key={p.id}>
              <path
                ref={(el) => {
                  pathRefs.current[p.id] = el;
                }}
                d={buildStringPath(
                  p.anchor.x,
                  p.anchor.y,
                  p.base.x,
                  p.base.y - TILE_HALF,
                  0
                )}
                className={`pp-rig-string pp-rig-string--${p.id}${
                  isActive ? " is-active" : ""
                }`}
                stroke="url(#pp-string-grad)"
                strokeWidth={isActive ? "1.5" : "1.15"}
                strokeLinecap="round"
              />
              <circle
                cx={p.anchor.x}
                cy={p.anchor.y}
                r="2.1"
                className="pp-rig-eyelet"
              />
            </g>
          );
        })}
      </svg>

      {/* PostPilot central anchor badge */}
      <div className="pp-rig-anchor">
        <span className="pp-rig-anchor-mark">
          <PostPilotLogo size={16} />
        </span>
        <span className="pp-rig-anchor-name">Post Pilot</span>
      </div>

      {/* Floating tethered platform charms */}
      {PLATFORMS.map((p) => (
        <div
          key={p.id}
          ref={(el) => {
            nodeRefs.current[p.id] = el;
          }}
          style={{
            left: `${p.base.x - TILE_HALF}px`,
            top: `${p.base.y - TILE_HALF}px`,
          }}
          className={`pp-rig-charm pp-rig-charm--${p.id}${
            hoveredId === p.id ? " is-active" : ""
          }`}
          onMouseEnter={() => handleHover(p.id)}
          onMouseLeave={() => handleHover(null)}
          onFocus={() => handleHover(p.id)}
          onBlur={() => handleHover(null)}
          tabIndex={0}
          role="img"
          aria-label={p.label}
        >
          <span className="pp-rig-clasp" aria-hidden="true" />
          <PlatformGlyph id={p.id} />
          <span className="pp-rig-tooltip" aria-hidden="true">
            {p.label}
          </span>
        </div>
      ))}
    </div>
  );
}
