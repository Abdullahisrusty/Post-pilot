import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Check, Lock, ShieldCheck } from "lucide-react";
import { BRAND_NAME } from "../config/brand";
import { LEGAL } from "../config/legal";
import { getRegionalPlans, useRegionCurrency } from "../lib/regionCurrency.js";
import BrandLogo from "../components/ui/BrandLogo";
import LegalFooter from "../components/LegalFooter";

export default function PricingPage() {
  const currency = useRegionCurrency();
  const { paymentMethods, plans } = getRegionalPlans(currency);
  const [billing, setBilling] = useState<"annual" | "monthly">("annual");

  useEffect(() => {
    document.title = `Pricing — ${BRAND_NAME}`;
  }, []);

  return (
    <div
      className="pp-landing-root pp-editorial-sans min-h-[100dvh] w-full bg-[#f2f2f0] text-[#111111]"
      style={{
        backgroundImage:
          "radial-gradient(circle at 12% 10%, rgba(255,255,255,0.92), transparent 44%), radial-gradient(circle at 88% 85%, rgba(226,232,240,0.5), transparent 48%)",
      }}
    >
      <header className="sticky top-0 z-20 border-b border-black/[0.06] bg-[#f2f2f0]/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-[920px] items-center justify-between px-4 py-3">
          <Link to="/" className="flex items-center gap-2 text-[#111111] no-underline">
            <BrandLogo size={22} theme="light" />
            <span className="text-[15px] font-bold tracking-[-0.02em]">{BRAND_NAME}</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/80 px-3 py-1.5 text-[12px] font-semibold text-[#27272a] no-underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Home</span>
            </Link>
            <Link
              to="/studio"
              className="inline-flex items-center rounded-full bg-[#111111] px-3.5 py-1.5 text-[12px] font-semibold text-white no-underline"
            >
              Open Studio
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[720px] px-4 py-10 sm:py-14">
        <div className="mx-auto max-w-[560px] text-center">
          <p className="text-[11px] font-semibold tracking-[0.2em] text-[#64748b] uppercase">
            Simple, Transparent Plans
          </p>
          <h1 className="mt-2 text-[28px] font-extrabold tracking-[-0.03em] text-[#111111] sm:text-[34px]">
            Know before you post.
          </h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-[#52525b]">
            All-in-one browser creator studio for YouTube, Instagram, and Facebook — idea truth,
            scripts, local video editing with zero-watermark auto-captions, and Flip-Publish.
          </p>

          <div className="mt-5 inline-flex rounded-full border border-black/[0.08] bg-white/80 p-1 backdrop-blur-md">
            <button
              type="button"
              onClick={() => setBilling("annual")}
              className={`rounded-full px-4 py-1.5 text-[12px] font-semibold transition ${
                billing === "annual" ? "bg-[#111111] text-white" : "text-[#52525b]"
              }`}
            >
              Yearly (Save ~22%)
            </button>
            <button
              type="button"
              onClick={() => setBilling("monthly")}
              className={`rounded-full px-4 py-1.5 text-[12px] font-semibold transition ${
                billing === "monthly" ? "bg-[#111111] text-white" : "text-[#52525b]"
              }`}
            >
              Monthly
            </button>
          </div>
        </div>

        {/* 3 Cylindrical Translucent Glass Plan Bars */}
        <div className="mt-8 flex flex-col gap-4">
          {plans.map((tier) => {
            const price = billing === "annual" ? tier.annualPrice : tier.monthlyPrice;
            return (
              <section
                key={tier.id}
                className={`rounded-[32px] border p-5 backdrop-blur-2xl sm:p-6 ${
                  tier.highlighted
                    ? "border-black/20 bg-white/84 shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_18px_40px_-18px_rgba(0,0,0,0.16)]"
                    : "border-white/90 bg-white/68 shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_10px_28px_-14px_rgba(0,0,0,0.08)]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-[19px] font-extrabold tracking-[-0.02em] text-[#111111]">
                      {tier.name}
                    </h2>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                        tier.highlighted ? "bg-[#111111] text-white" : "bg-black/[0.06] text-[#3f3f46]"
                      }`}
                    >
                      {tier.badge}
                    </span>
                    <span className="text-[12px] text-[#71717a]">{tier.tagline}</span>
                  </div>

                  <div className="flex items-baseline gap-1">
                    <span className="text-[28px] font-extrabold tracking-[-0.03em] text-[#111111] tabular-nums">
                      {price}
                    </span>
                    <span className="text-[12px] font-medium text-[#71717a]">/ month</span>
                  </div>
                </div>

                <ul className="mt-4 grid grid-cols-1 gap-2 border-t border-black/[0.06] pt-4 text-[12.5px] text-[#27272a] sm:grid-cols-2">
                  {tier.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#111111]" aria-hidden="true" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-4">
                  {tier.locked ? (
                    <button
                      type="button"
                      disabled
                      className="inline-flex h-[42px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-full border border-black/[0.12] bg-black/[0.06] px-4 text-[12.5px] font-semibold text-[#52525b]"
                    >
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tier.name} Locked · Coming Soon</span>
                    </button>
                  ) : (
                    <Link
                      to="/studio"
                      className="inline-flex h-[42px] w-full items-center justify-center rounded-full bg-[#111111] px-4 text-[12.5px] font-semibold text-white no-underline"
                    >
                      Start Free in Studio
                    </Link>
                  )}
                </div>
              </section>
            );
          })}
        </div>

        {/* Regional Payment Options Pill */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 rounded-full border border-white/90 bg-white/65 px-5 py-3 text-[12px] text-[#52525b] backdrop-blur-xl">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#111111]">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Supported payment options</span>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {paymentMethods.map((m) => (
              <span
                key={m}
                className="rounded-full bg-black/[0.07] px-2.5 py-0.5 text-[11px] font-bold text-[#18181b]"
              >
                {m}
              </span>
            ))}
          </div>
        </div>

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

      <div className="mx-auto max-w-[920px] px-4">
        <LegalFooter variant="app" />
      </div>
    </div>
  );
}
