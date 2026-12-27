import { useCallback, useEffect, useRef } from "react";

/**
 * Lightweight, CPU-friendly specular sheen & micro-tilt.
 * Automatically disables continuous 3D tilt on mobile/touch screens, reduced-motion,
 * and low-core CPUs (<= 4 logical cores), and caches bounding boxes on pointerenter
 * to guarantee zero synchronous layout reflows during pointermove.
 */
export function useLiquidGlass(maxTilt = 0.35) {
  const ref = useRef(null);
  const rafRef = useRef(0);
  const rectRef = useRef(null);
  const skipHeavyRef = useRef(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      const coarse = window.matchMedia?.("(pointer: coarse)")?.matches;
      const cores = navigator?.hardwareConcurrency || 4;
      skipHeavyRef.current = Boolean(reduced || coarse || cores <= 4 || window.innerWidth <= 920);
    }
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handlePointerEnter = useCallback((e) => {
    if (skipHeavyRef.current || e.pointerType === "touch") return;
    if (document.documentElement.dataset.glassMotion === "off") return;
    if (ref.current) {
      rectRef.current = ref.current.getBoundingClientRect();
    }
  }, []);

  const handlePointerMove = useCallback(
    (e) => {
      if (skipHeavyRef.current || e.pointerType === "touch") return;
      if (document.documentElement.dataset.glassMotion === "off") return;
      const el = ref.current;
      const rect = rectRef.current;
      if (!el || !rect || !rect.width || !rect.height) return;

      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      const rx = (0.5 - ny) * maxTilt * 2;
      const ry = (nx - 0.5) * maxTilt * 2;

      if (rafRef.current) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0;
        el.style.setProperty("--gx", `${(nx * 100).toFixed(0)}%`);
        el.style.setProperty("--gy", `${(ny * 100).toFixed(0)}%`);
        el.style.transform = `translate3d(0, 0, 0) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      });
    },
    [maxTilt]
  );

  const handlePointerLeave = useCallback(() => {
    const el = ref.current;
    rectRef.current = null;
    if (!el) return;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    el.style.transform = "";
  }, []);

  return {
    ref,
    glassProps: {
      onPointerEnter: handlePointerEnter,
      onPointerMove: handlePointerMove,
      onPointerLeave: handlePointerLeave,
    },
  };
}
