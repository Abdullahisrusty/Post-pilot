import { useEffect, useState } from "react";
import { Check, CreditCard, Lock, ShieldCheck, X } from "lucide-react";
import CancelSubscriptionModal from "./CancelSubscriptionModal.jsx";
import { useBodyScrollLock } from "../../lib/useBodyScrollLock";
import { getRegionalPlans, useRegionCurrency } from "../../lib/regionCurrency.js";

/**
 * Translucent, blurry-backdrop Plans window with 3 cylindrical glass bars
 * (Free / Pro / Max) and automatic region-based currency (INR for India, USD globally).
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
  const { paymentMethods, plans } = getRegionalPlans(currency);
  const [billing, setBilling] = useState("annual"); // 'annual' | 'monthly'
  const [expandedId, setExpandedId] = useState("pro");
  const [foundingNoted, setFoundingNoted] = useState(() => {
    try {
      return localStorage.getItem("postpilot_founding_waitlist_v1") === "1";
    } catch {
      return false;
    }
  });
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

  function handleLockedPlanClick(planName) {
    try {
      localStorage.setItem("postpilot_founding_waitlist_v1", "1");
    } catch {
      // Ignore storage errors
    }
    setFoundingNoted(true);
    setNotice(
      `${planName} plan is locked until payment checkout goes live. Your early-access interest is noted — no charge today.`
    );
  }

  return (
    <div
      className="pp-modal-backdrop glass-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pp-pricing-title"
      style={{
        background: "rgba(10, 12, 16, 0.44)",
        backdropFilter: "blur(18px)",
        WebkitBackdropFilter: "blur(18px)",
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="glass-modal-anim"
        style={{
          width: "min(560px, calc(100vw - 24px))",
          maxHeight: "90dvh",
          overflowY: "auto",
          borderRadius: 34,
          padding: "22px 20px 20px",
          background: "rgba(246, 246, 244, 0.72)",
          backdropFilter: "blur(28px) saturate(160%)",
          WebkitBackdropFilter: "blur(28px) saturate(160%)",
          border: "1px solid rgba(255, 255, 255, 0.85)",
          boxShadow:
            "inset 0 1px 0 rgba(255,255,255,0.95), 0 28px 64px -20px rgba(0, 0, 0, 0.32)",
          color: "#111111",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                width: 34,
                height: 34,
                borderRadius: 9999,
                background: "rgba(17, 17, 17, 0.08)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
              aria-hidden="true"
            >
              <CreditCard size={15} />
            </span>
            <div>
              <h2
                id="pp-pricing-title"
                style={{ margin: 0, fontSize: 17, fontWeight: 800, letterSpacing: "-0.02em" }}
              >
                GritReach Plans
              </h2>
              <p style={{ margin: 0, fontSize: 11.5, color: "#52525b" }}>
                Zero watermarks on every plan
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {/* Monthly / Yearly Pill */}
            <div
              role="group"
              aria-label="Billing interval"
              style={{
                display: "inline-flex",
                padding: 3,
                borderRadius: 9999,
                background: "rgba(0, 0, 0, 0.06)",
              }}
            >
              {[
                { id: "annual", label: "Yearly" },
                { id: "monthly", label: "Monthly" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBilling(opt.id)}
                  style={{
                    border: 0,
                    borderRadius: 9999,
                    padding: "5px 11px",
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                    background: billing === opt.id ? "#111111" : "transparent",
                    color: billing === opt.id ? "#ffffff" : "#52525b",
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close plans window"
              style={{
                width: 32,
                height: 32,
                borderRadius: 9999,
                border: "1px solid rgba(0,0,0,0.08)",
                background: "rgba(255,255,255,0.7)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                color: "#111111",
              }}
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {pricingContext?.reason && (
          <div
            role="status"
            style={{
              padding: "9px 14px",
              borderRadius: 9999,
              background: "rgba(17, 17, 17, 0.07)",
              border: "1px solid rgba(17, 17, 17, 0.1)",
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 12,
              fontWeight: 600,
              color: "#18181b",
            }}
          >
            <Lock size={13} style={{ flexShrink: 0 }} aria-hidden="true" />
            <span>{pricingContext.reason}</span>
          </div>
        )}

        {/* 3 Cylindrical Translucent Glass Plan Bars */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {plans.map((plan) => {
            const price = billing === "annual" ? plan.annualPrice : plan.monthlyPrice;
            const isCurrent =
              (plan.id === "free" && !isPaidActive) ||
              (plan.id === selectedPlanId && isPaidActive);
            const isOpenBar = expandedId === plan.id;

            return (
              <section
                key={plan.id}
                onClick={() => setExpandedId(plan.id)}
                style={{
                  borderRadius: isOpenBar ? 28 : 9999,
                  padding: isOpenBar ? "14px 18px 16px" : "12px 18px",
                  background: plan.highlighted
                    ? "rgba(255, 255, 255, 0.86)"
                    : "rgba(255, 255, 255, 0.66)",
                  backdropFilter: "blur(20px)",
                  WebkitBackdropFilter: "blur(20px)",
                  border: plan.highlighted
                    ? "1px solid rgba(17, 17, 17, 0.22)"
                    : "1px solid rgba(255, 255, 255, 0.88)",
                  boxShadow:
                    "inset 0 1px 0 rgba(255,255,255,0.95), 0 10px 26px -14px rgba(0, 0, 0, 0.14)",
                  cursor: "pointer",
                  transition: "border-radius 220ms ease, background 180ms ease",
                }}
              >
                {/* Cylindrical Bar Header Row */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    <strong style={{ fontSize: 15, fontWeight: 800, letterSpacing: "-0.02em" }}>
                      {plan.name}
                    </strong>
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 700,
                        padding: "2px 9px",
                        borderRadius: 9999,
                        background: plan.highlighted ? "#111111" : "rgba(0, 0, 0, 0.06)",
                        color: plan.highlighted ? "#ffffff" : "#52525b",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {plan.badge}
                    </span>
                    <span
                      style={{
                        fontSize: 11.5,
                        color: "#71717a",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {plan.tagline}
                    </span>
                  </div>

                  <div style={{ display: "flex", alignItems: "baseline", gap: 3, flexShrink: 0 }}>
                    <span
                      style={{
                        fontSize: 20,
                        fontWeight: 800,
                        letterSpacing: "-0.03em",
                        fontFeatureSettings: '"tnum" 1',
                      }}
                    >
                      {price}
                    </span>
                    <span style={{ fontSize: 11, color: "#71717a" }}>/mo</span>
                  </div>
                </div>

                {/* Expanded Feature List + Action Pill */}
                {isOpenBar && (
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid rgba(0,0,0,0.06)" }}>
                    <ul
                      style={{
                        listStyle: "none",
                        margin: "0 0 12px",
                        padding: 0,
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                        gap: "6px 12px",
                        fontSize: 12,
                        color: "#27272a",
                      }}
                    >
                      {plan.features.map((feat) => (
                        <li key={feat} style={{ display: "flex", alignItems: "flex-start", gap: 6 }}>
                          <Check size={13} style={{ marginTop: 2, flexShrink: 0 }} aria-hidden="true" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>

                    {plan.id === "free" ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onClose();
                        }}
                        style={{
                          width: "100%",
                          height: 38,
                          borderRadius: 9999,
                          border: "1px solid rgba(0,0,0,0.12)",
                          background: "rgba(255,255,255,0.85)",
                          color: "#111111",
                          fontSize: 12.5,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {isCurrent ? "Active Free Plan" : "Continue on Free"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleLockedPlanClick(plan.name);
                        }}
                        style={{
                          width: "100%",
                          height: 38,
                          borderRadius: 9999,
                          border: 0,
                          background: "#111111",
                          color: "#ffffff",
                          fontSize: 12.5,
                          fontWeight: 700,
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 6,
                        }}
                      >
                        {!isCurrent && <Lock size={13} aria-hidden="true" />}
                        <span>
                          {isCurrent
                            ? `${plan.name} Active`
                            : foundingNoted
                              ? `${plan.name} Locked · Coming Soon`
                              : `Upgrade to ${plan.name} · Coming Soon`}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>

        {notice && (
          <div
            role="status"
            style={{
              padding: "9px 14px",
              borderRadius: 16,
              background: "rgba(17, 17, 17, 0.06)",
              fontSize: 12,
              color: "#18181b",
            }}
          >
            {notice}
          </div>
        )}

        {/* Payment Options Strip */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
            padding: "10px 14px",
            borderRadius: 9999,
            background: "rgba(255, 255, 255, 0.58)",
            border: "1px solid rgba(255, 255, 255, 0.85)",
            fontSize: 11.5,
            color: "#52525b",
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
            <ShieldCheck size={14} aria-hidden="true" />
            <span>Payment options:</span>
          </span>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {paymentMethods.map((method) => (
              <span
                key={method}
                style={{
                  padding: "3px 9px",
                  borderRadius: 9999,
                  background: "rgba(17, 17, 17, 0.07)",
                  color: "#18181b",
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                {method}
              </span>
            ))}
          </div>
        </div>

        {isPaidActive && !isAlreadyCanceling && (
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              type="button"
              className="pp-btn-ghost pp-btn-xs"
              onClick={() => setCancelModalOpen(true)}
            >
              Cancel Plan
            </button>
          </div>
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
