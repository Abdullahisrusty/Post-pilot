import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Plug, Unplug, X } from "lucide-react";
import PostPilotLogo from "./PostPilotLogo.jsx";
import { useLiquidGlass } from "./useLiquidGlass.js";

const APPS = [
  {
    id: "instagram",
    name: "Instagram",
    subtitle: "Reels & audio sync",
    color: "#f472b6",
  },
  {
    id: "youtube",
    name: "YouTube",
    subtitle: "Shorts & retention",
    color: "#f87171",
  },
  {
    id: "facebook",
    name: "Facebook",
    subtitle: "Reels & cross-posting",
    color: "#60a5fa",
  },
];

function AppIcon({ id }) {
  if (id === "instagram") {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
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
        <circle cx="17.25" cy="6.75" r="1.15" fill="currentColor" />
      </svg>
    );
  }

  if (id === "youtube") {
    return (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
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
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M14.2 13.5H16.6L17.5 9.9H14.2V8.1C14.2 7.1 14.6 6.3 15.9 6.3H17.6V3.1C16.8 3 15.8 2.9 14.8 2.9C12.1 2.9 10.3 4.5 10.3 7.6V9.9H7.4V13.5H10.3V21.1H14.2V13.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

function buildCordPath(ax, ay, bx, by) {
  const dy = by - ay;
  const pull = Math.max(36, Math.abs(dy) * 0.52);
  const cp1x = ax;
  const cp1y = ay + pull;
  const cp2x = bx;
  const cp2y = by - pull * 0.72;
  return `M ${ax.toFixed(1)} ${ay.toFixed(1)} C ${cp1x.toFixed(1)} ${cp1y.toFixed(
    1
  )}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${bx.toFixed(1)} ${by.toFixed(1)}`;
}

function LinkStubModal({ app, onClose }) {
  const { ref, glassProps } = useLiquidGlass(0.3);

  useEffect(() => {
    if (!app) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [app, onClose]);

  if (!app) return null;

  return (
    <div
      className="pp-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pp-stub-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={ref} {...glassProps} className="pp-modal pp-glass">
        <div className="pp-modal-header">
          <div className="pp-modal-title-row">
            <span
              className={`pp-stub-app-badge pp-stub-app-badge--${app.id}`}
              aria-hidden="true"
            >
              <AppIcon id={app.id} />
            </span>
            <div>
              <h2 id="pp-stub-modal-title" className="pp-modal-title">
                Link {app.name} Account
              </h2>
              <span className="pp-stub-status">Backend integration pending</span>
            </div>
          </div>
          <button
            type="button"
            className="pp-icon-btn"
            onClick={onClose}
            aria-label="Close popup"
          >
            <X size={15} />
          </button>
        </div>

        <p className="pp-modal-desc">
          <strong>{app.name}</strong> is now tethered to PostPilot. Live OAuth and account syncing
          for {app.name} aren&apos;t active yet—once you hook up your backend, this popup will
          complete the account authorization flow.
        </p>

        <div className="pp-stub-preview">
          <div className="pp-field">
            <label htmlFor="pp-stub-handle" className="pp-label">
              {app.name} handle or channel URL{" "}
              <span className="pp-optional-badge">coming soon</span>
            </label>
            <input
              id="pp-stub-handle"
              type="text"
              className="pp-input"
              disabled
              placeholder={`Connect your ${app.name} profile once backend is live`}
            />
          </div>
        </div>

        <div className="pp-modal-actions">
          <span className="pp-stub-connected-note">
            <Check size={13} aria-hidden="true" />
            <span>Logo connected</span>
          </span>

          <div className="pp-modal-actions-right">
            <button type="button" className="pp-btn-primary" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Interactive Connect Accounts view: drag a string from the PostPilot logo
 * down to Instagram, YouTube, or Facebook to tether and open its account link popup.
 */
export default function ConnectAccountsView({
  connectedIds,
  onConnectPlatform,
  onDisconnectPlatform,
  onBackToAnalyzer,
}) {
  const stageRef = useRef(null);
  const sourcePortRef = useRef(null);
  const cardRefs = useRef({});
  const socketRefs = useRef({});

  const [coords, setCoords] = useState({
    width: 740,
    height: 360,
    source: { x: 370, y: 88 },
    targets: {},
  });
  const [dragState, setDragState] = useState(null);
  const [activeStubApp, setActiveStubApp] = useState(null);
  const { ref: glassStageRef, glassProps } = useLiquidGlass(0.22);

  const measureLayout = useCallback(() => {
    const stage = stageRef.current;
    const sourcePort = sourcePortRef.current;
    if (!stage || !sourcePort) return;

    const stageRect = stage.getBoundingClientRect();
    const portRect = sourcePort.getBoundingClientRect();

    const source = {
      x: portRect.left - stageRect.left + portRect.width / 2,
      y: portRect.top - stageRect.top + portRect.height / 2,
    };

    const targets = {};
    for (const app of APPS) {
      const sock = socketRefs.current[app.id];
      const card = cardRefs.current[app.id];
      if (!sock || !card) continue;
      const sockRect = sock.getBoundingClientRect();
      const cardRect = card.getBoundingClientRect();
      targets[app.id] = {
        x: sockRect.left - stageRect.left + sockRect.width / 2,
        y: sockRect.top - stageRect.top + sockRect.height / 2,
        box: {
          left: cardRect.left - stageRect.left - 14,
          right: cardRect.right - stageRect.left + 14,
          top: cardRect.top - stageRect.top - 22,
          bottom: cardRect.bottom - stageRect.top + 14,
        },
      };
    }

    setCoords({
      width: stageRect.width,
      height: stageRect.height,
      source,
      targets,
    });
  }, []);

  useLayoutEffect(() => {
    measureLayout();
    const raf = requestAnimationFrame(measureLayout);
    window.addEventListener("resize", measureLayout);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", measureLayout);
    };
  }, [measureLayout, connectedIds]);

  function findHoveredTarget(x, y, latestTargets) {
    for (const app of APPS) {
      const t = latestTargets[app.id];
      if (!t?.box) continue;
      if (x >= t.box.left && x <= t.box.right && y >= t.box.top && y <= t.box.bottom) {
        return app.id;
      }
    }
    return null;
  }

  function handleStartDrag(e) {
    e.preventDefault();
    measureLayout();
    const stage = stageRef.current;
    if (!stage) return;

    const stageRect = stage.getBoundingClientRect();
    const px = e.clientX - stageRect.left;
    const py = e.clientY - stageRect.top;

    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDragState({
      pointerId: e.pointerId,
      x: px,
      y: py,
      hoveredId: findHoveredTarget(px, py, coords.targets),
    });
  }

  function handleMoveDrag(e) {
    if (!dragState) return;
    const stage = stageRef.current;
    if (!stage) return;
    const stageRect = stage.getBoundingClientRect();
    const px = e.clientX - stageRect.left;
    const py = e.clientY - stageRect.top;
    const hoveredId = findHoveredTarget(px, py, coords.targets);
    setDragState({ ...dragState, x: px, y: py, hoveredId });
  }

  function handleEndDrag(e) {
    if (!dragState) return;
    const stage = stageRef.current;
    let targetId = dragState.hoveredId;

    if (stage && !targetId) {
      const stageRect = stage.getBoundingClientRect();
      const px = e.clientX - stageRect.left;
      const py = e.clientY - stageRect.top;
      targetId = findHoveredTarget(px, py, coords.targets);
    }

    setDragState(null);

    if (targetId) {
      onConnectPlatform(targetId);
      const matched = APPS.find((a) => a.id === targetId);
      if (matched) setActiveStubApp(matched);
    }
  }

  function handleOpenOrConnect(app) {
    if (!connectedIds.includes(app.id)) {
      onConnectPlatform(app.id);
    }
    setActiveStubApp(app);
  }

  const dragEndPoint = dragState
    ? dragState.hoveredId && coords.targets[dragState.hoveredId]
      ? coords.targets[dragState.hoveredId]
      : { x: dragState.x, y: dragState.y }
    : null;

  return (
    <section className="pp-connect-view" aria-label="Connect social accounts">
      <div className="pp-connect-header">
        <div>
          <h1 className="pp-title">Connect your accounts.</h1>
          <p className="pp-subtitle">
            Pull a string down from the PostPilot logo to Instagram, YouTube, or Facebook to link
            them together.
          </p>
        </div>

        <button type="button" className="pp-btn-ghost" onClick={onBackToAnalyzer}>
          <ArrowLeft size={13} aria-hidden="true" />
          <span>Back to Analyzer</span>
        </button>
      </div>

      <div
        ref={(el) => {
          stageRef.current = el;
          glassStageRef.current = el;
        }}
        {...glassProps}
        className="pp-connect-stage pp-glass"
        onPointerMove={handleMoveDrag}
        onPointerUp={handleEndDrag}
        onPointerCancel={() => setDragState(null)}
      >
        <div className="pp-rig-grid-bg" aria-hidden="true" />

        {/* Dynamic SVG Strings Layer */}
        <svg
          className="pp-connect-svg"
          viewBox={`0 0 ${Math.max(1, coords.width)} ${Math.max(1, coords.height)}`}
          fill="none"
          aria-hidden="true"
        >
          {APPS.map((app) => {
            const isConnected = connectedIds.includes(app.id);
            const target = coords.targets[app.id];
            if (!isConnected || !target) return null;
            return (
              <path
                key={app.id}
                d={buildCordPath(coords.source.x, coords.source.y, target.x, target.y)}
                stroke={app.color}
                strokeOpacity="0.82"
                strokeWidth="2"
                strokeLinecap="round"
                className="pp-connected-cord"
              />
            );
          })}

          {dragState && dragEndPoint && (
            <g>
              <path
                d={buildCordPath(
                  coords.source.x,
                  coords.source.y,
                  dragEndPoint.x,
                  dragEndPoint.y
                )}
                stroke={
                  dragState.hoveredId
                    ? APPS.find((a) => a.id === dragState.hoveredId)?.color || "#f4f4f5"
                    : "rgba(244, 244, 245, 0.8)"
                }
                strokeWidth="2"
                strokeDasharray={dragState.hoveredId ? undefined : "5 4"}
                strokeLinecap="round"
              />
              <circle
                cx={dragEndPoint.x}
                cy={dragEndPoint.y}
                r="5.5"
                fill={
                  dragState.hoveredId
                    ? APPS.find((a) => a.id === dragState.hoveredId)?.color || "#f4f4f5"
                    : "#f4f4f5"
                }
              />
            </g>
          )}
        </svg>

        {/* Top PostPilot Logo Anchor + Pull Cord Port */}
        <div className="pp-connect-top">
          <div className="pp-connect-logo-card">
            <div className="pp-connect-logo-inner">
              <span className="pp-rig-anchor-mark">
                <PostPilotLogo size={17} />
              </span>
              <span className="pp-connect-logo-title">PostPilot</span>
            </div>

            <button
              ref={sourcePortRef}
              type="button"
              className={`pp-cord-port${dragState ? " is-dragging" : ""}`}
              onPointerDown={handleStartDrag}
              title="Drag string down to an app below"
              aria-label="Pull string from PostPilot logo to connect an app"
            >
              <Plug size={12} aria-hidden="true" />
              <span>{dragState ? "Drop onto an app…" : "Pull string to connect"}</span>
            </button>
          </div>
        </div>

        {/* Bottom 3 App Nodes */}
        <div className="pp-connect-apps-grid">
          {APPS.map((app) => {
            const isConnected = connectedIds.includes(app.id);
            const isHovered = dragState?.hoveredId === app.id;
            return (
              <div
                key={app.id}
                ref={(el) => {
                  cardRefs.current[app.id] = el;
                }}
                className={`pp-app-node pp-app-node--${app.id}${
                  isConnected ? " is-connected" : ""
                }${isHovered ? " is-drop-target" : ""}`}
              >
                <span
                  ref={(el) => {
                    socketRefs.current[app.id] = el;
                  }}
                  className={`pp-app-socket${isConnected ? " is-connected" : ""}${
                    isHovered ? " is-drop-target" : ""
                  }`}
                  aria-hidden="true"
                />

                <div className="pp-app-icon-box">
                  <AppIcon id={app.id} />
                </div>

                <div className="pp-app-meta">
                  <div className="pp-app-name">{app.name}</div>
                  <div className="pp-app-sub">
                    {isHovered
                      ? "Release to connect"
                      : isConnected
                        ? "Connected"
                        : app.subtitle}
                  </div>
                </div>

                <div className="pp-app-actions">
                  {isConnected ? (
                    <>
                      <button
                        type="button"
                        className="pp-btn-ghost"
                        onClick={() => handleOpenOrConnect(app)}
                      >
                        Link Account
                      </button>
                      <button
                        type="button"
                        className="pp-icon-btn"
                        onClick={() => onDisconnectPlatform(app.id)}
                        title={`Disconnect ${app.name}`}
                        aria-label={`Disconnect ${app.name}`}
                      >
                        <Unplug size={13} />
                      </button>
                    </>
                  ) : (
                    <span className="pp-drop-hint">
                      {dragState ? "Drop cord here" : "Awaiting string"}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <LinkStubModal app={activeStubApp} onClose={() => setActiveStubApp(null)} />
    </section>
  );
}
