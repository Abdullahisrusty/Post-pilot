import { Terminal } from "lucide-react";
import { useLiquidGlass } from "./useLiquidGlass.js";

/**
 * Editorial glass callout presenting the blunt final verdict.
 */
export default function VerdictBanner({ verdict }) {
  const { ref, glassProps } = useLiquidGlass(0.3);

  if (!verdict) return null;

  return (
    <section
      ref={ref}
      {...glassProps}
      className="pp-verdict-card pp-glass"
      aria-label="Final Verdict"
    >
      <header className="pp-card-header">
        <h3 className="pp-card-title">
          <Terminal size={14} strokeWidth={1.8} aria-hidden="true" />
          <span>Final Verdict</span>
        </h3>
      </header>
      <p className="pp-verdict-text">{verdict}</p>
    </section>
  );
}
