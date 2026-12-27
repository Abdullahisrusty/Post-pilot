import { useRef, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring } from "motion/react";

interface MagneticButtonProps {
  onClick?: () => void;
  className?: string;
  children: ReactNode;
  maxPullPx?: number;
}

/**
 * Subtle 2–4px magnetic spring pull strictly for desktop landing primary CTAs.
 * Automatically disabled on touch / coarse pointers and prefers-reduced-motion.
 */
export function MagneticButton({
  onClick,
  className = "",
  children,
  maxPullPx = 3,
}: MagneticButtonProps) {
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLButtonElement>(null);
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, { stiffness: 280, damping: 24, mass: 0.35 });
  const y = useSpring(rawY, { stiffness: 280, damping: 24, mass: 0.35 });

  const canMagnet = () => {
    if (prefersReduced || typeof window === "undefined") return false;
    return window.matchMedia?.("(pointer: fine) and (hover: hover)")?.matches ?? false;
  };

  const handleMouseMove = (e: ReactMouseEvent<HTMLButtonElement>) => {
    if (!canMagnet() || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const relX = (e.clientX - (rect.left + rect.width / 2)) / Math.max(1, rect.width / 2);
    const relY = (e.clientY - (rect.top + rect.height / 2)) / Math.max(1, rect.height / 2);
    rawX.set(Math.max(-1, Math.min(1, relX)) * maxPullPx);
    rawY.set(Math.max(-1, Math.min(1, relY)) * maxPullPx);
  };

  const handleMouseLeave = () => {
    rawX.set(0);
    rawY.set(0);
  };

  return (
    <motion.button
      ref={ref}
      type="button"
      style={{ x, y }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={onClick}
      className={className}
    >
      {children}
    </motion.button>
  );
}
