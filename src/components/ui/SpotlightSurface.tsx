import { useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";

interface SpotlightSurfaceProps {
  children: ReactNode;
  className?: string;
  tone?: "light" | "dark";
}

/**
 * Calm monochrome pointer-tracking spotlight for landing-page feature cards only.
 * Inactive on touch devices (pointer: coarse) and respects prefers-reduced-motion.
 */
export function SpotlightSurface({
  children,
  className = "",
  tone = "light",
}: SpotlightSurfaceProps) {
  const prefersReduced = useReducedMotion();
  const [coords, setCoords] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const handleMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (prefersReduced) return;
    if (typeof window !== "undefined" && !window.matchMedia?.("(pointer: fine)")?.matches) {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setCoords({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      active: true,
    });
  };

  const handleMouseLeave = () => {
    setCoords((prev) => (prev.active ? { ...prev, active: false } : prev));
  };

  const highlight =
    tone === "light"
      ? "rgba(255, 255, 255, 0.52)"
      : "rgba(244, 243, 239, 0.14)";

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`relative overflow-hidden ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{
          opacity: coords.active ? 1 : 0,
          background: `radial-gradient(200px circle at ${coords.x}px ${coords.y}px, ${highlight}, transparent 72%)`,
        }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
