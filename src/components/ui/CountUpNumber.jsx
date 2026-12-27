import { useEffect, useState } from "react";
import { animate, useMotionValue, useReducedMotion } from "motion/react";

function defaultCompact(num) {
  const n = Number(num || 0);
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(Math.round(n));
}

/**
 * Smooth numeric count-up readout (~450ms spring/ease, tabular-nums).
 * Jumps immediately to the final value when prefers-reduced-motion is enabled.
 */
export default function CountUpNumber({
  value,
  decimals = 0,
  prefix = "",
  suffix = "",
  compact = false,
  durationMs = 450,
  formatFn = null,
}) {
  const target = Number(value);
  const isValid = Number.isFinite(target);
  const prefersReduced = useReducedMotion();
  const mv = useMotionValue(isValid ? target : 0);
  const [display, setDisplay] = useState(isValid ? target : 0);

  useEffect(() => {
    if (!isValid) return undefined;
    if (prefersReduced) {
      mv.set(target);
      setDisplay(target);
      return undefined;
    }
    mv.set(0);
    const controls = animate(mv, target, {
      duration: Math.max(0.18, durationMs / 1000),
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => setDisplay(latest),
      onComplete: () => setDisplay(target),
    });
    return () => controls.stop();
  }, [target, isValid, prefersReduced, durationMs, mv]);

  if (!isValid) return <span>—</span>;

  let formatted = "";
  if (typeof formatFn === "function") {
    formatted = formatFn(display);
  } else if (compact) {
    formatted = defaultCompact(display);
  } else if (decimals > 0) {
    formatted = Number(display).toFixed(decimals);
  } else {
    formatted = String(Math.round(display));
  }

  return (
    <span className="tabular-nums" style={{ fontVariantNumeric: "tabular-nums" }}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}
