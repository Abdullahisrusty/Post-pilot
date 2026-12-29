import { useState } from "react";
import { motion, useAnimate, useReducedMotion } from "motion/react";

/**
 * Tactile window/navigation button that replays an outward pop spring
 * and border/shadow bloom ring on every click (including re-clicking
 * the currently active window), while respecting prefers-reduced-motion.
 */
export default function PopWindowButton({
  children,
  className = "",
  onClick,
  type = "button",
  disabled = false,
  ...rest
}) {
  const prefersReduced = useReducedMotion();
  const [scope, animate] = useAnimate();
  const [popTick, setPopTick] = useState(0);

  function handleClick(e) {
    if (!prefersReduced && !disabled) {
      setPopTick((tick) => tick + 1);
      if (scope.current) {
        animate(
          scope.current,
          { scale: [1, 1.06, 0.97, 1] },
          {
            duration: 0.34,
            times: [0, 0.32, 0.68, 1],
            ease: [0.22, 1, 0.36, 1],
          }
        );
      }
    }
    onClick?.(e);
  }

  return (
    <motion.button
      ref={scope}
      type={type}
      disabled={disabled}
      className={`pp-pop-btn${className ? ` ${className}` : ""}`}
      whileTap={prefersReduced || disabled ? undefined : { scale: 0.97 }}
      onClick={handleClick}
      {...rest}
    >
      {!prefersReduced && popTick > 0 && (
        <motion.span
          key={popTick}
          aria-hidden="true"
          className="pp-pop-ring"
          initial={{ opacity: 0.62, scale: 0.94 }}
          animate={{ opacity: 0, scale: 1.11 }}
          transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
        />
      )}
      {children}
    </motion.button>
  );
}
