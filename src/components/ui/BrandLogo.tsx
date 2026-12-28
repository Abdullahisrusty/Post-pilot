import { BRAND_NAME } from "../../config/brand";

interface BrandLogoProps {
  size?: number;
  variant?: "mark" | "full";
  theme?: "dark" | "light" | "auto";
  className?: string;
}

/**
 * Beveled monochrome interlocked GR monogram on a 64x64 architectural grid.
 * Adapts crisply to true-black dark surfaces (#000000/#18181b) and off-white light surfaces (#F7F7F5/#FFFFFF).
 */
export function BrandLogo({
  size = 20,
  variant = "mark",
  theme = "auto",
  className = "",
}: BrandLogoProps) {
  const isLight = theme === "light";
  const isDark = theme === "dark";

  // Palette tokens tuned for zero-disappearance on light cards AND crisp bezel contrast on true-black chrome
  const keyline = isLight
    ? "#111111"
    : isDark
      ? "#FFFFFF"
      : "var(--gr-logo-keyline, #111111)";
  const channel = isLight
    ? "#14181F"
    : isDark
      ? "#0A0A0A"
      : "var(--gr-logo-channel, #0D1015)";
  const facetHi = "#FFFFFF";
  const facetMid = isLight ? "#E4E4E7" : "#D4D4D8";
  const facetLo = isLight ? "#A1A1AA" : "#9CA3AF";

  const mark = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={`gr-brand-mark ${className}`}
      aria-hidden="true"
    >
      {/* Outer angular GR silhouette + inner charcoal channel */}
      <path
        d="M11 22L21 11L32 19L39 14L53 16L48 25L53 33L44 40L52 53H41L35 42H29V53H19V45L11 38V22Z"
        fill={channel}
        stroke={keyline}
        strokeWidth="2.8"
        strokeLinejoin="miter"
      />
      {/* G peaked diagonal roof crest */}
      <polygon points="13,22 21,13 31,20 26,25 18,22" fill={facetHi} />
      {/* G angular outer hexagonal-left spine */}
      <polygon points="13,22 18,22 18,36 13,38" fill={facetMid} />
      {/* G lower bevel */}
      <polygon points="13,38 18,36 27,36 27,44 21,44" fill={facetLo} />
      {/* G stepped inner hook & dropped vertical lower stem */}
      <polygon points="21,31 31,31 31,38 27,38 27,51 21,51" fill={facetHi} />
      {/* R pointed upper-right ear/wing */}
      <polygon points="32,20 40,15 51,17 45,24 36,24" fill={facetHi} />
      {/* R interlocked spine */}
      <polygon points="32,20 36,24 36,41 32,41" fill={facetMid} />
      {/* R outer shoulder facet */}
      <polygon points="45,24 51,17 47,26 51,32 42,38 36,34 43,29" fill={facetMid} />
      {/* R decisive diagonal right leg */}
      <polygon points="36,36 42,36 50,51 42,51 35,40" fill={facetHi} />
      {/* Crisp triangular counter cutout */}
      <polygon points="37,25 43,25 37,31" fill={channel} />
    </svg>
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
