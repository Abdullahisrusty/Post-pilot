import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  Calendar,
  Check,
  Clapperboard,
  LogIn,
  RotateCw,
  Scissors,
  Send,
  Sparkles,
  TrendingUp,
  UserPlus,
  X,
} from "lucide-react";
import { BRAND_NAME } from "../config/brand";
import { LEGAL } from "../config/legal";
import { openCookieSettings } from "../lib/consent";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";
import BrandLogo from "./ui/BrandLogo";
import type { AuthMode } from "./AuthModal";
import type { LegalTab } from "./TermsModal";

interface MobileGetStartedProps {
  onGetStarted: () => void;
  onOpenAuth: (mode: AuthMode) => void;
  onOpenLegal: (tab: LegalTab) => void;
}

const SCENES = [
  { id: "analyse", label: "Analyse", subtitle: "Idea truth & outlier signals" },
  { id: "editor", label: "Editor", subtitle: "Captions, cuts & AI edits" },
  { id: "clipper", label: "Clipper", subtitle: "Viral moments from MP4s" },
  { id: "publish", label: "Flip-Publish", subtitle: "YT, IG & FB in one flow" },
  { id: "calendar", label: "Calendar", subtitle: "30-day upload schedule" },
] as const;

const FINANCE_PROMPT = "Why 90% of 20-year-olds lose on index funds";
const SCENE_DURATION_MS = 4600;

function MiniCursor({ x, y, click = false }: { x: string; y: string; click?: boolean }) {
  return (
    <motion.div
      animate={{ left: x, top: y, scale: click ? 0.86 : 1 }}
      transition={{ duration: 0.72, ease: [0.22, 1, 0.36, 1] }}
      className="pointer-events-none absolute z-30 -translate-x-0.5 -translate-y-0.5"
      aria-hidden="true"
    >
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none">
        <path
          d="M4 2.5L16 10.2L10.4 11.4L8.1 16.8L4 2.5Z"
          fill="#f4f4f5"
          stroke="#111111"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
      {click && (
        <span className="absolute -top-1 -left-1 h-4 w-4 animate-ping rounded-full bg-white/40" />
      )}
    </motion.div>
  );
}

function AnalyseWindowScene() {
  const [typedCount, setTypedCount] = useState(0);

  useEffect(() => {
    setTypedCount(0);
    const id = window.setInterval(() => {
      setTypedCount((prev) => {
        if (prev >= FINANCE_PROMPT.length) {
          window.clearInterval(id);
          return prev;
        }
        return prev + 2;
      });
    }, 55);
    return () => window.clearInterval(id);
  }, []);

  const showAnalytics = typedCount >= FINANCE_PROMPT.length - 2;
  const typedText = FINANCE_PROMPT.slice(0, typedCount);

  return (
    <div className="relative flex h-full flex-col justify-between gap-2.5">
      {/* Input + live typing finance example */}
      <div className="rounded-xl border border-white/[0.08] bg-white/[0.05] p-2.5">
        <div className="mb-1 flex items-center justify-between text-[9.5px] font-semibold tracking-wide text-[#9ca3af] uppercase">
          <span>What is your next video about?</span>
          <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[8.5px] text-[#f4f4f5]">
            Finance
          </span>
        </div>
        <div className="min-h-[34px] text-[12px] leading-snug font-medium text-[#f4f4f5]">
          {typedText}
          <span className="ml-0.5 inline-block h-3.5 w-[1.5px] animate-pulse bg-[#f4f4f5] align-middle" />
        </div>
        {/* Subtle mini keyboard activity bar */}
        <div className="mt-2 grid grid-cols-9 gap-1 opacity-80" aria-hidden="true">
          {Array.from({ length: 9 }).map((_, idx) => {
            const active = !showAnalytics && (typedCount + idx) % 4 === 0;
            return (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-colors duration-150 ${
                  active ? "bg-[#f4f4f5]" : "bg-white/12"
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* Live Analytics / Outlier Verdict reveal */}
      <motion.div
        initial={{ opacity: 0.28, y: 6 }}
        animate={{ opacity: showAnalytics ? 1 : 0.35, y: showAnalytics ? 0 : 4 }}
        transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
        className="rounded-xl border border-white/[0.09] bg-[#1e2127] p-2.5 shadow-[0_8px_20px_-10px_rgba(0,0,0,0.55)]"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#f4f4f5] px-2 py-0.5 text-[9.5px] font-bold text-[#111111]">
              <TrendingUp className="h-2.5 w-2.5" aria-hidden="true" />
              POST
            </span>
            <span className="text-[11px] font-bold text-[#f4f4f5] tabular-nums">8.9 / 10</span>
          </div>
          <span className="text-[10px] font-semibold text-[#34d399] tabular-nums">
            3.4x outlier
          </span>
        </div>

        {/* Crisp retention / outlier sparkline */}
        <svg viewBox="0 0 220 38" className="mt-2 h-9 w-full" fill="none" aria-hidden="true">
          <path
            d="M4 30 C 30 28, 45 14, 72 16 C 102 18, 128 9, 156 12 C 180 14, 198 6, 216 5"
            stroke="#e4e4e7"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle cx="72" cy="16" r="2.5" fill="#e4e4e7" />
          <circle cx="156" cy="12" r="2.5" fill="#e4e4e7" />
          <circle cx="216" cy="5" r="3" fill="#34d399" />
        </svg>

        <div className="mt-1 flex items-center justify-between text-[9.5px] text-[#9ca3af] tabular-nums">
          <span>Hook 92%</span>
          <span>Median 48K → Est. 162K</span>
        </div>
      </motion.div>
    </div>
  );
}

function EditorWindowScene() {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const t1 = window.setTimeout(() => setStep(1), 1100);
    const t2 = window.setTimeout(() => setStep(2), 2300);
    const t3 = window.setTimeout(() => setStep(3), 3400);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, []);

  const cursorPos =
    step === 0
      ? { x: "22%", y: "66%", click: false }
      : step === 1
        ? { x: "52%", y: "66%", click: true }
        : step === 2
          ? { x: "76%", y: "86%", click: true }
          : { x: "36%", y: "86%", click: false };

  return (
    <div className="relative flex h-full flex-col justify-between gap-2.5">
      <MiniCursor x={cursorPos.x} y={cursorPos.y} click={cursorPos.click} />

      {/* Preview canvas */}
      <div className="relative flex h-[96px] items-center justify-center overflow-hidden rounded-xl border border-white/[0.08] bg-[#0d0f12] px-3 text-center">
        <span className="absolute top-2 left-2 rounded-md bg-white/10 px-1.5 py-0.5 text-[8.5px] font-semibold text-white/80 tabular-nums">
          9:16 · 1080p
        </span>
        <span className="absolute top-2 right-2 rounded-md bg-white/10 px-1.5 py-0.5 text-[8.5px] font-semibold text-white/80 tabular-nums">
          00:14.2
        </span>
        <motion.div
          animate={{ scale: step >= 2 ? 1.04 : 1 }}
          transition={{ duration: 0.3 }}
          className="rounded-lg bg-white/95 px-2.5 py-1 text-[11px] font-extrabold tracking-tight text-[#111111] shadow-sm"
        >
          {step >= 2 ? "STOP buying the wrong fund" : "Index fund trap explained"}
        </motion.div>
      </div>

      {/* Mini timeline tracks */}
      <div className="rounded-xl border border-white/[0.08] bg-white/[0.04] p-2">
        <div className="relative flex items-center gap-1">
          <motion.div
            animate={{ width: step >= 1 ? "42%" : "52%" }}
            transition={{ duration: 0.45 }}
            className="h-5 rounded-md border border-white/15 bg-[#252932] px-1.5 text-[8.5px] leading-5 font-semibold text-[#f4f4f5]"
          >
            Hook.mp4
          </motion.div>
          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#f4f4f5] text-[9px] font-bold text-[#111111]">
            —
          </span>
          <div className="h-5 flex-1 rounded-md border border-white/10 bg-[#1e2128] px-1.5 text-[8.5px] leading-5 font-medium text-[#9ca3af]">
            Chart_broll.mp4
          </div>
          {/* Playhead */}
          <motion.span
            animate={{ left: step === 0 ? "18%" : step === 1 ? "46%" : "72%" }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
            className="absolute -top-1 bottom-0 w-[1.5px] bg-[#f4f4f5]"
          />
        </div>

        {/* Bottom tool strip */}
        <div className="mt-2 flex items-center justify-between gap-1 text-[9px] font-semibold">
          <span
            className={`rounded-full px-2 py-0.5 ${
              step === 1 ? "bg-[#f4f4f5] text-[#111111]" : "bg-white/[0.07] text-[#a1a1aa]"
            }`}
          >
            Trim
          </span>
          <span
            className={`rounded-full px-2 py-0.5 ${
              step === 2 ? "bg-[#f4f4f5] text-[#111111]" : "bg-white/[0.07] text-[#a1a1aa]"
            }`}
          >
            Auto Captions
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.1] px-2 py-0.5 text-[#f4f4f5]">
            <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
            AI Edit
          </span>
        </div>
      </div>
    </div>
  );
}

function ClipperWindowScene() {
  const [selected, setSelected] = useState(0);

  useEffect(() => {
    const t1 = window.setTimeout(() => setSelected(1), 1600);
    return () => window.clearTimeout(t1);
  }, []);

  return (
    <div className="relative flex h-full flex-col justify-between gap-2">
      <MiniCursor
        x={selected === 0 ? "68%" : "72%"}
        y={selected === 0 ? "48%" : "78%"}
        click={selected === 1}
      />

      {/* Source MP4 waveform */}
      <div className="rounded-xl border border-white/[0.08] bg-white/[0.04] p-2">
        <div className="mb-1.5 flex items-center justify-between text-[9.5px] font-semibold text-[#9ca3af]">
          <span className="inline-flex items-center gap-1 text-[#f4f4f5]">
            <Scissors className="h-3 w-3" aria-hidden="true" />
            podcast_ep12.mp4
          </span>
          <span className="tabular-nums">24:18</span>
        </div>
        <div className="flex h-6 items-end gap-[3px]" aria-hidden="true">
          {[32, 54, 88, 95, 62, 34, 42, 78, 92, 85, 40, 28, 65, 96, 74, 45, 38, 60].map((h, i) => (
            <span
              key={i}
              style={{ height: `${h}%` }}
              className={`flex-1 rounded-full ${
                (i >= 2 && i <= 4) || (i >= 8 && i <= 10) ? "bg-[#f4f4f5]" : "bg-white/20"
              }`}
            />
          ))}
        </div>
      </div>

      {/* Detected viral clips */}
      <div className="flex flex-col gap-1.5">
        {[
          { title: "The 1% fee that eats 40% of returns", time: "02:14–02:48", score: "96% Hook" },
          { title: "Why waiting 5 years costs $180K", time: "11:04–11:39", score: "91% Hold" },
        ].map((clip, i) => (
          <div
            key={clip.title}
            className={`flex items-center justify-between rounded-xl border px-2.5 py-2 transition-colors ${
              selected === i
                ? "border-white/20 bg-[#232730] shadow-[0_8px_18px_-10px_rgba(0,0,0,0.6)]"
                : "border-white/[0.07] bg-white/[0.04]"
            }`}
          >
            <div className="min-w-0 pr-2">
              <p className="truncate text-[10.5px] font-semibold text-[#f4f4f5]">{clip.title}</p>
              <p className="text-[9px] text-[#9ca3af] tabular-nums">
                {clip.time} · {clip.score}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-[#f4f4f5] px-2 py-0.5 text-[8.5px] font-bold text-[#111111]">
              Edit
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function FlipPublishWindowScene() {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const t1 = window.setTimeout(() => setStep(1), 1300);
    const t2 = window.setTimeout(() => setStep(2), 2600);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  const platforms = [
    { name: "YouTube Shorts", tag: "YT" },
    { name: "Instagram Reels", tag: "IG" },
    { name: "Facebook Reels", tag: "FB" },
  ];
  const current = platforms[step] || platforms[0];

  return (
    <div className="relative flex h-full flex-col justify-between gap-2.5">
      <MiniCursor x="52%" y={step === 2 ? "84%" : "48%"} click={step === 2} />

      {/* Connected strip */}
      <div className="flex items-center justify-between gap-1.5">
        {platforms.map((p, idx) => (
          <div
            key={p.tag}
            className={`flex flex-1 items-center justify-center gap-1 rounded-full border py-1 text-[9.5px] font-semibold transition-colors ${
              idx <= step
                ? "border-white/20 bg-white/12 text-[#f4f4f5]"
                : "border-white/[0.07] bg-white/[0.04] text-[#9ca3af]"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#34d399]" />
            <span>{p.tag}</span>
          </div>
        ))}
      </div>

      {/* Flipping platform card */}
      <AnimatePresence mode="wait">
        <motion.div
          key={current.tag}
          initial={{ opacity: 0, rotateY: -22, x: 14 }}
          animate={{ opacity: 1, rotateY: 0, x: 0 }}
          exit={{ opacity: 0, rotateY: 22, x: -14 }}
          transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
          className="rounded-xl border border-white/[0.1] bg-[#20242c] p-2.5 shadow-[0_8px_20px_-10px_rgba(0,0,0,0.6)]"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] font-bold text-[#f4f4f5]">{current.name}</span>
            <span className="text-[9px] font-medium text-[#34d399]">Ready</span>
          </div>
          <p className="mt-1 truncate text-[10px] text-[#9ca3af]">
            Index fund mistake costing 20-year-olds $180K
          </p>
        </motion.div>
      </AnimatePresence>

      {/* 1-click publish pill */}
      <div
        className={`flex items-center justify-center gap-1.5 rounded-full py-2 text-[10.5px] font-bold transition-colors ${
          step === 2 ? "bg-[#059669] text-white" : "bg-[#f4f4f5] text-[#111111]"
        }`}
      >
        {step === 2 ? (
          <>
            <Check className="h-3 w-3" aria-hidden="true" />
            <span>Published to YT, IG &amp; FB</span>
          </>
        ) : (
          <>
            <Send className="h-3 w-3" aria-hidden="true" />
            <span>Publish Everywhere</span>
          </>
        )}
      </div>
    </div>
  );
}

function CalendarWindowScene() {
  const [booked, setBooked] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setBooked(true), 1700);
    return () => window.clearTimeout(t);
  }, []);

  const days = [
    { d: "Mon", n: "12", chip: "" },
    { d: "Tue", n: "13", chip: "YT" },
    { d: "Wed", n: "14", chip: "" },
    { d: "Thu", n: "15", chip: "IG" },
    { d: "Fri", n: "16", chip: "FB" },
    { d: "Sat", n: "17", chip: booked ? "ALL" : "" },
    { d: "Sun", n: "18", chip: "" },
  ];

  return (
    <div className="relative flex h-full flex-col justify-between gap-2.5">
      <MiniCursor x={booked ? "78%" : "50%"} y={booked ? "46%" : "78%"} click={booked} />

      <div className="flex items-center justify-between text-[10px] font-semibold text-[#9ca3af]">
        <span className="inline-flex items-center gap-1 text-[#f4f4f5]">
          <Calendar className="h-3 w-3" aria-hidden="true" />
          30-Day Schedule
        </span>
        <span className="tabular-nums">{booked ? "4 queued" : "3 queued"}</span>
      </div>

      {/* Crisp 7-day grid */}
      <div className="grid grid-cols-7 gap-1">
        {days.map((item) => (
          <div
            key={item.d}
            className={`flex flex-col items-center gap-1 rounded-lg border py-1.5 text-center transition-colors ${
              item.chip === "ALL"
                ? "border-white/30 bg-[#f4f4f5] text-[#111111]"
                : "border-white/[0.08] bg-white/[0.05] text-[#f4f4f5]"
            }`}
          >
            <span className="text-[8px] opacity-65">{item.d}</span>
            <span className="text-[10.5px] font-bold tabular-nums">{item.n}</span>
            <span
              className={`h-3.5 rounded-full px-1 text-[7.5px] leading-3.5 font-bold ${
                item.chip === "ALL"
                  ? "bg-[#111111] text-white"
                  : item.chip
                    ? "bg-white/14 text-[#f4f4f5]"
                    : "opacity-0"
              }`}
            >
              {item.chip || "-"}
            </span>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.05] px-2.5 py-2 text-[10px]">
        <span className="font-semibold text-[#f4f4f5]">
          {booked ? "Sat 6:00 PM · Auto-queued" : "Drag clip to schedule"}
        </span>
        <span className="inline-flex items-center gap-1 font-semibold text-[#34d399]">
          <Clapperboard className="h-3 w-3" aria-hidden="true" />
          {booked ? "Saved" : "Ready"}
        </span>
      </div>
    </div>
  );
}

/**
 * Minimalist LiquidJournal-inspired mobile Get Started page (<= 768px):
 * Overlapping frosted-glass live studio window deck (Analyse -> Editor -> Clipper ->
 * Flip-Publish -> Calendar), single Get Started pill opening the 3D-flip Sign Up /
 * Sign In + Studio liquid-glass bottom sheet, and compact legal footer.
 */
export default function MobileGetStarted({
  onGetStarted,
  onOpenAuth,
  onOpenLegal,
}: MobileGetStartedProps) {
  const [activeScene, setActiveScene] = useState(0);
  const [direction, setDirection] = useState(1);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [isSignInFace, setIsSignInFace] = useState(false);
  const flipSwipedRef = useRef(false);

  useBodyScrollLock(sheetOpen);

  useEffect(() => {
    if (sheetOpen) return undefined;
    const id = window.setTimeout(() => {
      setDirection(1);
      setActiveScene((prev) => (prev + 1) % SCENES.length);
    }, SCENE_DURATION_MS);
    return () => window.clearTimeout(id);
  }, [sheetOpen, activeScene]);

  const stepScene = (delta: number) => {
    setDirection(delta >= 0 ? 1 : -1);
    setActiveScene((prev) => (prev + delta + SCENES.length) % SCENES.length);
  };

  const jumpToScene = (idx: number) => {
    if (idx === activeScene) return;
    setDirection(idx > activeScene ? 1 : -1);
    setActiveScene(idx);
  };

  const handleOpenSheet = () => {
    setIsSignInFace(false);
    setSheetOpen(true);
  };

  const handleTriggerAuth = (mode: AuthMode) => {
    setSheetOpen(false);
    onOpenAuth(mode);
  };

  const handleGoStudio = () => {
    setSheetOpen(false);
    onGetStarted();
  };

  const scene = SCENES[activeScene];
  const nextScene = SCENES[(activeScene + 1) % SCENES.length];

  return (
    <div
      className="pp-landing-root pp-editorial-sans relative flex min-h-[100dvh] w-full flex-col overflow-x-hidden bg-[#f2f2f0] text-[#111111] md:hidden"
      style={{
        backgroundImage:
          "radial-gradient(circle at 14% 10%, rgba(255,255,255,0.95), transparent 44%), radial-gradient(circle at 88% 84%, rgba(226,232,240,0.58), transparent 48%)",
      }}
    >
      {/* 1. Minimal Frosted Top Bar */}
      <header className="relative z-20 flex min-h-[50px] items-center justify-between border-b border-black/[0.055] bg-[#f2f2f0]/75 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="flex items-center gap-2">
          <BrandLogo size={20} theme="light" />
          <span className="text-[14px] font-bold tracking-[-0.02em] text-[#111111]">
            {BRAND_NAME}
          </span>
        </div>
        <span className="rounded-full border border-black/[0.07] bg-white/75 px-2.5 py-1 text-[10px] font-semibold text-[#52525b] tabular-nums backdrop-blur-md">
          {activeScene + 1}/{SCENES.length} · {scene.label}
        </span>
      </header>

      {/* 2. Live Overlapping Studio Window Deck */}
      <main className="relative z-10 mx-auto flex w-full max-w-[390px] flex-1 flex-col items-center justify-between gap-4 px-4 pt-3 pb-2">
        <div className="flex w-full flex-col items-center gap-3.5">
          {/* Colored Platform Brand Strip: | Instagram | YouTube | Facebook | */}
          <div
            className="flex items-center justify-center gap-3.5 pt-0.5"
            aria-label="Supported platforms: Instagram, YouTube, Facebook"
          >
            <span className="h-4 w-[1px] bg-black/20" aria-hidden="true" />

            {/* Colored Instagram Logo */}
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-label="Instagram">
              <defs>
                <linearGradient id="grIgGrad" x1="2" y1="22" x2="22" y2="2" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#FD5949" />
                  <stop offset="45%" stopColor="#D6249F" />
                  <stop offset="100%" stopColor="#285AEB" />
                </linearGradient>
              </defs>
              <rect x="2" y="2" width="20" height="20" rx="5.5" fill="url(#grIgGrad)" />
              <rect x="6.2" y="6.2" width="11.6" height="11.6" rx="3.4" stroke="#ffffff" strokeWidth="1.65" />
              <circle cx="12" cy="12" r="2.7" stroke="#ffffff" strokeWidth="1.65" />
              <circle cx="15.7" cy="8.3" r="0.95" fill="#ffffff" />
            </svg>

            <span className="h-4 w-[1px] bg-black/20" aria-hidden="true" />

            {/* Colored YouTube Logo (center) */}
            <svg width="23" height="17" viewBox="0 0 28 20" fill="none" aria-label="YouTube">
              <rect x="0.5" y="0.5" width="27" height="19" rx="5" fill="#FF0000" />
              <polygon points="11.2,6.2 18.8,10 11.2,13.8" fill="#ffffff" />
            </svg>

            <span className="h-4 w-[1px] bg-black/20" aria-hidden="true" />

            {/* Colored Facebook Logo */}
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-label="Facebook">
              <circle cx="12" cy="12" r="10.5" fill="#1877F2" />
              <path
                d="M13.4 20.5v-6.9h2.3l.35-2.7H13.4V9.2c0-.78.22-1.32 1.35-1.32h1.42V5.48c-.25-.03-1.1-.11-2.08-.11-2.06 0-3.47 1.26-3.47 3.57v1.96H8.3v2.7h2.32v6.9h2.78z"
                fill="#ffffff"
              />
            </svg>

            <span className="h-4 w-[1px] bg-black/20" aria-hidden="true" />
          </div>

          <div className="text-center">
            <p className="text-[10px] font-semibold tracking-[0.2em] text-[#64748b] uppercase">
              Know before you post
            </p>
            <h1 className="mt-1 text-[19px] font-bold tracking-[-0.03em] text-[#111111]">
              {scene.subtitle}
            </h1>
          </div>
        </div>

        {/* Overlapping Dark-Grey Studio Window Stack */}
        <div className="relative w-full pt-5 pb-2" style={{ perspective: 1100 }}>
          {/* Back-most peeking dark-grey window */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-6 top-0 h-[220px] rounded-[22px] border border-white/10 bg-[#2b2f37]/70 shadow-[0_10px_26px_-14px_rgba(0,0,0,0.35)] backdrop-blur-md"
          />

          {/* Middle peeking dark-grey window showing next scene title */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 top-2.5 flex h-[230px] items-start justify-between rounded-[22px] border border-white/12 bg-[#22252c]/88 px-3.5 pt-2 shadow-[0_14px_30px_-14px_rgba(0,0,0,0.42)] backdrop-blur-lg"
          >
            <span className="text-[9.5px] font-semibold text-[#a1a1aa]">
              Next · {nextScene.label}
            </span>
            <div className="flex gap-1 pt-1">
              <span className="h-1.5 w-1.5 rounded-full bg-white/25" />
              <span className="h-1.5 w-1.5 rounded-full bg-white/25" />
            </div>
          </div>

          {/* Active Front Dark-Grey Studio Window (Swipe Left / Right to Switch) */}
          <div className="relative z-10 min-h-[252px] w-full overflow-visible">
            <AnimatePresence mode="wait" custom={direction}>
              <motion.section
                key={scene.id}
                custom={direction}
                initial={{ opacity: 0, x: direction > 0 ? 28 : -28, scale: 0.97 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: direction > 0 ? -28 : 28, scale: 0.97 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                drag="x"
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.22}
                onDragEnd={(_event, info) => {
                  if (info.offset.x < -42 || info.velocity.x < -300) {
                    stepScene(1);
                  } else if (info.offset.x > 42 || info.velocity.x > 300) {
                    stepScene(-1);
                  }
                }}
                style={{ touchAction: "pan-y" }}
                className="flex min-h-[252px] w-full cursor-grab flex-col rounded-[24px] border border-white/12 bg-[#16181d]/96 p-3.5 text-[#f4f4f5] shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_22px_48px_-16px_rgba(0,0,0,0.42)] backdrop-blur-2xl select-none active:cursor-grabbing"
              >
                {/* Window Chrome Header */}
                <div className="mb-2.5 flex items-center justify-between border-b border-white/[0.08] pb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-white/25" />
                    <span className="h-2 w-2 rounded-full bg-white/25" />
                    <span className="ml-1 text-[11px] font-bold tracking-[-0.01em] text-[#f4f4f5]">
                      {scene.label}
                    </span>
                  </div>
                  <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[9px] font-semibold text-[#a1a1aa]">
                    Swipe ← →
                  </span>
                </div>

                {/* Live Animated Scene Content */}
                <div className="flex-1">
                  {scene.id === "analyse" && <AnalyseWindowScene />}
                  {scene.id === "editor" && <EditorWindowScene />}
                  {scene.id === "clipper" && <ClipperWindowScene />}
                  {scene.id === "publish" && <FlipPublishWindowScene />}
                  {scene.id === "calendar" && <CalendarWindowScene />}
                </div>
              </motion.section>
            </AnimatePresence>
          </div>
        </div>

        {/* Clean Interactive Window Dots */}
        <div className="flex items-center justify-center gap-1.5" role="tablist" aria-label="Preview windows">
          {SCENES.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={activeScene === idx}
              aria-label={`Show ${item.label} preview`}
              onClick={() => jumpToScene(idx)}
              className={`h-1.5 rounded-full transition-all duration-200 ${
                activeScene === idx ? "w-6 bg-[#111111]" : "w-1.5 bg-black/20"
              }`}
            />
          ))}
        </div>

        {/* 3. Single Compact Get Started Pill anchored right above legal footer */}
        <div className="mt-auto flex w-full justify-center pt-3 pb-1">
          <button
            type="button"
            onClick={handleOpenSheet}
            className="inline-flex h-[46px] w-full max-w-[230px] items-center justify-center gap-2 rounded-full bg-[#111111] px-5 text-[13.5px] font-bold tracking-[-0.01em] text-[#ffffff] shadow-[0_14px_30px_-12px_rgba(17,17,17,0.45)] transition-transform duration-150 active:scale-[0.97]"
          >
            <span>Get Started</span>
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
      </main>

      {/* 4. Compact Legal Footer (normal flow, zero overlap) */}
      <footer className="relative z-20 flex flex-col items-center gap-1 px-3 pt-1 pb-[calc(10px+env(safe-area-inset-bottom))] text-center">
        <nav
          aria-label="Mobile legal links"
          className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[10px] text-[#52525b]"
        >
          <Link
            to="/pricing"
            className="inline-flex min-h-[28px] items-center text-[10px] text-[#52525b] active:text-[#111111]"
          >
            Pricing
          </Link>
          <span aria-hidden="true" className="text-black/20">
            ·
          </span>
          <button
            type="button"
            onClick={() => onOpenLegal("privacy")}
            className="min-h-[28px] bg-transparent p-0 text-[10px] text-[#52525b] active:text-[#111111]"
          >
            Privacy Policy
          </button>
          <span aria-hidden="true" className="text-black/20">
            ·
          </span>
          <button
            type="button"
            onClick={() => onOpenLegal("terms")}
            className="min-h-[28px] bg-transparent p-0 text-[10px] text-[#52525b] active:text-[#111111]"
          >
            Terms &amp; Conditions
          </button>
          <span aria-hidden="true" className="text-black/20">
            ·
          </span>
          <Link
            to="/refund-policy"
            className="inline-flex min-h-[28px] items-center text-[10px] text-[#52525b] active:text-[#111111]"
          >
            Refund &amp; Cancellation
          </Link>
          <span aria-hidden="true" className="text-black/20">
            ·
          </span>
          <button
            type="button"
            onClick={openCookieSettings}
            className="min-h-[28px] bg-transparent p-0 text-[10px] text-[#52525b] active:text-[#111111]"
          >
            Cookie Settings
          </button>
        </nav>

        <p className="text-[10px] text-[#71717a]">
          <a href={`mailto:${LEGAL.supportEmail}`} className="text-[#52525b]">
            {LEGAL.supportEmail}
          </a>{" "}
          · {LEGAL.operator} · {LEGAL.jurisdiction}
        </p>
      </footer>

      {/* Liquid-Glass Get Started Bottom Sheet (3D Flip Sign Up <-> Sign In + Studio) */}
      <AnimatePresence>
        {sheetOpen && (
          <motion.div
            key="mob-get-started-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            role="dialog"
            aria-modal="true"
            aria-label="Get started options"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setSheetOpen(false);
            }}
            className="fixed inset-0 z-[260] flex items-end justify-center bg-black/30 px-3 pb-[calc(10px+env(safe-area-inset-bottom))] backdrop-blur-sm"
          >
            <motion.div
              key="mob-get-started-sheet"
              initial={{ opacity: 0, y: 48 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 40 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="relative w-full max-w-[360px] rounded-[26px] border border-white/90 bg-white/88 px-5 pt-3 pb-5 text-[#111111] shadow-[0_24px_64px_-16px_rgba(0,0,0,0.24),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-2xl"
            >
              {/* Grab bar */}
              <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-black/15" aria-hidden="true" />

              {/* Sheet Header */}
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BrandLogo size={18} theme="light" />
                  <span className="text-[13px] font-semibold text-[#111111]">{BRAND_NAME}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSheetOpen(false)}
                  aria-label="Close"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.08] bg-black/[0.04] text-[#52525b] active:text-[#111111]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              {/* Control 1: 3D Flip Auth Button (Swipe Right -> Sign In, Swipe Left -> Sign Up, or Tap Flip) */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-medium text-[#71717a]">
                    {isSignInFace ? "Swipe ← for Sign Up" : "Swipe → for Sign In"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsSignInFace((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-medium text-[#52525b] transition-colors active:text-[#111111]"
                  >
                    <span>{isSignInFace ? "Flip to Sign Up" : "Flip to Sign In"}</span>
                    <RotateCw
                      className={`h-3 w-3 transition-transform duration-300 ${
                        isSignInFace ? "rotate-180" : "rotate-0"
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                </div>

                <motion.div
                  className="gr-flip-scene select-none"
                  drag="x"
                  dragConstraints={{ left: 0, right: 0 }}
                  dragElastic={0.18}
                  style={{ touchAction: "pan-y" }}
                  onDragStart={() => {
                    flipSwipedRef.current = false;
                  }}
                  onDragEnd={(_event, info) => {
                    if (info.offset.x > 28 || info.velocity.x > 220) {
                      flipSwipedRef.current = true;
                      setIsSignInFace(true);
                      window.setTimeout(() => {
                        flipSwipedRef.current = false;
                      }, 180);
                    } else if (info.offset.x < -28 || info.velocity.x < -220) {
                      flipSwipedRef.current = true;
                      setIsSignInFace(false);
                      window.setTimeout(() => {
                        flipSwipedRef.current = false;
                      }, 180);
                    }
                  }}
                >
                  <div className={`gr-flip-card${isSignInFace ? " is-flipped" : ""}`}>
                    {/* Front Face: Sign Up */}
                    <button
                      type="button"
                      tabIndex={isSignInFace ? -1 : 0}
                      aria-hidden={isSignInFace}
                      onClick={() => {
                        if (flipSwipedRef.current) return;
                        handleTriggerAuth("signup");
                      }}
                      className="gr-flip-face bg-[#111111] px-5 text-[13px] font-bold text-[#ffffff] shadow-[0_8px_22px_-8px_rgba(17,17,17,0.45)] active:scale-[0.98]"
                    >
                      <UserPlus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                      <span>Sign Up</span>
                    </button>

                    {/* Back Face: Sign In */}
                    <button
                      type="button"
                      tabIndex={isSignInFace ? 0 : -1}
                      aria-hidden={!isSignInFace}
                      onClick={() => {
                        if (flipSwipedRef.current) return;
                        handleTriggerAuth("login");
                      }}
                      className="gr-flip-face gr-flip-face-back bg-[#111111] px-5 text-[13px] font-bold text-[#ffffff] shadow-[0_8px_22px_-8px_rgba(17,17,17,0.45)] active:scale-[0.98]"
                    >
                      <LogIn className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                      <span>Sign In</span>
                    </button>
                  </div>
                </motion.div>

                {/* Control 2: Guest Studio Button */}
                <button
                  type="button"
                  onClick={handleGoStudio}
                  className="mt-1 inline-flex h-[44px] w-full items-center justify-center gap-2 rounded-full border border-black/[0.1] bg-black/[0.04] px-5 text-[13px] font-semibold text-[#111111] transition-transform duration-150 active:scale-[0.98] active:bg-black/[0.08]"
                >
                  <span>Studio</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#52525b]" aria-hidden="true" />
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
