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
    ? "text-[#E2E8F0] underline-offset-2 hover:text-white hover:underline"
    : "text-[var(--text-secondary,#4b505c)] underline-offset-2 hover:underline";

  return (
    <footer
      className={`pp-landing-root pp-editorial-sans w-full text-[11px] leading-relaxed ${
        isLanding
          ? "relative z-30 hidden border-t border-white/15 bg-[#081018]/72 px-4 py-2 text-[#CBD5E1] backdrop-blur-md md:block"
          : "mt-10 border-t border-[var(--border-subtle,rgba(15,23,42,0.08))] px-1 py-5 text-[var(--text-muted,#767c8a)]"
      }`}
    >
      <div className="mx-auto flex max-w-[1140px] flex-col gap-1.5 md:flex-row md:items-start md:justify-between md:gap-6">
        <div className="min-w-0">
          <p>
            © {year} {LEGAL.businessName} (trading as {LEGAL.brandName}) · {LEGAL.address}
          </p>
          <p>
            Grievance Officer: {g.name} ·{" "}
            <a className={linkClass} href={`mailto:${g.email}`}>
              {g.email}
            </a>{" "}
            · {g.phone} ·{" "}
            <Link className={linkClass} to="/grievance">
              Grievance redressal
            </Link>
          </p>
        </div>

        <nav aria-label="Legal" className="flex shrink-0 flex-wrap gap-x-3 gap-y-1">
          <Link className={linkClass} to="/privacy">
            Privacy Policy
          </Link>
          <Link className={linkClass} to="/terms">
            Terms &amp; Conditions
          </Link>
          <Link className={linkClass} to="/refund-policy">
            Refund &amp; Cancellation
          </Link>
          <button type="button" className={`${linkClass} bg-transparent p-0 text-[11px]`} onClick={openCookieSettings}>
            Cookie settings
          </button>
        </nav>
      </div>
    </footer>
  );
}
