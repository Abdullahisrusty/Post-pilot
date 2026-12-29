import { useEffect, useMemo, useRef, useState } from "react";
import { MotionConfig, motion } from "motion/react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Copy,
  FlipHorizontal2,
  FolderPlus,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import ScriptDirectorDeck from "./ScriptDirectorDeck.jsx";
import PopWindowButton from "./PopWindowButton.jsx";
import { createProjectRecord } from "./projectsStore.js";
import { useLiquidGlass } from "./useLiquidGlass.js";

const SCRIPT_DIRECTOR_STORAGE_KEY = "postpilot_script_director_v1";

const TREND_STARTERS = [
  {
    label: "AI workflow shortcut",
    topic: "How one simple AI workflow saves 5 hours a week without sounding robotic",
  },
  {
    label: "Money trap myth",
    topic: "Why buying gadgets on no-cost EMI quietly drains your monthly savings",
  },
  {
    label: "Camera lighting fix",
    topic: "3 phone camera lighting fixes that make indoor desk videos look sharp immediately",
  },
  {
    label: "7-day build sprint",
    topic: "I tried building and launching a micro-tool in 48 hours and everything broke at hour 30",
  },
];

function loadSavedDirectorState() {
  try {
    const raw = localStorage.getItem(SCRIPT_DIRECTOR_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function TeleprompterOverlay({ isOpen, script, targetWpm = 150, onClose }) {
  const [playing, setPlaying] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [speed, setSpeed] = useState(() => Number(Math.max(0.6, Math.min(2.2, targetWpm / 150)).toFixed(1)));
  const [fontSize, setFontSize] = useState(34);
  const [mirrored, setMirrored] = useState(false);
  const scrollerRef = useRef(null);
  const rafRef = useRef(0);
  const lastTsRef = useRef(0);

  useEffect(() => {
    setSpeed(Number(Math.max(0.6, Math.min(2.2, (Number(targetWpm) || 150) / 150)).toFixed(1)));
  }, [targetWpm]);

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
            {String(script || "")
              .split(/\n+/)
              .filter(Boolean)
              .map((line, i) => (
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
 * Calm, Half-Interactive / Half-AI "Script & Production Director" Studio.
 * - Progressive top brief strip collapsing cleanly once a blueprint exists
 * - Left (~65%): Hook Picker + Modular Beat Builder OR distraction-free Clean Script
 * - Right (~35%): 3-tab AI Director's Deck (Voice & VO | Storyline | Production)
 * - Built-in Spotlight Teleprompter synced to target WPM & Check Idea / Projects handoffs
 */
export default function StudioView({
  projects = [],
  defaultNiche = "",
  initialScriptProject,
  onUseTemplateInAnalyzer,
  onCreateProject,
  onUpdateProject,
}) {
  const persisted = useMemo(() => loadSavedDirectorState(), []);

  // Top brief inputs
  const [topic, setTopic] = useState(persisted?.topic || "");
  const [format, setFormat] = useState(persisted?.format || "short"); // 'short' | 'long'
  const [contextOpen, setContextOpen] = useState(false);
  const [narrationPref, setNarrationPref] = useState(persisted?.narrationPref || "");
  const [audience, setAudience] = useState(persisted?.audience || "");
  const [niche, setNiche] = useState(persisted?.niche || defaultNiche || "");

  // Active blueprint & editing state
  const [blueprint, setBlueprint] = useState(persisted?.blueprint || null);
  const [selectedHookId, setSelectedHookId] = useState(persisted?.selectedHookId || "");
  const [activeBeatId, setActiveBeatId] = useState(persisted?.activeBeatId || "");
  const [expandedBeats, setExpandedBeats] = useState({});
  const [canvasMode, setCanvasMode] = useState("beats"); // 'beats' | 'clean'
  const [showInlineCues, setShowInlineCues] = useState(true);
  const [mobilePane, setMobilePane] = useState("script"); // 'script' | 'director'
  const [checkedBroll, setCheckedBroll] = useState(persisted?.checkedBroll || {});
  const [selectedNarrationStyle, setSelectedNarrationStyle] = useState(
    persisted?.selectedNarrationStyle || ""
  );

  // Linked project & async status
  const [linkedProjId, setLinkedProjId] = useState(initialScriptProject?.id || "");
  const [loading, setLoading] = useState(false);
  const [hooksBusy, setHooksBusy] = useState(false);
  const [beatBusyId, setBeatBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copiedClean, setCopiedClean] = useState(false);

  // Teleprompter overlay
  const [prompterOpen, setPrompterOpen] = useState(false);
  const [manualPrompterScript, setManualPrompterScript] = useState("");

  const { ref: briefGlassRef, glassProps: briefGlassProps } = useLiquidGlass(0.16);

  // Sync persisted workspace
  useEffect(() => {
    try {
      localStorage.setItem(
        SCRIPT_DIRECTOR_STORAGE_KEY,
        JSON.stringify({
          topic,
          format,
          narrationPref,
          audience,
          niche,
          blueprint,
          selectedHookId,
          activeBeatId,
          checkedBroll,
          selectedNarrationStyle,
        })
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [
    topic,
    format,
    narrationPref,
    audience,
    niche,
    blueprint,
    selectedHookId,
    activeBeatId,
    checkedBroll,
    selectedNarrationStyle,
  ]);

  // Handle project sent to Scripts / Teleprompter
  useEffect(() => {
    if (!initialScriptProject) return;
    setLinkedProjId(initialScriptProject.id);
    if (initialScriptProject.scriptBlueprint?.beats?.length) {
      setBlueprint(initialScriptProject.scriptBlueprint);
      setTopic(initialScriptProject.title || "");
      setSelectedHookId(initialScriptProject.scriptBlueprint.hooks?.[0]?.id || "");
      setActiveBeatId(initialScriptProject.scriptBlueprint.beats[0]?.id || "");
      return;
    }

    const rawText = String(initialScriptProject.scriptText || initialScriptProject.ideaText || "").trim();
    if (rawText) {
      const paragraphs = rawText.split(/\n{2,}/).filter(Boolean);
      const beats = paragraphs.map((p, idx) => ({
        id: `proj-beat-${idx + 1}`,
        label: idx === 0 ? "Hook" : idx === paragraphs.length - 1 ? "Payoff" : `Point ${idx}`,
        timeRange: "",
        spokenText: p.trim(),
        voCue: "",
        visualCue: "",
        sfxCue: "",
      }));
      setBlueprint({
        title: initialScriptProject.title || "Loaded Project Script",
        format: "short",
        hooks: [
          {
            id: "proj-hook-1",
            angle: "Cold Open",
            line: beats[0]?.spokenText || rawText.slice(0, 90),
            visualCue: "Direct opener",
            whyItWorks: "Loaded from project draft",
          },
        ],
        narration: {
          recommendedStyle: "Conversational",
          styleReason: "Loaded from your existing project draft.",
          alternativeStyles: ["Conversational", "Punchy Direct", "Storytelling"],
          deliveryNotes: "",
        },
        voiceover: {
          styleLabel: "Conversational",
          targetWpm: 150,
          toneProfile: "Natural, clear delivery",
          pacingArc: [],
          micAndBreathTips: [],
        },
        storyline: {
          arcType: "Draft Script",
          coreTension: "",
          estimatedDuration: "",
          dropoffRisks: [],
          patternInterrupts: [],
        },
        production: {
          visualStyle: "",
          brollChecklist: [],
          soundDesign: { musicVibe: "", bpmRange: "", sfxCues: [] },
          editingRhythm: "",
        },
        beats: beats.length > 0 ? beats : [{ id: "b1", label: "Hook", timeRange: "", spokenText: rawText, voCue: "", visualCue: "", sfxCue: "" }],
      });
      setTopic(initialScriptProject.title || "");
      setCanvasMode("clean");
      setPrompterOpen(true);
    }
  }, [initialScriptProject]);

  async function callScriptDirectorApi(payload) {
    const res = await fetch("/api/script-writer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 || data.code === "auth_required") {
      window.dispatchEvent(
        new CustomEvent("pp:open-auth", {
          detail: { reason: data.error || "Sign in free to use the AI Script Director." },
        })
      );
    } else if (res.status === 402 || data.code === "upgrade_required") {
      window.dispatchEvent(
        new CustomEvent("pp:open-pricing", {
          detail: { reason: data.error || "Daily AI script quota reached." },
        })
      );
    }
    if (!res.ok) {
      throw new Error(data.error || "Script Director request failed.");
    }
    return data;
  }

  async function handleBuildBlueprint(e) {
    e?.preventDefault?.();
    setError("");
    setNotice("");
    const trimmed = topic.trim();
    if (!trimmed) {
      setError("Describe your video topic or idea first.");
      return;
    }

    setLoading(true);
    try {
      const data = await callScriptDirectorApi({
        mode: "blueprint",
        topic: trimmed,
        format,
        narrationStyle: narrationPref.trim(),
        audience: audience.trim(),
        niche: niche.trim(),
      });
      setBlueprint(data);
      setSelectedHookId(data.hooks?.[0]?.id || "");
      setActiveBeatId(data.beats?.[0]?.id || "");
      setSelectedNarrationStyle(data.narration?.recommendedStyle || "");
      setExpandedBeats({});
      setCheckedBroll({});
      setCanvasMode("beats");
      setMobilePane("script");
    } catch (err) {
      setError(err.message || "Could not build script blueprint.");
    } finally {
      setLoading(false);
    }
  }

  async function handleMoreHooks() {
    if (!blueprint || hooksBusy) return;
    setError("");
    setHooksBusy(true);
    try {
      const data = await callScriptDirectorApi({
        mode: "hooks_only",
        topic: topic.trim() || blueprint.title,
        format: blueprint.format || format,
        narrationStyle: selectedNarrationStyle || blueprint.narration?.recommendedStyle || "",
        existingHooks: (blueprint.hooks || []).map((h) => h.line),
      });
      if (Array.isArray(data.hooks) && data.hooks.length > 0) {
        setBlueprint((prev) => (prev ? { ...prev, hooks: data.hooks } : prev));
        setNotice("Generated 4 fresh hooks.");
      }
    } catch (err) {
      setError(err.message || "Could not fetch fresh hooks.");
    } finally {
      setHooksBusy(false);
    }
  }

  function handlePickHook(hookObj) {
    setSelectedHookId(hookObj.id);
    setBlueprint((prev) => {
      if (!prev || !Array.isArray(prev.beats) || prev.beats.length === 0) return prev;
      const nextBeats = prev.beats.map((b, idx) =>
        idx === 0
          ? {
              ...b,
              spokenText: hookObj.line,
              visualCue: hookObj.visualCue || b.visualCue,
            }
          : b
      );
      return { ...prev, beats: nextBeats };
    });
  }

  function updateBeat(beatId, patch) {
    setBlueprint((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        beats: (prev.beats || []).map((b) => (b.id === beatId ? { ...b, ...patch } : b)),
      };
    });
  }

  function moveBeat(beatId, dir) {
    setBlueprint((prev) => {
      if (!prev || !Array.isArray(prev.beats)) return prev;
      const idx = prev.beats.findIndex((b) => b.id === beatId);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.beats.length) return prev;
      const arr = [...prev.beats];
      const [item] = arr.splice(idx, 1);
      arr.splice(nextIdx, 0, item);
      return { ...prev, beats: arr };
    });
  }

  function deleteBeat(beatId) {
    setBlueprint((prev) => {
      if (!prev || (prev.beats || []).length <= 1) return prev;
      return {
        ...prev,
        beats: prev.beats.filter((b) => b.id !== beatId),
      };
    });
  }

  function addBlankBeat(label = "Story Beat", initialText = "", visualCue = "") {
    const newId = `beat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setBlueprint((prev) => {
      if (!prev) return prev;
      const nextBeats = [
        ...(prev.beats || []),
        {
          id: newId,
          label,
          timeRange: "",
          spokenText: initialText,
          voCue: "",
          visualCue,
          sfxCue: "",
        },
      ];
      return { ...prev, beats: nextBeats };
    });
    setActiveBeatId(newId);
    setExpandedBeats((prev) => ({ ...prev, [newId]: true }));
  }

  async function handleRewriteBeat(beat, action, customStyle) {
    if (!beat || beatBusyId) return;
    setError("");
    setBeatBusyId(beat.id);
    try {
      const data = await callScriptDirectorApi({
        mode: "rewrite_beat",
        topic: topic.trim() || blueprint?.title || "",
        format: blueprint?.format || format,
        narrationStyle: customStyle || selectedNarrationStyle || blueprint?.narration?.recommendedStyle || "",
        action,
        beat,
      });
      if (data.beat) {
        updateBeat(beat.id, data.beat);
        setNotice(`Updated "${beat.label}".`);
      }
    } catch (err) {
      setError(err.message || "Could not rewrite beat.");
    } finally {
      setBeatBusyId("");
    }
  }

  const beats = useMemo(() => blueprint?.beats || [], [blueprint?.beats]);
  const activeBeat = beats.find((b) => b.id === activeBeatId) || beats[0] || null;
  const targetWpm = blueprint?.voiceover?.targetWpm || 150;

  const combinedSpokenScript = useMemo(() => {
    return beats
      .map((b) => String(b.spokenText || "").trim())
      .filter(Boolean)
      .join("\n\n");
  }, [beats]);

  const cleanStats = useMemo(() => {
    const words = combinedSpokenScript ? combinedSpokenScript.split(/\s+/).filter(Boolean).length : 0;
    const sec = Math.round((words / Math.max(90, targetWpm)) * 60);
    const min = Math.floor(sec / 60);
    const rem = sec % 60;
    return {
      words,
      sec,
      durationLabel: min > 0 ? `${min}m ${String(rem).padStart(2, "0")}s` : `${sec}s`,
    };
  }, [combinedSpokenScript, targetWpm]);

  function handleSaveToProject() {
    if (!blueprint) return;
    const existing = projects.find((p) => p.id === linkedProjId);
    const brollNotes = (blueprint.production?.brollChecklist || [])
      .map((x) => `${checkedBroll[x.id] ? "[x]" : "[ ]"} ${x.shot}`)
      .join("\n");

    if (existing && onUpdateProject) {
      onUpdateProject({
        ...existing,
        title: blueprint.title || existing.title,
        scriptText: combinedSpokenScript,
        scriptBlueprint: blueprint,
        notes: brollNotes || existing.notes,
        updatedAt: new Date().toISOString(),
      });
      setNotice(`Updated "${existing.title}" in Your Videos.`);
    } else if (onCreateProject) {
      const created = createProjectRecord({
        title: blueprint.title || topic.slice(0, 56) || "Scripted Video",
        status: "scripting",
        niche: niche.trim(),
        ideaText: beats[0]?.spokenText || blueprint.title,
        scriptText: combinedSpokenScript,
        scriptBlueprint: blueprint,
        notes: brollNotes,
      });
      onCreateProject(created);
      setLinkedProjId(created.id);
      setNotice(`Saved "${created.title}" to Your Videos.`);
    }
  }

  async function handleCopyCleanScript() {
    if (!combinedSpokenScript || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(combinedSpokenScript);
      setCopiedClean(true);
      setTimeout(() => setCopiedClean(false), 1600);
    } catch {
      // Ignore clipboard permission denials
    }
  }

  const prompterText = manualPrompterScript.trim() || combinedSpokenScript;

  return (
    <MotionConfig reducedMotion="user">
      <section className="pp-window pp-director-window" aria-label="Script and Production Director">
        {/* TOP BRIEF STRIP (Progressive Disclosure) */}
        {!blueprint ? (
          <div className="pp-director-empty-wrap">
            <div className="pp-window-header">
              <div>
                <span className="pp-section-eyebrow">Script &amp; Production Director</span>
                <h1 className="pp-window-title">Plan the story before you hit record.</h1>
                <p className="pp-window-subtitle">
                  Generate 4 tailored hooks, beat-by-beat spoken lines, voiceover pacing, retention
                  checkpoints, and a B-roll shoot list in one calm workspace.
                </p>
              </div>
            </div>

            <form
              ref={briefGlassRef}
              {...briefGlassProps}
              className="pp-script-studio pp-glass pp-director-brief-card"
              onSubmit={handleBuildBlueprint}
            >
              <div className="pp-field">
                <div className="pp-field-header">
                  <label htmlFor="pp-director-topic" className="pp-label">
                    What is this video about?
                  </label>
                  <div className="pp-pill-group" role="group" aria-label="Video format">
                    <button
                      type="button"
                      className={`pp-view-pill${format === "short" ? " is-active" : ""}`}
                      onClick={() => setFormat("short")}
                    >
                      Short (30–60s)
                    </button>
                    <button
                      type="button"
                      className={`pp-view-pill${format === "long" ? " is-active" : ""}`}
                      onClick={() => setFormat("long")}
                    >
                      Long-Form
                    </button>
                  </div>
                </div>

                <textarea
                  id="pp-director-topic"
                  className="pp-textarea pp-textarea-compact"
                  rows={3}
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  disabled={loading}
                  placeholder="Example: Why 90% of beginner desk setups still look muddy on camera and the 1 lighting fix..."
                />

                <div className="pp-example-chips">
                  <span className="pp-example-label">Starter angles:</span>
                  {TREND_STARTERS.map((tr) => (
                    <button
                      key={tr.label}
                      type="button"
                      className="pp-mini-link-btn"
                      onClick={() => setTopic(tr.topic)}
                    >
                      {tr.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pp-director-context-toggle-row">
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-xs"
                  onClick={() => setContextOpen((prev) => !prev)}
                  aria-expanded={contextOpen}
                >
                  <SlidersHorizontal size={12} aria-hidden="true" />
                  <span>{contextOpen ? "Hide Style & Context" : "Style & Context (optional)"}</span>
                </button>
              </div>

              {contextOpen && (
                <div className="pp-director-context-grid">
                  <div className="pp-field">
                    <label htmlFor="pp-dir-style" className="pp-label">
                      Preferred narration style
                    </label>
                    <input
                      id="pp-dir-style"
                      type="text"
                      className="pp-input"
                      value={narrationPref}
                      onChange={(e) => setNarrationPref(e.target.value)}
                      placeholder="Auto (AI picks best), Storytelling, Contrarian..."
                    />
                  </div>
                  <div className="pp-field">
                    <label htmlFor="pp-dir-aud" className="pp-label">
                      Target audience
                    </label>
                    <input
                      id="pp-dir-aud"
                      type="text"
                      className="pp-input"
                      value={audience}
                      onChange={(e) => setAudience(e.target.value)}
                      placeholder="Indian founders, solo editors, students..."
                    />
                  </div>
                  <div className="pp-field">
                    <label htmlFor="pp-dir-niche" className="pp-label">
                      Niche
                    </label>
                    <input
                      id="pp-dir-niche"
                      type="text"
                      className="pp-input"
                      value={niche}
                      onChange={(e) => setNiche(e.target.value)}
                      placeholder="Tech, finance, fitness..."
                    />
                  </div>
                </div>
              )}

              <div className="pp-script-footer">
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-sm"
                  onClick={() => {
                    setManualPrompterScript(
                      topic.trim() ||
                        "Open with your strongest visual tension.\n\nKeep sentences crisp and pause briefly at each blank line."
                    );
                    setPrompterOpen(true);
                  }}
                >
                  <Clapperboard size={13} aria-hidden="true" />
                  <span>Open Blank Teleprompter</span>
                </button>

                <button type="submit" className="pp-btn-primary" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 size={14} className="pp-spin" aria-hidden="true" />
                      <span>Directing Blueprint...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} aria-hidden="true" />
                      <span>Build Script Blueprint</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            {error && (
              <div className="pp-error" role="alert">
                <AlertTriangle size={16} className="pp-error-icon" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
          </div>
        ) : (
          /* ACTIVE 2-ZONE CALM WORKSPACE */
          <>
            <header className="pp-director-topbar pp-card pp-glass">
              <div className="pp-director-topbar-left">
                <span className="pp-section-eyebrow">
                  {blueprint.format === "long" ? "Long-Form Blueprint" : "Short-Form Blueprint"}
                </span>
                <div className="pp-director-title-row">
                  <h1 className="pp-director-title">{blueprint.title}</h1>
                  <span className="pp-meta-pill pp-market-query-pill">
                    ~{cleanStats.durationLabel} · {cleanStats.words}w
                  </span>
                </div>
              </div>

              <div className="pp-director-topbar-actions">
                <div className="pp-segmented-tabs" role="tablist" aria-label="Canvas mode">
                  <PopWindowButton
                    type="button"
                    role="tab"
                    aria-selected={canvasMode === "beats"}
                    className={`pp-seg-tab${canvasMode === "beats" ? " is-active" : ""}`}
                    onClick={() => setCanvasMode("beats")}
                  >
                    <span>Beat Builder</span>
                  </PopWindowButton>
                  <PopWindowButton
                    type="button"
                    role="tab"
                    aria-selected={canvasMode === "clean"}
                    className={`pp-seg-tab${canvasMode === "clean" ? " is-active" : ""}`}
                    onClick={() => setCanvasMode("clean")}
                  >
                    <span>Clean Script</span>
                  </PopWindowButton>
                </div>

                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-sm"
                  onClick={handleSaveToProject}
                >
                  <FolderPlus size={13} aria-hidden="true" />
                  <span>{linkedProjId ? "Update Video" : "Save"}</span>
                </button>

                {onUseTemplateInAnalyzer && (
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-sm"
                    onClick={() => onUseTemplateInAnalyzer(combinedSpokenScript)}
                  >
                    <Wand2 size={13} aria-hidden="true" />
                    <span>Check Idea</span>
                  </button>
                )}

                <button
                  type="button"
                  className="pp-btn-primary pp-btn-sm"
                  onClick={() => {
                    setManualPrompterScript("");
                    setPrompterOpen(true);
                  }}
                  disabled={!combinedSpokenScript}
                >
                  <Clapperboard size={13} aria-hidden="true" />
                  <span>Send to Teleprompter</span>
                </button>

                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-sm"
                  onClick={() => {
                    setBlueprint(null);
                    setNotice("");
                    setError("");
                  }}
                >
                  <Plus size={13} aria-hidden="true" />
                  <span>New Idea</span>
                </button>
              </div>
            </header>

            {error && (
              <div className="pp-error" role="alert">
                <AlertTriangle size={16} className="pp-error-icon" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div className="pp-pricing-notice" role="status">
                {notice}
              </div>
            )}

            {/* Mobile switcher (< 920px) */}
            <div className="pp-director-mobile-switch" role="tablist" aria-label="Studio pane">
              <PopWindowButton
                type="button"
                className={`pp-seg-tab${mobilePane === "script" ? " is-active" : ""}`}
                onClick={() => setMobilePane("script")}
              >
                Script &amp; Hooks
              </PopWindowButton>
              <PopWindowButton
                type="button"
                className={`pp-seg-tab${mobilePane === "director" ? " is-active" : ""}`}
                onClick={() => setMobilePane("director")}
              >
                Director&apos;s Deck
              </PopWindowButton>
            </div>

            <div className="pp-director-grid">
              {/* LEFT ZONE (~65%): Hook Picker + Beats / Clean Script */}
              <div
                className={`pp-director-canvas${
                  mobilePane === "director" ? " is-hidden-mobile" : ""
                }`}
              >
                {/* Interactive Hook Picker Strip */}
                <section className="pp-card pp-glass pp-hook-picker-card" aria-label="Hook Picker">
                  <div className="pp-card-header">
                    <h2 className="pp-card-title">
                      <span>Opening Hooks (Click to Swap into Beat 01)</span>
                    </h2>
                    <button
                      type="button"
                      className="pp-btn-ghost pp-btn-xs"
                      onClick={handleMoreHooks}
                      disabled={hooksBusy}
                    >
                      {hooksBusy ? (
                        <Loader2 size={12} className="pp-spin" aria-hidden="true" />
                      ) : (
                        <RefreshCw size={12} aria-hidden="true" />
                      )}
                      <span>More Hooks</span>
                    </button>
                  </div>

                  <div className="pp-hook-grid">
                    {(blueprint.hooks || []).map((hk) => {
                      const isActive = selectedHookId === hk.id;
                      return (
                        <motion.button
                          key={hk.id}
                          type="button"
                          layout
                          whileTap={{ scale: 0.99 }}
                          className={`pp-hook-choice-card${isActive ? " is-active" : ""}`}
                          onClick={() => handlePickHook(hk)}
                          title={hk.whyItWorks}
                        >
                          <div className="pp-hook-choice-top">
                            <span className="pp-missing-tag">{hk.angle}</span>
                            {isActive && <Check size={12} aria-hidden="true" />}
                          </div>
                          <p className="pp-hook-choice-line">&ldquo;{hk.line}&rdquo;</p>
                        </motion.button>
                      );
                    })}
                  </div>
                </section>

                {canvasMode === "beats" ? (
                  <div className="pp-beats-stack">
                    {beats.map((beat, idx) => {
                      const isExpanded = Boolean(expandedBeats[beat.id]);
                      const isFocused = activeBeat?.id === beat.id;
                      const busy = beatBusyId === beat.id;
                      return (
                        <motion.article
                          key={beat.id}
                          layout="position"
                          className={`pp-card pp-glass pp-beat-card${
                            isFocused ? " is-focused" : ""
                          }`}
                          onClick={() => setActiveBeatId(beat.id)}
                        >
                          <div className="pp-beat-head">
                            <div className="pp-beat-ident">
                              <span className="pp-beat-num">
                                {String(idx + 1).padStart(2, "0")}
                              </span>
                              <input
                                type="text"
                                aria-label={`Beat ${idx + 1} label`}
                                className="pp-beat-label-input"
                                value={beat.label}
                                onChange={(e) => updateBeat(beat.id, { label: e.target.value })}
                              />
                              {beat.timeRange && (
                                <span className="pp-optional-badge">{beat.timeRange}</span>
                              )}
                            </div>

                            <button
                              type="button"
                              className="pp-btn-ghost pp-btn-xs"
                              aria-expanded={isExpanded}
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedBeats((prev) => ({
                                  ...prev,
                                  [beat.id]: !prev[beat.id],
                                }));
                              }}
                            >
                              {isExpanded ? (
                                <ChevronDown size={12} aria-hidden="true" />
                              ) : (
                                <ChevronRight size={12} aria-hidden="true" />
                              )}
                              <span>Direction</span>
                            </button>
                          </div>

                          <textarea
                            className="pp-textarea pp-beat-spoken-input"
                            rows={Math.max(2, Math.min(5, Math.ceil((beat.spokenText || "").length / 72)))}
                            value={beat.spokenText}
                            onChange={(e) => updateBeat(beat.id, { spokenText: e.target.value })}
                            placeholder="Write spoken lines for this beat..."
                          />

                          {isExpanded && (
                            <div className="pp-beat-drawer">
                              <div className="pp-beat-cue-grid">
                                <div className="pp-field">
                                  <label className="pp-label">VO Tone / Delivery</label>
                                  <input
                                    type="text"
                                    className="pp-input pp-input-xs"
                                    value={beat.voCue || ""}
                                    onChange={(e) => updateBeat(beat.id, { voCue: e.target.value })}
                                    placeholder="Calm, drop volume, crisp pause..."
                                  />
                                </div>
                                <div className="pp-field">
                                  <label className="pp-label">Visual / B-Roll Shot</label>
                                  <input
                                    type="text"
                                    className="pp-input pp-input-xs"
                                    value={beat.visualCue || ""}
                                    onChange={(e) =>
                                      updateBeat(beat.id, { visualCue: e.target.value })
                                    }
                                    placeholder="Cut to screen recording / over-shoulder..."
                                  />
                                </div>
                                <div className="pp-field">
                                  <label className="pp-label">SFX / Cut Cue</label>
                                  <input
                                    type="text"
                                    className="pp-input pp-input-xs"
                                    value={beat.sfxCue || ""}
                                    onChange={(e) => updateBeat(beat.id, { sfxCue: e.target.value })}
                                    placeholder="Subtle pop, breath silence..."
                                  />
                                </div>
                              </div>

                              <div className="pp-beat-actions-bar">
                                <div className="pp-beat-ai-actions">
                                  <button
                                    type="button"
                                    className="pp-btn-ghost pp-btn-xs"
                                    onClick={() => handleRewriteBeat(beat, "tighten")}
                                    disabled={busy}
                                  >
                                    {busy ? (
                                      <Loader2 size={11} className="pp-spin" />
                                    ) : (
                                      <Sparkles size={11} />
                                    )}
                                    <span>Tighten</span>
                                  </button>
                                  <button
                                    type="button"
                                    className="pp-btn-ghost pp-btn-xs"
                                    onClick={() =>
                                      handleRewriteBeat(
                                        beat,
                                        "restyle",
                                        selectedNarrationStyle || blueprint.narration?.recommendedStyle
                                      )
                                    }
                                    disabled={busy}
                                  >
                                    <RefreshCw size={11} />
                                    <span>Change Tone</span>
                                  </button>
                                </div>

                                <div className="pp-beat-order-actions">
                                  <button
                                    type="button"
                                    className="pp-icon-btn"
                                    disabled={idx === 0}
                                    onClick={() => moveBeat(beat.id, -1)}
                                    aria-label="Move beat up"
                                  >
                                    <ArrowUp size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    className="pp-icon-btn"
                                    disabled={idx === beats.length - 1}
                                    onClick={() => moveBeat(beat.id, 1)}
                                    aria-label="Move beat down"
                                  >
                                    <ArrowDown size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    className="pp-icon-btn is-danger"
                                    disabled={beats.length <= 1}
                                    onClick={() => deleteBeat(beat.id)}
                                    aria-label="Delete beat"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </motion.article>
                      );
                    })}

                    <button
                      type="button"
                      className="pp-btn-ghost pp-add-beat-btn"
                      onClick={() => addBlankBeat(`Beat ${beats.length + 1}`, "")}
                    >
                      <Plus size={14} aria-hidden="true" />
                      <span>Add Beat</span>
                    </button>
                  </div>
                ) : (
                  /* CLEAN SCRIPT MODE */
                  <article className="pp-card pp-glass pp-clean-script-card">
                    <div className="pp-clean-script-head">
                      <div className="pp-clean-metrics">
                        <span>
                          <strong>{cleanStats.words}</strong> words
                        </span>
                        <span>
                          Est. <strong>{cleanStats.durationLabel}</strong> at {targetWpm} WPM
                        </span>
                      </div>
                      <div className="pp-results-actions">
                        <label className="pp-clipper-loop-check">
                          <input
                            type="checkbox"
                            checked={showInlineCues}
                            onChange={(e) => setShowInlineCues(e.target.checked)}
                          />
                          <span>Show [VO] / [VISUAL] cues</span>
                        </label>
                        <button
                          type="button"
                          className="pp-btn-ghost pp-btn-xs"
                          onClick={handleCopyCleanScript}
                        >
                          {copiedClean ? <Check size={12} /> : <Copy size={12} />}
                          <span>{copiedClean ? "Copied" : "Copy"}</span>
                        </button>
                      </div>
                    </div>

                    <div className="pp-clean-script-body">
                      {beats.map((b, i) => (
                        <div key={b.id} className="pp-clean-beat-para">
                          {showInlineCues && (b.voCue || b.visualCue) && (
                            <div className="pp-clean-inline-cue">
                              {b.voCue && <span>[VO: {b.voCue}]</span>}
                              {b.visualCue && <span>[VISUAL: {b.visualCue}]</span>}
                            </div>
                          )}
                          <p className={i === 0 ? "is-hook-para" : ""}>{b.spokenText}</p>
                        </div>
                      ))}
                    </div>
                  </article>
                )}
              </div>

              {/* RIGHT ZONE (~35%): AI Director's Deck */}
              <div
                className={`pp-director-rail${
                  mobilePane === "script" ? " is-hidden-mobile" : ""
                }`}
              >
                <ScriptDirectorDeck
                  blueprint={blueprint}
                  activeBeatLabel={activeBeat?.label || "Beat 01"}
                  selectedNarrationStyle={selectedNarrationStyle}
                  restyleBusy={Boolean(activeBeat && beatBusyId === activeBeat.id)}
                  checkedBroll={checkedBroll}
                  onSelectNarrationStyle={(st) => setSelectedNarrationStyle(st)}
                  onRetoneActiveBeat={(st) => {
                    if (activeBeat) handleRewriteBeat(activeBeat, "restyle", st);
                  }}
                  onInsertVoChip={(chip) => {
                    if (!activeBeat) return;
                    const nextCue = activeBeat.voCue ? `${activeBeat.voCue} ${chip}` : chip;
                    updateBeat(activeBeat.id, { voCue: nextCue });
                    setExpandedBeats((prev) => ({ ...prev, [activeBeat.id]: true }));
                    setNotice(`Added ${chip} to "${activeBeat.label}" direction.`);
                  }}
                  onInsertPatternInterrupt={(piText) => {
                    addBlankBeat("Pattern Interrupt", piText, "Sudden angle / visual contrast");
                    setCanvasMode("beats");
                    setNotice("Inserted Pattern Interrupt beat.");
                  }}
                  onToggleBrollCheck={(id) =>
                    setCheckedBroll((prev) => ({ ...prev, [id]: !prev[id] }))
                  }
                />
              </div>
            </div>
          </>
        )}

        <TeleprompterOverlay
          isOpen={prompterOpen}
          script={prompterText}
          targetWpm={targetWpm}
          onClose={() => setPrompterOpen(false)}
        />
      </section>
    </MotionConfig>
  );
}
