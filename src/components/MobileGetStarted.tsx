import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { ArrowRight, Cookie, LogIn, Scissors, UserPlus } from "lucide-react";
import { BRAND_NAME } from "../config/brand";
import { LEGAL } from "../config/legal";
import { getCookieConsent, saveCookieConsent } from "../lib/consent";
import BrandLogo from "./ui/BrandLogo";
import type { AuthMode } from "./AuthModal";
import type { LegalTab } from "./TermsModal";

interface MobileGetStartedProps {
  onGetStarted: () => void;
  onOpenAuth: (mode: AuthMode) => void;
  onOpenLegal: (tab: LegalTab) => void;
}

type HubNodeId = "clipper" | "youtube" | "instagram" | "facebook";

interface HubNode {
  id: HubNodeId;
  label: string;
  caption: string;
  leftPct: string;
  topPct: string;
}

const HUB_NODES: HubNode[] = [
  {
    id: "clipper",
    label: "Video Clipper",
    caption: "Clip & caption in-browser",
    leftPct: "15%",
    topPct: "20%",
  },
  {
    id: "youtube",
    label: "YouTube",
    caption: "Schedule Shorts",
    leftPct: "85%",
    topPct: "20%",
  },
  {
    id: "instagram",
    label: "Instagram",
    caption: "Reels-ready export",
    leftPct: "15%",
    topPct: "80%",
  },
  {
    id: "facebook",
    label: "Facebook",
    caption: "Direct FB publishing",
    leftPct: "85%",
    topPct: "80%",
  },
];

function renderNodeIcon(id: HubNodeId) {
  if (id === "clipper") {
    return <Scissors className="h-5 w-5" strokeWidth={1.65} aria-hidden="true" />;
  }
  if (id === "youtube") {
    return (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="2.5" y="5.5" width="19" height="13" rx="3.5" />
        <polygon points="10,9.5 15.5,12 10,14.5" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (id === "instagram") {
    return (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M13.5 21v-7.5H16l.4-3h-2.9V8.6c0-.9.3-1.5 1.6-1.5h1.5V4.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.4H8v3h2.7V21h2.8z" />
    </svg>
  );
}

/**
 * Minimalist dark-grey mobile Get Started experience (<= 768px):
 * matte stone texture, interactive SVG branching hub, vertical CTA ladder,
 * clean legal footer, and subtle cookie notice pill.
 */
export default function MobileGetStarted({
  onGetStarted,
  onOpenAuth,
  onOpenLegal,
}: MobileGetStartedProps) {
  const [selectedNode, setSelectedNode] = useState<HubNodeId>("clipper");
  const [cookieDismissed, setCookieDismissed] = useState(() => getCookieConsent() !== null);

  const activeNodeMeta = HUB_NODES.find((n) => n.id === selectedNode) || HUB_NODES[0];

  const handleAcceptEssential = () => {
    saveCookieConsent(false);
    setCookieDismissed(true);
  };

  return (
    <div className="pp-landing-root pp-editorial-sans relative flex min-h-[100dvh] w-full flex-col overflow-x-hidden bg-[#0c0d0f] text-[#f3f4f6] md:hidden">
      {/* Desaturated matte dark stone texture + vignette */}
      <div className="gr-mob-stone-bg" aria-hidden="true" />
      <div className="gr-mob-stone-vignette" aria-hidden="true" />

      {/* 1. Minimal Top Bar (52px + safe-area-inset-top) */}
      <header className="relative z-20 flex min-h-[52px] items-center justify-between border-b border-white/[0.08] px-4 pt-[env(safe-area-inset-top)]">
        <div className="flex items-center gap-2">
          <BrandLogo size={20} theme="dark" />
          <span className="text-[15px] font-bold tracking-[-0.02em] text-[#f3f4f6]">
            {BRAND_NAME}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onOpenAuth("login")}
          className="inline-flex min-h-[44px] items-center px-2.5 text-xs font-semibold text-[#9ca3af] transition-colors active:text-[#f3f4f6]"
        >
          Sign In
        </button>
      </header>

      {/* Main single-screen centered vertical flow */}
      <main className="relative z-10 mx-auto flex w-full max-w-[420px] flex-1 flex-col items-center justify-center gap-6 px-5 pt-4 pb-3">
        {/* Crisp Tagline */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="text-center"
        >
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#9ca3af] uppercase">
            Know before you post
          </p>
        </motion.div>

        {/* 2. Interactive Branching Hub (Responsive viewBox SVG) */}
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
          className="flex w-full flex-col items-center gap-3"
        >
          <div className="relative aspect-[360/220] w-full max-w-[340px]">
            <svg
              viewBox="0 0 360 220"
              fill="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
              aria-hidden="true"
            >
              {/* Static hairline branch lines */}
              <path
                d="M180 110 C125 110, 108 44, 54 44"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="1.25"
              />
              <path
                d="M180 110 C235 110, 252 44, 306 44"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="1.25"
              />
              <path
                d="M180 110 C125 110, 108 176, 54 176"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="1.25"
              />
              <path
                d="M180 110 C235 110, 252 176, 306 176"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="1.25"
              />

              {/* Subtle animated light-pulse paths */}
              <path
                d="M180 110 C125 110, 108 44, 54 44"
                stroke={selectedNode === "clipper" ? "rgba(243,244,246,0.75)" : "rgba(243,244,246,0.38)"}
                strokeWidth="1.5"
                strokeLinecap="round"
                className="gr-branch-pulse"
              />
              <path
                d="M180 110 C235 110, 252 44, 306 44"
                stroke={selectedNode === "youtube" ? "rgba(243,244,246,0.75)" : "rgba(243,244,246,0.38)"}
                strokeWidth="1.5"
                strokeLinecap="round"
                className="gr-branch-pulse is-delay-1"
              />
              <path
                d="M180 110 C125 110, 108 176, 54 176"
                stroke={selectedNode === "instagram" ? "rgba(243,244,246,0.75)" : "rgba(243,244,246,0.38)"}
                strokeWidth="1.5"
                strokeLinecap="round"
                className="gr-branch-pulse is-delay-2"
              />
              <path
                d="M180 110 C235 110, 252 176, 306 176"
                stroke={selectedNode === "facebook" ? "rgba(243,244,246,0.75)" : "rgba(243,244,246,0.38)"}
                strokeWidth="1.5"
                strokeLinecap="round"
                className="gr-branch-pulse is-delay-3"
              />
            </svg>

            {/* Center GritReach Logo Medallion */}
            <div
              className="glass-modal absolute top-1/2 left-1/2 flex h-[74px] w-[74px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full"
              style={{ borderColor: "rgba(255,255,255,0.2)" }}
            >
              <BrandLogo size={38} theme="dark" />
            </div>

            {/* 4 Interactive Monochrome Branch Nodes */}
            {HUB_NODES.map((node) => {
              const active = selectedNode === node.id;
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => setSelectedNode(node.id)}
                  aria-label={`${node.label}: ${node.caption}`}
                  aria-pressed={active}
                  style={{ left: node.leftPct, top: node.topPct }}
                  className={`absolute flex h-[54px] w-[54px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-2xl border transition-[transform,background-color,border-color,color] duration-150 active:scale-95 ${
                    active
                      ? "border-white/35 bg-[#23262b] text-[#f3f4f6] shadow-[0_8px_24px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.22)]"
                      : "border-white/12 bg-[#141619]/85 text-[#9ca3af]"
                  }`}
                >
                  {renderNodeIcon(node.id)}
                </button>
              );
            })}
          </div>

          {/* Inline Glassy Caption Tooltip */}
          <motion.div
            key={activeNodeMeta.id}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="glass-modal inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs"
          >
            <span className="font-semibold text-[#f3f4f6]">{activeNodeMeta.label}</span>
            <span className="text-white/30" aria-hidden="true">
              ·
            </span>
            <span className="text-[#9ca3af]">{activeNodeMeta.caption}</span>
          </motion.div>
        </motion.div>

        {/* 3. Vertical CTA Ladder (10px-12px gap, min-height 48px) */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          className="flex w-full max-w-[320px] flex-col gap-3"
        >
          <button
            type="button"
            onClick={onGetStarted}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#f3f4f6] px-5 text-sm font-bold text-[#0c0d0f] shadow-[0_8px_24px_-8px_rgba(0,0,0,0.6)] transition-transform duration-150 active:scale-[0.97]"
          >
            <span>Get Started</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onOpenAuth("login")}
            className="glass-modal inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold text-[#f3f4f6] transition-transform duration-150 active:scale-[0.97]"
          >
            <LogIn className="h-4 w-4 text-[#9ca3af]" aria-hidden="true" />
            <span>Sign In</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenAuth("signup")}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full border border-white/15 bg-transparent px-5 text-sm font-semibold text-[#d1d5db] transition-transform duration-150 active:scale-[0.97] active:bg-white/[0.06]"
          >
            <UserPlus className="h-4 w-4 text-[#9ca3af]" aria-hidden="true" />
            <span>Sign Up</span>
          </button>
        </motion.div>
      </main>

      {/* 4. Clean Legal & Cookie Footer */}
      <footer className="relative z-20 flex flex-col items-center gap-2 px-4 pt-2 pb-[calc(14px+env(safe-area-inset-bottom))] text-center">
        {!cookieDismissed && (
          <div className="glass-modal mb-1 flex w-full max-w-[360px] items-center justify-between gap-2.5 rounded-full px-3.5 py-2 text-[11px] text-[#9ca3af]">
            <span className="flex items-center gap-1.5 truncate">
              <Cookie className="h-3.5 w-3.5 shrink-0 text-[#d1d5db]" aria-hidden="true" />
              <span className="truncate">Essential storage only</span>
            </span>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenLegal("cookies")}
                className="min-h-[32px] bg-transparent text-[11px] font-medium text-[#d1d5db] underline underline-offset-2"
              >
                Manage
              </button>
              <button
                type="button"
                onClick={handleAcceptEssential}
                className="min-h-[30px] rounded-full bg-[#f3f4f6] px-2.5 text-[11px] font-bold text-[#0c0d0f]"
              >
                OK
              </button>
            </div>
          </div>
        )}

        <nav
          aria-label="Mobile legal links"
          className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11px] text-[#9ca3af]"
        >
          <button
            type="button"
            onClick={() => onOpenLegal("privacy")}
            className="min-h-[32px] bg-transparent p-0 text-[11px] text-[#9ca3af] underline-offset-2 active:text-[#f3f4f6]"
          >
            Privacy Policy
          </button>
          <span aria-hidden="true" className="text-white/25">
            ·
          </span>
          <button
            type="button"
            onClick={() => onOpenLegal("terms")}
            className="min-h-[32px] bg-transparent p-0 text-[11px] text-[#9ca3af] underline-offset-2 active:text-[#f3f4f6]"
          >
            Terms &amp; Conditions
          </button>
          <span aria-hidden="true" className="text-white/25">
            ·
          </span>
          <Link
            to="/refund-policy"
            className="inline-flex min-h-[32px] items-center text-[11px] text-[#9ca3af] underline-offset-2 active:text-[#f3f4f6]"
          >
            Refund &amp; Cancellation
          </Link>
          <span aria-hidden="true" className="text-white/25">
            ·
          </span>
          <button
            type="button"
            onClick={() => onOpenLegal("cookies")}
            className="min-h-[32px] bg-transparent p-0 text-[11px] text-[#9ca3af] underline-offset-2 active:text-[#f3f4f6]"
          >
            Cookie Policy
          </button>
        </nav>

        <p className="text-[11px] text-[#6b7280]">
          <a href={`mailto:${LEGAL.supportEmail}`} className="text-[#9ca3af] underline-offset-2">
            {LEGAL.supportEmail}
          </a>{" "}
          · {LEGAL.operator} · {LEGAL.jurisdiction}
        </p>
      </footer>
    </div>
  );
}
