import { useEffect, useState } from "react";
import { Check, CreditCard, Sparkles, X } from "lucide-react";
import { useLiquidGlass } from "./useLiquidGlass.js";

const PLANS = [
  {
    id: "free",
    name: "Free",
    badge: "1080p HD Free · Zero Watermarks",
    monthlyPrice: 0,
    annualPrice: 0,
    description: "Everything you need to test ideas, write scripts, caption Shorts, and publish cleanly.",
    features: [
      "1080p HD Free · Zero Watermarks",
      "10 live YouTube idea checks / day (3 signed out)",
      "15 min / month Shorts word-level auto captions",
      "5 Script & Production blueprints / month",
      "1 connected platform · 5 publishes / month",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    badge: "Launching Soon",
    highlighted: true,
    monthlyPrice: 19,
    annualPrice: 14,
    foundingNote: "Founding Creator — Lock $9/mo for life (first 50 creators)",
    description: "For daily creators shipping across YouTube, Instagram, and Facebook in 4K.",
    features: [
      "4K local exports — zero watermarks",
      "300 min / month Shorts word-level auto captions",
      "100 live YouTube outlier checks / day",
      "100 Script & Production blueprints / month",
      "Unlimited Flip-Publish across YouTube, Instagram & Facebook",
    ],
  },
];

/**
 * Clean binary Free vs. Pro plans modal with Monthly / Yearly toggle
 * and Founding Creator early-access state (no fake billing checkout).
 */
export default function PricingModal({
  isOpen,
  selectedPlanId,
  authUser = null,
  onPlanUpdated,
  onClose,
}) {
  const [billing, setBilling] = useState("annual"); // 'monthly' | 'annual'
  const [foundingNoted, setFoundingNoted] = useState(() => {
    try {
      return localStorage.getItem("postpilot_founding_waitlist_v1") === "1";
    } catch {
      return false;
    }
  });
  const [notice, setNotice] = useState("");
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [cancelingPlan, setCancelingPlan] = useState(false);
  const { ref: glassRef, glassProps } = useLiquidGlass(0.22);

  useEffect(() => {
    if (!isOpen) return undefined;
    setNotice("");
    setCancelConfirmOpen(false);
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isProActive = selectedPlanId === "pro" || selectedPlanId === "studio";
  const isAlreadyCanceling = Boolean(authUser?.cancelAtPeriodEnd);

  async function handleConfirmCancelPlan() {
    if (cancelingPlan) return;
    setCancelingPlan(true);
    setNotice("");
    try {
      const res = await fetch("/api/billing/cancel", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not update subscription.");
      }
      setCancelConfirmOpen(false);
      setNotice(data.message || "Auto-renewal stopped with zero future charges.");
      onPlanUpdated?.(data);
    } catch (err) {
      setNotice(err.message || "Unable to cancel plan right now.");
    } finally {
      setCancelingPlan(false);
    }
  }

  function handleProInterest() {
    try {
      localStorage.setItem("postpilot_founding_waitlist_v1", "1");
    } catch {
      // Ignore storage failures
    }
    setFoundingNoted(true);
    setNotice(
      "Founding Creator ($9/mo lock) early-access spot noted for your workspace. Billing opens soon — no card or charge today."
    );
  }

  return (
    <div
      className="pp-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pp-pricing-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={glassRef} {...glassProps} className="pp-pricing-modal pp-glass">
        <div className="pp-modal-header">
          <div className="pp-modal-title-row">
            <span className="pp-pricing-icon-badge" aria-hidden="true">
              <CreditCard size={15} />
            </span>
            <div>
              <h2 id="pp-pricing-title" className="pp-modal-title">
                GritReach Plans
              </h2>
              <span className="pp-stub-status">
                Free exports stay clean at 1080p with zero watermarks · Pro unlocks 4K &amp; unlimited Flip-Publish
              </span>
            </div>
          </div>

          <button
            type="button"
            className="pp-icon-btn"
            onClick={onClose}
            aria-label="Close plans window"
          >
            <X size={16} />
          </button>
        </div>

        <div className="pp-billing-row">
          <div className="pp-billing-switch" role="group" aria-label="Billing interval">
            <button
              type="button"
              className={`pp-billing-btn${billing === "monthly" ? " is-active" : ""}`}
              onClick={() => setBilling("monthly")}
            >
              Monthly
            </button>
            <button
              type="button"
              className={`pp-billing-btn${billing === "annual" ? " is-active" : ""}`}
              onClick={() => setBilling("annual")}
            >
              <span>Yearly</span>
              <span className="pp-save-tag">Save 26%</span>
            </button>
          </div>
        </div>

        <div className="pp-pricing-grid">
          {PLANS.map((plan) => {
            const price = billing === "annual" ? plan.annualPrice : plan.monthlyPrice;
            const isCurrent =
              (plan.id === "free" && !isProActive) || (plan.id === "pro" && isProActive);

            return (
              <section
                key={plan.id}
                className={`pp-plan-card${plan.highlighted ? " is-highlighted" : ""}${
                  isCurrent ? " is-current" : ""
                }`}
              >
                <div className="pp-plan-top">
                  <div className="pp-plan-name-row">
                    <h3 className="pp-plan-name">{plan.name}</h3>
                    {plan.badge && (
                      <span
                        className={`pp-plan-badge${plan.highlighted ? " is-accent" : ""}`}
                      >
                        {plan.highlighted && <Sparkles size={10} aria-hidden="true" />}
                        {plan.badge}
                      </span>
                    )}
                  </div>

                  <div className="pp-plan-price-row">
                    <span className="pp-plan-price">${price}</span>
                    <span className="pp-plan-period">
                      {price === 0
                        ? "/ month forever"
                        : billing === "annual"
                          ? "/ month · billed yearly"
                          : "/ month"}
                    </span>
                  </div>

                  {plan.foundingNote && (
                    <div className="pp-founding-pill">{plan.foundingNote}</div>
                  )}

                  <p className="pp-plan-desc">{plan.description}</p>
                </div>

                <ul className="pp-plan-features">
                  {plan.features.map((feat) => (
                    <li key={feat}>
                      <Check size={13} aria-hidden="true" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                {plan.id === "free" ? (
                  <button
                    type="button"
                    className="pp-btn-ghost pp-plan-cta"
                    onClick={onClose}
                  >
                    {isCurrent ? "Active Free Plan" : "Continue on Free"}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="pp-btn-primary pp-plan-cta"
                    onClick={handleProInterest}
                  >
                    {isCurrent
                      ? "Pro Active"
                      : foundingNoted
                        ? "Noted · Paid checkout launching soon"
                        : "Paid checkout launching soon"}
                  </button>
                )}
              </section>
            );
          })}
        </div>

        {notice && (
          <div className="pp-pricing-notice" role="status">
            {notice}
          </div>
        )}

        {/* Click-to-Cancel / Manage Subscription (zero dark patterns) */}
        <div
          style={{
            marginTop: 12,
            padding: "10px 12px",
            borderRadius: 12,
            border: "1px solid var(--border-subtle, #dddcd6)",
            background: "var(--bg-inset, #efece6)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
            fontSize: 12,
          }}
        >
          {!isProActive ? (
            <span style={{ color: "var(--text-secondary, #475569)" }}>
              You&apos;re on the Free plan — no card on file, nothing to cancel.
            </span>
          ) : isAlreadyCanceling ? (
            <span style={{ color: "var(--text-primary, #14181f)", fontWeight: 600 }}>
              Plan set to end{" "}
              {authUser?.planRenewsAt ? `on ${String(authUser.planRenewsAt).slice(0, 10)}` : "at period end"}{" "}
              — zero future charges.
            </span>
          ) : !cancelConfirmOpen ? (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <span>Need to stop your Pro plan? Cancel anytime in 1 step.</span>
              <button
                type="button"
                className="pp-btn-ghost pp-btn-xs"
                onClick={() => setCancelConfirmOpen(true)}
              >
                Cancel Plan
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span>
                Confirm stopping renewal? You keep Pro access through{" "}
                <strong>
                  {authUser?.planRenewsAt ? String(authUser.planRenewsAt).slice(0, 10) : "the end of this billing period"}
                </strong>{" "}
                with zero future charges.
              </span>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="pp-btn-danger pp-btn-xs"
                  disabled={cancelingPlan}
                  onClick={handleConfirmCancelPlan}
                >
                  {cancelingPlan ? "Stopping renewal..." : "Confirm Cancel Plan"}
                </button>
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-xs"
                  disabled={cancelingPlan}
                  onClick={() => setCancelConfirmOpen(false)}
                >
                  Keep Plan
                </button>
              </div>
            </div>
          )}
        </div>

        <p className="pp-setting-sub" style={{ marginTop: 12, textAlign: "center" }}>
          Shown in USD. Taxes (such as GST) are displayed before checkout once billing launches — no
          hidden charges. See our{" "}
          <a href="/refund-policy" target="_blank" rel="noopener noreferrer">
            Refund &amp; Cancellation Policy
          </a>
          .
        </p>
      </div>
    </div>
  );
}
