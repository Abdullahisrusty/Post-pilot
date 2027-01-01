import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Check, Infinity as InfinityIcon, Lock } from "lucide-react";
import { BRAND_NAME } from "../config/brand";
import { LEGAL } from "../config/legal";
import BrandLogo from "../components/ui/BrandLogo";
import LegalFooter from "../components/LegalFooter";

const TIERS = [
  {
    id: "free",
    name: "Free",
    badge: "Active Now",
    inrMonthly: "₹0",
    inrAnnual: "₹0",
    usdMonthly: "$0",
    usdAnnual: "$0",
    summary: "Validate ideas, write scripts, edit with auto-captions, and export clean 1080p.",
    features: [
      "1080p HD local exports — zero watermarks",
      "5 live YouTube outlier idea checks / day",
      "3 AI Auto-Edits / day · 10 min/mo auto captions",
      "3 Script & Production blueprints / month",
      "2 MP4 viral clip extractions / month",
      "1 connected platform · 3 publishes / month",
    ],
    cta: "Start Free in Studio",
    locked: false,
  },
  {
    id: "pro",
    name: "Pro",
    badge: "Most Popular · Coming Soon",
    highlighted: true,
    inrMonthly: "₹499",
    inrAnnual: "₹399",
    usdMonthly: "$19",
    usdAnnual: "$14",
    summary: "Built for solo creators posting daily across YouTube, Instagram, and Facebook in 4K.",
    features: [
      "4K local exports — zero watermarks",
      "100 live YouTube outlier checks / day + A/B testing",
      "150 AI Auto-Edits / day + full Slash Command Suite",
      "300 min/mo Shorts word-level auto captions",
      "30 MP4 viral clips + 100 Script blueprints / month",
      "All 3 platforms (YouTube, IG & FB) · 30 publishes / month + 30-Day Calendar",
    ],
    cta: "Pro Locked · Coming Soon",
    locked: true,
  },
  {
    id: "max",
    name: "Max",
    badge: "Everything Unlimited · Coming Soon",
    inrMonthly: "₹1,299",
    inrAnnual: "₹999",
    usdMonthly: "$49",
    usdAnnual: "$39",
    summary: "Zero caps across every AI tool, caption minute, clip, script, and upload.",
    features: [
      "Unlimited live YouTube outlier checks & A/B testing",
      "Unlimited AI Auto-Edits, Editor AI & Slash Commands",
      "Unlimited Shorts word-level auto captions",
      "Unlimited MP4 viral clipping & Script blueprints",
      "Unlimited 4K exports & Unlimited Flip-Publish (YT, IG & FB)",
      "Priority AI routing & early access to every new tool",
    ],
    cta: "Max Locked · Coming Soon",
    locked: true,
  },
];

export default function PricingPage() {
  const [billing, setBilling] = useState<"annual" | "monthly">("annual");
  const [currency, setCurrency] = useState<"INR" | "USD">("INR");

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
        <div className="mx-auto flex max-w-[1080px] items-center justify-between px-4 py-3">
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

      <main className="mx-auto max-w-[1080px] px-4 py-10 sm:py-14">
        <div className="mx-auto max-w-[640px] text-center">
          <p className="text-[11px] font-semibold tracking-[0.2em] text-[#64748b] uppercase">
            Simple, Transparent Plans
          </p>
          <h1 className="mt-2 text-[28px] font-extrabold tracking-[-0.03em] text-[#111111] sm:text-[36px]">
            Know before you post. Scale without limits.
          </h1>
          <p className="mt-2.5 text-[14px] leading-relaxed text-[#52525b]">
            All-in-one browser creator studio for YouTube, Instagram, and Facebook: idea validation,
            interactive scripts, local video editing with zero-watermark auto-captions, and 1-flip
            publishing.
          </p>

          {/* Billing + Currency Controls */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <div className="inline-flex rounded-full border border-black/[0.08] bg-white/80 p-1">
              <button
                type="button"
                onClick={() => setBilling("annual")}
                className={`rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition ${
                  billing === "annual" ? "bg-[#111111] text-white" : "text-[#52525b]"
                }`}
              >
                Yearly (Save ~22%)
              </button>
              <button
                type="button"
                onClick={() => setBilling("monthly")}
                className={`rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition ${
                  billing === "monthly" ? "bg-[#111111] text-white" : "text-[#52525b]"
                }`}
              >
                Monthly
              </button>
            </div>

            <div className="inline-flex rounded-full border border-black/[0.08] bg-white/80 p-1">
              <button
                type="button"
                onClick={() => setCurrency("INR")}
                className={`rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${
                  currency === "INR" ? "bg-[#111111] text-white" : "text-[#52525b]"
                }`}
              >
                INR (₹)
              </button>
              <button
                type="button"
                onClick={() => setCurrency("USD")}
                className={`rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${
                  currency === "USD" ? "bg-[#111111] text-white" : "text-[#52525b]"
                }`}
              >
                USD ($)
              </button>
            </div>
          </div>
        </div>

        {/* 3-Tier Cards: Free / Pro / Max */}
        <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
          {TIERS.map((tier) => {
            const price =
              currency === "INR"
                ? billing === "annual"
                  ? tier.inrAnnual
                  : tier.inrMonthly
                : billing === "annual"
                  ? tier.usdAnnual
                  : tier.usdMonthly;
            return (
              <section
                key={tier.id}
                className={`flex flex-col rounded-[22px] border p-6 backdrop-blur-xl ${
                  tier.highlighted
                    ? "border-black/20 bg-white/92 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.16)]"
                    : "border-white/90 bg-white/78 shadow-[0_10px_28px_-14px_rgba(0,0,0,0.08)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[18px] font-bold tracking-[-0.02em] text-[#111111]">
                    {tier.name}
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/[0.06] px-2.5 py-1 text-[10.5px] font-semibold text-[#3f3f46]">
                    {tier.id === "max" && <InfinityIcon className="h-3 w-3" aria-hidden="true" />}
                    {tier.badge}
                  </span>
                </div>

                <div className="mt-4 flex items-baseline gap-1">
                  <span className="text-[32px] font-extrabold tracking-[-0.03em] text-[#111111] tabular-nums">
                    {price}
                  </span>
                  <span className="text-[12.5px] font-medium text-[#71717a]">/ month</span>
                </div>
                {tier.locked && billing === "annual" && (
                  <p className="mt-0.5 text-[11px] text-[#71717a]">Billed annually once live</p>
                )}

                <p className="mt-3 text-[13px] leading-relaxed text-[#52525b]">{tier.summary}</p>

                <ul className="mt-5 flex flex-1 flex-col gap-2.5 border-t border-black/[0.06] pt-4 text-[12.5px] text-[#27272a]">
                  {tier.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#111111]" aria-hidden="true" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-6">
                  {tier.locked ? (
                    <button
                      type="button"
                      disabled
                      className="inline-flex h-[42px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-full border border-black/[0.12] bg-black/[0.06] px-4 text-[12.5px] font-semibold text-[#52525b]"
                    >
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tier.cta}</span>
                    </button>
                  ) : (
                    <Link
                      to="/studio"
                      className="inline-flex h-[42px] w-full items-center justify-center rounded-full bg-[#111111] px-4 text-[12.5px] font-semibold text-white no-underline"
                    >
                      {tier.cta}
                    </Link>
                  )}
                </div>
              </section>
            );
          })}
        </div>

        {/* Transparent Billing & Support Note (Razorpay Compliance) */}
        <div className="mt-10 rounded-[18px] border border-black/[0.06] bg-white/70 p-5 text-center text-[12.5px] leading-relaxed text-[#52525b]">
          <p>
            <strong>No hidden charges.</strong> Applicable taxes (including GST where required) are
            shown before checkout once paid plans launch. Cancel anytime in 1 click. See our{" "}
            <Link to="/refund-policy" className="font-semibold text-[#111111] underline">
              Refund &amp; Cancellation Policy
            </Link>{" "}
            or contact{" "}
            <a href={`mailto:${LEGAL.supportEmail}`} className="font-semibold text-[#111111] underline">
              {LEGAL.supportEmail}
            </a>
            .
          </p>
        </div>
      </main>

      <div className="mx-auto max-w-[1080px] px-4">
        <LegalFooter variant="app" />
      </div>
    </div>
  );
}
