import { useEffect, useState } from "react";
import { Check, Lock, ShieldCheck, X } from "lucide-react";
import CancelSubscriptionModal from "./CancelSubscriptionModal.jsx";
import MobilePricingDeck from "./MobilePricingDeck.jsx";
import { useBodyScrollLock } from "../../lib/useBodyScrollLock";
import { getRegionalPlans, useIsMobileViewport, useRegionCurrency } from "../../lib/regionCurrency.js";

/**
 * Frameless 3-Card Cylindrical Frosted-Glass Plans Overlay (no outer modal window box).
 * Free / Pro / Max float directly over the blurry translucent backdrop with
 * automatic region-detected currency (INR for India, USD worldwide).
 */
export default function PricingModal({
  isOpen,
  selectedPlanId,
  authUser = null,
  pricingContext = null,
  onPlanUpdated,
  onClose,
}) {
  const currency = useRegionCurrency();
  const isMobile = useIsMobileViewport(768);
  const { paymentMethods, plans } = getRegionalPlans(currency);
  const [billing, setBilling] = useState("annual"); // 'annual' | 'monthly'
  const [notice, setNotice] = useState("");
  const [cancelModalOpen, setCancelModalOpen] = useState(false);

  useBodyScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return undefined;
    setNotice("");
    setCancelModalOpen(false);
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isPaidActive =
    selectedPlanId === "pro" || selectedPlanId === "max" || selectedPlanId === "studio";
  const isAlreadyCanceling = Boolean(authUser?.cancelAtPeriodEnd);

  function handleCanceledPlan(data) {
    setCancelModalOpen(false);
    setNotice(data?.message || "Auto-renewal stopped with zero future charges.");
    onPlanUpdated?.(data);
  }

  function handleSubscribeClick(planName) {
    try {
      localStorage.setItem("postpilot_founding_waitlist_v1", "1");
    } catch {
      // Ignore storage errors
    }
    setNotice(
      `${planName} subscriptions are locked until payment checkout goes live — no charge today.`
    );
  }

  return (
    <div
      className="pp-modal-backdrop glass-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pp-pricing-title"
      style={{
        background:
          "radial-gradient(circle at 20% 18%, rgba(71, 85, 105, 0.34), transparent 48%), radial-gradient(circle at 82% 80%, rgba(51, 65, 85, 0.28), transparent 52%), rgba(236, 239, 244, 0.52)",
        backdropFilter: "blur(26px) saturate(150%)",
        WebkitBackdropFilter: "blur(26px) saturate(150%)",
        padding: "24px 16px",
        overflowY: "auto",
        alignItems: "center",
        justifyContent: "center",
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Frameless floating canvas — NO outer modal box */}
      <div
        className="glass-modal-anim"
        style={{
          position: "relative",
          width: "min(960px, 100%)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 18,
          color: "#111111",
        }}
      >
        {/* Floating Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close plans"
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            width: 36,
            height: 36,
            borderRadius: 9999,
            border: "1px solid rgba(255, 255, 255, 0.88)",
            background: "rgba(255, 255, 255, 0.72)",
            backdropFilter: "blur(16px)",
            WebkitBackdropFilter: "blur(16px)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            color: "#111111",
            boxShadow: "0 8px 20px -10px rgba(0,0,0,0.2)",
          }}
        >
          <X size={16} />
        </button>

        {/* Centered Title + Annually/Monthly Pill Toggle */}
        <div style={{ textAlign: "center", maxWidth: 460 }}>
          <h2
            id="pp-pricing-title"
            style={{
              margin: 0,
              fontSize: "clamp(22px, 3vw, 30px)",
              fontWeight: 800,
              letterSpacing: "-0.03em",
              color: "#111111",
            }}
          >
            Choose Your Plan
          </h2>
          <p style={{ margin: "6px 0 14px", fontSize: 13, color: "#475569" }}>
            Choose your ideal plan and elevate your creator workflow
          </p>

          <div
            role="group"
            aria-label="Billing interval"
            style={{
              display: "inline-flex",
              padding: 4,
              borderRadius: 9999,
              background: "rgba(255, 255, 255, 0.78)",
              border: "1px solid rgba(255, 255, 255, 0.9)",
              boxShadow: "0 8px 24px -12px rgba(0, 0, 0, 0.14)",
            }}
          >
            {[
              { id: "annual", label: "Annually" },
              { id: "monthly", label: "Monthly" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBilling(opt.id)}
                style={{
                  border: 0,
                  borderRadius: 9999,
                  padding: "7px 18px",
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: "pointer",
                  background: billing === opt.id ? "#111111" : "transparent",
                  color: billing === opt.id ? "#ffffff" : "#52525b",
                  transition: "background 160ms ease, color 160ms ease",
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {pricingContext?.reason && (
          <div
            role="status"
            style={{
              padding: "8px 16px",
              borderRadius: 9999,
              background: "rgba(255, 255, 255, 0.82)",
              border: "1px solid rgba(17, 17, 17, 0.1)",
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              fontSize: 12,
              fontWeight: 600,
              color: "#18181b",
            }}
          >
            <Lock size={13} aria-hidden="true" />
            <span>{pricingContext.reason}</span>
          </div>
        )}

        {/* Mobile (<= 768px): Swipeable Plan Deck | Desktop (> 768px): 3 Stepped Cylindrical Windows */}
        {isMobile ? (
          <MobilePricingDeck
            plans={plans}
            billing={billing}
            paymentMethods={paymentMethods}
            selectedPlanId={selectedPlanId}
            isPaidActive={isPaidActive}
            onSelectFree={onClose}
            onSubscribe={handleSubscribeClick}
          />
        ) : (
        <>
        <div
          style={{
            width: "100%",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
            gap: 18,
            alignItems: "end",
            paddingTop: 10,
          }}
        >
          {plans.map((plan, idx) => {
            const price = billing === "annual" ? plan.annualPrice : plan.monthlyPrice;
            const isCurrent =
              (plan.id === "free" && !isPaidActive) ||
              (plan.id === selectedPlanId && isPaidActive);
            const minH = idx === 0 ? 372 : idx === 1 ? 404 : 430;

            return (
              <section
                key={plan.id}
                style={{
                  position: "relative",
                  minHeight: minH,
                  borderRadius: 34,
                  padding: "26px 22px 22px",
                  background: plan.highlighted
                    ? "rgba(255, 255, 255, 0.86)"
                    : "rgba(255, 255, 255, 0.76)",
                  backdropFilter: "blur(24px) saturate(150%)",
                  WebkitBackdropFilter: "blur(24px) saturate(150%)",
                  border: plan.highlighted
                    ? "1.5px solid rgba(71, 85, 105, 0.45)"
                    : "1px solid rgba(255, 255, 255, 0.92)",
                  boxShadow: plan.highlighted
                    ? "inset 0 1px 0 rgba(255,255,255,0.98), 0 24px 48px -18px rgba(15, 23, 42, 0.22)"
                    : "inset 0 1px 0 rgba(255,255,255,0.95), 0 18px 38px -18px rgba(15, 23, 42, 0.14)",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 14,
                }}
              >
                {/* Floating Top Pill Badge for Pro / Max */}
                {plan.highlighted && (
                  <span
                    style={{
                      position: "absolute",
                      top: -12,
                      left: "50%",
                      transform: "translateX(-50%)",
                      padding: "4px 14px",
                      borderRadius: 9999,
                      background: "#334155",
                      color: "#ffffff",
                      fontSize: 10.5,
                      fontWeight: 700,
                      letterSpacing: "0.02em",
                      whiteSpace: "nowrap",
                    }}
                  >
                    Most Popular
                  </span>
                )}

                <div>
                  <div style={{ textAlign: "center" }}>
                    <h3
                      style={{
                        margin: 0,
                        fontSize: 20,
                        fontWeight: 800,
                        letterSpacing: "-0.025em",
                        color: "#111111",
                      }}
                    >
                      {plan.name} Plan
                    </h3>
                    <p
                      style={{
                        margin: "5px 0 0",
                        fontSize: 13.5,
                        fontWeight: 700,
                        color: "#475569",
                        fontFeatureSettings: '"tnum" 1',
                      }}
                    >
                      {plan.id === "free"
                        ? `${price} forever`
                        : `Monthly Fee: ${price}/mo`}
                    </p>
                    <p style={{ margin: "10px 0 0", fontSize: 12, color: "#64748b", lineHeight: 1.45 }}>
                      {plan.tagline}
                    </p>
                  </div>

                  <div
                    style={{
                      marginTop: 16,
                      paddingTop: 14,
                      borderTop: "1px solid rgba(15, 23, 42, 0.07)",
                    }}
                  >
                    <p
                      style={{
                        margin: "0 0 10px",
                        fontSize: 11.5,
                        fontWeight: 700,
                        color: "#1e293b",
                      }}
                    >
                      Features
                    </p>
                    <ul
                      style={{
                        listStyle: "none",
                        margin: 0,
                        padding: 0,
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                        fontSize: 12.5,
                        color: "#334155",
                        lineHeight: 1.4,
                      }}
                    >
                      {plan.features.map((feat) => (
                        <li key={feat} style={{ display: "flex", alignItems: "flex-start", gap: 7 }}>
                          <Check
                            size={13}
                            style={{ marginTop: 2, flexShrink: 0, color: "#334155" }}
                            aria-hidden="true"
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Action Button: Stay with Free on Free, Subscribe on Pro & Max */}
                {plan.id === "free" ? (
                  <button
                    type="button"
                    onClick={onClose}
                    style={{
                      width: "100%",
                      height: 44,
                      borderRadius: 9999,
                      border: "1px solid rgba(15, 23, 42, 0.14)",
                      background: "rgba(255, 255, 255, 0.9)",
                      color: "#111111",
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Stay with the Free plan
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSubscribeClick(plan.name)}
                    style={{
                      width: "100%",
                      height: 44,
                      borderRadius: 9999,
                      border: 0,
                      background: "#111111",
                      color: "#ffffff",
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 7,
                      boxShadow: "0 10px 24px -10px rgba(17, 17, 17, 0.55)",
                    }}
                  >
                    {!isCurrent && <Lock size={13} aria-hidden="true" />}
                    <span>{isCurrent ? `${plan.name} Active` : "Subscribe"}</span>
                  </button>
                )}
              </section>
            );
          })}
        </div>

        {/* Regional Payment Methods Pill (Desktop) */}
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: 8,
            padding: "8px 16px",
            borderRadius: 9999,
            background: "rgba(255, 255, 255, 0.72)",
            border: "1px solid rgba(255, 255, 255, 0.9)",
            backdropFilter: "blur(16px)",
            WebkitBackdropFilter: "blur(16px)",
            fontSize: 11.5,
            color: "#475569",
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontWeight: 600 }}>
            <ShieldCheck size={14} aria-hidden="true" />
            <span>Payment options:</span>
          </span>
          {paymentMethods.map((method) => (
            <span
              key={method}
              style={{
                padding: "3px 10px",
                borderRadius: 9999,
                background: "rgba(15, 23, 42, 0.07)",
                color: "#111111",
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              {method}
            </span>
          ))}
        </div>
        </>
        )}

        {notice && (
          <div
            role="status"
            style={{
              padding: "9px 16px",
              borderRadius: 9999,
              background: "rgba(255, 255, 255, 0.86)",
              border: "1px solid rgba(15, 23, 42, 0.1)",
              fontSize: 12,
              fontWeight: 600,
              color: "#18181b",
              textAlign: "center",
            }}
          >
            {notice}
          </div>
        )}

        {isPaidActive && !isAlreadyCanceling && (
          <button
            type="button"
            className="pp-btn-ghost pp-btn-xs"
            onClick={() => setCancelModalOpen(true)}
          >
            Cancel Plan
          </button>
        )}

        <CancelSubscriptionModal
          isOpen={cancelModalOpen}
          planRenewsAt={authUser?.planRenewsAt || ""}
          onCanceled={handleCanceledPlan}
          onClose={() => setCancelModalOpen(false)}
        />
      </div>
    </div>
  );
}
