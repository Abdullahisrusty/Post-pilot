import { useEffect, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import "./analyzer.css";
import IdeaForm from "./components/analyzer/IdeaForm.jsx";
import AnalysisResults from "./components/analyzer/AnalysisResults.jsx";
import PostPilotLogo from "./components/analyzer/PostPilotLogo.jsx";
import FloatingPlatformsRig from "./components/analyzer/FloatingPlatformsRig.jsx";
import InstagramConnectModal from "./components/analyzer/InstagramConnectModal.jsx";
import RecentHistoryBar from "./components/analyzer/RecentHistoryBar.jsx";
import ConnectAccountsView from "./components/analyzer/ConnectAccountsView.jsx";

const IG_STORAGE_KEY = "postpilot_ig_profile_v1";
const HISTORY_STORAGE_KEY = "postpilot_history_v1";
const CONNECTED_PLATFORMS_KEY = "postpilot_connected_platforms_v1";
const MAX_HISTORY_ITEMS = 6;

function loadStoredJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function buildIdeaPayload(ideaText, clip, igProfile, connectedPlatforms) {
  const parts = [];
  const trimmedIdea = ideaText.trim();

  if (trimmedIdea) {
    parts.push(trimmedIdea);
  } else if (clip) {
    parts.push(
      `Evaluate this full attached short-form video clip ("${clip.name}") based on its measured visual pacing, hook movement, audio opening, duration, and aspect ratio. Infer its niche independently (even if it differs from any linked account) and give a blunt verdict on hook, format, length, caption, and realistic views.`
    );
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
  const [activeView, setActiveView] = useState("analyzer");
  const [idea, setIdea] = useState("");
  const [band, setBand] = useState("");
  const [niche, setNiche] = useState("");
  const [clip, setClip] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [submittedWithBaseline, setSubmittedWithBaseline] = useState(false);
  const [igModalOpen, setIgModalOpen] = useState(false);
  const [igProfile, setIgProfile] = useState(() => loadStoredJson(IG_STORAGE_KEY, null));
  const [connectedPlatforms, setConnectedPlatforms] = useState(() =>
    loadStoredJson(CONNECTED_PLATFORMS_KEY, [])
  );
  const [history, setHistory] = useState(() => loadStoredJson(HISTORY_STORAGE_KEY, []));
  const [activeHistoryId, setActiveHistoryId] = useState(null);

  const textareaRef = useRef(null);
  const clipUrlRef = useRef(null);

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

  async function submit(e) {
    e.preventDefault();
    setError("");
    setResult(null);
    setActiveHistoryId(null);

    if (!idea.trim() && !clip) {
      setError("Describe your post idea or attach a video clip before running an analysis.");
      return;
    }

    const activeBand = band;
    const ideaPayload = buildIdeaPayload(idea, clip, igProfile, connectedPlatforms);
    const ideaLabel = idea.trim() || (clip ? `Clip: ${clip.name}` : "Post idea");
    setLoading(true);

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idea: ideaPayload,
          usual_views: activeBand,
          niche: niche.trim(),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to analyze this idea right now.");
      }

      const hasBaseline = Boolean(activeBand);
      const entryId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      setSubmittedWithBaseline(hasBaseline);
      setResult(data);
      setActiveHistoryId(entryId);

      pushHistory({
        id: entryId,
        ideaText: idea,
        ideaLabel: ideaLabel.length > 44 ? `${ideaLabel.slice(0, 44)}…` : ideaLabel,
        band: activeBand,
        niche: niche.trim(),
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
    setIdea(item.ideaText ?? "");
    setBand(item.band ?? "");
    setNiche(item.niche ?? "");
    setSubmittedWithBaseline(Boolean(item.hasBaseline));
    setResult(item.result);
    setActiveHistoryId(item.id);
  }

  function handleRefine() {
    textareaRef.current?.focus();
    textareaRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function handleReset() {
    setResult(null);
    setError("");
    setSubmittedWithBaseline(false);
    setActiveHistoryId(null);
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

              <IdeaForm
                idea={idea}
                onIdeaChange={setIdea}
                niche={niche}
                onNicheChange={setNiche}
                band={band}
                onBandChange={setBand}
                clip={clip}
                onClipChange={setClip}
                onClipError={setError}
                igProfile={igProfile}
                onOpenIgModal={() => setIgModalOpen(true)}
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

              {!loading && result && (
                <AnalysisResults
                  result={result}
                  hasBaseline={submittedWithBaseline}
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
    </div>
  );
}
