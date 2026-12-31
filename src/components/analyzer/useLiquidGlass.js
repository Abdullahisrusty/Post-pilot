import { useRef } from "react";

/**
 * Static card ref hook (wobble/tilt disabled to keep UI calm and original).
 */
export function useLiquidGlass() {
  const ref = useRef(null);
  return {
    ref,
    glassProps: {},
  };
}
