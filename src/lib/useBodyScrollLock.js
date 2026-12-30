import { useEffect } from "react";

let lockCount = 0;
let savedScrollY = 0;

/**
 * Locks background body scroll cleanly when any mobile modal or bottom sheet opens,
 * avoiding iOS Safari rubber-band background scrolling and scroll-position jumps.
 */
export function useBodyScrollLock(isOpen) {
  useEffect(() => {
    if (!isOpen || typeof document === "undefined" || typeof window === "undefined") {
      return undefined;
    }

    if (lockCount === 0) {
      savedScrollY = window.scrollY || window.pageYOffset || 0;
      const body = document.body;
      const docEl = document.documentElement;
      body.style.position = "fixed";
      body.style.top = `-${savedScrollY}px`;
      body.style.left = "0";
      body.style.right = "0";
      body.style.width = "100%";
      body.style.overflow = "hidden";
      docEl.style.overflow = "hidden";
    }
    lockCount += 1;

    return () => {
      lockCount = Math.max(0, lockCount - 1);
      if (lockCount === 0) {
        const body = document.body;
        const docEl = document.documentElement;
        body.style.position = "";
        body.style.top = "";
        body.style.left = "";
        body.style.right = "";
        body.style.width = "";
        body.style.overflow = "";
        docEl.style.overflow = "";
        window.scrollTo(0, savedScrollY);
      }
    };
  }, [isOpen]);
}

export default useBodyScrollLock;
