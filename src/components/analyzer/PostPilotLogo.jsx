/**
 * Crisp geometric PostPilot paper-plane mark matching public/favicon.svg.
 */
export default function PostPilotLogo({ size = 18, className = "" }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M6.5 16.8L13.8 13.8L24.5 7.5L15.4 17.6L17.8 25L14.6 19.2L6.5 16.8Z"
        fill="currentColor"
        fillOpacity="0.95"
      />
      <path
        d="M24.5 7.5L15.4 17.6L13.8 13.8L24.5 7.5Z"
        fill="currentColor"
        fillOpacity="0.58"
      />
    </svg>
  );
}
