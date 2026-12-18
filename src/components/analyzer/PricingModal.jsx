import { useEffect, useState } from "react";
import { Check, CreditCard, Sparkles, X } from "lucide-react";
import { useLiquidGlass } from "./useLiquidGlass.js";

const PLANS = [
  {
    id: "free",
    name: "Starter",
    badge: "Current plan",
    monthlyPrice: 0,
    annualPrice: 0,
    description: "Everything available in the local PostPilot studio right now.",
    features: [
      "Pre-publish idea & blunt verdict engine",
      "Browser Clip Pulse Map & dead-air detector",
      "9:16 Safe-Zone, Feed UI & 3:4 Grid Crop preview",
      "1080×1920 Cover PNG export & Hook/Caption Lab",
    ],
  },
  {
    id: "pro",
    name: "Creator Pro",
    badge: "Most popular",
    highlighted: true,
    monthlyPrice: 12,
    annualPrice: 9,
    description: "Built for daily short-form creators scaling across Reels, Shorts & Facebook.",
    features: [
      "Everything in Starter, plus unlimited A/B runs",
      "Server-side clip speech & frame vision (coming soon)",
      "Live IG, YouTube & Facebook sync (coming soon)",
      "Cloud-synced post history & saved briefs",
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
      "Up to 10 linked creator profiles",
      "Team review links & shared verdict presets",
      "Priority model throughput",
    ],
  },
];

/**
 * Clean subscription & billing preview window (frontend-only until payment backend is wired).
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
    if (plan.id === "free") {
      onSelectPlan("free");
      setNotice("Starter (Free) is active.");
      return;
    }
    onSelectPlan(plan.id);
    const rate = billing === "annual" ? `$${plan.annualPrice}/mo (billed yearly)` : `$${plan.monthlyPrice}/mo`;
    setNotice(
      `Frontend preview — live payment checkout isn't connected yet. Selected ${plan.name} at ${rate}.`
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
                PostPilot Plans
              </h2>
              <span className="pp-stub-status">
                Subscription UI preview · payment checkout connects later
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
                    ? plan.id === "free"
                      ? "Current Plan"
                      : "Previewing Plan"
                    : plan.id === "free"
                      ? "Switch to Free"
                      : `Upgrade to ${plan.name}`}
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
      </div>
    </div>
  );
}
