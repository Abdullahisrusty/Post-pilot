import { useLiquidGlass } from "./useLiquidGlass.js";

/**
 * Reusable editorial glass surface card for analysis sections.
 */
export default function ResultCard({ icon: Icon, title, subtitle, action, children, className = "" }) {
  const { ref, glassProps } = useLiquidGlass(0.3);

  return (
    <section
      ref={ref}
      {...glassProps}
      className={`pp-card pp-glass${className ? ` ${className}` : ""}`}
    >
      <header className="pp-card-header">
        <h3 className="pp-card-title">
          {Icon && <Icon size={14} strokeWidth={1.8} aria-hidden="true" />}
          <span>{title}</span>
        </h3>
        {action ?? (subtitle ? <span className="pp-card-subtitle">{subtitle}</span> : null)}
      </header>
      {children}
    </section>
  );
}
