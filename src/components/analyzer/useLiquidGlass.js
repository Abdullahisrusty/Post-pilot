import { useCallback, useEffect, useRef } from "react";

/**
 * Ultra-low-sensitivity iOS-26-inspired liquid glass specular sheen & micro-tilt.
 * Updates DOM style directly via rAF with zero React re-renders.
 */
export function useLiquidGlass(maxTilt = 0.45) {
  const ref = useRef(null);
  const rafRef = useRef(0);
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia) {
      reducedMotionRef.current = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
    }
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handlePointerMove = useCallback(
    (e) => {
      if (reducedMotionRef.current || e.pointerType === "touch") return;
      if (document.documentElement.dataset.glassMotion === "off") return;
      const el = ref.current;
      if (!el) return;

      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;

      const rx = (0.5 - ny) * maxTilt * 2;
      const ry = (nx - 0.5) * maxTilt * 2;

      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        el.style.setProperty("--gx", `${(nx * 100).toFixed(1)}%`);
        el.style.setProperty("--gy", `${(ny * 100).toFixed(1)}%`);
        el.style.setProperty("--glass-active", "1");
        el.style.transform = `perspective(960px) rotateX(${rx.toFixed(
          2
        )}deg) rotateY(${ry.toFixed(2)}deg) scale3d(1.0015, 1.0015, 1)`;
      });
    },
    [maxTilt]
  );

  const handlePointerLeave = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    el.style.setProperty("--glass-active", "0");
    el.style.transform = "perspective(960px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)";
  }, []);

  return {
    ref,
    glassProps: {
      onPointerMove: handlePointerMove,
      onPointerLeave: handlePointerLeave,
    },
  };
}
