import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Folder, Menu, X } from "lucide-react";
import "./analyzer.css";
import IdeaForm from "./components/analyzer/IdeaForm.jsx";
import AnalysisResults from "./components/analyzer/AnalysisResults.jsx";
import PostPilotLogo from "./components/analyzer/PostPilotLogo.jsx";
import FloatingPlatformsRig from "./components/analyzer/FloatingPlatformsRig.jsx";
import InstagramConnectModal from "./components/analyzer/InstagramConnectModal.jsx";
import RecentHistoryBar from "./components/analyzer/RecentHistoryBar.jsx";
import ConnectAccountsView from "./components/analyzer/ConnectAccountsView.jsx";
import ABComparisonResults from "./components/analyzer/ABComparisonResults.jsx";
import AppMenuDrawer from "./components/analyzer/AppMenuDrawer.jsx";
import PricingModal from "./components/analyzer/PricingModal.jsx";
import ProjectsView from "./components/analyzer/ProjectsView.jsx";
import PlannerView from "./components/analyzer/PlannerView.jsx";
import StudioView from "./components/analyzer/StudioView.jsx";
import InsightsView from "./components/analyzer/InsightsView.jsx";
import ClipperView from "./components/analyzer/ClipperView.jsx";
import { readVideoClipMetadata } from "./components/analyzer/videoUtils.js";
import {
  PROJECTS_STORAGE_KEY,
  createProjectRecord,
  createSampleProjects,
  deriveProjectTitle,
  serializeClipForProject,
} from "./components/analyzer/projectsStore.js";

const IG_STORAGE_KEY = "postpilot_ig_profile_v1";
const HISTORY_STORAGE_KEY = "postpilot_history_v1";
const CONNECTED_PLATFORMS_KEY = "postpilot_connected_platforms_v1";
const SETTINGS_STORAGE_KEY = "postpilot_settings_v1";
const DEFAULT_SETTINGS = {
  theme: "light",
  themeExplicit: false,
  glassMotion: true,
  defaultNiche: "",
  defaultBand: "",
  autoOpenLab: false,
  selectedPlanId: "free",
};
const MAX_HISTORY_ITEMS = 6;

function loadStoredJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function buildIdeaPayload(ideaText, captionText, clip, igProfile, connectedPlatforms) {
  const parts = [];
  const trimmedIdea = ideaText.trim();

  if (trimmedIdea) {
    parts.push(trimmedIdea);
  } else if (clip) {
    parts.push(
      `Evaluate this full attached short-form video clip ("${clip.name}") based on its measured visual pacing, hook movement, audio opening, duration, and aspect ratio. Infer its niche independently (even if it differs from any linked account) and give a blunt verdict on hook, format, length, caption, and realistic views.`
    );
  }

  if (captionText && captionText.trim()) {
    parts.push(`[Draft caption / title: "${captionText.trim()}"]`);
  }

  if (clip) {
    const audioDetail =
      clip.audio?.status === "analyzed"
        ? `audio: ${clip.audio.openingAudio} (${clip.audio.silenceRatioPct}% silence)`
        : "audio track: not decoded locally";

    const deadAirNote =
      clip.audio?.deadAirRanges?.length > 0
        ? `, dead-air gaps at: ${clip.audio.deadAirRanges.map((g) => g.label).join(", ")}`
        : "";

    const staticHoldNote =
      clip.staticHoldRanges?.length > 0
        ? `, static visual holds (>=3s without cut/motion) at: ${clip.staticHoldRanges
            .map((h) => h.label)
            .join(", ")}`
        : "";

    parts.push(
      `[Measured video clip telemetry — file: "${clip.name}", duration: ${clip.durationFormatted}, resolution: ${clip.width}x${clip.height} (${clip.aspectLabel}), opening hook motion: ${clip.hookMotion}, full-clip pacing: ${clip.visualPacing} (${clip.avgFrameDeltaPct}% avg frame delta), lighting: ${clip.lighting}, ${audioDetail}${deadAirNote}${staticHoldNote}]`
    );
  }

  if (igProfile?.handle) {
    parts.push(
      `[Linked Instagram: @${igProfile.handle}, account type: ${igProfile.accountType}. Note: if this clip explores a new niche, judge the clip's own niche and give its own verdict.]`
    );
  }

  if (Array.isArray(connectedPlatforms) && connectedPlatforms.length > 0) {
    parts.push(`[Connected distribution apps: ${connectedPlatforms.join(", ")}]`);
  }

  return parts.join("\n\n");
}

export default function Analyzer() {
  const [settings, setSettings] = useState(() => {
    const stored = loadStoredJson(SETTINGS_STORAGE_KEY, {});
    return {
      ...DEFAULT_SETTINGS,
      ...stored,
      theme: stored.themeExplicit ? stored.theme : DEFAULT_SETTINGS.theme,
    };
  });
  const [activeView, setActiveView] = useState("analyzer");
  const [idea, setIdea] = useState("");
  const [ideaB, setIdeaB] = useState("");
  const [abOpen, setAbOpen] = useState(false);
  const [labOpen, setLabOpen] = useState(() =>
    Boolean(loadStoredJson(SETTINGS_STORAGE_KEY, {}).autoOpenLab)
  );
  const [caption, setCaption] = useState("");
  const [band, setBand] = useState(() => loadStoredJson(SETTINGS_STORAGE_KEY, {}).defaultBand || "");
  const [niche, setNiche] = useState(() => loadStoredJson(SETTINGS_STORAGE_KEY, {}).defaultNiche || "");
  const [clip, setClip] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [abComparison, setAbComparison] = useState(null);
  const [submittedWithBaseline, setSubmittedWithBaseline] = useState(false);
  const [igModalOpen, setIgModalOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pricingOpen, setPricingOpen] = useState(false);
  const [igProfile, setIgProfile] = useState(() => loadStoredJson(IG_STORAGE_KEY, null));
  const [connectedPlatforms, setConnectedPlatforms] = useState(() =>
    loadStoredJson(CONNECTED_PLATFORMS_KEY, [])
  );
  const [history, setHistory] = useState(() => loadStoredJson(HISTORY_STORAGE_KEY, []));
  const [activeHistoryId, setActiveHistoryId] = useState(null);
  const [projects, setProjects] = useState(() => loadStoredJson(PROJECTS_STORAGE_KEY, []));
  const [activeProjectId, setActiveProjectId] = useState(null);
  const [teleprompterProject, setTeleprompterProject] = useState(null);
  const [toastMsg, setToastMsg] = useState("");

  const textareaRef = useRef(null);
  const clipUrlRef = useRef(null);
  const toastTimerRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(projects));
    } catch {
      // Ignore storage quota errors.
    }
  }, [projects]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  function showToast(msg) {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(""), 2400);
  }

  useEffect(() => {
    const previousUrl = clipUrlRef.current;
    clipUrlRef.current = clip?.objectUrl || null;
    if (previousUrl && previousUrl !== clipUrlRef.current) {
      URL.revokeObjectURL(previousUrl);
    }
  }, [clip]);

  useEffect(() => {
    return () => {
      if (clipUrlRef.current) {
        URL.revokeObjectURL(clipUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const theme = settings.theme === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.glassMotion =
      settings.glassMotion === false ? "off" : "on";
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage errors.
    }
  }, [settings]);

  function updateSettings(patch) {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if ("defaultNiche" in patch && !idea.trim()) {
        setNiche(patch.defaultNiche || "");
      }
      if ("defaultBand" in patch && !result && !abComparison) {
        setBand(patch.defaultBand || "");
      }
      if ("autoOpenLab" in patch) {
        setLabOpen(Boolean(patch.autoOpenLab));
      }
      return next;
    });
  }

  function saveIgProfile(nextProfile) {
    setIgProfile(nextProfile);
    try {
      if (nextProfile) {
        localStorage.setItem(IG_STORAGE_KEY, JSON.stringify(nextProfile));
      } else {
        localStorage.removeItem(IG_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota/privacy mode errors.
    }
  }

  function handleConnectPlatform(platformId) {
    setConnectedPlatforms((prev) => {
      if (prev.includes(platformId)) return prev;
      const next = [...prev, platformId];
      try {
        localStorage.setItem(CONNECTED_PLATFORMS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  }

  function handleDisconnectPlatform(platformId) {
    setConnectedPlatforms((prev) => {
      const next = prev.filter((id) => id !== platformId);
      try {
        localStorage.setItem(CONNECTED_PLATFORMS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  }

  function pushHistory(entry) {
    setHistory((prev) => {
      const next = [entry, ...prev].slice(0, MAX_HISTORY_ITEMS);
      try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  }

  function clearHistory() {
    setHistory([]);
    setActiveHistoryId(null);
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }

  async function postAnalyzeRequest(ideaPayload, activeBand, nicheText) {
    const res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        idea: ideaPayload,
        usual_views: activeBand,
        niche: nicheText,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || "Unable to analyze this idea right now.");
    }
    return data;
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    setResult(null);
    setAbComparison(null);
    setActiveHistoryId(null);

    if (!idea.trim() && !clip) {
      setError("Describe your post idea or attach a video clip before running an analysis.");
      return;
    }

    const activeBand = band;
    const nicheText = niche.trim();
    const hasBaseline = Boolean(activeBand);
    const isAbBattle = Boolean(abOpen && ideaB.trim());

    setLoading(true);

    try {
      if (isAbBattle) {
        const payloadA = buildIdeaPayload(idea, caption, clip, igProfile, connectedPlatforms);
        const payloadB = buildIdeaPayload(ideaB, caption, clip, igProfile, connectedPlatforms);
        const [dataA, dataB] = await Promise.all([
          postAnalyzeRequest(payloadA, activeBand, nicheText),
          postAnalyzeRequest(payloadB, activeBand, nicheText),
        ]);
        setSubmittedWithBaseline(hasBaseline);
        setAbComparison({
          a: { text: idea.trim() || clip?.name || "Variant A", result: dataA },
          b: { text: ideaB.trim(), result: dataB },
        });
        return;
      }

      const ideaPayload = buildIdeaPayload(idea, caption, clip, igProfile, connectedPlatforms);
      const ideaLabel = idea.trim() || (clip ? `Clip: ${clip.name}` : "Post idea");
      const data = await postAnalyzeRequest(ideaPayload, activeBand, nicheText);
      const entryId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      setSubmittedWithBaseline(hasBaseline);
      setResult(data);
      setActiveHistoryId(entryId);

      pushHistory({
        id: entryId,
        ideaText: idea,
        ideaLabel: ideaLabel.length > 44 ? `${ideaLabel.slice(0, 44)}…` : ideaLabel,
        band: activeBand,
        niche: nicheText,
        hasBaseline,
        result: data,
      });
    } catch (err) {
      setError(err.message || "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function handleSelectHistory(item) {
    setError("");
    setAbComparison(null);
    setIdea(item.ideaText ?? "");
    setBand(item.band ?? "");
    setNiche(item.niche ?? "");
    setSubmittedWithBaseline(Boolean(item.hasBaseline));
    setResult(item.result);
    setActiveHistoryId(item.id);
  }

  function handlePromoteVariant(variantText, variantData) {
    setIdea(variantText);
    setAbOpen(false);
    setAbComparison(null);
    setResult(variantData);
  }

  function handleRefine() {
    textareaRef.current?.focus();
    textareaRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function handleReset() {
    setResult(null);
    setAbComparison(null);
    setError("");
    setSubmittedWithBaseline(false);
    setActiveHistoryId(null);
  }

  const activeProject = projects.find((p) => p.id === activeProjectId) || null;

  function handleSaveCurrentToProjects() {
    const clipMeta = serializeClipForProject(clip);
    if (activeProject) {
      const updated = {
        ...activeProject,
        ideaText: idea,
        ideaB,
        caption,
        niche: niche || result?.niche || activeProject.niche,
        band,
        clipMeta: clipMeta || activeProject.clipMeta,
        result: result || activeProject.result,
        status: result && activeProject.status === "idea" ? "ready" : activeProject.status,
        updatedAt: new Date().toISOString(),
      };
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      showToast(`Updated "${updated.title}"`);
      return;
    }

    const created = createProjectRecord({
      title: deriveProjectTitle(idea, clipMeta),
      status: result ? "ready" : "idea",
      ideaText: idea,
      ideaB,
      caption,
      niche: niche || result?.niche || "",
      band,
      clipMeta,
      result: result || null,
    });
    setProjects((prev) => [created, ...prev]);
    setActiveProjectId(created.id);
    showToast(`Saved "${created.title}" to Projects`);
  }

  function handleCreateProject(newProj) {
    setProjects((prev) => [newProj, ...prev]);
    showToast(`Created "${newProj.title}"`);
  }

  function handleUpdateProject(updatedProj) {
    setProjects((prev) => prev.map((p) => (p.id === updatedProj.id ? updatedProj : p)));
  }

  function handleDuplicateProject(proj) {
    const copy = createProjectRecord({
      ...proj,
      id: undefined,
      title: `${proj.title} (Copy)`,
      status: proj.status === "published" ? "scripting" : proj.status,
      scheduledDate: "",
      createdAt: undefined,
      updatedAt: undefined,
    });
    setProjects((prev) => [copy, ...prev]);
    showToast(`Duplicated "${proj.title}"`);
  }

  function handleDeleteProject(projId) {
    setProjects((prev) => prev.filter((p) => p.id !== projId));
    if (activeProjectId === projId) setActiveProjectId(null);
  }

  function handleSeedSamples() {
    const samples = createSampleProjects();
    setProjects((prev) => [...samples, ...prev]);
    showToast("Loaded 3 sample video projects");
  }

  function handleOpenProjectInAnalyzer(proj) {
    setError("");
    setAbComparison(null);
    setActiveHistoryId(null);
    setActiveProjectId(proj.id);
    setIdea(proj.ideaText || "");
    setIdeaB(proj.ideaB || "");
    setAbOpen(Boolean(proj.ideaB));
    setCaption(proj.caption || "");
    if (proj.caption) setLabOpen(true);
    setNiche(proj.niche || "");
    setBand(proj.band || "");
    setSubmittedWithBaseline(Boolean(proj.band));
    setResult(proj.result || null);
    setActiveView("analyzer");
  }

  function handleOpenProjectInTeleprompter(proj) {
    setTeleprompterProject(proj);
    setActiveView("studio");
  }

  function handleUseTemplateInAnalyzer(templateText) {
    setActiveProjectId(null);
    setResult(null);
    setAbComparison(null);
    setError("");
    setIdea(templateText);
    setActiveView("analyzer");
  }

  async function handleSendClipToAnalyzer(clipFile, meta = {}) {
    setActiveProjectId(null);
    setResult(null);
    setAbComparison(null);
    setError("");
    if (meta.ideaText) setIdea(meta.ideaText);
    if (meta.caption) {
      setCaption(meta.caption);
      setLabOpen(true);
    }
    if (meta.niche) setNiche(meta.niche);
    setActiveView("analyzer");

    if (clipFile) {
      try {
        const clipMeta = await readVideoClipMetadata(clipFile);
        setClip(clipMeta);
        showToast("Clip attached to Analyzer");
      } catch (err) {
        setError(err.message || "Unable to inspect exported clip.");
      }
    }
  }

  function handleExportWorkspace() {
    const payload = {
      exportedAt: new Date().toISOString(),
      projects,
      history,
      settings,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `postpilot-workspace-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Workspace JSON exported");
  }

  return (
    <div className="pp-page">
      <div className="pp-container">
        <header className="pp-header">
          <div className="pp-brand">
            <span className="pp-brand-mark" aria-hidden="true">
              <PostPilotLogo size={15} />
            </span>
            <span className="pp-brand-name">PostPilot</span>
          </div>

          <div className="pp-header-actions">
            <nav className="pp-nav-pills" aria-label="Workspace views">
              <button
                type="button"
                className={`pp-nav-pill${activeView === "analyzer" ? " is-active" : ""}`}
                onClick={() => setActiveView("analyzer")}
              >
                Analyzer
              </button>
              <button
                type="button"
                className={`pp-nav-pill${activeView === "clipper" ? " is-active" : ""}`}
                onClick={() => setActiveView("clipper")}
              >
                Clipper
              </button>
              <button
                type="button"
                className={`pp-nav-pill${activeView === "projects" ? " is-active" : ""}`}
                onClick={() => setActiveView("projects")}
              >
                <span>Projects</span>
                {projects.length > 0 && (
                  <span className="pp-nav-count">{projects.length}</span>
                )}
              </button>
              <button
                type="button"
                className={`pp-nav-pill${activeView === "planner" ? " is-active" : ""}`}
                onClick={() => setActiveView("planner")}
              >
                Planner
              </button>
              <button
                type="button"
                className={`pp-nav-pill${activeView === "studio" ? " is-active" : ""}`}
                onClick={() => setActiveView("studio")}
              >
                Studio
              </button>
              <button
                type="button"
                className={`pp-nav-pill${activeView === "insights" ? " is-active" : ""}`}
                onClick={() => setActiveView("insights")}
              >
                Insights
              </button>
              <button
                type="button"
                className={`pp-nav-pill${activeView === "connect" ? " is-active" : ""}`}
                onClick={() => setActiveView("connect")}
              >
                <span>Connect</span>
                {connectedPlatforms.length > 0 && (
                  <span className="pp-nav-count">{connectedPlatforms.length}/3</span>
                )}
              </button>
            </nav>

            <button
              type="button"
              className={`pp-ig-link-btn${igProfile?.handle ? " is-linked" : ""}`}
              onClick={() => setIgModalOpen(true)}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect
                  x="3"
                  y="3"
                  width="18"
                  height="18"
                  rx="5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
                <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" />
                <circle cx="17.25" cy="6.75" r="1.1" fill="currentColor" />
              </svg>
              <span>{igProfile?.handle ? `@${igProfile.handle}` : "Link Instagram"}</span>
            </button>

            <button
              type="button"
              className="pp-menu-btn"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu and settings"
              aria-expanded={menuOpen}
              title="Menu, theme & settings"
            >
              <Menu size={16} aria-hidden="true" />
            </button>
          </div>
        </header>

        <main>
          {activeView === "connect" ? (
            <ConnectAccountsView
              connectedIds={connectedPlatforms}
              onConnectPlatform={handleConnectPlatform}
              onDisconnectPlatform={handleDisconnectPlatform}
              onBackToAnalyzer={() => setActiveView("analyzer")}
            />
          ) : activeView === "clipper" ? (
            <ClipperView
              defaultNiche={niche || settings.defaultNiche || ""}
              onSendClipToAnalyzer={handleSendClipToAnalyzer}
              onSaveProject={handleCreateProject}
            />
          ) : activeView === "projects" ? (
            <ProjectsView
              projects={projects}
              activeProjectId={activeProjectId}
              hasUnsavedComposerDraft={Boolean(idea.trim() || clip)}
              onSaveCurrentDraft={handleSaveCurrentToProjects}
              onCreateProject={handleCreateProject}
              onUpdateProject={handleUpdateProject}
              onDuplicateProject={handleDuplicateProject}
              onDeleteProject={handleDeleteProject}
              onSeedSamples={handleSeedSamples}
              onOpenInAnalyzer={handleOpenProjectInAnalyzer}
              onOpenInTeleprompter={handleOpenProjectInTeleprompter}
            />
          ) : activeView === "planner" ? (
            <PlannerView
              projects={projects}
              onUpdateProject={handleUpdateProject}
              onCreateProject={handleCreateProject}
              onOpenInAnalyzer={handleOpenProjectInAnalyzer}
              onOpenProjects={() => setActiveView("projects")}
            />
          ) : activeView === "studio" ? (
            <StudioView
              projects={projects}
              initialScriptProject={teleprompterProject}
              onUseTemplateInAnalyzer={handleUseTemplateInAnalyzer}
              onCreateProject={handleCreateProject}
              onUpdateProject={handleUpdateProject}
            />
          ) : activeView === "insights" ? (
            <InsightsView
              projects={projects}
              history={history}
              connectedCount={connectedPlatforms.length}
              onOpenAnalyzer={() => setActiveView("analyzer")}
              onOpenProjects={() => setActiveView("projects")}
            />
          ) : (
            <>
              <section className="pp-hero pp-hero-grid">
                <div className="pp-hero-copy">
                  <h1 className="pp-title">Know before you post.</h1>
                  <p className="pp-subtitle">
                    Evaluate your short-form video idea or clip before publishing. Diagnose gaps in
                    your hook, format, length, and caption, dial in audio and visual direction, and
                    get a blunt verdict.
                  </p>
                </div>

                <div className="pp-hero-visual">
                  <FloatingPlatformsRig />
                </div>
              </section>

              {activeProject && (
                <div className="pp-active-project-bar">
                  <div className="pp-active-project-info">
                    <Folder size={13} aria-hidden="true" />
                    <span>
                      Editing project: <strong>{activeProject.title}</strong>
                    </span>
                  </div>
                  <div className="pp-active-project-actions">
                    <button
                      type="button"
                      className="pp-mini-link-btn"
                      onClick={handleSaveCurrentToProjects}
                    >
                      Save changes
                    </button>
                    <button
                      type="button"
                      className="pp-icon-btn"
                      onClick={() => setActiveProjectId(null)}
                      title="Detach from project"
                      aria-label="Detach active project"
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>
              )}

              <IdeaForm
                idea={idea}
                onIdeaChange={setIdea}
                ideaB={ideaB}
                onIdeaBChange={setIdeaB}
                abOpen={abOpen}
                onToggleAb={() => {
                  setAbOpen((prev) => !prev);
                  if (abOpen) setIdeaB("");
                }}
                labOpen={labOpen}
                onToggleLab={() => setLabOpen((prev) => !prev)}
                caption={caption}
                onCaptionChange={setCaption}
                niche={niche}
                onNicheChange={setNiche}
                band={band}
                onBandChange={setBand}
                clip={clip}
                onClipChange={setClip}
                onClipError={setError}
                igProfile={igProfile}
                onOpenIgModal={() => setIgModalOpen(true)}
                activeProject={activeProject}
                onSaveDraft={handleSaveCurrentToProjects}
                loading={loading}
                textareaRef={textareaRef}
                onSubmit={submit}
              />

              <RecentHistoryBar
                items={history}
                activeId={activeHistoryId}
                onSelect={handleSelectHistory}
                onClear={clearHistory}
              />

              {error && (
                <div className="pp-error" role="alert">
                  <AlertTriangle size={16} className="pp-error-icon" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {loading && (
                <div className="pp-skeleton-wrap" aria-label="Analyzing idea">
                  <div className="pp-skeleton-card is-tall" />
                  <div className="pp-skeleton-card" />
                  <div className="pp-skeleton-card" />
                </div>
              )}

              {!loading && abComparison && (
                <ABComparisonResults
                  comparison={abComparison}
                  hasBaseline={submittedWithBaseline}
                  onPromoteVariant={handlePromoteVariant}
                  onReset={handleReset}
                />
              )}

              {!loading && result && (
                <AnalysisResults
                  result={result}
                  hasBaseline={submittedWithBaseline}
                  activeProject={activeProject}
                  onSaveToProject={handleSaveCurrentToProjects}
                  onRefine={handleRefine}
                  onReset={handleReset}
                />
              )}
            </>
          )}
        </main>
      </div>

      <InstagramConnectModal
        isOpen={igModalOpen}
        profile={igProfile}
        onSave={saveIgProfile}
        onUnlink={() => saveIgProfile(null)}
        onClose={() => setIgModalOpen(false)}
      />

      <AppMenuDrawer
        isOpen={menuOpen}
        settings={settings}
        onUpdateSettings={updateSettings}
        igProfile={igProfile}
        connectedCount={connectedPlatforms.length}
        historyCount={history.length}
        projectsCount={projects.length}
        activeView={activeView}
        selectedPlanId={settings.selectedPlanId || "free"}
        onNavigateView={(viewId) => setActiveView(viewId)}
        onOpenConnectView={() => setActiveView("connect")}
        onOpenIgModal={() => setIgModalOpen(true)}
        onOpenPricing={() => setPricingOpen(true)}
        onExportWorkspace={handleExportWorkspace}
        onClearHistory={clearHistory}
        onClose={() => setMenuOpen(false)}
      />

      <PricingModal
        isOpen={pricingOpen}
        selectedPlanId={settings.selectedPlanId || "free"}
        onSelectPlan={(planId) => updateSettings({ selectedPlanId: planId })}
        onClose={() => setPricingOpen(false)}
      />

      {toastMsg && (
        <div className="pp-toast pp-glass" role="status" aria-live="polite">
          <Check size={13} aria-hidden="true" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
