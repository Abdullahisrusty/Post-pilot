import { useEffect, useState } from "react";
import { Check, CreditCard, Sparkles, X } from "lucide-react";
import { useLiquidGlass } from "./useLiquidGlass.js";

const PLANS = [
  {
    id: "free",
    name: "Starter",
    badge: "Included",
    monthlyPrice: 0,
    annualPrice: 0,
    description: "Complete local creator studio included in PostPilot.",
    features: [
      "Pre-publish idea & blunt verdict engine",
      "Browser Clip Pulse Map & dead-air detector",
      "Multi-track Video Editor (MP4 / WebM / GIF, LUTs, Keyframes)",
      "Cloudflare D1 workspace sync & calendar planner",
    ],
  },
  {
    id: "pro",
    name: "Creator Pro",
    badge: "Recommended",
    highlighted: true,
    monthlyPrice: 12,
    annualPrice: 9,
    description: "Built for daily short-form creators scaling across Reels, Shorts & Facebook.",
    features: [
      "Everything in Starter, plus unlimited A/B runs",
      "Groq Whisper speech transcription & caption translation",
      "YouTube, Instagram & Facebook account connections (D1 & OAuth)",
      "AI Command Bar (Ctrl+K) & One-Tap Viral Short maker",
    ],
  },
  {
    id: "studio",
    name: "Studio",
    badge: "Teams",
    monthlyPrice: 29,
    annualPrice: 23,
    description: "For agencies and multi-channel editing teams.",
    features: [
      "Everything in Creator Pro",
      "Multi-Export batch (16:9 + 9:16 + 4:5 at once)",
      "Timeline Branches & version comparisons",
      "Priority Groq AI throughput",
    ],
  },
];

/**
 * Subscription & plan management modal persisted in workspace settings / D1.
 */
export default function PricingModal({ isOpen, selectedPlanId, onSelectPlan, onClose }) {
  const [billing, setBilling] = useState("annual"); // 'monthly' | 'annual'
  const [notice, setNotice] = useState("");
  const { ref: glassRef, glassProps } = useLiquidGlass(0.22);

  useEffect(() => {
    if (!isOpen) return undefined;
    setNotice("");
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  function handleChoose(plan) {
    onSelectPlan(plan.id);
    if (plan.id === "free") {
      setNotice("Starter (Free) plan is active in your workspace.");
      return;
    }
    const rate = billing === "annual" ? `$${plan.annualPrice}/mo (billed yearly)` : `$${plan.monthlyPrice}/mo`;
    setNotice(`${plan.name} (${rate}) selected and saved to your workspace.`);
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
                PostPilot Plans
              </h2>
              <span className="pp-stub-status">
                All studio &amp; AI features unlocked locally · billing tier saved to workspace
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
              <span>Annual</span>
              <span className="pp-save-tag">Save 25%</span>
            </button>
          </div>
        </div>

        <div className="pp-pricing-grid">
          {PLANS.map((plan) => {
            const price = billing === "annual" ? plan.annualPrice : plan.monthlyPrice;
            const isCurrent = selectedPlanId === plan.id;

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
                      {price === 0 ? "forever" : "/ month"}
                    </span>
                  </div>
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

                <button
                  type="button"
                  className={
                    plan.highlighted ? "pp-btn-primary pp-plan-cta" : "pp-btn-ghost pp-plan-cta"
                  }
                  onClick={() => handleChoose(plan)}
                >
                  {isCurrent
                    ? "Current Plan"
                    : plan.id === "free"
                      ? "Switch to Free"
                      : `Activate ${plan.name}`}
                </button>
              </section>
            );
          })}
        </div>

        {notice && (
          <div className="pp-pricing-notice" role="status">
            {notice}
          </div>
        )}

        <p className="pp-setting-sub" style={{ marginTop: 12, textAlign: "center" }}>
          All prices shown in USD before checkout. Any applicable taxes (such as GST) are shown
          clearly before payment — no hidden charges. Cancel anytime; see our{" "}
          <a href="/refund-policy" target="_blank" rel="noopener noreferrer">
            Refund &amp; Cancellation Policy
          </a>
          .
        </p>
      </div>
    </div>
  );
}
