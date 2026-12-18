import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  Clapperboard,
  FlipHorizontal2,
  FolderPlus,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import { createProjectRecord } from "./projectsStore.js";
import { useLiquidGlass } from "./useLiquidGlass.js";

const HOOK_TEMPLATES = [
  {
    id: "contrarian",
    category: "Contrarian",
    runtime: "20–32s",
    title: "Stop doing [Common Habit]",
    formula: "Stop [doing common thing] if you want [specific outcome]. Here is what actually works:",
    why: "Challenges default advice in under 2.5 seconds and forces curiosity for the alternative.",
    example: "Stop calling a 7% FD safe if you're in the 30% tax bracket. Here's the real math:",
  },
  {
    id: "mistake",
    category: "Mistake",
    runtime: "25–40s",
    title: "3 Mistakes Ruining [Result]",
    formula: "Your [tool/effort] isn't the problem—these 3 [mistakes] are quietly ruining your [result].",
    why: "Removes blame from the viewer while creating an open loop of 3 concrete fixes.",
    example: "Your phone camera isn't bad—these 3 ceiling light mistakes are ruining your video.",
  },
  {
    id: "cost-reveal",
    category: "Numbers",
    runtime: "18–28s",
    title: "The Hidden Math Behind [Topic]",
    formula: "I broke down the real numbers behind [topic], and [surprising metric] makes no sense.",
    why: "Concrete rupee/dollar figures on screen in frame 1 drive high saves and shares.",
    example: "I broke down the real cost of owning a ₹15L car for 5 years, and fuel isn't the worst part.",
  },
  {
    id: "before-after",
    category: "Before / After",
    runtime: "15–25s",
    title: "30-Second Fix Transformation",
    formula: "Watch what happens to [subject] when we change just one thing in [timeframe].",
    why: "Visual contrast in the first 2 seconds hooks silent scrollers before audio even kicks in.",
    example: "Watch what happens to this muddy desk shot when we turn off one overhead light.",
  },
  {
    id: "sprint-log",
    category: "Story",
    runtime: "35–55s",
    title: "Timed Challenge / Build Log",
    formula: "I gave myself [short deadline] to [ambitious goal], and at [timestamp] everything broke.",
    why: "Stakes + immediate tension hook viewers through the middle dip to see if you recover.",
    example: "I gave myself 48 hours to ship an AI CLI from scratch, and my auth broke at hour 30.",
  },
  {
    id: "if-i-started",
    category: "Breakdown",
    runtime: "30–45s",
    title: "If I Started From Zero Today",
    formula: "If I had to restart [skill/channel/income] from zero today, I'd skip [X] and do these 3 steps.",
    why: "High-intent viewers save roadmap videos; clear 1-2-3 structure boosts completion rate.",
    example: "If I had to grow a faceless tech page from 0 views today, I'd skip daily trends and do this.",
  },
];

const PLATFORM_SPECS = [
  {
    platform: "Instagram Reels",
    ratio: "9:16 (1080×1920)",
    sweetSpot: "18–42s",
    fold: "125 chars before ...more",
    notes: "Keep text out of bottom 26% & right 14%; business accounts need commercial-cleared audio.",
  },
  {
    platform: "YouTube Shorts",
    ratio: "9:16 (1080×1920)",
    sweetSpot: "25–55s",
    fold: "55 chars mobile title",
    notes: "Loop end sentence back into line 1; strong title keyword matters more than hashtags.",
  },
  {
    platform: "Facebook Reels",
    ratio: "9:16 (1080×1920)",
    sweetSpot: "20–45s",
    fold: "110 chars above fold",
    notes: "80%+ watch muted initially—burn bold captions in the center safe zone.",
  },
];

function TeleprompterOverlay({ isOpen, script, onClose }) {
  const [playing, setPlaying] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [speed, setSpeed] = useState(1.0);
  const [fontSize, setFontSize] = useState(34);
  const [mirrored, setMirrored] = useState(false);
  const scrollerRef = useRef(null);
  const rafRef = useRef(0);
  const lastTsRef = useRef(0);

  useEffect(() => {
    if (!isOpen) return undefined;
    setPlaying(false);
    setCountdown(0);
    if (scrollerRef.current) scrollerRef.current.scrollTop = 0;

    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
      if (e.code === "Space") {
        e.preventDefault();
        setPlaying((prev) => !prev);
      }
      if (e.key === "r" || e.key === "R") {
        if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
        setPlaying(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (countdown <= 0) return undefined;
    const t = setTimeout(() => {
      if (countdown === 1) {
        setCountdown(0);
        setPlaying(true);
      } else {
        setCountdown((c) => c - 1);
      }
    }, 850);
    return () => clearTimeout(t);
  }, [countdown]);

  useEffect(() => {
    if (!isOpen || !playing) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastTsRef.current = 0;
      return undefined;
    }

    const step = (ts) => {
      const el = scrollerRef.current;
      if (!el) return;
      if (!lastTsRef.current) lastTsRef.current = ts;
      const dt = (ts - lastTsRef.current) / 1000;
      lastTsRef.current = ts;

      // Base 38px/sec scaled by speed multiplier
      el.scrollTop += 38 * speed * dt;

      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) {
        setPlaying(false);
        return;
      }
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isOpen, playing, speed]);

  if (!isOpen) return null;

  function startWithCountdown() {
    if (playing) {
      setPlaying(false);
      return;
    }
    setCountdown(3);
  }

  return (
    <div
      className="pp-prompter-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Live Teleprompter"
    >
      <div className="pp-prompter-shell">
        <header className="pp-prompter-bar">
          <div className="pp-prompter-controls">
            <button
              type="button"
              className="pp-btn-primary pp-btn-sm"
              onClick={startWithCountdown}
            >
              {playing ? <Pause size={13} /> : <Play size={13} />}
              <span>
                {playing
                  ? "Pause (Space)"
                  : countdown > 0
                    ? `Starting in ${countdown}...`
                    : "Start (3s cue)"}
              </span>
            </button>

            <button
              type="button"
              className="pp-btn-ghost pp-btn-sm"
              onClick={() => {
                setPlaying(false);
                setCountdown(0);
                if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
              }}
            >
              <RotateCcw size={13} />
              <span>Reset</span>
            </button>

            <label className="pp-prompter-slider">
              <span>Speed {speed.toFixed(1)}×</span>
              <input
                type="range"
                min="0.5"
                max="2.5"
                step="0.1"
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
              />
            </label>

            <label className="pp-prompter-slider">
              <span>Size {fontSize}px</span>
              <input
                type="range"
                min="22"
                max="54"
                step="2"
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
              />
            </label>

            <button
              type="button"
              className={`pp-btn-ghost pp-btn-sm${mirrored ? " is-active" : ""}`}
              onClick={() => setMirrored((m) => !m)}
              title="Mirror text horizontally for teleprompter glass"
            >
              <FlipHorizontal2 size={13} />
              <span>Mirror</span>
            </button>
          </div>

          <button
            type="button"
            className="pp-icon-btn"
            onClick={onClose}
            aria-label="Close teleprompter"
          >
            <X size={16} />
          </button>
        </header>

        <div className="pp-prompter-stage">
          <div className="pp-prompter-guide" aria-hidden="true" />
          {countdown > 0 && (
            <div className="pp-prompter-countdown" aria-live="assertive">
              {countdown}
            </div>
          )}
          <div
            ref={scrollerRef}
            className={`pp-prompter-scroll${mirrored ? " is-mirrored" : ""}`}
            style={{ fontSize: `${fontSize}px` }}
          >
            <div className="pp-prompter-pad" />
            {script.split(/\n+/).map((line, i) => (
              <p key={i} className={i === 0 ? "is-hook-line" : ""}>
                {line}
              </p>
            ))}
            <div className="pp-prompter-pad" />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Creator Studio Toolkit: Hook Vault, Script Pacer & Live Teleprompter, and Format Specs.
 */
export default function StudioView({
  projects,
  initialScriptProject,
  onUseTemplateInAnalyzer,
  onCreateProject,
  onUpdateProject,
}) {
  const [tab, setTab] = useState(initialScriptProject ? "prompter" : "hooks");
  const [category, setCategory] = useState("All");
  const [selectedProjId, setSelectedProjId] = useState(initialScriptProject?.id || "");
  const [scriptDraft, setScriptDraft] = useState(
    initialScriptProject?.scriptText ||
      "Stop scrolling if your Reels drop off in the first 3 seconds.\n\nMost creators waste line 1 on greetings instead of tension.\n\nOpen directly with the mistake, show proof on screen by second 2, and end with one clear save prompt."
  );
  const [wpm, setWpm] = useState(150);
  const [prompterOpen, setPrompterOpen] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");

  const { ref: scriptGlassRef, glassProps: scriptGlassProps } = useLiquidGlass(0.18);

  useEffect(() => {
    if (initialScriptProject) {
      setTab("prompter");
      setSelectedProjId(initialScriptProject.id);
      if (initialScriptProject.scriptText) {
        setScriptDraft(initialScriptProject.scriptText);
      }
    }
  }, [initialScriptProject]);

  const categories = ["All", ...new Set(HOOK_TEMPLATES.map((t) => t.category))];
  const visibleTemplates =
    category === "All"
      ? HOOK_TEMPLATES
      : HOOK_TEMPLATES.filter((t) => t.category === category);

  const scriptMetrics = useMemo(() => {
    const trimmed = scriptDraft.trim();
    if (!trimmed) {
      return { words: 0, seconds: 0, firstLineWords: 0, firstLineSec: 0 };
    }
    const words = trimmed.split(/\s+/).filter(Boolean).length;
    const firstLine = trimmed.split(/\r?\n/)[0].trim();
    const firstLineWords = firstLine ? firstLine.split(/\s+/).filter(Boolean).length : 0;
    const wps = wpm / 60;
    return {
      words,
      seconds: Math.round(words / wps),
      firstLineWords,
      firstLineSec: Number((firstLineWords / wps).toFixed(1)),
    };
  }, [scriptDraft, wpm]);

  function handleLoadProjectScript(projId) {
    setSelectedProjId(projId);
    setSavedNotice("");
    const proj = projects.find((p) => p.id === projId);
    if (proj) {
      setScriptDraft(proj.scriptText || proj.ideaText || "");
    }
  }

  function handleSaveScript() {
    const target = projects.find((p) => p.id === selectedProjId);
    if (target) {
      onUpdateProject({
        ...target,
        scriptText: scriptDraft,
        updatedAt: new Date().toISOString(),
      });
      setSavedNotice(`Saved script to "${target.title}"`);
    } else {
      const created = createProjectRecord({
        title: scriptDraft.trim().split(/\r?\n/)[0].slice(0, 52) || "Scripted Video",
        status: "scripting",
        ideaText: scriptDraft.trim().split(/\r?\n/)[0] || "",
        scriptText: scriptDraft,
      });
      onCreateProject(created);
      setSelectedProjId(created.id);
      setSavedNotice("Created new project with this script");
    }
  }

  return (
    <section className="pp-window" aria-label="Creator Script Studio">
      <div className="pp-window-header">
        <div>
          <span className="pp-section-eyebrow">Creator Studio</span>
          <h1 className="pp-window-title">Hooks, Script Pacer &amp; Teleprompter</h1>
          <p className="pp-window-subtitle">
            Pick battle-tested hook formulas, pace your spoken script to the second, and record
            cleanly with the built-in teleprompter.
          </p>
        </div>

        <div className="pp-segmented-tabs" role="tablist" aria-label="Studio tools">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "hooks"}
            className={`pp-seg-tab${tab === "hooks" ? " is-active" : ""}`}
            onClick={() => setTab("hooks")}
          >
            <BookOpen size={13} aria-hidden="true" />
            <span>Hook Vault</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "prompter"}
            className={`pp-seg-tab${tab === "prompter" ? " is-active" : ""}`}
            onClick={() => setTab("prompter")}
          >
            <Clapperboard size={13} aria-hidden="true" />
            <span>Script &amp; Prompter</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "specs"}
            className={`pp-seg-tab${tab === "specs" ? " is-active" : ""}`}
            onClick={() => setTab("specs")}
          >
            <ShieldCheck size={13} aria-hidden="true" />
            <span>Platform Specs</span>
          </button>
        </div>
      </div>

      {tab === "hooks" && (
        <>
          <div className="pp-pipeline-strip">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`pp-stage-pill${category === cat ? " is-active" : ""}`}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="pp-templates-grid">
            {visibleTemplates.map((tpl) => (
              <article key={tpl.id} className="pp-template-card pp-glass">
                <div className="pp-template-top">
                  <span className="pp-project-niche">{tpl.category}</span>
                  <span className="pp-optional-badge">Target {tpl.runtime}</span>
                </div>
                <h2 className="pp-template-title">{tpl.title}</h2>
                <p className="pp-template-formula">&ldquo;{tpl.formula}&rdquo;</p>
                <p className="pp-template-why">{tpl.why}</p>
                <div className="pp-template-example">
                  <span className="pp-fold-label">Example:</span> {tpl.example}
                </div>
                <div className="pp-template-actions">
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-sm"
                    onClick={() => onUseTemplateInAnalyzer(tpl.example)}
                  >
                    <Wand2 size={12} aria-hidden="true" />
                    <span>Test in Analyzer</span>
                  </button>
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-sm"
                    onClick={() => {
                      onCreateProject(
                        createProjectRecord({
                          title: tpl.title,
                          status: "scripting",
                          ideaText: tpl.formula,
                          scriptText: `${tpl.formula}\n\n[Point 1]\n\n[Point 2]\n\n[Clear save/follow CTA]`,
                        })
                      );
                      setSavedNotice(`Saved "${tpl.title}" to Projects`);
                    }}
                  >
                    <FolderPlus size={12} aria-hidden="true" />
                    <span>Save Project</span>
                  </button>
                </div>
              </article>
            ))}
          </div>

          {savedNotice && (
            <div className="pp-pricing-notice" role="status">
              {savedNotice}
            </div>
          )}
        </>
      )}

      {tab === "prompter" && (
        <div ref={scriptGlassRef} {...scriptGlassProps} className="pp-script-studio pp-glass">
          <div className="pp-script-toolbar">
            <div className="pp-script-project-pick">
              <label htmlFor="pp-studio-proj-select" className="pp-label">
                Sync with project
              </label>
              <select
                id="pp-studio-proj-select"
                className="pp-input"
                value={selectedProjId}
                onChange={(e) => handleLoadProjectScript(e.target.value)}
              >
                <option value="">Scratchpad (create new on save)</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="pp-script-pace-pick">
              <span className="pp-label">Speaking pace</span>
              <div className="pp-pill-group">
                {[
                  { label: "130 WPM", val: 130 },
                  { label: "150 WPM", val: 150 },
                  { label: "170 WPM", val: 170 },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    className={`pp-view-pill${wpm === opt.val ? " is-active" : ""}`}
                    onClick={() => setWpm(opt.val)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pp-script-metrics-bar">
            <div className="pp-metric-chip">
              <strong>{scriptMetrics.words}</strong> words
            </div>
            <div className="pp-metric-chip">
              Est. runtime: <strong>~{scriptMetrics.seconds}s</strong>
            </div>
            <div
              className={`pp-metric-chip${
                scriptMetrics.firstLineSec > 3.2 ? " is-warn" : " is-ok"
              }`}
            >
              Opening line: <strong>{scriptMetrics.firstLineWords} words</strong> (~
              {scriptMetrics.firstLineSec}s)
            </div>
          </div>

          <textarea
            className="pp-textarea pp-script-textarea"
            rows={10}
            value={scriptDraft}
            onChange={(e) => {
              setScriptDraft(e.target.value);
              setSavedNotice("");
            }}
            placeholder="Write your spoken script here—separate beats with blank lines for smooth teleprompter pacing..."
          />

          <div className="pp-script-footer">
            <div className="pp-script-footer-left">
              <button
                type="button"
                className="pp-btn-ghost"
                onClick={handleSaveScript}
                disabled={!scriptDraft.trim()}
              >
                <Check size={14} aria-hidden="true" />
                <span>{selectedProjId ? "Save to Project" : "Save as New Project"}</span>
              </button>
              <button
                type="button"
                className="pp-btn-ghost"
                onClick={() => onUseTemplateInAnalyzer(scriptDraft)}
                disabled={!scriptDraft.trim()}
              >
                <Sparkles size={14} aria-hidden="true" />
                <span>Analyze Script</span>
              </button>
              {savedNotice && <span className="pp-saved-inline">{savedNotice}</span>}
            </div>

            <button
              type="button"
              className="pp-btn-primary"
              onClick={() => setPrompterOpen(true)}
              disabled={!scriptDraft.trim()}
            >
              <Clapperboard size={15} aria-hidden="true" />
              <span>Launch Teleprompter</span>
            </button>
          </div>
        </div>
      )}

      {tab === "specs" && (
        <div className="pp-specs-grid">
          {PLATFORM_SPECS.map((sp) => (
            <article key={sp.platform} className="pp-card pp-glass">
              <h2 className="pp-card-title">{sp.platform}</h2>
              <dl className="pp-spec-list">
                <div>
                  <dt>Master Canvas</dt>
                  <dd>{sp.ratio}</dd>
                </div>
                <div>
                  <dt>Retention Sweet Spot</dt>
                  <dd>{sp.sweetSpot}</dd>
                </div>
                <div>
                  <dt>Text Fold Limit</dt>
                  <dd>{sp.fold}</dd>
                </div>
              </dl>
              <p className="pp-body-text">{sp.notes}</p>
            </article>
          ))}
        </div>
      )}

      <TeleprompterOverlay
        isOpen={prompterOpen}
        script={scriptDraft}
        onClose={() => setPrompterOpen(false)}
      />
    </section>
  );
}
