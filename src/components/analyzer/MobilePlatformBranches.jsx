import BrandLogo from "../ui/BrandLogo";

const BRANCH_PLATFORMS = [
  { id: "youtube", label: "YouTube" },
  { id: "instagram", label: "Instagram" },
  { id: "facebook", label: "Facebook" },
];

function PlatformIcon({ id }) {
  if (id === "youtube") {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="2.5" y="5.5" width="19" height="13" rx="3.5" />
        <polygon points="10,9.5 15.5,12 10,14.5" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (id === "instagram") {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M13.5 21v-7.5H16l.4-3h-2.9V8.6c0-.9.3-1.5 1.6-1.5h1.5V4.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.4H8v3h2.7V21h2.8z" />
    </svg>
  );
}

/**
 * Mobile-only (<= 768px) minimalist GritReach branch hub shown above the
 * bottom-anchored Analyse box. Clicking any hanging platform opens Connect.
 */
export default function MobilePlatformBranches({
  connectedPlatforms = [],
  onOpenConnect,
}) {
  const connectedSet = new Set(
    (Array.isArray(connectedPlatforms) ? connectedPlatforms : []).map((p) =>
      String(p || "").toLowerCase()
    )
  );

  return (
    <div className="gr-mob-branch-hub" aria-label="Connected creator platforms">
      <div className="gr-mob-branch-stage">
        {/* Center GritReach medallion holding onto the 3 hanging platforms */}
        <button
          type="button"
          className="gr-mob-branch-core"
          onClick={onOpenConnect}
          aria-label="Connect your platforms in GritReach"
        >
          <BrandLogo size={26} theme="light" />
        </button>

        {/* Crisp hairline SVG branches hanging down to YouTube, Instagram, Facebook */}
        <svg
          className="gr-mob-branch-lines"
          viewBox="0 0 280 68"
          fill="none"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M140 2 C140 34, 46 24, 46 64"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeLinecap="round"
            opacity="0.22"
          />
          <path
            d="M140 2 L140 64"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeLinecap="round"
            opacity="0.22"
          />
          <path
            d="M140 2 C140 34, 234 24, 234 64"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeLinecap="round"
            opacity="0.22"
          />
          {/* Subtle animated light pulses traveling along the hanging branches */}
          <path
            d="M140 2 C140 34, 46 24, 46 64"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.55"
            className="gr-branch-pulse"
          />
          <path
            d="M140 2 L140 64"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.55"
            className="gr-branch-pulse is-delay-1"
          />
          <path
            d="M140 2 C140 34, 234 24, 234 64"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.55"
            className="gr-branch-pulse is-delay-2"
          />
        </svg>

        {/* 3 hanging platform pills (gentle wiggle) */}
        <div className="gr-mob-branch-nodes">
          {BRANCH_PLATFORMS.map((plat, idx) => {
            const isConnected = connectedSet.has(plat.id);
            return (
              <button
                key={plat.id}
                type="button"
                className={`gr-mob-branch-node is-wiggle-${idx}${isConnected ? " is-connected" : ""}`}
                onClick={onOpenConnect}
                aria-label={`${plat.label}${isConnected ? " connected" : " — connect"}`}
              >
                <span className="gr-mob-branch-icon">
                  <PlatformIcon id={plat.id} />
                </span>
                <span className="gr-mob-branch-label">{plat.label}</span>
                {isConnected && <span className="gr-mob-branch-dot" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
