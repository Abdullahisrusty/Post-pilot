import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, ArrowUp, ChevronDown, ChevronUp, Layers } from "lucide-react";

interface PullOutGuideProps {
  onStartCreating: () => void;
}

interface GuidePanelData {
  step: string;
  label: string;
  description: string;
  paperBg: string;
  creaseGradient: string;
}

const GUIDE_PANELS: GuidePanelData[] = [
  {
    step: "01",
    label: "01 · Check Idea & Scripts",
    description:
      "Test any video idea or clip for free before filming—get an honest hook & views verdict, AI viral scripts, and a spotlight Teleprompter.",
    paperBg: "#F6F5F1",
    creaseGradient:
      "linear-gradient(180deg, rgba(255,255,255,0.65) 0%, rgba(246,245,241,0) 52%, rgba(15,23,42,0.05) 100%)",
  },
  {
    step: "02",
    label: "02 · Your Videos & AI Titles",
    description:
      "Upload your videos into Your Projects and tap the Post Pilot AI icon—it listens to your clip's audio to write accurate titles, descriptions & hashtags.",
    paperBg: "#EAE9E2",
    creaseGradient:
      "linear-gradient(180deg, rgba(15,23,42,0.06) 0%, rgba(234,233,226,0) 48%, rgba(255,255,255,0.5) 100%)",
  },
  {
    step: "03",
    label: "03 · Clip & Pro Video Editor",
    description:
      "Pull viral moments from long recordings and edit on a 4K multi-track timeline with Whisper captions, a pull-out CD music tray, and live MPC SFX pads.",
    paperBg: "#F6F5F1",
    creaseGradient:
      "linear-gradient(180deg, rgba(255,255,255,0.65) 0%, rgba(246,245,241,0) 52%, rgba(15,23,42,0.05) 100%)",
  },
  {
    step: "04",
    label: "04 · Calendar & Reach Stats",
    description:
      "Schedule drafts onto your visual posting Calendar, inspect retention drop-off curves, and estimate projected views & engagement.",
    paperBg: "#EAE9E2",
    creaseGradient:
      "linear-gradient(180deg, rgba(15,23,42,0.06) 0%, rgba(234,233,226,0) 48%, rgba(255,255,255,0.5) 100%)",
  },
  {
    step: "05",
    label: "05 · Connect Your Platforms",
    description:
      "Link YouTube, Instagram, and Facebook via official OAuth 2.0 to publish Shorts and Reels everywhere simultaneously in one click.",
    paperBg: "#F6F5F1",
    creaseGradient:
      "linear-gradient(180deg, rgba(255,255,255,0.65) 0%, rgba(246,245,241,0) 52%, rgba(15,23,42,0.05) 100%)",
  },
];

const TOTAL_FOLDS = GUIDE_PANELS.length; // 5 folds

export default function PullOutGuide({ onStartCreating }: PullOutGuideProps) {
  const [unfoldedCount, setUnfoldedCount] = useState<number>(0);
  const [dragLiftPx, setDragLiftPx] = useState<number>(0);

  const dragStateRef = useRef<{
    active: boolean;
    startY: number;
    startCount: number;
    moved: boolean;
  }>({
    active: false,
    startY: 0,
    startCount: 0,
    moved: false,
  });

  useEffect(() => {
    const handleWindowPointerMove = (event: PointerEvent) => {
      const st = dragStateRef.current;
      if (!st.active) return;

      const upwardDelta = st.startY - event.clientY;
      if (Math.abs(upwardDelta) > 8) {
        st.moved = true;
      }

      if (!st.moved) return;

      setDragLiftPx(Math.max(-18, Math.min(28, upwardDelta * 0.35)));

      if (upwardDelta >= 20) {
        const stepsPulled = Math.max(1, Math.floor((upwardDelta + 24) / 48));
        const targetCount = Math.min(TOTAL_FOLDS, st.startCount + stepsPulled);
        setUnfoldedCount((prev) => (targetCount > prev ? targetCount : prev));
      } else if (upwardDelta <= -32 && st.startCount > 0) {
        const stepsFolded = Math.max(1, Math.floor(Math.abs(upwardDelta) / 52));
        const targetCount = Math.max(0, st.startCount - stepsFolded);
        setUnfoldedCount(targetCount);
      }
    };

    const handleWindowPointerUp = () => {
      if (!dragStateRef.current.active) return;
      dragStateRef.current.active = false;
      setDragLiftPx(0);
    };

    window.addEventListener("pointermove", handleWindowPointerMove);
    window.addEventListener("pointerup", handleWindowPointerUp);
    window.addEventListener("pointercancel", handleWindowPointerUp);
    return () => {
      window.removeEventListener("pointermove", handleWindowPointerMove);
      window.removeEventListener("pointerup", handleWindowPointerUp);
      window.removeEventListener("pointercancel", handleWindowPointerUp);
    };
  }, []);

  const handlePullZonePointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    dragStateRef.current = {
      active: true,
      startY: event.clientY,
      startCount: unfoldedCount,
      moved: false,
    };
  };

  const handlePullZoneClick = () => {
    if (dragStateRef.current.moved) {
      dragStateRef.current.moved = false;
      return;
    }
    setUnfoldedCount((prev) => (prev < TOTAL_FOLDS ? prev + 1 : 0));
  };

  if (unfoldedCount === 0) {
    return (
      <motion.div
        style={{ y: -dragLiftPx }}
        className="relative inline-flex flex-col items-start select-none"
      >
        <button
          type="button"
          onPointerDown={handlePullZonePointerDown}
          onClick={handlePullZoneClick}
          aria-label="Pull upward or click to open 5-fold Quick-Start guide"
          className="group ml-3 inline-flex cursor-grab items-center gap-1.5 bg-[#0B131A] px-3.5 pt-1.5 pb-1 font-mono text-[10.5px] font-semibold tracking-[0.14em] text-[#F4F3EF] uppercase shadow-md transition-transform duration-150 hover:-translate-y-0.5 active:cursor-grabbing"
          style={{
            clipPath: "polygon(10px 0, calc(100% - 10px) 0, 100% 100%, 0 100%)",
          }}
        >
          <ArrowUp
            className="h-3 w-3 transition-transform duration-150 group-hover:-translate-y-0.5"
            aria-hidden="true"
          />
          <span>Pull Up</span>
        </button>

        <div className="relative">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-1.5 -bottom-1 h-full rounded-xl border border-[#CBD5E1] bg-[#DFDDD3] shadow-sm"
          />
          <button
            type="button"
            onPointerDown={handlePullZonePointerDown}
            onClick={handlePullZoneClick}
            className="group relative flex cursor-grab items-center gap-3 rounded-xl border border-[#CBD5E1] bg-[#F4F3EF] px-3.5 py-2.5 text-left text-[#1E293B] shadow-lg transition hover:bg-[#FAF9F6] active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
            style={{
              clipPath:
                "polygon(0 0, calc(100% - 16px) 0, 100% 16px, 100% 100%, 0 100%)",
            }}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 right-0 h-4 w-4 bg-[#D3D1C6]"
              style={{ clipPath: "polygon(0 0, 0 100%, 100% 100%)" }}
            />

            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#CBD5E1] bg-[#EAE9E2] text-[#0F172A]">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            </span>

            <div className="pr-2">
              <span className="block font-mono text-[9.5px] font-semibold tracking-[0.15em] text-[#475569] uppercase">
                Quick-Start · {TOTAL_FOLDS} Folds
              </span>
              <span className="mt-0.5 block text-xs font-bold tracking-tight text-[#0F172A]">
                How it works
              </span>
            </div>

            <ChevronUp
              className="h-4 w-4 text-[#475569] transition-transform duration-150 group-hover:-translate-y-0.5"
              aria-hidden="true"
            />
          </button>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: -dragLiftPx }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className="flex w-[min(92vw,356px)] flex-col select-none"
      aria-label="Quick-start 5-panel upward folded booklet"
    >
      <div className="flex items-center justify-between pl-2.5 pr-1">
        {unfoldedCount < TOTAL_FOLDS ? (
          <button
            type="button"
            onPointerDown={handlePullZonePointerDown}
            onClick={() => setUnfoldedCount((prev) => Math.min(TOTAL_FOLDS, prev + 1))}
            className="group inline-flex cursor-grab items-center gap-1.5 bg-[#0B131A] px-3.5 pt-1.5 pb-1 font-mono text-[10px] font-semibold tracking-[0.14em] text-[#F4F3EF] uppercase shadow-md transition hover:-translate-y-0.5 active:cursor-grabbing"
            style={{
              clipPath: "polygon(9px 0, calc(100% - 9px) 0, 100% 100%, 0 100%)",
            }}
          >
            <ArrowUp
              className="h-3 w-3 transition-transform group-hover:-translate-y-0.5"
              aria-hidden="true"
            />
            <span>
              Pull Up ({unfoldedCount + 1}/{TOTAL_FOLDS})
            </span>
          </button>
        ) : (
          <span
            className="inline-flex items-center gap-1 bg-[#0B131A] px-3.5 pt-1.5 pb-1 font-mono text-[10px] font-semibold tracking-[0.14em] text-[#F4F3EF] uppercase"
            style={{
              clipPath: "polygon(9px 0, calc(100% - 9px) 0, 100% 100%, 0 100%)",
            }}
          >
            All {TOTAL_FOLDS} Folds Open
          </span>
        )}
      </div>

      {/* Booklet Header Spine */}
      <div className="flex items-center justify-between gap-2 rounded-t-xl border border-b-0 border-[#CBD5E1] bg-[#F4F3EF] px-2.5 py-2 text-[#1E293B] shadow-md">
        <div className="flex items-center gap-1" role="group" aria-label="Booklet folds">
          {GUIDE_PANELS.map((panel, idx) => {
            const foldNumber = idx + 1;
            const isOpen = foldNumber <= unfoldedCount;
            return (
              <button
                key={panel.step}
                type="button"
                onClick={() => setUnfoldedCount(foldNumber)}
                aria-pressed={isOpen}
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition ${
                  isOpen
                    ? "bg-[#0B131A] text-[#F4F3EF]"
                    : "border border-[#CBD5E1] bg-[#EAE9E2] text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                {panel.step}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1">
          {unfoldedCount < TOTAL_FOLDS && (
            <button
              type="button"
              onClick={() => setUnfoldedCount(TOTAL_FOLDS)}
              className="rounded border border-[#CBD5E1] bg-white px-2 py-0.5 font-mono text-[9.5px] font-semibold tracking-wider text-[#0F172A] uppercase transition hover:bg-[#F8FAFC]"
            >
              Unfold All
            </button>
          )}
          <button
            type="button"
            onClick={() => setUnfoldedCount(0)}
            className="inline-flex items-center gap-0.5 rounded border border-[#CBD5E1] bg-[#EAE9E2] px-2 py-0.5 font-mono text-[9.5px] font-semibold tracking-wider text-[#1E293B] uppercase transition hover:bg-[#DFDDD4]"
          >
            <ChevronDown className="h-3 w-3" aria-hidden="true" />
            <span>Fold</span>
          </button>
        </div>
      </div>

      {/* 3D Upward Accordion Stack */}
      <div
        className="max-h-[62svh] overflow-y-auto rounded-b-xl border border-[#CBD5E1] bg-[#E5E4DC] shadow-2xl"
        style={{ perspective: "1200px" }}
      >
        <div className="flex flex-col" style={{ transformStyle: "preserve-3d" }}>
          <AnimatePresence initial={false}>
            {GUIDE_PANELS.slice(0, unfoldedCount).map((panel, index) => {
              const isFinalPanel = index === TOTAL_FOLDS - 1;

              return (
                <motion.article
                  key={panel.step}
                  initial={{ opacity: 0, rotateX: 74 }}
                  animate={{ opacity: 1, rotateX: 0 }}
                  exit={{ opacity: 0, rotateX: 74 }}
                  transition={{
                    duration: 0.32,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  style={{
                    backgroundColor: panel.paperBg,
                    backgroundImage: panel.creaseGradient,
                    boxShadow:
                      index > 0
                        ? "inset 0 10px 14px -10px rgba(15, 23, 42, 0.22)"
                        : "none",
                    transformOrigin: "bottom center",
                    backfaceVisibility: "hidden",
                  }}
                  className={`relative p-3 text-[#1E293B] ${
                    index > 0 ? "border-t border-[#CBD5E1]" : ""
                  }`}
                >
                  {index === unfoldedCount - 1 && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0 right-0 h-3.5 w-3.5 bg-[#D2D0C5]"
                      style={{ clipPath: "polygon(0 0, 100% 0, 100% 100%)" }}
                    />
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center rounded border border-[#CBD5E1] bg-white/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-[0.11em] text-[#0F172A]">
                      {panel.label}
                    </span>
                    <span className="font-mono text-[9px] tracking-widest text-[#64748B] uppercase">
                      Fold {index + 1}/{TOTAL_FOLDS}
                    </span>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed font-medium text-[#1E293B]">
                    {panel.description}
                  </p>

                  {isFinalPanel && (
                    <button
                      type="button"
                      onClick={onStartCreating}
                      className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0B131A] px-3 py-1.5 text-xs font-bold text-[#F4F3EF] shadow-sm transition hover:bg-[#172635] active:scale-[0.99]"
                    >
                      <span>Start Creating</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </motion.article>
              );
            })}
          </AnimatePresence>
        </div>
      </div>
    </motion.div>
  );
}
