import { BRAND_NAME } from "../../config/brand";

interface BrandLogoProps {
  size?: number;
  variant?: "mark" | "full";
  theme?: "dark" | "light" | "auto";
  className?: string;
}

/**
 * Official GritReach beveled monochrome GR emblem (mark only — no wordmark text baked in).
 * Renders crisp transparent PNG extracted from the user-supplied GR logo on both light & dark chrome.
 */
export function BrandLogo({
  size = 20,
  variant = "mark",
  theme = "auto",
  className = "",
}: BrandLogoProps) {
  const markFilter =
    theme === "dark"
      ? "none"
      : theme === "light"
        ? "drop-shadow(0 0 0.75px rgba(17, 17, 17, 0.55))"
        : "var(--gr-logo-filter, drop-shadow(0 0 0.65px rgba(17, 17, 17, 0.42)))";

  const mark = (
    <img
      src="/assets/gr-logo.png"
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
      decoding="async"
      className={`gr-brand-mark ${className}`}
      style={{
        width: size,
        height: size,
        objectFit: "contain",
        display: "block",
        flexShrink: 0,
        filter: markFilter,
      }}
    />
  );

  if (variant === "mark") return mark;

  return (
    <span
      className={`inline-flex items-center gap-2 ${className}`}
      style={{ lineHeight: 1 }}
    >
      {mark}
      <span
        style={{
          fontWeight: 800,
          letterSpacing: "-0.025em",
          fontSize: Math.max(14, Math.round(size * 0.88)),
        }}
      >
        {BRAND_NAME}
      </span>
    </span>
  );
}

export default BrandLogo;
