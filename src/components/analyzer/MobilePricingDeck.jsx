import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Lock, ShieldCheck } from "lucide-react";

/**
 * Mobile-only (<= 768px) swipeable Free | Pro | Max frosted-glass payment deck.
 * Defaults to Pro (index 1) with segmented top pills, thumb drag/swipe, and
 * a pinned bottom Subscribe / Stay with Free action + regional payment badges.
 */
export default function MobilePricingDeck({
  plans,
  billing,
  paymentMethods,
  selectedPlanId = "free",
  isPaidActive = false,
  onSelectFree,
  onSubscribe,
}) {
  const [activeIdx, setActiveIdx] = useState(1); // Default to Pro
  const [direction, setDirection] = useState(1);

  const plan = plans[activeIdx] || plans[1] || plans[0];
  const price = billing === "annual" ? plan.annualPrice : plan.monthlyPrice;
  const isCurrent =
    (plan.id === "free" && !isPaidActive) ||
    (plan.id === selectedPlanId && isPaidActive);

  function goTo(nextIdx) {
    const clamped = (nextIdx + plans.length) % plans.length;
    if (clamped === activeIdx) return;
    setDirection(clamped > activeIdx ? 1 : -1);
    setActiveIdx(clamped);
  }

  return (
    <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Segmented Free | Pro | Max Switcher */}
      <div
        role="tablist"
        aria-label="Select plan"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: 4,
          padding: 4,
          borderRadius: 9999,
          background: "rgba(255, 255, 255, 0.78)",
          border: "1px solid rgba(255, 255, 255, 0.92)",
          backdropFilter: "blur(16px)",
          WebkitBackdropFilter: "blur(16px)",
        }}
      >
        {plans.map((item, idx) => {
          const active = idx === activeIdx;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => goTo(idx)}
              style={{
                border: 0,
                borderRadius: 9999,
                height: 36,
                fontSize: 12.5,
                fontWeight: 700,
                cursor: "pointer",
                background: active ? "#111111" : "transparent",
                color: active ? "#ffffff" : "#475569",
                transition: "background 160ms ease, color 160ms ease",
              }}
            >
              {item.name}
            </button>
          );
        })}
      </div>

      {/* Swipeable Frosted-Glass Cylindrical Card */}
      <div style={{ position: "relative", width: "100%", paddingTop: 10 }}>
        <AnimatePresence mode="wait" custom={direction}>
          <motion.section
            key={plan.id}
            custom={direction}
            initial={{ opacity: 0, x: direction > 0 ? 34 : -34, scale: 0.97 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: direction > 0 ? -34 : 34, scale: 0.97 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.2}
            style={{
              touchAction: "pan-y",
              position: "relative",
              borderRadius: 32,
              padding: "24px 20px 20px",
              background: plan.highlighted
                ? "rgba(255, 255, 255, 0.9)"
                : "rgba(255, 255, 255, 0.8)",
              backdropFilter: "blur(24px) saturate(150%)",
              WebkitBackdropFilter: "blur(24px) saturate(150%)",
              border: plan.highlighted
                ? "1.5px solid rgba(71, 85, 105, 0.45)"
                : "1px solid rgba(255, 255, 255, 0.94)",
              boxShadow:
                "inset 0 1px 0 rgba(255,255,255,0.98), 0 20px 42px -18px rgba(15, 23, 42, 0.2)",
              display: "flex",
              flexDirection: "column",
              gap: 14,
            }}
            onDragEnd={(_e, info) => {
              if (info.offset.x < -38 || info.velocity.x < -260) {
                goTo(activeIdx + 1);
              } else if (info.offset.x > 38 || info.velocity.x > 260) {
                goTo(activeIdx - 1);
              }
            }}
          >
            {plan.highlighted && (
              <span
                style={{
                  position: "absolute",
                  top: -11,
                  left: "50%",
                  transform: "translateX(-50%)",
                  padding: "3px 13px",
                  borderRadius: 9999,
                  background: "#334155",
                  color: "#ffffff",
                  fontSize: 10,
                  fontWeight: 700,
                  whiteSpace: "nowrap",
                }}
              >
                Most Popular
              </span>
            )}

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
                  margin: "4px 0 0",
                  fontSize: 24,
                  fontWeight: 800,
                  letterSpacing: "-0.03em",
                  color: "#111111",
                  fontFeatureSettings: '"tnum" 1',
                }}
              >
                {price}
                <span style={{ fontSize: 12, fontWeight: 600, color: "#64748b" }}>
                  {plan.id === "free" ? " forever" : " / mo"}
                </span>
              </p>
              <p style={{ margin: "6px 0 0", fontSize: 12, color: "#64748b" }}>{plan.tagline}</p>
            </div>

            <div style={{ borderTop: "1px solid rgba(15, 23, 42, 0.07)", paddingTop: 12 }}>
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

            {/* Pinned Thumb Action Button */}
            {plan.id === "free" ? (
              <button
                type="button"
                onClick={onSelectFree}
                style={{
                  width: "100%",
                  height: 46,
                  borderRadius: 9999,
                  border: "1px solid rgba(15, 23, 42, 0.14)",
                  background: "rgba(255, 255, 255, 0.92)",
                  color: "#111111",
                  fontSize: 13.5,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Stay with the Free plan
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSubscribe(plan.name)}
                style={{
                  width: "100%",
                  height: 46,
                  borderRadius: 9999,
                  border: 0,
                  background: "#111111",
                  color: "#ffffff",
                  fontSize: 13.5,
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
          </motion.section>
        </AnimatePresence>
      </div>

      {/* Swipe Hint Dots + Compact Payment Options */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
        {plans.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            aria-label={`View ${item.name} plan`}
            onClick={() => goTo(idx)}
            style={{
              height: 6,
              width: idx === activeIdx ? 22 : 6,
              borderRadius: 9999,
              border: 0,
              padding: 0,
              background: idx === activeIdx ? "#111111" : "rgba(15, 23, 42, 0.22)",
              cursor: "pointer",
              transition: "width 180ms ease, background 180ms ease",
            }}
          />
        ))}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexWrap: "wrap",
          gap: 6,
          padding: "7px 12px",
          borderRadius: 9999,
          background: "rgba(255, 255, 255, 0.72)",
          border: "1px solid rgba(255, 255, 255, 0.9)",
          fontSize: 11,
          color: "#475569",
        }}
      >
        <ShieldCheck size={13} aria-hidden="true" />
        {paymentMethods.map((m) => (
          <span
            key={m}
            style={{
              padding: "2px 8px",
              borderRadius: 9999,
              background: "rgba(15, 23, 42, 0.07)",
              color: "#111111",
              fontWeight: 700,
            }}
          >
            {m}
          </span>
        ))}
      </div>
    </div>
  );
}
