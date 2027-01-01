import { Link } from "react-router-dom";
import { LEGAL } from "../config/legal";
import { openCookieSettings } from "../lib/consent";

interface LegalFooterProps {
  variant?: "landing" | "app";
}

/**
 * Footer with business identity, grievance officer, and legal links.
 * Values come from src/config/legal.ts.
 */
export default function LegalFooter({ variant = "app" }: LegalFooterProps) {
  const g = LEGAL.grievanceOfficer;
  const year = new Date().getFullYear();
  const isLanding = variant === "landing";

  const linkClass = isLanding
    ? "text-[#E2E8F0] underline-offset-2 transition hover:text-white hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
    : "text-[var(--text-secondary,#4b505c)] underline-offset-2 transition hover:text-[var(--text-primary,#14161b)] hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current";

  return (
    <footer
      className={`pp-legal-footer pp-landing-root pp-editorial-sans w-full text-[11px] leading-relaxed ${
        isLanding
          ? "relative z-30 hidden border-t border-white/15 bg-[#09090a]/75 px-4 py-2 text-[#CBD5E1] backdrop-blur-md md:block"
          : "mt-10 border-t border-[var(--border-subtle,rgba(15,23,42,0.08))] px-1 py-5 text-[var(--text-muted,#767c8a)]"
      }`}
    >
      <div className="mx-auto flex max-w-[1140px] flex-col gap-1.5 md:flex-row md:items-start md:justify-between md:gap-6">
        <div className="min-w-0">
          <p>
            © {year} {LEGAL.operator} · {LEGAL.jurisdiction}
          </p>
          <p>
            {g.designation}: {g.name} ·{" "}
            <a className={linkClass} href={`mailto:${g.email}`}>
              {g.email}
            </a>
            {" · "}
            <Link className={linkClass} to="/grievance">
              Grievance redressal
            </Link>
          </p>
        </div>

        <nav aria-label="Legal" className="flex shrink-0 flex-wrap gap-x-3 gap-y-1">
          <Link className={linkClass} to="/pricing">
            Pricing
          </Link>
          <Link className={linkClass} to="/privacy">
            Privacy Policy
          </Link>
          <Link className={linkClass} to="/terms">
            Terms &amp; Conditions
          </Link>
          <Link className={linkClass} to="/refund-policy">
            Refund &amp; Cancellation
          </Link>
          {isLanding && (
            <button type="button" className={`${linkClass} bg-transparent p-0 text-[11px]`} onClick={openCookieSettings}>
              Cookie Settings
            </button>
          )}
        </nav>
      </div>
    </footer>
  );
}
