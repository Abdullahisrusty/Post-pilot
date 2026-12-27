import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Clapperboard,
  Copy,
  Flame,
  FlipHorizontal2,
  FolderPlus,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wand2,
  X,
} from "lucide-react";
import { createProjectRecord } from "./projectsStore.js";
import { useLiquidGlass } from "./useLiquidGlass.js";

const VIRAL_FORMAT_TEMPLATES = [
  {
    id: "contrarian",
    category: "Gets Lots of Comments",
    formatStyle: "Contrarian Myth Bust",
    driver: "Sparks debate in comments",
    runtime: "20–32s",
    title: "Stop Doing [Common Habit]",
    formula:
      "Stop [doing common thing] if you want [specific outcome]. Here is what actually works:",
    why: "Challenges popular advice in under 3 seconds. People comment to agree or argue, which pushes the video to more feeds.",
    example:
      "Stop calling a 7% FD safe if you're in the 30% tax bracket. Here's the real math:",
  },
  {
    id: "cost-reveal",
    category: "Gets Saved & Shared",
    formatStyle: "Hidden Math Breakdown",
    driver: "People save & send to friends",
    runtime: "20–35s",
    title: "The Hidden Math Behind [Topic]",
    formula:
      "I broke down the real numbers behind [topic], and [surprising metric] makes no sense.",
    why: "Showing real money or time numbers in the first frame makes viewers bookmark it and send it to friends.",
    example:
      "I broke down the real cost of owning a ₹15L car for 5 years, and fuel isn't the worst part.",
  },
  {
    id: "mistake",
    category: "Gets Saved & Shared",
    formatStyle: "3-Mistake Fix",
    driver: "Viewers watch till the end",
    runtime: "25–40s",
    title: "3 Mistakes Ruining [Result]",
    formula:
      "Your [tool/effort] isn't the problem—these 3 [mistakes] are quietly ruining your [result].",
    why: "People stay till mistake #3 to make sure they aren't making the same mistake.",
    example:
      "Your phone camera isn't bad—these 3 ceiling light mistakes are ruining your video.",
  },
  {
    id: "before-after",
    category: "Instant Visual Hook",
    formatStyle: "Before & After Reveal",
    driver: "Stops scrolling right away",
    runtime: "15–25s",
    title: "1-Change Visual Transformation",
    formula:
      "Watch what happens to [subject] when we change just one thing in [timeframe].",
    why: "A clear before-and-after change grabs attention in the first second, even when someone watches on mute.",
    example:
      "Watch what happens to this muddy desk shot when we turn off one overhead light.",
  },
  {
    id: "sprint-log",
    category: "Story & Challenge",
    formatStyle: "Timed Challenge / Story",
    driver: "Keeps people watching to the end",
    runtime: "35–55s",
    title: "Timed Challenge / Build Log",
    formula:
      "I gave myself [short deadline] to [ambitious goal], and at [timestamp] everything broke.",
    why: "A tight deadline plus an early problem makes viewers wait to see if you actually pull it off.",
    example:
      "I gave myself 48 hours to build an AI tool from scratch, and my login broke at hour 30.",
  },
  {
    id: "quiet-truth",
    category: "Relatable Shares",
    formatStyle: "Unpopular Truth / POV",
    driver: "People send this in DMs",
    runtime: "18–30s",
    title: "The Quiet Truth Nobody Tells You",
    formula:
      "Nobody talks about this part of [relatable situation], until it hits you at [moment].",
    why: "Very relatable moments get sent directly to friends ('this is literally us'), which strongly boosts Reels reach.",
    example:
      "Nobody tells you that building consistency feels boring for 90 days before one video pops.",
  },
];

const WRITER_FORMAT_STYLES = [
  "Contrarian Myth Bust",
  "Hidden Math Breakdown",
  "3-Mistake Fix",
  "Before & After Reveal",
  "Timed Challenge / Story",
  "Unpopular Truth / POV",
];

const TREND_STARTERS = [
  {
    label: "AI workflow shortcut",
    topic: "How one simple AI workflow saves 5 hours a week without sounding robotic",
    style: "Before & After Reveal",
  },
  {
    label: "Money trap myth",
    topic: "Why buying things on no-cost EMI quietly drains monthly savings",
    style: "Hidden Math Breakdown",
  },
  {
    label: "3-second filming fix",
    topic: "3 quick phone camera settings that immediately make indoor videos look sharp",
    style: "3-Mistake Fix",
  },
  {
    label: "7-day habit test",
    topic: "I tried waking up at 5:30 AM for 7 days to see if productivity actually doubles",
    style: "Timed Challenge / Story",
  },
];

const PLATFORM_SPECS = [
  {
    platform: "Instagram Reels",
    ratio: "9:16 (1080×1920)",
    sweetSpot: "18–42s",
    fold: "125 chars before ...more",
    notes:
      "Keep text out of bottom 26% & right 14%; business accounts need commercial-cleared audio.",
  },
  {
    platform: "YouTube Shorts",
    ratio: "9:16 (1080×1920)",
    sweetSpot: "25–55s",
    fold: "55 chars mobile title",
    notes:
      "Loop end sentence back into line 1; strong title keyword matters more than hashtags.",
  },
  {
    platform: "Facebook Reels",
    ratio: "9:16 (1080×1920)",
    sweetSpot: "20–45s",
    fold: "110 chars above fold",
    notes:
      "80%+ watch muted initially—burn bold captions in the center safe zone.",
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
                    : "Start (3s countdown)"}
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
              title="Flip text horizontally if you use a glass teleprompter mirror rig"
            >
              <FlipHorizontal2 size={13} />
              <span>Flip Text</span>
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
 * Scripts, Viral Trends & Teleprompter window:
 * 1. Viral Formats & Hooks (high-retention structures that drive saves/shares/rewatches)
 * 2. AI Trend Script Writer (/api/script-writer)
 * 3. Script Timer & Live Teleprompter
 * 4. Size & Time Rules
 */
export default function StudioView({
  projects,
  defaultNiche = "",
  initialScriptProject,
  onUseTemplateInAnalyzer,
  onCreateProject,
  onUpdateProject,
}) {
  const [tab, setTab] = useState(initialScriptProject ? "prompter" : "hooks");
  const [category, setCategory] = useState("All");

  // AI Script Writer state
  const [writerTopic, setWriterTopic] = useState("");
  const [writerFormat, setWriterFormat] = useState(WRITER_FORMAT_STYLES[0]);
  const [writerPlatform, setWriterPlatform] = useState("Instagram Reels");
  const [writerSeconds, setWriterSeconds] = useState(30);
  const [writerTone, setWriterTone] = useState("Blunt & Direct");
  const [writerNiche, setWriterNiche] = useState(defaultNiche);
  const [writerLoading, setWriterLoading] = useState(false);
  const [writerError, setWriterError] = useState("");
  const [generated, setGenerated] = useState(null);
  const [selectedHookIdx, setSelectedHookIdx] = useState(0);
  const [copiedScript, setCopiedScript] = useState(false);

  // Teleprompter & Script Pacer state
  const [selectedProjId, setSelectedProjId] = useState(initialScriptProject?.id || "");
  const [scriptDraft, setScriptDraft] = useState(
    initialScriptProject?.scriptText ||
      "Stop scrolling if your Reels drop off in the first 3 seconds.\n\nMost creators waste line 1 on greetings instead of tension.\n\nOpen directly with the mistake, show proof on screen by second 2, and end with one clear save prompt."
  );
  const [wpm, setWpm] = useState(150);
  const [prompterOpen, setPrompterOpen] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");

  const { ref: scriptGlassRef, glassProps: scriptGlassProps } = useLiquidGlass(0.18);
  const { ref: writerGlassRef, glassProps: writerGlassProps } = useLiquidGlass(0.18);

  useEffect(() => {
    if (initialScriptProject) {
      setTab("prompter");
      setSelectedProjId(initialScriptProject.id);
      if (initialScriptProject.scriptText) {
        setScriptDraft(initialScriptProject.scriptText);
      }
    }
  }, [initialScriptProject]);

  const categories = ["All", ...new Set(VIRAL_FORMAT_TEMPLATES.map((t) => t.category))];
  const visibleTemplates =
    category === "All"
      ? VIRAL_FORMAT_TEMPLATES
      : VIRAL_FORMAT_TEMPLATES.filter((t) => t.category === category);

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

  async function handleGenerateScript(e) {
    e.preventDefault();
    setWriterError("");
    setSavedNotice("");
    if (!writerTopic.trim()) {
      setWriterError("Enter a topic, trend, or idea you want to write a script for.");
      return;
    }

    setWriterLoading(true);
    try {
      const res = await fetch("/api/script-writer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: writerTopic.trim(),
          formatStyle: writerFormat,
          platform: writerPlatform,
          targetSeconds: writerSeconds,
          tone: writerTone,
          niche: writerNiche.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to write script right now.");
      }
      setGenerated(data);
      setSelectedHookIdx(0);
    } catch (err) {
      setWriterError(err.message || "Script generation failed.");
    } finally {
      setWriterLoading(false);
    }
  }

  function handleSwapHook(hookText, idx) {
    setSelectedHookIdx(idx);
    if (!generated?.script) return;
    const lines = generated.script.split(/\n+/);
    if (lines.length > 0) {
      lines[0] = hookText;
      setGenerated({ ...generated, script: lines.join("\n\n") });
    }
  }

  async function handleCopyGenerated() {
    if (!generated?.script || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(generated.script);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 1600);
    } catch {
      // Ignore clipboard failures.
    }
  }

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
      setSavedNotice("Created new video project with this script");
    }
  }

  return (
    <section className="pp-window" aria-label="Viral Hooks, AI Script Writer and Teleprompter">
      <div className="pp-window-header">
        <div>
          <span className="pp-section-eyebrow">High-View Formats &amp; Writing</span>
          <h1 className="pp-window-title">Viral Hooks, Script Writer &amp; Teleprompter</h1>
          <p className="pp-window-subtitle">
            Browse proven high-view video formats, generate a ready-to-shoot script around any
            trend or topic, and film smoothly with the built-in Teleprompter.
          </p>
        </div>

        <div className="pp-segmented-tabs" role="tablist" aria-label="Scripts tools">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "hooks"}
            className={`pp-seg-tab${tab === "hooks" ? " is-active" : ""}`}
            onClick={() => setTab("hooks")}
          >
            <Flame size={13} aria-hidden="true" />
            <span>Viral Formats</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "writer"}
            className={`pp-seg-tab${tab === "writer" ? " is-active" : ""}`}
            onClick={() => setTab("writer")}
          >
            <TrendingUp size={13} aria-hidden="true" />
            <span>AI Script Writer</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "prompter"}
            className={`pp-seg-tab${tab === "prompter" ? " is-active" : ""}`}
            onClick={() => setTab("prompter")}
          >
            <Clapperboard size={13} aria-hidden="true" />
            <span>Teleprompter</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "specs"}
            className={`pp-seg-tab${tab === "specs" ? " is-active" : ""}`}
            onClick={() => setTab("specs")}
          >
            <ShieldCheck size={13} aria-hidden="true" />
            <span>Size &amp; Time Rules</span>
          </button>
        </div>
      </div>

      {/* TAB 1: Viral Formats & Hooks */}
      {tab === "hooks" && (
        <>
          <p className="pp-tab-explainer">
            These 6 video styles consistently get high views, saves, and shares. Pick any card and
            click <strong>Write Script</strong> to turn it into a full script for your topic.
          </p>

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
                  <span className="pp-driver-pill">{tpl.driver}</span>
                </div>
                <h2 className="pp-template-title">{tpl.title}</h2>
                <p className="pp-template-formula">&ldquo;{tpl.formula}&rdquo;</p>
                <p className="pp-template-why">{tpl.why}</p>
                <div className="pp-template-example">
                  <span className="pp-fold-label">Example ({tpl.runtime}):</span> {tpl.example}
                </div>
                <div className="pp-template-actions">
                  <button
                    type="button"
                    className="pp-btn-primary pp-btn-sm"
                    onClick={() => {
                      setWriterFormat(tpl.formatStyle);
                      setWriterTopic(tpl.example);
                      setTab("writer");
                    }}
                  >
                    <Sparkles size={12} aria-hidden="true" />
                    <span>Write Script</span>
                  </button>
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-sm"
                    onClick={() => onUseTemplateInAnalyzer(tpl.example)}
                  >
                    <Wand2 size={12} aria-hidden="true" />
                    <span>Check Idea</span>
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
                          scriptText: `${tpl.formula}\n\n[Beat 1]\n\n[Beat 2]\n\n[Clear save or share CTA]`,
                        })
                      );
                      setSavedNotice(`Saved "${tpl.title}" to Your Videos`);
                    }}
                  >
                    <FolderPlus size={12} aria-hidden="true" />
                    <span>Save</span>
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

      {/* TAB 2: AI Viral Script Writer */}
      {tab === "writer" && (
        <div className="pp-writer-stack">
          <form
            ref={writerGlassRef}
            {...writerGlassProps}
            className="pp-script-studio pp-glass"
            onSubmit={handleGenerateScript}
          >
            <div className="pp-field">
              <div className="pp-field-header">
                <label htmlFor="pp-writer-topic" className="pp-label">
                  What trend, topic, or video idea do you want to script?
                </label>
                <span className="pp-optional-badge">Writes hook, full script &amp; camera cues</span>
              </div>
              <textarea
                id="pp-writer-topic"
                className="pp-textarea pp-textarea-compact"
                rows={3}
                value={writerTopic}
                onChange={(e) => setWriterTopic(e.target.value)}
                disabled={writerLoading}
                placeholder="Example: Why most people waste money on coffee subscriptions, or how I edit Reels twice as fast..."
              />
              <div className="pp-example-chips">
                <span className="pp-example-label">Try a viral trend prompt:</span>
                {TREND_STARTERS.map((tr) => (
                  <button
                    key={tr.label}
                    type="button"
                    className="pp-mini-link-btn"
                    onClick={() => {
                      setWriterTopic(tr.topic);
                      setWriterFormat(tr.style);
                    }}
                  >
                    {tr.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pp-field">
              <span className="pp-label">
                Pick a video style{" "}
                <span className="pp-optional-badge">how the story is structured</span>
              </span>
              <div className="pp-pill-group">
                {WRITER_FORMAT_STYLES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`pp-view-pill${writerFormat === st ? " is-active" : ""}`}
                    onClick={() => setWriterFormat(st)}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="pp-writer-options-grid">
              <div className="pp-field">
                <span className="pp-label">Platform</span>
                <div className="pp-pill-group">
                  {["Instagram Reels", "YouTube Shorts", "Facebook Reels"].map((pl) => (
                    <button
                      key={pl}
                      type="button"
                      className={`pp-view-pill${writerPlatform === pl ? " is-active" : ""}`}
                      onClick={() => setWriterPlatform(pl)}
                    >
                      {pl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pp-field">
                <span className="pp-label">Video length</span>
                <div className="pp-pill-group">
                  {[
                    { label: "20s Punchy", sec: 20 },
                    { label: "30s Sweet Spot", sec: 30 },
                    { label: "45s Story", sec: 45 },
                  ].map((len) => (
                    <button
                      key={len.sec}
                      type="button"
                      className={`pp-view-pill${writerSeconds === len.sec ? " is-active" : ""}`}
                      onClick={() => setWriterSeconds(len.sec)}
                    >
                      {len.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pp-field">
                <label htmlFor="pp-writer-tone" className="pp-label">
                  Speaking style
                </label>
                <select
                  id="pp-writer-tone"
                  className="pp-input"
                  value={writerTone}
                  onChange={(e) => setWriterTone(e.target.value)}
                >
                  <option value="Blunt & Direct">Blunt &amp; Direct</option>
                  <option value="Storytelling">Storytelling</option>
                  <option value="Funny / Relatable">Funny / Relatable</option>
                  <option value="Calm & Expert">Calm &amp; Expert</option>
                </select>
              </div>

              <div className="pp-field">
                <label htmlFor="pp-writer-niche" className="pp-label">
                  Your topic / niche <span className="pp-optional-badge">optional</span>
                </label>
                <input
                  id="pp-writer-niche"
                  type="text"
                  className="pp-input"
                  value={writerNiche}
                  onChange={(e) => setWriterNiche(e.target.value)}
                  placeholder="Finance, tech, cooking, fitness..."
                />
              </div>
            </div>

            <div className="pp-script-footer">
              <span className="pp-setting-sub">
                Writes 3 opening hooks under 3 seconds + full beat-by-beat teleprompter script.
              </span>
              <button type="submit" className="pp-btn-primary" disabled={writerLoading}>
                {writerLoading ? (
                  <>
                    <Loader2 size={14} className="pp-spin" aria-hidden="true" />
                    <span>Writing Script...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={14} aria-hidden="true" />
                    <span>Write Viral Script</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {writerError && (
            <div className="pp-error" role="alert">
              <AlertTriangle size={16} className="pp-error-icon" aria-hidden="true" />
              <span>{writerError}</span>
            </div>
          )}

          {generated && (
            <article className="pp-card pp-glass pp-generated-script-card">
              <div className="pp-results-bar">
                <div>
                  <span className="pp-section-eyebrow">Generated Script</span>
                  <h2 className="pp-card-title">{generated.title}</h2>
                </div>
                <div className="pp-results-actions">
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-sm"
                    onClick={handleCopyGenerated}
                  >
                    {copiedScript ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedScript ? "Copied" : "Copy Script"}</span>
                  </button>
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-sm"
                    onClick={() => onUseTemplateInAnalyzer(generated.script)}
                  >
                    <Wand2 size={12} />
                    <span>Check Idea</span>
                  </button>
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-sm"
                    onClick={() => {
                      onCreateProject(
                        createProjectRecord({
                          title: generated.title,
                          status: "scripting",
                          niche: writerNiche.trim(),
                          ideaText: generated.hookOptions?.[selectedHookIdx] || generated.title,
                          caption: generated.caption,
                          scriptText: generated.script,
                          notes: (generated.visualCues || []).join("\n"),
                        })
                      );
                      setSavedNotice(`Saved "${generated.title}" to Your Videos`);
                    }}
                  >
                    <FolderPlus size={12} />
                    <span>Save to Your Videos</span>
                  </button>
                  <button
                    type="button"
                    className="pp-btn-primary pp-btn-sm"
                    onClick={() => {
                      setScriptDraft(generated.script);
                      setTab("prompter");
                    }}
                  >
                    <Clapperboard size={12} />
                    <span>Open in Teleprompter</span>
                  </button>
                </div>
              </div>

              {generated.hookOptions?.length > 0 && (
                <div className="pp-hook-swap-box">
                  <span className="pp-label">
                    Pick your opening 3-second hook (click to swap into line 1):
                  </span>
                  <div className="pp-hook-swap-list">
                    {generated.hookOptions.map((hk, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className={`pp-hook-option-btn${
                          selectedHookIdx === idx ? " is-active" : ""
                        }`}
                        onClick={() => handleSwapHook(hk, idx)}
                      >
                        <span className="pp-step-num">{idx + 1}</span>
                        <span>&ldquo;{hk}&rdquo;</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="pp-generated-body-grid">
                <div className="pp-generated-script-box">
                  <span className="pp-label">Spoken Script</span>
                  <textarea
                    className="pp-textarea pp-script-textarea"
                    rows={8}
                    value={generated.script}
                    onChange={(e) =>
                      setGenerated({ ...generated, script: e.target.value })
                    }
                  />
                </div>

                <div className="pp-generated-side">
                  {generated.visualCues?.length > 0 && (
                    <div className="pp-cue-box">
                      <span className="pp-label">On-screen text &amp; camera cues</span>
                      <ul className="pp-cue-list">
                        {generated.visualCues.map((cue, i) => (
                          <li key={i}>{cue}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {generated.caption && (
                    <div className="pp-template-example">
                      <span className="pp-fold-label">Caption / Title:</span> {generated.caption}
                    </div>
                  )}

                  {generated.whyItGetsViews && (
                    <div className="pp-verdict-mini">
                      <span className="pp-fold-label">Why this gets views:</span>{" "}
                      {generated.whyItGetsViews}
                    </div>
                  )}
                </div>
              </div>

              {savedNotice && (
                <div className="pp-pricing-notice" role="status">
                  {savedNotice}
                </div>
              )}
            </article>
          )}
        </div>
      )}

      {/* TAB 3: Script Timer & Live Teleprompter */}
      {tab === "prompter" && (
        <div ref={scriptGlassRef} {...scriptGlassProps} className="pp-script-studio pp-glass">
          <p className="pp-tab-explainer">
            Paste your script below to check how many seconds it takes to speak out loud, then
            click <strong>Start Teleprompter</strong> to scroll it smoothly on screen while you
            record your video.
          </p>

          <div className="pp-script-toolbar">
            <div className="pp-script-project-pick">
              <label htmlFor="pp-studio-proj-select" className="pp-label">
                Load a saved video script (optional)
              </label>
              <select
                id="pp-studio-proj-select"
                className="pp-input"
                value={selectedProjId}
                onChange={(e) => handleLoadProjectScript(e.target.value)}
              >
                <option value="">Write fresh (creates a new video when saved)</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="pp-script-pace-pick">
              <span className="pp-label">
                How fast do you speak?{" "}
                <span className="pp-optional-badge">sets video time estimate</span>
              </span>
              <div className="pp-pill-group">
                {[
                  {
                    label: "Slow (calm)",
                    val: 130,
                    hint: "About 130 words per minute — relaxed explainer pace",
                  },
                  {
                    label: "Normal (everyday)",
                    val: 150,
                    hint: "About 150 words per minute — natural conversation speed",
                  },
                  {
                    label: "Fast (energetic)",
                    val: 170,
                    hint: "About 170 words per minute — punchy high-energy Shorts pace",
                  },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    title={opt.hint}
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
              <strong>{scriptMetrics.words}</strong> words total
            </div>
            <div className="pp-metric-chip">
              Talking time: <strong>~{scriptMetrics.seconds} seconds</strong>
            </div>
            <div
              className={`pp-metric-chip${
                scriptMetrics.firstLineSec > 3.2 ? " is-warn" : " is-ok"
              }`}
            >
              Opening sentence: <strong>{scriptMetrics.firstLineWords} words</strong> (~
              {scriptMetrics.firstLineSec}s — aim for under 3s)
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
            placeholder="Write or paste your spoken script here—leave blank lines between sentences for easy reading..."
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
                <span>{selectedProjId ? "Save to Video" : "Save to Your Videos"}</span>
              </button>
              <button
                type="button"
                className="pp-btn-ghost"
                onClick={() => onUseTemplateInAnalyzer(scriptDraft)}
                disabled={!scriptDraft.trim()}
              >
                <Sparkles size={14} aria-hidden="true" />
                <span>Check Idea</span>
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
              <span>Start Teleprompter</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 4: Size & Time Rules */}
      {tab === "specs" && (
        <div className="pp-specs-grid">
          {PLATFORM_SPECS.map((sp) => (
            <article key={sp.platform} className="pp-card pp-glass">
              <h2 className="pp-card-title">{sp.platform}</h2>
              <dl className="pp-spec-list">
                <div>
                  <dt>Video Shape</dt>
                  <dd>{sp.ratio}</dd>
                </div>
                <div>
                  <dt>Best Length</dt>
                  <dd>{sp.sweetSpot}</dd>
                </div>
                <div>
                  <dt>Caption Cutoff</dt>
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
