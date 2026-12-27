import PostPilotLogo from "./PostPilotLogo.jsx";

/**
 * Fixed architectural studio backdrop with personalised PostPilot logo watermark,
 * subtle creator handle/niche stamp, and ambient depth orbs that refract through
 * the floating .pp-glass windows above it.
 */
export default function BackgroundWatermark({ handle = "", niche = "" }) {
  const cleanHandle = String(handle || "").replace(/^@/, "").trim();
  const cleanNiche = String(niche || "").trim();
  const stampText = cleanHandle
    ? `@${cleanHandle.toUpperCase()} · POSTPILOT STUDIO`
    : cleanNiche
      ? `${cleanNiche.toUpperCase()} · POSTPILOT STUDIO`
      : "POSTPILOT · CREATOR STUDIO";

  return (
    <div className="pp-bg-watermark" aria-hidden="true">
      <div className="pp-bg-grid" />
      <div className="pp-bg-orb pp-bg-orb-1" />
      <div className="pp-bg-orb pp-bg-orb-2" />

      {/* Repeating subtle diagonal brand mark pattern visible through frosted glass */}
      <div className="pp-bg-tiled-marks">
        <div className="pp-bg-mark-row">
          <span>POSTPILOT</span>
          <PostPilotLogo size={26} />
          <span>{cleanHandle ? `@${cleanHandle}` : "KNOW BEFORE YOU POST"}</span>
          <PostPilotLogo size={26} />
          <span>POSTPILOT</span>
        </div>
        <div className="pp-bg-mark-row is-offset">
          <span>{stampText}</span>
          <PostPilotLogo size={26} />
          <span>POSTPILOT</span>
          <PostPilotLogo size={26} />
          <span>{stampText}</span>
        </div>
        <div className="pp-bg-mark-row">
          <span>POSTPILOT</span>
          <PostPilotLogo size={26} />
          <span>{cleanHandle ? `@${cleanHandle}` : "SHORT-FORM STUDIO"}</span>
          <PostPilotLogo size={26} />
          <span>POSTPILOT</span>
        </div>
      </div>

      {/* Architectural centerpiece emblem + hairline rings */}
      <div className="pp-bg-centerpiece">
        <svg
          className="pp-bg-rings"
          viewBox="0 0 640 640"
          fill="none"
        >
          <circle cx="320" cy="320" r="150" stroke="currentColor" strokeWidth="1" strokeDasharray="4 8" />
          <circle cx="320" cy="320" r="235" stroke="currentColor" strokeWidth="1" />
          <circle cx="320" cy="320" r="310" stroke="currentColor" strokeWidth="0.75" strokeDasharray="2 10" />
          <line x1="10" y1="320" x2="630" y2="320" stroke="currentColor" strokeWidth="0.75" />
          <line x1="320" y1="10" x2="320" y2="630" stroke="currentColor" strokeWidth="0.75" />
        </svg>

        <div className="pp-bg-emblem">
          <PostPilotLogo size={170} />
          <span className="pp-bg-wordmark">PostPilot</span>
          <span className="pp-bg-personal-stamp">{stampText}</span>
        </div>
      </div>
    </div>
  );
}
