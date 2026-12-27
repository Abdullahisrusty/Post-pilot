import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Gamepad2, Hammer, Music2, Scissors, Sparkles, X, Zap } from "lucide-react";
import { playJogTick, playSfxLive } from "./sfxSynthesizer.js";

const WEAK_FILLER_PHRASES = [
  { bad: "hey guys welcome back", label: "Hey guys!" },
  { bad: "hey guys", label: "Hey guys" },
  { bad: "welcome back to my channel", label: "Welcome back..." },
  { bad: "in this video", label: "In this video" },
  { bad: "so basically", label: "So basically" },
  { bad: "today i want to talk about", label: "Today I'll talk..." },
  { bad: "before we get started", label: "Before we start" },
  { bad: "just wanted to", label: "Just wanted to" },
  { bad: "literally", label: "Literally" },
  { bad: "um ", label: "Um..." },
];

const POWER_HOOK_DECOYS = [
  "3-Second Visual Proof",
  "Pattern Interrupt",
  "High-Stakes Payoff",
  "Zero Intro Fluff",
];

/**
 * Playable 15-second arcade mini-games that perform REAL creator & video-editing work:
 * 1. Dead-Air Whack-a-Mole: Smash sleepy dead-air blobs to trim silence gaps from your video.
 * 2. Filler-Word Bubble Popper: Pop weak intro/filler bubbles to tighten your hook/script text.
 * 3. Beat-Drop Rhythm Cutter: Tap on the beat ring to drop real rhythm cut markers.
 */
export default function WorkMiniGamesModal({
  isOpen,
  initialGame = "whack",
  ideaText = "",
  onApplyCleanedIdea,
  onTriggerSilenceTrim,
  onDropBeatCutNow,
  onOpenEditor,
  onClose,
}) {
  const [activeGame, setActiveGame] = useState(initialGame);

  // --- GAME 1: DEAD-AIR WHACK-A-MOLE ---
  const [whackRunning, setWhackRunning] = useState(false);
  const [whackTimeLeft, setWhackTimeLeft] = useState(12);
  const [activeHole, setActiveHole] = useState(-1);
  const [holeKind, setHoleKind] = useState("silence"); // 'silence' | 'keep'
  const [whackScore, setWhackScore] = useState(0);
  const [secSaved, setSecSaved] = useState(0);
  const [whackDone, setWhackDone] = useState(false);

  // --- GAME 2: FILLER-WORD BUBBLE POPPER ---
  const [bubbles, setBubbles] = useState([]);
  const [poppedFillers, setPoppedFillers] = useState([]);
  const [hookPowerScore, setHookPowerScore] = useState(58);

  // --- GAME 3: BEAT-DROP RHYTHM CUTTER ---
  const [rhythmRunning, setRhythmRunning] = useState(false);
  const [beatPhase, setBeatPhase] = useState(0); // 0..100 progress toward target ring (at 82)
  const [rhythmHits, setRhythmHits] = useState(0);
  const [rhythmGrade, setRhythmGrade] = useState("TAP ON RING!");
  const rafRef = useRef(0);

  useEffect(() => {
    if (isOpen) {
      setActiveGame(initialGame || "whack");
    }
  }, [isOpen, initialGame]);

  useEffect(() => {
    if (!isOpen) {
      setWhackRunning(false);
      setRhythmRunning(false);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return undefined;
    }
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  // Whack-a-Mole loop (lightweight interval — near-zero CPU!)
  useEffect(() => {
    if (!whackRunning) return undefined;
    const moleTimer = setInterval(() => {
      const nextHole = Math.floor(Math.random() * 6);
      const isGoodClip = Math.random() < 0.2;
      setActiveHole(nextHole);
      setHoleKind(isGoodClip ? "keep" : "silence");
    }, 620);

    const clockTimer = setInterval(() => {
      setWhackTimeLeft((prev) => {
        if (prev <= 1) {
          setWhackRunning(false);
          setWhackDone(true);
          setActiveHole(-1);
          playSfxLive("ding");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      clearInterval(moleTimer);
      clearInterval(clockTimer);
    };
  }, [whackRunning]);

  // Seed Filler Bubbles from user's real draft text (or realistic creator draft)
  const workingDraft = useMemo(() => {
    if (ideaText && ideaText.trim()) return ideaText.trim();
    return "Hey guys welcome back! In this video so basically today I want to talk about how to hook viewers in 3 seconds.";
  }, [ideaText]);

  useEffect(() => {
    if (!isOpen || activeGame !== "bubbles") return;
    const lower = workingDraft.toLowerCase();
    const matched = WEAK_FILLER_PHRASES.filter((item) => lower.includes(item.bad));
    const pool =
      matched.length >= 2
        ? matched.slice(0, 5)
        : [
            ...matched,
            { bad: "hey guys", label: '"Hey guys..."' },
            { bad: "in this video", label: '"In this video"' },
            { bad: "so basically", label: '"So basically"' },
            { bad: "before we get started", label: '"Before we start"' },
          ].slice(0, 5);

    const seeded = [
      ...pool.map((p, idx) => ({
        id: `bad-${idx}`,
        label: p.label,
        phrase: p.bad,
        isBad: true,
        x: 10 + ((idx * 19) % 72),
      })),
      ...POWER_HOOK_DECOYS.slice(0, 2).map((g, idx) => ({
        id: `good-${idx}`,
        label: `★ ${g}`,
        phrase: "",
        isBad: false,
        x: 24 + idx * 42,
      })),
    ];
    setBubbles(seeded);
    setPoppedFillers([]);
    setHookPowerScore(58);
  }, [isOpen, activeGame, workingDraft]);

  // Rhythm Beat-Drop loop (single rAF only while playing)
  useEffect(() => {
    if (!rhythmRunning) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return undefined;
    }
    let last = performance.now();
    const step = (now) => {
      const dt = (now - last) / 1000;
      last = now;
      setBeatPhase((prev) => {
        const next = prev + dt * 92; // ~110 BPM note travel
        if (next >= 100) {
          playJogTick();
          return next - 100;
        }
        return next;
      });
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [rhythmRunning]);

  if (!isOpen) return null;

  function startWhackGame() {
    setWhackScore(0);
    setSecSaved(0);
    setWhackTimeLeft(12);
    setWhackDone(false);
    setWhackRunning(true);
    playSfxLive("clap");
  }

  function handleHoleTap(idx) {
    if (!whackRunning || idx !== activeHole) return;
    if (holeKind === "silence") {
      playSfxLive("clap");
      setWhackScore((s) => s + 120);
      setSecSaved((sec) => Number((sec + 0.45).toFixed(2)));
    } else {
      playJogTick();
      setWhackScore((s) => Math.max(0, s - 50));
    }
    setActiveHole(-1);
  }

  function handleBubbleTap(b) {
    if (b.isBad) {
      playSfxLive("ding");
      setBubbles((prev) => prev.filter((item) => item.id !== b.id));
      setPoppedFillers((prev) => [...prev, b.phrase]);
      setHookPowerScore((sc) => Math.min(100, sc + 11));
    } else {
      playSfxLive("scratch");
      setHookPowerScore((sc) => Math.max(40, sc - 5));
    }
  }

  function buildCleanedDraft() {
    let out = workingDraft;
    for (const phrase of poppedFillers) {
      if (!phrase) continue;
      const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      out = out.replace(new RegExp(escaped, "gi"), "");
    }
    out = out
      .replace(/^[,\s!.-]+/, "")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (out) {
      out = out.charAt(0).toUpperCase() + out.slice(1);
    }
    return out || "Hook viewers in the very first frame with visual proof.";
  }

  function handleRhythmSlice() {
    if (!rhythmRunning) {
      setRhythmRunning(true);
      setRhythmHits(0);
      setRhythmGrade("SLICE WHEN NOTE HITS TARGET!");
      return;
    }
    const dist = Math.abs(beatPhase - 82);
    if (dist <= 9) {
      playSfxLive("boom");
      setRhythmHits((h) => h + 1);
      setRhythmGrade("🔥 PERFECT BEAT CUT!");
      onDropBeatCutNow?.("PERFECT");
    } else if (dist <= 18) {
      playSfxLive("clap");
      setRhythmHits((h) => h + 1);
      setRhythmGrade("⚡ GREAT CUT!");
      onDropBeatCutNow?.("GREAT");
    } else {
      playJogTick();
      setRhythmGrade("EARLY — WAIT FOR THE RING");
    }
  }

  const remainingBadBubbles = bubbles.filter((b) => b.isBad).length;

  return (
    <div
      className="pp-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pp-minigames-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pp-project-modal pp-glass pp-minigame-modal" style={{ maxWidth: 560 }}>
        <div className="pp-modal-header">
          <div className="pp-modal-title-row">
            <span className="pp-pricing-icon-badge" aria-hidden="true">
              <Gamepad2 size={16} />
            </span>
            <div>
              <h2 id="pp-minigames-title" className="pp-modal-title">
                Creator Arcade · Mini-Games That Edit
              </h2>
              <span className="pp-stub-status">
                Quick 12-second micro-games that actually clean hooks &amp; cut dead air
              </span>
            </div>
          </div>
          <button type="button" className="pp-icon-btn" onClick={onClose} aria-label="Close games">
            <X size={16} />
          </button>
        </div>

        {/* Game Switcher Tabs */}
        <div className="pp-minigame-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeGame === "whack"}
            className={`pp-seg-tab${activeGame === "whack" ? " is-active" : ""}`}
            onClick={() => {
              setWhackRunning(false);
              setRhythmRunning(false);
              setActiveGame("whack");
            }}
          >
            <Hammer size={12} />
            <span>Silence Whack</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeGame === "bubbles"}
            className={`pp-seg-tab${activeGame === "bubbles" ? " is-active" : ""}`}
            onClick={() => {
              setWhackRunning(false);
              setRhythmRunning(false);
              setActiveGame("bubbles");
            }}
          >
            <Sparkles size={12} />
            <span>Hook Popper</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeGame === "rhythm"}
            className={`pp-seg-tab${activeGame === "rhythm" ? " is-active" : ""}`}
            onClick={() => {
              setWhackRunning(false);
              setActiveGame("rhythm");
            }}
          >
            <Music2 size={12} />
            <span>Beat Cutter</span>
          </button>
        </div>

        {/* GAME 1: SILENCE WHACK-A-MOLE */}
        {activeGame === "whack" && (
          <div className="pp-minigame-stage">
            <div className="pp-minigame-hud">
              <span>⏱ {whackTimeLeft}s</span>
              <span>⚡ Trimmed: <strong>{secSaved}s</strong> dead air</span>
              <span>Score: <strong>{whackScore}</strong></span>
            </div>

            <p className="pp-setting-sub" style={{ textAlign: "center", margin: "4px 0 10px" }}>
              Tap the sleepy <strong>💤 Dead-Air</strong> pauses! Don&apos;t hit <strong>🎬 Keep Clip</strong>.
            </p>

            <div className="pp-whack-grid">
              {[0, 1, 2, 3, 4, 5].map((holeIdx) => {
                const isUp = whackRunning && activeHole === holeIdx;
                return (
                  <button
                    key={holeIdx}
                    type="button"
                    className={`pp-whack-hole${isUp ? ` is-up is-${holeKind}` : ""}`}
                    onClick={() => handleHoleTap(holeIdx)}
                  >
                    <span className="pp-whack-mole">
                      {isUp
                        ? holeKind === "silence"
                          ? "💤 DEAD AIR"
                          : "🎬 KEEP!"
                        : "●"}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="pp-minigame-footer">
              {!whackRunning && !whackDone && (
                <button type="button" className="pp-btn-primary" onClick={startWhackGame}>
                  <Zap size={14} />
                  <span>Start 12s Silence Smash</span>
                </button>
              )}
              {whackDone && (
                <div className="pp-minigame-win">
                  <CheckCircle2 size={16} />
                  <span>
                    Smashed <strong>{secSaved}s</strong> of dead air! Apply real silence trim to your
                    timeline:
                  </span>
                  <div className="pp-minigame-win-btns">
                    <button
                      type="button"
                      className="pp-btn-primary pp-btn-sm"
                      onClick={() => {
                        onTriggerSilenceTrim?.();
                        onOpenEditor?.();
                        onClose();
                      }}
                    >
                      <Scissors size={12} />
                      <span>Apply Auto-Trim in Editor</span>
                    </button>
                    <button type="button" className="pp-btn-ghost pp-btn-sm" onClick={startWhackGame}>
                      Play Again
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* GAME 2: FILLER-WORD BUBBLE POPPER */}
        {activeGame === "bubbles" && (
          <div className="pp-minigame-stage">
            <div className="pp-minigame-hud">
              <span>Hook Punch Score: <strong>{hookPowerScore}/100</strong></span>
              <span>Weak Fillers Left: <strong>{remainingBadBubbles}</strong></span>
            </div>

            <p className="pp-setting-sub" style={{ textAlign: "center", margin: "4px 0 10px" }}>
              Pop the <strong>red weak intro phrases</strong> to tighten your hook. Leave ★ gold hooks!
            </p>

            <div className="pp-bubble-arena">
              {bubbles.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className={`pp-game-bubble${b.isBad ? " is-bad" : " is-good"}`}
                  onClick={() => handleBubbleTap(b)}
                >
                  {b.label}
                </button>
              ))}
              {remainingBadBubbles === 0 && (
                <div className="pp-bubble-cleared">
                  <strong>100% Fluff-Free Hook!</strong>
                  <p>&ldquo;{buildCleanedDraft()}&rdquo;</p>
                </div>
              )}
            </div>

            <div className="pp-minigame-footer">
              <button
                type="button"
                className="pp-btn-primary pp-btn-sm"
                onClick={() => {
                  onApplyCleanedIdea?.(buildCleanedDraft());
                  onClose();
                }}
              >
                <CheckCircle2 size={13} />
                <span>Use Tightened Hook in Check Idea</span>
              </button>
            </div>
          </div>
        )}

        {/* GAME 3: BEAT-DROP RHYTHM CUTTER */}
        {activeGame === "rhythm" && (
          <div className="pp-minigame-stage">
            <div className="pp-minigame-hud">
              <span>Beat Cuts Dropped: <strong>{rhythmHits}</strong></span>
              <span><strong>{rhythmGrade}</strong></span>
            </div>

            <div className="pp-rhythm-lane">
              <div className="pp-rhythm-target-ring" style={{ left: "82%" }} aria-hidden="true" />
              <div
                className="pp-rhythm-note"
                style={{ transform: `translate3d(${beatPhase * 2.8}px, -50%, 0)` }}
                aria-hidden="true"
              >
                ♪
              </div>
            </div>

            <div className="pp-minigame-footer" style={{ gap: 8 }}>
              <button
                type="button"
                className="pp-btn-primary"
                onClick={handleRhythmSlice}
              >
                <Scissors size={14} />
                <span>{rhythmRunning ? "TAP ON BEAT RING! (SLICE)" : "Start Beat-Drop Cutter"}</span>
              </button>
              {rhythmRunning && (
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-sm"
                  onClick={() => setRhythmRunning(false)}
                >
                  Stop
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
