import { BRAND_NAME } from "../../config/brand";

interface BrandLogoProps {
  size?: number;
  variant?: "mark" | "full";
  className?: string;
}

/**
 * Minimalist geometric monochrome studio mark on a 24x24 integer grid:
 * architectural framing bracket + diagonal cut & upward momentum notch.
 */
export function BrandLogo({
  size = 20,
  variant = "mark",
  className = "",
}: BrandLogoProps) {
  const mark = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Left/Bottom Precision Frame */}
      <path
        d="M3 4H12V7.5H6.5V17.5H16.5V12H20V21H3V4Z"
        fill="currentColor"
      />
      {/* Upper-Right Momentum Cut / Play Notch */}
      <path
        d="M13.5 3H21V10.5L17.5 14V6.5H10L13.5 3Z"
        fill="currentColor"
      />
      {/* Crisp Diagonal Cut Accent */}
      <path
        d="M10.5 13.5L16.5 7.5"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="square"
      />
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
          fontWeight: 700,
          letterSpacing: "-0.03em",
          fontSize: Math.max(14, Math.round(size * 0.88)),
        }}
      >
        {BRAND_NAME}
      </span>
    </span>
  );
}

export default BrandLogo;
