import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Check, Lock, ShieldCheck } from "lucide-react";
import { BRAND_NAME } from "../config/brand";
import { LEGAL } from "../config/legal";
import { getRegionalPlans, useIsMobileViewport, useRegionCurrency } from "../lib/regionCurrency.js";
import MobilePricingDeck from "../components/analyzer/MobilePricingDeck.jsx";
import BrandLogo from "../components/ui/BrandLogo";
import LegalFooter from "../components/LegalFooter";

export default function PricingPage() {
  const navigate = useNavigate();
  const currency = useRegionCurrency();
  const isMobile = useIsMobileViewport(768);
  const { paymentMethods, plans } = getRegionalPlans(currency);
  const [billing, setBilling] = useState<"annual" | "monthly">("annual");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    document.title = `Pricing — ${BRAND_NAME}`;
  }, []);

  return (
    <div
      className="pp-landing-root pp-editorial-sans relative min-h-[100dvh] w-full overflow-x-hidden bg-[#eff1f5] text-[#111111]"
      style={{
        backgroundImage:
          "radial-gradient(ellipse 65% 48% at 32% 10%, rgba(51, 65, 85, 0.24), transparent 64%), radial-gradient(ellipse 58% 52% at 86% 84%, rgba(71, 85, 105, 0.2), transparent 64%)",
      }}
    >
      <header className="sticky top-0 z-20 px-4 pt-4">
        <div className="mx-auto flex max-w-[960px] items-center justify-between rounded-full border border-white/90 bg-white/75 px-4 py-2.5 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)] backdrop-blur-xl">
          <Link to="/" className="flex items-center gap-2 text-[#111111] no-underline">
            <BrandLogo size={22} theme="light" />
            <span className="text-[14.5px] font-bold tracking-[-0.02em]">{BRAND_NAME}</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold text-[#475569] no-underline hover:text-[#111111]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Home</span>
            </Link>
            <Link
              to="/studio"
              className="inline-flex items-center rounded-full bg-[#111111] px-4 py-1.5 text-[12px] font-semibold text-white no-underline"
            >
              Start for Free
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[980px] px-4 py-10 sm:py-14">
        <div className="mx-auto max-w-[520px] text-center">
          <h1 className="text-[28px] font-extrabold tracking-[-0.03em] text-[#111111] sm:text-[36px]">
            Choose Your Plan
          </h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-[#475569]">
            Choose your ideal plan and elevate your creator workflow across YouTube, Instagram, and
            Facebook.
          </p>

          <div className="mt-5 inline-flex rounded-full border border-white/90 bg-white/78 p-1 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.14)] backdrop-blur-md">
            <button
              type="button"
              onClick={() => setBilling("annual")}
              className={`rounded-full px-4 py-1.5 text-[12.5px] font-bold transition ${
                billing === "annual" ? "bg-[#111111] text-white" : "text-[#52525b]"
              }`}
            >
              Annually
            </button>
            <button
              type="button"
              onClick={() => setBilling("monthly")}
              className={`rounded-full px-4 py-1.5 text-[12.5px] font-bold transition ${
                billing === "monthly" ? "bg-[#111111] text-white" : "text-[#52525b]"
              }`}
            >
              Monthly
            </button>
          </div>
        </div>

        {/* Mobile (<= 768px): Swipeable Plan Deck | Desktop (> 768px): 3 Stepped Cylindrical Windows */}
        {isMobile ? (
          <div className="mt-7">
            <MobilePricingDeck
              plans={plans}
              billing={billing}
              paymentMethods={paymentMethods}
              onSelectFree={() => navigate("/studio")}
              onSubscribe={(planName) =>
                setNotice(
                  `${planName} subscriptions are locked until payment checkout goes live — no charge today.`
                )
              }
            />
          </div>
        ) : (
        <>
        <div className="mt-10 grid grid-cols-1 items-end gap-5 md:grid-cols-3">
          {plans.map((tier, idx) => {
            const price = billing === "annual" ? tier.annualPrice : tier.monthlyPrice;
            const minHeightClass =
              idx === 0 ? "md:min-h-[380px]" : idx === 1 ? "md:min-h-[412px]" : "md:min-h-[440px]";
            return (
              <section
                key={tier.id}
                className={`relative flex flex-col justify-between rounded-[34px] border p-6 backdrop-blur-2xl ${minHeightClass} ${
                  tier.highlighted
                    ? "border-slate-500/45 bg-white/88 shadow-[inset_0_1px_0_rgba(255,255,255,0.98),0_24px_48px_-18px_rgba(15,23,42,0.2)]"
                    : "border-white/95 bg-white/76 shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_18px_38px_-18px_rgba(15,23,42,0.12)]"
                }`}
              >
                {tier.highlighted && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-[#334155] px-3.5 py-1 text-[10.5px] font-bold whitespace-nowrap text-white">
                    Most Popular
                  </span>
                )}

                <div>
                  <div className="text-center">
                    <h2 className="text-[20px] font-extrabold tracking-[-0.025em] text-[#111111]">
                      {tier.name} Plan
                    </h2>
                    <p className="mt-1 text-[13.5px] font-bold text-[#475569] tabular-nums">
                      {tier.id === "free" ? `${price} forever` : `Monthly Fee: ${price}/mo`}
                    </p>
                    <p className="mt-2.5 text-[12px] text-[#64748b]">{tier.tagline}</p>
                  </div>

                  <div className="mt-5 border-t border-slate-900/[0.07] pt-4">
                    <p className="mb-2.5 text-[11.5px] font-bold text-[#1e293b]">Features</p>
                    <ul className="flex flex-col gap-2 text-[12.5px] text-[#334155]">
                      {tier.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#334155]" aria-hidden="true" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="mt-6">
                  {tier.id === "free" ? (
                    <Link
                      to="/studio"
                      className="inline-flex h-[44px] w-full items-center justify-center rounded-full border border-slate-900/15 bg-white/90 px-4 text-[13px] font-bold text-[#111111] no-underline"
                    >
                      Stay with the Free plan
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setNotice(
                          `${tier.name} subscriptions are locked until payment checkout goes live — no charge today.`
                        )
                      }
                      className="inline-flex h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#111111] px-4 text-[13px] font-bold text-white shadow-[0_10px_24px_-10px_rgba(17,17,17,0.5)]"
                    >
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Subscribe</span>
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>

        {/* Regional Payment Options Pill (Desktop) */}
        <div className="mx-auto mt-7 flex w-fit flex-wrap items-center justify-center gap-2 rounded-full border border-white/90 bg-white/72 px-5 py-2.5 text-[12px] text-[#475569] backdrop-blur-xl">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#111111]">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Payment options:</span>
          </span>
          {paymentMethods.map((m) => (
            <span
              key={m}
              className="rounded-full bg-slate-900/[0.07] px-2.5 py-0.5 text-[11px] font-bold text-[#111111]"
            >
              {m}
            </span>
          ))}
        </div>
        </>
        )}

        {notice && (
          <div className="mx-auto mt-5 max-w-[540px] rounded-full border border-slate-900/10 bg-white/85 px-5 py-2.5 text-center text-[12px] font-semibold text-[#18181b]">
            {notice}
          </div>
        )}

        <p className="mt-5 text-center text-[12px] text-[#52525b]">
          No hidden charges · Cancel anytime in 1 click ·{" "}
          <Link to="/refund-policy" className="font-semibold text-[#111111] underline">
            Refund Policy
          </Link>{" "}
          ·{" "}
          <a href={`mailto:${LEGAL.supportEmail}`} className="font-semibold text-[#111111] underline">
            {LEGAL.supportEmail}
          </a>
        </p>
      </main>

      <div className="mx-auto max-w-[960px] px-4">
        <LegalFooter variant="app" />
      </div>
    </div>
  );
}
