import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { MotionConfig, motion } from "motion/react";
import { ArrowRight, LogIn, UserPlus, X } from "lucide-react";
import { BRAND_NAME } from "../config/brand";
import BrandLogo from "../components/ui/BrandLogo";
import AuthModal, { type AuthMode } from "../components/AuthModal";
import TermsModal, { type LegalTab } from "../components/TermsModal";
import PullOutGuide from "../components/PullOutGuide";
import LegalFooter from "../components/LegalFooter";
import MobileGetStarted from "../components/MobileGetStarted";
import { MagneticButton } from "../components/ui/MagneticButton";
import { SpotlightSurface } from "../components/ui/SpotlightSurface";
import "../styles/mobile-glass.css";
import "../landing.css";

export default function GetStarted() {
  const navigate = useNavigate();
  const location = useLocation();

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("signup");
  const [resetToken, setResetToken] = useState("");
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab>("terms");
  const [authNotice, setAuthNotice] = useState("");

  useEffect(() => {
    document.title = `${BRAND_NAME} — Idea Truth, Script Director, Captions & Flip-Publish`;
    const params = new URLSearchParams(window.location.search);
    const tokenParam = params.get("reset_token") || "";
    if (tokenParam || window.location.pathname === "/reset-password") {
      if (tokenParam) {
        setResetToken(tokenParam);
        setAuthMode("login");
        setAuthModalOpen(true);
      } else {
        setAuthNotice("This password reset link is missing a token. Request a new one from Login.");
      }
      return;
    }

    if (
      params.has("oauth_connected") ||
      params.has("oauth_error") ||
      params.has("oauth_success") ||
      params.has("connected")
    ) {
      navigate(`/studio${window.location.search}`, { replace: true });
      return;
    }
    const stateNotice = (location.state as { authNotice?: string } | null)?.authNotice;
    if (stateNotice) {
      setAuthNotice(stateNotice);
    }
    const authErr = params.get("auth_error");
    if (authErr) {
      setAuthNotice(authErr);
      window.history.replaceState({}, "", window.location.pathname);
    }

    let cancelled = false;
    fetch("/api/auth", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.authenticated && data?.user) {
          navigate("/studio", { replace: true });
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [navigate, location.state]);

  const goToStudio = () => {
    navigate("/studio");
  };

  const openAuth = (mode: AuthMode) => {
    setAuthMode(mode);
    setAuthModalOpen(true);
  };

  const openLegal = (tab: LegalTab) => {
    setLegalTab(tab);
    setLegalModalOpen(true);
  };

  return (
    <MotionConfig reducedMotion="user">
      <>
      {/* MOBILE GET STARTED (<= 768px): Ultra-clean dark-grey stone UI + interactive branching hub */}
      <MobileGetStarted
        onGetStarted={goToStudio}
        onOpenAuth={openAuth}
        onOpenLegal={openLegal}
      />

      {/* DESKTOP GET STARTED (> 768px): 100% untouched Grand Tetons hero */}
      <div className="pp-landing-root pp-editorial-sans relative hidden min-h-[100dvh] w-full flex-col justify-between overflow-x-hidden bg-[#6897C8] selection:bg-[#0B131A] selection:text-[#F4F3EF] md:flex">
        {/* LAYER 1 (z-0): Full-bleed Grand Tetons sky + mountain + meadow base */}
        <img
          src="/assets/hero-mountains.webp?v=4k"
          alt="Grand Tetons snow-dusted peaks rising over a sagebrush meadow beneath an open blue sky"
          fetchPriority="high"
          decoding="sync"
          className="pointer-events-none fixed inset-0 z-0 h-full w-full object-cover object-[50%_42%] select-none"
        />

        {/* LAYER 2 (z-10, BEHIND THE MOUNTAIN PEAKS): ONE single huge ALL-CAPS wordmark */}
        <div className="pointer-events-none fixed inset-x-0 top-0 z-10 flex flex-col items-center px-4 pt-[5.2svh] text-center sm:pt-[6svh] md:pt-[7.5svh]">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col items-center"
          >
            <p className="mb-1.5 text-[clamp(0.75rem,1.05vw,0.92rem)] font-bold tracking-[0.22em] text-[#0E2032] uppercase sm:mb-2">
              Idea Truth · Script Director · Captions · Flip-Publish
            </p>
            <h1 className="pp-hero-single-wordmark">{BRAND_NAME}</h1>
          </motion.div>
        </div>

        {/* LAYER 3 (z-20): Foreground Teton Mountain Ridge & Meadow Cutout overlapping the lower part of the wordmark */}
        <img
          src="/assets/hero-mountains-fg.webp?v=4k"
          alt="Grand Tetons foreground mountain ridge and sagebrush meadow"
          fetchPriority="high"
          decoding="sync"
          className="pointer-events-none fixed inset-0 z-20 h-full w-full object-cover object-[50%_42%] select-none"
        />

        {/* Subtle ground-only meadow shadow for bottom glass dock legibility */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-32 bg-gradient-to-t from-[#070F17]/42 via-[#070F17]/12 to-transparent"
        />

        {/* Subtle top-left beveled monogram */}
        <div className="pointer-events-none fixed top-3.5 left-4 z-30 flex items-center gap-2 opacity-90 sm:top-5 sm:left-6">
          <BrandLogo size={26} theme="dark" />
        </div>

        {/* Spacer keeping upper & central mountain scene clear */}
        <div aria-hidden="true" className="pointer-events-none flex-1" />

        {/* LAYER 4 (z-30): LOWER MEADOW GROUND CONTROLS */}
        <section
          aria-label="Workspace actions, quick-start guide, and legal links"
          className="relative z-30 flex w-full flex-col gap-3 px-3.5 pb-[calc(0.85rem+env(safe-area-inset-bottom))] sm:px-5 sm:pb-4 md:flex-row md:items-end md:justify-between"
        >
          {/* FAR LEFT: Tactile Upward-Pull Quick-Start Booklet (desktop/tablet) */}
          <div className="hidden justify-start md:flex md:w-[348px] md:shrink-0">
            <PullOutGuide onStartCreating={goToStudio} />
          </div>

          {/* CENTER: Frosted-Glass Action Dock (Thumb-zone on phone) */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          >
            <SpotlightSurface
              tone="dark"
              className="pp-tinted-glass-card mx-auto rounded-full px-2.5 py-2 text-[#F1F5F9]"
            >
              <div className="flex flex-wrap items-center justify-center gap-2">
                <MagneticButton
                  onClick={goToStudio}
                  maxPullPx={3}
                  className="group inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full bg-[#F4F3EF] px-4 py-2 text-xs font-bold tracking-wide text-[#0B131A] shadow-sm transition duration-150 hover:bg-white active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none sm:px-5 sm:text-[13px]"
                >
                  <span>Get Started</span>
                  <ArrowRight
                    className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </MagneticButton>

                <button
                  type="button"
                  onClick={() => openAuth("signup")}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-white/25 bg-white/[0.10] px-3.5 py-2 text-xs font-semibold text-[#F1F5F9] shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] transition duration-150 hover:border-white/40 hover:bg-white/[0.18] active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none sm:px-4 sm:text-[13px]"
                >
                  <UserPlus className="h-3.5 w-3.5 text-[#E2E8F0]" aria-hidden="true" />
                  <span>Sign Up</span>
                </button>

                <button
                  type="button"
                  onClick={() => openAuth("login")}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-white/25 bg-white/[0.10] px-3.5 py-2 text-xs font-semibold text-[#F1F5F9] shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] transition duration-150 hover:border-white/40 hover:bg-white/[0.18] active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none sm:px-4 sm:text-[13px]"
                >
                  <LogIn className="h-3.5 w-3.5 text-[#E2E8F0]" aria-hidden="true" />
                  <span>Login</span>
                </button>
              </div>
            </SpotlightSurface>
          </motion.div>

          {/* FAR RIGHT / BOTTOM: Quiet single-line plain-text row: Privacy · Terms · Cookies */}
          <div className="flex justify-center md:w-[348px] md:shrink-0 md:justify-end">
            <nav
              aria-label="Legal & cookie popups"
              className="inline-flex items-center gap-3 px-2 py-1 text-xs font-medium text-[#E2E8F0]/90"
            >
              <button
                type="button"
                onClick={() => openLegal("privacy")}
                className="bg-transparent p-0 text-xs font-medium text-[#F1F5F9]/90 underline-offset-2 transition hover:text-white hover:underline focus-visible:ring-1 focus-visible:ring-white focus-visible:outline-none"
              >
                Privacy
              </button>
              <span aria-hidden="true" className="text-white/45">
                ·
              </span>
              <button
                type="button"
                onClick={() => openLegal("terms")}
                className="bg-transparent p-0 text-xs font-medium text-[#F1F5F9]/90 underline-offset-2 transition hover:text-white hover:underline focus-visible:ring-1 focus-visible:ring-white focus-visible:outline-none"
              >
                Terms
              </button>
              <span aria-hidden="true" className="text-white/45">
                ·
              </span>
              <button
                type="button"
                onClick={() => openLegal("cookies")}
                className="bg-transparent p-0 text-xs font-medium text-[#F1F5F9]/90 underline-offset-2 transition hover:text-white hover:underline focus-visible:ring-1 focus-visible:ring-white focus-visible:outline-none"
              >
                Cookies
              </button>
            </nav>
          </div>
        </section>

        <LegalFooter variant="landing" />
      </div>

        {authNotice && (
          <div
            role="alert"
            className="fixed top-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-white/20 bg-[#141619]/85 px-4 py-2 text-xs font-medium text-[#f3f4f6] shadow-xl backdrop-blur-xl"
          >
            <span>{authNotice}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setAuthNotice("")}
              className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        <AuthModal
          isOpen={authModalOpen}
          initialMode={authMode}
          initialResetToken={resetToken}
          onClose={() => {
            setAuthModalOpen(false);
            setResetToken("");
          }}
          onSuccess={() => {
            setAuthModalOpen(false);
            setResetToken("");
            navigate("/studio", { replace: true });
          }}
        />

        <TermsModal
          isOpen={legalModalOpen}
          initialTab={legalTab}
          onClose={() => setLegalModalOpen(false)}
        />
      </>
    </MotionConfig>
  );
}
